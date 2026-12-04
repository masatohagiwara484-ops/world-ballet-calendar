/**
 * Performance nights — the ONE place every view decides what is actually on
 * stage on a given night (spec: docs/features/performance-nights-spec.md).
 *
 * A run (`start_date → end_date`) is not a show every night. When the house has
 * published its nights (and the owner approved them), they arrive on
 * `Performance.nights`; these helpers read them. When it has not, the run is a
 * FALLBACK: views may still draw its span, but must label it "nights to be
 * confirmed" and never present a date inside it as a confirmed performance.
 *
 * Pure and client-safe: no data-layer imports.
 */
import type { Performance, PerformanceNight } from './types'
import { addDaysISO } from './dates'

type WithNights = Pick<Performance, 'start_date' | 'end_date'> & { nights?: PerformanceNight[] }

/** Copy for runs whose nights the house has not published to us yet. */
export const NIGHTS_TBC = 'Nights to be confirmed'
export const NIGHTS_TBC_LONG = 'Not every date in this run is a performance — check the box office for the exact nights.'

const byWhen = (a: PerformanceNight, b: PerformanceNight) =>
  a.date.localeCompare(b.date) || (a.start_time ?? '').localeCompare(b.start_time ?? '')

/**
 * Every published night of the run that still takes place (cancelled ones
 * dropped), sorted. `null` = no nights published: a fallback run.
 */
export function nightsOf(p: WithNights): PerformanceNight[] | null {
  if (!p.nights || p.nights.length === 0) return null
  return p.nights.filter((n) => n.status !== 'cancelled').sort(byWhen)
}

/** True when the run's nights are published — the views can trust them. */
export function hasConfirmedNights(p: WithNights): boolean {
  return nightsOf(p) !== null
}

/** The venue's own date and time right now (YYYY-MM-DD, HH:MM). */
export function venueNow(tz: string | undefined, now: Date = new Date()): { date: string; time: string } {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: tz ?? 'UTC',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now)
  const get = (t: string) => parts.find((x) => x.type === t)?.value ?? '00'
  return { date: `${get('year')}-${get('month')}-${get('day')}`, time: `${get('hour')}:${get('minute')}` }
}

/**
 * Has this night already started at the venue? A night with no published
 * time stays "ahead" for its whole date — we never hide a night too early.
 */
export function isPastNight(n: PerformanceNight, tz: string | undefined, now: Date = new Date()): boolean {
  const here = venueNow(tz, now)
  if (n.date !== here.date) return n.date < here.date
  return n.start_time ? n.start_time.slice(0, 5) <= here.time : false
}

export interface NightState {
  /** Nights are published (false = fallback run). */
  confirmed: boolean
  /** Performances in the run (null when not confirmed). */
  total: number | null
  /** Performances still ahead (null when not confirmed). */
  remaining: number | null
  /** The next performance, when confirmed and one is ahead. */
  next: PerformanceNight | null
  upcoming: PerformanceNight[]
  past: PerformanceNight[]
  /** Every night is over (fallback: the run's end date has passed). */
  ended: boolean
  /** The house published nights and has cancelled every one of them. */
  cancelled: boolean
}

export function nightState(p: WithNights, tz: string | undefined, now: Date = new Date()): NightState {
  const nights = nightsOf(p)
  if (!nights) {
    const ended = p.end_date < venueNow(tz, now).date
    return { confirmed: false, total: null, remaining: null, next: null, upcoming: [], past: [], ended, cancelled: false }
  }
  if (nights.length === 0) {
    // Published, then every night cancelled — say so, never "0 performances".
    return { confirmed: true, total: 0, remaining: 0, next: null, upcoming: [], past: [], ended: true, cancelled: true }
  }
  const past = nights.filter((n) => isPastNight(n, tz, now))
  const upcoming = nights.filter((n) => !isPastNight(n, tz, now))
  return {
    confirmed: true,
    total: nights.length,
    remaining: upcoming.length,
    next: upcoming[0] ?? null,
    upcoming,
    past,
    ended: upcoming.length === 0,
    cancelled: false,
  }
}

/**
 * Nights of the run on dates in [from, to) — half-open, like hotel nights.
 * `null` = fallback run (no published nights; use the span, flagged).
 */
export function nightsIn(p: WithNights, from: string, to: string): PerformanceNight[] | null {
  const nights = nightsOf(p)
  if (!nights) return null
  return nights.filter((n) => n.date >= from && n.date < to)
}

/**
 * Is something on in [from, to)? For a confirmed run only a real night counts;
 * a fallback run counts by span overlap and comes back `confirmed: false` so
 * the view can rank and label it honestly.
 */
export function hasNightIn(p: WithNights, from: string, to: string): { hit: boolean; confirmed: boolean } {
  const n = nightsIn(p, from, to)
  if (n) return { hit: n.length > 0, confirmed: true }
  return { hit: p.start_date < to && p.end_date >= from, confirmed: false }
}

