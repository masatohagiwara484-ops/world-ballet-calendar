import type { Metadata } from 'next'
import { getPerformances } from '@/lib/data'
import { todayISO } from '@/lib/dates'
import { CITY_REGIONS, type CityRegion } from '@/lib/geo'
import { prepareRuns, type KindFilter } from '@/lib/season'
import { slimRun } from '@/lib/day-calendar'
import DayCalendar from '@/components/calendar/DayCalendar'

export const revalidate = 3600

export const metadata: Metadata = {
  title: 'Calendar — ballet & opera, day by day',
  description:
    'Pick a day or a run of days and see every performance the houses have confirmed — time, house and tickets — with what else is running around them.',
  alternates: { canonical: '/calendar/days' },
}

type SP = Record<string, string | undefined>
const ISO = /^\d{4}-\d{2}-\d{2}$/

/**
 * The calendar as a page — the drawer's shareable, bookmarkable twin
 * (`?from=&to=&kind=&region=&city=`). Same component, laid out in the page.
 */
export default async function CalendarDaysPage({ searchParams }: { searchParams: SP }) {
  const today = todayISO()
  const rows = await getPerformances({ start_date: today })
  const runs = prepareRuns(rows, today).map(slimRun)

  const kind: KindFilter = searchParams.kind === 'ballet' || searchParams.kind === 'opera' ? searchParams.kind : 'all'
  const region = (CITY_REGIONS as string[]).includes(searchParams.region ?? '') ? (searchParams.region as CityRegion) : ''
  const city = runs.some((r) => r.company.city === searchParams.city) ? searchParams.city! : ''
  const from = ISO.test(searchParams.from ?? '') ? searchParams.from : undefined
  const to = ISO.test(searchParams.to ?? '') ? searchParams.to : undefined

  return (
    <main className="min-h-screen pt-24 md:pt-28 pb-24 px-4 md:px-8">
      <div className="max-w-7xl mx-auto">
        <header className="pb-6">
          <p className="text-[11px] font-semibold tracking-[0.12em] uppercase text-gold">What&rsquo;s on</p>
          <h1 className="mt-2 font-serif text-5xl md:text-7xl leading-[1] text-ivory">Day by day</h1>
          <p className="mt-3 font-serif italic text-lg md:text-xl text-ivory/75 max-w-2xl">
            Choose a day, or drag across several. A dot means the house has confirmed a performance.
          </p>
        </header>
        <DayCalendar
          // A new address (shared link, back/forward) starts from its own selection.
          key={[from, to, kind, region, city].join('|')}
          runs={runs}
          today={today}
          variant="page"
          initial={{ from, to, kind, region, city }}
        />
      </div>
    </main>
  )
}
