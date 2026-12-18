/**
 * Data access layer — the only module UI code and API routes may use to
 * read companies & performances.
 *
 * Resolution order:
 *   1. Supabase (when NEXT_PUBLIC_SUPABASE_URL is configured and reachable)
 *   2. Curated static dataset (src/data/) — guaranteed fallback so the site
 *      is never empty, even with no database.
 *
 * Fallback rules (all silent — never throw to the caller):
 *   - env vars missing OR containing 'placeholder'  → static
 *   - any query throws or exceeds the 3s timeout     → static
 *   - the "supabase is unreachable" decision is cached for the process so we
 *     don't pay the timeout cost on every request after the first failure.
 *
 * The exported function signatures (getCompanies / getCompanyBySlug /
 * getPerformances) are the FROZEN contract — do not change them.
 */

import type {
  Company,
  Performance,
  PerformanceNight,
  PerformanceQuery,
  PerformanceWithCompany,
} from './types'
import { companies as staticCompanies } from '@/data/companies'
import { performances as staticPerformances } from '@/data/performances'
import { performanceNights as staticNights } from '@/data/performance-nights'
import { getSupabaseClient } from './supabase'
import { playsIn } from './nights'
import { isWithheld } from './freshness'

const QUERY_TIMEOUT_MS = 3000

/**
 * Per-process memo of whether Supabase is reachable.
 *   null    → not yet probed
 *   false   → known unreachable / unconfigured → always use static
 *   true    → reachable
 */
let supabaseReachable: boolean | null = null

/** Wrap a promise so it rejects if it does not settle within `ms`. */
function withTimeout<T>(promise: PromiseLike<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error('supabase query timed out')),
      ms
    )
    Promise.resolve(promise).then(
      (value) => {
        clearTimeout(timer)
        resolve(value)
      },
      (err) => {
        clearTimeout(timer)
        reject(err)
      }
    )
  })
}

/**
 * True once Supabase has answered a query in this process and has not since
 * failed. Lets offline tooling (scripts/social-week.ts) refuse to publish from
 * the static floor. Additive — the frozen getters are unchanged.
 */
export function supabaseAnswered(): boolean {
  return supabaseReachable === true
}

/** Mark Supabase unreachable for the rest of this process. */
function markUnreachable(): null {
  supabaseReachable = false
  return null
}

/**
 * Returns a usable Supabase client, or null if we should use static data.
 * Honors the cached "unreachable" decision.
 */
function activeClient() {
  if (supabaseReachable === false) return null
  return getSupabaseClient()
}

/**
 * Whether Supabase has the performance_nights table (migration 010). Until it
 * is applied, embedding nights would fail the whole performances query, so on
 * the first such error we stop asking for them — runs then read as "nights to
 * be confirmed", which is the honest state anyway.
 */
let nightsEmbed = true

const NIGHT_FIELDS =
  'performance_id, date, start_time, status, venue, ticket_url, cast:cast_members, cast_announced_on, note, source_url, last_verified'

/** Sort a run's nights (date, then curtain) and normalise "19:30:00" → "19:30". */
function tidyNights(nights: PerformanceNight[] | null | undefined): PerformanceNight[] | undefined {
  if (!nights || nights.length === 0) return undefined
  return nights
    .map((n) => ({ ...n, start_time: n.start_time ? n.start_time.slice(0, 5) : null }))
    .sort((a, b) => a.date.localeCompare(b.date) || (a.start_time ?? '').localeCompare(b.start_time ?? ''))
}

/* ------------------------------------------------------------------ */
/* Static-dataset helpers (the guaranteed floor)                       */
/* ------------------------------------------------------------------ */

function staticGetCompanies(): Company[] {
  return [...staticCompanies].sort((a, b) => a.name.localeCompare(b.name))
}

function staticGetCompanyBySlug(slug: string): Company | null {
  return staticCompanies.find((c) => c.slug === slug) ?? null
}

