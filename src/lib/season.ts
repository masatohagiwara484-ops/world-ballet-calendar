/**
 * Season views — four ways to read the calendar without cramming many runs
 * into one day cell (Task 6, 2026-12).
 *
 * Performances are RUNS (first → last night), not single nights, so a day grid
 * is the wrong shape: a busy December puts six bars in every square. These pure
 * derivations turn the published runs into:
 *   • timeline  — one bar per run, packed into lanes per city
 *   • ledger    — only the days something changes: an opening or a last night
 *   • heatmap   — city × week counts ("where is the most on, and when")
 *   • trips     — neighbouring cities whose runs overlap in the same stay
 *
 * Nothing here invents a night: every date shown is a run boundary from the
 * house. Night-by-night splits in trips are labelled as suggestions in the UI.
 */
import { addDaysISO } from './dates'
import { citySlug, regionOf, type CityRegion } from './cities'
import type { PerformanceWithCompany } from './types'

export type Run = PerformanceWithCompany
export type KindFilter = 'all' | 'ballet' | 'opera'

/** Days between two ISO dates (b − a). */
export function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000)
}

/** Monday on or before an ISO date. */
export function mondayOf(iso: string): string {
  const dow = new Date(`${iso}T00:00:00Z`).getUTCDay() // 0 = Sunday
  return addDaysISO(iso, dow === 0 ? -6 : 1 - dow)
}

/** First day of the month of an ISO date. */
export function monthStart(iso: string): string {
  return `${iso.slice(0, 7)}-01`
}

/** First day of the month `n` months after the month of `iso`. */
export function addMonthsISO(iso: string, n: number): string {
  const y = +iso.slice(0, 4)
  const m = +iso.slice(5, 7) - 1 + n
  const d = new Date(Date.UTC(y + Math.floor(m / 12), ((m % 12) + 12) % 12, 1))
  return d.toISOString().slice(0, 10)
}

/**
 * Prepare the published runs for the season views: drop runs that are over,
 * apply the kind/region filters, and fold the same production listed twice in
 * one city (e.g. an opera under both Paris companies) into one row — keeping
 * the company whose type matches the work.
 */
export function prepareRuns(
  rows: Run[],
  today: string,
  opts: { kind?: KindFilter; region?: CityRegion | null } = {}
): Run[] {
  const keep = new Map<string, Run>()
  for (const r of rows) {
    if (!r.company || r.end_date < today) continue
    if (opts.kind && opts.kind !== 'all' && r.kind !== opts.kind) continue
    if (opts.region && regionOf(r.company.country_code) !== opts.region) continue
    const key = `${r.title.trim().toLowerCase()}|${r.start_date}|${r.end_date}|${r.company.city}`
    const prev = keep.get(key)
    if (!prev || (prev.company.type !== r.kind && r.company.type === r.kind)) keep.set(key, r)
  }
  return [...keep.values()].sort(
    (a, b) => a.start_date.localeCompare(b.start_date) || a.title.localeCompare(b.title)
  )
}

/* ---------------- 1 · timeline ---------------- */

export interface TimelineBar {
  run: Run
  /** Left edge and width as % of the track. */
  left: number
  width: number
  lane: number
  /** Label fits inside the bar; otherwise it sits beside it. */
  inside: boolean
  /** Beside-label goes to the left (bar near the end of the track). */
  labelLeft: boolean
}

export interface TimelineCity {
  city: string
  slug: string
  country: string
  runs: number
  lanes: number
  bars: TimelineBar[]
}

/** Approximate rendered width of a label at 12px Inter, in px. */
const labelPx = (s: string) =>
  [...s].reduce((w, ch) => w + (/[\u3000-\u9fff\uff00-\uffef]/.test(ch) ? 12.5 : 6.6), 0) + 18

/**
 * Pack runs into lanes per city across [from, to). Layout is computed for a
 * nominal track width (the timeline scrolls horizontally below it), so labels
 * that do not fit inside their bar reserve room beside it.
 */
