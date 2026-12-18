/**
 * Freshness — how recently we checked a run against the house's official
 * listing, and what the site does about it. Client-safe (no data layer).
 *
 * Owner's rule (2026-12-18, D1):
 *   fresh     checked within 30 days   → shown normally, "Checked … · <date>"
 *   aging     checked 31–90 days ago   → shown, with "reconfirm with the house"
 *   stale     not checked for 90+ days → withheld from every list (data layer)
 *   unchecked never checked            → withheld
 * The check date is `last_checked` (every confirmation, migration 014), else
 * `last_verified` (the last approval) for rows written before 014.
 */

export const FRESH_DAYS = 30
export const STALE_DAYS = 90

export type Freshness = 'fresh' | 'aging' | 'stale' | 'unchecked'

interface Checkable {
  last_checked?: string | null
  last_verified?: string | null
}

const DAY = 86_400_000

/** ISO timestamp of the latest check, or null. */
export function checkedAt(p: Checkable): string | null {
  const a = p.last_checked ?? null
  const b = p.last_verified ?? null
  if (a && b) return a > b ? a : b
  return a ?? b
}

/** Whole days since the check (0 = today), or null when never checked. */
export function daysSinceCheck(p: Checkable, now: Date = new Date()): number | null {
  const at = checkedAt(p)
  if (!at) return null
  const t = Date.parse(at)
  if (Number.isNaN(t)) return null
  return Math.max(0, Math.floor((now.getTime() - t) / DAY))
}

export function freshnessOf(p: Checkable, now: Date = new Date()): Freshness {
  const d = daysSinceCheck(p, now)
  if (d == null) return 'unchecked'
  if (d <= FRESH_DAYS) return 'fresh'
  if (d <= STALE_DAYS) return 'aging'
  return 'stale'
}

/** May this run appear on the site's lists? (fresh or aging) */
export function isListable(p: Checkable, now: Date = new Date()): boolean {
  const f = freshnessOf(p, now)
  return f === 'fresh' || f === 'aging'
}

/** The latest check across many runs (a house, the whole site), or null. */
export function latestCheck(rows: Checkable[]): string | null {
  let best: string | null = null
  for (const r of rows) {
    const at = checkedAt(r)
    if (at && (!best || at > best)) best = at
  }
  return best
}

/** "18 Dec 2026" from an ISO timestamp (UTC day — the check is a day, not a time). */
export function formatCheckDate(iso: string): string {
  const d = new Date(`${iso.slice(0, 10)}T00:00:00Z`)
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
}

/** The words the site uses for each state (one place, so every surface agrees). */
export function freshnessLine(p: Checkable, now: Date = new Date()): string | null {
  const at = checkedAt(p)
  if (!at) return null
  const date = formatCheckDate(at)
  return freshnessOf(p, now) === 'aging'
    ? `Last checked against the official site · ${date} — please reconfirm with the house`
    : `Checked against the official site · ${date}`
}

/**
 * Withheld from lists (and warned on its own page)? Only once the row carries
 * `last_checked` (migration 014 applied — the key is present even when null):
 * before that, an approval date alone would read most live runs as stale.
 */
export function isWithheld(p: Checkable, now: Date = new Date()): boolean {
  return 'last_checked' in p && !isListable(p, now)
}

/**
 * The oldest check across many runs — the honest lower bound for a claim about
 * all of them ("every run checked since …"). Null if any run was never checked.
 */
export function oldestCheck(rows: Checkable[]): string | null {
  let worst: string | null = null
  for (const r of rows) {
    const at = checkedAt(r)
    if (!at) return null
    if (!worst || at < worst) worst = at
  }
  return worst
}
