'use client'

import { useRouter } from 'next/navigation'
import Picker from '@/components/ui/Picker'

/**
 * The country filter shared by the season views. Only countries with runs in
 * the current selection are offered, so the list grows with the catalogue.
 * The choice lives in the URL (`?country=`), like the other filters.
 */
export default function CountryFilter({
  value,
  countries,
  hrefFor,
}: {
  value: string
  countries: { code: string; name: string; runs: number }[]
  /** The page address for each choice ('' = every country), built on the server. */
  hrefFor: Record<string, string>
}) {
  const router = useRouter()
  const options = [
    { value: '', label: 'Every country' },
    ...countries.map((c) => ({ value: c.code, label: c.name, hint: String(c.runs) })),
  ]
  return (
    <Picker
      label="Country"
      value={value}
      options={options}
      onChange={(v) => router.push(hrefFor[v] ?? hrefFor[''], { scroll: false })}
      className="w-[200px] flex-shrink-0"
    />
  )
}
