/**
 * Calendar export helpers — "Add to Calendar" for a performance run.
 *
 * Two outputs from one event shape:
 *   • icsContent()       — an RFC 5545 .ics file (Apple Calendar, Outlook, etc.)
 *   • googleCalendarUrl() — a prefilled Google Calendar event link
 *
 * Performances are date-only (we rarely know curtain times), so events are
 * emitted as ALL-DAY runs: DTEND / the Google end date is EXCLUSIVE (last day +
 * 1), which is how both ecosystems represent a multi-day all-day span.
 *
 * Why this matters for growth: a saved calendar entry is a standing, personal
 * reminder that pulls the visitor back when the run approaches — and the act of
 * saving is a low-friction reason to surface première in the user's own tools.
 */
import { addDaysISO } from './dates'

export interface CalendarEvent {
  /** Stable id for the run (used to build the iCal UID). */
  id: string
  title: string
  /** Company / presenter name, appended to the calendar summary. */
  company?: string
  /** ISO YYYY-MM-DD. */
  startDate: string
  /** ISO YYYY-MM-DD; defaults to startDate when absent (single-day run). */
  endDate?: string
  venue?: string
  city?: string
  country?: string
  /** Booking or detail URL, included in the description and URL fields. */
  url?: string
  /** Optional free-text blurb. */
  description?: string
}

/** "2026-10-13" → "20261013" (the date-only form both .ics and Google use). */
function compact(iso: string): string {
  return iso.replace(/-/g, '')
}

/** Add one day to an ISO date (all-day DTEND/Google end date is exclusive). */
function nextDay(iso: string): string {
  return addDaysISO(iso, 1)
}

/** Inclusive last day of the run (defaults to the start for single-day runs). */
function lastDay(ev: CalendarEvent): string {
  return ev.endDate && ev.endDate >= ev.startDate ? ev.endDate : ev.startDate
}

/** Human location line from venue / city / country. */
function locationLine(ev: CalendarEvent): string {
  return [ev.venue, ev.city, ev.country].filter(Boolean).join(', ')
}

/** Calendar summary: "Swan Lake — The Royal Ballet". */
function summary(ev: CalendarEvent): string {
  return ev.company ? `${ev.title} — ${ev.company}` : ev.title
}

/** Long description: blurb (if any) followed by the link. */
function details(ev: CalendarEvent): string {
  return [ev.description, ev.url].filter(Boolean).join('\n\n')
}

/** Escape a value for an iCal text field (RFC 5545 §3.3.11). */
function escapeICS(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n')
}

/** Fold a content line to 75 octets with CRLF + space continuation (RFC 5545). */
function fold(line: string): string {
  if (line.length <= 75) return line
  const parts: string[] = []
  let rest = line
  parts.push(rest.slice(0, 75))
  rest = rest.slice(75)
  while (rest.length > 74) {
    parts.push(' ' + rest.slice(0, 74))
    rest = rest.slice(74)
  }
  if (rest.length) parts.push(' ' + rest)
  return parts.join('\r\n')
}

/** Build a complete .ics document for a single performance run. */
export function icsContent(ev: CalendarEvent): string {
  const loc = locationLine(ev)
  const desc = details(ev)
  // A fixed DTSTAMP keeps re-downloads byte-identical (no spurious updates).
  const dtstamp = `${compact(ev.startDate)}T000000Z`

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//premiere//Ballet & Opera Calendar//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${escapeICS(ev.id)}@premiere`,
    `DTSTAMP:${dtstamp}`,
    `DTSTART;VALUE=DATE:${compact(ev.startDate)}`,
    `DTEND;VALUE=DATE:${compact(nextDay(lastDay(ev)))}`,
    `SUMMARY:${escapeICS(summary(ev))}`,
    ...(loc ? [`LOCATION:${escapeICS(loc)}`] : []),
    ...(desc ? [`DESCRIPTION:${escapeICS(desc)}`] : []),
    ...(ev.url ? [`URL:${escapeICS(ev.url)}`] : []),
    'TRANSP:TRANSPARENT',
    'END:VEVENT',
    'END:VCALENDAR',
  ]
  return lines.map(fold).join('\r\n')
}

