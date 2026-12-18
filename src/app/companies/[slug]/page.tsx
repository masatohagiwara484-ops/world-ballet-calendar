import { notFound } from 'next/navigation'
import Link from 'next/link'
import type { Metadata } from 'next'
import { getCompanies, getCompanyBySlug, getPerformances } from '@/lib/data'
import { formatCheckDate, latestCheck, oldestCheck } from '@/lib/freshness'
import { typeLabel } from '@/components/shared/design'
import PerformanceRow, { PerformanceList } from '@/components/shared/PerformanceRow'
import { todayISO } from '@/lib/dates'
import FollowButton from '@/components/audience/FollowButton'
import VenueMapLoader from '@/components/map/VenueMapLoader'
import type { Company, PerformanceWithCompany } from '@/lib/types'

export const revalidate = 3600
// Companies discovered via ingestion (not in the build-time static params) must
// render on-demand instead of 404ing until the next full rebuild.
export const dynamicParams = true

interface Props {
  params: { slug: string }
}

export async function generateStaticParams() {
  const companies = await getCompanies()
  return companies.map((c) => ({ slug: c.slug }))
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const company = await getCompanyBySlug(params.slug)
  if (!company) return {}
  const desc =
    company.description_short ??
    `${company.name} — ${typeLabel(company.type)} in ${company.city}, ${company.country}.`
  return {
    title: company.name,
    description: desc,
    openGraph: { title: company.name, description: desc },
  }
}

function buildJsonLd(
  company: Company,
  performances: PerformanceWithCompany[]
): Record<string, unknown>[] {
  const group: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'PerformingGroup',
    name: company.name,
    address: {
      '@type': 'PostalAddress',
      addressLocality: company.city,
      addressCountry: company.country,
    },
  }
  if (company.founded_year) group.foundingDate = String(company.founded_year)
  if (company.website) group.url = company.website
  if (company.description ?? company.description_short)
    group.description = company.description ?? company.description_short

  const events = performances.map((p) => {
    const event: Record<string, unknown> = {
      '@context': 'https://schema.org',
      '@type': 'TheaterEvent',
      name: p.title,
      startDate: p.start_date,
      endDate: p.end_date,
      performer: { '@type': 'PerformingGroup', name: company.name },
    }
    if (p.venue) event.location = { '@type': 'Place', name: p.venue }
    const ticket = p.affiliate_url ?? p.ticket_url
    if (ticket)
      event.offers = {
        '@type': 'Offer',
        url: ticket,
        availability: 'https://schema.org/InStock',
      }
    return event
  })

  return [group, ...events]
}

