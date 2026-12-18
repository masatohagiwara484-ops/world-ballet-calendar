import Link from 'next/link'
import CountUp from '@/components/motion/CountUp'
import { ArrowUpRight } from 'lucide-react'
import { getCompanies, getPerformances } from '@/lib/data'
import CuratedRail from '@/components/home/CuratedRail'
import TripSearch from '@/components/home/TripSearch'
import NewsletterCapture from '@/components/audience/NewsletterCapture'
import { getCompanyStats } from '@/lib/company-stats'
import { getCityRows } from '@/lib/cities'
import { cityTripContext } from '@/lib/trips'
import { partnerOptions } from '@/lib/affiliate'
import PartnerChoice from '@/components/shared/PartnerChoice'
import PartnerNote from '@/components/shared/PartnerNote'
import { formatShortDate } from '@/components/shared/format'
import { journal } from '@/data/journal'
import { formatCheckDate, oldestCheck } from '@/lib/freshness'

export const revalidate = 3600

/** This week's window, anchored to the current date. */
function thisWeekRange(): { start: string; end: string } {
  const now = new Date()
  const start = now.toISOString().slice(0, 10)
  const end = new Date(now.getTime() + 7 * 86_400_000).toISOString().slice(0, 10)
  return { start, end }
}

export default async function HomePage() {
  const { start, end } = thisWeekRange()

  const [companies, weekPerformances, featured, upcoming, stats, cityRows] = await Promise.all([
    getCompanies(),
    getPerformances({ start_date: start, end_date: end }),
    getPerformances({ featured_only: true, start_date: start }),
    getPerformances({ start_date: start }),
    getCompanyStats(),
    getCityRows(),
  ])

  // This week: runs on stage in the next seven days (else the soonest ahead).
  let week = weekPerformances
  if (week.length === 0) week = upcoming
  week = [...week].sort((a, b) => a.start_date.localeCompare(b.start_date)).slice(0, 6)

  // Opening soon: editor's picks when flagged, else the next first night at
  // each house — never a run that is already playing.
  let curated = featured
  if (curated.length === 0) {
    const seen = new Set<string>()
    curated = upcoming.filter((p) => {
      if (p.start_date < start) return false
      if (seen.has(p.company_id)) return false
      seen.add(p.company_id)
      return true
    })
  }
  curated = curated.slice(0, 8)

  // A claim about every run: the oldest check is the honest lower bound.
  const allCheckedSince = oldestCheck(upcoming)
  const ahead = Object.values(stats).reduce((n, s) => n + s.upcoming, 0)
  const liveCities = cityRows.filter((r) => r.upcoming > 0)
  const tripCities = liveCities.map((r) => ({
    slug: r.city.slug,
    name: r.city.name,
    country: r.city.country,
    upcoming: r.upcoming,
    region: r.region,
  }))
  const articles = journal.slice(0, 3)

  return (
    <main className="px-4 md:px-8 pt-24 md:pt-28">
      <div className="max-w-7xl mx-auto">
        {/* Above the fold: the promise + trip search | this week */}
        <section className="grid gap-10 lg:grid-cols-[1.2fr_1fr] lg:gap-14 pb-10 border-b border-ivory">
          <div>
            <p className="eyebrow mb-4">Ballet &amp; opera · {ahead} performances ahead</p>
            <h1 className="font-serif text-[3.2rem] sm:text-7xl lg:text-[4.6rem] leading-[0.95] tracking-[-0.01em]">
              <span data-line className="block">
                The world&rsquo;s great stages.
              </span>
              <span data-line className="block italic text-gold">
                Worth the journey.
              </span>
            </h1>
            <p className="mt-5 mb-6 text-[17px] leading-relaxed text-ivory/80 max-w-xl">
              Choose a city and your dates. We show what&rsquo;s on — each run checked against the house&rsquo;s own listing — and
              the hotels and travel around it.
            </p>
            <TripSearch cities={tripCities} />
            <p className="mt-4 text-sm text-ivory/75">
              Chosen by a professional ballet dancer.{' '}
              <Link href="/about" className="underline underline-offset-4 hover:text-gold">
                About première
              </Link>
            </p>
          </div>

          <aside aria-labelledby="this-week" className="lg:border-l lg:border-[rgba(25,23,20,0.25)] lg:pl-10">
            <div className="flex items-baseline justify-between">
              <h2 id="this-week" className="font-serif text-3xl">On stage this week</h2>
              <Link href="/this-week" className="min-h-[44px] inline-flex items-center text-sm font-medium underline underline-offset-4 hover:text-gold">
                All
              </Link>
            </div>
            {week.length > 0 ? (
              <ol className="border-t border-ivory mt-1">
                {week.map((p) => (
                  <li key={p.id}>
                    <Link
                      href={`/performances/${p.id}`}
                      className="grid grid-cols-[64px_1fr_auto] gap-3 items-center py-3 border-b border-[rgba(25,23,20,0.16)] group"
                    >
                      <span className="text-[13px] font-semibold text-gold">
                        {p.start_date > start ? formatShortDate(p.start_date) : 'Now'}
                      </span>
                      <span className="min-w-0">
                        <span className="block font-serif text-xl leading-tight group-hover:text-gold transition-colors">{p.title}</span>
                        <span className="block text-[13px] text-ivory/75 truncate">
                          {p.company.name} · {p.company.city}
                        </span>
                      </span>
                      <ArrowUpRight size={16} aria-hidden className="text-gold" />
                    </Link>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="mt-4 text-ivory/75">The new season is being announced. Check back soon.</p>
            )}
          </aside>
        </section>

        {/* The numbers */}
        <section aria-label="The catalogue" className="grid grid-cols-2 md:grid-cols-4 border-b border-ivory">
          {[
            { n: <CountUp value={companies.length} />, l: 'houses, chosen for the journey' },
            { n: <CountUp value={ahead} />, l: 'performances ahead' },
            { n: <CountUp value={liveCities.length} />, l: 'cities with dates ahead' },
            { n: '✓', l: allCheckedSince ? `every run checked against its house since ${formatCheckDate(allCheckedSince)}` : 'each run checked against the house’s own listing' },
          ].map((x, i) => (
            <div
              key={x.l}
              className={`py-5 ${i % 2 === 1 ? 'pl-5 border-l' : 'md:pl-5'} ${i === 2 ? 'md:border-l border-t md:border-t-0' : ''} ${i === 3 ? 'border-t md:border-t-0' : ''} ${i === 0 ? 'pl-0 md:pl-0' : ''} border-[rgba(25,23,20,0.2)]`}
            >
              <p className="font-serif text-4xl md:text-5xl leading-none">{x.n}</p>
              <p className="mt-2 text-sm text-ivory/80">{x.l}</p>
            </div>
          ))}
        </section>
      </div>

      {/* Opening soon — compact print tiles */}
      <CuratedRail performances={curated} handPicked={featured.length > 0} />

      <div className="max-w-7xl mx-auto">
        {/* Where to go */}
        <section aria-labelledby="where" className="pt-16 md:pt-20">
          <div className="flex items-end justify-between gap-4 pb-3 border-b border-ivory">
            <h2 id="where" className="font-serif text-4xl md:text-5xl leading-none">Where to go</h2>
            <Link href="/cities" className="min-h-[44px] inline-flex items-center text-sm font-medium underline underline-offset-4 hover:text-gold shrink-0">
              All {liveCities.length} cities
            </Link>
          </div>
          <div className="grid md:grid-cols-3 md:gap-x-10">
            {liveCities.slice(0, 6).map(({ city, upcoming: n, nextOpening }) => (
              <div key={city.slug} className="flex items-center gap-3 py-4 border-b border-[rgba(25,23,20,0.16)]">
                <Link href={`/cities/${city.slug}`} className="flex-1 min-w-0 group">
                  <span className="block font-serif text-[26px] leading-tight group-hover:text-gold transition-colors">{city.name}</span>
                  <span className="block text-[13px] text-ivory/75">
                    {n} ahead{nextOpening ? ` · next ${formatShortDate(nextOpening.date)}` : ''}
                  </span>
                </Link>
                <PartnerChoice
                  options={partnerOptions('hotels', { ...cityTripContext(city), placement: 'home-cities' })}
                  need="hotels"
                  title={`Hotels · ${city.name}`}
                  className="h-11 px-4 inline-flex items-center gap-1 rounded-full border border-ivory text-sm font-medium hover:bg-stage-deep"
                >
                  Stay <ArrowUpRight size={14} aria-hidden />
                </PartnerChoice>
              </div>
            ))}
          </div>
          {liveCities.length > 0 && <PartnerNote />}
        </section>

        {/* Journal + the Edit */}
        <section className="pt-16 md:pt-20 grid gap-10 lg:grid-cols-[2fr_1fr]">
          <div>
            <div className="flex items-end justify-between gap-4 pb-3 border-b border-ivory">
              <h2 className="font-serif text-4xl md:text-5xl leading-none">From the Journal</h2>
              <Link href="/journal" className="min-h-[44px] inline-flex items-center text-sm font-medium underline underline-offset-4 hover:text-gold shrink-0">
                All articles
              </Link>
            </div>
            <div className="grid sm:grid-cols-3 gap-6 pt-5">
              {articles.map((a) => (
                <Link key={a.slug} href={`/journal/${a.slug}`} data-reveal className="group">
                  <span className="eyebrow">{a.category}</span>
                  <span className="block mt-2 font-serif text-2xl leading-tight group-hover:text-gold transition-colors">{a.title}</span>
                  <span className="block mt-2 text-sm text-ivory/75 leading-relaxed">{a.dek}</span>
                </Link>
              ))}
            </div>
          </div>
          <div>
            <NewsletterCapture />
          </div>
        </section>
      </div>
    </main>
  )
}
