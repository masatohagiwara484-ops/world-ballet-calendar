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
import PerformanceTile from '@/components/shared/PerformanceTile'
import PartnerNote from '@/components/shared/PartnerNote'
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
              <PerformanceTile performance={p} dateStyle={handPicked ? 'range' : 'opening'} />
            </li>
          ))}
        </ul>
        <PartnerNote />
      </div>
    </section>
  )
}
