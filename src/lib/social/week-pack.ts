/**
 * F1 "This week on the world's stages" — the weekly Instagram post, as data.
 * (docs/features/instagram-social-playbook.md §3 F1, ROADMAP P6 / N5.)
 *
 * Pure: takes published runs + a week window, returns everything the post
 * needs — which runs get a slide, every line of slide copy, the caption,
 * hashtags, handles to tag and alt text. The images (instagram-cards.tsx) and
 * the command (scripts/social-week.ts) only render what this decides, so the
 * selftest can prove the trust rules without drawing a pixel.
 *
 * Trust rules (CLAUDE.md §8, src/lib/nights.ts):
 *   - Only rows the caller got from the published data layer.
 *   - A run is a span, not a show every night. Published nights are listed as
 *     nights; a run without them says NIGHTS_TBC. The only dates claimed for a
 *     TBC run are its first and final performance (start/end_date contract).
 *   - A run with published nights but none this week does not appear.
 */
import { addDays, format, parseISO } from 'date-fns'
import type { PerformanceWithCompany } from '../types'
import { NIGHTS_TBC, NIGHTS_TBC_LONG, nightsIn, nightsOf, nightTime } from '../nights'
import { isNonPerformance } from '../ingest-filters'

export { NIGHTS_TBC, NIGHTS_TBC_LONG }

/* ------------------------------------------------------------------ week */

export interface PostWeek {
  /** Monday, YYYY-MM-DD. */
  start: string
  /** The following Monday — the window is half-open, like hotel nights. */
  endExclusive: string
  /** Sunday, for display. */
  end: string
  /** "7 – 13 December 2026" */
  label: string
}

const iso = (d: Date) => format(d, 'yyyy-MM-dd')

/** The Monday-to-Sunday week that contains `day` (YYYY-MM-DD). */
export function weekContaining(day: string): PostWeek {
  const d = parseISO(day)
  const back = (d.getDay() + 6) % 7 // Mon=0 … Sun=6
  const mon = addDays(d, -back)
  const sun = addDays(mon, 6)
  return { start: iso(mon), end: iso(sun), endExclusive: iso(addDays(mon, 7)), label: longRange(mon, sun) }
}

/**
 * The week the Monday post is about: this week if today is Monday, otherwise
 * the coming one (the pack is prepared ahead of the Monday post).
 */
export function upcomingPostWeek(today: string): PostWeek {
  const d = parseISO(today)
  const ahead = (8 - d.getDay()) % 7 // days to next Monday (0 on Monday)
  return weekContaining(iso(addDays(d, ahead)))
}

function longRange(s: Date, e: Date): string {
  if (s.getMonth() === e.getMonth()) return `${format(s, 'd')} – ${format(e, 'd MMMM yyyy')}`
  if (s.getFullYear() === e.getFullYear()) return `${format(s, 'd MMMM')} – ${format(e, 'd MMMM yyyy')}`
  return `${format(s, 'd MMMM yyyy')} – ${format(e, 'd MMMM yyyy')}`
}

/* ----------------------------------------------------------- one slide */

export type Milestone = 'opens' | 'closes' | 'opens-and-closes' | 'continues'

export interface SlideNight {
  date: string
  /** "Tue 8 Dec" */
  label: string
  /** "19:30", venue-local, or null when the house has not published it. */
  time: string | null
}

export interface RunSlide {
  id: string
  title: string
  kind: 'ballet' | 'opera'
  house: string
  city: string
  country: string
  venue: string | null
  /** "Music Prokofiev · Choreography Christopher Wheeldon" */
  credits: string | null
  milestone: Milestone
  /** The headline date line — always a true statement about the run. */
  milestoneLabel: string
  /** Short form for the cover and the OG card: "Opens Wed 9 Dec". */
  milestoneShort: string
  /** "Run 4 December – 27 December 2026" */
  runLabel: string
  /** Published nights inside the week; null = not published (TBC). */
  nights: SlideNight[] | null
  /** "1 Dec 2026" — when the dates were last checked against the house. */
  verifiedOn: string | null
  /** Host of the house's own page the dates were checked against. */
  sourceHost: string | null
  /** House Instagram handle, without @. */
  instagram: string | null
}

