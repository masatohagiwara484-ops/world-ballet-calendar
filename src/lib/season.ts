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
import { citySlug, regionOf, type CityRegion } from './geo'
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

/* Trip planner (plan A, 2026-12): the traveller gives the dates; city,
 * number of cities, reach and ballet/opera are optional filters. */

export interface TripLeg {
  city: string
  slug: string
  country: string
  countryCode: string
  lat: number
  lng: number
  /** Runs in this city whose span overlaps the nights spent here. */
  runs: Run[]
  /** Nights here: check-in .. check-out (exclusive). */
  checkIn: string
  checkOut: string
}

export interface TripPlan {
  legs: TripLeg[]
  /** Distance of each hop between consecutive legs, km. */
  hops: number[]
  /** Distinct productions you can be in town for. */
  productions: number
}

export type TripReach = 'near' | 'far'
export const REACH_KM: Record<TripReach, number> = { near: 700, far: 1500 }

export interface TripQuery {
  from: string
  /** Check-out day (exclusive). */
  to: string
  /** 2 or 3 cities. */
  cities: 2 | 3
  /** Slug of a city that must be in the trip. */
  include?: string
  reach: TripReach
}

export const TRIP_MIN_NIGHTS = 2
export const TRIP_MAX_NIGHTS = 21
/** Three cities only make sense with at least this many nights. */
export const TRIP_MIN_NIGHTS_3 = 5

interface CityRuns {
  city: string
  slug: string
  country: string
  countryCode: string
  lat: number
  lng: number
  /** [first night index, last night index] of each run inside the window. */
  spans: { run: Run; s: number; e: number }[]
}

/**
 * Every city sequence (2 or 3 cities, each hop within reach) and every
 * split of the nights into consecutive stays, scored by distinct productions
 * whose run covers at least one of your nights in that city. Best plan per
 * set of cities, ranked by productions, then shorter travel, then the most
 * even split of nights.
 */
export function planTrips(runs: Run[], q: TripQuery, limit = 30): TripPlan[] {
  const N = daysBetween(q.from, q.to)
  if (N < TRIP_MIN_NIGHTS || N > TRIP_MAX_NIGHTS) return []
  if (q.cities === 3 && N < TRIP_MIN_NIGHTS_3) return []
  const maxKm = REACH_KM[q.reach]
  const lastNight = addDaysISO(q.to, -1)

  const byCity = new Map<string, CityRuns>()
  for (const r of runs) {
    if (r.start_date > lastNight || r.end_date < q.from) continue
    const c = r.company
    if (!Number.isFinite(c.lat) || !Number.isFinite(c.lng)) continue
    let cr = byCity.get(c.city)
    if (!cr) {
      cr = { city: c.city, slug: citySlug(c.city), country: c.country, countryCode: c.country_code, lat: c.lat, lng: c.lng, spans: [] }
      byCity.set(c.city, cr)
    }
    cr.spans.push({ run: r, s: Math.max(0, daysBetween(q.from, r.start_date)), e: Math.min(N - 1, daysBetween(q.from, r.end_date)) })
  }
  const cities = [...byCity.values()]
  const km = (a: CityRuns, b: CityRuns) => haversineKm(a, b)
  const caught = (c: CityRuns, a: number, b: number) => c.spans.filter((x) => x.s <= b && x.e >= a)
  // count[city][a][b] = productions catchable staying nights a..b — O(1) in the search.
  const count = new Map<CityRuns, number[][]>()
  for (const c of cities) {
    const t: number[][] = []
    for (let a = 0; a < N; a++) {
      t[a] = []
      for (let b = a; b < N; b++) t[a][b] = caught(c, a, b).length
    }
    count.set(c, t)
  }

  // City sequences within reach.
  const seqs: CityRuns[][] = []
  for (const a of cities)
    for (const b of cities) {
      if (a === b || km(a, b) > maxKm) continue
      if (q.cities === 2) seqs.push([a, b])
      else
        for (const c of cities) {
          if (c === a || c === b || km(b, c) > maxKm) continue
          seqs.push([a, b, c])
        }
    }

  const best = new Map<string, TripPlan & { score: [number, number, number] }>()
  for (const seq of seqs) {
    if (q.include && !seq.some((c) => c.slug === q.include)) continue
    const key = seq.map((c) => c.slug).sort().join('|')
    const hops = seq.slice(1).map((c, i) => Math.round(km(seq[i], c)))
    const travel = hops.reduce((t, h) => t + h, 0)
    // Split points: stay i covers nights [cut[i], cut[i+1]-1].
    const splits: number[][] = []
    if (seq.length === 2) for (let x = 1; x < N; x++) splits.push([0, x, N])
    else for (let x = 1; x < N - 1; x++) for (let y = x + 1; y < N; y++) splits.push([0, x, y, N])
    for (const cut of splits) {
      const counts = seq.map((c, i) => count.get(c)![cut[i]][cut[i + 1] - 1])
      if (counts.some((n) => n === 0)) continue
      const productions = counts.reduce((t, n) => t + n, 0)
      const lens = seq.map((_, i) => cut[i + 1] - cut[i])
      const spread = Math.max(...lens) - Math.min(...lens)
      const score: [number, number, number] = [productions, -travel, -spread]
      const prev = best.get(key)
      const better =
        !prev ||
        score[0] > prev.score[0] ||
        (score[0] === prev.score[0] && (score[1] > prev.score[1] || (score[1] === prev.score[1] && score[2] > prev.score[2])))
      if (!better) continue
      const legsRuns = seq.map((c, i) => caught(c, cut[i], cut[i + 1] - 1))
      best.set(key, {
        score,
        hops,
        productions,
        legs: seq.map((c, i) => ({
          city: c.city,
          slug: c.slug,
          country: c.country,
          countryCode: c.countryCode,
          lat: c.lat,
          lng: c.lng,
          runs: legsRuns[i].map((x) => x.run),
          checkIn: addDaysISO(q.from, cut[i]),
          checkOut: addDaysISO(q.from, cut[i + 1]),
        })),
      })
    }
  }
  return [...best.values()]
    .sort((p, r) => r.score[0] - p.score[0] || r.score[1] - p.score[1] || r.score[2] - p.score[2])
    .slice(0, limit)
    .map(({ legs, hops, productions }) => ({ legs, hops, productions }))
}
