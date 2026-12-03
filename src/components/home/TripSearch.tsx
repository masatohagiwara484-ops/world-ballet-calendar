'use client'

/**
 * TripSearch — the travel-site search: where, arrive, leave.
 *
 * No native controls: the city list and the calendar are our own printed-
 * programme popovers, so nothing is typed and nothing looks like the OS. Dates
 * are picked on a calendar (tap arrive, then leave); the month/year heading
 * opens a month-and-year grid for jumping ahead.
 *
 * With a city it opens /cities/<slug>?from=&to= (what's on and every partner
 * link dated to that stay); without one, the season search for those dates.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import clsx from 'clsx'
import { ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react'

export interface TripCityOption {
  slug: string
  name: string
  country: string
  upcoming: number
  region?: string
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const MON = MONTHS.map((m) => m.slice(0, 3))
const WEEKDAYS = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su']

/* ---------- date helpers (UTC, ISO strings) ---------- */
const iso = (y: number, m: number, d: number) =>
  `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`
function todayISO(): string {
  return new Date().toISOString().slice(0, 10)
}
function addDays(isoDate: string, n: number): string {
  const d = new Date(`${isoDate}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}
function parts(isoDate: string) {
  const [y, m, d] = isoDate.split('-').map(Number)
  return { y, m: m - 1, d }
}
function pretty(isoDate: string): string {
  const { y, m, d } = parts(isoDate)
  const wd = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][new Date(Date.UTC(y, m, d)).getUTCDay()]
  return `${wd} ${d} ${MON[m]} ${y}`
}

/** Close a popover on an outside click or Escape. */
function useDismiss(open: boolean, close: () => void, ref: React.RefObject<HTMLElement>) {
  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent | TouchEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) close()
    }
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close()
    document.addEventListener('mousedown', onDown)
    document.addEventListener('touchstart', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('touchstart', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open, close, ref])
}

/* ---------- the calendar ---------- */
function Calendar({
  from,
  to,
  phase,
  onPick,
  onClear,
  onDone,
}: {
  from: string
  to: string
  phase: 'from' | 'to'
  onPick: (d: string) => void
  onClear: () => void
  onDone: () => void
}) {
  const today = todayISO()
  const t = parts(today)
  const start = parts(from || today)
  const [view, setView] = useState({ y: start.y, m: start.m })
  const [mode, setMode] = useState<'days' | 'months'>('days')

  const first = new Date(Date.UTC(view.y, view.m, 1))
  const lead = (first.getUTCDay() + 6) % 7 // Monday-first
  const daysIn = new Date(Date.UTC(view.y, view.m + 1, 0)).getUTCDate()
  const cells: (string | null)[] = [
    ...Array.from({ length: lead }, () => null),
    ...Array.from({ length: daysIn }, (_, i) => iso(view.y, view.m, i + 1)),
  ]
  const atFirstMonth = view.y === t.y && view.m === t.m
  const shift = (n: number) =>
    setView((v) => {
      const d = new Date(Date.UTC(v.y, v.m + n, 1))
      return { y: d.getUTCFullYear(), m: d.getUTCMonth() }
    })

  return (
    <div className="p-4">
      <p className="text-xs font-semibold tracking-[0.12em] uppercase text-gold mb-2">
        {phase === 'from' ? 'Choose your arrival' : 'Now choose when you leave'}
      </p>
      <div className="flex items-center justify-between mb-2">
        <button
          type="button"
          aria-label="Previous"
          disabled={mode === 'days' ? atFirstMonth : view.y <= t.y}
          onClick={() => (mode === 'days' ? shift(-1) : setView((v) => ({ ...v, y: v.y - 1 })))}
          className="w-11 h-11 rounded-full flex items-center justify-center hover:bg-stage-deep disabled:opacity-30 disabled:hover:bg-transparent"
        >
          <ChevronLeft size={18} aria-hidden />
        </button>
        <button
          type="button"
          onClick={() => setMode((m) => (m === 'days' ? 'months' : 'days'))}
          aria-expanded={mode === 'months'}
          className="min-h-[44px] px-3 rounded-full font-serif text-2xl hover:bg-stage-deep inline-flex items-center gap-1.5"
        >
          {mode === 'days' ? `${MONTHS[view.m]} ${view.y}` : view.y}
          <ChevronDown size={16} aria-hidden className={clsx('transition-transform', mode === 'months' && 'rotate-180')} />
        </button>
        <button
          type="button"
          aria-label="Next"
          onClick={() => (mode === 'days' ? shift(1) : setView((v) => ({ ...v, y: v.y + 1 })))}
          className="w-11 h-11 rounded-full flex items-center justify-center hover:bg-stage-deep"
        >
          <ChevronRight size={18} aria-hidden />
        </button>
      </div>

      {mode === 'months' ? (
        <>
        <div className="flex gap-2 mb-3" role="group" aria-label="Year">
          {[t.y, t.y + 1, t.y + 2].map((y) => (
            <button
              key={y}
              type="button"
              aria-pressed={view.y === y}
              onClick={() => setView((v) => ({ y, m: y === t.y && v.m < t.m ? t.m : v.m }))}
              className={clsx(
                'flex-1 h-11 rounded-full border font-serif text-lg',
                view.y === y ? 'bg-gold text-stage border-gold' : 'border-[rgba(25,23,20,0.25)] hover:border-ivory'
              )}
            >
              {y}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-3 gap-2" role="group" aria-label={`Months of ${view.y}`}>
          {MON.map((m, i) => {
            const past = view.y < t.y || (view.y === t.y && i < t.m)
            const current = view.m === i
            return (
              <button
                key={m}
                type="button"
                disabled={past}
                onClick={() => {
                  setView((v) => ({ ...v, m: i }))
                  setMode('days')
                }}
                className={clsx(
                  'h-12 rounded-full text-[15px] font-medium border',
                  current ? 'bg-ivory text-stage border-ivory' : 'border-[rgba(25,23,20,0.25)] hover:border-ivory',
                  past && 'opacity-30 hover:border-[rgba(25,23,20,0.25)]'
                )}
              >
                {m}
              </button>
            )
          })}
        </div>
        </>
      ) : (
        <div role="grid" aria-label={`${MONTHS[view.m]} ${view.y}`}>
          <div className="grid grid-cols-7 mb-1" role="row">
            {WEEKDAYS.map((w) => (
              <span key={w} role="columnheader" className="h-8 flex items-center justify-center text-xs font-semibold text-ivory/70">
                {w}
              </span>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-y-1" role="row">
            {cells.map((d, i) => {
              if (!d) return <span key={`b${i}`} aria-hidden />
              const past = d < today
              const isFrom = d === from
              const isTo = d === to
              const inRange = from && to && d > from && d < to
              return (
                <button
                  key={d}
                  type="button"
                  role="gridcell"
                  disabled={past}
                  aria-selected={isFrom || isTo}
                  aria-label={pretty(d)}
                  onClick={() => onPick(d)}
                  className={clsx(
                    'h-11 w-full text-[15px] tabular-nums transition-colors',
                    inRange && 'bg-gold-pale',
                    isFrom && to && 'rounded-l-full',
                    isTo && 'rounded-r-full',
                    isFrom || isTo
                      ? 'bg-gold text-stage font-semibold rounded-full'
                      : past
                        ? 'text-ivory/30'
                        : 'hover:bg-stage-deep rounded-full',
                    d === today && !isFrom && !isTo && 'font-semibold underline underline-offset-4'
                  )}
                >
                  {parts(d).d}
                </button>
              )
            })}
          </div>
        </div>
      )}

      <div className="mt-3 pt-3 border-t border-[rgba(25,23,20,0.16)] flex items-center justify-between gap-3">
        <button type="button" onClick={onClear} className="min-h-[44px] px-2 text-sm underline underline-offset-4">
          Any dates
        </button>
        <button
          type="button"
          onClick={onDone}
          className="min-h-[44px] px-5 rounded-full bg-ivory text-stage text-sm font-semibold hover:bg-gold"
        >
          Done
        </button>
      </div>
    </div>
  )
}

/* ---------- the search ---------- */
export default function TripSearch({
  cities,
  fixedCity,
  defaultFrom = '',
  defaultTo = '',
  compact = false,
}: {
  cities: TripCityOption[]
  /** On a city page the place is already chosen — only the dates are asked. */
  fixedCity?: string
  defaultFrom?: string
  defaultTo?: string
  compact?: boolean
}) {
  const router = useRouter()
  const today = useMemo(() => todayISO(), [])
  const [city, setCity] = useState(fixedCity ?? '')
  const [from, setFrom] = useState(defaultFrom)
  const [to, setTo] = useState(defaultTo)
  const [open, setOpen] = useState<null | 'city' | 'dates'>(null)
  const [phase, setPhase] = useState<'from' | 'to'>('from')
  const [error, setError] = useState('')
  const box = useRef<HTMLDivElement>(null)
  useDismiss(open !== null, () => setOpen(null), box)

  const chosen = cities.find((c) => c.slug === city)
  const groups = useMemo(() => {
    const m = new Map<string, TripCityOption[]>()
    for (const c of cities) {
      const k = c.region ?? 'Cities'
      m.set(k, [...(m.get(k) ?? []), c])
    }
    return [...m]
  }, [cities])

  // Quick picks fill both dates in one tap.
  const dow = new Date(`${today}T00:00:00Z`).getUTCDay()
  const fri = addDays(today, dow === 0 ? -2 : dow === 6 ? -1 : 5 - dow)
  const presets = [
    { label: 'This weekend', from: fri < today ? today : fri, to: addDays(fri, 2) },
    { label: 'Next 7 days', from: today, to: addDays(today, 7) },
    { label: 'Next month', from: today, to: addDays(today, 30) },
  ]

  function pick(d: string) {
    setError('')
    if (phase === 'from' || !from || d <= from) {
      setFrom(d)
      setTo('')
      setPhase('to')
    } else {
      setTo(d)
      setPhase('from')
      setOpen(null)
    }
  }

  function submit(e: React.FormEvent) {
    e.preventDefault()
    if (from && !to) {
      setError('Choose when you leave.')
      setPhase('to')
      setOpen('dates')
      return
    }
    setError('')
    const dated = from && to
    if (city) router.push(`/cities/${city}${dated ? `?from=${from}&to=${to}` : ''}`)
    else router.push(`/search${dated ? `?start=${from}&end=${to}` : ''}`)
  }

  const field = 'flex flex-col items-start justify-center text-left px-5 py-2.5 min-h-[64px] w-full hover:bg-stage-raised transition-colors'
  const label = 'text-[11px] font-semibold tracking-[0.12em] uppercase text-gold'
  const value = 'font-serif text-[20px] leading-tight'

  return (
    <form onSubmit={submit} aria-label="Plan a trip" className="w-full">
      <div ref={box} className="relative">
        <div className="border border-ivory bg-stage-elevated overflow-hidden rounded-[14px] grid grid-cols-1 sm:grid-cols-[1fr_1fr_auto]">
          {!fixedCity && (
            <button
              type="button"
              aria-haspopup="listbox"
              aria-expanded={open === 'city'}
              onClick={() => setOpen(open === 'city' ? null : 'city')}
              className="sm:col-span-3 border-b border-[rgba(25,23,20,0.25)] flex items-center justify-between gap-4 text-left px-5 py-2.5 min-h-[64px] w-full hover:bg-stage-raised transition-colors"
            >
              <span className="flex flex-col items-start">
                <span className={label}>Where</span>
                <span className={value}>{chosen ? chosen.name : 'Anywhere'}</span>
              </span>
              <ChevronDown size={18} aria-hidden className={clsx('transition-transform', open === 'city' && 'rotate-180')} />
            </button>
          )}
          <button
            type="button"
            aria-haspopup="dialog"
            aria-expanded={open === 'dates' && phase === 'from'}
            onClick={() => {
              setPhase('from')
              setOpen('dates')
            }}
            className={clsx(field, 'border-b sm:border-b-0 sm:border-r border-[rgba(25,23,20,0.25)]')}
          >
            <span className={label}>Arrive</span>
            <span className={clsx(value, !from && 'text-ivory/55')}>{from ? pretty(from) : 'Add a date'}</span>
          </button>
          <button
            type="button"
            aria-haspopup="dialog"
            aria-expanded={open === 'dates' && phase === 'to'}
            onClick={() => {
              setPhase(from ? 'to' : 'from')
              setOpen('dates')
            }}
            className={clsx(field, 'border-b sm:border-b-0 border-[rgba(25,23,20,0.25)]')}
          >
            <span className={label}>Leave</span>
            <span className={clsx(value, !to && 'text-ivory/55')}>{to ? pretty(to) : 'Add a date'}</span>
          </button>
          <div className="p-2 flex">
            <button
              type="submit"
              className="w-full sm:w-auto min-h-[52px] px-7 rounded-full bg-gold text-stage text-base font-semibold hover:bg-gold-bright transition-colors whitespace-nowrap"
            >
              {fixedCity ? 'Update dates' : "Show what's on"}
            </button>
          </div>
        </div>

        {/* City list */}
        {open === 'city' && (
          <div
            role="listbox"
            aria-label="Cities"
            className="absolute z-50 left-0 right-0 sm:right-auto sm:w-[420px] mt-2 max-h-[420px] overflow-y-auto bg-stage-elevated border border-ivory rounded-[14px] shadow-[0_18px_48px_rgba(25,23,20,0.18)] py-2"
          >
            <button
              type="button"
              role="option"
              aria-selected={!city}
              onClick={() => {
                setCity('')
                setOpen(null)
              }}
              className={clsx('w-full flex items-center justify-between px-5 min-h-[52px] text-left hover:bg-stage-raised', !city && 'text-gold')}
            >
              <span className="font-serif text-xl">Anywhere</span>
              <span className="text-xs text-ivory/70">All cities</span>
            </button>
            {groups.map(([region, list]) => (
              <div key={region}>
                <p className="px-5 pt-3 pb-1 text-[11px] font-semibold tracking-[0.12em] uppercase text-gold">{region}</p>
                {list.map((c) => (
                  <button
                    key={c.slug}
                    type="button"
                    role="option"
                    aria-selected={city === c.slug}
                    onClick={() => {
                      setCity(c.slug)
                      setOpen(null)
                    }}
                    className={clsx(
                      'w-full flex items-center justify-between gap-4 px-5 min-h-[52px] text-left hover:bg-stage-raised',
                      city === c.slug && 'bg-stage-raised'
                    )}
                  >
                    <span>
                      <span className={clsx('block font-serif text-xl leading-tight', city === c.slug && 'text-gold')}>{c.name}</span>
                      <span className="block text-xs text-ivory/70">{c.country}</span>
                    </span>
                    <span className="text-sm text-ivory/80 tabular-nums">{c.upcoming} ahead</span>
                  </button>
                ))}
              </div>
            ))}
          </div>
        )}

        {/* Calendar */}
        {open === 'dates' && (
          <div
            role="dialog"
            aria-label="Choose your dates"
            className={clsx(
              'absolute z-50 left-0 right-0 sm:right-auto sm:w-[360px] mt-2 bg-stage-elevated border border-ivory rounded-[14px] shadow-[0_18px_48px_rgba(25,23,20,0.18)]',
              !fixedCity && 'sm:left-0'
            )}
          >
            <Calendar
              from={from}
              to={to}
              phase={phase}
              onPick={pick}
              onClear={() => {
                setFrom('')
                setTo('')
                setPhase('from')
                setError('')
              }}
              onDone={() => setOpen(null)}
            />
          </div>
        )}
      </div>

      <div className={clsx('mt-3 flex flex-wrap items-center gap-2', compact && 'mt-2')}>
        <span className="text-sm text-ivory/75 mr-1">
          {error ? <span className="text-gold font-medium" role="alert">{error}</span> : 'Quick dates'}
        </span>
        {presets.map((p) => (
          <button
            key={p.label}
            type="button"
            onClick={() => {
              setFrom(p.from)
              setTo(p.to)
              setError('')
              setOpen(null)
            }}
            className={clsx(
              'h-10 px-4 rounded-full border text-sm',
              from === p.from && to === p.to ? 'bg-ivory text-stage border-ivory' : 'border-[rgba(25,23,20,0.3)] hover:border-ivory'
            )}
          >
            {p.label}
          </button>
        ))}
      </div>
    </form>
  )
}
