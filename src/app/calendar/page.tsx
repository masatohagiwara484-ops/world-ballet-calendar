import type { Metadata } from 'next'
import Link from 'next/link'
import { permanentRedirect } from 'next/navigation'
import clsx from 'clsx'
import { CalendarPlus } from 'lucide-react'
import { getPerformances } from '@/lib/data'
import { CITY_REGIONS, type CityRegion } from '@/lib/geo'
import { addDaysISO, todayISO } from '@/lib/dates'
import { companiesOf, countriesOf, mondayOf, monthStart, prepareRuns, seasonEnd, type KindFilter } from '@/lib/season'
import { LedgerView, SubscribeCard } from '@/components/season/SeasonViews'
import { HeatmapView } from '@/components/season/Interactive'
import CompareBoard from '@/components/season/Compare'
import CountryFilter from '@/components/season/CountryFilter'
import type { CalendarParams } from '@/components/season/shared'
import type { Run } from '@/lib/season'

export const revalidate = 3600

export const metadata: Metadata = {
  title: 'Season Calendar',
  description:
    'The ballet and opera season at a glance — every run as a timeline, the openings and last nights, and the busiest weeks by city.',
  alternates: { canonical: '/calendar' },
}

const VIEWS = [
  { key: 'timeline', label: 'Timeline' },
  { key: 'openings', label: 'Openings' },
  { key: 'heatmap', label: 'Busiest weeks' },
] as const
type View = (typeof VIEWS)[number]['key']

const HEAD: Record<View, { eyebrow: string; title: string; lede: string }> = {
  timeline: { eyebrow: 'Season at a glance', title: 'Compare companies', lede: 'Choose the companies you follow and line their seasons up, month by month.' },
  openings: { eyebrow: 'The ledger', title: 'Openings & last nights', lede: 'Only the days something changes: a run begins, or after tonight it is gone.' },
  heatmap: { eyebrow: 'Where to be, and when', title: 'The busiest weeks', lede: 'The darker the square, the more you can see in a single stay.' },
}

type SP = Record<string, string | undefined>