function staticGetPerformances(
  query: PerformanceQuery
): PerformanceWithCompany[] {
  const byId = new Map(staticCompanies.map((c) => [c.id, c]))
  const nightsById = new Map<string, PerformanceNight[]>()
  for (const n of staticNights) {
    const list = nightsById.get(n.performance_id)
    if (list) list.push(n)
    else nightsById.set(n.performance_id, [n])
  }
  return staticPerformances
    .filter((p) => {
      if (query.company_slug && p.company_slug !== query.company_slug) return false
      if (query.kind && p.kind !== query.kind) return false
      if (query.featured_only && !p.is_featured) return false
      if (query.country) {
        const company = byId.get(p.company_id)
        if (!company || company.country !== query.country) return false
      }
      // Overlap test: run intersects [start_date, end_date]
      if (query.start_date && p.end_date < query.start_date) return false
      if (query.end_date && p.start_date > query.end_date) return false
      return true
    })
    .map((p) => ({ ...p, nights: tidyNights(nightsById.get(p.id)), company: byId.get(p.company_id)! }))
    .filter((p) => p.company)
    .filter((p) => inWindow(p, query))
    .sort((a, b) => a.start_date.localeCompare(b.start_date))
}

/* ------------------------------------------------------------------ */
/* Public API (frozen signatures)                                      */
/* ------------------------------------------------------------------ */

export async function getCompanies(): Promise<Company[]> {
  const client = activeClient()
  if (!client) return staticGetCompanies()

  try {
    const { data, error } = await withTimeout(
      client
        .from('companies')
        .select('*')
        .eq('is_active', true)
        .order('name'),
      QUERY_TIMEOUT_MS
    )
    if (error) throw error
    supabaseReachable = true
    if (!data || data.length === 0) return staticGetCompanies()
    return data as Company[]
  } catch {
    markUnreachable()
    return staticGetCompanies()
  }
}

export async function getCompanyBySlug(slug: string): Promise<Company | null> {
  const client = activeClient()
  if (!client) return staticGetCompanyBySlug(slug)

  try {
    const { data, error } = await withTimeout(
      client.from('companies').select('*').eq('slug', slug).maybeSingle(),
      QUERY_TIMEOUT_MS
    )
    if (error) throw error
    supabaseReachable = true
    // A successful query that returns no row means the company genuinely
    // does not exist in Supabase — but to keep the site coherent we still
    // fall back to the static record if one exists.
    return (data as Company | null) ?? staticGetCompanyBySlug(slug)
  } catch {
    markUnreachable()
    return staticGetCompanyBySlug(slug)
  }
}

export async function getPerformances(
  query: PerformanceQuery = {}
): Promise<PerformanceWithCompany[]> {
  return loadPerformances(query)
}

/**
 * Narrow reads for a single performance page — the same rows getPerformances()
 * would return, filtered in the database instead of after loading every run.
 * Additive: the frozen getters above are unchanged.
 *   - `id`:      the one run with this id (or none).
 *   - `endFrom`: every run whose stored end_date is on/after this ISO date —
 *                a raw end_date test, NOT a "plays in" window (see inWindow).
 */
interface Narrow {
  id?: string
  endFrom?: string
}

/** One published run by id, or null. Same row, same shape as getPerformances().find(). */
export async function getPerformanceById(id: string): Promise<PerformanceWithCompany | null> {
  const rows = await loadPerformances({}, { id })
  return rows.find((p) => p.id === id) ?? null
}

/** Every published run with end_date >= `date` (ISO), ordered by start_date. */
export async function getPerformancesEndingFrom(date: string): Promise<PerformanceWithCompany[]> {
  return loadPerformances({}, { endFrom: date })
}

function narrowStatic(query: PerformanceQuery, narrow?: Narrow): PerformanceWithCompany[] {
  const rows = staticGetPerformances(query)
  if (!narrow) return rows
  return rows.filter(
    (p) => (narrow.id == null || p.id === narrow.id) && (narrow.endFrom == null || p.end_date >= narrow.endFrom)
  )
}

