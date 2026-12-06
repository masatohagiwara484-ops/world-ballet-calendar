import Link from 'next/link'
import { ArrowRight } from 'lucide-react'
import { getCityRows } from '@/lib/cities'
import { getCompanies, getPerformances } from '@/lib/data'
import { CITY_REGIONS } from '@/lib/geo'
import { todayISO } from '@/lib/dates'
import { playsIn } from '@/lib/nights'

/**
 * The search page before anything is typed: the two quickest ways in.
 * Search by city — grouped by region, busiest first. Search by company —
 * grouped by city. Each shows what is on stage ahead (runs, not nights).
 */
export default async function BrowseDirectory() {
  const [rows, companies, performances] = await Promise.all([getCityRows(), getCompanies(), getPerformances()])
  const today = todayISO()
  const ahead = new Map<string, number>()
  for (const p of performances) if (playsIn(p, today)) ahead.set(p.company_slug, (ahead.get(p.company_slug) ?? 0) + 1)

  const byCity = new Map<string, typeof companies>()
  for (const c of [...companies].sort((a, b) => a.name.localeCompare(b.name))) {
    const list = byCity.get(c.city) ?? []
    list.push(c)
    byCity.set(c.city, list)
  }
  const cityOrder = rows.map((r) => r.city.name).filter((n) => byCity.has(n))

  return (
    <div className="grid lg:grid-cols-2 gap-x-12 gap-y-10">
      <section aria-labelledby="by-city">
        <div className="flex items-end justify-between border-b border-ivory pb-2">
          <h2 id="by-city" className="font-serif text-3xl">Search by city</h2>
          <Link href="/cities" className="text-sm font-semibold hover:text-gold inline-flex items-center gap-1">
            All cities <ArrowRight size={14} aria-hidden />
          </Link>
        </div>
        {CITY_REGIONS.map((region) => {
          const list = rows.filter((r) => r.region === region)
          if (!list.length) return null
          return (
            <div key={region} className="mt-5">
              <p className="eyebrow mb-2">{region}</p>
              <ul className="flex flex-wrap gap-2">
                {list.map((r) => (
                  <li key={r.city.slug}>
                    <Link
                      href={`/cities/${r.city.slug}`}
                      className="h-11 px-4 inline-flex items-center gap-2 rounded-full border border-[rgba(25,23,20,0.3)] hover:border-ivory hover:bg-stage-elevated transition-colors"
                    >
                      <span className="font-serif text-lg">{r.city.name}</span>
                      {r.upcoming > 0 && <span className="text-xs text-ivory/60 tabular-nums">{r.upcoming}</span>}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          )
        })}
        <p className="mt-4 text-xs text-ivory/60">Numbers are runs on stage ahead in each city; a city without one is still being verified.</p>
      </section>

      <section aria-labelledby="by-company">
        <div className="flex items-end justify-between border-b border-ivory pb-2">
          <h2 id="by-company" className="font-serif text-3xl">Search by company</h2>
          <Link href="/companies" className="text-sm font-semibold hover:text-gold inline-flex items-center gap-1">
            All companies <ArrowRight size={14} aria-hidden />
          </Link>
        </div>
        <dl className="mt-2">
          {cityOrder.map((city) => (
            <div key={city} className="grid grid-cols-[110px_1fr] gap-4 py-2.5 border-b border-[rgba(25,23,20,0.12)]">
              <dt className="text-[13px] font-semibold tracking-[0.06em] uppercase text-ivory/65 pt-1">{city}</dt>
              <dd>
                <ul className="space-y-1">
                  {byCity.get(city)!.map((c) => (
                    <li key={c.slug}>
                      <Link href={`/companies/${c.slug}`} className="flex items-baseline justify-between gap-3 hover:text-gold">
                        <span className="font-serif text-lg leading-snug">{c.name}</span>
                        <span className="text-xs text-ivory/60 tabular-nums whitespace-nowrap">
                          {ahead.get(c.slug) ? `${ahead.get(c.slug)} ahead` : '—'}
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </dd>
            </div>
          ))}
        </dl>
      </section>
    </div>
  )
}
