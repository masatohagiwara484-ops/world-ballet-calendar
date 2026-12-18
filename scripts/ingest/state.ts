/**
 * Ingestion state store — all Supabase reads/writes the pipeline needs, behind
 * the service-role key. Every function is null-safe: when Supabase isn't
 * configured the orchestrator runs as an offline dry-run (prints, writes nothing).
 *
 * Writes here are the ONLY way scraped data enters the DB, and every performance
 * is written with review_status='pending' — nothing is ever published from the
 * crawl. Publishing happens later, server-side, from the Telegram webhook.
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import type { ExistingRow, IngestPerformance } from './types'
import type { ResolvedEntities } from './resolver'
import type { PerformanceNight } from '../../src/lib/types'
import { stampChecked } from '../../src/lib/checked-stamp'
import { planNightSync, STORED_NIGHT_COLUMNS, type NightCounts, type StoredNight } from '../../src/lib/night-review'

/** Service-role writer, or null when unconfigured (→ offline dry-run). */
export function getWriter(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) return null
  if (url.includes('placeholder') || key.includes('placeholder')) return null
  try {
    return createClient(url, key, { auth: { persistSession: false } })
  } catch {
    return null
  }
}

/** Per-source crawl state (hash/etag cache + auto-approve flag). */
export interface SourceState {
  slug: string
  listing_url: string | null
  feed_kind: string
  last_hash: string | null
  etag: string | null
  robots_ok: boolean
  tos_ok: boolean
  auto_approve: boolean
}

export async function getSourceState(
  client: SupabaseClient,
  slug: string
): Promise<SourceState | null> {
  const { data, error } = await client
    .from('ingest_sources')
    .select('slug, listing_url, feed_kind, last_hash, etag, robots_ok, tos_ok, auto_approve')
    .eq('slug', slug)
    .maybeSingle()
  if (error) throw error
  return (data as SourceState | null) ?? null
}

export async function saveSourceState(
  client: SupabaseClient,
  slug: string,
  patch: { last_hash?: string; etag?: string | null }
): Promise<void> {
  const { error } = await client.from('ingest_sources').upsert(
    {
      slug,
      ...patch,
      last_fetched: new Date().toISOString(),
    },
    { onConflict: 'slug' }
  )
  if (error) throw error
}

/** Every existing row for a source, keyed by id — the differ's DB snapshot. */
export async function fetchExistingForSource(
  client: SupabaseClient,
  sourceUrl: string
): Promise<Map<string, ExistingRow>> {
  // miss_count is migration 006; select it, but fall back gracefully so a crawl
  // run before the migration lands still works (misses just aren't tracked).
  let data: unknown
  let error: { message?: string } | null
  ;({ data, error } = await client
    .from('performances')
    .select('id, title, content_hash, start_date, end_date, price_range, miss_count, review_status')
    .eq('source_url', sourceUrl))
  if (error && /miss_count/.test(error.message ?? '')) {
    ;({ data, error } = await client
      .from('performances')
      .select('id, title, content_hash, start_date, end_date, price_range, review_status')
      .eq('source_url', sourceUrl))
  }
  if (error) throw error
  const map = new Map<string, ExistingRow>()
  for (const r of (data ?? []) as ExistingRow[]) map.set(r.id, r)
  return map
}

/**
 * Mark rows the crawl saw this run: reset their miss streak and stamp last_seen.
 * A lightweight UPDATE that touches ONLY miss_count/last_seen_at — never
 * review_status — so it can safely run over already-published rows. No-op
 * (warns once) before migration 006 adds the columns.
 */
export async function markSeen(client: SupabaseClient, ids: string[]): Promise<void> {
  if (!ids.length) return
  const { error } = await client
    .from('performances')
    .update({ miss_count: 0, last_seen_at: new Date().toISOString() })
    .in('id', ids)
  if (error && !/miss_count|last_seen_at/.test(errMsg(error))) {
    console.warn(`  ! markSeen failed: ${errMsg(error)}`)
  }
}

