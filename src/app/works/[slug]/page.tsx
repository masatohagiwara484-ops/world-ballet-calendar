import GuideNotes from '@/components/shared/GuideNotes'
import { workGuides } from '@/data/guides'
import { notFound } from 'next/navigation'
import Link from 'next/link'
import type { Metadata } from 'next'
import { ArrowLeft } from 'lucide-react'
import { buildGraph, buildGraphAsync } from '@/lib/graph'
import { searchAsync } from '@/lib/search'
import PerformanceRow, { PerformanceList } from '@/components/shared/PerformanceRow'
import { todayISO } from '@/lib/dates'
import FollowButton from '@/components/audience/FollowButton'
import type { SearchResultItem } from '@/lib/types'

export const revalidate = 3600
export const dynamicParams = true

interface Props {
  params: { slug: string }
}

/** Human-readable kind label, handles 'concert'. */
function kindLabel(kind: string): string {
  if (kind === 'ballet') return 'Ballet'
  if (kind === 'opera') return 'Opera'
  return kind.charAt(0).toUpperCase() + kind.slice(1)
}

export async function generateStaticParams() {
  const { works } = buildGraph()
  return works.map((w) => ({ slug: w.slug }))
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { workBySlug } = await buildGraphAsync()
  const work = workBySlug.get(params.slug)
  if (!work) return {}

  const title = `${work.title} — where to see it worldwide`
  const description = `Find every performance of ${work.title} (${kindLabel(work.kind)}) worldwide — companies, dates, venues and tickets, all in one place.`
  return {
    title,
    description,
    openGraph: { title, description },
    twitter: { card: 'summary', title, description },
  }
}

export default async function WorkPage({ params }: Props) {
  const { workBySlug, personBySlug } = await buildGraphAsync()
  const work = workBySlug.get(params.slug)
  if (!work) notFound()

  // Resolve composer name if present
  const composer = work.composer_id
    ? [...personBySlug.values()].find((p) => p.id === work.composer_id) ?? null
    : null

  // Fetch every performance of this work
  const { items, total } = await searchAsync({ work_slug: params.slug, start_date: todayISO(), page_size: 200 })

  // Group by year for visual organisation
  const byYear = new Map<string, SearchResultItem[]>()
  for (const item of items) {
    const year = item.start_date.slice(0, 4)
    const group = byYear.get(year) ?? []
    group.push(item)
    byYear.set(year, group)
  }
  const years = [...byYear.keys()].sort()


  // JSON-LD
  const jsonLd: Record<string, unknown>[] = [
    {
      '@context': 'https://schema.org',
      '@type': 'CreativeWork',
      name: work.title,
      ...(work.title_original ? { alternateName: work.title_original } : {}),
      ...(composer ? { author: { '@type': 'Person', name: composer.name } } : {}),
      genre: kindLabel(work.kind),
    },
    {
      '@context': 'https://schema.org',
      '@type': 'ItemList',
      name: `${work.title} — worldwide performances`,
      numberOfItems: total,
      itemListElement: items.slice(0, 50).map((item, idx) => {
        const event: Record<string, unknown> = {
          '@type': 'TheaterEvent',
          position: idx + 1,
          name: item.title,
          startDate: item.start_date,
          endDate: item.end_date,
          performer: { '@type': 'PerformingGroup', name: item.company.name },
        }
        const venue = item.venue ?? item.company.venue
        if (venue) event.location = { '@type': 'Place', name: venue }
        const ticket = item.affiliate_url ?? item.ticket_url
        if (ticket)
          event.offers = {
            '@type': 'Offer',
            url: ticket,
            availability: 'https://schema.org/InStock',
          }
        return event
      }),
    },
  ]

  return (
    <main className="min-h-screen">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />

      {/* Gradient hero */}
      <section
        className="relative pt-36 pb-24 px-6 md:px-10 overflow-hidden"
        style={{ background: "var(--surface-base)", borderBottom: "1px solid var(--ink)" }}
      >
        {/* Gold aura */}

        <div className="relative max-w-5xl mx-auto">
          <Link
            href="/search"
            className="inline-flex items-center gap-1.5 text-gold text-sm font-medium tracking-normal normal-case uppercase hover:text-gold-bright transition-colors mb-6"
          >
            <ArrowLeft size={14} />
            All works
          </Link>

          <p className="text-gold text-[11px] tracking-[0.4em] uppercase mb-5">
            {kindLabel(work.kind)}
            {composer && (
              <span className="text-ivory/70">
                {' '}·{' '}
                <Link
                  href={`/people/${composer.slug}`}
                  className="hover:text-gold transition-colors"
                >
                  {composer.name}
                </Link>
              </span>
            )}
          </p>

          <h1 className="font-serif text-5xl md:text-7xl text-ivory leading-[1.05]">
            {work.title}
          </h1>
          {work.title_original && work.title_original !== work.title && (
            <p className="mt-3 text-ivory/70 text-lg font-light italic">
              {work.title_original}
            </p>
          )}

          <div className="mt-10 flex items-center gap-6">
            <span className="text-ivory/70 text-sm">
              {total === 0
                ? 'Not on stage anywhere we follow right now'
                : `${total} ${total === 1 ? 'production' : 'productions'} worldwide`}
            </span>
          </div>
        </div>
      </section>

      {workGuides[params.slug] && (
        <div className="pt-14 md:pt-20 px-6 md:px-10">
          <div className="max-w-5xl mx-auto">
            <GuideNotes note={workGuides[params.slug]} />
          </div>
        </div>
      )}

      {/* Performance list */}
      <section className="py-20 md:py-28 px-6 md:px-10">
        <div className="max-w-5xl mx-auto">
          <div className="mb-10 flex flex-col sm:flex-row sm:items-end sm:justify-between gap-6">
            <div>
              <p className="text-gold-deep text-[11px] tracking-[0.4em] uppercase mb-2">
                Where to see it
              </p>
              <h2 className="font-serif text-3xl md:text-4xl text-ivory">
                Worldwide productions
              </h2>
            </div>
            <FollowButton entityType="work" entitySlug={params.slug} entityLabel={work.title} />
          </div>

          {total === 0 ? (
            <div className="glass-panel py-20 text-center">
              <p className="text-ivory/40 text-xs tracking-[0.3em] uppercase mb-3">
                No productions listed yet
              </p>
              <p className="text-ivory/55 text-sm">
                Check back soon — this work&rsquo;s upcoming productions will appear here.
              </p>
            </div>
          ) : (
            <div className="space-y-12">
              {years.map((year) => (
                <div key={year}>
                  <h3 className="font-serif text-xl text-ivory/50 mb-4 border-b border-ivory/[0.08] pb-3">
                    {year}
                  </h3>
                  <PerformanceList>
                    {byYear.get(year)!.map((item) => (
                      <PerformanceRow key={item.id} performance={item} showCredits />
                    ))}
                  </PerformanceList>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>
    </main>
  )
}
