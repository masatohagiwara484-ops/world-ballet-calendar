/** Date formatting helpers (pure, no React). */
import { format, parseISO, isValid } from 'date-fns'

function safeParse(iso: string): Date | null {
  const d = parseISO(iso)
  return isValid(d) ? d : null
}

/** "12 Jun 2026" */
export function formatDay(iso: string): string {
  const d = safeParse(iso)
  return d ? format(d, 'd MMM yyyy') : iso
}

/** "12 – 30 Jun 2026" or "28 Jun – 4 Jul 2026" — a run range. */
export function formatRange(startIso: string, endIso: string): string {
  const start = safeParse(startIso)
  const end = safeParse(endIso)
  if (!start || !end) return `${startIso} – ${endIso}`
  if (startIso === endIso) return format(start, 'd MMM yyyy')

  const sameMonth =
    start.getFullYear() === end.getFullYear() && start.getMonth() === end.getMonth()
  const sameYear = start.getFullYear() === end.getFullYear()

  if (sameMonth) return `${format(start, 'd')} – ${format(end, 'd MMM yyyy')}`
  if (sameYear) return `${format(start, 'd MMM')} – ${format(end, 'd MMM yyyy')}`
  return `${format(start, 'd MMM yyyy')} – ${format(end, 'd MMM yyyy')}`
}

/** "June 2026" */
export function formatMonthYear(iso: string): string {
  const d = safeParse(iso)
  return d ? format(d, 'MMMM yyyy') : iso
}

/** "4 Dec" — a short date for tables and compact rows (year omitted). */
export function formatShortDate(iso: string): string {
  const d = safeParse(iso)
  return d ? format(d, 'd MMM') : iso
}

/** "Tue 22 Dec" — a performance night (weekday matters when booking). */
export function formatNight(iso: string): string {
  const d = safeParse(iso)
  return d ? format(d, 'EEE d MMM') : iso
}

/**
 * A hotel stay as the hotel link books it: "Check in 17 Dec · out 19 Dec 2026 ·
 * 2 nights". Check-out is the morning you leave, so it is never mistaken for
 * the last night (the link and the label must read the same dates).
 */
export function formatStay(checkInIso: string, checkOutIso: string): string {
  const a = safeParse(checkInIso)
  const b = safeParse(checkOutIso)
  if (!a || !b) return `Check in ${checkInIso} · out ${checkOutIso}`
  const nights = Math.max(1, Math.round((b.getTime() - a.getTime()) / 86_400_000))
  const inFmt = a.getFullYear() === b.getFullYear() ? 'd MMM' : 'd MMM yyyy'
  return `Check in ${format(a, inFmt)} · out ${format(b, 'd MMM yyyy')} · ${nights} ${nights === 1 ? 'night' : 'nights'}`
}
