/**
 * PerformanceTile — the compact print card (home "Opening soon", "the same
 * work in other cities"). What · who · where · when, with the two earning
 * paths: Tickets and Stay.
 */
import Link from 'next/link'
import { formatRange, formatShortDate } from './format'
import { KIND_LABEL, ticketTarget } from './design'
import { hotelsUrl } from '@/lib/affiliate'
import { addDaysISO, todayISO } from '@/lib/dates'
import type { PerformanceWithCompany } from '@/lib/types'

export default function PerformanceTile({
  performance: p,
  dateStyle = 'range',
}: {
  performance: PerformanceWithCompany
  /** 'opening' → "from 4 Dec"; 'range' → the full run. */
  dateStyle?: 'opening' | 'range'
}) {
  const tt = ticketTarget(p, p.company)
  const today = todayISO()
  const checkIn = p.start_date > today ? p.start_date : today
  const stay = hotelsUrl({
    city: p.company.city,
    country: p.company.country,
    lat: p.company.lat,
    lng: p.company.lng,
    startDate: checkIn,
    endDate: addDaysISO(checkIn, 2),
  })
  return (
    <article className="h-full flex flex-col gap-1 p-4 bg-stage-elevated border border-[rgba(25,23,20,0.16)] rounded-[6px]">
      <p className="text-[11px] font-semibold tracking-[0.12em] uppercase text-gold">
        {KIND_LABEL[p.kind]} ·{' '}
        {dateStyle === 'opening' ? `from ${formatShortDate(p.start_date)}` : formatRange(p.start_date, p.end_date)}
      </p>
      <Link href={`/performances/${p.id}`} className="font-serif text-[22px] leading-tight hover:text-gold transition-colors">
        {p.title}
      </Link>
      <p className="text-[13px] text-ivory/75">{p.company.name}</p>
      <p className="text-[13px] text-ivory/75 mb-2">{p.company.city}</p>
      <div className="mt-auto flex gap-2">
        {tt && (
          <a
            href={tt.url}
            target="_blank"
            rel="noopener noreferrer"
            className="flex-1 h-11 inline-flex items-center justify-center rounded-full bg-ivory text-stage text-[13px] font-medium hover:bg-gold transition-colors"
          >
            {tt.isBoxOffice ? 'Box office' : 'Tickets'}
          </a>
        )}
        <a
          href={stay}
          target="_blank"
          rel="noopener noreferrer sponsored"
          className="flex-1 h-11 inline-flex items-center justify-center rounded-full border border-ivory text-[13px] font-medium hover:bg-stage-deep transition-colors"
        >
          Stay
        </a>
      </div>
    </article>
  )
}
