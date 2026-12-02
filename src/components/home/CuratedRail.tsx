/**
 * Opening soon (home) — small print tiles: what, who, where, and the two
 * earning paths (Tickets, Stay). Four across on desktop; a swipe row on phones.
 * The large colour-block posters are retired: the page stays compact and every
 * tile is actionable.
 *
 * `handPicked` switches the heading only when rows are editor-flagged
 * (is_featured) — the automatic fallback never claims to be chosen by hand.
 */
import Link from 'next/link'
import { formatRange, formatShortDate } from '@/components/shared/format'
import { KIND_LABEL, ticketTarget } from '@/components/shared/design'
import { hotelsUrl } from '@/lib/affiliate'
import { addDaysISO, todayISO } from '@/lib/dates'
import type { PerformanceWithCompany } from '@/lib/types'

export default function CuratedRail({
  performances,
  handPicked = false,
}: {
  performances: PerformanceWithCompany[]
  handPicked?: boolean
}) {
  if (performances.length === 0) return null
  const title = handPicked ? 'Unmissable this season' : 'Opening soon'

  return (
    <section aria-labelledby="opening-soon" className="px-4 md:px-8 pt-14 md:pt-20">
      <div className="max-w-7xl mx-auto">
        <div className="flex items-end justify-between gap-4 mb-5">
          <div>
            <p className="eyebrow mb-2">{handPicked ? 'Curated · this season' : 'Across the houses'}</p>
            <h2 id="opening-soon" className="font-serif text-4xl md:text-5xl leading-none text-ivory">
              {title}
            </h2>
          </div>
          <Link href="/calendar" className="min-h-[44px] inline-flex items-center text-sm font-medium underline underline-offset-4 hover:text-gold shrink-0">
            The full season
          </Link>
        </div>

        <ul className="flex md:grid md:grid-cols-4 gap-3 md:gap-4 overflow-x-auto snap-x snap-mandatory -mx-4 px-4 md:mx-0 md:px-0 pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {performances.map((p) => (
            <li key={p.id} className="snap-start shrink-0 w-[232px] md:w-auto">
              <OpeningCard performance={p} handPicked={handPicked} />
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}

function OpeningCard({ performance: p, handPicked }: { performance: PerformanceWithCompany; handPicked: boolean }) {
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
        {KIND_LABEL[p.kind]} · {handPicked ? formatRange(p.start_date, p.end_date) : `from ${formatShortDate(p.start_date)}`}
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
