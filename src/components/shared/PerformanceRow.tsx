/**
 * PerformanceRow — the ONE way a performance run is listed across the site
 * (company season, work, person, city, search, this week). Printed-programme
 * row: dates · title + who/where · Tickets, with a "Stay nearby" link dated to
 * the run so every listing carries both earning paths (tickets, hotel). Under
 * the dates: how many nights, or "Nights to be confirmed" — the run span is
 * never presented as a show every night.
 *
 * Server component — no client JS.
 */
import Link from 'next/link'
import clsx from 'clsx'
import { ArrowUpRight } from 'lucide-react'
import { formatRange } from './format'
import { creditLine, KIND_LABEL, ticketTarget } from './design'
import { partnerOptions, performanceStay } from '@/lib/affiliate'
import PartnerChoice from './PartnerChoice'
import PartnerNote from './PartnerNote'
import VerifiedDates from './VerifiedDates'
import { timezoneOf } from '@/lib/geo'
import { hasConfirmedNights, nightsLabel } from '@/lib/nights'
import type { PerformanceWithCompany } from '@/lib/types'

interface Props {
  performance: PerformanceWithCompany
  /** Hide the company name (on that company's own page). */
  hideCompany?: boolean
  /** Show the composer/choreographer line (works and people pages). */
  showCredits?: boolean
  /** Offer the dated hotel link. Default true. */
  showStay?: boolean
}

export default function PerformanceRow({ performance: p, hideCompany, showCredits, showStay = true }: Props) {
  const tt = ticketTarget(p, p.company)
  const venue = p.venue ?? p.company.venue
  const credit = showCredits ? creditLine(p) : null
  // Dated to the next real night when the house has published them.
  const stay = {
    city: p.company.city,
    country: p.company.country,
    lat: p.company.lat,
    lng: p.company.lng,
    ...performanceStay(p, timezoneOf(p.company.city, p.company.country_code)),
    placement: 'row-stay',
  }
  const stayOptions = partnerOptions('hotels', stay)
  const stayTitle = `Hotels · ${p.company.city}, ${formatRange(stay.startDate!, stay.endDate!)}`
  // A run is not a show every night: say how many nights, or that they are
  // still to be confirmed by the house.
  const nightsNote = nightsLabel(p, timezoneOf(p.company.city, p.company.country_code))
  const confirmed = hasConfirmedNights(p)
  const who = [hideCompany ? null : p.company.name, venue, hideCompany ? null : p.company.city]
    .filter(Boolean)
    .join(' · ')

  return (
    <li data-reveal className="grid grid-cols-[1fr_auto] md:grid-cols-[170px_1fr_auto] gap-x-6 gap-y-1 items-center py-4 border-b border-[rgba(25,23,20,0.16)]">
      <p className="col-span-2 md:col-span-1 text-sm font-semibold text-gold tabular-nums">
        {formatRange(p.start_date, p.end_date)}
        <span className="md:block md:mt-0.5 text-[11px] font-semibold tracking-[0.12em] uppercase text-ivory/60">
          <span className="md:hidden"> · </span>
          {KIND_LABEL[p.kind]}
          <span className={clsx('font-medium normal-case tracking-normal', confirmed ? 'text-ivory/85' : 'text-ivory/60')}>
            {' · '}
            {nightsNote}
          </span>
        </span>
      </p>
      <div className="min-w-0">
        <Link
          href={`/performances/${p.id}`}
          className="font-serif text-[22px] md:text-2xl leading-tight hover:text-gold transition-colors"
        >
          {p.title}
        </Link>
        {who && <p className="text-sm text-ivory/75 mt-0.5">{who}</p>}
        {credit && <p className="text-xs text-ivory/65 mt-1">{credit}</p>}
        <VerifiedDates run={p} variant="compact" className="mt-1" />
      </div>
      <div className="flex flex-col md:flex-row items-end md:items-center gap-1 md:gap-3">
        {tt && (
          <a
            href={tt.url}
            target="_blank"
            rel="noopener noreferrer"
            className="h-11 px-4 inline-flex items-center gap-1.5 rounded-full border border-ivory text-sm font-medium whitespace-nowrap hover:bg-ivory hover:text-stage transition-colors"
          >
            {tt.isBoxOffice ? 'Box office' : 'Tickets'} <ArrowUpRight size={14} aria-hidden />
          </a>
        )}
        {showStay && (
          <PartnerChoice
            options={stayOptions}
            need="hotels"
            title={stayTitle}
            className="min-h-[36px] inline-flex items-center text-sm font-medium text-gold underline underline-offset-4 whitespace-nowrap"
          >
            Stay nearby
          </PartnerChoice>
        )}
      </div>
    </li>
  )
}

/** The list wrapper every PerformanceRow sits in: an ink rule on top. */
export function PerformanceList({ children, hideNote }: { children: React.ReactNode; hideNote?: boolean }) {
  return (
    <>
      <ol className="border-t border-ivory">{children}</ol>
      {!hideNote && <PartnerNote />}
    </>
  )
}
