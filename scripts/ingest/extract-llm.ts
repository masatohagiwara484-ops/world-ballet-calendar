/**
 * LLM extractor — the fallback path for HTML-only sources with no feed.
 *
 * Cost discipline (this is the ONLY place the pipeline spends model tokens):
 *   • called only for feed_kind='html' AND only when the page hash changed
 *     (the orchestrator + ingest_sources cache gate this upstream)
 *   • cheerio strips script/style/nav/footer/head before the call, so we never
 *     ship page chrome — only the listings-bearing text (with booking links).
 *   • model = INGEST_MODEL (default claude-opus-5-5 since 2026-12-03 — the
 *     first full crawl showed Haiku 4.5 missing productions on long pages and
 *     merging separate runs; accuracy beats a few dollars a week). Structured-
 *     output mode, Zod-validated here AND re-validated by the scraper schema
 *     downstream (we never trust raw model output).
 *
 * Trust discipline (2026-12-03):
 *   • every row carries `evidence` — the listing text copied verbatim. A row
 *     whose evidence AND title are both absent from the chunk is dropped as
 *     ungrounded: the model may convert a date, never invent a production.
 *   • the prompt names the company, so visiting companies / talks / classes in
 *     the same feed are left out at the source, and lists the house's existing
 *     titles so a re-crawl reuses them (no "Nutcracker" vs "The Nutcracker").
 *   • stop_reason is checked: a chunk cut off at max_tokens is split in half and
 *     re-read rather than silently losing its tail; a refusal is logged.
 *
 * Coverage discipline (why a multi-page listing is NOT truncated):
 *   • the page is split into bounded chunks and each chunk is extracted, so a
 *     long "what's on" listing (dozens of productions across paginated content
 *     the browser already loaded) is read end-to-end, not just the first screen.
 *   • results are de-duplicated by (title + start_date) before return.
 *
 * Returns RawPerformance[] in the same shape an adapter's parse() produces.
 */
import Anthropic from '@anthropic-ai/sdk'
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod'
import { z } from 'zod'
import * as cheerio from 'cheerio'
import type { RawPerformance } from '../scrapers/types'
import { PAGE_BREAK } from './fetch-browser'

/** Confidence stamped on every LLM-extracted row. Below the 0.9 auto-approve
 *  threshold by design, so LLM rows always pass through manual review. */
export const LLM_CONFIDENCE = 0.85

/** Characters per model call (~5k tokens of input). Chunking keeps each call
 *  cheap while removing the old single-page truncation that dropped later rows. */
const CHARS_PER_CHUNK = 20_000
/**
 * Hard cap on chunks per page — bounds worst-case cost (~$0.025/chunk). Raised
 * from 8 after Vienna's full-season calendar came in at 7 chunks: one more month
 * of listings and the tail of the season would have been silently dropped. When
 * the cap IS hit we now warn loudly rather than truncating in silence.
 */
const MAX_CHUNKS = 16

/** Model for extraction. Override per run: INGEST_MODEL=claude-sonnet-5-5 … */
export const LLM_MODEL = process.env.INGEST_MODEL || 'claude-opus-5-5'
/** Effort for the current model generation (ignored by Haiku 4.5). */
const EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max'] as const
const LLM_EFFORT: (typeof EFFORTS)[number] = (EFFORTS as readonly string[]).includes(process.env.INGEST_EFFORT ?? '')
  ? (process.env.INGEST_EFFORT as (typeof EFFORTS)[number])
  : 'medium'
/** Chunks read in parallel per page (INGEST_CONCURRENCY, default 4). */
const LLM_CONCURRENCY = Math.max(1, Math.min(8, parseInt(process.env.INGEST_CONCURRENCY ?? '4', 10) || 4))
/** Haiku 4.5 is the only supported model that still takes temperature and no effort. */
const isLegacyModel = (model: string) => /^claude-haiku-4/.test(model)