export default async function CompanyPage({ params }: Props) {
  const company = await getCompanyBySlug(params.slug)
  if (!company) notFound()

  // Runs still to come — a finished show is not something a reader can book.
  const performances = (await getPerformances({ company_slug: company.slug })).filter(
    (p) => p.end_date >= todayISO()
  )
  // Every run checked since the oldest check; else only the latest is claimable.
  const allSince = oldestCheck(performances)
  const latest = latestCheck(performances)
  const jsonLd = buildJsonLd(company, performances)
  const heritage = company.founded_year ? 2026 - company.founded_year : null

  return (
    <main className="min-h-screen">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />

      {/* Hero — paper, closed by an ink rule (the programme look) */}
      <section className="relative pt-28 md:pt-32 pb-12 px-4 md:px-8 border-b border-ivory">

        <div className="relative max-w-5xl mx-auto">
          <p className="eyebrow mb-4">
            {typeLabel(company.type)} · {company.country}
          </p>
          {/* Extra line-height + padding so gold-clip descenders (e.g. "Royal") never cut. */}
          <h1 className="font-serif text-6xl md:text-8xl text-ivory leading-[0.98]">
            {company.name}
          </h1>
          {company.name_local && company.name_local !== company.name && (
            <p className="mt-3 text-ivory/70 text-2xl font-light">
              {company.name_local}
            </p>
          )}

          <div className="mt-8 flex flex-wrap items-center gap-x-8 gap-y-2 text-ivory/80 text-lg">
            <span>{company.city}</span>
            {company.venue && <span>{company.venue}</span>}
            {company.founded_year && <span>Founded {company.founded_year}</span>}
            {heritage && heritage > 0 && (
              <span className="text-gold-deep">{heritage}+ years of heritage</span>
            )}
          </div>

          {(company.website || company.instagram) && (
            <div className="mt-8 flex flex-wrap gap-3">
              {company.website && (
                <a
                  href={company.website}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-6 py-3 rounded-full bg-white/70 border border-ivory/15 text-ivory text-[11px] tracking-[0.2em] uppercase hover:border-gold/50 hover:text-gold-deep transition-all"
                >
                  Official site
                </a>
              )}
              {company.instagram && (
                <a
                  href={`https://instagram.com/${company.instagram.replace(/^@/, '')}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-6 py-3 rounded-full bg-white/70 border border-ivory/15 text-ivory text-[11px] tracking-[0.2em] uppercase hover:border-gold/50 hover:text-gold-deep transition-colors"
                >
                  Instagram
                </a>
              )}
            </div>
          )}
        </div>
      </section>

      {/* Season */}
      <section className="pt-12 md:pt-16 pb-8 px-4 md:px-8">
        <div className="max-w-7xl mx-auto">
          <div className="flex flex-wrap items-end justify-between gap-4 mb-5">
            <div>
              <p className="eyebrow mb-2">Programme · still to come</p>
              <h2 className="font-serif text-4xl md:text-5xl leading-none">2026–27 season</h2>
            </div>
            <div className="flex items-center gap-5">
              <span className="text-ivory/75 text-sm">
                {performances.length} {performances.length === 1 ? 'production' : 'productions'}
              </span>
              <Link
                href={`/search?company=${company.slug}`}
                className="min-h-[44px] inline-flex items-center text-sm font-medium underline underline-offset-4 hover:text-gold"
              >
                Search all
              </Link>
            </div>
          </div>

          {(allSince || latest) && (
            <p className="mb-4 text-sm text-ivory/75">
              {allSince
                ? <>Every run checked against {company.name}&rsquo;s official site since {formatCheckDate(allSince)}</>
                : <>Latest check against {company.name}&rsquo;s official site · {formatCheckDate(latest!)}</>}
            </p>
          )}

          <div className="mb-6">
            <FollowButton entityType="company" entitySlug={company.slug} entityLabel={company.name} />
          </div>

          {performances.length > 0 ? (
            <PerformanceList>
              {performances.map((p) => (
                <PerformanceRow key={p.id} performance={p} hideCompany />
              ))}
            </PerformanceList>
          ) : (
            <div className="glass-panel py-20 text-center">
              <p className="text-ivory/40 text-xs tracking-[0.3em] uppercase mb-3">
                Season to be announced
              </p>
              <p className="text-ivory/62 text-sm">
                This company&rsquo;s 2026–27 programme will appear here soon.
              </p>
            </div>
          )}
        </div>
      </section>
      {/* Description */}
      {(company.description || company.description_short) && (
        <section className="py-12 md:py-16 px-4 md:px-8 border-t border-ivory">
          <div className="max-w-7xl mx-auto grid gap-6 lg:grid-cols-[1fr_2fr]">
            <h2 className="font-serif text-4xl md:text-5xl leading-none">About the company</h2>
            <p className="font-serif text-xl md:text-2xl text-ivory/85 leading-relaxed whitespace-pre-line">
              {company.description ?? company.description_short}
            </p>
          </div>
        </section>
      )}

      {/* Key facts strip */}
      {(company.founded_year || company.venue || company.city || company.country) && (
        <section className="py-10 px-4 md:px-8 border-t border-[rgba(25,23,20,0.16)]">
          <div className="max-w-7xl mx-auto">
            <dl className="grid grid-cols-2 sm:grid-cols-4 gap-y-8 gap-x-8">
              {company.founded_year && (
                <div>
                  <dt className="text-xs font-semibold tracking-[0.12em] uppercase text-ivory/70 mb-1.5">Founded</dt>
                  <dd className="font-serif text-3xl text-ivory">{company.founded_year}</dd>
                </div>
              )}
              {company.venue && (
                <div>
                  <dt className="text-xs font-semibold tracking-[0.12em] uppercase text-ivory/70 mb-1.5">Venue</dt>
                  <dd className="text-ivory text-lg leading-snug">{company.venue}</dd>
                </div>
              )}
              <div>
                <dt className="text-xs font-semibold tracking-[0.12em] uppercase text-ivory/70 mb-1.5">City</dt>
                <dd className="text-ivory text-lg">{company.city}</dd>
              </div>
              <div>
                <dt className="text-xs font-semibold tracking-[0.12em] uppercase text-ivory/70 mb-1.5">Country</dt>
                <dd className="text-ivory text-lg">{company.country}</dd>
              </div>
            </dl>
          </div>
        </section>
      )}

      {/* Where to find it — the venue on the map, the entry to "plan the trip" */}
      {Number.isFinite(company.lat) && Number.isFinite(company.lng) && (
        <section className="py-12 md:py-16 px-4 md:px-8 border-t border-[rgba(25,23,20,0.16)]">
          <div className="max-w-7xl mx-auto">
            <p className="eyebrow mb-5">
              On the map
            </p>
            <VenueMapLoader
              venues={[
                {
                  slug: company.slug,
                  name: company.name,
                  city: company.city,
                  country: company.country,
                  venue: company.venue,
                  lat: company.lat,
                  lng: company.lng,
                },
              ]}
              single
              className="h-[320px] w-full glass-panel"
            />
          </div>
        </section>
      )}

    </main>
  )
}
