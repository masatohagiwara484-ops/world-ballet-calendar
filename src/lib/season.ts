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
 * Nothing here invents a night. When a run's nights are published (approved),
 * every view reads them — bars carry a tick per night, openings use the first
 * and last real night, a heatmap week counts a run only if it plays that week,
 * and trips count a run only on a night you stay. Runs without nights fall back
 * to their span and are labelled "nights to be confirmed" by the views.
 * Rules: src/lib/nights.ts (one source of truth).
 */
import { addDaysISO } from './dates'
import { citySlug, regionOf, type CityRegion } from './geo'
import { hasNightIn, nightsOf, runSpan } from './nights'
import type { PerformanceNight, PerformanceWithCompany } from './types'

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
  opts: { kind?: KindFilter; region?: CityRegion | null; country?: string | null } = {}
): Run[] {
  const keep = new Map<string, Run>()
  for (const r of rows) {
    if (!r.company) continue
    const span = runSpan(r)
    if (!span || span.end < today) continue
    if (opts.kind && opts.kind !== 'all' && r.kind !== opts.kind) continue
    if (opts.region && regionOf(r.company.country_code) !== opts.region) continue
    if (opts.country && r.company.country_code?.toLowerCase() !== opts.country) continue
    const key = `${r.title.trim().toLowerCase()}|${r.start_date}|${r.end_date}|${r.company.city}`
    const prev = keep.get(key)
    if (!prev || (prev.company.type !== r.kind && r.company.type === r.kind)) keep.set(key, r)
  }
  return [...keep.values()].sort(
    (a, b) => a.start_date.localeCompare(b.start_date) || a.title.localeCompare(b.title)
  )
}

/** The countries these runs play in (lowercase ISO code), most runs first — for the country filter. */
export function countriesOf(runs: Run[]): { code: string; name: string; runs: number }[] {
  const by = new Map<string, { code: string; name: string; runs: number }>()
  for (const r of runs) {
    const code = r.company.country_code?.toLowerCase()
    if (!code) continue
    const c = by.get(code) ?? { code, name: r.company.country, runs: 0 }
    c.runs++
    by.set(code, c)
  }
  return [...by.values()].sort((a, b) => a.name.localeCompare(b.name))
}

/**
 * Where the timeline ends: the first of the month after the last night of the
 * latest run, so every published run is on it — never less than `minMonths`.
 */
export function seasonEnd(runs: Run[], from: string, minMonths = 4): string {
  let last = from
  for (const r of runs) {
    const end = runSpan(r)?.end
    if (end && end > last) last = end
  }
  const to = addMonthsISO(last, 1)
  const min = addMonthsISO(from, minMonths)
  return to > min ? to : min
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
  /** One tick per published night inside the window, as % of the BAR's width. Null = nights not confirmed. */
  ticks: number[] | null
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
    const span = runSpan(r)
    if (!span || span.end < from || span.start >= to) continue
    const k = r.company.city
    byCity.set(k, [...(byCity.get(k) ?? []), r])
  }
  const out: TimelineCity[] = []
  for (const [city, list] of byCity) {
    const laneEnds: number[] = []
    const bars = list.map((run) => {
      const span = runSpan(run)!
      const a = Math.max(0, daysBetween(from, span.start)) * pxPerDay
      const b = Math.min(total, daysBetween(from, span.end) + 1) * pxPerDay
      const w = Math.max(b - a, 8)
      // A tick at the middle of each night's day, relative to the bar.
      const nights = nightsOf(run)
      const ticks = nights
        ? nights
            .filter((n) => n.date >= from && n.date < to)
            .map((n) => (((daysBetween(from, n.date) + 0.5) * pxPerDay - a) / w) * 100)
            .filter((x, i, all) => x >= 0 && x <= 100 && all.indexOf(x) === i)
        : null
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
        ticks,
      }
    })
    const c = list[0].company
    out.push({ city, slug: citySlug(city), country: c.country, runs: list.length, lanes: laneEnds.length, bars })
  }
  return out.sort((a, b) => b.runs - a.runs || a.city.localeCompare(b.city))
}

/** One run on the comparison strip: a line from first night to last, dots on published nights. */
export interface StripLine {
  run: Run
  /** % of the track. */
  left: number
  width: number
  lane: number
  /** Published nights as % of the line's width; null when the house has not published them. */
  dots: number[] | null
}

export interface CompanyStrip {
  slug: string
  name: string
  city: string
  country: string
  lanes: number
  lines: StripLine[]
}

