import { getPerformances } from '@/lib/data'
import { formatRange } from '@/components/shared/format'
import { KIND_LABEL } from '@/components/shared/design'
import { hasConfirmedNights, nightsOf, NIGHTS_TBC } from '@/lib/nights'
import { renderOgCard, accentFor, OG_SIZE, OG_CONTENT_TYPE } from '@/lib/og'

export const alt = 'Performance on première'
export const size = OG_SIZE
export const contentType = OG_CONTENT_TYPE

function subtitleFor(p: Parameters<typeof nightsOf>[0]): string {
  const range = formatRange(p.start_date, p.end_date)
  if (!hasConfirmedNights(p)) return `Run ${range} · ${NIGHTS_TBC}`
  const n = nightsOf(p)!.length
  if (n === 0) return `Cancelled · ${range}`
  return `${n} ${n === 1 ? 'performance' : 'performances'} · ${range}`
}

export default async function Image({ params }: { params: { id: string } }) {
  const all = await getPerformances()
  const p = all.find((x) => x.id === params.id)
  if (!p) {
    return renderOgCard({ eyebrow: 'Ballet & Opera', title: 'première' })
  }
  return renderOgCard({
    eyebrow: `${KIND_LABEL[p.kind]} · ${p.company.name}`,
    title: p.title,
    // A run is a span, not a show every night (src/lib/nights.ts).
    subtitle: subtitleFor(p),
    accent: accentFor(p.company.slug),
  })
}
