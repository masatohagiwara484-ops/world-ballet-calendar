'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import clsx from 'clsx'
import { format, parseISO } from 'date-fns'
import { ArrowUpRight, ChevronLeft, ChevronRight, SlidersHorizontal, X } from 'lucide-react'
import GradientArt from '@/components/shared/GradientArt'
import Picker from '@/components/ui/Picker'
import { ticketTarget } from '@/components/shared/design'
import { addDaysISO } from '@/lib/dates'
import { CITY_REGIONS, type CityRegion } from '@/lib/geo'
import { NIGHTS_TBC, nightTime } from '@/lib/nights'
import type { KindFilter, Run } from '@/lib/season'
import {
  calendarHref,
  dayHeading,
  daysWithNights,
  filterRuns,
  monthGrid,
  nightIndex,
  quickRange,
  runsToConfirm,
  selectionLabel,
  shiftMonth,
  span,
  type CalendarFilters,
  type DaySelection,
  type NightEntry,
} from '@/lib/day-calendar'

/**
 * The day-by-day calendar: filters and the count on the left, a month grid
 * on the right (click a day, drag — or Range — for several), the selection's
 * performances below, grouped by day. Rendered in the drawer (any page) and
 * on /calendar/days.
 *
 * Honesty (CLAUDE.md §8): a dot is a published night. Runs whose nights the
 * house has not published are listed apart, "Nights to be confirmed".
 */

export interface DayCalendarProps {
  runs: Run[]
  today: string
  initial?: Partial<DaySelection & CalendarFilters>
  variant: 'drawer' | 'page'
  /** Drawer only: the close button. */
  onClose?: () => void
}

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
const QUICK = [
  { key: 'today', label: 'Today' },
  { key: 'weekend', label: 'This weekend' },
  { key: 'next-week', label: 'Next week' },
  { key: 'month', label: 'Next 30 days' },
] as const

const chip = (on: boolean) =>
  clsx(
    'h-9 px-3.5 inline-flex items-center rounded-full text-[13px] whitespace-nowrap transition-colors',
    on ? 'bg-ivory text-stage' : 'border border-ivory/30 hover:border-ivory'
  )

