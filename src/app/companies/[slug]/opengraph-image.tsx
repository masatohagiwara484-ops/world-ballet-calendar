import { getCompanyBySlug } from '@/lib/data'
import { typeLabel } from '@/components/shared/design'
import { renderOgCard, accentFor, OG_SIZE, OG_CONTENT_TYPE } from '@/lib/og'

export const alt = 'Company on première'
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
  const company = await getCompanyBySlug(params.slug)
  if (!company) {
    return renderOgCard({ eyebrow: 'Ballet & Opera', title: 'première' })
  }
  return renderOgCard({
    eyebrow: `${typeLabel(company.type)} · ${company.country}`,
    title: company.name,
    subtitle: company.city,
    accent: accentFor(company.slug),
  })
}
