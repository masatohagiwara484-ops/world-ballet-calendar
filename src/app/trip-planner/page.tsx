import type { Metadata } from 'next'
import Link from 'next/link'
import clsx from 'clsx'
import { ArrowRight } from 'lucide-react'
import { getPerformances } from '@/lib/data'
import { CITY_REGIONS, citySlug, regionOf, type CityRegion } from '@/lib/geo'
import { todayISO } from '@/lib/dates'
import { prepareRuns, type KindFilter } from '@/lib/season'
import { TripsView, tripQueryFrom } from '@/components/season/SeasonViews'
import TripPlanner, { type TripCityChoice } from '@/components/season/TripPlanner'
import type { CalendarParams } from '@/components/season/shared'

export const revalidate = 3600

export const metadata: Metadata = {
  title: 'Trip planner — ballet & opera journeys',
  description:
    'Your dates, two or three neighbouring opera houses whose performances line up, and every booking in travel order — flights, hotels, trains and tickets on one card.',
  alternates: { canonical: '/trip-planner' },
}

type SP = Record<string, string | undefined>

/**
 * Trips — a main tab. The planner (dates required; optional city, 2/3 cities,
 * reach, ballet/opera) over `planTrips()`, then the ranked trip cards, then how
 * the booking works. Same engine the calendar used; only the address changed.
 */
export default async function TripPlannerPage({ searchParams }: { searchParams: SP }) {
  const kind: KindFilter = searchParams.kind === 'ballet' || searchParams.kind === 'opera' ? searchParams.kind : 'all'
  const region = (CITY_REGIONS as string[]).includes(searchParams.region ?? '') ? (searchParams.region as CityRegion) : null
  const today = todayISO()

  const rows = await getPerformances({ start_date: today })
  const runs = prepareRuns(rows, today, { kind, region })

  // Cities the planner can be asked to include, grouped by region.
  const tripCities: TripCityChoice[] = [...new Map(runs.map((r) => [r.company.city, r.company])).values()]
    .map((c) => ({ slug: citySlug(c.city), name: c.city, country: c.country, region: regionOf(c.country_code) }))
    .sort((a, b) => CITY_REGIONS.indexOf(a.region) - CITY_REGIONS.indexOf(b.region) || a.name.localeCompare(b.name))

  const params: CalendarParams = { view: 'trips', kind, region: region ?? '', sel: searchParams }

  /** Same page with a filter changed — the traveller's dates and choices stay. */
  const href = (over: Partial<Record<'kind' | 'region', string>>) => {
    const q = new URLSearchParams()
    const k = over.kind ?? kind
    const r = over.region ?? region ?? ''
    if (k !== 'all') q.set('kind', k)
    if (r) q.set('region', r)
    for (const key of ['from', 'to', 'city', 'n', 'reach']) if (searchParams[key]) q.set(key, searchParams[key]!)
    const s = q.toString()
    return `/trip-planner${s ? `?${s}` : ''}`
  }

  const chip = (on: boolean) =>
    clsx(
      'h-10 px-4 inline-flex items-center rounded-full text-sm whitespace-nowrap transition-colors',
      on ? 'bg-ivory text-stage' : 'border border-[rgba(25,23,20,0.3)] hover:border-ivory'
    )

  return (
    <main className="min-h-screen pt-24 md:pt-28 pb-24 px-4 md:px-8">
      <div className="max-w-7xl mx-auto">
        <header className="pb-6 border-b border-[rgba(25,23,20,0.16)]">
          <p className="text-[11px] font-semibold tracking-[0.12em] uppercase text-gold">Plan a journey</p>
          <h1 className="mt-2 font-serif text-5xl md:text-7xl leading-[1] text-ivory">Trips that line up</h1>
          <p className="mt-3 font-serif italic text-lg md:text-xl text-ivory/75 max-w-2xl">
            Your dates, two or three neighbouring houses, and every booking in order — on one card.
          </p>
        </header>

        <div className="py-4 flex gap-2 overflow-x-auto">
          {(['all', 'ballet', 'opera'] as const).map((k) => (
            <Link key={k} href={href({ kind: k })} scroll={false} className={chip(kind === k)}>
              {k === 'all' ? 'Ballet & opera' : k === 'ballet' ? 'Ballet' : 'Opera'}
            </Link>
          ))}
          <span className="w-3 flex-shrink-0" aria-hidden />
          <Link href={href({ region: '' })} scroll={false} className={chip(!region)}>
            Everywhere
          </Link>
          {CITY_REGIONS.map((r) => (
            <Link key={r} href={href({ region: r })} scroll={false} className={chip(region === r)}>
              {r}
            </Link>
          ))}
        </div>

        <div id="trips" className="scroll-mt-28">
          <TripPlanner cities={tripCities} initial={tripQueryFrom(searchParams, today, kind).state} region={region ?? ''} today={today} />
          {runs.length === 0 ? (
            <div className="mt-6 border border-[rgba(25,23,20,0.16)] rounded-[6px] p-6 bg-stage-elevated">
              <p className="font-serif text-2xl">Nothing verified for this selection yet.</p>
              <p className="mt-2 text-ivory/75">
                We only list runs checked against the house’s own listing in the last 90 days.{' '}
                <Link href="/trip-planner" className="text-gold underline">
                  Show everything
                </Link>
              </p>
            </div>
          ) : (
            <TripsView runs={runs} today={today} params={params} more={searchParams.more === '1'} />
          )}
        </div>

        {/* How the booking works — the partners, in one line, with the full page behind it */}
        <section aria-labelledby="booking" className="mt-16 border-t border-ivory pt-8 grid md:grid-cols-[1fr_auto] gap-6 md:items-end">
          <div>
            <p className="eyebrow">How the booking works</p>
            <h2 id="booking" className="mt-2 font-serif text-3xl md:text-4xl leading-tight">
              Tickets from the house. The rest from sites we chose.
            </h2>
            <p className="mt-3 max-w-2xl text-ivory/80">
              Every trip card lists the bookings in travel order — the flight in, a hotel for each stay, the train between
              cities — each one opening on your dates where the site allows it. Seats always come from the house&rsquo;s own box
              office.
            </p>
          </div>
          <Link
            href="/partners"
            className="h-11 px-5 inline-flex items-center gap-2 rounded-full border border-ivory text-sm font-semibold whitespace-nowrap hover:bg-ivory hover:text-stage transition-colors"
          >
            Our travel partners <ArrowRight size={15} aria-hidden />
          </Link>
        </section>
      </div>
    </main>
  )
}