async function loadPerformances(query: PerformanceQuery, narrow?: Narrow): Promise<PerformanceWithCompany[]> {
  const client = activeClient()
  if (!client) return narrowStatic(query, narrow)

  try {
    return await queryPerformances(client, query, nightsEmbed, narrow)
  } catch (err) {
    // Migration 010 not applied yet: retry once without nights, and stop asking.
    if (nightsEmbed && isNightsSchemaError(err)) {
      nightsEmbed = false
      try {
        return await queryPerformances(client, query, false, narrow)
      } catch {
        /* fall through to the static floor */
      }
    }
    markUnreachable()
    return narrowStatic(query, narrow)
  }
}

/** Missing table/relationship/column/grant for performance_nights (migration 010 not applied). */
function isNightsSchemaError(err: unknown): boolean {
  const code = (err as { code?: string } | null)?.code
  const text = errorText(err)
  return /performance_nights|cast_members/i.test(text) || (!!code && ['PGRST200', '42P01'].includes(code) && /night/i.test(text))
}

function errorText(err: unknown): string {
  if (!err || typeof err !== 'object') return String(err)
  const e = err as { message?: string; details?: string; hint?: string }
  return [e.message, e.details, e.hint].filter(Boolean).join(' ')
}

async function queryPerformances(
  client: NonNullable<ReturnType<typeof activeClient>>,
  query: PerformanceQuery,
  withNights: boolean,
  narrow?: Narrow
): Promise<PerformanceWithCompany[]> {
  // Embed the related company so we can both filter by country and return
  // the joined company object. `!inner` keeps it an inner join. Published
  // nights ride along (RLS only exposes approved ones).
  let builder = client
    .from('performances')
    .select(withNights ? `*, company:companies!inner(*), nights:performance_nights(${NIGHT_FIELDS})` : '*, company:companies!inner(*)')
    // Only owner-approved rows are ever public. Scraped rows land as
    // 'pending' and must be approved (via Telegram) before they appear.
    // Seed rows default to 'published' (migration 002), so this is a no-op
    // for the curated dataset.
    .eq('review_status', 'published')

  if (query.company_slug) {
    builder = builder.eq('company.slug', query.company_slug)
  }
  if (query.kind) builder = builder.eq('kind', query.kind)
  if (query.featured_only) builder = builder.eq('is_featured', true)
  if (query.country) builder = builder.eq('company.country', query.country)
  // Overlap: run.end_date >= start AND run.start_date <= end
  if (query.start_date) builder = builder.gte('end_date', query.start_date)
  if (query.end_date) builder = builder.lte('start_date', query.end_date)
  if (narrow?.id != null) builder = builder.eq('id', narrow.id)
  if (narrow?.endFrom != null) builder = builder.gte('end_date', narrow.endFrom)

  const { data, error } = await withTimeout(
    builder.order('start_date', { ascending: true }),
    QUERY_TIMEOUT_MS
  )
  if (error) throw error
  supabaseReachable = true
  if (!data) return narrowStatic(query, narrow)

  // Normalize the embedded company key and shape.
  type Row = Performance & { company: Company | Company[]; nights?: PerformanceNight[] | null }
  return (data as unknown as Row[]).map((row) => {
    const company = Array.isArray(row.company) ? row.company[0] : row.company
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { company: _omitted, nights, ...perf } = row
    return { ...perf, nights: tidyNights(nights), company } as PerformanceWithCompany
  })
    .filter((p) => p.company)
    .filter((p) => inWindow(p, query))
    // Freshness (owner's rule, src/lib/freshness.ts): a live run we have not
    // checked against the house for 90 days is withheld from every list — an
    // empty slot is better than a date that may have moved. Its own page stays
    // reachable by id (with the warning), and ended runs are the record.
    // Only once migration 014 is live (the row carries the column, even null):
    // before it, `last_verified` alone would read most live runs as stale.
    .filter((p) => narrow?.id != null || p.end_date < today() || !isWithheld(p))
}

/** Today's ISO date (UTC) — enough for "has this run ended?". */
function today(): string {
  return new Date().toISOString().slice(0, 10)
}

/**
 * A date window means "on stage in it": a run whose nights are published must
 * have a real night inside the window, not just a span that overlaps it.
 */
function inWindow(p: PerformanceWithCompany, q: PerformanceQuery): boolean {
  if (!q.start_date && !q.end_date) return true
  return playsIn(p, q.start_date, q.end_date)
}