/** The companies on offer for comparison: every company with a run in [from, to), most runs first. */
export function companiesOf(runs: Run[]): { slug: string; name: string; city: string; country: string; country_code: string; runs: number }[] {
  const by = new Map<string, { slug: string; name: string; city: string; country: string; country_code: string; runs: number }>()
  for (const r of runs) {
    const c = r.company
    const e = by.get(c.slug) ?? { slug: c.slug, name: c.name, city: c.city, country: c.country, country_code: (c.country_code ?? '').toLowerCase(), runs: 0 }
    e.runs++
    by.set(c.slug, e)
  }
  return [...by.values()].sort((a, b) => b.runs - a.runs || a.name.localeCompare(b.name))
}

/**
 * The comparison strips, one per chosen company in the reader's order. Runs
 * that overlap in one company stack in lanes; a run's nights become dots.
 */
export function companyStrips(runs: Run[], slugs: string[], from: string, to: string): CompanyStrip[] {
  const total = daysBetween(from, to)
  const out: CompanyStrip[] = []
  for (const slug of slugs) {
    const list = runs
      .filter((r) => r.company.slug === slug)
      .map((r) => ({ r, span: runSpan(r) }))
      .filter((x): x is { r: Run; span: { start: string; end: string } } => !!x.span && x.span.end >= from && x.span.start < to)
      .sort((a, b) => a.span.start.localeCompare(b.span.start))
    const laneEnds: number[] = []
    const lines = list.map(({ r, span }) => {
      const a = Math.max(0, daysBetween(from, span.start))
      const b = Math.min(total, daysBetween(from, span.end) + 1)
      let lane = laneEnds.findIndex((e) => e + 1 <= a)
      if (lane < 0) {
        laneEnds.push(b)
        lane = laneEnds.length - 1
      } else laneEnds[lane] = b
      const w = Math.max(b - a, 1)
      const nights = nightsOf(r)
      const dots = nights
        ? nights
            .filter((n) => n.date >= from && n.date < to)
            .map((n) => ((daysBetween(from, n.date) + 0.5 - a) / w) * 100)
            .filter((x, i, all) => x >= 0 && x <= 100 && all.indexOf(x) === i)
        : null
      return { run: r, left: (a / total) * 100, width: (w / total) * 100, lane, dots }
    })
    const c = list[0]?.r.company ?? runs.find((r) => r.company.slug === slug)?.company
    if (!c) continue
    out.push({ slug, name: c.name, city: c.city, country: c.country, lanes: Math.max(1, laneEnds.length), lines })
  }
  return out
}

/* ---------------- 2 · openings & last nights ---------------- */

export interface LedgerEntry {
  type: 'opens' | 'closes' | 'one-night'
  run: Run
  /** The published night this entry is (first / last / only) — its curtain time. Absent for runs without nights. */
  night?: PerformanceNight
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
    // The real first and last night when published, else the run's boundaries.
    const nights = nightsOf(run)
    if (nights && nights.length === 0) continue // every night cancelled
    const first = nights ? nights[0] : undefined
    const last = nights ? nights[nights.length - 1] : undefined
    const start = first?.date ?? run.start_date
    const end = last?.date ?? run.end_date
    if (start === end) {
      if (start >= from && start <= to && show !== 'closes') add(start, { type: 'one-night', run, night: first })
      continue
    }
    if (show !== 'closes' && start >= from && start <= to) add(start, { type: 'opens', run, night: first })
    if (show !== 'opens' && end >= from && end <= to) add(end, { type: 'closes', run, night: last })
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
  const span = (r: Run) => runSpan(r) ?? { start: r.start_date, end: '0000-01-01' }
  return runs
    .filter((r) => span(r).start <= today && daysBetween(today, span(r).end) >= minDaysLeft)
    .sort((a, b) => span(a).end.localeCompare(span(b).end))
    .slice(0, limit)
}

/* ---------------- 3 · city × week heatmap ---------------- */

export interface HeatRow {
  city: string
  slug: string
  country: string
  counts: number[]
}

/**
 * Is the run on stage in the week starting `week`? A run with published
 * nights only if one falls that week; a fallback run by its span, so the map
 * never empties while night coverage grows.
 */
export function playsInWeek(r: Run, week: string): boolean {
  return hasNightIn(r, week, addDaysISO(week, 7)).hit
}

