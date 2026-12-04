/**
 * Performance nights through the review gate — ONE definition shared by the
 * crawl (what to stage), the terminal review, the Telegram webhook and the
 * auto-approve path (what an approval means). Same rule as review-guard.ts:
 * Telegram and the terminal must never diverge on what an approval publishes.
 *
 * Lifecycle of a night (table performance_nights, migrations 010 + 012):
 *   • new night from the crawl      → row with review_status 'pending'
 *   • change to a PUBLISHED night   → the live row is untouched; the change waits
 *     in pending_change (change_kind 'changed'), so the site never shows an
 *     unapproved cast or time — and never loses the night while it waits
 *   • published night gone from the house's page (and still ahead)
 *                                   → pending_change {status:'cancelled'},
 *     change_kind 'removed' — the owner confirms, exactly like a cancellation
 *   • approve → guard → apply; reject → pending rows rejected, staged changes dropped
 *
 * Pure planning + thin Supabase helpers; no Next.js imports (scripts use it too).
 * Spec: docs/features/performance-nights-spec.md.
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import type { CastCredit, NightStatus, PerformanceNight } from './types'

/** A night as stored (DB column names). */
export interface StoredNight {
  id: string
  performance_id: string
  date: string
  start_time: string | null
  status: NightStatus
  venue: string | null
  ticket_url: string | null
  cast_members: CastCredit[] | null
  cast_announced_on: string | null
  note: string | null
  source_url: string | null
  content_hash: string
  review_status: 'pending' | 'published' | 'rejected'
  change_kind: 'new' | 'changed' | 'removed' | null
  pending_change: Partial<NightFields> | null
  /** A staged change the owner rejected (its content_hash, or `removed:<live hash>`) — never re-proposed. */
  rejected_hash?: string | null
  updated_at?: string
}

/** The fields a crawl may set or change on a night. */
export interface NightFields {
  date: string
  start_time: string | null
  status: NightStatus
  venue: string | null
  ticket_url: string | null
  cast_members: CastCredit[]
  cast_announced_on: string | null
  source_url: string | null
  content_hash: string
}

export const STORED_NIGHT_COLUMNS =
  'id, performance_id, date, start_time, status, venue, ticket_url, cast_members, cast_announced_on, note, source_url, content_hash, review_status, change_kind, pending_change, rejected_hash, updated_at'

/** The marker a rejected removal leaves, tied to the live version it would have cancelled. */
export const removedMarker = (liveHash: string) => `removed:${liveHash}`

/** HH:MM from "19:30" or "19:30:00"; null stays null. */
const hm = (t: string | null | undefined) => (t ? t.slice(0, 5) : null)
const key = (date: string, time: string | null | undefined) => `${date}|${hm(time) ?? ''}`

/** Deterministic, dependency-free hash (FNV-1a, two seeds → 16 hex chars). */
function fnv(s: string, seed: number): string {
  let h = seed >>> 0
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 0x01000193) >>> 0
  }
  return h.toString(16).padStart(8, '0')
}

/** Hash of the fields that matter to a traveller — a change here is a change to review. */
export function nightHash(
  n: Pick<NightFields, 'date' | 'start_time' | 'status' | 'venue' | 'ticket_url'> & { cast_members: CastCredit[] | null }
): string {
  const cast = (n.cast_members ?? []).map((c) => `${c.role ?? ''}=${c.name}`).join(';')
  const s = [n.date, hm(n.start_time) ?? '', n.status, n.venue ?? '', n.ticket_url ?? '', cast].join('|')
  return fnv(s, 0x811c9dc5) + fnv(s, 0x01000193)
}

/** A crawled night → the fields we store. */
export function toFields(n: PerformanceNight, sourceUrl: string | null): NightFields {
  const f: NightFields = {
    date: n.date,
    start_time: hm(n.start_time),
    status: n.status,
    venue: n.venue ?? null,
    ticket_url: n.ticket_url ?? null,
    cast_members: n.cast ?? [],
    cast_announced_on: n.cast_announced_on ?? null,
    source_url: n.source_url ?? sourceUrl,
    content_hash: '',
  }
  f.content_hash = nightHash(f)
  return f
}

