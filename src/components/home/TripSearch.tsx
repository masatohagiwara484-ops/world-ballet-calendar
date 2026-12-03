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
import { useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import clsx from 'clsx'
import { ChevronDown } from 'lucide-react'
import { Calendar, addDays, pretty, todayISO, useDismiss } from '@/components/ui/Calendar'

export interface TripCityOption {
  slug: string
  name: string
  country: string
  upcoming: number
  region?: string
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
