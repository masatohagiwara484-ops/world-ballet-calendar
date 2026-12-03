'use client'

/**
 * TripSearch — the travel-site search: where, arrive, leave.
 *
 * With a city it opens that city's page filtered to the stay
 * (/cities/<slug>?from=&to=), where what's on and the hotel links are dated to
 * exactly those nights. Without a city it opens the season search for the same
 * dates (/search?start=&end=). Dates are optional: no dates → everything ahead.
 */
import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import clsx from 'clsx'

export interface TripCityOption {
  slug: string
  name: string
  country: string
  upcoming: number
}

function iso(d: Date): string {
  return d.toISOString().slice(0, 10)
}
function addDays(isoDate: string, n: number): string {
  const d = new Date(`${isoDate}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return iso(d)
}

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
  const today = useMemo(() => iso(new Date()), [])
  const [city, setCity] = useState(fixedCity ?? '')
  const [from, setFrom] = useState(defaultFrom)
  const [to, setTo] = useState(defaultTo)
  const [error, setError] = useState('')

  // Quick picks fill both dates in one tap.
  const dow = new Date(`${today}T00:00:00Z`).getUTCDay()
  const fri = addDays(today, dow === 0 ? -2 : dow === 6 ? -1 : 5 - dow)
  const weekendFrom = fri < today ? today : fri
  const presets = [
    { label: 'This weekend', from: weekendFrom, to: addDays(fri, 2) },
    { label: 'Next 7 days', from: today, to: addDays(today, 7) },
    { label: 'Next month', from: today, to: addDays(today, 30) },
  ]

  function submit(e: React.FormEvent) {
    e.preventDefault()
    if ((from && !to) || (!from && to)) return setError('Add both dates, or leave both empty.')
    if (from && to && to <= from) return setError('Leave after you arrive.')
    setError('')
    const dates = from && to ? { from, to } : null
    if (city) {
      const q = dates ? `?from=${dates.from}&to=${dates.to}` : ''
      router.push(`/cities/${city}${q}`)
    } else {
      const q = dates ? `?start=${dates.from}&end=${dates.to}` : ''
      router.push(`/search${q}`)
    }
  }

  const field = 'flex flex-col justify-center px-5 py-2.5 min-h-[64px]'
  const label = 'text-[11px] font-semibold tracking-[0.12em] uppercase text-gold'
  const input =
    'bg-transparent font-serif text-[20px] leading-tight text-ivory focus:outline-none w-full min-w-0 [color-scheme:light]'

  return (
    <form onSubmit={submit} aria-label="Plan a trip" className="w-full">
      <div
        className={clsx(
          'border border-ivory bg-stage-elevated overflow-hidden rounded-[14px]',
          // Where gets its own full row (city names are long); arrive · leave ·
          // the button share the second. A city page asks only for dates.
          'grid grid-cols-1 sm:grid-cols-[1fr_1fr_auto]'
        )}
      >
        {!fixedCity && (
          <label className={clsx(field, 'sm:col-span-3 border-b border-[rgba(25,23,20,0.25)]')}>
            <span className={label}>Where</span>
            <select value={city} onChange={(e) => setCity(e.target.value)} className={clsx(input, 'cursor-pointer -ml-0.5')}>
              <option value="">Anywhere</option>
              {cities.map((c) => (
                <option key={c.slug} value={c.slug}>
                  {c.name}
                  {c.upcoming > 0 ? ` · ${c.upcoming}` : ''}
                </option>
              ))}
            </select>
          </label>
        )}
        <label className={clsx(field, 'border-b sm:border-b-0 sm:border-r border-[rgba(25,23,20,0.25)]')}>
          <span className={label}>Arrive</span>
          <input
            type="date"
            value={from}
            min={today}
            onChange={(e) => {
              setFrom(e.target.value)
              if (to && e.target.value && to <= e.target.value) setTo(addDays(e.target.value, 2))
            }}
            className={input}
            aria-describedby="trip-search-hint"
          />
        </label>
        <label className={clsx(field, 'border-b sm:border-b-0 border-[rgba(25,23,20,0.25)]')}>
          <span className={label}>Leave</span>
          <input
            type="date"
            value={to}
            min={from ? addDays(from, 1) : today}
            onChange={(e) => setTo(e.target.value)}
            className={input}
          />
        </label>
        <div className="p-2 flex">
          <button
            type="submit"
            className="w-full sm:w-auto min-h-[52px] px-7 rounded-full bg-gold text-stage text-base font-semibold hover:bg-gold-bright transition-colors whitespace-nowrap"
          >
            {fixedCity ? 'Update dates' : "Show what's on"}
          </button>
        </div>
      </div>

      <div className={clsx('mt-3 flex flex-wrap items-center gap-2', compact && 'mt-2')}>
        <span id="trip-search-hint" className="text-sm text-ivory/75 mr-1">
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
            }}
            className={clsx(
              'h-10 px-4 rounded-full border text-sm',
              from === p.from && to === p.to ? 'bg-ivory text-stage border-ivory' : 'border-[rgba(25,23,20,0.3)] hover:border-ivory'
            )}
          >
            {p.label}
          </button>
        ))}
        {(from || to) && (
          <button
            type="button"
            onClick={() => {
              setFrom('')
              setTo('')
              setError('')
            }}
            className="h-10 px-3 text-sm underline underline-offset-4"
          >
            Any dates
          </button>
        )}
      </div>
    </form>
  )
}