export default function DayCalendar({ runs, today, initial, variant, onClose }: DayCalendarProps) {
  const [filters, setFilters] = useState<CalendarFilters>({
    kind: initial?.kind ?? 'all',
    region: initial?.region ?? '',
    city: initial?.city ?? '',
  })
  const [sel, setSel] = useState<DaySelection>(() => {
    const from = initial?.from && initial.from >= today ? initial.from : today
    const to = initial?.to && initial.to >= from ? initial.to : from
    return { from, to }
  })
  const [month, setMonth] = useState(() => `${sel.from.slice(0, 7)}-01`)
  const [rangeMode, setRangeMode] = useState(false)
  const [anchor, setAnchor] = useState<string | null>(null)
  const [filtersOpen, setFiltersOpen] = useState(false)
  const drag = useRef<{ start: string; moved: boolean } | null>(null)
  const justDragged = useRef(false)
  const touch = useRef<{ x: number; y: number } | null>(null)
  const grid = useRef<HTMLDivElement>(null)

  const filtered = useMemo(() => filterRuns(runs, filters), [runs, filters])
  const index = useMemo(() => nightIndex(filtered), [filtered])
  const days = useMemo(() => daysWithNights(index, sel), [index, sel])
  const toConfirm = useMemo(() => runsToConfirm(filtered, sel), [filtered, sel])
  const nightCount = days.reduce((n, [, list]) => n + list.length, 0)

  const cityOptions = useMemo(() => {
    const inRegion = filterRuns(runs, { ...filters, city: '' })
    const counts = new Map<string, number>()
    for (const r of inRegion) counts.set(r.company.city, (counts.get(r.company.city) ?? 0) + 1)
    return [
      { value: '', label: 'Every city' },
      ...[...counts.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([c, n]) => ({ value: c, label: c, hint: String(n) })),
    ]
  }, [runs, filters])

  // Mouse drag ends anywhere on the page.
  useEffect(() => {
    const up = () => {
      if (drag.current?.moved || justDragged.current) {
        // Swallow only the click this release produces (if any reaches a day).
        justDragged.current = true
        setTimeout(() => (justDragged.current = false), 0)
      }
      drag.current = null
    }
    window.addEventListener('mouseup', up)
    return () => window.removeEventListener('mouseup', up)
  }, [])

  const choose = (next: DaySelection) => {
    setSel(next)
    if (next.from.slice(0, 7) !== month.slice(0, 7)) setMonth(`${next.from.slice(0, 7)}-01`)
  }

  const pickDay = (day: string, extend: boolean) => {
    if (day < today) return
    if ((extend || rangeMode) && anchor) {
      setSel(span(anchor, day))
      setAnchor(null)
      return
    }
    setSel({ from: day, to: day })
    setAnchor(day)
  }

  const moveFocus = (from: string, by: number) => {
    let next = addDaysISO(from, by)
    if (next < today) next = today
    if (next.slice(0, 7) !== month.slice(0, 7)) setMonth(`${next.slice(0, 7)}-01`)
    requestAnimationFrame(() => grid.current?.querySelector<HTMLButtonElement>(`[data-day="${next}"]`)?.focus())
  }

  const weeks = monthGrid(month)
  // One day in the visible month takes Tab: the selection, else today, else the 1st.
  const tabDay =
    sel.from.slice(0, 7) === month.slice(0, 7)
      ? sel.from
      : today.slice(0, 7) === month.slice(0, 7)
        ? today
        : `${month.slice(0, 7)}-01`
  const canPrev = month > `${today.slice(0, 7)}-01`
  const filtersActive = filters.kind !== 'all' || !!filters.region || !!filters.city

  /* ---------- pieces ---------- */

  const filterPanel = (
    <div className="space-y-5">
      <div>
        <p className="eyebrow mb-2">When</p>
        <div className="flex flex-wrap gap-1.5">
          {QUICK.map((q) => {
            const r = quickRange(q.key, today)
            return (
              <button key={q.key} type="button" onClick={() => choose(r)} className={chip(sel.from === r.from && sel.to === r.to)}>
                {q.label}
              </button>
            )
          })}
        </div>
      </div>
      <div>
        <p className="eyebrow mb-2">What</p>
        <div className="flex flex-wrap gap-1.5">
          {(['all', 'ballet', 'opera'] as KindFilter[]).map((k) => (
            <button key={k} type="button" onClick={() => setFilters((f) => ({ ...f, kind: k }))} className={chip(filters.kind === k)}>
              {k === 'all' ? 'Ballet & opera' : k === 'ballet' ? 'Ballet' : 'Opera'}
            </button>
          ))}
        </div>
      </div>
      <div>
        <p className="eyebrow mb-2">Where</p>
        <div className="flex flex-wrap gap-1.5">
          <button type="button" onClick={() => setFilters((f) => ({ ...f, region: '', city: '' }))} className={chip(!filters.region)}>
            Everywhere
          </button>
          {CITY_REGIONS.map((r) => (
            <button key={r} type="button" onClick={() => setFilters((f) => ({ ...f, region: r as CityRegion, city: '' }))} className={chip(filters.region === r)}>
              {r}
            </button>
          ))}
        </div>
        <div className="mt-3">
          <Picker label="City" value={filters.city} options={cityOptions} onChange={(v) => setFilters((f) => ({ ...f, city: v }))} />
        </div>
      </div>
      {filtersActive && (
        <button type="button" onClick={() => setFilters({ kind: 'all', region: '', city: '' })} className="text-sm underline underline-offset-4 hover:text-gold">
          Clear filters
        </button>
      )}
    </div>
  )

  const count = (
    <div aria-live="polite">
      <p className="font-serif text-4xl leading-none tabular-nums">{nightCount}</p>
      <p className="mt-1 text-sm text-ivory/75">
        {nightCount === 1 ? 'performance' : 'performances'} · {selectionLabel(sel)}
      </p>
      {toConfirm.length > 0 && (
        <p className="mt-1 text-sm text-ivory/65">
          + {toConfirm.length} {toConfirm.length === 1 ? 'run' : 'runs'} on stage, nights to be confirmed
        </p>
      )}
    </div>
  )

  const monthView = (
    <div
      ref={grid}
      className="select-none"
      onTouchStart={(e) => (touch.current = { x: e.touches[0].clientX, y: e.touches[0].clientY })}
      onTouchEnd={(e) => {
        const t = touch.current
        touch.current = null
        if (!t) return
        const dx = e.changedTouches[0].clientX - t.x
        const dy = e.changedTouches[0].clientY - t.y
        if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) {
          if (dx < 0) setMonth((m) => shiftMonth(m, 1))
          else if (canPrev) setMonth((m) => shiftMonth(m, -1))
        }
      }}
    >
      <div className={clsx('flex items-center justify-between gap-2', variant === 'drawer' && 'md:pr-14')}>
        <h3 className="font-serif text-2xl md:text-3xl" aria-live="polite">
          {format(parseISO(month), 'MMMM yyyy')}
        </h3>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => {
              setRangeMode((v) => !v)
              setAnchor(null)
            }}
            aria-pressed={rangeMode}
            className={clsx(chip(rangeMode), 'mr-2')}
          >
            Range
          </button>
          <button
            type="button"
            aria-label="Previous month"
            disabled={!canPrev}
            onClick={() => setMonth((m) => shiftMonth(m, -1))}
            className="w-10 h-10 rounded-full flex items-center justify-center border border-ivory/30 hover:border-ivory disabled:opacity-30 disabled:hover:border-ivory/30"
          >
            <ChevronLeft size={18} aria-hidden />
          </button>
          <button
            type="button"
            aria-label="Next month"
            onClick={() => setMonth((m) => shiftMonth(m, 1))}
            className="w-10 h-10 rounded-full flex items-center justify-center border border-ivory/30 hover:border-ivory"
          >
            <ChevronRight size={18} aria-hidden />
          </button>
        </div>
      </div>
      <p className="mt-1 text-xs text-ivory/60">
        {rangeMode ? 'Tap the first day, then the last.' : 'Click a day — drag across days for a range.'} A dot is a confirmed performance.
      </p>

      <table className="mt-3 w-full table-fixed border-collapse" role="grid" aria-label={format(parseISO(month), 'MMMM yyyy')}>
        <thead>
          <tr>
            {WEEKDAYS.map((d) => (
              <th key={d} scope="col" className="pb-2 text-[11px] font-semibold tracking-[0.1em] uppercase text-ivory/55">
                {d.slice(0, 2)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {weeks.map((week) => (
            <tr key={week[0]}>
              {week.map((day) => {
                const inMonth = day.slice(0, 7) === month.slice(0, 7)
                const past = day < today
                const n = index.get(day)?.length ?? 0
                const inSel = day >= sel.from && day <= sel.to
                const isEdge = day === sel.from || day === sel.to
                const single = sel.from === sel.to
                return (
                  <td key={day} className="p-0 py-0.5">
                    <div
                      className={clsx(
                        'relative h-11 md:h-12 flex items-center justify-center',
                        inSel && !single && 'bg-gold/10',
                        inSel && !single && day === sel.from && 'rounded-l-full',
                        inSel && !single && day === sel.to && 'rounded-r-full'
                      )}
                    >
                      <button
                        type="button"
                        data-day={day}
                        disabled={past}
                        aria-pressed={inSel}
                        aria-label={`${dayHeading(day)}${n ? `, ${n} ${n === 1 ? 'performance' : 'performances'}` : ''}`}
                        tabIndex={day === tabDay ? 0 : -1}
                        onMouseDown={(e) => {
                          if (past || e.button !== 0) return
                          if (e.shiftKey) {
                            setSel(span(sel.from, day))
                            justDragged.current = true
                            return
                          }
                          if (rangeMode) return // ranges by two taps
                          drag.current = { start: day, moved: false }
                          setSel({ from: day, to: day })
                        }}
                        onMouseEnter={() => {
                          const d = drag.current
                          if (!d || past) return
                          if (day !== d.start) d.moved = true
                          setSel(span(d.start, day))
                        }}
                        onClick={(e) => {
                          if (justDragged.current) {
                            justDragged.current = false
                            return
                          }
                          pickDay(day, e.shiftKey)
                        }}
                        onKeyDown={(e) => {
                          const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key]
                          if (step) {
                            e.preventDefault()
                            moveFocus(day, step)
                          }
                        }}
                        className={clsx(
                          'relative w-10 h-10 md:w-11 md:h-11 rounded-full flex flex-col items-center justify-center text-[15px] tabular-nums transition-colors',
                          !inMonth && 'text-ivory/30',
                          past && 'text-ivory/25 cursor-default',
                          !past && !isEdge && 'hover:bg-stage-raised',
                          isEdge && 'bg-gold text-stage',
                          day === today && !isEdge && 'ring-1 ring-inset ring-ivory'
                        )}
                      >
                        {Number(day.slice(8))}
                        {n > 0 && (
                          <span
                            aria-hidden
                            className={clsx('absolute bottom-1.5 w-1 h-1 rounded-full', isEdge ? 'bg-stage' : 'bg-gold')}
                          />
                        )}
                      </button>
                    </div>
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )

  const art = (r: Run) => (
    <GradientArt
      seed={r.company.slug + r.title}
      title={r.title}
      className="w-14 h-[72px] md:w-16 md:h-20 rounded-[4px] flex-shrink-0"
      monogramClassName="text-2xl"
    />
  )

  const nightRow = ({ run, night }: NightEntry) => {
    const t = night.ticket_url ? { url: night.ticket_url, isBoxOffice: false } : ticketTarget(run, run.company)
    const time = nightTime(night)
    return (
      <li key={`${run.id}-${night.date}-${night.start_time ?? ''}`} className="grid grid-cols-[52px_auto_1fr] md:grid-cols-[64px_auto_1fr_auto] gap-x-4 gap-y-2 items-center py-4 border-b border-ivory/15">
        <p className="text-sm font-semibold tabular-nums">{time ?? <span className="text-ivory/60 font-normal">Time tbc</span>}</p>
        {art(run)}
        <div className="min-w-0">
          <p className="flex flex-wrap gap-x-2 text-[11px] font-semibold tracking-[0.12em] uppercase">
            <span className="text-gold">{run.kind === 'opera' ? 'Opera' : 'Ballet'}</span>
            {night.status === 'sold_out' && <span className="text-ivory/70">Sold out</span>}
            {night.status === 'changed' && <span className="text-ivory/70">Changed</span>}
          </p>
          <p className="mt-0.5 font-serif text-xl md:text-2xl leading-tight">{run.title}</p>
          <p className="text-[13px] text-ivory/70 truncate">
            {run.company.name} · {night.venue || run.venue || run.company.venue} · {run.company.city}
          </p>
        </div>
        <div className="col-span-3 md:col-span-1 flex gap-2 md:justify-end">
          <Link href={`/performances/${run.id}`} className="h-10 px-4 inline-flex items-center rounded-full border border-ivory text-sm font-medium hover:bg-ivory hover:text-stage transition-colors">
            Details
          </Link>
          {t && night.status !== 'sold_out' && (
            <a
              href={t.url}
              target="_blank"
              rel="noopener noreferrer"
              className="h-10 px-4 inline-flex items-center gap-1 rounded-full bg-gold text-stage text-sm font-semibold hover:bg-gold-bright transition-colors"
            >
              {t.isBoxOffice ? 'Box office' : 'Tickets'} <ArrowUpRight size={14} aria-hidden />
            </a>
          )}
        </div>
      </li>
    )
  }

  const runLabel = (r: Run) => {
    const a = parseISO(r.start_date)
    const b = parseISO(r.end_date)
    return r.start_date.slice(0, 4) === r.end_date.slice(0, 4) ? `${format(a, 'd MMM')} – ${format(b, 'd MMM yyyy')}` : `${format(a, 'd MMM yyyy')} – ${format(b, 'd MMM yyyy')}`
  }

  const list = (
    <div className="mt-8">
      {days.length === 0 ? (
        <div className="border-t border-ivory pt-5">
          <p className="font-serif text-2xl">No confirmed performance on {sel.from === sel.to ? 'this day' : 'these days'} yet.</p>
          <p className="mt-1 text-[15px] text-ivory/75">
            We mark a day only once the house has published its performance. Try another date{toConfirm.length ? ', or see what is running below' : ''}.
          </p>
        </div>
      ) : (
        days.map(([day, entries]) => (
          <section key={day} aria-label={dayHeading(day)} className="motion-safe:animate-soft-in">
            <h4 className="border-t border-ivory pt-4 pb-1 font-serif text-xl md:text-2xl">{dayHeading(day)}</h4>
            <ul>{entries.map(nightRow)}</ul>
          </section>
        ))
      )}

      {toConfirm.length > 0 && (
        <section aria-labelledby="cal-tbc" className="mt-10">
          <div className="border-t border-ivory pt-4">
            <h4 id="cal-tbc" className="font-serif text-xl md:text-2xl">
              Running in this period
            </h4>
            <p className="mt-1 text-[13px] text-ivory/70">
              {NIGHTS_TBC} — the house has not published the exact performances yet, so these are not marked on the calendar.
            </p>
          </div>
          <ul>
            {toConfirm.map((r) => (
              <li key={r.id} className="grid grid-cols-[auto_1fr] md:grid-cols-[auto_1fr_auto] gap-x-4 gap-y-2 items-center py-4 border-b border-ivory/15">
                {art(r)}
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold tracking-[0.12em] uppercase text-gold">{r.kind === 'opera' ? 'Opera' : 'Ballet'}</p>
                  <p className="mt-0.5 font-serif text-xl leading-tight">{r.title}</p>
                  <p className="text-[13px] text-ivory/70 truncate">
                    {r.company.name} · {r.company.city}
                  </p>
                  <p className="text-[13px] text-ivory/70">
                    {runLabel(r)} · <span className="italic">{NIGHTS_TBC}</span>
                  </p>
                </div>
                <div className="col-span-2 md:col-span-1">
                  <Link href={`/performances/${r.id}`} className="h-10 px-4 inline-flex items-center rounded-full border border-ivory text-sm font-medium hover:bg-ivory hover:text-stage transition-colors">
                    Details
                  </Link>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )

  /* ---------- layout ---------- */

  return (
    <div className={clsx('md:grid md:grid-cols-[260px_1fr]', variant === 'drawer' ? 'md:h-full md:grid-rows-[minmax(0,1fr)]' : 'border-t border-ivory')}>
      {/* Left: the count and the filters (a button on phones) */}
      <aside
        className={clsx(
          'md:border-r md:border-ivory/20 md:pr-6',
          variant === 'drawer' ? 'px-5 md:pl-8 pt-5 md:pt-8 md:overflow-y-auto' : 'pt-6'
        )}
      >
        {variant === 'drawer' && (
          <p className="eyebrow mb-4 hidden md:block">Calendar</p>
        )}
        <div className="flex items-end justify-between gap-4">
          {count}
          <button
            type="button"
            onClick={() => setFiltersOpen((v) => !v)}
            aria-expanded={filtersOpen}
            className="md:hidden h-10 px-4 inline-flex items-center gap-2 rounded-full border border-ivory text-sm font-medium"
          >
            <SlidersHorizontal size={15} aria-hidden /> Filters{filtersActive ? ' ·' : ''}
          </button>
        </div>
        <div className={clsx('mt-6', filtersOpen ? 'block motion-safe:animate-rise-in' : 'hidden', 'md:block')}>{filterPanel}</div>
        {variant === 'drawer' && (
          <Link
            href={calendarHref(sel, filters)}
            data-calendar-page
            onClick={onClose}
            className="hidden md:inline-flex mt-8 items-center gap-1 text-sm font-medium underline underline-offset-4 hover:text-gold"
          >
            Open as a page <ArrowUpRight size={14} aria-hidden />
          </Link>
        )}
      </aside>

      {/* Right: the month and the list */}
      <div className={clsx(variant === 'drawer' ? 'px-5 md:px-8 pt-6 md:pt-8 pb-16 md:overflow-y-auto' : 'pt-6 md:pl-8')}>
        {monthView}
        {list}
      </div>

      {variant === 'drawer' && onClose && (
        <button
          type="button"
          onClick={onClose}
          aria-label="Close calendar"
          className="absolute top-3 right-3 md:top-5 md:right-5 w-11 h-11 rounded-full flex items-center justify-center bg-stage border border-ivory/30 hover:border-ivory z-10"
        >
          <X size={20} aria-hidden />
        </button>
      )}
    </div>
  )
}
