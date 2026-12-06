/**
 * The day-by-day calendar (What's on → Calendar). Pure and client-safe.
 *
 * A dot on a day means a PUBLISHED night that day — never a date merely inside
 * a run (CLAUDE.md §8). Runs whose nights are not published yet are listed
 * apart for a selection ("Running in this period — nights to be confirmed"),
 * found through `playsIn`, never shown as nights.
 */
import { format, parseISO } from 'date-fns'
import { addDaysISO } from './dates'
import { nightsOf, playsIn } from './nights'
import { regionOf, type CityRegion } from './geo'
import type { KindFilter, Run } from './season'
import type { PerformanceNight } from './types'

export const CALENDAR_PATH = '/calendar/days'
/** Fired when the calendar drawer opens — menus and sheets under it close. */
export const CALENDAR_OPEN_EVENT = 'premiere:calendar-open'

/** A real calendar date "YYYY-MM-DD" (rejects 2026-13-01, 2027-02-30). */
export function isISODate(v: string | undefined | null): v is string {
  if (!v || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false
  const d = new Date(`${v}T00:00:00Z`)
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v
}

/**
 * Does this link click open the calendar drawer in place? (Shared by the
 * drawer, which opens, and MotionProvider, which then skips its page fade.)
 */
export function opensCalendarDrawer(a: HTMLAnchorElement, url: URL): boolean {
  return (
    url.origin === location.origin &&
    url.pathname === CALENDAR_PATH &&
    location.pathname !== CALENDAR_PATH &&
    !!document.documentElement.dataset.calendarDrawer &&
    !a.hasAttribute('data-calendar-page') &&
    (!a.target || a.target === '_self')
  )
}

export interface DaySelection {
  from: string
  to: string
}

export interface CalendarFilters {
  kind: KindFilter
  region: CityRegion | ''
  city: string
}

export interface NightEntry {
  run: Run
  night: PerformanceNight
}

/** Runs that match the filters (kind, region, city). */
export function filterRuns(runs: Run[], f: CalendarFilters): Run[] {
  return runs.filter(
    (r) =>
      (f.kind === 'all' || r.kind === f.kind) &&
      (!f.region || regionOf(r.company.country_code) === f.region) &&
      (!f.city || r.company.city === f.city)
  )
}

/** Every published night, by venue-local date, earliest curtain first. */
export function nightIndex(runs: Run[]): Map<string, NightEntry[]> {
  const byDay = new Map<string, NightEntry[]>()
  for (const run of runs) {
    for (const night of nightsOf(run) ?? []) {
      const list = byDay.get(night.date) ?? []
      list.push({ run, night })
      byDay.set(night.date, list)
    }
  }
  for (const list of byDay.values()) {
    list.sort(
      (a, b) =>
        (a.night.start_time ?? '99').localeCompare(b.night.start_time ?? '99') || a.run.title.localeCompare(b.run.title)
    )
  }
  return byDay
}

/** The selection's days that have published nights, in order. */
export function daysWithNights(index: Map<string, NightEntry[]>, sel: DaySelection): [string, NightEntry[]][] {
  return [...index.entries()].filter(([d]) => d >= sel.from && d <= sel.to).sort(([a], [b]) => a.localeCompare(b))
}

/** Runs on stage in the selection whose nights are not published yet. */
export function runsToConfirm(runs: Run[], sel: DaySelection): Run[] {
  return runs
    .filter((r) => nightsOf(r) === null && playsIn(r, sel.from, sel.to))
    .sort((a, b) => a.start_date.localeCompare(b.start_date) || a.title.localeCompare(b.title))
}

/** The month's weeks, Monday first, padded with the neighbouring months' days. */
export function monthGrid(month: string): string[][] {
  const first = `${month.slice(0, 7)}-01`
  const dow = (parseISO(first).getDay() + 6) % 7 // Monday = 0
  let day = addDaysISO(first, -dow)
  const weeks: string[][] = []
  do {
    const week: string[] = []
    for (let i = 0; i < 7; i++) {
      week.push(day)
      day = addDaysISO(day, 1)
    }
    weeks.push(week)
  } while (day.slice(0, 7) === first.slice(0, 7))
  return weeks
}

export function shiftMonth(month: string, n: number): string {
  const d = parseISO(`${month.slice(0, 7)}-01`)
  d.setMonth(d.getMonth() + n)
  return format(d, 'yyyy-MM-01')
}

/** Ordered selection from two days in any order. */
export function span(a: string, b: string): DaySelection {
  return a <= b ? { from: a, to: b } : { from: b, to: a }
}

/** The quick ranges: today, this weekend, next week (Mon–Sun), the next 30 days. */
export function quickRange(key: 'today' | 'weekend' | 'next-week' | 'month', today: string): DaySelection {
  const dow = (parseISO(today).getDay() + 6) % 7 // Monday = 0
  switch (key) {
    case 'today':
      return { from: today, to: today }
    case 'weekend': {
      // Friday to Sunday of this week; from today once the weekend has begun.
      const fri = addDaysISO(today, 4 - dow)
      return { from: fri < today ? today : fri, to: addDaysISO(today, 6 - dow) }
    }
    case 'next-week': {
      const mon = addDaysISO(today, 7 - dow)
      return { from: mon, to: addDaysISO(mon, 6) }
    }
    case 'month':
      return { from: today, to: addDaysISO(today, 29) }
  }
}

/** "Sunday 6 December 2026" */
export const dayHeading = (iso: string) => format(parseISO(iso), 'EEEE d MMMM yyyy')

/** "Sunday 6 December" or "6 – 12 December 2026" / "29 December 2026 – 4 January 2027". */
export function selectionLabel(sel: DaySelection): string {
  if (sel.from === sel.to) return format(parseISO(sel.from), 'EEEE d MMMM yyyy')
  const a = parseISO(sel.from)
  const b = parseISO(sel.to)
  if (sel.from.slice(0, 7) === sel.to.slice(0, 7)) return `${format(a, 'd')} – ${format(b, 'd MMMM yyyy')}`
  if (sel.from.slice(0, 4) === sel.to.slice(0, 4)) return `${format(a, 'd MMMM')} – ${format(b, 'd MMMM yyyy')}`
  return `${format(a, 'd MMMM yyyy')} – ${format(b, 'd MMMM yyyy')}`
}

/** Calendar URL for a selection and filters (the page view, shareable). */
export function calendarHref(sel: DaySelection, f: CalendarFilters): string {
  const q = new URLSearchParams({ from: sel.from, to: sel.to })
  if (f.kind !== 'all') q.set('kind', f.kind)
  if (f.region) q.set('region', f.region)
  if (f.city) q.set('city', f.city)
  return `${CALENDAR_PATH}?${q.toString()}`
}

/** Only the fields the calendar renders — sent to the browser. */
export function slimRun(r: Run): Run {
  return {
    id: r.id,
    title: r.title,
    kind: r.kind,
    start_date: r.start_date,
    end_date: r.end_date,
    venue: r.venue,
    ticket_url: r.ticket_url,
    affiliate_url: r.affiliate_url,
    nights: r.nights?.map((n) => ({
      performance_id: n.performance_id,
      date: n.date,
      start_time: n.start_time,
      status: n.status,
      venue: n.venue,
      ticket_url: n.ticket_url,
    })),
    company: {
      slug: r.company.slug,
      name: r.company.name,
      type: r.company.type,
      city: r.company.city,
      country: r.company.country,
      country_code: r.company.country_code,
      venue: r.company.venue,
      website: r.company.website,
    },
  } as Run
}
