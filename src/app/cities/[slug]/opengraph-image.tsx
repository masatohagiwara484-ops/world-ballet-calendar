import { getCityBySlug } from '@/lib/cities'
import { renderOgCard, accentFor, OG_SIZE, OG_CONTENT_TYPE } from '@/lib/og'

export const alt = 'Ballet & opera by city — première'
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
  const city = await getCityBySlug(params.slug)
  if (!city) {
    return renderOgCard({ eyebrow: 'Ballet & Opera', title: 'première' })
  }
  const n = city.companies.length
  return renderOgCard({
    eyebrow: `Ballet & Opera · ${city.country}`,
    title: city.name,
    subtitle: `${n} ${n === 1 ? 'company' : 'companies'} on stage`,
    accent: accentFor(city.slug),
  })
}
