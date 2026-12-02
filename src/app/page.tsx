import Link from 'next/link'
import { ArrowUpRight } from 'lucide-react'
import { getCompanies, getPerformances } from '@/lib/data'
import SearchHero from '@/components/home/SearchHero'
import CuratedRail from '@/components/home/CuratedRail'
import CompanyRow, { CompanyTableHead } from '@/components/shared/CompanyRow'
import PerformanceRow, { PerformanceList } from '@/components/shared/PerformanceRow'
import { getCompanyStats } from '@/lib/company-stats'
import NewsletterCapture from '@/components/audience/NewsletterCapture'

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

  const [companies, weekPerformances, featured, upcoming, stats] = await Promise.all([
    getCompanies(),
    getPerformances({ start_date: start, end_date: end }),
    getPerformances({ featured_only: true }),
    getPerformances({ start_date: start }),
    getCompanyStats(),
  ])

  // Prefer this-week runs; fall back to the earliest upcoming.
  let strip = weekPerformances
  if (strip.length === 0) strip = upcoming
  strip = strip.slice(0, 5)

  // Curated rail: the editor's hand-picks (is_featured) when they exist; otherwise
  // a curated fallback of the soonest upcoming runs, one per company for variety,
  // so the rail is never empty while real data exists but nothing is flagged yet.
  let curated = featured
  if (curated.length === 0) {
    const seen = new Set<string>()
    // "Opening soon" means a first night still ahead — not a run already playing.
    curated = upcoming.filter((p) => {
      if (p.start_date < start) return false
      if (seen.has(p.company_id)) return false
      seen.add(p.company_id)
      return true
    })
  }
  curated = curated.slice(0, 8)

  // Busiest houses first — the teaser should lead with seasons people can book.
  const teaser = [...companies]
    .sort((a, b) => (stats[b.slug]?.upcoming ?? 0) - (stats[a.slug]?.upcoming ?? 0))
    .slice(0, 6)

  return (
    <>
      <SearchHero />

      {/* Unmissable this season — the curated editorial rail (the moat).
          Featured picks first; otherwise a curated fallback of upcoming runs.
          Hidden entirely only when there is no performance data at all. */}
      <CuratedRail performances={curated} handPicked={featured.length > 0} />

      {/* This week on stage */}
      <section aria-labelledby="this-week" className="px-4 md:px-8 pt-16 md:pt-24">
        <div className="max-w-7xl mx-auto">
          <div className="flex items-end justify-between gap-4 mb-5">
            <div>
              <p className="eyebrow mb-2">On stage now</p>
              <h2 id="this-week" className="font-serif text-4xl md:text-5xl leading-none">This week on stage</h2>
            </div>
            <div className="flex gap-5 shrink-0">
              <Link href="/this-week" className="min-h-[44px] inline-flex items-center gap-1 text-sm font-medium underline underline-offset-4 hover:text-gold">
                Share this week
              </Link>
              <Link href="/calendar" className="hidden sm:inline-flex min-h-[44px] items-center gap-1 text-sm font-medium underline underline-offset-4 hover:text-gold">
                Full calendar <ArrowUpRight size={14} aria-hidden />
              </Link>
            </div>
          </div>
          {strip.length > 0 ? (
            <PerformanceList>
              {strip.map((p) => (
                <PerformanceRow key={p.id} performance={p} />
              ))}
            </PerformanceList>
          ) : (
            <p className="py-12 text-center text-ivory/75 border-t border-ivory">
              The new season is being announced. Check back soon.
            </p>
          )}
        </div>
      </section>

      {/* Companies teaser — the same rows as the directory */}
      <section aria-labelledby="companies-teaser" className="px-4 md:px-8 pt-16 md:pt-24">
        <div className="max-w-7xl mx-auto">
          <div className="flex items-end justify-between gap-4 mb-5">
            <div>
              <p className="eyebrow mb-2">Directory</p>
              <h2 id="companies-teaser" className="font-serif text-4xl md:text-5xl leading-none">The companies</h2>
            </div>
            <Link href="/companies" className="min-h-[44px] inline-flex items-center text-sm font-medium underline underline-offset-4 hover:text-gold shrink-0">
              All {companies.length} companies
            </Link>
          </div>
          <div className="border-t border-ivory">
            <CompanyTableHead />
            {teaser.map((company) => (
              <CompanyRow key={company.id} company={company} stats={stats[company.slug]} />
            ))}
          </div>
        </div>
      </section>

      {/* How it works */}
      <section
        aria-label="How it works"
        className="py-20 md:py-28 px-6 md:px-10"
      >
        <div className="max-w-6xl mx-auto">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {[
              {
                step: '01',
                title: 'Search by one word',
                body: 'Type a work, an artist, or a city — and see every matching performance we have verified.',
              },
              {
                step: '02',
                title: 'Filter the world',
                body: 'Narrow results by date, price, discipline, company, or choreographer across every major stage.',
              },
              {
                step: '03',
                title: 'Follow & never miss',
                body: 'Follow any work, artist, company or city and we’ll email you the moment new dates are announced.',
              },
            ].map((item) => (
              <div key={item.step} className="glass-card specular p-10">
                <p className="font-serif text-3xl text-gradient-gold mb-5">
                  {item.step}
                </p>
                <h3 className="font-serif text-xl text-ivory mb-3">
                  {item.title}
                </h3>
                <p className="text-ivory/62 text-sm leading-relaxed">
                  {item.body}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* The Première Edit — top-of-funnel email capture */}
      <section
        aria-label="Subscribe to The Première Edit"
        className="relative py-20 md:py-28 px-6 md:px-10 bg-stage-elevated"
        style={{
          backgroundImage:
            'radial-gradient(ellipse at 50% 100%, rgba(160,122,63,0.08) 0%, transparent 60%)',
        }}
      >
        <NewsletterCapture />
      </section>
    </>
  )
}