const RowSchema = z.object({
  title: z.string(),
  // Verbatim listing text for this row (title + dates as written on the page).
  // Used for the grounding check — never shown on the site.
  evidence: z.string(),
  kind: z.enum(['ballet', 'opera']),
  // Free-form date strings; the downstream normalizer parses 11 formats.
  start_date: z.string(),
  end_date: z.string().optional(),
  composer: z.string().optional(),
  choreographer: z.string().optional(),
  venue: z.string().optional(),
  price_range: z.string().optional(),
  // The booking/tickets/event URL for this performance, when the page links it.
  // Surfaced to the model as "(link: …)" inline next to each listing.
  ticket_url: z.string().optional(),
  // Per-night detail — only on a row that is ONE dated performance.
  start_time: z.string().optional(),
  night_status: z.string().optional(),
  cast: z.array(z.object({ role: z.string().optional(), name: z.string() })).optional(),
})
const ResultSchema = z.object({ performances: z.array(RowSchema) })

const SYSTEM = [
  'You extract ballet and opera performances from a theatre season / "what\'s on" listing page.',
  'The text may instead be a SINGLE production\'s own page (some houses publish no combined listing). In that case extract that one production — its title and run dates are usually in the heading and the surrounding copy, e.g. "Coppélia · March 5–14, 2027". Do not return nothing just because the page is not a list.',
  'Return EVERY performance that is clearly listed with a date — do not stop early; include all of them, top to bottom.',
  'kind is "ballet" or "opera".',
  'CRITICAL — DATES: output start_date and end_date in strict ISO format YYYY-MM-DD with a 4-digit year (e.g. 2026-10-13). Convert any written date ("Sat 13 Oct 2026", "13.10.2026", "October 13") to this exact format yourself.',
  "Month names in any language are valid — translate them to the correct ISO date: German 'Juni'/'Juli', Danish 'juni'/'juli', Dutch 'juni'/'juli', French 'juin'/'juillet', Japanese '6月'/'7月', Italian 'giugno'/'luglio' all refer to the 6th and 7th months.",
  'Infer the year from the season context (this listing spans roughly mid-2026 through 2027): a month from September–December is 2026, January–August is 2027, unless the page states otherwise. Note that the current season may also show June, July, or August 2026 dates — when a listing clearly belongs to the 2026 part of the season, those summer months are 2026, not 2027. NEVER output a year below 2026 or a 2-digit year.',
  'Each distinct run / engagement is a SEPARATE performance object. Never merge two different date ranges into one.',
  'When a page lists individual nightly performance dates for a production (calendar-grid format), output each date as a separate performance object with both start_date and end_date set to that single date — the pipeline will merge them automatically.',
  'end_date must be the last day of the SAME continuous run — never a later, separate engagement (e.g. a show in 2026 and another in 2027 are TWO objects, not one spanning 2026→2027).',
  'When a single date is shown, set start_date to it and leave end_date empty.',
  'If a performance links to its booking / tickets / event page, set ticket_url to that absolute URL — it appears in the text as "(link: https://…)" right after the title.',
  'Set venue to the theatre / hall name when it is shown.',
  'NIGHTS: when a row is ONE individual performance (a single date), also set start_time to its curtain time exactly as printed (e.g. "19:30", "7.30pm"), night_status when the page marks that night (e.g. "sold out", "cancelled", "cast change"), and cast to the principal roles announced for THAT night as [{ "role": "Odette/Odile", "name": "…" }] — names copied verbatim, principal roles only (at most 8). A matinée and an evening on the same date are TWO objects.',
  'Never guess a curtain time or a cast: if the page does not print it for that night, omit the field. A cast listed for the whole run (not per night) is NOT a per-night cast — omit it.',
  'Do not invent performances, dates, composers, venues, prices, or links. Omit any field you cannot find on the page.',
  'evidence: copy, character for character, the shortest stretch of the page text that shows this row\'s title and its date(s) as written. Never paraphrase or translate it.',
  'Only return staged ballet or opera performances by the company named in the request. Leave out visiting / guest companies, talks, introductions, open classes or trainings, open studios, workshops, tours, exhibitions, screenings, recitals and concerts that are not a staged ballet or opera.',
  'When the request lists titles this company already uses, and a row is the same work, use that exact title (same article, spelling and language) instead of a variant.',
].join(' ')

