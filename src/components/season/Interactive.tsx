'use client'

/**
 * The two season views whose detail opens where the reader tapped (Task 6
 * follow-up, owner feedback 2026-12-03):
 *   • Timeline — tapping a bar opens the run directly under that city's row.
 *   • Heatmap  — tapping a cell opens the week under that city's row on
 *                phones; on wide screens it fills the sticky column beside.
 *
 * Selection is client state (instant, no reload) mirrored into the URL with
 * replaceState, so a selection is still shareable; every bar and cell is a
 * real link, so without JavaScript the server renders the same open panel.
 *
 * The timeline and heatmap scroll sideways on small screens. A panel inside
 * that scroller is pinned to the visible width (sticky + measured width) so it
 * never slides out of view.
 */
import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react'
import Link from 'next/link'
import clsx from 'clsx'
import { format, parseISO } from 'date-fns'
import { ArrowUpRight, ChevronLeft, ChevronRight, X } from 'lucide-react'
import { addDaysISO } from '@/lib/dates'
import { partnerOptions } from '@/lib/affiliate'
import PartnerChoice from '@/components/shared/PartnerChoice'
import { KIND_LABEL } from '@/components/shared/design'
import { formatRange } from '@/components/shared/format'
import { daysBetween, heatmap, runsInWeek, timeline, type Run } from '@/lib/season'
import { hasConfirmedNights, isPastNight, nightsIn, nightTime, runSpan, NIGHTS_TBC } from '@/lib/nights'
import { timezoneOf } from '@/lib/geo'
import {
  Disclosure,
  TicketLink,
  ctxFor,
  eyebrow,
  outline,
  primary,
  short,
  stayRange,
  viewHref,
  type CalendarParams,
} from './shared'

/* ---------------- shared client bits ---------------- */

/** Visible width of a horizontal scroller, kept current on resize. */
function useVisibleWidth(ref: RefObject<HTMLElement>) {
  const [w, setW] = useState<number | null>(null)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const update = () => setW(el.clientWidth)
    update()
    const ro = new ResizeObserver(update)
    ro.observe(el)
    return () => ro.disconnect()
  }, [ref])
  return w
}

/** Bring a just-opened panel into view without jumping past what was tapped. */
function reveal(el: HTMLElement | null) {
  if (!el) return
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  el.scrollIntoView({ block: 'nearest', behavior: reduce ? 'auto' : 'smooth' })
}

/** Mirror the selection into the address bar without a navigation. */
function syncUrl(href: string) {
  window.history.replaceState(window.history.state, '', href)
}

/**
 * A full-width panel living inside a sideways scroller: pinned to the left of
 * the visible area and as wide as it, minus the scroller's own side padding.
 */
function Pinned({ width, children, className }: { width: number | null; children: React.ReactNode; className?: string }) {
  return (
    <div
      className={clsx('sticky left-4 md:left-0 z-20', className)}
      style={width ? { width: width - (typeof window !== 'undefined' && window.innerWidth < 768 ? 32 : 0) } : undefined}
    >
      {children}
    </div>
  )
}

/* ---------------- 1 · timeline ---------------- */

/**
 * Two looks under comparison (owner, 2026-12-07) — one per preview branch:
 *   'print' — the printed listing: ink rules, ballet filled, opera a velvet outline.
 *   'band'  — the theatre's running order: alternate rows tinted, opera a pale velvet band.
 */
const LOOK: 'print' | 'band' = 'print'

const LANE = 36
const BAR = 28
/** Width of one month on the timeline, px. */
const MONTH_PX = 240
/** Paper tints used by the 'band' look — opaque, so the sticky city column hides what passes under it. */
const STRIPE = '#EAE5DC'
const OPERA_BAND = '#DCC9C4'

