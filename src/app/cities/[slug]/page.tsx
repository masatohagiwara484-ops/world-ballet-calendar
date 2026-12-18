import GuideNotes from '@/components/shared/GuideNotes'
import { cityGuides } from '@/data/guides'
import { notFound } from 'next/navigation'
import Link from 'next/link'
import type { Metadata } from 'next'
import { ArrowLeft, ArrowUpRight, BedDouble, Compass, Plane, TrainFront, CarFront, Smartphone, Landmark } from 'lucide-react'
import { getCities, getCityBySlug, travelWindows, type TravelWindowKey } from '@/lib/cities'
import { getCityTrip, cityTripContext } from '@/lib/trips'
import { tripBundle, partnerOptions, type BundleKey } from '@/lib/affiliate'
import PartnerChoice from '@/components/shared/PartnerChoice'
import { addDaysISO, todayISO } from '@/lib/dates'
import { formatRange } from '@/components/shared/format'
import FollowButton from '@/components/audience/FollowButton'
import PerformanceRow, { PerformanceList } from '@/components/shared/PerformanceRow'
import TripSearch from '@/components/home/TripSearch'
import type { SearchResultItem } from '@/lib/types'

export const revalidate = 3600
export const dynamicParams = true

interface Props {
  params: { slug: string }
  /** `when` = a preset window; `from`/`to` = the traveller's own arrive/leave dates. */
  searchParams: { when?: string; from?: string; to?: string }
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

/** The traveller's own stay: valid ISO dates, leaving after arriving, not in
 *  the past, at most 60 nights. Anything else falls back to the presets. */
function parseStay(from: string | undefined, to: string | undefined, today: string) {
  const iso = /^\d{4}-\d{2}-\d{2}$/
  if (!from || !to || !iso.test(from) || !iso.test(to)) return null
  if (to <= from || to < today) return null
  const nights = (Date.parse(to) - Date.parse(from)) / 86_400_000
  if (!Number.isFinite(nights) || nights > 60) return null
  return { from: from < today ? today : from, to }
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
  const custom = parseStay(searchParams.from, searchParams.to, today)
  const key = custom
    ? 'custom'
    : ((windows.find((w) => w.key === searchParams.when)?.key ?? 'all') as TravelWindowKey)
  const win = custom
    ? { key: 'custom' as const, label: 'Your dates', from: custom.from, to: custom.to }
    : windows.find((w) => w.key === key)!
  const running = upcoming.filter((p) => overlaps(p, win.from, win.to))

  // Date the trip links to the window the reader chose. Their own dates are
  // used as given (arrive = check-in, leave = check-out); a preset window is
  // fitted to the first run inside it; "All dates" keeps the next run, up to
  // four nights.
  let stay = trip.run
  if (custom) {
    stay = { startDate: custom.from, endDate: custom.to }
  } else if (key !== 'all' && running.length > 0) {
    const firstStart = running.reduce((m, p) => (p.start_date < m ? p.start_date : m), running[0].start_date)
    const checkIn = firstStart > win.from ? firstStart : win.from
    const latestOut = win.to ? addDaysISO(win.to, key === 'weekend' ? 0 : 1) : addDaysISO(checkIn, 3)
    const out = addDaysISO(checkIn, key === 'weekend' ? 2 : 3)
    stay = { startDate: checkIn, endDate: out < latestOut ? out : latestOut }
  }
  const ctx = { ...cityTripContext(city, stay), placement: 'city' }
  const bundle = tripBundle(ctx)
  const hotelTitle = `Hotels · ${city.name}${stay ? `, ${formatRange(stay.startDate, stay.endDate)}` : ''}`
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
          <div>
            <TripSearch
              cities={[]}
              fixedCity={city.slug}
              defaultFrom={custom?.from ?? ''}
              defaultTo={custom?.to ?? ''}
              compact
            />
          </div>
        </div>

        <div className="grid gap-10 lg:grid-cols-[1fr_360px] pt-8">
          {/* What's on in the window */}
          <section aria-labelledby="running">
            <h2 id="running" className="font-serif text-3xl mb-1">
              {key === 'all' ? 'On stage' : custom ? `On stage · ${formatRange(custom.from, custom.to)}` : `On stage · ${win.label.toLowerCase()}`}
            </h2>
            <p className="text-sm text-ivory/70 mb-5">
              Run dates from each house — check the box office for the exact nights.
            </p>

            {running.length === 0 ? (
              <div className="border border-[rgba(25,23,20,0.16)] rounded-[6px] p-6 bg-stage-elevated">
                <p className="font-serif text-2xl">Nothing verified for these dates.</p>
                <p className="mt-2 text-ivory/75">
                  We only list runs checked against the house’s own listing in the last 90 days.{' '}
                  <Link href={`/cities/${city.slug}`} className="text-gold underline">
                    See all dates in {city.name}
                  </Link>
                  .
                </p>
              </div>
            ) : (
              <PerformanceList hideNote>
                {running.map((p) => (
                  <PerformanceRow key={p.id} performance={p} showStay={false} />
                ))}
              </PerformanceList>
            )}
          </section>

          {/* The trip around it */}
          <aside aria-labelledby="trip" className="lg:sticky lg:top-24 self-start">
            <div className="bg-gold text-stage rounded-[6px] p-6">
              <p className="text-xs font-semibold tracking-[0.12em] uppercase text-stage/85">Make it a trip</p>
              <h2 id="trip" className="font-serif text-3xl leading-tight mt-2">
                {stayLabel ? <>Stay near the stage, {stayLabel}.</> : <>Stay near the stage.</>}
              </h2>
              <PartnerChoice
                options={partnerOptions('hotels', ctx)}
                need="hotels"
                title={hotelTitle}
                className="mt-5 w-full h-12 flex items-center justify-center gap-2 rounded-full bg-stage text-ivory font-semibold hover:bg-stage-elevated transition-colors"
              >
                Find hotels <ArrowUpRight size={16} aria-hidden />
              </PartnerChoice>
            </div>
            <ul className="mt-3 border border-[rgba(25,23,20,0.25)] rounded-[6px] divide-y divide-[rgba(25,23,20,0.16)] bg-stage-elevated">
              {bundle
                .filter((b) => b.key !== 'hotels')
                .map((b) => {
                  const Icon = ICONS[b.key]
                  return (
                    <li key={b.key}>
                      <PartnerChoice
                        options={b.options}
                        need={b.key}
                        title={`${b.label} · ${city.name}`}
                        className="w-full text-left flex items-center gap-3 min-h-[60px] px-4 hover:bg-stage-raised transition-colors"
                      >
                        <Icon size={18} aria-hidden className="text-gold flex-shrink-0" />
                        <span className="flex-1">
                          <span className="block text-[15px] font-medium">{b.label}</span>
                          <span className="block text-xs text-ivory/65">{b.options.map((o) => o.name).join(' · ')}</span>
                        </span>
                        <ArrowUpRight size={15} aria-hidden className="text-ivory/60" />
                      </PartnerChoice>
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

        <GuideNotes note={cityGuides[city.slug]} className="mt-14" />
      </div>

      {/* Phone: the booking action stays in reach */}
      <div className="lg:hidden fixed bottom-[var(--tabbar)] inset-x-0 z-40 bg-stage-elevated border-t border-ivory px-4 pt-3 pb-3 md:pb-[max(12px,env(safe-area-inset-bottom))] flex items-center gap-3">
        <div className="flex-1 min-w-0">
          <p className="font-semibold text-[15px] truncate">{city.name}{stayLabel ? ` · ${stayLabel}` : ''}</p>
          <p className="text-xs text-ivory/70">Hotels near the house</p>
        </div>
        <PartnerChoice
          options={partnerOptions('hotels', { ...ctx, placement: 'city-bar' })}
          need="hotels"
          title={hotelTitle}
          className="h-12 px-5 inline-flex items-center rounded-full bg-gold text-stage font-semibold"
        >
          Find hotels
        </PartnerChoice>
      </div>
    </main>
  )
}