export default async function CalendarPage({ searchParams }: { searchParams: SP }) {
  // Trips moved to its own page (a main tab); old links keep working.
  if (searchParams.view === 'trips') {
    const q = new URLSearchParams()
    for (const [k, v] of Object.entries(searchParams)) if (k !== 'view' && v) q.set(k, v)
    const s = q.toString()
    permanentRedirect(`/trip-planner${s ? `?${s}` : ''}`)
  }
  const view: View = (VIEWS.find((v) => v.key === searchParams.view)?.key ?? 'timeline') as View
  const kind: KindFilter = searchParams.kind === 'ballet' || searchParams.kind === 'opera' ? searchParams.kind : 'all'
  const region = (CITY_REGIONS as string[]).includes(searchParams.region ?? '') ? (searchParams.region as CityRegion) : null
  const today = todayISO()

  const rows = await getPerformances({ start_date: today })
  // Countries on offer follow the kind and region chosen; a country that has
  // nothing left in them (or a made-up code) falls back to every country.
  const inRegion = prepareRuns(rows, today, { kind, region })
  const countries = countriesOf(inRegion)
  const asked = (searchParams.country ?? '').toLowerCase()
  const country = countries.some((c) => c.code === asked) ? asked : ''
  // The comparison board keeps a company the reader chose whatever the region /
  // country filters say — those narrow only what is offered for adding.
  const pool = view === 'timeline' ? prepareRuns(rows, today, { kind }) : []
  const runs = country ? inRegion.filter((r) => r.company.country_code?.toLowerCase() === country) : inRegion

  // The client views (timeline, heatmap) get only the fields they render —
  // company profiles and long copy stay on the server.
  const slim = (r: Run): Run =>
    ({
      id: r.id,
      title: r.title,
      kind: r.kind,
      start_date: r.start_date,
      end_date: r.end_date,
      venue: r.venue,
      ticket_url: r.ticket_url,
      affiliate_url: r.affiliate_url,
      // Only what the views read from each night — cast and links stay server-side.
      nights: r.nights?.map((n) => ({ performance_id: n.performance_id, date: n.date, start_time: n.start_time, status: n.status })),
      company: {
        slug: r.company.slug,
        name: r.company.name,
        type: r.company.type,
        city: r.company.city,
        country: r.company.country,
        country_code: r.company.country_code,
        lat: r.company.lat,
        lng: r.company.lng,
        venue: r.company.venue,
        website: r.company.website,
      },
    }) as unknown as Run

  const params: CalendarParams = { view, kind, region: region ?? '', country, sel: searchParams }
  const head = HEAD[view]

  /** Same page, some params changed (selection params dropped unless given). */
  const href = (over: Partial<Record<'view' | 'kind' | 'region' | 'country', string>>) => {
    const q = new URLSearchParams()
    const v = over.view ?? view
    const k = over.kind ?? kind
    const r = over.region ?? region ?? ''
    // A new region starts from every country in it.
    const c = over.country ?? ('region' in over ? '' : country)
    if (v !== 'timeline') q.set('view', v)
    if (k !== 'all') q.set('kind', k)
    if (r) q.set('region', r)
    if (c) q.set('country', c)
    const s = q.toString()
    return `/calendar${s ? `?${s}` : ''}`
  }

  const chip = (on: boolean) =>
    clsx(
      'h-10 px-4 inline-flex items-center rounded-full text-sm whitespace-nowrap transition-colors',
      on ? 'bg-ivory text-stage' : 'border border-[rgba(25,23,20,0.3)] hover:border-ivory'
    )

  return (
    <main className="min-h-screen pt-24 md:pt-28 pb-24 px-4 md:px-8">
      <div className="max-w-7xl mx-auto">
        <header className="pb-6 border-b border-[rgba(25,23,20,0.16)] flex flex-col lg:flex-row lg:items-end lg:justify-between gap-6">
          <div>
            <p className="text-[11px] font-semibold tracking-[0.12em] uppercase text-gold">{head.eyebrow}</p>
            <h1 className="mt-2 font-serif text-5xl md:text-7xl leading-[1] text-ivory">{head.title}</h1>
            <p className="mt-3 font-serif italic text-lg md:text-xl text-ivory/75 max-w-2xl">{head.lede}</p>
          </div>
          <div className="flex flex-col items-start lg:items-end gap-3">
            <nav aria-label="Calendar views" className="max-w-full overflow-x-auto">
              <div className="inline-flex border border-ivory rounded-full overflow-hidden">
                {VIEWS.map((v, i) => (
                  <Link
                    key={v.key}
                    href={href({ view: v.key })}
                    scroll={false}
                    aria-current={view === v.key ? 'page' : undefined}
                    className={clsx(
                      'h-11 px-3 md:px-5 inline-flex items-center text-[13px] md:text-sm font-medium whitespace-nowrap transition-colors',
                      i > 0 && 'border-l border-ivory',
                      view === v.key ? 'bg-ivory text-stage' : 'hover:bg-stage-raised'
                    )}
                  >
                    {v.label}
                  </Link>
                ))}
              </div>
            </nav>
            <a href="#subscribe" className="inline-flex items-center gap-1.5 min-h-[40px] text-sm font-medium text-gold hover:underline">
              <CalendarPlus size={16} aria-hidden /> Subscribe in your calendar
            </a>
          </div>
        </header>

        {/* Filters shared by every view */}
        <div className="py-4 flex flex-wrap items-center gap-2">
          <div className="flex gap-2 overflow-x-auto max-w-full">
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
          <CountryFilter
            value={country}
            countries={countries}
            hrefFor={Object.fromEntries([['', href({ country: '' })], ...countries.map((c) => [c.code, href({ country: c.code })])])}
          />
        </div>

        <div key={`${view}-${kind}-${region ?? ''}-${country}`} className="motion-safe:animate-soft-in">
        {runs.length === 0 ? (
          <div className="border border-[rgba(25,23,20,0.16)] rounded-[6px] p-6 bg-stage-elevated">
            <p className="font-serif text-2xl">Nothing verified for this selection yet.</p>
            <p className="mt-2 text-ivory/75">
              We only list dates confirmed with the house.{' '}
              <Link href="/calendar" className="text-gold underline">
                Show everything
              </Link>
            </p>
          </div>
        ) : view === 'timeline' ? (
          <CompareBoard
            pool={pool.map(slim)}
            offered={companiesOf(runs)}
            today={today}
            from={monthStart(today)}
            to={seasonEnd(pool, monthStart(today))}
            params={params}
          />
        ) : view === 'openings' ? (
          <LedgerView runs={runs} today={today} to={addDaysISO(today, 28)} params={params} />
        ) : (
          <HeatmapView runs={runs.map(slim)} today={today} firstWeek={mondayOf(today)} params={params} />
        )}
        </div>

        {view !== 'openings' && (
          <div className="mt-12 max-w-xl">
            <SubscribeCard kind={kind} />
          </div>
        )}
      </div>
    </main>
  )
}