const day = (s: string) => parseISO(s)
const fullDay = (s: string) => format(day(s), 'EEEE d MMMM')
const shortDay = (s: string) => format(day(s), 'EEE d MMM')

function runRange(start: string, end: string): string {
  const s = day(start)
  const e = day(end)
  if (start === end) return format(s, 'd MMMM yyyy')
  if (s.getFullYear() === e.getFullYear()) return `${format(s, 'd MMMM')} – ${format(e, 'd MMMM yyyy')}`
  return `${format(s, 'd MMMM yyyy')} – ${format(e, 'd MMMM yyyy')}`
}

function inWeek(d: string, w: PostWeek) {
  return d >= w.start && d < w.endExclusive
}

/**
 * Milestone of a run relative to the week — first/last performance only.
 * With published nights, those are the first and last nights still on
 * (cancelled ones dropped); otherwise the run's start/end_date contract.
 */
export function milestoneOf(run: Pick<PerformanceWithCompany, 'start_date' | 'end_date' | 'nights'>, w: PostWeek) {
  const on = nightsOf(run)
  const p = on && on.length ? { start_date: on[0].date, end_date: on[on.length - 1].date } : run
  const opens = inWeek(p.start_date, w)
  const closes = inWeek(p.end_date, w)
  const m: Milestone = opens && closes ? 'opens-and-closes' : opens ? 'opens' : closes ? 'closes' : 'continues'
  const long =
    m === 'opens-and-closes'
      ? p.start_date === p.end_date
        ? `One performance only · ${fullDay(p.start_date)}`
        : `Opens ${fullDay(p.start_date)} · final performance ${fullDay(p.end_date)}`
      : m === 'opens'
        ? `Opens ${fullDay(p.start_date)}`
        : m === 'closes'
          ? `Final performance ${fullDay(p.end_date)}`
          : `In the repertoire until ${format(day(p.end_date), 'd MMMM')}`
  const short =
    m === 'opens-and-closes'
      ? p.start_date === p.end_date
        ? `One night · ${shortDay(p.start_date)}`
        : `${shortDay(p.start_date)} – ${shortDay(p.end_date)}`
      : m === 'opens'
        ? `Opens ${shortDay(p.start_date)}`
        : m === 'closes'
          ? `Final ${shortDay(p.end_date)}`
          : `Until ${format(day(p.end_date), 'd MMM')}`
  return { milestone: m, long, short }
}

function hostOf(url?: string | null): string | null {
  if (!url) return null
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return null
  }
}

export function toSlide(p: PerformanceWithCompany, w: PostWeek): RunSlide {
  const ms = milestoneOf(p, w)
  const n = nightsIn(p, w.start, w.endExclusive)
  const credits =
    [p.composer && `Music ${p.composer}`, p.choreographer && `Choreography ${p.choreographer}`]
      .filter(Boolean)
      .join(' · ') || null
  return {
    id: p.id,
    title: p.title,
    kind: p.kind,
    house: p.company.name,
    city: p.company.city,
    country: p.company.country,
    venue: p.venue ?? p.company.venue ?? null,
    credits,
    milestone: ms.milestone,
    milestoneLabel: ms.long,
    milestoneShort: ms.short,
    runLabel: `Run ${runRange(p.start_date, p.end_date)}`,
    nights: n ? n.map((x) => ({ date: x.date, label: shortDay(x.date), time: nightTime(x) })) : null,
    verifiedOn: p.last_verified ? format(parseISO(p.last_verified), 'd MMM yyyy') : null,
    sourceHost: hostOf(p.source_url),
    instagram: p.company.instagram ? p.company.instagram.replace(/^@/, '') : null,
  }
}

/* ------------------------------------------------------------ selection */

