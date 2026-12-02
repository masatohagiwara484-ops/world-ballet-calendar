import { notFound } from 'next/navigation'
import Link from 'next/link'
import type { Metadata } from 'next'
import { ArrowLeft, ArrowUpRight, BedDouble, Compass, Plane, TrainFront, CarFront, Smartphone, Landmark } from 'lucide-react'
import clsx from 'clsx'
import { getCities, getCityBySlug, travelWindows, type TravelWindowKey } from '@/lib/cities'
import { getCityTrip, cityTripContext } from '@/lib/trips'
import { tripBundle, hotelsUrl, type BundleKey } from '@/lib/affiliate'
import { addDaysISO, todayISO } from '@/lib/dates'
import { ticketTarget } from '@/components/shared/design'
import { formatRange, formatShortDate } from '@/components/shared/format'
import FollowButton from '@/components/audience/FollowButton'
import type { SearchResultItem } from '@/lib/types'

export const revalidate = 3600
export const dynamicParams = true

interface Props {
  params: { slug: string }
  searchParams: { when?: string }
}

export async function generateStaticParams() {
  const cities = await getCities()
  return cities.map((c) => ({ slug: c.slug }))
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const city = await getCityBySlug(params.slug)
  if (!city) return {}
  const title = `Ballet & opera in ${city.name} — what’s on and the trip around it`
  const description = `Every verified ballet and opera performance in ${city.name}, ${city.country} — dates, venues and tickets, with hotels near the house and the rest of the trip.`
  return {
    title,
    description,
    alternates: { canonical: `/cities/${city.slug}` },
    openGraph: { title, description },
    twitter: { card: 'summary', title, description },
  }
}

const ICONS: Record<BundleKey, typeof BedDouble> = {
  hotels: BedDouble,
  experiences: Compass,
  flights: Plane,
  trains: TrainFront,
  transfers: CarFront,
  attractions: Landmark,
  esim: Smartphone,
}

/** A run overlaps the [from, to] window (to = null → open-ended). */
function overlaps(p: SearchResultItem, from: string, to: string | null): boolean {
  return p.end_date >= from && (to === null || p.start_date <= to)
}