export interface NightCounts {
  added: number
  changed: number
  removed: number
  /** Nights whose principal cast was announced or changed. */
  cast: number
  /** Removals NOT staged because too many nights vanished at once (likely a broken crawl). */
  removalsHeld: number
}

export interface NightPlan {
  inserts: (NightFields & { performance_id: string; review_status: 'pending'; change_kind: 'new' })[]
  /** Row updates by id (pending rows edited in place, or staged changes on published rows). */
  updates: { id: string; patch: Record<string, unknown> }[]
  /** Pending (never published) nights no longer on the page — removed outright. */
  deletes: string[]
  counts: NightCounts
}

/** More than this share of a run's future published nights vanishing at once is treated as a broken crawl. */
export const MAX_REMOVAL_SHARE = 0.5

const castKey = (c: CastCredit[] | null | undefined) => (c ?? []).map((x) => `${x.role ?? ''}=${x.name}`).join(';')

/**
 * What a crawl of ONE run's nights should write, given what is stored.
 * Only called for a run whose page listed its nights; a run without nights in
 * this crawl leaves its stored nights untouched.
 */
export function planNightSync(
  performanceId: string,
  incoming: PerformanceNight[],
  stored: StoredNight[],
  opts: { today: string; sourceUrl: string | null }
): NightPlan {
  const plan: NightPlan = {
    inserts: [],
    updates: [],
    deletes: [],
    counts: { added: 0, changed: 0, removed: 0, cast: 0, removalsHeld: 0 },
  }
  const byKey = new Map(stored.map((s) => [key(s.date, s.start_time), s]))
  const matched = new Set<string>()
  const incomingKeys = new Set(incoming.map((n) => key(n.date, n.start_time)))

  for (const n of incoming) {
    const f = toFields(n, opts.sourceUrl)
    let s = byKey.get(key(f.date, f.start_time))
    // Same date, different curtain (19:30 → 19:00, or a time added to an untimed
    // night): if exactly one stored night that date has no counterpart on the
    // page and exactly one new night appeared that date, it is the SAME night
    // changing time — never a cancellation plus a new night.
    if (!s) {
      const orphans = stored.filter(
        (x) => x.date === f.date && !matched.has(x.id) && !incomingKeys.has(key(x.date, x.start_time))
      )
      const newcomers = incoming.filter((m) => m.date === f.date && !byKey.has(key(m.date, m.start_time)))
      if (orphans.length === 1 && newcomers.length === 1) s = orphans[0]
    }
    if (!s) {
      plan.inserts.push({ ...f, performance_id: performanceId, review_status: 'pending', change_kind: 'new' })
      plan.counts.added += 1
      if (f.cast_members.length) plan.counts.cast += 1
      continue
    }
    matched.add(s.id)
    if (s.content_hash === f.content_hash && !s.pending_change) continue
    if (s.content_hash === f.content_hash && s.pending_change) {
      // The page went back to what is live: drop the staged change.
      plan.updates.push({ id: s.id, patch: { pending_change: null, change_kind: null } })
      continue
    }
    const castChanged = castKey(s.cast_members) !== castKey(f.cast_members) && f.cast_members.length > 0
    if (s.review_status === 'published') {
      // Live night: stage the change, never touch what the site shows.
      if (s.pending_change && (s.pending_change as NightFields).content_hash === f.content_hash) continue
      // The owner already said no to exactly this version.
      if (s.rejected_hash === f.content_hash) continue
      plan.updates.push({ id: s.id, patch: { pending_change: f, change_kind: 'changed' } })
      plan.counts.changed += 1
      if (castChanged) plan.counts.cast += 1
    } else if (s.review_status === 'rejected') {
      // The owner rejected this night as it was; a DIFFERENT version is proposed afresh.
      plan.updates.push({ id: s.id, patch: { ...f, review_status: 'pending', change_kind: 'new', pending_change: null } })
      plan.counts.added += 1
      if (f.cast_members.length) plan.counts.cast += 1
    } else {
      // Still pending: just refresh it in place.
      plan.updates.push({ id: s.id, patch: { ...f } })
      if (castChanged) plan.counts.cast += 1
    }
  }

  // Nights gone from the page. Past nights are history — houses drop them from
  // listings — so only nights still ahead count as removed.
  const gone = stored.filter((s) => !matched.has(s.id) && s.date >= opts.today)
  const liveAhead = stored.filter((s) => s.review_status === 'published' && s.status !== 'cancelled' && s.date >= opts.today)
  const liveGone = gone.filter(
    (s) =>
      s.review_status === 'published' &&
      s.status !== 'cancelled' &&
      s.change_kind !== 'removed' &&
      s.rejected_hash !== removedMarker(s.content_hash)
  )
  for (const s of gone) if (s.review_status === 'pending') plan.deletes.push(s.id)
  if (liveGone.length && liveGone.length > liveAhead.length * MAX_REMOVAL_SHARE && liveGone.length > 1) {
    plan.counts.removalsHeld = liveGone.length
  } else {
    for (const s of liveGone) {
      plan.updates.push({ id: s.id, patch: { pending_change: { status: 'cancelled' }, change_kind: 'removed' } })
      plan.counts.removed += 1
    }
  }
  return plan
}