/**
 * Update the price of rows that are ALREADY PUBLISHED, in place. A price is not
 * a date: re-queueing a live show for approval because its cheapest remaining
 * seat moved (Hamburg's per-night ranges shift every week) took it off the site
 * for nothing. Dates still go through review; prices refresh silently.
 */
export async function updatePriceInPlace(
  client: SupabaseClient,
  rows: { id: string; price_range?: string | null; content_hash?: string | null }[]
): Promise<void> {
  for (const r of rows) {
    const { error } = await client
      .from('performances')
      .update({ price_range: r.price_range ?? null, content_hash: r.content_hash ?? null })
      .eq('id', r.id)
      .eq('review_status', 'published')
    if (error) console.warn(`  ! price update failed for ${r.id}: ${errMsg(error)}`)
  }
}

/**
 * Debounce cancellations. Given the rows absent from THIS run (with their current
 * miss_count), bump each by one; return the ids that have now been missing for
 * `threshold` consecutive runs and should actually be cancelled. Rows still under
 * the threshold are persisted with their incremented count and left published —
 * this is what stops a single flaky render from un-publishing a real show.
 */
export async function bumpMisses(
  client: SupabaseClient,
  candidates: { id: string; miss_count?: number }[],
  threshold: number
): Promise<string[]> {
  if (!candidates.length) return []
  const cancelIds: string[] = []
  const holdByValue = new Map<number, string[]>()
  for (const c of candidates) {
    const next = (c.miss_count ?? 0) + 1
    if (next >= threshold) cancelIds.push(c.id)
    else holdByValue.set(next, [...(holdByValue.get(next) ?? []), c.id])
  }
  // Persist the incremented streak for rows we're holding (not yet cancelling).
  for (const [value, ids] of holdByValue) {
    const { error } = await client.from('performances').update({ miss_count: value }).in('id', ids)
    if (error && !/miss_count/.test(errMsg(error))) {
      console.warn(`  ! bumpMisses(hold) failed: ${errMsg(error)}`)
    }
  }
  return cancelIds
}

/** Extract a readable message from any error value (Error, Supabase error object, or unknown). */
function errMsg(e: unknown): string {
  if (e instanceof Error) return e.message
  if (typeof e === 'object' && e !== null) {
    const o = e as Record<string, unknown>
    return (o.message as string) ?? (o.code as string) ?? JSON.stringify(e)
  }
  return String(e)
}

/** Upsert the resolved entity graph (people → works → venues → productions → credits). */
export async function upsertEntities(
  client: SupabaseClient,
  e: ResolvedEntities
): Promise<void> {
  // Order matters: works reference people (composer_id), productions reference
  // works/people, credits reference performances+people.
  // Entity graph tables exist only when migration 003 has been run. If they are
  // absent (42P01) we log a warning and continue — the performance rows are still
  // written and displayed; the graph is an enhancement, not a hard requirement.
  const safe = async (table: string, rows: unknown[], conflict: string): Promise<boolean> => {
    if (!rows.length) return true
    const { error } = await client.from(table).upsert(rows as never[], { onConflict: conflict })
    if (error) {
      const msg = errMsg(error)
      if ((error as unknown as Record<string, unknown>).code === '42P01') {
        console.warn(`  ! ${table} table missing (run migration 003 in Supabase SQL editor to enable entity graph)`)
      } else {
        console.warn(`  ! upsert ${table} failed: ${msg}`)
      }
      return false
    }
    return true
  }
  await safe('people', e.people, 'id')
  await safe('venues', e.venues, 'id')
  await safe('works', await dedupeWorkSlugs(client, e.works), 'id')
  await safe('productions', e.productions, 'id')
}