export function timeline(runs: Run[], from: string, to: string, trackPx = 1000): TimelineCity[] {
  const total = daysBetween(from, to)
  const pxPerDay = trackPx / total
  const byCity = new Map<string, Run[]>()
  for (const r of runs) {
    if (r.end_date < from || r.start_date >= to) continue
    const k = r.company.city
    byCity.set(k, [...(byCity.get(k) ?? []), r])
  }
  const out: TimelineCity[] = []
  for (const [city, list] of byCity) {
    const laneEnds: number[] = []
    const bars = list.map((run) => {
      const a = Math.max(0, daysBetween(from, run.start_date)) * pxPerDay
      const b = Math.min(total, daysBetween(from, run.end_date) + 1) * pxPerDay
      const w = Math.max(b - a, 8)
      const lp = labelPx(run.title)
      const inside = w >= lp
      const labelLeft = !inside && a + w + lp > trackPx
      const start = labelLeft ? a - lp : a
      const end = inside || labelLeft ? a + w : a + w + lp
      let lane = laneEnds.findIndex((e) => e + 6 <= start)
      if (lane < 0) {
        laneEnds.push(end)
        lane = laneEnds.length - 1
      } else laneEnds[lane] = end
      return {
        run,
        left: (a / trackPx) * 100,
        width: (w / trackPx) * 100,
        lane,
        inside,
        labelLeft,
      }
    })
    const c = list[0].company
    out.push({ city, slug: citySlug(city), country: c.country, runs: list.length, lanes: laneEnds.length, bars })
  }
  return out.sort((a, b) => b.runs - a.runs || a.city.localeCompare(b.city))
}

/* ---------------- 2 · openings & last nights ---------------- */

export interface LedgerEntry {
  type: 'opens' | 'closes' | 'one-night'
  run: Run
}
export interface LedgerDay {
  date: string
  entries: LedgerEntry[]
}
export interface LedgerWeek {
  week: string
  days: LedgerDay[]
}

/** Openings and last nights in [from, to], grouped by week then day. */
export function ledger(runs: Run[], from: string, to: string, show: 'all' | 'opens' | 'closes' = 'all'): LedgerWeek[] {
  const days = new Map<string, LedgerEntry[]>()
  const add = (d: string, e: LedgerEntry) => days.set(d, [...(days.get(d) ?? []), e])
  for (const run of runs) {
    if (run.start_date === run.end_date) {
      if (run.start_date >= from && run.start_date <= to && show !== 'closes') add(run.start_date, { type: 'one-night', run })
      continue
    }
    if (show !== 'closes' && run.start_date >= from && run.start_date <= to) add(run.start_date, { type: 'opens', run })
    if (show !== 'opens' && run.end_date >= from && run.end_date <= to) add(run.end_date, { type: 'closes', run })
  }
  const order = { opens: 0, 'one-night': 1, closes: 2 }
  const weeks = new Map<string, LedgerDay[]>()
  for (const date of [...days.keys()].sort()) {
    const entries = days.get(date)!.sort((a, b) => order[a.type] - order[b.type] || a.run.title.localeCompare(b.run.title))
    const wk = mondayOf(date)
    weeks.set(wk, [...(weeks.get(wk) ?? []), { date, entries }])
  }
  return [...weeks].map(([week, d]) => ({ week, days: d }))
}

/** Long runs already playing that outlast the ledger window's first weeks. */
export function longRuns(runs: Run[], today: string, minDaysLeft = 21, limit = 6): Run[] {
  return runs
    .filter((r) => r.start_date <= today && daysBetween(today, r.end_date) >= minDaysLeft)
    .sort((a, b) => a.end_date.localeCompare(b.end_date))
    .slice(0, limit)
}

/* ---------------- 3 · city × week heatmap ---------------- */

export interface HeatRow {
  city: string
  slug: string
  country: string
  counts: number[]
}

/** Runs on stage per city for `n` weeks starting Monday `firstWeek`. */
export function heatmap(runs: Run[], firstWeek: string, n = 13): { weeks: string[]; rows: HeatRow[] } {
  const weeks = Array.from({ length: n }, (_, i) => addDaysISO(firstWeek, i * 7))
  const byCity = new Map<string, Run[]>()
  for (const r of runs) byCity.set(r.company.city, [...(byCity.get(r.company.city) ?? []), r])
  const rows: HeatRow[] = []
  for (const [city, list] of byCity) {
    const counts = weeks.map((w) => {
      const end = addDaysISO(w, 6)
      return list.filter((r) => r.start_date <= end && r.end_date >= w).length
    })
    if (counts.some(Boolean)) rows.push({ city, slug: citySlug(city), country: list[0].company.country, counts })
  }
  const total = (r: HeatRow) => r.counts.reduce((s, x) => s + x, 0)
  return { weeks, rows: rows.sort((a, b) => total(b) - total(a) || a.city.localeCompare(b.city)) }
}

