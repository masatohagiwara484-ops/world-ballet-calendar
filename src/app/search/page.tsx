import Link from 'next/link'
import { Suspense } from 'react'
import type { Metadata } from 'next'
import { searchAsync } from '@/lib/search'
import type { SearchFilters, SearchSort, WorkKind } from '@/lib/types'
import SearchBox from '@/components/search/SearchBox'
import PerformanceRow, { PerformanceList } from '@/components/shared/PerformanceRow'
import FilterRail from '@/components/search/FilterRail'
import ActiveFilters from '@/components/search/ActiveFilters'
import Pagination from '@/components/search/Pagination'
import SortControl from '@/components/search/SortControl'

export const dynamic = 'force-dynamic'

/* eslint-disable @typescript-eslint/no-explicit-any */
type PageProps = { searchParams: Record<string, string | string[] | undefined> }

function str(v: string | string[] | undefined): string | undefined {
  if (!v) return undefined
  return Array.isArray(v) ? v[0] : v
}

function num(v: string | string[] | undefined): number | undefined {
  const s = str(v)
  if (!s) return undefined
  const n = Number(s)
  return isNaN(n) ? undefined : n
}

function parseFilters(params: Record<string, string | string[] | undefined>): SearchFilters {
  return {
    q: str(params.q),
    kind: str(params.kind) as WorkKind | undefined,
    country: str(params.country),
    city: str(params.city),
    company_slug: str(params.company),
    person_slug: str(params.person),
    choreographer_slug: str(params.choreographer),
    composer_slug: str(params.composer),
    work_slug: str(params.work),
    start_date: str(params.start),
    end_date: str(params.end),
    price_min: num(params.price_min),
    price_max: num(params.price_max),
    sort: (str(params.sort) as SearchSort | undefined) ?? 'date',
    page: num(params.page) ?? 1,
    page_size: 24,
  }
}

export async function generateMetadata({ searchParams }: PageProps): Promise<Metadata> {
  const filters = parseFilters(searchParams)
  const q = filters.q
  const work = str(searchParams.work)

  let title: string
  let description: string

  if (work) {
    title = `${work.replace(/-/g, ' ')} — every performance worldwide`
    description = `Discover every performance of ${work.replace(/-/g, ' ')} on première.`
  } else if (q) {
    title = `"${q}"`
    description = `Search results for "${q}" — find ballet and opera performances worldwide.`
  } else if (filters.kind) {
    const kindName = filters.kind.charAt(0).toUpperCase() + filters.kind.slice(1)
    title = `${kindName} performances worldwide`
    description = `Browse ${kindName} performances around the world on première.`
  } else {
    title = "Search the world's ballet & opera"
    description = 'Find any ballet or opera performance in the world. Filter by company, city, artist, date, and more.'
  }

  return {
    title,
    description,
    openGraph: { title, description },
  }
}

/** Thin Suspense wrappers so useSearchParams() compiles without errors in build. */
function SortControlSuspense({ sort }: { sort: SearchSort | undefined }) {
  return (
    <Suspense fallback={<div className="h-8" />}>
      <SortControl current={sort ?? 'date'} />
    </Suspense>
  )
}

function ActiveFiltersSuspense({ filters }: { filters: SearchFilters }) {
  return (
    <Suspense fallback={null}>
      <ActiveFilters filters={filters} />
    </Suspense>
  )
}

function FilterRailSuspense({ facets, filters }: Parameters<typeof FilterRail>[0]) {
  return (
    <Suspense fallback={<div className="w-72 h-96 glass-panel animate-pulse" />}>
      <FilterRail facets={facets} filters={filters} />
    </Suspense>
  )
}

function PaginationSuspense(props: Parameters<typeof Pagination>[0]) {
  return (
    <Suspense fallback={null}>
      <Pagination {...props} />
    </Suspense>
  )
}

export default async function SearchPage({ searchParams }: PageProps) {
  const filters = parseFilters(searchParams)
  // Must use the LIVE (Supabase-backed) search: the static graph is built from
  // src/data/performances.ts, which is intentionally empty now that real data
  // lives in Supabase. Using the sync search() here was the bug that made the
  // search page always show "no performances" while the calendar (live) worked.
  // Default to what can still be seen: without an explicit start date, ended
  // runs are left out. (Date sort otherwise opened the page on last June.)
  const today = new Date().toISOString().slice(0, 10)
  const result = await searchAsync({ ...filters, start_date: filters.start_date ?? today })

  const q = filters.q

  // Build a descriptive heading
  let heading = 'Every performance, worldwide'
  if (q) heading = `Results for "${q}"`
  else if (filters.work_slug) heading = filters.work_slug.replace(/-/g, ' ')
  else if (filters.kind) heading = `${filters.kind.charAt(0).toUpperCase() + filters.kind.slice(1)} worldwide`
  else if (filters.city) heading = `In ${filters.city}`
  else if (filters.country) heading = `In ${filters.country}`

  return (
    <main className="min-h-screen pt-28 pb-20 px-6 md:px-10">
      <div className="max-w-7xl mx-auto">
        {/* Page header */}
        <div className="mb-8">
          <p className="text-gold text-[11px] tracking-[0.4em] uppercase mb-3">
            Search
          </p>
          <h1 className="font-serif text-4xl md:text-5xl text-gradient-gold mb-6 leading-tight">
            {heading}
          </h1>
          <Suspense fallback={<div className="h-14 glass-panel animate-pulse rounded-glass" />}>
            <SearchBox initialQuery={q} />
          </Suspense>
          {/* Explore — browse instead of typing (the phone's Search tab lands here) */}
          <nav aria-label="Explore" className="mt-4 grid grid-cols-3 border-t border-b border-ivory">
            {[
              ['/cities', 'Cities'],
              ['/companies', 'Companies'],
              ['/map', 'Map'],
            ].map(([href, label], i) => (
              <Link
                key={href}
                href={href}
                className={`min-h-[52px] flex items-center justify-center gap-1.5 font-serif text-xl hover:text-gold transition-colors ${i > 0 ? 'border-l border-[rgba(25,23,20,0.16)]' : ''}`}
              >
                {label}
              </Link>
            ))}
          </nav>
        </div>

        {/* Results count + Sort */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-5">
          <p className="text-ivory/60 text-sm">
            <span className="text-ivory font-medium">{result.total}</span>
            {' '}performance{result.total !== 1 ? 's' : ''}
            {q ? ` matching "${q}"` : ''}
          </p>
          <SortControlSuspense sort={filters.sort} />
        </div>

        {/* Active filter chips */}
        <ActiveFiltersSuspense filters={filters} />

        {/* Two-column layout */}
        <div className="flex flex-col lg:flex-row lg:gap-7 lg:items-start">
          {/* Filter rail */}
          <FilterRailSuspense facets={result.facets} filters={filters} />

          {/* Results column */}
          <div className="flex-1 min-w-0 w-full">
            {result.items.length > 0 ? (
              <PerformanceList>
                {result.items.map((item) => (
                  <PerformanceRow key={item.id} performance={item} />
                ))}
              </PerformanceList>
            ) : (
              <div className="glass-panel p-16 text-center">
                <p className="font-serif text-2xl text-ivory/60 mb-3">No performances found</p>
                <p className="text-ivory/50 text-sm">
                  No performances match — try widening your filters.
                </p>
              </div>
            )}

            <PaginationSuspense
              page={result.page}
              pageSize={result.page_size}
              total={result.total}
            />
          </div>
        </div>
      </div>
    </main>
  )
}