/**
 * Give a work a distinct public slug when the DB already holds a DIFFERENT work
 * under the same slug.
 *
 * buildGraph() only sees this run's company, so it can't know that, e.g., the
 * seeded ballet "The Nutcracker" already owns slug `nutcracker` when a crawl
 * produces an opera-kind row of the same title (`w-nutcracker-opera`). The
 * upsert then broke `works_slug_key`, the work row was never written, and every
 * production pointing at it failed its foreign key — on almost every run since
 * the graph tables went live. The id is untouched (productions reference it);
 * only the clashing slug gets the `-<kind>` suffix graph.ts itself uses for
 * same-run clashes.
 */
async function dedupeWorkSlugs(
  client: SupabaseClient,
  works: Array<Record<string, unknown>>
): Promise<Array<Record<string, unknown>>> {
  if (!works.length) return works
  // Candidate slugs per work: base, base-kind, base-kind-2 … -4. Fetch the owners
  // of ALL candidates at once so a suffixed slug is never handed to a work when
  // another work (in the DB or earlier in this batch) already holds it.
  const candidates = (w: Record<string, unknown>) => {
    const base = String(w.slug)
    const withKind = `${base}-${String(w.kind)}`
    return [base, withKind, `${withKind}-2`, `${withKind}-3`, `${withKind}-4`]
  }
  const all = [...new Set(works.flatMap(candidates))]
  const { data, error } = await client.from('works').select('id, slug').in('slug', all)
  if (error || !data) return works // table missing / transient — safe() reports it
  const owner = new Map((data as { id: string; slug: string }[]).map((r) => [r.slug, r.id]))
  return works.map((w) => {
    const id = String(w.id)
    const slug = candidates(w).find((c) => !owner.has(c) || owner.get(c) === id)
    if (!slug) return w // pathological — let safe() report the clash
    owner.set(slug, id)
    return slug === w.slug ? w : { ...w, slug }
  })
}

/** The `companies` table columns (migration 002). companies.ts carries extra
 *  editorial fields (e.g. `address`) the table does not have, so a full-object
 *  upsert would fail — this projection is what the DB accepts. */
const COMPANY_COLUMNS = [
  'id', 'slug', 'name', 'name_local', 'type', 'country', 'country_code', 'city',
  'lat', 'lng', 'website', 'instagram', 'venue', 'hero_image',
  'description_short', 'description', 'founded_year', 'is_active',
] as const

/**
 * Make sure a company row exists before its performances are written.
 *
 * A house added to src/data/companies.ts is not in Supabase until someone seeds
 * it — and the full seed would also overwrite curated performances. Without the
 * row, every performance write fails its `company_id` foreign key: PNB,
 * Washington, Finnish National, Hong Kong, NDT and Zürich were all extracted
 * correctly on 2026-12-03 and then lost at the last step. Insert-if-missing
 * only (`ignoreDuplicates`), so an existing row is never touched.
 */
export async function ensureCompany(
  client: SupabaseClient,
  company: Record<string, unknown> | undefined
): Promise<void> {
  if (!company) return
  const row: Record<string, unknown> = {}
  for (const col of COMPANY_COLUMNS) if (company[col] !== undefined) row[col] = company[col]
  const { error } = await client
    .from('companies')
    .upsert(row, { onConflict: 'id', ignoreDuplicates: true })
  if (error) console.warn(`  ! could not register company ${String(company.slug)}: ${errMsg(error)}`)
}

/** Upsert performance credits after the performances themselves exist. */
export async function upsertCredits(
  client: SupabaseClient,
  credits: ResolvedEntities['credits']
): Promise<void> {
  if (!credits.length) return
  const { error } = await client
    .from('performance_credits')
    .upsert(credits, { onConflict: 'performance_id,person_id,role' })
  if (error) {
    // performance_credits requires migration 003 — non-fatal, same as entity graph.
    console.warn(`  ! upsert performance_credits failed: ${errMsg(error)}`)
  }
}