/** Context for one source's extraction. All optional — old callers keep working. */
export interface LlmContext {
  /** Display name of the company whose season this page lists. */
  companyName?: string
  /** Titles already on file for this company — reused for stable ids. */
  knownTitles?: string[]
  /** Distinguishes debug dumps when two sources share a company slug. */
  debugKey?: string
  /** Model override (the compare script runs several on the same text). */
  model?: string
  /**
   * Filled in by the extractor: `partial` is true when any part of the page was
   * NOT read (refusal, failed chunk, cut-off answer, chunk cap). The caller must
   * then not treat missing rows as gone — a partial read is not a listing.
   */
  outcome?: LlmOutcome
}

export interface LlmOutcome {
  partial: boolean
  reasons: string[]
}

function markPartial(ctx: LlmContext, reason: string): void {
  if (!ctx.outcome) return
  ctx.outcome.partial = true
  if (!ctx.outcome.reasons.includes(reason)) ctx.outcome.reasons.push(reason)
}

/** Lowercase, strip accents/punctuation, collapse whitespace — for grounding checks. */
export function foldText(s: string): string {
  return s
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
}

/**
 * True when the row is traceable to the source chunk:
 *   • quoted evidence present → it must occur verbatim (folded) in the chunk AND
 *     contain the start day-of-month, so a real title can't carry an invented date;
 *   • evidence missing/too short → fall back to the title occurring in the chunk.
 */
export function isGrounded(
  row: { title: string; evidence?: string; start_date?: string },
  foldedChunk: string
): boolean {
  const ev = foldText(row.evidence ?? '')
  if (ev.length >= 6) {
    if (!foldedChunk.includes(ev)) return false
    const iso = /^\d{4}-\d{2}-(\d{2})$/.exec((row.start_date ?? '').trim())
    if (!iso) return true
    const day = String(parseInt(iso[1], 10))
    return new RegExp(`(?<!\\d)0?${day}(?!\\d)`).test(ev)
  }
  const title = foldText(row.title)
  return title.length >= 3 && foldedChunk.includes(title)
}

/** Lazily build the Anthropic client; null when unconfigured → no extraction. */
let client: Anthropic | null | undefined
function getClient(): Anthropic | null {
  if (client !== undefined) return client
  const key = process.env.ANTHROPIC_API_KEY
  client = key && !key.includes('placeholder') ? new Anthropic({ apiKey: key }) : null
  return client
}