/** "3 nights added · cast for 2 · 1 removed" — for the digest and the terminal. */
export function describeNightCounts(c: NightCounts): string {
  const parts: string[] = []
  const n = (k: number, w: string) => `${k} ${k === 1 ? w : `${w}s`}`
  if (c.added) parts.push(`${n(c.added, 'night')} added`)
  if (c.changed) parts.push(`${n(c.changed, 'night')} changed`)
  if (c.cast) parts.push(`cast for ${n(c.cast, 'night')}`)
  if (c.removed) parts.push(`${n(c.removed, 'night')} gone from the page`)
  if (c.removalsHeld) parts.push(`${n(c.removalsHeld, 'night')} missing — held (crawl looked broken)`)
  return parts.join(' · ')
}

/* ------------------------------------------------------------------ */
/* The publish guard for nights                                         */
/* ------------------------------------------------------------------ */

export type NightHiddenReason = 'outside-run' | 'implausible-time' | 'implausible-date' | 'crowded-date'

/** The earliest and latest plausible curtain (matinées from 10:00, late shows to 23:30). */
export const EARLIEST_CURTAIN = '10:00'
export const LATEST_CURTAIN = '23:30'

/**
 * Why a night (in the state it would have AFTER approval) must not go live.
 * `sameDate` = how many live-or-approving nights the run would have that date.
 */
export function guardNight(
  run: { start_date: string; end_date: string },
  n: { date: string; start_time: string | null },
  sameDate: number
): NightHiddenReason | null {
  const y = parseInt(n.date.slice(0, 4), 10)
  if (!Number.isFinite(y) || y < 2025 || y > 2035) return 'implausible-date'
  // A day's slack either side: a run's stored span can lag one crawl behind its nights.
  const lo = shift(run.start_date, -1)
  const hi = shift(run.end_date, 1)
  if (n.date < lo || n.date > hi) return 'outside-run'
  const t = hm(n.start_time)
  if (t && (t < EARLIEST_CURTAIN || t > LATEST_CURTAIN)) return 'implausible-time'
  if (sameDate > 2) return 'crowded-date'
  return null
}