/** The Performance columns we write — frozen fields + 003/004 provenance/diff. */
function toRow(p: IngestPerformance): Record<string, unknown> {
  return {
    id: p.id,
    company_id: p.company_id,
    company_slug: p.company_slug,
    title: p.title,
    title_original: p.title_original ?? null,
    kind: p.kind,
    composer: p.composer ?? null,
    choreographer: p.choreographer ?? null,
    start_date: p.start_date,
    end_date: p.end_date,
    venue: p.venue ?? null,
    ticket_url: p.ticket_url ?? null,
    affiliate_url: p.affiliate_url ?? null,
    description: p.description ?? null,
    image_url: p.image_url ?? null,
    price_range: p.price_range ?? null,
    is_featured: p.is_featured,
    work_id: p.work_id ?? null,
    production_id: p.production_id ?? null,
    venue_id: p.venue_id ?? null,
    price_min: p.price_min ?? null,
    price_max: p.price_max ?? null,
    currency: p.currency ?? null,
    price_eur_min: p.price_eur_min ?? null,
    search_text: p.search_text ?? null,
    source_url: p.source_url ?? null,
    content_hash: p.content_hash,
    confidence: p.confidence,
    change_kind: p.change_kind ?? null,
    // The review gate — ALWAYS pending from the crawl.
    review_status: 'pending',
  }
}

/** Write the run's performances as pending review. Returns the written ids.
 *
 * The public site reads ONLY the performances table — the entity-graph tables
 * (works/productions/venues) are a future-migration enhancement it does not
 * query. So the listing must NEVER be blocked by a graph hiccup. If the upsert
 * trips a foreign-key constraint (e.g. a works.slug collision between scraped
 * and seeded data left a work row un-written), we drop the optional graph FK
 * links and write the listing anyway. Display is unaffected; only the
 * not-yet-used graph linkage is degraded. */
export async function writePending(
  client: SupabaseClient,
  rows: IngestPerformance[]
): Promise<string[]> {
  if (!rows.length) return []
  const payload = rows.map(toRow)
  let { error } = await client
    .from('performances')
    .upsert(payload, { onConflict: 'id' })

  if (error && isForeignKeyError(error)) {
    console.warn(
      '  ! performances→entity-graph FK failed; writing listing WITHOUT graph links (work/production/venue)'
    )
    const stripped = payload.map((r) => ({
      ...r,
      work_id: null,
      production_id: null,
      venue_id: null,
    }))
    ;({ error } = await client.from('performances').upsert(stripped, { onConflict: 'id' }))
  }

  if (error) throw new Error(errMsg(error))
  return rows.map((r) => r.id)
}

/** True for a Postgres foreign-key violation (code 23503). */
function isForeignKeyError(error: unknown): boolean {
  const o = error as Record<string, unknown> | null
  if (!o) return false
  return o.code === '23503' || /foreign key/i.test(String(o.message ?? ''))
}

/** Publish rows directly (auto-approve path) — skips the review queue. */
export async function publishIds(client: SupabaseClient, ids: string[]): Promise<void> {
  if (!ids.length) return
  const { error } = await client
    .from('performances')
    .update({ review_status: 'published', last_verified: new Date().toISOString() })
    .in('id', ids)
  if (error) throw error
  await stampChecked(client, ids)
}

/**
 * Record that the crawl compared these runs with the official listing and found
 * them still matching (migration 014). Only already-published rows move; nothing
 * is published or edited. See src/lib/checked-stamp.ts.
 */
export async function markChecked(client: SupabaseClient, ids: string[]): Promise<number> {
  return stampChecked(client, ids)
}

/**
 * Hide rows instead of publishing them — what the publish guard decides for a
 * cancellation, an implausible date or a non-performance title.
 */
export async function rejectIds(client: SupabaseClient, ids: string[]): Promise<void> {
  if (!ids.length) return
  const { error } = await client
    .from('performances')
    .update({ review_status: 'rejected' })
    .in('id', ids)
  if (error) throw error
}