/** Build a prefilled Google Calendar "create event" URL. */
export function googleCalendarUrl(ev: CalendarEvent): string {
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: summary(ev),
    dates: `${compact(ev.startDate)}/${compact(nextDay(lastDay(ev)))}`,
  })
  const loc = locationLine(ev)
  if (loc) params.set('location', loc)
  const desc = details(ev)
  if (desc) params.set('details', desc)
  return `https://calendar.google.com/calendar/render?${params.toString()}`
}

/** A safe filename for the downloaded .ics ("swan-lake.ics"). */
export function icsFilename(ev: CalendarEvent): string {
  const base = ev.title
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
  return `${base || 'performance'}.ics`
}

/* ==========================================================================
 * Subscribable season feed (Task 6) — one all-day event per opening and per
 * last night, never a multi-week block: a subscriber's own calendar stays
 * readable, and each entry is a reason to act (book it / last chance).
 * ========================================================================== */

export interface FeedEntry {
  /** Stable per entry, e.g. `<run id>-opens`. */
  uid: string
  date: string
  summary: string
  location?: string
  url?: string
  description?: string
  /**
   * Curtain time (HH:MM, venue-local) + the venue's IANA zone: the entry becomes
   * a timed event in the house's own clock. Absent = all-day (time unpublished).
   */
  time?: string
  tz?: string
}

/** Calendar block for a timed night. The house publishes curtain-up, not the end. */
export const FEED_EVENT_HOURS = 3

/**
 * A venue-local date + time in an IANA zone → the UTC instant, as an iCal
 * UTC stamp ("20261212T140000Z"). Written in UTC so every client — including
 * ones that ignore a TZID without a VTIMEZONE — shows the right curtain.
 */
export function zonedUtcStamp(date: string, time: string, tz: string): string {
  const [y, mo, d] = date.split('-').map(Number)
  const [h, mi] = time.split(':').map(Number)
  const wall = Date.UTC(y, mo - 1, d, h, mi)
  // Offset of the zone at a given instant, in ms (wall clock − UTC).
  const offsetAt = (ms: number) => {
    const p = new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    }).formatToParts(new Date(ms))
    const g = (t: string) => Number(p.find((x) => x.type === t)?.value)
    return Date.UTC(g('year'), g('month') - 1, g('day'), g('hour'), g('minute')) - ms
  }
  // Two passes settle the offset across a DST change.
  let utc = wall - offsetAt(wall)
  utc = wall - offsetAt(utc)
  return new Date(utc).toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z'
}

/** A URI property value: no TEXT escaping (that would break `;`/`,` in a query), only line breaks removed. */
const uri = (u: string) => u.replace(/[\r\n]+/g, '')

/** A complete VCALENDAR: an all-day VEVENT per entry, or a timed one when the curtain time is known. */
export function icsFeed(name: string, entries: FeedEntry[]): string {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//premiere//Ballet & Opera Calendar//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapeICS(name)}`,
    'X-PUBLISHED-TTL:PT12H',
    'REFRESH-INTERVAL;VALUE=DURATION:PT12H',
  ]
  // DTSTAMP = when this feed was generated, so an updated entry (same UID) reads as newer.
  const stamp = new Date().toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z'
  for (const e of entries) {
    lines.push(
      'BEGIN:VEVENT',
      `UID:${escapeICS(e.uid)}@premiere`,
      `DTSTAMP:${stamp}`,
      ...(e.time && e.tz
        ? [`DTSTART:${zonedUtcStamp(e.date, e.time, e.tz)}`, `DURATION:PT${FEED_EVENT_HOURS}H`]
        : [`DTSTART;VALUE=DATE:${compact(e.date)}`, `DTEND;VALUE=DATE:${compact(nextDay(e.date))}`]),
      `SUMMARY:${escapeICS(e.summary)}`,
      ...(e.location ? [`LOCATION:${escapeICS(e.location)}`] : []),
      ...(e.description || e.url ? [`DESCRIPTION:${escapeICS([e.description, e.url].filter(Boolean).join('\n\n'))}`] : []),
      ...(e.url ? [`URL:${uri(e.url)}`] : []),
      e.time && e.tz ? 'TRANSP:OPAQUE' : 'TRANSP:TRANSPARENT',
      'END:VEVENT'
    )
  }
  lines.push('END:VCALENDAR')
  return lines.map(fold).join('\r\n')
}
