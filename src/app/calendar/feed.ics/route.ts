/**
 * GET /calendar/feed.ics — the subscribable season calendar.
 *
 * Subscribe once (webcal://…/calendar/feed.ics) and every opening and last
 * night of the published season lands in the reader's own calendar, refreshed
 * by their calendar app. Optional filters: ?kind=ballet|opera, ?city=<slug>.
 * `?nights=1` gives one event per published night instead (timed, in the
 * house's own time zone). Only published runs and approved nights are emitted.
 *
 * A run whose nights are published opens on its first real night and closes on
 * its last, each timed when the curtain is known; a run without nights keeps
 * its all-day boundaries and says plainly that it is not a show every night.
 */
import { getPerformances } from '@/lib/data'
import { icsFeed, type FeedEntry } from '@/lib/calendar'
import { formatNight } from '@/components/shared/format'
import { nightsOf, nightTime, NIGHTS_TBC_LONG } from '@/lib/nights'
import { citySlug } from '@/lib/cities'
import { timezoneOf } from '@/lib/geo'
import { addDaysISO, todayISO } from '@/lib/dates'
import { prepareRuns } from '@/lib/season'
import { SITE_URL } from '@/lib/site'
import type { PerformanceNight } from '@/lib/types'

export const revalidate = 3600

const castLine = (n: PerformanceNight) =>
  n.cast?.length ? `Cast: ${n.cast.map((c) => (c.role ? `${c.name} (${c.role})` : c.name)).join(', ')}` : ''

export async function GET(req: Request) {
  const params = new URL(req.url).searchParams
  const kindParam = params.get('kind')
  const kind = kindParam === 'ballet' || kindParam === 'opera' ? kindParam : 'all'
  const city = params.get('city')
  const perNight = params.get('nights') === '1'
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
    const tz = timezoneOf(r.company.city, r.company.country_code)
    const nights = nightsOf(r)
    const timed = (n: PerformanceNight | undefined) =>
      n && nightTime(n) ? { time: nightTime(n)!, tz } : {}
    const curtain = (n: PerformanceNight | undefined) =>
      n && nightTime(n) ? `Curtain ${nightTime(n)} (${r.company.city} time).` : ''

    if (nights && nights.length === 0) continue // every night cancelled

    if (perNight && nights) {
      for (const n of nights) {
        entries.push({
          uid: `${r.id}-${n.date}-${(nightTime(n) ?? 'day').replace(':', '')}`,
          date: n.date,
          summary: `${r.title} — ${who}${n.status === 'sold_out' ? ' (sold out)' : ''}`,
          location: n.venue ? `${n.venue}, ${r.company.city}` : location,
          url: n.ticket_url && /^https?:\/\//i.test(n.ticket_url) ? n.ticket_url : url,
          description: [curtain(n), castLine(n), n.note ?? '', url].filter(Boolean).join('\n'),
          ...timed(n),
        })
      }
      continue
    }

    // The nights themselves when published; otherwise say plainly that the run
    // is not a show every night.
    const description = nights
      ? `${nights.length} ${nights.length === 1 ? 'performance' : 'performances'}: ` +
        nights.map((n) => `${formatNight(n.date)}${nightTime(n) ? ` ${nightTime(n)}` : ''}`).join(', ')
      : NIGHTS_TBC_LONG
    const first = nights?.[0]
    const last = nights?.[nights.length - 1]
    const start = first?.date ?? r.start_date
    const end = last?.date ?? r.end_date
    if (nights ? nights.length === 1 : start === end) {
      entries.push({ uid: `${r.id}-night`, date: start, summary: `One night: ${r.title} — ${who}`, location, url, description, ...timed(first) })
      continue
    }
    entries.push({ uid: `${r.id}-opens`, date: start, summary: `Opens: ${r.title} — ${who}`, location, url, description, ...timed(first) })
    entries.push({ uid: `${r.id}-closes`, date: end, summary: `Last night: ${r.title} — ${who}`, location, url, description, ...timed(last) })
  }

  const name = [
    'première',
    kind === 'all' ? 'ballet & opera' : kind,
    perNight ? 'every performance' : '',
    city ? `· ${runs[0]?.company.city ?? city}` : '',
  ]
    .filter(Boolean)
    .join(' ')
  return new Response(icsFeed(name, entries), {
    headers: {
      'Content-Type': 'text/calendar; charset=utf-8',
      'Content-Disposition': 'inline; filename="premiere-season.ics"',
      'Cache-Control': 'public, s-maxage=3600, stale-while-revalidate=86400',
    },
  })
}
