/**
 * LLM extractor — the fallback path for HTML-only sources with no feed.
 *
 * Cost discipline (this is the ONLY place the pipeline spends model tokens):
 *   • called only for feed_kind='html' AND only when the page hash changed
 *     (the orchestrator + ingest_sources cache gate this upstream)
 *   • cheerio strips script/style/nav/footer/head before the call, so we never
 *     ship page chrome — only the listings-bearing text (with booking links).
 *   • claude-haiku-4-5 messages.parse(), Zod-validated — the cheapest viable
 *     model, structured-output mode, output re-validated by the existing scraper
 *     zod schema downstream (we never trust raw model output)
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

const RowSchema = z.object({
  title: z.string(),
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
].join(' ')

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

/** One Haiku call over a single chunk of listing text. */
async function extractChunk(
  anthropic: Anthropic,
  content: string,
  companySlug: string,
  baseUrl?: string
): Promise<RawPerformance[]> {
  const res = await anthropic.messages.parse({
    model: 'claude-haiku-4-5',
    // 16k headroom so calendar-grid pages (many individual nightly dates emitted
    // as separate rows) aren't truncated mid-output. Haiku 4.5 caps at 64k; at
    // this size a non-streaming call is still well under the SDK HTTP timeout.
    max_tokens: 16000,
    // Deterministic extraction. Without this, Haiku's default sampling made each
    // run return slightly different titles/prices for the same page, so the
    // differ saw phantom "price-changed"/"date-changed" rows and pushed already-
    // published performances back to pending on every crawl (the churn the owner
    // saw). temperature:0 makes repeat runs stable → genuinely unchanged rows.
    temperature: 0,
    system: SYSTEM,
    messages: [{ role: 'user', content }],
    output_config: { format: zodOutputFormat(ResultSchema) },
  })
  const parsed = res.parsed_output
  if (!parsed) return []
  return parsed.performances.map((p) => {
    // Absolutize / sanitize the link so the normalizer's .url() check passes
    // (a relative or junk href would otherwise reject the whole row).
    const ticket_url = toAbsolute(p.ticket_url, baseUrl) ?? undefined
    return { ...p, ticket_url, company_slug: companySlug }
  })
}

/**
 * Extract performances from a page of HTML via Haiku. Returns [] (no spend
 * attempted) when ANTHROPIC_API_KEY is unset, so offline/dry runs are safe.
 *
 * The page is chunked so a long, fully-loaded listing is read end-to-end; rows
 * are de-duplicated by (title + start_date) across chunks before return.
 */
export async function extractWithLlm(
  html: string,
  companySlug: string,
  baseUrl?: string
): Promise<RawPerformance[]> {
  const anthropic = getClient()
  if (!anthropic) return []

  const content = trimHtml(html, baseUrl)
  if (!content) return []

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
      const file = new URL(`${companySlug}-llm-input.txt`, dir)
      await writeFile(file, content, 'utf8')
      console.log(`  · [debug] wrote LLM input → scripts/ingest/.debug/${companySlug}-llm-input.txt`)
    } catch {
      /* a dump failure must never abort extraction */
    }
  }

  const chunks = content.includes(PAGE_SEP)
    ? chunkByPage(content, CHARS_PER_CHUNK, MAX_CHUNKS)
    : chunk(content, CHARS_PER_CHUNK, MAX_CHUNKS)
  console.log(`  · LLM input: ${content.length} chars → ${chunks.length} chunk(s)`)
  // Silent truncation is how a season's tail disappears without anyone noticing.
  const covered = chunks.reduce((n, c) => n + c.length, 0)
  if (chunks.length >= MAX_CHUNKS && covered < content.length) {
    console.warn(
      `  ! chunk cap hit: only ${covered}/${content.length} chars sent to the model ` +
        `— the END of this listing was NOT read. Raise MAX_CHUNKS or narrow the page.`
    )
  }

  const all: RawPerformance[] = []
  for (const c of chunks) {
    try {
      all.push(...(await extractChunk(anthropic, c, companySlug, baseUrl)))
    } catch (err) {
      // One bad chunk must not lose the others — log and keep going.
      console.warn(`  ! chunk extraction failed: ${err instanceof Error ? err.message : String(err)}`)
    }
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