export function TimelineView({
  runs,
  today,
  from,
  to,
  params,
}: {
  runs: Run[]
  today: string
  from: string
  to: string
  params: CalendarParams
}) {
  const total = daysBetween(from, to)
  // A month is ~MONTH_PX wide, so a longer season scrolls rather than squeezes.
  const track = Math.round((total / 30.44) * MONTH_PX)
  const rows = useMemo(() => timeline(runs, from, to, track), [runs, from, to, track])
  const pct = (iso: string) => (daysBetween(from, iso) / total) * 100
  const months: string[] = []
  for (let m = from; m < to; m = format(new Date(Date.UTC(+m.slice(0, 4), +m.slice(5, 7), 1)), 'yyyy-MM-dd')) months.push(m)

  const [selId, setSelId] = useState<string | null>(() => (runs.some((r) => r.id === params.sel.run) ? params.sel.run! : null))
  const selected = runs.find((r) => r.id === selId) ?? null
  const scroller = useRef<HTMLDivElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const width = useVisibleWidth(scroller)
  const userPicked = useRef(false)
  const axis = useRef<HTMLDivElement>(null)
  const [year, setYear] = useState(from.slice(0, 4))

  // The axis follows the rows sideways; the year shows where the left edge is.
  const follow = useCallback(() => {
    const el = scroller.current
    if (!el) return
    if (axis.current) {
      axis.current.style.transform = `translateX(${-el.scrollLeft}px)`
      // A month that began off the left edge keeps its name in view until the next one arrives.
      for (const lab of axis.current.querySelectorAll<HTMLElement>('[data-month-label]')) {
        const start = +lab.dataset.start!
        const room = +lab.dataset.end! - start - lab.offsetWidth
        lab.style.transform = `translateX(${Math.max(0, Math.min(el.scrollLeft - start, room))}px)`
      }
    }
    const day = Math.min(total - 1, Math.max(0, Math.floor((el.scrollLeft / track) * total)))
    setYear(addDaysISO(from, day).slice(0, 4))
  }, [from, total, track])
  const smooth = () => (window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth')
  const goTo = (m: string) => scroller.current?.scrollTo({ left: (daysBetween(from, m) / total) * track, behavior: smooth() })
  const page = (dir: number) => scroller.current?.scrollBy({ left: dir * (scroller.current.clientWidth - 200), behavior: smooth() })

  const choose = useCallback(
    (id: string | null) => {
      userPicked.current = true
      setSelId(id)
      syncUrl(viewHref(params, id ? { run: id } : {}))
    },
    [params]
  )

  useEffect(() => {
    if (selId && userPicked.current) reveal(panel.current)
  }, [selId])

  const band = LOOK === 'band'
  const barClass = (ballet: boolean) =>
    ballet ? 'bg-gold text-stage' : band ? 'text-ivory' : 'border border-gold bg-stage text-gold'
  const operaSwatch = band ? 'w-6 h-3 rounded-[2px]' : 'w-6 h-3 rounded-[2px] border border-gold bg-stage'

  return (
    <section aria-label="Season timeline" className="min-w-0">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-[13px] text-ivory/80 mb-4">
        <span className="inline-flex items-center gap-2"><span className="w-6 h-3 rounded-[2px] bg-gold" />Ballet</span>
        <span className="inline-flex items-center gap-2">
          <span className={operaSwatch} style={band ? { background: OPERA_BAND } : undefined} />
          Opera
        </span>
        <span className="inline-flex items-center gap-2"><span className="h-4 border-l border-dashed border-gold" />Today</span>
        <span className="inline-flex items-center gap-2">
          <span className="relative w-6 h-3 rounded-[2px] bg-gold">
            <span className="absolute bottom-0 left-[30%] h-[5px] border-l-2 border-stage" />
            <span className="absolute bottom-0 left-[70%] h-[5px] border-l-2 border-stage" />
          </span>
          A performance
        </span>
        <span className="text-ivory/65">A bar is a run, first night to last — not every date inside it is a performance.</span>
      </div>

      {/* Month axis — stays under the masthead while the rows scroll by and
          follows them sideways. The year, in the city column, changes as you go. */}
      <div className="sticky top-16 z-30 -mx-4 md:mx-0 bg-stage border-y border-ivory">
        <div className="flex items-stretch h-10">
          <span aria-live="polite" className="flex-shrink-0 w-[104px] md:w-[148px] pl-4 md:pl-0 flex items-center font-serif text-[22px] leading-none">
            {year}
          </span>
          <div className="relative flex-1 min-w-0 overflow-hidden">
            <div ref={axis} className="absolute inset-y-0 left-0 will-change-transform" style={{ width: track }}>
              {months.map((m, i) => (
                <span
                  key={m}
                  className="absolute top-0 bottom-0 border-l border-[rgba(25,23,20,0.35)]"
                  style={{ left: `${Math.max(0, pct(m))}%`, width: `${((i < months.length - 1 ? pct(months[i + 1]) : 100) - Math.max(0, pct(m)))}%` }}
                >
                  <button
                    type="button"
                    data-month-label
                    data-start={Math.round((Math.max(0, pct(m)) / 100) * track)}
                    data-end={Math.round(((i < months.length - 1 ? pct(months[i + 1]) : 100) / 100) * track)}
                    onClick={() => goTo(m)}
                    className="h-full px-2 text-[11px] font-semibold tracking-[0.12em] uppercase whitespace-nowrap hover:text-gold"
                  >
                    {format(parseISO(m), m.slice(5, 7) === '01' ? 'MMM yyyy' : 'MMM')}
                  </button>
                </span>
              ))}
            </div>
          </div>
          <span className="hidden md:flex w-[76px] items-center justify-end gap-1">
            <button type="button" onClick={() => page(-1)} aria-label="Earlier months" className="w-8 h-8 rounded-full border border-[rgba(25,23,20,0.3)] hover:border-ivory flex items-center justify-center">
              <ChevronLeft size={16} aria-hidden />
            </button>
            <button type="button" onClick={() => page(1)} aria-label="Later months" className="w-8 h-8 rounded-full border border-[rgba(25,23,20,0.3)] hover:border-ivory flex items-center justify-center">
              <ChevronRight size={16} aria-hidden />
            </button>
          </span>
        </div>
      </div>

      <div ref={scroller} onScroll={follow} className="overflow-x-auto -mx-4 md:mx-0">
        <div className="w-max pr-4 md:pr-[76px]">
          {rows.map((c, i) => {
            const tint = band && i % 2 === 1 ? STRIPE : undefined
            return (
              <Fragment key={c.city}>
                <div
                  className={clsx('flex', band ? '' : 'border-b border-[rgba(25,23,20,0.16)]')}
                  style={{ background: tint, width: 'max-content' }}
                >
                  {/* The city column travels with you sideways and hides what scrolls under it. */}
                  <div
                    className="sticky left-0 z-10 flex-shrink-0 w-[104px] md:w-[148px] pl-4 md:pl-0 pr-2 pt-2 pb-2 bg-stage"
                    style={tint ? { background: tint } : undefined}
                  >
                    <Link href={`/cities/${c.slug}`} className="block font-serif text-[18px] md:text-[20px] leading-tight hover:text-gold">
                      {c.city}
                    </Link>
                    <p className="mt-0.5 text-[11px] leading-snug text-ivory/70">
                      {c.country}
                      <span className="hidden md:inline"> · {c.runs} {c.runs === 1 ? 'run' : 'runs'}</span>
                    </p>
                  </div>
                  <div className="relative flex-shrink-0" style={{ width: track, height: Math.max(c.lanes * LANE + 12, 56) }}>
                    {/* Month rules run down through the rows. */}
                    {months.slice(1).map((m) => (
                      <span key={m} aria-hidden className="absolute top-0 bottom-0 border-l border-[rgba(25,23,20,0.08)]" style={{ left: `${pct(m)}%` }} />
                    ))}
                    <span className="absolute top-0 bottom-0 border-l border-dashed border-gold" style={{ left: `${pct(today)}%` }} aria-hidden />
                    {c.bars.map((b) => {
                      const ballet = b.run.kind === 'ballet'
                      const on = selId === b.run.id
                      const top = 10 + b.lane * LANE
                      const href = viewHref(params, { run: b.run.id })
                      const span = runSpan(b.run) ?? { start: b.run.start_date, end: b.run.end_date }
                      const shown = nightsIn(b.run, from, to)
                      const label = `${b.run.title}, ${b.run.company.name}, ${formatRange(span.start, span.end)}, ${
                        shown ? `${shown.length} ${shown.length === 1 ? 'performance' : 'performances'} shown` : NIGHTS_TBC.toLowerCase()
                      }`
                      const pick = (e: React.MouseEvent) => {
                        e.preventDefault()
                        choose(on ? null : b.run.id)
                      }
                      return (
                        <span key={b.run.id}>
                          <a
                            href={href}
                            onClick={pick}
                            title={label}
                            aria-label={label}
                            aria-expanded={on}
                            className={clsx(
                              'absolute rounded-[3px] flex items-center overflow-clip transition-shadow hover:shadow-[0_0_0_2px_rgba(25,23,20,0.35)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-ivory',
                              barClass(ballet),
                              on && 'ring-2 ring-brass ring-offset-2 ring-offset-stage'
                            )}
                            style={{ left: `${b.left}%`, width: `${b.width}%`, top, height: BAR, background: !ballet && band ? OPERA_BAND : undefined }}
                          >
                            {b.ticks?.map((t) => (
                              <span
                                key={t}
                                aria-hidden
                                className={clsx('absolute bottom-0 h-[6px] border-l-2 -translate-x-1/2', ballet ? 'border-stage' : 'border-gold')}
                                style={{ left: `${t}%` }}
                              />
                            ))}
                            {/* The title stays in view while the bar's start scrolls under the city column. */}
                            {b.inside && (
                              <span className="sticky left-[112px] md:left-[156px] px-2.5 text-[13px] font-medium whitespace-nowrap">{b.run.title}</span>
                            )}
                          </a>
                          {!b.inside && (
                            <a
                              href={href}
                              onClick={pick}
                              tabIndex={-1}
                              aria-hidden
                              className={clsx('absolute flex items-center text-[13px] font-medium whitespace-nowrap hover:underline', on && 'underline')}
                              style={
                                b.labelLeft
                                  ? { right: `calc(${100 - b.left}% + 6px)`, top, height: BAR }
                                  : { left: `calc(${b.left + b.width}% + 6px)`, top, height: BAR }
                              }
                            >
                              {b.run.title}
                            </a>
                          )}
                        </span>
                      )
                    })}
                  </div>
                </div>

                {/* The run opens right here, under the row that was tapped. */}
                {selected && selected.company.city === c.city && (
                  <Pinned width={width} className="py-3">
                    <div ref={panel} className="scroll-mt-28 scroll-mb-4">
                      <SelectedRun run={selected} runs={runs} today={today} onPick={choose} />
                    </div>
                  </Pinned>
                )}
              </Fragment>
            )
          })}
        </div>
      </div>
      <p className="mt-3 text-xs text-ivory/70">
        Scroll sideways for later months. Tap a bar for tickets and a stay fitted to it.
      </p>
    </section>
  )
}

function SelectedRun({ run, runs, today, onPick }: { run: Run; runs: Run[]; today: string; onPick: (id: string | null) => void }) {
  const checkIn = run.start_date > today ? run.start_date : today
  const lastOut = addDaysISO(run.end_date, 1)
  const out = addDaysISO(checkIn, 2) < lastOut ? addDaysISO(checkIn, 2) : lastOut
  const also = runs.filter((r) => r.id !== run.id && r.company.city === run.company.city && r.start_date <= run.end_date && r.end_date >= checkIn)
  const venue = run.venue ?? run.company.venue
  return (
    <div role="region" aria-label={`${run.title} — details`} className="border border-ivory bg-stage-elevated rounded-[6px] p-5 md:p-6 relative motion-safe:animate-rise-in">
      <button type="button" onClick={() => onPick(null)} aria-label="Close" className="absolute top-3 right-3 w-10 h-10 inline-flex items-center justify-center rounded-full hover:bg-stage-raised">
        <X size={18} aria-hidden />
      </button>
      <div className="grid gap-5 lg:grid-cols-[1fr_auto] lg:items-end">
        <div className="pr-10">
          <p className={eyebrow}>
            {KIND_LABEL[run.kind]} · {run.company.city}
          </p>
          <Link href={`/performances/${run.id}`} className="block mt-1.5 font-serif text-3xl md:text-4xl leading-tight hover:text-gold">
            {run.title}
          </Link>
          <p className="mt-1 text-[15px] text-ivory/75">
            {run.company.name}
            {venue ? ` · ${venue}` : ''} · {formatRange(run.start_date, run.end_date)}
          </p>
          <NightsLine run={run} from={checkIn} />
          {also.length > 0 && (
            <p className="mt-2 text-sm">
              Also in {run.company.city} then:{' '}
              {also.slice(0, 3).map((r, i) => (
                <span key={r.id}>
                  {i > 0 && ', '}
                  <button type="button" onClick={() => onPick(r.id)} className="font-semibold underline-offset-2 hover:text-gold hover:underline">
                    {r.title}
                  </button>
                </span>
              ))}
            </p>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <TicketLink run={run} className="!bg-gold !text-stage !border-gold h-12 min-h-[48px] px-5" />
          <PartnerChoice
            options={partnerOptions('hotels', { ...ctxFor(run, checkIn, out), placement: 'cal-timeline' })}
            need="hotels"
            title={`Hotels · ${run.company.city}, ${stayRange(checkIn, out)}`}
            className={outline + ' min-h-[48px]'}
          >
            Hotels, {stayRange(checkIn, out)} <ArrowUpRight size={14} aria-hidden />
          </PartnerChoice>
          <Link href={`/performances/${run.id}`} className={outline + ' min-h-[48px]'}>
            Details
          </Link>
        </div>
      </div>
      <Disclosure className="mt-3" />
    </div>
  )
}

/** The run's next published nights, or the honest "to be confirmed". */
function NightsLine({ run, from }: { run: Run; from: string }) {
  // Tonight's show drops off once its curtain is up — decided after mount, so
  // the server-rendered panel and hydration never disagree about the clock.
  const [now, setNow] = useState<Date | null>(null)
  useEffect(() => setNow(new Date()), [])
  const tz = timezoneOf(run.company.city, run.company.country_code)
  const ahead = nightsIn(run, from, '9999-12-31')?.filter((n) => !now || !isPastNight(n, tz, now)) ?? null
  if (!ahead) return <p className="mt-1 text-sm text-ivory/70">{NIGHTS_TBC} — check the box office for the exact nights.</p>
  if (!ahead.length) return null
  return (
    <p className="mt-1 text-sm text-ivory/85">
      <span className="font-semibold">Next nights: </span>
      {ahead.slice(0, 4).map((n, i) => (
        <span key={`${n.date}${n.start_time ?? ''}`}>
          {i > 0 && ' · '}
          {format(parseISO(n.date), 'EEE d MMM')}
          {nightTime(n) ? ` ${nightTime(n)}` : ''}
        </span>
      ))}
      {ahead.length > 4 && ` · +${ahead.length - 4} more`}
    </p>
  )
}

/** Which nights of this week the run actually plays. */
function WeekNights({ run, week }: { run: Run; week: string }) {
  if (!hasConfirmedNights(run)) return <span className="block text-xs text-ivory/60">{NIGHTS_TBC}</span>
  const nights = nightsIn(run, week, addDaysISO(week, 7)) ?? []
  if (!nights.length) return null
  return (
    <span className="block text-xs text-ivory/85">
      {nights.map((n) => `${format(parseISO(n.date), 'EEE')}${nightTime(n) ? ` ${nightTime(n)}` : ''}`).join(' · ')}
    </span>
  )
}

/* ---------------- 3 · heatmap ---------------- */

function shade(n: number) {
  if (n === 0) return 'text-ivory/30'
  if (n >= 5) return 'bg-gold text-stage'
  if (n >= 3) return 'bg-[rgba(110,30,43,0.62)] text-stage'
  if (n === 2) return 'bg-[rgba(110,30,43,0.3)]'
  return 'bg-[rgba(110,30,43,0.13)]'
}

export function HeatmapView({ runs, today, firstWeek, params }: { runs: Run[]; today: string; firstWeek: string; params: CalendarParams }) {
  const { weeks, rows } = useMemo(() => heatmap(runs, firstWeek, 13), [runs, firstWeek])

  // The reader's pick — or, before they pick, the single busiest week, so a
  // dated stay is on screen from the start.
  const initial = useMemo(() => {
    const fromUrl = rows.find((r) => r.slug === params.sel.city)
    if (fromUrl && weeks.includes(params.sel.week ?? '')) return { slug: fromUrl.slug, week: params.sel.week! }
    let best = { slug: '', week: '', n: -1 }
    for (const r of rows) r.counts.forEach((n, i) => n > best.n && (best = { slug: r.slug, week: weeks[i], n }))
    return best.slug ? { slug: best.slug, week: best.week } : null
  }, [rows, weeks, params.sel.city, params.sel.week])

  const [sel, setSel] = useState(initial)
  const scroller = useRef<HTMLDivElement>(null)
  const inline = useRef<HTMLDivElement>(null)
  const width = useVisibleWidth(scroller)
  const userPicked = useRef(false)
  const row = rows.find((r) => r.slug === sel?.slug) ?? null

  function choose(next: { slug: string; week: string } | null) {
    userPicked.current = true
    setSel(next)
    syncUrl(viewHref(params, next ? { city: next.slug, week: next.week } : {}))
  }

  useEffect(() => {
    // Phones: the week opens under the tapped row — bring it into view. Wide
    // screens use the sticky column, which is already on screen.
    if (sel && userPicked.current && window.matchMedia('(max-width: 1023px)').matches) reveal(inline.current)
  }, [sel])

  const cols = { gridTemplateColumns: `128px repeat(${weeks.length}, minmax(40px, 1fr))` }
  const panel = (inRow: boolean) =>
    row && sel ? (
      <WeekPanel
        runs={runsInWeek(runs, row.city, sel.week)}
        city={row.city}
        slug={row.slug}
        week={sel.week}
        today={today}
        onClose={inRow ? () => choose(null) : undefined}
      />
    ) : null

  return (
    <section aria-label="Busiest weeks by city" className="grid gap-8 lg:grid-cols-[1fr_360px] items-start">
      <div className="min-w-0">
        <div ref={scroller} className="overflow-x-auto -mx-4 md:mx-0">
          <div className="min-w-[700px] px-4 md:px-0">
            <div className="grid gap-1 items-end pb-1.5 border-b border-ivory" style={cols}>
              <span className="sticky left-0 bg-stage text-xs text-ivory/70">Week of</span>
              {weeks.map((w) => (
                <span key={w} className={clsx('text-[11px] font-semibold text-center leading-tight', w === sel?.week && 'text-gold')}>
                  {+w.slice(8)}
                  <br />
                  {format(parseISO(w), 'MMM')}
                </span>
              ))}
            </div>
            {rows.length === 0 && (
              <p className="py-4 text-[15px] text-ivory/75">
                Nothing on stage in these weeks for this selection — the Timeline shows when it is.
              </p>
            )}
            {rows.map((r) => (
              <Fragment key={r.city}>
                <div className="grid gap-1 items-center py-[3px]" style={cols}>
                  <Link href={`/cities/${r.slug}`} className="sticky left-0 z-10 bg-stage font-serif text-lg leading-tight truncate hover:text-gold">
                    {r.city}
                  </Link>
                  {r.counts.map((n, i) => {
                    const on = sel?.slug === r.slug && weeks[i] === sel?.week
                    const label = `${r.city}, week of ${short(weeks[i])}: ${n} ${n === 1 ? 'production' : 'productions'}`
                    return n === 0 ? (
                      <span key={i} className="h-10 flex items-center justify-center text-sm text-ivory/30" aria-label={label}>
                        ·
                      </span>
                    ) : (
                      <a
                        key={i}
                        href={viewHref(params, { city: r.slug, week: weeks[i] })}
                        onClick={(e) => {
                          e.preventDefault()
                          choose(on ? null : { slug: r.slug, week: weeks[i] })
                        }}
                        aria-label={label}
                        aria-expanded={on}
                        className={clsx(
                          'h-10 rounded-[3px] flex items-center justify-center text-sm font-semibold tabular-nums transition-shadow hover:shadow-[0_0_0_2px_#191714]',
                          shade(n),
                          on && 'outline outline-[3px] outline-ivory outline-offset-2 relative z-[1]'
                        )}
                      >
                        {n}
                      </a>
                    )
                  })}
                </div>

                {/* Phones: the week opens right under the tapped row. */}
                {sel?.slug === r.slug && (
                  <Pinned width={width} className="lg:hidden py-2">
                    <div ref={inline} className="scroll-mt-28 scroll-mb-4">
                      {panel(true)}
                    </div>
                  </Pinned>
                )}
              </Fragment>
            ))}
          </div>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-3 text-xs text-ivory/70">
          Productions on stage that week
          {[1, 2, 3, 5].map((n) => (
            <span key={n} className="inline-flex items-center gap-1">
              <span className={clsx('w-5 h-3.5 rounded-[2px]', shade(n))} />
              {n === 5 ? '5+' : n === 3 ? '3–4' : n}
            </span>
          ))}
          <span className="md:hidden">· Swipe for later weeks →</span>
        </div>
      </div>

      {/* Wide screens: the sticky column beside the grid. */}
      <div className="hidden lg:block lg:sticky lg:top-28">
        {panel(false) ?? (
          <p className="border border-[rgba(25,23,20,0.16)] rounded-[6px] p-5 text-ivory/75">Pick a square to see that week.</p>
        )}
      </div>
    </section>
  )
}

function WeekPanel({
  runs,
  city,
  slug,
  week,
  today,
  onClose,
}: {
  runs: Run[]
  city: string
  slug: string
  week: string
  today: string
  onClose?: () => void
}) {
  if (!runs.length) return null
  const checkIn = week > today ? week : today
  const weekOut = addDaysISO(week, 7)
  const out = addDaysISO(checkIn, 3) < weekOut ? addDaysISO(checkIn, 3) : weekOut
  const ctx = { ...ctxFor(runs[0], checkIn, out), placement: 'cal-weeks' }
  return (
    <aside aria-label={`${city}, week of ${short(week)}`} className="relative border border-ivory bg-stage-elevated rounded-[6px] p-5">
      {onClose && (
        <button type="button" onClick={onClose} aria-label="Close" className="absolute top-2.5 right-2.5 w-10 h-10 inline-flex items-center justify-center rounded-full hover:bg-stage-raised">
          <X size={18} aria-hidden />
        </button>
      )}
      <p className={clsx(eyebrow, onClose && 'pr-10')}>
        {city} · week of {short(week)}
      </p>
      <p className="mt-1.5 font-serif text-3xl leading-tight">
        {runs.length} {runs.length === 1 ? 'production' : 'productions'} on stage
      </p>
      <PartnerChoice
        options={partnerOptions('hotels', ctx)}
        need="hotels"
        title={`Hotels · ${city}, ${stayRange(checkIn, out)}`}
        className={primary + ' w-full mt-4 min-h-[52px] text-base'}
      >
        Hotels in {city}, {stayRange(checkIn, out)} <ArrowUpRight size={16} aria-hidden />
      </PartnerChoice>
      <ul className="mt-4">
        {runs.map((r) => {
          const last = r.end_date >= week && r.end_date <= addDaysISO(week, 6)
          return (
            <li key={r.id} className="py-2.5 border-t border-[rgba(25,23,20,0.16)] flex items-center gap-3">
              <span className="flex-1 min-w-0">
                <Link href={`/performances/${r.id}`} className="block font-serif text-lg leading-tight hover:text-gold">
                  {r.title}
                </Link>
                <span className={clsx('text-xs', last ? 'text-gold font-semibold' : 'text-ivory/70')}>
                  {KIND_LABEL[r.kind]} · {last ? `last night ${short(r.end_date)}` : r.start_date > week ? `from ${short(r.start_date)}` : `until ${short(r.end_date)}`}
                </span>
                <WeekNights run={r} week={week} />
              </span>
              <TicketLink run={r} />
            </li>
          )
        })}
      </ul>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <PartnerChoice options={partnerOptions('experiences', ctx)} need="experiences" title={`Things to do · ${city}`} className={outline}>
          Things to do <ArrowUpRight size={14} aria-hidden />
        </PartnerChoice>
        <PartnerChoice options={partnerOptions('flights', ctx)} need="flights" title={`Flights · ${city}`} className={outline}>
          Flights <ArrowUpRight size={14} aria-hidden />
        </PartnerChoice>
      </div>
      <Link href={`/cities/${slug}?from=${checkIn}&to=${out}`} className="mt-3 inline-flex min-h-[40px] items-center text-sm font-medium text-gold hover:underline">
        Plan these dates in {city} →
      </Link>
      <Disclosure className="mt-1" />
    </aside>
  )
}