export interface Skipped {
  id: string
  title: string
  house: string
  reason: string
}

/** Satori draws Latin only with the bundled fonts — anything else needs a human. */
const LATIN = /^[\p{Script=Latin}\p{N}\p{P}\p{Zs}\p{S}]+$/u

const norm = (s: string) =>
  s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()

/**
 * Which runs are eligible for the week, and why the others are not.
 * Duplicates (one production listed under two companies of the same house)
 * keep the listing whose company type matches the work.
 */
export function eligibleRuns(perfs: PerformanceWithCompany[], w: PostWeek) {
  const skipped: Skipped[] = []
  const keep = new Map<string, PerformanceWithCompany>()
  for (const p of perfs) {
    const s = { id: p.id, title: p.title, house: p.company.name }
    if (!(p.start_date < w.endExclusive && p.end_date >= w.start)) continue
    const n = nightsIn(p, w.start, w.endExclusive)
    if (n && n.length === 0) {
      skipped.push({ ...s, reason: 'no published night this week' })
      continue
    }
    if (isNonPerformance(p.title)) {
      skipped.push({ ...s, reason: 'not a performance (title filter)' })
      continue
    }
    if (!LATIN.test(p.title)) {
      skipped.push({ ...s, reason: 'non-Latin title — the card fonts cannot set it; add title_original or post by hand' })
      continue
    }
    const key = `${norm(p.title)}|${p.company.city}|${p.start_date}|${p.end_date}`
    const prev = keep.get(key)
    if (!prev) keep.set(key, p)
    else {
      const fits = (x: PerformanceWithCompany) => x.company.type === x.kind
      const winner = fits(p) && !fits(prev) ? p : prev
      const loser = winner === p ? prev : p
      keep.set(key, winner)
      skipped.push({ id: loser.id, title: loser.title, house: loser.company.name, reason: `duplicate of ${winner.company.name} listing` })
    }
  }
  return { runs: Array.from(keep.values()), skipped }
}

function score(p: PerformanceWithCompany, w: PostWeek): number {
  const ms = milestoneOf(p, w).milestone
  const n = nightsIn(p, w.start, w.endExclusive)
  return (
    (ms === 'opens' || ms === 'opens-and-closes' ? 4 : 0) +
    (ms === 'closes' || ms === 'opens-and-closes' ? 3 : 0) +
    (n && n.length > 0 ? 2 : 0) +
    (p.is_featured ? 2 : 0) +
    (p.last_verified ? 1 : 0)
  )
}

/**
 * Pick the slides: openings and final weeks first, then published nights,
 * featured, verified. At most one run per house and two per city, so the
 * carousel reads as the world, not one opera house.
 */
export function selectRuns(
  runs: PerformanceWithCompany[],
  w: PostWeek,
  opts: { max?: number; pick?: string[] } = {}
): PerformanceWithCompany[] {
  const max = opts.max ?? 5
  if (opts.pick?.length) {
    const byId = new Map(runs.map((r) => [r.id, r]))
    return opts.pick.map((id) => byId.get(id)).filter((r): r is PerformanceWithCompany => !!r).slice(0, max)
  }
  const ranked = [...runs].sort(
    (a, b) => score(b, w) - score(a, w) || a.start_date.localeCompare(b.start_date) || a.title.localeCompare(b.title)
  )
  const out: PerformanceWithCompany[] = []
  const houses = new Map<string, number>()
  const cities = new Map<string, number>()
  for (const r of ranked) {
    if (out.length >= max) break
    if ((houses.get(r.company.slug) ?? 0) >= 1 || (cities.get(r.company.city) ?? 0) >= 2) continue
    out.push(r)
    houses.set(r.company.slug, 1)
    cities.set(r.company.city, (cities.get(r.company.city) ?? 0) + 1)
  }
  // Present in date order of the headline milestone.
  return out.sort((a, b) => headlineDate(a, w).localeCompare(headlineDate(b, w)))
}