/** Resolve a possibly-relative href to an absolute URL, or null if impossible. */
function toAbsolute(href: string | undefined, baseUrl?: string): string | null {
  if (!href) return null
  const h = href.trim()
  if (!h || h.startsWith('#') || h.startsWith('mailto:') || h.startsWith('tel:') || h.startsWith('javascript:')) {
    return null
  }
  try {
    if (/^https?:\/\//i.test(h)) return h
    if (!baseUrl) return null
    return new URL(h, baseUrl).toString()
  } catch {
    return null
  }
}

/** Hrefs that look like a specific event/booking page (not site chrome). */
const BOOKING_HREF_RE =
  /ticket|book|event|performance|production|show|whats-?on|calendar|programme|program|season|spectacle|vorstellung/i

/** Marker inlined next to booking links — also used to decide the text scope. */
const LINK_MARK = '(link: '

/**
 * "Does this text contain a date at all?" — used to reject a <main> that cannot
 * possibly hold a listing. Covers written month names (EN/DE/FR/IT/ES/NL, which
 * share enough of a prefix to match), ISO, and numeric D.M.Y / D/M/Y forms.
 */
const DATE_LIKE =
  /(jan|feb|mar|apr|may|mai|jun|jul|aug|sep|okt|oct|nov|dec|dez|dic|gen|mag|giu|lug|ago|set|fev|avr|juin|juil|août|déc)[a-zé]*\.?\s*\d{1,2}(?!\d)|\d{4}-\d{2}-\d{2}|\d{1,2}[./]\d{1,2}[./]\d{2,4}/i
// NOTE: no leading \b. cheerio's .text() concatenates adjacent elements without
// whitespace ("Swan LakeOct 15"), so a word boundary before the month name does
// not hold on real pages. Both error directions are safe here: a false positive
// keeps <main> (the previous behaviour), a false negative falls back to <body>,
// which is a superset of <main>. Detection only ever costs us extra text.

/**
 * Strip chrome from a single HTML document and return the listings text with
 * booking links inlined as "(link: …)". Used by trimHtml for each page.
 */
function trimSinglePage(html: string, baseUrl?: string): string {
  const $ = cheerio.load(html)
  $('script, style, nav, footer, head, noscript, svg, iframe').remove()

  $('a[href]').each((_, el) => {
    const $el = $(el)
    const abs = toAbsolute($el.attr('href'), baseUrl)
    if (!abs) return
    // Only annotate links that point at an event/booking page — keeps the text
    // focused and avoids flooding it with menu/social/util links. Match on the
    // PATH (not the host) so "facebook.com" isn't mistaken for a booking link.
    let probe: string
    try {
      const u = new URL(abs)
      probe = `${u.pathname}${u.search}`
    } catch {
      return
    }
    if (BOOKING_HREF_RE.test(probe)) $el.append(` (link: ${abs}) `)
  })

  // SCOPE SELECTION. <main> used to be trusted unconditionally, but several
  // houses (ABT was the proven case: 257k-char page, 32 booking links, yet the
  // extractor saw almost nothing) render a skeleton/empty <main> while the real
  // listing lives elsewhere in the <body>. The crawl's booking-link probe scans
  // the WHOLE page, so the logs looked healthy while the model received an
  // empty room. Decide by where the annotated booking links actually are: trust
  // <main> only when it is substantial AND carries at least half of them.
  const clean = (s: string) => s.replace(/\s+/g, ' ').trim()
  const marks = (s: string) => s.split(LINK_MARK).length - 1
  const bodyText = clean($('body').text())
  const $main = $('main').first()
  if (!$main.length) return bodyText
  const mainText = clean($main.text())
  // A <main> with no date anywhere in it cannot answer the only question we ask
  // of a page. Boston Ballet proved the case: its production pages DO carry
  // "March 11–21, 2027", but outside <main> (hero/header), so scoping to <main>
  // handed the model 14k chars of marketing copy with not one date in it.
  const hasDates = DATE_LIKE.test(mainText)
  const useMain = mainText.length >= 500 && marks(mainText) * 2 >= marks(bodyText) && hasDates
  if (!useMain) {
    console.log(
      `  · <main> holds ${marks(mainText)}/${marks(bodyText)} booking links ` +
        `(${mainText.length} chars${hasDates ? '' : ', no dates'}) — extracting from <body> instead`
    )
  }
  return useMain ? mainText : bodyText
}

/**
 * Convert rendered HTML to a listings text string ready for the LLM. When the
 * HTML contains PAGE_BREAK markers (multi-page URL-paginated listings), each
 * page is processed independently so every page's <main> is extracted — without
 * this split, cheerio's $('main').first() would see only the first page's
 * content, leaving pages 2-N invisible to the model (the root cause of the
 * Royal Ballet crawl returning only the first ~10 productions).
 */
/** Separator kept in the trimmed TEXT so chunking can respect page boundaries. */
const PAGE_SEP = '\n=== PAGE BREAK ===\n'

export function trimHtml(html: string, baseUrl?: string): string {
  if (html.includes(PAGE_BREAK)) {
    return html
      .split(PAGE_BREAK)
      .map((part) => trimSinglePage(part, baseUrl))
      .filter(Boolean)
      .join(PAGE_SEP)
  }
  return trimSinglePage(html, baseUrl)
}

/** Split text into bounded chunks on whitespace boundaries (never mid-word). */
function chunk(text: string, size: number, maxChunks: number): string[] {
  if (text.length <= size) return [text]
  const chunks: string[] = []
  let i = 0
  while (i < text.length && chunks.length < maxChunks) {
    let end = Math.min(i + size, text.length)
    if (end < text.length) {
      const ws = text.lastIndexOf(' ', end)
      if (ws > i) end = ws
    }
    chunks.push(text.slice(i, end))
    i = end
  }
  return chunks
}

/**
 * Chunk a multi-page render along PAGE boundaries instead of raw char offsets.
 *
 * Boston Ballet publishes one detail page per production, so a crawl returns
 * seven full pages concatenated. Splitting that blindly every 20k chars put
 * page boundaries mid-chunk and buried each production's few lines of real
 * content inside repeated site chrome — the model returned ONE production out
 * of six. Packing whole pages per call keeps each production's title and dates
 * together with nothing but its own page around them.
 *
 * A single page larger than `size` still falls back to char-splitting so a long
 * season listing is never dropped.
 */
function chunkByPage(text: string, size: number, maxChunks: number): string[] {
  const pages = text.split(PAGE_SEP).filter((p) => p.trim())
  const out: string[] = []
  let buf = ''
  for (const page of pages) {
    if (out.length >= maxChunks) break
    if (page.length > size) {
      if (buf) {
        out.push(buf)
        buf = ''
      }
      out.push(...chunk(page, size, maxChunks - out.length))
      continue
    }
    if (buf && buf.length + page.length > size) {
      out.push(buf)
      buf = page
    } else {
      buf = buf ? `${buf}\n${page}` : page
    }
  }
  if (buf && out.length < maxChunks) out.push(buf)
  return out
}

/** Build the per-request preamble that scopes the model to one company. */
function preamble(ctx: LlmContext): string {
  const lines: string[] = []
  if (ctx.companyName) lines.push(`Company: ${ctx.companyName}`)
  if (ctx.knownTitles?.length) {
    lines.push(`Titles this company already uses: ${ctx.knownTitles.slice(0, 80).join(' | ')}`)
  }
  return lines.length ? `${lines.join('\n')}\n\n--- PAGE TEXT ---\n` : ''
}

/** Previous-generation model each current model falls back to on a refusal. */
const FALLBACK_MODEL: Record<string, string> = {
  'claude-opus-5-5': 'claude-opus-4-8',
  'claude-sonnet-5-5': 'claude-sonnet-5',
}

/** Running counters for the end-of-source log line. */
interface ChunkStats {
  ungrounded: number
  splits: number
  refusals: number
}

/**
 * One model call over a single chunk of listing text. On max_tokens the chunk is
 * split in half and both halves re-read (up to `depth` times) — a truncated JSON
 * answer would otherwise lose every row in the chunk, not just the tail.
 */
async function extractChunk(
  anthropic: Anthropic,
  content: string,
  companySlug: string,
  baseUrl: string | undefined,
  ctx: LlmContext,
  stats: ChunkStats,
  depth = 2
): Promise<RawPerformance[]> {
  const model = ctx.model ?? LLM_MODEL
  const legacy = isLegacyModel(model)
  // Server-side fallback: if a safety classifier declines a chunk on the current
  // Opus/Sonnet, the API re-runs it on the previous model instead of losing it.
  const fallbackModel = FALLBACK_MODEL[model]
  const res = await anthropic.beta.messages.create({
    model,
    ...(fallbackModel
      ? { betas: ['server-side-fallback-2026-06-01'], fallbacks: [{ model: fallbackModel }] }
      : {}),
    // Thinking counts against this on current models; 16k stays under the SDK's
    // non-streaming timeout and fits a 20k-char chunk's rows with room to spare.
    max_tokens: 16000,
    // Haiku 4.5 keeps temperature 0 (deterministic re-runs, no phantom diffs);
    // current models reject temperature and take effort instead.
    ...(legacy ? { temperature: 0 } : {}),
    system: SYSTEM,
    messages: [{ role: 'user', content: preamble(ctx) + content }],
    output_config: {
      format: zodOutputFormat(ResultSchema),
      ...(legacy ? {} : { effort: LLM_EFFORT }),
    },
  })

  if (res.stop_reason === 'refusal') {
    stats.refusals += 1
    console.warn(`  ! model declined a chunk (${content.length} chars) — rows in it were not read`)
    markPartial(ctx, 'refusal')
    return []
  }
  if (res.stop_reason === 'max_tokens') {
    if (depth > 0 && content.length > 2000) {
      stats.splits += 1
      // maxChunks 4, not 2: chunk() cuts back to the last space, and text with
      // few spaces (Japanese, long URLs) could otherwise leave a tail unread.
      const half = chunk(content, Math.ceil(content.length / 2) + 200, 4)
      if (half.reduce((n, h) => n + h.length, 0) < content.length) markPartial(ctx, 'split lost text')
      const out: RawPerformance[] = []
      for (const h of half) {
        out.push(...(await extractChunk(anthropic, h, companySlug, baseUrl, ctx, stats, depth - 1)))
      }
      return out
    }
    console.warn(`  ! chunk hit max_tokens and cannot be split further — its rows were dropped`)
    markPartial(ctx, 'cut-off answer')
    return []
  }

  const text = res.content.flatMap((b) => (b.type === 'text' ? [b.text] : [])).join('')
  let parsed: z.infer<typeof ResultSchema>
  try {
    const result = ResultSchema.safeParse(JSON.parse(text))
    if (!result.success) throw new Error(result.error.message)
    parsed = result.data
  } catch (err) {
    console.warn(`  ! unparseable model output: ${err instanceof Error ? err.message : String(err)}`)
    markPartial(ctx, 'unparseable output')
    return []
  }

  const folded = foldText(content)
  const rows: RawPerformance[] = []
  for (const p of parsed.performances) {
    if (!isGrounded(p, folded)) {
      stats.ungrounded += 1
      console.warn(`  ! dropped ungrounded row "${p.title}" (${p.start_date}) — not found in page text`)
      continue
    }
    const { evidence: _evidence, ...row } = p
    // Absolutize / sanitize the link so the normalizer's .url() check passes
    // (a relative or junk href would otherwise reject the whole row).
    const ticket_url = toAbsolute(row.ticket_url, baseUrl) ?? undefined
    rows.push({ ...row, ticket_url, company_slug: companySlug })
  }
  return rows
}

/**
 * Extract performances from a page of HTML via the LLM. Returns [] (no spend
 * attempted) when ANTHROPIC_API_KEY is unset, so offline/dry runs are safe.
 *
 * The page is chunked so a long, fully-loaded listing is read end-to-end; rows
 * are de-duplicated by (title + start_date) across chunks before return.
 */
export async function extractWithLlm(
  html: string,
  companySlug: string,
  baseUrl?: string,
  ctx: LlmContext = {}
): Promise<RawPerformance[]> {
  if (!getClient()) return []
  const content = trimHtml(html, baseUrl)
  if (!content) return []
  return extractFromText(content, companySlug, baseUrl, ctx)
}

/**
 * Extract from ALREADY-TRIMMED listing text (what INGEST_DEBUG dumps). The crawl
 * goes through extractWithLlm; `npm run ingest:compare` calls this directly to
 * re-run saved inputs against different models without re-crawling.
 */
export async function extractFromText(
  content: string,
  companySlug: string,
  baseUrl?: string,
  ctx: LlmContext = {}
): Promise<RawPerformance[]> {
  const anthropic = getClient()
  if (!anthropic || !content) return []

  // ALWAYS log the model's input size — the ABT failure went unnoticed for
  // weeks precisely because a starved input (empty <main>) was silent: the
  // crawl logs showed a healthy page while the model received ~nothing.
  // INGEST_DEBUG dumps the EXACT text the model receives. The rendered-HTML
  // dump alone could not settle whether a miss was fetch, trimming or the
  // model — this makes that one grep instead of several crawl round-trips.
  if (process.env.INGEST_DEBUG) {
    try {
      const { writeFile, mkdir } = await import('node:fs/promises')
      const dir = new URL('./.debug/', import.meta.url)
      await mkdir(dir, { recursive: true })
      const name = `${ctx.debugKey ?? companySlug}-llm-input.txt`
      await writeFile(new URL(name, dir), content, 'utf8')
      console.log(`  · [debug] wrote LLM input → scripts/ingest/.debug/${name}`)
    } catch {
      /* a dump failure must never abort extraction */
    }
  }

  const chunks = content.includes(PAGE_SEP)
    ? chunkByPage(content, CHARS_PER_CHUNK, MAX_CHUNKS)
    : chunk(content, CHARS_PER_CHUNK, MAX_CHUNKS)
  console.log(`  · LLM input: ${content.length} chars → ${chunks.length} chunk(s) · ${ctx.model ?? LLM_MODEL}`)
  // Silent truncation is how a season's tail disappears without anyone noticing.
  const covered = chunks.reduce((n, c) => n + c.length, 0)
  if (chunks.length >= MAX_CHUNKS && covered < content.length) {
    console.warn(
      `  ! chunk cap hit: only ${covered}/${content.length} chars sent to the model ` +
        `— the END of this listing was NOT read. Raise MAX_CHUNKS or narrow the page.`
    )
    markPartial(ctx, 'chunk cap')
  }

  const stats: ChunkStats = { ungrounded: 0, splits: 0, refusals: 0 }
  // Chunks are independent, so read several at once (the 2026-12-04 crawl took
  // ~4h reading them one by one). Results are kept in page order so the
  // de-duplication below stays deterministic run to run.
  const perChunk: RawPerformance[][] = chunks.map(() => [])
  let next = 0
  const worker = async () => {
    while (next < chunks.length) {
      const i = next++
      try {
        perChunk[i] = await extractChunk(anthropic, chunks[i], companySlug, baseUrl, ctx, stats)
      } catch (err) {
        // One bad chunk must not lose the others — log and keep going.
        console.warn(`  ! chunk extraction failed: ${err instanceof Error ? err.message : String(err)}`)
        markPartial(ctx, 'chunk failed')
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(LLM_CONCURRENCY, chunks.length) }, worker))
  const all = perChunk.flat()

  if (stats.ungrounded || stats.splits || stats.refusals) {
    console.log(
      `  · LLM checks: ${stats.ungrounded} ungrounded dropped · ${stats.splits} split(s) · ${stats.refusals} refusal(s)`
    )
  }

  // De-duplicate across chunk boundaries (a listing item can straddle a split).
  const seen = new Set<string>()
  const deduped: RawPerformance[] = []
  for (const r of all) {
    // Curtain time is part of the key: a matinée and an evening are two nights.
    const key = `${r.title.trim().toLowerCase()}|${(r.start_date ?? '').trim()}|${(r.start_time ?? '').trim()}`
    if (seen.has(key)) continue
    seen.add(key)
    deduped.push(r)
  }

  // Contradiction alarm: a page whose text carries several booking links but
  // yields zero performances means the listing text is not reaching the model
  // in a readable form — a structural problem to inspect, never a quiet "no
  // changes". (inspect with: npx tsx scripts/ingest/inspect-dump.ts)
  if (deduped.length === 0) {
    const links = content.split(LINK_MARK).length - 1
    if (links >= 3) {
      console.warn(
        `  ! LLM returned 0 performances from ${content.length} chars containing ${links} booking links — ` +
          `listing text is likely not reaching the model; inspect the debug dump`
      )
    }
  }
  return deduped
}