/** "19:30" (or null) — times are always shown venue-local. */
export function nightTime(n: PerformanceNight): string | null {
  return n.start_time ? n.start_time.slice(0, 5) : null
}

/** Short label for a run in lists: "8 nights", "3 of 8 nights left", or the TBC copy. */
export function nightsLabel(p: WithNights, tz: string | undefined, now: Date = new Date()): string {
  const s = nightState(p, tz, now)
  if (!s.confirmed) return NIGHTS_TBC
  if (s.cancelled) return 'Cancelled'
  const word = (k: number) => (k === 1 ? 'night' : 'nights')
  if (s.ended) return 'Ended'
  if (s.remaining === s.total) return `${s.total} ${word(s.total!)}`
  return `${s.remaining} of ${s.total} ${word(s.total!)} left`
}

/** One line of a run's nights list, as every surface should present it. */
export interface NightRow {
  night: PerformanceNight
  /** Already started at the venue: struck through, never a link. */
  past: boolean
  /** Cancelled by the house: struck through, never a link. */
  cancelled: boolean
  /** The next night still ahead (the one a traveller is most likely after). */
  isNext: boolean
  /** Can still be booked from this line (ahead, not cancelled). */
  bookable: boolean
}

/**
 * Every published night of the run — cancelled ones INCLUDED (a traveller who
 * planned around a night must see that it is off), sorted, with its state.
 * `null` = fallback run (no nights published).
 */
export function nightRows(p: WithNights, tz: string | undefined, now: Date = new Date()): NightRow[] | null {
  if (!p.nights || p.nights.length === 0) return null
  const all = [...p.nights].sort(byWhen)
  const next = all.find((n) => n.status !== 'cancelled' && !isPastNight(n, tz, now)) ?? null
  return all.map((n) => {
    const past = isPastNight(n, tz, now)
    const cancelled = n.status === 'cancelled'
    return { night: n, past, cancelled, isNext: n === next, bookable: !past && !cancelled }
  })
}

/** Rows grouped by venue-local month, in order: [["2026-12", rows], …]. */
export function byMonth<T extends { night: PerformanceNight }>(rows: T[]): [string, T[]][] {
  const out: [string, T[]][] = []
  for (const r of rows) {
    const m = r.night.date.slice(0, 7)
    const last = out[out.length - 1]
    if (last && last[0] === m) last[1].push(r)
    else out.push([m, [r]])
  }
  return out
}

const nextDay = (iso: string) => {
  const d = new Date(`${iso}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + 1)
  return d.toISOString().slice(0, 10)
}

/**
 * Is the run on stage on some day in [from, to] (both inclusive; either end
 * open)? A run with published nights counts only on a real night; a fallback
 * run counts by its span. THE rule for every "what's on between these dates"
 * list — home, this week, city stays, search date filters.
 */
export function playsIn(p: WithNights, from?: string | null, to?: string | null): boolean {
  const a = from || '0000-01-01'
  // Half-open bound: the day after `to`; an open end stays a plain far-future date.
  const b = to ? nextDay(to) : '9999-12-31'
  return hasNightIn(p, a, b).hit
}

/**
 * The run's real first and last night when its nights are published
 * (cancelled ones ignored), else its stored span. `null` when every published
 * night was cancelled — nothing is on.
 */
export function runSpan(p: WithNights): { start: string; end: string } | null {
  const n = nightsOf(p)
  if (!n) return { start: p.start_date, end: p.end_date }
  if (n.length === 0) return null
  return { start: n[0].date, end: n[n.length - 1].date }
}

/**
 * How long an ended run keeps its own page. Until then it is the record
 * (struck nights, "This production has ended", noindex); after it, the page
 * permanently redirects to the work (else the company). The row itself is kept.
 */
export const ENDED_RETENTION_DAYS = 60

/**
 * The run's own page has served its time: every night is behind us (or it was
 * called off) and its last night — the last scheduled one, else the stored end —
 * was more than ENDED_RETENTION_DAYS ago in the venue's own calendar.
 */
export function pageRetired(p: WithNights, tz: string | undefined, now: Date = new Date()): boolean {
  if (!nightState(p, tz, now).ended) return false
  const last = runSpan(p)?.end ?? p.end_date
  return addDaysISO(last, ENDED_RETENTION_DAYS) < venueNow(tz, now).date
}

/**
 * The first day on/after `today` the run is on stage: its next real night when
 * published, else today (running) or its opening. `null` = nothing ahead.
 */
export function nextOnStage(p: WithNights, today: string): string | null {
  const n = nightsOf(p)
  if (!n) return p.end_date < today ? null : p.start_date > today ? p.start_date : today
  return n.find((x) => x.date >= today)?.date ?? null
}