function headlineDate(p: PerformanceWithCompany, w: PostWeek): string {
  const m = milestoneOf(p, w).milestone
  return m === 'closes' ? p.end_date : m === 'continues' ? w.endExclusive + p.end_date : p.start_date
}

/* ------------------------------------------------------------- the post */

export interface WeekPack {
  week: PostWeek
  slides: RunSlide[]
  /** Everything eligible this week (for --pick). */
  candidates: RunSlide[]
  skipped: Skipped[]
  caption: string
  captionJa: string
  hashtags: string[]
  handles: string[]
  /** One per image, in carousel order (cover, runs…, close). */
  altText: string[]
  /** Where to geotag: the first slide's venue. */
  location: string | null
  /** Every slide carries last_verified — gates any "dates checked" claim. */
  allVerified: boolean
}

/** Repertoire with a real hashtag audience; anything else stays out of the tags. */
const KNOWN_WORK = new RegExp(
  '^(' +
    [
      'nutcracker', 'swanlake', 'giselle', 'cinderella', 'sleepingbeauty', 'romeoandjuliet', 'donquixote',
      'bayadere', 'coppelia', 'manon', 'onegin', 'sylphide', 'raymonda', 'corsaire', 'mayerling',
      'carmen', 'tosca', 'boheme', 'traviata', 'rigoletto', 'aida', 'turandot', 'madamabutterfly',
      'magicflute', 'dongiovanni', 'nozzedifigaro', 'rosenkavalier', 'lohengrin', 'parsifal', 'salome',
      'elektra', 'fidelio', 'norma', 'eugeneonegin', 'nabucco', 'otello', 'falstaff', 'macbeth',
      'luciadilammermoor', 'cosifantutte', 'cenerentola', 'samsonetdalila', 'mariastuarda', 'clemenzaditito',
    ].join('|') +
    ')$'
)

const TITLE_STOP = /^(the|la|le|les|il|der|die|das|el)\s+/i

function tagOf(s: string): string {
  return norm(s.replace(TITLE_STOP, '')).replace(/ /g, '')
}

function listJoin(xs: string[]): string {
  if (xs.length <= 1) return xs.join('')
  return `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`
}

function count(n: number): string {
  return ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven'][n] ?? String(n)
}

/** The signature CTA — only when every slide's dates carry a verification. */
export const CTA = 'Full week, with dates confirmed against each house — link in bio.'
export const CTA_JA = '各劇場の公式情報で確認した今週の全公演は、プロフィールのリンクから。'
/** Fallback when any slide lacks `last_verified`: no provenance we cannot show. */
export const CTA_PLAIN = 'Full week, from each house’s published season — link in bio.'
export const CTA_PLAIN_JA = '各劇場が発表したシーズンから、今週の全公演はプロフィールのリンクで。'