/** Runs on stage in a city during the week starting `week`. */
export function runsInWeek(runs: Run[], city: string, week: string): Run[] {
  const end = addDaysISO(week, 6)
  return runs.filter((r) => r.company.city === city && r.start_date <= end && r.end_date >= week)
}

/* ---------------- 4 · trip combos ---------------- */

/** Great-circle distance in km. */
export function haversineKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const rad = (x: number) => (x * Math.PI) / 180
  const dl = rad(b.lat - a.lat)
  const dn = rad(b.lng - a.lng)
  const h = Math.sin(dl / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dn / 2) ** 2
  return 2 * 6371 * Math.asin(Math.sqrt(h))
}

export interface TripLeg {
  city: string
  slug: string
  country: string
  lat: number
  lng: number
  runs: Run[]
  /** Suggested nights here: check-in .. check-out (exclusive). */
  checkIn: string
  checkOut: string
}

export interface TripCombo {
  a: TripLeg
  b: TripLeg
  km: number
  productions: number
}

/** A long weekend: check-in Thursday, check-out Monday (four nights). */
export interface TripWindow {
  from: string
  to: string
}

/** The next `n` Thursday→Monday long weekends that have not started yet. */
export function tripWindows(today: string, n = 4): TripWindow[] {
  const dow = new Date(`${today}T00:00:00Z`).getUTCDay()
  const thu = addDaysISO(today, ((4 - dow + 7) % 7))
  return Array.from({ length: n }, (_, i) => {
    const from = addDaysISO(thu, i * 7)
    return { from, to: addDaysISO(from, 4) }
  })
}

/**
 * Pairs of cities within `maxKm` whose runs overlap the stay [from, to).
 * Ranked by productions on offer, then by distance. Nights are split in two;
 * the city whose runs close first comes first so nothing is missed.
 */
export function tripCombos(runs: Run[], win: TripWindow, maxKm = 900, limit = 6): TripCombo[] {
  const lastNight = addDaysISO(win.to, -1)
  const byCity = new Map<string, Run[]>()
  for (const r of runs) {
    if (r.start_date > lastNight || r.end_date < win.from) continue
    byCity.set(r.company.city, [...(byCity.get(r.company.city) ?? []), r])
  }
  const cities = [...byCity.entries()].map(([city, list]) => {
    const geo = list.find((r) => Number.isFinite(r.company.lat) && Number.isFinite(r.company.lng))?.company
    return { city, list, geo }
  })
  const nights = daysBetween(win.from, win.to)
  const firstHalf = Math.ceil(nights / 2)
  const combos: TripCombo[] = []
  for (let i = 0; i < cities.length; i++) {
    for (let j = i + 1; j < cities.length; j++) {
      const x = cities[i]
      const y = cities[j]
      if (!x.geo || !y.geo) continue
      const km = haversineKm(x.geo, y.geo)
      if (km > maxKm) continue
      const closes = (l: Run[]) => l.reduce((m, r) => (r.end_date < m ? r.end_date : m), '9999-12-31')
      const [first, second] = closes(x.list) <= closes(y.list) ? [x, y] : [y, x]
      const mid = addDaysISO(win.from, firstHalf)
      const leg = (c: typeof x, checkIn: string, checkOut: string): TripLeg => ({
        city: c.city,
        slug: citySlug(c.city),
        country: c.geo!.country,
        lat: c.geo!.lat,
        lng: c.geo!.lng,
        runs: c.list.filter((r) => r.start_date < checkOut && r.end_date >= checkIn),
        checkIn,
        checkOut,
      })
      const a = leg(first, win.from, mid)
      const b = leg(second, mid, win.to)
      // Both halves must still have something on stage on their own nights.
      if (!a.runs.length || !b.runs.length) continue
      combos.push({ a, b, km: Math.round(km), productions: a.runs.length + b.runs.length })
    }
  }
  return combos.sort((p, q) => q.productions - p.productions || p.km - q.km).slice(0, limit)
}
