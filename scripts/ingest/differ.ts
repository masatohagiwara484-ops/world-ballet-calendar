/**
 * The Differ — classifies each incoming performance against what the DB already
 * holds for the same source, and detects cancellations.
 *
 * Pure & deterministic: it takes the incoming normalized rows plus a snapshot of
 * existing rows keyed by id, and returns the same rows tagged with a
 * `change_kind`, plus synthetic 'cancelled' rows for ids that were previously
 * seen from this source but are absent this run.
 *
 * TRUST RULE (enforced downstream, asserted here for clarity): 'date-changed'
 * and 'cancelled' ALWAYS route to manual review — they are the changes that
 * break a traveller's plans, so they are never auto-approved.
 */
import type { ChangeKind, ExistingRow, IngestPerformance } from './types'

export interface DiffOutcome {
  /** Incoming rows, each tagged with its change_kind. */
  rows: IngestPerformance[]
  /** Previously-seen rows now absent — emitted as pending 'cancelled'. */
  cancelled: IngestPerformance[]
  /** Tally per change_kind for the Telegram digest / run summary. */
  counts: Record<ChangeKind, number>
  /**
   * Upcoming PENDING rows (never published) absent this run. Not cancellations —
   * nothing to take down — but they must not sit in the queue to be approved
   * later: the caller debounces them like a cancellation and then rejects them.
   */
  vanished: string[]
}

/** Classify one incoming row against its existing counterpart (if any). */
export function classify(
  incoming: IngestPerformance,
  existing: ExistingRow | undefined
): ChangeKind {
  if (!existing) return 'new'
  // Cheapest signal first: an identical content hash means nothing material
  // changed, even if unrelated fields drifted.
  if (existing.content_hash && existing.content_hash === incoming.content_hash) {
    return 'unchanged'
  }
  if (
    existing.start_date !== incoming.start_date ||
    existing.end_date !== incoming.end_date
  ) {
    return 'date-changed'
  }
  if ((existing.price_range ?? '') !== (incoming.price_range ?? '')) {
    return 'price-changed'
  }
  return 'unchanged'
}

/** ISO day + n days. */
function addDays(iso: string, n: number): string {
  return new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10)
}

/**
 * True when the only difference is the start date moving forward on a run that
 * has already opened: same last night, stored opening in the past, and the new
 * "start" no later than a week from today (the first night still listed).
 */
export function isRunningDrift(
  incoming: Pick<IngestPerformance, 'start_date' | 'end_date'>,
  existing: Pick<ExistingRow, 'start_date' | 'end_date'>,
  today: string
): boolean {
  return (
    existing.start_date < today &&
    incoming.start_date > existing.start_date &&
    incoming.start_date <= addDays(today, 7) &&
    incoming.end_date === existing.end_date
  )
}

/**
 * Diff a run's incoming rows for a single source against the DB snapshot.
 *
 * @param incoming   normalized + enriched rows extracted this run
 * @param existing   every row the DB currently has for THIS source, by id
 */
export function diffRun(
  incoming: IngestPerformance[],
  existing: Map<string, ExistingRow>,
  /** ISO day treated as "today" — injectable so the self-test is date-stable. */
  today: string = new Date().toISOString().slice(0, 10)
): DiffOutcome {
  const counts: Record<ChangeKind, number> = {
    new: 0,
    'date-changed': 0,
    'price-changed': 0,
    cancelled: 0,
    unchanged: 0,
  }

  // Pass 1 — match on id (the title-derived slug).
  const matched = incoming.map((row) => ({ row, ex: existing.get(row.id) }))
  const seen = new Set<string>()
  for (const m of matched) if (m.ex) seen.add(m.row.id)

  /*
   * Pass 2 — TITLE-DRIFT RESCUE.
   *
   * Ids are derived from the title, and the LLM's title for the SAME production
   * drifts slightly between runs ("TanzTanzTanz" → "Tanz Tanz" at Staatsballett
   * Berlin; "MITTSU" → "MITTSU: Virginia Woolf" at Hamburg). The drifted row
   * looks brand new while the original looks cancelled, so one production ends
   * up on the site TWICE. A production whose run dates match an otherwise-
   * cancelled row exactly is that same production re-titled: adopt the existing
   * id so it diffs as a normal update instead of a phantom new + cancellation.
   *
   * Deliberately strict — BOTH dates must match exactly, and each orphan can be
   * claimed only once — so two genuinely different programmes never merge.
   */
  const orphansByDates = new Map<string, string>()
  for (const [id, ex] of existing) {
    if (seen.has(id)) continue
    const key = `${ex.start_date}|${ex.end_date}`
    if (!orphansByDates.has(key)) orphansByDates.set(key, id)
  }
  const rescued = new Set<string>()
  for (const m of matched) {
    if (m.ex) continue
    const key = `${m.row.start_date}|${m.row.end_date}`
    const orphanId = orphansByDates.get(key)
    if (!orphanId) continue
    orphansByDates.delete(key)
    rescued.add(orphanId)
    seen.add(orphanId)
    m.row = { ...m.row, id: orphanId }
    m.ex = existing.get(orphanId)
  }

  const rows = matched.map(({ row: incomingRow, ex }) => {
    // A run already in progress: houses drop past nights from their listing, so
    // the extracted start creeps forward to "today" every crawl. That is not a
    // date change — keep the stored opening night. (2026-12-04 crawl: every
    // Nutcracker in progress came back "date-changed" and left the live site.)
    const row = ex && isRunningDrift(incomingRow, ex, today) ? { ...incomingRow, start_date: ex.start_date } : incomingRow
    const change_kind = classify(row, ex)
    counts[change_kind] += 1
    return { ...row, change_kind, review_status: 'pending' as const }
  })

  // Cancellations: ids the DB had for this source that did not appear this run.
  //
  // Two kinds of absence are NOT cancellations and are skipped:
  //   • a run that has already ENDED — houses drop finished shows from their
  //     listing, so "gone" is the normal end of a run. Reporting those as
  //     cancelled filled the 2026-12 queue with ~100 false ❌ rows (every ABT
  //     2026 production, Paris's autumn Ring, …).
  //   • a row that was never PUBLISHED (pending or rejected) — it was never on
  //     the site, so there is nothing to take down. Rejected junk (Munich's
  //     2002–2015 "Ballet extra" rows, Hamburg's year-0026 rows) re-surfaced as
  //     "cancelled" on every single run.
  const cancelled: IngestPerformance[] = []
  const vanished: string[] = []
  for (const [id, ex] of existing) {
    if (seen.has(id)) continue
    if ((ex.end_date ?? ex.start_date) < today) continue
    if (ex.review_status === 'pending') {
      vanished.push(id)
      continue
    }
    if (ex.review_status && ex.review_status !== 'published') continue
    counts.cancelled += 1
    cancelled.push({
      id,
      // The cancelled marker carries only what we can know; the row already
      // exists in the DB, so the publisher updates it in place.
      company_id: '',
      company_slug: '',
      title: '',
      kind: 'ballet',
      start_date: ex.start_date,
      end_date: ex.end_date,
      is_featured: false,
      content_hash: ex.content_hash ?? '',
      confidence: 1,
      change_kind: 'cancelled',
      review_status: 'pending',
    })
  }

  return { rows, cancelled, counts, vanished }
}