function shift(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

export interface NightPublishResult {
  published: number
  applied: number
  removed: number
  hidden: { id: string; reason: NightHiddenReason }[]
}

/** "4 nights live · cast updated for 2 · 1 withheld (curtain time)" */
export function describeNightPublish(r: NightPublishResult): string {
  const parts: string[] = []
  if (r.published) parts.push(`${r.published} night${r.published === 1 ? '' : 's'} live`)
  if (r.applied) parts.push(`${r.applied} night${r.applied === 1 ? '' : 's'} updated`)
  if (r.removed) parts.push(`${r.removed} night${r.removed === 1 ? '' : 's'} taken off`)
  if (r.hidden.length) parts.push(`${r.hidden.length} withheld`)
  return parts.join(' · ')
}

/**
 * Approve the nights awaiting review for these runs — only runs that are
 * PUBLISHED after the run-level decision (a night never goes live under a
 * hidden run). Each night is judged in its post-approval state by guardNight;
 * a failing new night is rejected, a failing staged change is dropped.
 */
export async function publishNightsFor(
  client: SupabaseClient,
  performanceIds: string[],
  opts: {
    now?: Date
    /**
     * Approve exactly what was shown: a night a later crawl touched after this
     * moment (the digest's send time) is left waiting for the next digest.
     */
    notAfter?: string | null
  } = {}
): Promise<NightPublishResult> {
  const now = opts.now ?? new Date()
  const result: NightPublishResult = { published: 0, applied: 0, removed: 0, hidden: [] }
  if (!performanceIds.length) return result
  const { data: runs, error: runErr } = await client
    .from('performances')
    .select('id, start_date, end_date, review_status')
    .in('id', performanceIds)
    .eq('review_status', 'published')
  if (runErr || !runs?.length) return result
  const runById = new Map((runs as { id: string; start_date: string; end_date: string }[]).map((r) => [r.id, r]))

  const { data, error } = await client
    .from('performance_nights')
    .select(STORED_NIGHT_COLUMNS)
    .in('performance_id', [...runById.keys()])
    .neq('review_status', 'rejected')
  if (error) {
    // Table missing (migration 010/012 not applied) — nights simply wait.
    return result
  }
  const nights = (data ?? []) as unknown as StoredNight[]
  const cutoff = opts.notAfter ? Date.parse(opts.notAfter) : NaN
  const seen = (n: StoredNight) => !Number.isFinite(cutoff) || !n.updated_at || Date.parse(n.updated_at) <= cutoff
  const awaiting = nights.filter((n) => (n.review_status === 'pending' || n.pending_change) && seen(n))

  // Post-approval state of every night, to count crowded dates.
  const final = (n: StoredNight) => ({ ...n, ...(n.pending_change ?? {}) }) as StoredNight
  const perDate = new Map<string, number>()
  for (const n of nights.map(final)) {
    if (n.status === 'cancelled') continue
    const k = `${n.performance_id}|${n.date}`
    perDate.set(k, (perDate.get(k) ?? 0) + 1)
  }

  const stamp = now.toISOString()
  const publishNew: string[] = []
  const rejectNew: string[] = []
  const clearStaged: { id: string; rejected: string }[] = []
  const patches: { id: string; patch: Record<string, unknown> }[] = []

  for (const n of awaiting) {
    const run = runById.get(n.performance_id)!
    const f = final(n)
    // A cancelled night never crowds a date, but its date must still be real and inside the run.
    const sameDate = f.status === 'cancelled' ? 0 : perDate.get(`${n.performance_id}|${f.date}`) ?? 0
    const reason = guardNight(run, f.status === 'cancelled' ? { date: f.date, start_time: null } : f, sameDate)
    if (n.review_status === 'pending') {
      if (reason) {
        rejectNew.push(n.id)
        result.hidden.push({ id: n.id, reason })
      } else {
        publishNew.push(n.id)
      }
    } else if (n.pending_change) {
      if (reason) {
        clearStaged.push({ id: n.id, rejected: stagedHash(n) })
        result.hidden.push({ id: n.id, reason })
      } else {
        // The live row becomes the approved version — its hash too, so a later
        // crawl compares against what is now on the site (a relisted night
        // reopens a cancellation instead of matching the old hash forever).
        patches.push({
          id: n.id,
          patch: {
            ...n.pending_change,
            content_hash: nightHash(f),
            pending_change: null,
            change_kind: null,
            rejected_hash: null,
            last_verified: stamp,
          },
        })
        if (n.change_kind === 'removed') result.removed += 1
        else result.applied += 1
      }
    }
  }

  // Count only what actually landed — a receipt must never claim a write that failed.
  if (publishNew.length) {
    const { data: done, error: e } = await client
      .from('performance_nights')
      .update({ review_status: 'published', change_kind: null, last_verified: stamp })
      .in('id', publishNew)
      .eq('review_status', 'pending')
      .select('id')
    result.published = e ? 0 : done?.length ?? 0
  }
  if (rejectNew.length) {
    await client.from('performance_nights').update({ review_status: 'rejected', change_kind: null }).in('id', rejectNew).eq('review_status', 'pending')
  }
  for (const c of clearStaged) {
    await client
      .from('performance_nights')
      .update({ pending_change: null, change_kind: null, rejected_hash: c.rejected })
      .eq('id', c.id)
  }
  for (const p of patches) {
    const { error: e } = await client.from('performance_nights').update(p.patch).eq('id', p.id)
    if (e) {
      if (p.patch.status === 'cancelled') result.removed -= 1
      else result.applied -= 1
    }
  }
  return result
}

/** What a rejected staged change is remembered as (so the next crawl does not re-propose it). */
function stagedHash(n: StoredNight): string {
  if (n.change_kind === 'removed') return removedMarker(n.content_hash)
  return (n.pending_change as NightFields | null)?.content_hash ?? removedMarker(n.content_hash)
}

/** Reject the nights awaiting review for these runs: pending rows hidden, staged changes dropped. */
export async function rejectNightsFor(client: SupabaseClient, performanceIds: string[]): Promise<void> {
  if (!performanceIds.length) return
  await client
    .from('performance_nights')
    .update({ review_status: 'rejected', change_kind: null })
    .in('performance_id', performanceIds)
    .eq('review_status', 'pending')
  // Staged changes to live nights: drop them AND remember the version refused,
  // so the next crawl does not send the owner the same question again.
  const { data } = await client
    .from('performance_nights')
    .select(STORED_NIGHT_COLUMNS)
    .in('performance_id', performanceIds)
    .not('pending_change', 'is', null)
  for (const n of (data ?? []) as unknown as StoredNight[]) {
    await client
      .from('performance_nights')
      .update({ pending_change: null, change_kind: null, rejected_hash: stagedHash(n) })
      .eq('id', n.id)
  }
}

/** Runs with nights awaiting review (new nights or staged changes), optionally for one company. */
export async function runsWithAwaitingNights(
  client: SupabaseClient,
  companySlug?: string
): Promise<Map<string, { added: number; changed: number; removed: number }>> {
  const out = new Map<string, { added: number; changed: number; removed: number }>()
  let q = client
    .from('performance_nights')
    .select('performance_id, review_status, change_kind, run:performances!inner(company_slug)')
    .or('review_status.eq.pending,pending_change.not.is.null')
  if (companySlug) q = q.eq('run.company_slug', companySlug)
  const { data, error } = await q
  if (error || !data) return out
  for (const n of data as unknown as { performance_id: string; review_status: string; change_kind: string | null }[]) {
    const c = out.get(n.performance_id) ?? { added: 0, changed: 0, removed: 0 }
    if (n.review_status === 'pending') c.added += 1
    else if (n.change_kind === 'removed') c.removed += 1
    else c.changed += 1
    out.set(n.performance_id, c)
  }
  return out
}

/** "2 nights to add · 1 change · 1 gone" — one line per run awaiting night review. */
export function describeAwaiting(c: { added: number; changed: number; removed: number }): string {
  const parts: string[] = []
  if (c.added) parts.push(`${c.added} night${c.added === 1 ? '' : 's'} to add`)
  if (c.changed) parts.push(`${c.changed} change${c.changed === 1 ? '' : 's'} (time/cast)`)
  if (c.removed) parts.push(`${c.removed} gone from the page`)
  return parts.join(' · ')
}
