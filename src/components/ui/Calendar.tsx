'use client'

/**
 * Branded calendar — the printed-programme date picker used everywhere a date
 * is chosen (trip search, city pages, search filters). Nothing is typed: tap a
 * day; the month heading opens a year and month grid. Past days are disabled.
 */
import { useEffect, useState } from 'react'
import clsx from 'clsx'
import { ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react'

export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
export const MON = MONTHS.map((m) => m.slice(0, 3))
const WEEKDAYS = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su']

/* ---------- date helpers (UTC, ISO strings) ---------- */
export const iso = (y: number, m: number, d: number) =>
  `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`
export function todayISO(): string {
  return new Date().toISOString().slice(0, 10)
}
export function addDays(isoDate: string, n: number): string {
  const d = new Date(`${isoDate}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}
export function parts(isoDate: string) {
  const [y, m, d] = isoDate.split('-').map(Number)
  return { y, m: m - 1, d }
}
export function pretty(isoDate: string): string {
  const { y, m, d } = parts(isoDate)
  const wd = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][new Date(Date.UTC(y, m, d)).getUTCDay()]
  return `${wd} ${d} ${MON[m]} ${y}`
}

/** Close a popover on an outside click or Escape. */
export function useDismiss(open: boolean, close: () => void, ref: React.RefObject<HTMLElement>) {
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
export function Calendar({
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