export function buildWeekPack(
  perfs: PerformanceWithCompany[],
  week: PostWeek,
  opts: { max?: number; pick?: string[] } = {}
): WeekPack {
  const { runs, skipped } = eligibleRuns(perfs, week)
  const chosen = selectRuns(runs, week, opts)
  const slides = chosen.map((p) => toSlide(p, week))
  const candidates = runs.map((p) => toSlide(p, week))

  const cities = Array.from(new Set(slides.map((s) => s.city)))
  const opening = slides.filter((s) => s.milestone === 'opens' || s.milestone === 'opens-and-closes')
  const closing = slides.filter((s) => s.milestone === 'closes')
  const tbc = slides.some((s) => s.nights === null)
  const allVerified = slides.length > 0 && slides.every((s) => s.verifiedOn !== null)
  const startOf = new Map(chosen.map((p) => [p.id, p.start_date]))

  const observation = [
    `${count(slides.length)[0].toUpperCase()}${count(slides.length).slice(1)} ${slides.length === 1 ? 'production' : 'productions'} in ${listJoin(cities)}.`,
    opening.length
      ? `${listJoin([
          ...opening.slice(0, 2).map((s) => `${s.title} opens in ${s.city} on ${format(day(startOf.get(s.id)!), 'EEEE')}`),
          ...(opening.length > 2 ? [`${count(opening.length - 2)} more ${opening.length - 2 === 1 ? 'opening' : 'openings'} follow`] : []),
        ])}.`
      : null,
    closing.length ? `Last chance: ${listJoin(closing.map((s) => `${s.title} in ${s.city}`))}.` : null,
    tbc ? 'Where a house has not yet published its individual nights, the slide says so — the run is a span, not a show every night.' : null,
  ].filter(Boolean)

  const handles = Array.from(new Set(slides.map((s) => s.instagram).filter((h): h is string => !!h)))

  // Broad → travel → city → work. Work tags only for repertoire titles people
  // actually search (short, ≤ 3 words) — not programme names like "Stay Tuned".
  const tags = new Set<string>()
  if (slides.some((s) => s.kind === 'ballet')) tags.add('ballet')
  if (slides.some((s) => s.kind === 'opera')) tags.add('opera')
  for (const t of ['culturaltravel', 'operahouse']) tags.add(t)
  for (const c of cities) tags.add(tagOf(c))
  for (const s of slides) {
    const t = tagOf(s.title)
    if (KNOWN_WORK.test(t)) tags.add(t)
  }
  const hashtags = Array.from(tags).filter((t) => t.length > 2).slice(0, 12).map((t) => `#${t}`)

  const caption = [
    `This week on the world’s stages, ${week.label.replace(/ \d{4}$/, '')}.`,
    '',
    ...observation,
    '',
    allVerified ? CTA : CTA_PLAIN,
    '',
    handles.map((h) => `@${h}`).join(' '),
    '',
    hashtags.join(' '),
  ]
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()

  const captionJa = [
    `今週の世界の舞台（${week.label}）。`,
    '',
    `${cities.join('、')} から ${slides.length} 演目。`,
    opening.length ? `開幕：${opening.map((s) => `${s.title}（${s.city}）`).join('、')}。` : '',
    closing.length ? `千秋楽：${closing.map((s) => `${s.title}（${s.city}）`).join('、')}。` : '',
    tbc ? '各回の日程を劇場がまだ公開していない公演は、スライドに「Nights to be confirmed」と明記しています（期間中に毎晩上演されるわけではありません）。' : '',
    '',
    allVerified ? CTA_JA : CTA_PLAIN_JA,
  ]
    .filter((l, i, a) => l !== '' || a[i - 1] !== '')
    .join('\n')
    .trim()

  const total = slides.length + 2
  const altText = [
    `Slide 1 of ${total}. Typographic cover on warm paper: “This week on stage, ${week.label}”, première. Contents: ${slides
      .map((s) => `${s.title}, ${s.house}, ${s.city} — ${s.milestoneShort}`)
      .join('; ')}.`,
    ...slides.map(
      (s, i) =>
        `Slide ${i + 2} of ${total}. ${s.kind === 'ballet' ? 'Ballet' : 'Opera'} in ${s.city}. ${s.title}, ${s.house}${
          s.venue ? `, ${s.venue}` : ''
        }. ${s.milestoneLabel}. ${s.runLabel}. ${
          s.nights
            ? `Performances this week: ${s.nights.map((n) => `${n.label}${n.time ? ` at ${n.time}` : ''}`).join(', ')}.`
            : `${NIGHTS_TBC}.`
        }${s.verifiedOn ? ` Dates verified ${s.verifiedOn}.` : ''}`
    ),
    `Slide ${total} of ${total}. première — the world’s great stages, worth the journey. The full week${allVerified ? ', with dates checked with each house' : ''}: premierestages.com/this-week.`,
  ]

  return {
    week,
    slides,
    candidates,
    skipped,
    caption,
    captionJa,
    hashtags,
    handles,
    altText,
    location: slides[0]?.venue ? `${slides[0].venue}, ${slides[0].city}` : null,
    allVerified,
  }
}