/** Record (or update) the Telegram digest batch — the approval state machine. */
export async function recordBatch(
  client: SupabaseClient,
  batch: {
    id: string
    company_slug: string
    run_id: string
    telegram_chat_id?: string | null
    telegram_message_id?: string | null
    performance_ids: string[]
    counts: Record<string, number>
  }
): Promise<void> {
  const { error } = await client.from('ingest_batches').upsert(
    {
      id: batch.id,
      company_slug: batch.company_slug,
      run_id: batch.run_id,
      telegram_chat_id: batch.telegram_chat_id ?? null,
      telegram_message_id: batch.telegram_message_id ?? null,
      status: 'sent',
      performance_ids: batch.performance_ids,
      counts: batch.counts,
    },
    { onConflict: 'id' }
  )
  if (error) {
    // ingest_batches requires migration 004 — non-fatal.
    console.warn(`  ! recordBatch failed: ${errMsg(error)}`)
  }
}

/**
 * Mark cancelled rows as pending review WITHOUT touching their other fields —
 * cancellation is a state the owner confirms, never a silent unpublish.
 */
export async function markCancelledPending(
  client: SupabaseClient,
  ids: string[]
): Promise<void> {
  if (!ids.length) return
  const { error } = await client
    .from('performances')
    .update({ review_status: 'pending', change_kind: 'cancelled' })
    .in('id', ids)
    .eq('review_status', 'published')
  if (error) console.warn(`  ! markCancelledPending failed: ${errMsg(error)}`)
}

/**
 * Stage this crawl's nights for review (spec: performance-nights-spec.md).
 * Only runs whose page listed their nights are touched; new nights are written
 * `pending`, changes to published nights wait in `pending_change`, nights gone
 * from the page are staged as removals. Nothing here publishes.
 *
 * Returns the runs with something to review and what changed, for the digest.
 * Non-fatal: if the table is missing (migration 010/012 not applied) the crawl
 * carries on with runs only.
 */
export async function syncNights(
  client: SupabaseClient,
  runs: { id: string; nights?: PerformanceNight[] }[],
  sourceUrl: string | null,
  today: string = new Date().toISOString().slice(0, 10)
): Promise<Map<string, NightCounts>> {
  const changed = new Map<string, NightCounts>()
  const withNights = runs.filter((r) => r.nights && r.nights.length > 0)
  if (!withNights.length) return changed

  const stored = new Map<string, StoredNight[]>()
  for (let i = 0; i < withNights.length; i += 100) {
    const ids = withNights.slice(i, i + 100).map((r) => r.id)
    const { data, error } = await client.from('performance_nights').select(STORED_NIGHT_COLUMNS).in('performance_id', ids)
    if (error) {
      console.warn(`  ! nights not staged (${errMsg(error)}) — apply migrations 010 + 012`)
      return changed
    }
    for (const n of (data ?? []) as unknown as StoredNight[]) {
      const list = stored.get(n.performance_id) ?? []
      list.push({ ...n, start_time: n.start_time ? n.start_time.slice(0, 5) : null })
      stored.set(n.performance_id, list)
    }
  }

  for (const run of withNights) {
    const plan = planNightSync(run.id, run.nights!, stored.get(run.id) ?? [], { today, sourceUrl })
    try {
      if (plan.inserts.length) {
        const { error } = await client.from('performance_nights').insert(plan.inserts)
        if (error) throw error
      }
      for (const u of plan.updates) {
        const { error } = await client.from('performance_nights').update(u.patch).eq('id', u.id)
        if (error) throw error
      }
      if (plan.deletes.length) {
        const { error } = await client.from('performance_nights').delete().in('id', plan.deletes).eq('review_status', 'pending')
        if (error) throw error
      }
    } catch (err) {
      console.warn(`  ! nights for ${run.id} not staged: ${errMsg(err)}`)
      continue
    }
    const c = plan.counts
    // Held removals stage nothing, so there is nothing to approve: warn, don't
    // queue a digest line whose approval would do nothing (or block auto-approve).
    if (c.removalsHeld) console.warn(`  ! ${run.id}: ${c.removalsHeld} published nights missing from the page — held, nothing staged (check the crawl)`)
    if (c.added || c.changed || c.removed || c.cast) changed.set(run.id, c)
  }
  return changed
}
