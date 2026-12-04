import type { Metadata } from 'next'
import Link from 'next/link'
import clsx from 'clsx'
import { CalendarPlus } from 'lucide-react'
import { getPerformances } from '@/lib/data'
import { CITY_REGIONS, citySlug, regionOf, type CityRegion } from '@/lib/geo'
import { addDaysISO, todayISO } from '@/lib/dates'
import { addMonthsISO, mondayOf, monthStart, prepareRuns, type KindFilter } from '@/lib/season'
import { LedgerView, TripsView, SubscribeCard, tripQueryFrom } from '@/components/season/SeasonViews'
import TripPlanner, { type TripCityChoice } from '@/components/season/TripPlanner'
import { TimelineView, HeatmapView } from '@/components/season/Interactive'
import type { CalendarParams } from '@/components/season/shared'
import type { Run } from '@/lib/season'

export const revalidate = 3600

export const metadata: Metadata = {
  title: 'Season Calendar',
  description:
    'The ballet and opera season at a glance — every run as a timeline, the openings and last nights, the busiest weeks by city, and two-city trips whose runs line up.',
  alternates: { canonical: '/calendar' },
}

const VIEWS = [
  { key: 'timeline', label: 'Timeline' },
  { key: 'openings', label: 'Openings' },
  { key: 'heatmap', label: 'Busiest weeks' },
  { key: 'trips', label: 'Trips' },
] as const
type View = (typeof VIEWS)[number]['key']

const HEAD: Record<View, { eyebrow: string; title: string; lede: string }> = {
  timeline: { eyebrow: 'Season at a glance', title: 'Every run, one line', lede: 'Each bar is a run from its first to its last night — see what overlaps at a glance.' },
  openings: { eyebrow: 'The ledger', title: 'Openings & last nights', lede: 'Only the days something changes: a run begins, or after tonight it is gone.' },
  heatmap: { eyebrow: 'Where to be, and when', title: 'The busiest weeks', lede: 'The darker the square, the more you can see in a single stay.' },
  trips: { eyebrow: 'Plan a journey', title: 'Trips that line up', lede: 'Your dates, two or three neighbouring houses, and every booking in order — on one card.' },
}

type SP = Record<string, string | undefined>

export default async function CalendarPage({ searchParams }: { searchParams: SP }) {
  const view: View = (VIEWS.find((v) => v.key === searchParams.view)?.key ?? 'timeline') as View
  const kind: KindFilter = searchParams.kind === 'ballet' || searchParams.kind === 'opera' ? searchParams.kind : 'all'
  const region = (CITY_REGIONS as string[]).includes(searchParams.region ?? '') ? (searchParams.region as CityRegion) : null
  const today = todayISO()

  const rows = await getPerformances({ start_date: today })
  const runs = prepareRuns(rows, today, { kind, region })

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

  // Cities the trip planner can be asked to include, grouped by region.
  const tripCities: TripCityChoice[] = [...new Map(runs.map((r) => [r.company.city, r.company])).values()]
    .map((c) => ({ slug: citySlug(c.city), name: c.city, country: c.country, region: regionOf(c.country_code) }))
    .sort((a, b) => CITY_REGIONS.indexOf(a.region) - CITY_REGIONS.indexOf(b.region) || a.name.localeCompare(b.name))

  const params: CalendarParams = { view, kind, region: region ?? '', sel: searchParams }
  const head = HEAD[view]

  /** Same page, some params changed (selection params dropped unless given). */
  const href = (over: Partial<Record<'view' | 'kind' | 'region', string>>) => {
    const q = new URLSearchParams()
    const v = over.view ?? view
    const k = over.kind ?? kind
    const r = over.region ?? region ?? ''
    if (v !== 'timeline') q.set('view', v)
    if (k !== 'all') q.set('kind', k)
    if (r) q.set('region', r)
    // Changing a filter on Trips keeps the traveller's dates and choices.
    if (v === 'trips' && !over.view) for (const k of ['from', 'to', 'city', 'n', 'reach']) if (searchParams[k]) q.set(k, searchParams[k]!)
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
          <TimelineView runs={runs.map(slim)} today={today} from={monthStart(today)} to={addMonthsISO(today, 4)} params={params} />
        ) : view === 'openings' ? (
          <LedgerView runs={runs} today={today} to={addDaysISO(today, 28)} params={params} />
        ) : view === 'heatmap' ? (
          <HeatmapView runs={runs.map(slim)} today={today} firstWeek={mondayOf(today)} params={params} />
        ) : (
          <div id="trips" className="scroll-mt-28">
            <TripPlanner
              cities={tripCities}
              initial={tripQueryFrom(searchParams, today, kind).state}
              region={region ?? ''}
              today={today}
            />
            <TripsView runs={runs} today={today} params={params} more={searchParams.more === '1'} />
          </div>
        )}

        {view !== 'openings' && (
          <div className="mt-12 max-w-xl">
            <SubscribeCard kind={kind} />
          </div>
        )}
      </div>
    </main>
  )
}
