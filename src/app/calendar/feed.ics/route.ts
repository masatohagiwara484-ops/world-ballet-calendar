/**
 * GET /calendar/feed.ics — the subscribable season calendar.
 *
 * Subscribe once (webcal://…/calendar/feed.ics) and every opening and last
 * night of the published season lands in the reader's own calendar, refreshed
 * by their calendar app. Optional filters: ?kind=ballet|opera, ?city=<slug>.
 * Only published runs (the data layer's review gate) are ever emitted.
 */
import { getPerformances } from '@/lib/data'
import { icsFeed, type FeedEntry } from '@/lib/calendar'
import { formatNight } from '@/components/shared/format'
import { nightsOf, nightTime, NIGHTS_TBC_LONG } from '@/lib/nights'
import { citySlug } from '@/lib/cities'
import { addDaysISO, todayISO } from '@/lib/dates'
import { prepareRuns } from '@/lib/season'
import { SITE_URL } from '@/lib/site'

export const revalidate = 3600

export async function GET(req: Request) {
  const params = new URL(req.url).searchParams
  const kindParam = params.get('kind')
  const kind = kindParam === 'ballet' || kindParam === 'opera' ? kindParam : 'all'
  const city = params.get('city')
  // Keep a month of history so a just-closed run does not vanish mid-week.
  const since = addDaysISO(todayISO(), -30)
  const runs = prepareRuns(await getPerformances({ start_date: since }), since, { kind }).filter(
    (r) => !city || citySlug(r.company.city) === city
  )

  const entries: FeedEntry[] = []
  for (const r of runs) {
    const who = r.company.name
    const location = [r.venue ?? r.company.venue, r.company.city, r.company.country].filter(Boolean).join(', ')
    const url = `${SITE_URL}/performances/${r.id}`
    // The nights themselves when published; otherwise say plainly that the run
    // is not a show every night.
    const nights = nightsOf(r)
    const description = nights
      ? `${nights.length} ${nights.length === 1 ? 'performance' : 'performances'}: ` +
        nights.map((n) => `${formatNight(n.date)}${nightTime(n) ? ` ${nightTime(n)}` : ''}`).join(', ')
      : NIGHTS_TBC_LONG
    if (r.start_date === r.end_date) {
      entries.push({ uid: `${r.id}-night`, date: r.start_date, summary: `One night: ${r.title} — ${who}`, location, url, description })
      continue
    }
    entries.push({ uid: `${r.id}-opens`, date: r.start_date, summary: `Opens: ${r.title} — ${who}`, location, url, description })
    entries.push({ uid: `${r.id}-closes`, date: r.end_date, summary: `Last night: ${r.title} — ${who}`, location, url, description })
  }

  const name = ['première', kind === 'all' ? 'ballet & opera' : kind, city ? `· ${runs[0]?.company.city ?? city}` : ''].filter(Boolean).join(' ')
  return new Response(icsFeed(name, entries), {
    headers: {
      'Content-Type': 'text/calendar; charset=utf-8',
      'Content-Disposition': 'inline; filename="premiere-season.ics"',
      'Cache-Control': 'public, s-maxage=3600, stale-while-revalidate=86400',
    },
  })
}
