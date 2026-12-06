import type { Metadata } from 'next'
import Link from 'next/link'
import { ArrowUpRight } from 'lucide-react'
import clsx from 'clsx'
import { CITY_REGIONS, getCityRows, type CityRegion } from '@/lib/cities'
import { cityTripContext } from '@/lib/trips'
import { partnerOptions } from '@/lib/affiliate'
import PartnerChoice from '@/components/shared/PartnerChoice'
import { formatShortDate } from '@/components/shared/format'

export const revalidate = 3600

export const metadata: Metadata = {
  title: 'Cities — what’s on and how to get there',
  description:
    'Ballet and opera by city — Paris, London, New York, Vienna, Tokyo and more. See what’s on, the next opening, and plan the trip around it.',
  openGraph: {
    title: 'Cities — première',
    description: 'What’s on in the great cultural capitals, and the trip around it.',
  },
}

interface Props {
  searchParams: { region?: string }
}

export default async function CitiesPage({ searchParams }: Props) {
  const rows = await getCityRows()
  const region = CITY_REGIONS.find((r) => r === searchParams.region) as CityRegion | undefined
  const shown = region ? rows.filter((r) => r.region === region) : rows
  const totalAhead = rows.reduce((n, r) => n + r.upcoming, 0)
  const withShows = rows.filter((r) => r.upcoming > 0).length
  const count = (r: CityRegion) => rows.filter((x) => x.region === r && x.upcoming > 0).length

  return (
    <main className="min-h-screen pt-24 md:pt-28 px-4 md:px-8">
      <div className="max-w-7xl mx-auto">
        {/* Title row */}
        <header className="pb-8 border-b border-ivory grid gap-6 md:grid-cols-[1.5fr_1fr] md:items-end">
          <div>
            <p className="eyebrow mb-3">Cities</p>
            <h1 className="font-serif text-5xl md:text-7xl leading-[0.98] text-ivory">
              Choose a city.
              <br />
              <span className="italic text-gold">We&rsquo;ll set the stage.</span>
            </h1>
          </div>
          <div className="flex gap-8 md:justify-end items-end">
            <div>
              <p className="font-serif text-5xl leading-none">{totalAhead}</p>
              <p className="mt-2 text-xs font-semibold tracking-[0.1em] uppercase text-ivory/75">performances ahead</p>
            </div>
            <div>
              <p className="font-serif text-5xl leading-none">{withShows}</p>
              <p className="mt-2 text-xs font-semibold tracking-[0.1em] uppercase text-ivory/75">cities</p>
            </div>
          </div>
        </header>

        {/* Controls: region + list/map */}
        <div className="flex flex-wrap items-center justify-between gap-4 py-5">
          <div role="group" aria-label="Region" className="flex flex-wrap gap-2">
            <Link
              href="/cities"
              aria-current={!region ? 'page' : undefined}
              className={clsx(
                'h-11 px-4 inline-flex items-center rounded-full border text-sm font-medium',
                !region ? 'bg-ivory text-stage border-ivory' : 'border-[rgba(25,23,20,0.3)] hover:border-ivory'
              )}
            >
              All
            </Link>
            {CITY_REGIONS.map((r) => (
              <Link
                key={r}
                href={`/cities?region=${encodeURIComponent(r)}`}
                aria-current={region === r ? 'page' : undefined}
                className={clsx(
                  'h-11 px-4 inline-flex items-center gap-2 rounded-full border text-sm font-medium',
                  region === r ? 'bg-ivory text-stage border-ivory' : 'border-[rgba(25,23,20,0.3)] hover:border-ivory'
                )}
              >
                {r}
                <span className={region === r ? 'text-stage/75' : 'text-ivory/60'}>{count(r)}</span>
              </Link>
            ))}
          </div>
          <div role="group" aria-label="View" className="flex rounded-full border border-ivory overflow-hidden">
            <span aria-current="page" className="h-10 px-5 inline-flex items-center bg-ivory text-stage text-sm font-medium">
              List
            </span>
            <Link href="/map" className="h-10 px-5 inline-flex items-center text-sm font-medium hover:bg-stage-deep">
              Map
            </Link>
          </div>
        </div>

        {/* Table (desktop) / stacked rows (phone) */}
        <section aria-label="Cities" className="border-t border-ivory">
          <div className="hidden md:grid grid-cols-[2fr_1fr_3fr_auto] gap-6 py-3 text-xs font-semibold tracking-[0.1em] uppercase text-ivory/70 border-b border-[rgba(25,23,20,0.16)]">
            <span>City</span>
            <span>Ahead</span>
            <span>Next opening</span>
            <span className="w-[214px] text-right">Plan</span>
          </div>
          {shown.map(({ city, upcoming, nextOpening }) => {
            const hotels = partnerOptions('hotels', { ...cityTripContext(city), placement: 'cities-index' })
            return (
              <div
                key={city.slug}
                data-reveal
                className="grid grid-cols-[1fr_auto] md:grid-cols-[2fr_1fr_3fr_auto] gap-x-6 gap-y-1 items-center py-4 border-b border-[rgba(25,23,20,0.16)]"
              >
                <Link href={`/cities/${city.slug}`} className="group min-w-0">
                  <span className="block font-serif text-[28px] leading-tight group-hover:text-gold transition-colors">
                    {city.name}
                  </span>
                  <span className="text-xs font-semibold tracking-[0.1em] uppercase text-ivory/65">{city.country}</span>
                </Link>
                <p className="text-right md:text-left">
                  <span className="font-serif text-2xl">{upcoming}</span>
                  <span className="md:hidden text-sm text-ivory/70"> ahead</span>
                </p>
                <p className="col-span-2 md:col-span-1 text-[15px] text-ivory/85 min-w-0">
                  {nextOpening ? (
                    <>
                      <span className="font-serif italic text-gold">{nextOpening.title}</span>
                      <span className="text-ivory/70"> · {nextOpening.company} · {formatShortDate(nextOpening.date)}</span>
                    </>
                  ) : upcoming > 0 ? (
                    <span className="text-ivory/70">Running now — see what&rsquo;s on</span>
                  ) : (
                    <span className="text-ivory/60">No verified dates ahead yet</span>
                  )}
                </p>
                <div className="col-span-2 md:col-span-1 flex gap-2 md:justify-end pt-2 md:pt-0">
                  <Link
                    href={`/cities/${city.slug}`}
                    className="flex-1 md:flex-none h-11 px-5 inline-flex items-center justify-center rounded-full bg-ivory text-stage text-sm font-medium hover:bg-gold transition-colors"
                  >
                    What&rsquo;s on
                  </Link>
                  <PartnerChoice
                    options={hotels}
                    need="hotels"
                    title={`Hotels · ${city.name}`}
                    className="flex-1 md:flex-none h-11 px-5 inline-flex items-center justify-center gap-1.5 rounded-full border border-ivory text-sm font-medium hover:bg-stage-deep transition-colors"
                  >
                    Stay <ArrowUpRight size={14} aria-hidden />
                  </PartnerChoice>
                </div>
              </div>
            )
          })}
        </section>

        <p className="mt-6 text-sm text-ivory/70 max-w-2xl">
          &ldquo;Stay&rdquo; opens hotels near the house on a partner site. We may earn a commission, at no
          cost to you —{' '}
          <Link href="/disclosure" className="underline hover:text-gold">
            how we earn
          </Link>
          .
        </p>
      </div>
    </main>
  )
}
