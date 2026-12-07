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
import { columns, daysBetween, heatmap, runsInWeek, type Run } from '@/lib/season'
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

/** Height of one day on the timeline, px — a month is ~180 px. */
const DAY_PX = 6
/** A card is never shorter than this, so its title always fits. */
const MIN_CARD = 52

/**
 * The season on its side (owner, 2026-12-07): cities across the top, time
 * running down. Each run is a card from its first night to its last with its
 * title written across it, so it reads like a printed listing; runs that
 * overlap in one city sit side by side. Scroll down through the months,
 * sideways through the cities — both headers stay with you.
 */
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
  const height = total * DAY_PX
  const cols = useMemo(() => columns(runs, from, to, DAY_PX, MIN_CARD), [runs, from, to])
  const months: string[] = []
  for (let m = from; m < to; m = format(new Date(Date.UTC(+m.slice(0, 4), +m.slice(5, 7), 1)), 'yyyy-MM-dd')) months.push(m)
  const y = (iso: string) => Math.max(0, daysBetween(from, iso)) * DAY_PX

  const [selId, setSelId] = useState<string | null>(() => (runs.some((r) => r.id === params.sel.run) ? params.sel.run! : null))
  const selected = runs.find((r) => r.id === selId) ?? null
  const scroller = useRef<HTMLDivElement>(null)
  const header = useRef<HTMLDivElement>(null)
  const body = useRef<HTMLDivElement>(null)
  const [month, setMonth] = useState(from)

  const choose = useCallback(
    (id: string | null) => {
      setSelId(id)
      syncUrl(viewHref(params, id ? { run: id } : {}))
      // On a phone the sheet rises over the lower screen: keep the tapped card above it.
      if (id && window.innerWidth < 768) {
        const card = document.querySelector<HTMLElement>(`[data-run="${CSS.escape(id)}"]`)
        const top = card?.getBoundingClientRect().top
        if (top !== undefined && (top < 130 || top > window.innerHeight * 0.35)) {
          const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
          window.scrollBy({ top: top - 140, behavior: reduce ? 'auto' : 'smooth' })
        }
      }
    },
    [params]
  )

  // The city header follows the columns sideways.
  const follow = useCallback(() => {
    const el = scroller.current
    if (el && header.current) header.current.style.transform = `translateX(${-el.scrollLeft}px)`
  }, [])

  // The header names the month at its lower edge as you scroll down.
  useEffect(() => {
    let raf = 0
    const update = () => {
      raf = 0
      const b = body.current
      const h = header.current?.parentElement?.parentElement
      if (!b || !h) return
      const edge = h.getBoundingClientRect().bottom - b.getBoundingClientRect().top
      const day = Math.min(total - 1, Math.max(0, Math.floor(edge / DAY_PX)))
      const m = `${addDaysISO(from, day).slice(0, 7)}-01`
      setMonth((prev) => (prev === m ? prev : m))
    }
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(update)
    }
    update()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      window.removeEventListener('scroll', onScroll)
      if (raf) cancelAnimationFrame(raf)
    }
  }, [from, total])

  // Escape closes the open run.
  useEffect(() => {
    if (!selId) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && choose(null)
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [selId, choose])

  const smooth = () => (window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth')
  const page = (dir: number) => scroller.current?.scrollBy({ left: dir * (scroller.current.clientWidth - 120), behavior: smooth() })
  const colWidth = (lanes: number) => `calc(${lanes} * var(--lane))`

  return (
    <section aria-label="Season timeline" className="min-w-0 [--lane:128px] md:[--lane:156px] [--gutter:64px] md:[--gutter:84px]">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-[13px] text-ivory/80 mb-4">
        <span className="inline-flex items-center gap-2"><span className="w-3 h-5 rounded-[2px] bg-gold" />Ballet</span>
        <span className="inline-flex items-center gap-2"><span className="w-3 h-5 rounded-[2px] border border-gold bg-stage-elevated" />Opera</span>
        <span className="inline-flex items-center gap-2"><span className="w-5 border-t border-dashed border-gold" />Today</span>
        <span className="inline-flex items-center gap-2"><span className="relative w-3 h-5 rounded-[2px] bg-gold"><span className="absolute left-0 top-2 w-1.5 border-t-2 border-stage" /></span>A published night</span>
        <span className="text-ivory/65">Each card runs from a production&rsquo;s first night to its last — not every date inside it is a performance.</span>
      </div>

      {/* Header: the month you are in, and the cities — stays under the masthead. */}
      <div className="sticky top-16 z-30 -mx-4 md:mx-0 bg-stage border-y border-ivory">
        <div className="flex items-stretch">
          <div aria-live="polite" className="flex-shrink-0 w-[var(--gutter)] pl-4 md:pl-0 py-2 flex flex-col justify-center border-r border-[rgba(25,23,20,0.16)]">
            <span className="text-[11px] font-semibold tracking-[0.12em] uppercase leading-none">{format(parseISO(month), 'MMM')}</span>
            <span className="mt-1 font-serif text-lg leading-none">{month.slice(0, 4)}</span>
          </div>
          <div className="relative flex-1 min-w-0 overflow-hidden">
            <div ref={header} className="flex will-change-transform">
              {cols.map((c) => (
                <Link
                  key={c.city}
                  href={`/cities/${c.slug}`}
                  className="flex-shrink-0 px-3 py-2 border-r border-[rgba(25,23,20,0.16)] hover:text-gold"
                  style={{ width: colWidth(c.lanes) }}
                >
                  <span className="block font-serif text-[19px] md:text-[21px] leading-tight truncate">{c.city}</span>
                  <span className="block text-[11px] text-ivory/70 truncate">
                    {c.country} · {c.runs} {c.runs === 1 ? 'run' : 'runs'}
                  </span>
                </Link>
              ))}
            </div>
          </div>
          <span className="hidden md:flex flex-shrink-0 items-center gap-1 pl-3">
            <button type="button" onClick={() => page(-1)} aria-label="Previous cities" className="w-8 h-8 rounded-full border border-[rgba(25,23,20,0.3)] hover:border-ivory flex items-center justify-center">
              <ChevronLeft size={16} aria-hidden />
            </button>
            <button type="button" onClick={() => page(1)} aria-label="More cities" className="w-8 h-8 rounded-full border border-[rgba(25,23,20,0.3)] hover:border-ivory flex items-center justify-center">
              <ChevronRight size={16} aria-hidden />
            </button>
          </span>
        </div>
      </div>

      <div ref={scroller} onScroll={follow} className="overflow-x-auto -mx-4 md:mx-0 md:mr-[76px] md:[mask-image:linear-gradient(to_right,#000_calc(100%-24px),transparent)]">
        <div ref={body} className="flex w-max pr-4 md:pr-0" style={{ height }}>
          {/* Months down the side — stays at the left while the cities scroll past. */}
          <div aria-hidden className="sticky left-0 z-20 flex-shrink-0 w-[var(--gutter)] bg-stage border-r border-[rgba(25,23,20,0.16)] relative">
            {months.map((m) => (
              <span key={m} className="absolute left-0 right-0 pl-4 md:pl-0 pt-1.5 border-t border-ivory" style={{ top: y(m) }}>
                {/* The first month is already named in the header above. */}
                {m !== from && (
                  <>
                    <span className="block text-[11px] font-semibold tracking-[0.12em] uppercase leading-none">{format(parseISO(m), 'MMM')}</span>
                    {m.slice(5, 7) === '01' && <span className="block mt-1 font-serif text-base leading-none">{m.slice(0, 4)}</span>}
                  </>
                )}
              </span>
            ))}
          </div>

          <div className="relative flex">
            {/* Month rules and today run across every city. */}
            {months.slice(1).map((m) => (
              <span key={m} aria-hidden className="absolute left-0 right-0 border-t border-[rgba(25,23,20,0.22)]" style={{ top: y(m) }} />
            ))}
            {today >= from && today < to && (
              <span aria-hidden className="absolute left-0 right-0 z-[1] border-t border-dashed border-gold" style={{ top: y(today) }} />
            )}

            {cols.map((c) => (
              <div key={c.city} role="group" aria-label={`${c.city} — ${c.runs} ${c.runs === 1 ? 'run' : 'runs'}`} className="relative flex-shrink-0 border-r border-[rgba(25,23,20,0.1)]" style={{ width: colWidth(c.lanes) }}>
                {c.cards.map((card) => {
                  const r = card.run
                  const ballet = r.kind === 'ballet'
                  const on = selId === r.id
                  const span = runSpan(r) ?? { start: r.start_date, end: r.end_date }
                  const shown = nightsIn(r, from, to)
                  const label = `${r.title}, ${r.company.name}, ${formatRange(span.start, span.end)}, ${
                    shown ? `${shown.length} ${shown.length === 1 ? 'performance' : 'performances'} shown` : NIGHTS_TBC.toLowerCase()
                  }`
                  return (
                    <a
                      key={r.id}
                      href={viewHref(params, { run: r.id })}
                      onClick={(e) => {
                        e.preventDefault()
                        choose(on ? null : r.id)
                      }}
                      aria-label={label}
                      aria-expanded={on}
                      className={clsx(
                        'absolute z-[2] rounded-[4px] overflow-hidden px-2.5 py-2 transition-shadow hover:shadow-[0_0_0_2px_rgba(25,23,20,0.35)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-ivory',
                        ballet ? 'bg-gold text-stage' : 'bg-stage-elevated border border-gold text-ivory',
                        on && 'ring-2 ring-ivory ring-offset-2 ring-offset-stage'
                      )}
                      data-run={r.id}
                      style={{ top: card.top + 1, height: card.height - 2, left: `calc(${card.lane} * var(--lane) + 4px)`, width: 'calc(var(--lane) - 8px)' }}
                    >
                      {card.ticks?.map((t) => (
                        <span key={t} aria-hidden className={clsx('absolute left-0 w-[6px] border-t-2', ballet ? 'border-stage' : 'border-gold')} style={{ top: t }} />
                      ))}
                      <span className="relative block">
                        <span className="block font-serif text-[16px] md:text-[17px] leading-[1.15] line-clamp-2">{r.title}</span>
                        {card.height >= 76 && (
                          <span className={clsx('block mt-1 text-[11px] leading-snug', ballet ? 'text-stage/85' : 'text-ivory/70')}>
                            {short(span.start)} – {short(span.end)}
                          </span>
                        )}
                      </span>
                    </a>
                  )
                })}
              </div>
            ))}
          </div>
        </div>
      </div>
      <p className="mt-3 text-xs text-ivory/70">Scroll down through the months and sideways for more cities. Tap a card for tickets and a stay fitted to it.</p>

      {/* The chosen run opens as a sheet — over the bottom on phones, at the right on wide screens. */}
      {selected && (
        <div className="fixed z-40 inset-x-0 bottom-[var(--tabbar)] md:inset-x-auto md:right-8 md:bottom-8 md:w-[560px] max-h-[58vh] overflow-y-auto p-3 md:p-0 motion-safe:animate-sheet-up [&>div]:shadow-[0_18px_48px_rgba(25,23,20,0.22)]">
          <SelectedRun run={selected} runs={runs} today={today} onPick={choose} stacked />
        </div>
      )}
    </section>
  )
}

function SelectedRun({
  run,
  runs,
  today,
  onPick,
  stacked = false,
}: {
  run: Run
  runs: Run[]
  today: string
  onPick: (id: string | null) => void
  /** One column (in a narrow sheet) rather than details beside the buttons. */
  stacked?: boolean
}) {
  const checkIn = run.start_date > today ? run.start_date : today
  const lastOut = addDaysISO(run.end_date, 1)
  const out = addDaysISO(checkIn, 2) < lastOut ? addDaysISO(checkIn, 2) : lastOut
  const also = runs.filter((r) => r.id !== run.id && r.company.city === run.company.city && r.start_date <= run.end_date && r.end_date >= checkIn)
  const venue = run.venue ?? run.company.venue
  // The same dates the card shows: first to last published night when there are nights.
  const shownSpan = runSpan(run) ?? { start: run.start_date, end: run.end_date }
  return (
    <div role="region" aria-label={`${run.title} — details`} className="border border-ivory bg-stage-elevated rounded-[6px] p-5 md:p-6 relative motion-safe:animate-rise-in">
      <button type="button" onClick={() => onPick(null)} aria-label="Close" className="absolute top-3 right-3 w-10 h-10 inline-flex items-center justify-center rounded-full hover:bg-stage-raised">
        <X size={18} aria-hidden />
      </button>
      <div className={clsx('grid gap-5', !stacked && 'lg:grid-cols-[1fr_auto] lg:items-end')}>
        <div className="pr-10">
          <p className={eyebrow}>
            {KIND_LABEL[run.kind]} · {run.company.city}
          </p>
          <Link href={`/performances/${run.id}`} className="block mt-1.5 font-serif text-3xl md:text-4xl leading-tight hover:text-gold">
            {run.title}
          </Link>
          <p className="mt-1 text-[15px] text-ivory/75">
            {run.company.name}
            {venue ? ` · ${venue}` : ''} · {formatRange(shownSpan.start, shownSpan.end)}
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
