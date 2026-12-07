/**
 * Helpers shared by the server-rendered season views and the interactive
 * (client) timeline and heatmap. Pure — no data-layer imports.
 */
import Link from 'next/link'
import clsx from 'clsx'
import { format, parseISO } from 'date-fns'
import { ArrowUpRight } from 'lucide-react'
import type { TripContext } from '@/lib/affiliate'
import { ticketTarget } from '@/components/shared/design'
import type { KindFilter, Run } from '@/lib/season'

export interface CalendarParams {
  view: string
  kind: KindFilter
  region: string
  /** Lowercase ISO country code, or '' for every country. */
  country: string
  /** Raw search params — the per-view selection (run, city, week, from, show). */
  sel: Record<string, string | undefined>
}

/* ---------------- shared bits ---------------- */

export function viewHref(p: CalendarParams, extra: Record<string, string>, hash = '') {
  const q = new URLSearchParams()
  // Trips has its own page (main tab); the other views live on /calendar.
  const base = p.view === 'trips' ? '/trip-planner' : '/calendar'
  if (p.view !== 'timeline' && p.view !== 'trips') q.set('view', p.view)
  if (p.kind !== 'all') q.set('kind', p.kind)
  if (p.region) q.set('region', p.region)
  if (p.country) q.set('country', p.country)
  for (const [k, v] of Object.entries(extra)) if (v) q.set(k, v)
  const s = q.toString()
  return `${base}${s ? `?${s}` : ''}${hash}`
}

export const short = (iso: string) => format(parseISO(iso), 'd MMM')
/** "14–17 Dec" for a hotel stay (check-out shown as the morning you leave). */
export const stayRange = (inIso: string, outIso: string) =>
  inIso.slice(0, 7) === outIso.slice(0, 7) ? `${+inIso.slice(8)}–${short(outIso)}` : `${short(inIso)} – ${short(outIso)}`

export const ctxFor = (r: Run, startDate?: string, endDate?: string): TripContext => ({
  city: r.company.city,
  country: r.company.country,
  lat: r.company.lat,
  lng: r.company.lng,
  startDate,
  endDate,
})

export const eyebrow = 'text-[11px] font-semibold tracking-[0.12em] uppercase text-gold'
export const primary =
  'min-h-[48px] px-5 inline-flex items-center justify-center gap-1.5 rounded-full bg-gold text-stage text-sm font-semibold hover:bg-gold-bright transition-colors'
export const outline =
  'min-h-[44px] px-4 inline-flex items-center justify-center gap-1.5 rounded-full border border-ivory text-sm font-medium hover:bg-stage-raised transition-colors'

export function Disclosure({ className }: { className?: string }) {
  return (
    <p className={clsx('text-xs leading-relaxed text-ivory/65', className)}>
      Partner links — we may earn a commission, at no cost to you.{' '}
      <Link href="/disclosure" className="underline hover:text-gold">
        How we earn
      </Link>
    </p>
  )
}

export function TicketLink({ run, last = false, className }: { run: Run; last?: boolean; className?: string }) {
  const t = ticketTarget(run, run.company)
  if (!t) return null
  return (
    <a href={t.url} target="_blank" rel="noopener noreferrer" className={clsx(last ? primary : outline, 'min-h-[40px] h-10 whitespace-nowrap', className)}>
      {last ? 'Last chance' : t.isBoxOffice ? 'Box office' : 'Tickets'} <ArrowUpRight size={14} aria-hidden />
    </a>
  )
}

