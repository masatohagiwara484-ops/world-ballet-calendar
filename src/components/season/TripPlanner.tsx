'use client'

/**
 * Trips — plan A (owner, 2026-12-03): the traveller's dates are required;
 * everything else narrows the plan. Branded controls only (no OS pickers).
 * Submitting writes the choice into the URL; the server builds the plans.
 */
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import clsx from 'clsx'
import DateRangeField from '@/components/ui/DateRangeField'
import Picker, { type PickerOption } from '@/components/ui/Picker'
import { addDaysISO } from '@/lib/dates'

export interface TripCityChoice {
  slug: string
  name: string
  country: string
  region: string
}

export interface TripFormState {
  from: string
  to: string
  city: string
  n: '2' | '3'
  reach: 'near' | 'far'
  kind: 'all' | 'ballet' | 'opera'
}

const MIN_NIGHTS = 2
const MAX_NIGHTS = 21
const MIN_NIGHTS_3 = 5

const nightsBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000)

export default function TripPlanner({
  cities,
  initial,
  region,
  today,
}: {
  cities: TripCityChoice[]
  initial: TripFormState
  region: string
  today: string
}) {
  const router = useRouter()
  const [f, setF] = useState<TripFormState>(initial)
  const [error, setError] = useState('')
  const set = (patch: Partial<TripFormState>) => {
    setError('')
    setF((s) => ({ ...s, ...patch }))
  }

  const nights = f.from && f.to ? nightsBetween(f.from, f.to) : 0

  function go(state: TripFormState) {
    if (!state.from || !state.to) return setError('Choose your dates — the trip is built around them.')
    const n = nightsBetween(state.from, state.to)
    if (n < MIN_NIGHTS) return setError(`Choose at least ${MIN_NIGHTS} nights.`)
    if (n > MAX_NIGHTS) return setError(`Choose ${MAX_NIGHTS} nights or fewer.`)
    if (state.n === '3' && n < MIN_NIGHTS_3) return setError(`Three cities need at least ${MIN_NIGHTS_3} nights.`)
    const q = new URLSearchParams({ view: 'trips', from: state.from, to: state.to })
    if (state.city) q.set('city', state.city)
    if (state.n === '3') q.set('n', '3')
    if (state.reach === 'near') q.set('reach', 'near')
    if (state.kind !== 'all') q.set('kind', state.kind)
    if (region) q.set('region', region)
    router.push(`/calendar?${q.toString()}#trips`, { scroll: false })
  }

  // Quick ranges fill the dates in one tap (Thursday→Monday long weekend etc).
  const dow = new Date(`${today}T00:00:00Z`).getUTCDay()
  const thu = addDaysISO(today, (4 - dow + 7) % 7 || 7)
  const fri = addDaysISO(today, (5 - dow + 7) % 7 || 7)
  const quick = [
    { label: 'Next long weekend', from: thu, to: addDaysISO(thu, 4) },
    { label: 'A week', from: fri, to: addDaysISO(fri, 7) },
    { label: 'Ten days', from: fri, to: addDaysISO(fri, 10) },
  ]

  const cityOptions: PickerOption[] = [
    { value: '', label: 'Any city', hint: 'We find the best pairs' },
    ...cities.map((c) => ({ value: c.slug, label: c.name, hint: c.country, group: c.region })),
  ]

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        go(f)
      }}
      aria-label="Plan a trip"
      className="border border-ivory bg-stage-elevated rounded-[14px] p-4 md:p-5"
    >
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-[1.3fr_1.2fr_1fr_1.2fr_1fr_auto] lg:items-stretch">
        <DateRangeField
          label="Dates · required"
          placeholder="Choose dates"
          from={f.from}
          to={f.to}
          onChange={(from, to) => set({ from, to, n: f.n === '3' && to && from && nightsBetween(from, to) < MIN_NIGHTS_3 ? '2' : f.n })}
          className="sm:col-span-2 lg:col-span-1"
        />
        <Picker label="Must include" value={f.city} options={cityOptions} onChange={(city) => set({ city })} />
        <Picker
          label="Cities"
          value={f.n}
          options={[
            { value: '2', label: '2 cities' },
            { value: '3', label: '3 cities', hint: `${MIN_NIGHTS_3}+ nights` },
          ]}
          onChange={(n) => set({ n: n as '2' | '3' })}
        />
        <Picker
          label="Travel"
          value={f.reach}
          options={[
            { value: 'far', label: 'Train or short flight', hint: 'Up to 1,500 km a hop' },
            { value: 'near', label: 'Short hops', hint: 'Up to 700 km — mostly rail' },
          ]}
          onChange={(reach) => set({ reach: reach as 'near' | 'far' })}
        />
        <Picker
          label="Programme"
          value={f.kind}
          options={[
            { value: 'all', label: 'Ballet & opera' },
            { value: 'ballet', label: 'Ballet' },
            { value: 'opera', label: 'Opera' },
          ]}
          onChange={(kind) => set({ kind: kind as TripFormState['kind'] })}
        />
        <button
          type="submit"
          className="sm:col-span-2 lg:col-span-1 min-h-[52px] px-7 rounded-full bg-gold text-stage text-base font-semibold hover:bg-gold-bright transition-colors whitespace-nowrap"
        >
          Find trips
        </button>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <span className="text-sm text-ivory/75 mr-1">
          {error ? (
            <span className="text-gold font-medium" role="alert">
              {error}
            </span>
          ) : nights > 0 ? (
            `${nights} ${nights === 1 ? 'night' : 'nights'}`
          ) : (
            'Quick dates'
          )}
        </span>
        {quick.map((p) => (
          <button
            key={p.label}
            type="button"
            onClick={() => {
              const next = { ...f, from: p.from, to: p.to }
              if (next.n === '3' && nightsBetween(p.from, p.to) < MIN_NIGHTS_3) next.n = '2'
              setF(next)
              go(next)
            }}
            className={clsx(
              'h-10 px-4 rounded-full border text-sm',
              f.from === p.from && f.to === p.to ? 'bg-ivory text-stage border-ivory' : 'border-[rgba(25,23,20,0.3)] hover:border-ivory'
            )}
          >
            {p.label}
          </button>
        ))}
      </div>
    </form>
  )
}
