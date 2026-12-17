import { buildGraphAsync } from '@/lib/graph'
import { KIND_LABEL } from '@/components/shared/design'
import { renderOgCard, accentFor, OG_SIZE, OG_CONTENT_TYPE } from '@/lib/og'

export const alt = 'Where to see this work worldwide — première'
export const size = OG_SIZE
export const contentType = OG_CONTENT_TYPE
// Cached (ISR) instead of drawn on every request: rendered the first time a
// card is asked for, then re-drawn at most hourly — the same image, from the
// same data the pages show (they revalidate hourly too). No params are
// prebuilt; dynamicParams (default true) renders any slug on demand.
export const revalidate = 3600
export function generateStaticParams() {
  return []
}

export default async function Image({ params }: { params: { slug: string } }) {
  const { workBySlug, personBySlug } = await buildGraphAsync()
  const work = workBySlug.get(params.slug)
  if (!work) {
    return renderOgCard({ eyebrow: 'Ballet & Opera', title: 'première' })
  }
  const composer = work.composer_id
    ? [...personBySlug.values()].find((p) => p.id === work.composer_id) ?? null
    : null
  const kind = work.kind === 'ballet' || work.kind === 'opera' ? KIND_LABEL[work.kind] : 'Performance'
  return renderOgCard({
    eyebrow: composer ? `${kind} · ${composer.name}` : kind,
    title: work.title,
    subtitle: 'Where to see it worldwide',
    accent: accentFor(params.slug),
  })
}