export default async function CityPage({ params, searchParams }: Props) {
  const trip = await getCityTrip(params.slug)
  if (!trip) notFound()
  const { city, upcoming } = trip

  const today = todayISO()
  const windows = travelWindows(today)
  const key = (windows.find((w) => w.key === searchParams.when)?.key ?? 'all') as TravelWindowKey
  const win = windows.find((w) => w.key === key)!
  const running = upcoming.filter((p) => overlaps(p, win.from, win.to))

  // Date the trip links to the window the reader chose. "All dates" keeps the
  // existing derivation: the next run, up to four nights.
  let stay = trip.run
  if (key !== 'all' && running.length > 0) {
    const firstStart = running.reduce((m, p) => (p.start_date < m ? p.start_date : m), running[0].start_date)
    const checkIn = firstStart > win.from ? firstStart : win.from
    const latestOut = win.to ? addDaysISO(win.to, key === 'weekend' ? 0 : 1) : addDaysISO(checkIn, 3)
    const out = addDaysISO(checkIn, key === 'weekend' ? 2 : 3)
    stay = { startDate: checkIn, endDate: out < latestOut ? out : latestOut }
  }
  const ctx = cityTripContext(city, stay)
  const bundle = tripBundle(ctx)
  const stayLabel = stay ? formatRange(stay.startDate, addDaysISO(stay.endDate, -1)) : null
  const houses = city.companies.map((c) => c.name)

  return (
    <main className="min-h-screen pt-24 md:pt-28 px-4 md:px-8 pb-28 md:pb-0">
      <div className="max-w-7xl mx-auto">
        {/* Title */}
        <header className="pb-8 border-b border-ivory">
          <Link href="/cities" className="inline-flex items-center gap-1.5 min-h-[44px] text-sm font-medium text-gold hover:underline">
            <ArrowLeft size={15} aria-hidden /> Cities · {city.country}
          </Link>
          <h1 className="font-serif text-6xl md:text-8xl leading-[0.95] text-ivory">{city.name}</h1>
          <p className="mt-4 font-serif italic text-xl md:text-2xl text-ivory/85 max-w-3xl">
            {upcoming.length} verified {upcoming.length === 1 ? 'performance' : 'performances'} ahead
            {houses.length > 0 && <> from {houses.length === 1 ? houses[0] : `${houses.length} companies`}</>}.
          </p>
          <div className="mt-5 flex flex-wrap gap-2">
            {city.companies.map((c) => (
              <Link
                key={c.slug}
                href={`/companies/${c.slug}`}
                className="h-10 px-4 inline-flex items-center rounded-full border border-[rgba(25,23,20,0.3)] text-sm hover:border-ivory"
              >
                {c.name}
              </Link>
            ))}
            <FollowButton entityType="city" entitySlug={city.slug} entityLabel={city.name} />
          </div>
        </header>

        {/* When are you there? */}
        <div className="py-5 border-b border-[rgba(25,23,20,0.16)]">
          <p className="text-sm font-semibold mb-3">When are you in {city.name}?</p>
          <div role="group" aria-label="Dates" className="flex gap-2 overflow-x-auto -mx-4 px-4 md:mx-0 md:px-0">
            {windows.map((w) => (
              <Link
                key={w.key}
                href={w.key === 'all' ? `/cities/${city.slug}` : `/cities/${city.slug}?when=${w.key}`}
                scroll={false}
                aria-current={w.key === key ? 'true' : undefined}
                className={clsx(
                  'flex-shrink-0 h-11 px-4 inline-flex items-center rounded-full border text-sm font-medium',
                  w.key === key ? 'bg-ivory text-stage border-ivory' : 'border-[rgba(25,23,20,0.3)] hover:border-ivory'
                )}
              >
                {w.label}
                {w.key !== 'all' && w.to && (
                  <span className={clsx('ml-2', w.key === key ? 'text-stage/75' : 'text-ivory/60')}>
                    {formatShortDate(w.from)}–{formatShortDate(w.to)}
                  </span>
                )}
              </Link>
            ))}
          </div>
        </div>

        <div className="grid gap-10 lg:grid-cols-[1fr_360px] pt-8">
          {/* What's on in the window */}
          <section aria-labelledby="running">
            <h2 id="running" className="font-serif text-3xl mb-1">
              {key === 'all' ? 'On stage' : `On stage · ${win.label.toLowerCase()}`}
            </h2>
            <p className="text-sm text-ivory/70 mb-5">
              Run dates from each house — check the box office for the exact nights.
            </p>

            {running.length === 0 ? (
              <div className="border border-[rgba(25,23,20,0.16)] rounded-[6px] p-6 bg-stage-elevated">
                <p className="font-serif text-2xl">Nothing verified for these dates.</p>
                <p className="mt-2 text-ivory/75">
                  We only list dates confirmed with the house.{' '}
                  <Link href={`/cities/${city.slug}`} className="text-gold underline">
                    See all dates in {city.name}
                  </Link>
                  .
                </p>
              </div>
            ) : (
              <ol className="border-t border-ivory">
                {running.map((p) => {
                  const tt = ticketTarget(p, p.company)
                  const venue = p.venue ?? p.company.venue
                  return (
                    <li
                      key={p.id}
                      className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 items-center py-4 border-b border-[rgba(25,23,20,0.16)]"
                    >
                      <div className="min-w-0">
                        <p className="text-[11px] font-semibold tracking-[0.12em] uppercase text-gold">
                          {p.kind} · {formatRange(p.start_date, p.end_date)}
                        </p>
                        <Link
                          href={`/performances/${p.id}`}
                          className="block font-serif text-2xl leading-tight mt-1 hover:text-gold transition-colors"
                        >
                          {p.title}
                        </Link>
                        <p className="text-sm text-ivory/75 mt-0.5">
                          {p.company.name}
                          {venue ? ` · ${venue}` : ''}
                        </p>
                      </div>
                      {tt && (
                        <a
                          href={tt.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="h-11 px-4 inline-flex items-center gap-1.5 rounded-full border border-ivory text-sm font-medium hover:bg-ivory hover:text-stage transition-colors"
                        >
                          {tt.isBoxOffice ? 'Box office' : 'Tickets'} <ArrowUpRight size={14} aria-hidden />
                        </a>
                      )}
                    </li>
                  )
                })}
              </ol>
            )}
          </section>

          {/* The trip around it */}
          <aside aria-labelledby="trip" className="lg:sticky lg:top-24 self-start">
            <div className="bg-gold text-stage rounded-[6px] p-6">
              <p className="text-xs font-semibold tracking-[0.12em] uppercase text-stage/85">Make it a trip</p>
              <h2 id="trip" className="font-serif text-3xl leading-tight mt-2">
                {stayLabel ? <>Stay near the stage, {stayLabel}.</> : <>Stay near the stage.</>}
              </h2>
              <a
                href={hotelsUrl(ctx)}
                target="_blank"
                rel="noopener noreferrer sponsored"
                className="mt-5 h-12 flex items-center justify-center gap-2 rounded-full bg-stage text-ivory font-semibold hover:bg-stage-elevated transition-colors"
              >
                Find hotels <ArrowUpRight size={16} aria-hidden />
              </a>
            </div>
            <ul className="mt-3 border border-[rgba(25,23,20,0.25)] rounded-[6px] divide-y divide-[rgba(25,23,20,0.16)] bg-stage-elevated">
              {bundle
                .filter((b) => b.key !== 'hotels')
                .map((b) => {
                  const Icon = ICONS[b.key]
                  return (
                    <li key={b.key}>
                      <a
                        href={b.href}
                        target="_blank"
                        rel="noopener noreferrer sponsored"
                        className="flex items-center gap-3 min-h-[60px] px-4 hover:bg-stage-raised transition-colors"
                      >
                        <Icon size={18} aria-hidden className="text-gold flex-shrink-0" />
                        <span className="flex-1">
                          <span className="block text-[15px] font-medium">{b.label}</span>
                          <span className="block text-xs text-ivory/65">{b.partner}</span>
                        </span>
                        <ArrowUpRight size={15} aria-hidden className="text-ivory/60" />
                      </a>
                    </li>
                  )
                })}
            </ul>
            <p className="mt-3 text-xs leading-relaxed text-ivory/70">
              Partner links — we may earn a commission, at no cost to you.{' '}
              <Link href="/disclosure" className="underline hover:text-gold">
                How we earn
              </Link>
            </p>
          </aside>
        </div>
      </div>

      {/* Phone: the booking action stays in reach */}
      <div className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-stage-elevated border-t border-ivory px-4 pt-3 pb-[max(12px,env(safe-area-inset-bottom))] flex items-center gap-3">
        <div className="flex-1 min-w-0">
          <p className="font-semibold text-[15px] truncate">{city.name}{stayLabel ? ` · ${stayLabel}` : ''}</p>
          <p className="text-xs text-ivory/70">Hotels near the house</p>
        </div>
        <a
          href={hotelsUrl(ctx)}
          target="_blank"
          rel="noopener noreferrer sponsored"
          className="h-12 px-5 inline-flex items-center rounded-full bg-gold text-stage font-semibold"
        >
          Find hotels
        </a>
      </div>
    </main>
  )
}