/** Runs on stage per city for `n` weeks starting Monday `firstWeek`. */
export function heatmap(runs: Run[], firstWeek: string, n = 13): { weeks: string[]; rows: HeatRow[] } {
  const weeks = Array.from({ length: n }, (_, i) => addDaysISO(firstWeek, i * 7))
  const byCity = new Map<string, Run[]>()
  for (const r of runs) byCity.set(r.company.city, [...(byCity.get(r.company.city) ?? []), r])
  const rows: HeatRow[] = []
  for (const [city, list] of byCity) {
    const counts = weeks.map((w) => list.filter((r) => playsInWeek(r, w)).length)
    if (counts.some(Boolean)) rows.push({ city, slug: citySlug(city), country: list[0].company.country, counts })
  }
  const total = (r: HeatRow) => r.counts.reduce((s, x) => s + x, 0)
  return { weeks, rows: rows.sort((a, b) => total(b) - total(a) || a.city.localeCompare(b.city)) }
}

/** Runs on stage in a city during the week starting `week`. */
export function runsInWeek(runs: Run[], city: string, week: string): Run[] {
  return runs.filter((r) => r.company.city === city && playsInWeek(r, week))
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
  /** Runs you can see here: a published night during your stay, or (unconfirmed) a span that overlaps it. */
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
  /** Of those, how many have a confirmed night during your stay. */
  confirmed: number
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
  /**
   * Each run inside the window: the stay-night indexes it is on stage
   * (`at`, published nights) or its [s, e] span (fallback, unconfirmed).
   */
  spans: { run: Run; s: number; e: number; at: number[] | null }[]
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
    const span = runSpan(r)
    if (!span || span.start > lastNight || span.end < q.from) continue
    const nights = nightsOf(r)
    const at = nights
      ? [...new Set(nights.filter((n) => n.date >= q.from && n.date <= lastNight).map((n) => daysBetween(q.from, n.date)))]
      : null
    if (at && at.length === 0) continue // its real nights all fall outside your stay
    const c = r.company
    if (!Number.isFinite(c.lat) || !Number.isFinite(c.lng)) continue
    let cr = byCity.get(c.city)
    if (!cr) {
      cr = { city: c.city, slug: citySlug(c.city), country: c.country, countryCode: c.country_code, lat: c.lat, lng: c.lng, spans: [] }
      byCity.set(c.city, cr)
    }
    cr.spans.push({ run: r, s: Math.max(0, daysBetween(q.from, r.start_date)), e: Math.min(N - 1, daysBetween(q.from, r.end_date)), at })
  }
  const cities = [...byCity.values()]
  const km = (a: CityRuns, b: CityRuns) => haversineKm(a, b)
  // A confirmed run counts only if it plays on a night you stay; a fallback run by span.
  const caught = (c: CityRuns, a: number, b: number) =>
    c.spans.filter((x) => (x.at ? x.at.some((i) => i >= a && i <= b) : x.s <= b && x.e >= a))
  // count/sure[city][a][b] = productions (all / confirmed) catchable staying nights a..b — O(1) in the search.
  const count = new Map<CityRuns, number[][]>()
  const sure = new Map<CityRuns, number[][]>()
  for (const c of cities) {
    const t: number[][] = []
    const u: number[][] = []
    for (let a = 0; a < N; a++) {
      t[a] = []
      u[a] = []
      for (let b = a; b < N; b++) {
        const hit = caught(c, a, b)
        t[a][b] = hit.length
        u[a][b] = hit.filter((x) => x.at).length
      }
    }
    count.set(c, t)
    sure.set(c, u)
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

  const best = new Map<string, TripPlan & { score: [number, number, number, number] }>()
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
      // Next after the production count: confirmed nights (a sure evening beats a run that may be dark), then travel.
      const confirmed = seq.reduce((t, c, i) => t + sure.get(c)![cut[i]][cut[i + 1] - 1], 0)
      const lens = seq.map((_, i) => cut[i + 1] - cut[i])
      const spread = Math.max(...lens) - Math.min(...lens)
      const score: [number, number, number, number] = [productions, confirmed, -travel, -spread]
      const prev = best.get(key)
      const better = !prev || compareScore(score, prev.score) < 0
      if (!better) continue
      const legsRuns = seq.map((c, i) => caught(c, cut[i], cut[i + 1] - 1))
      best.set(key, {
        score,
        hops,
        productions,
        confirmed,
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
    .sort((p, r) => compareScore(p.score, r.score))
    .slice(0, limit)
    .map(({ legs, hops, productions, confirmed }) => ({ legs, hops, productions, confirmed }))
}

/** Negative when `a` ranks before `b` (higher is better, field by field). */
function compareScore(a: number[], b: number[]): number {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return b[i] - a[i]
  return 0
}
