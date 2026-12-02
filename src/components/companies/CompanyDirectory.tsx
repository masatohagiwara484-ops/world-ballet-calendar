'use client'

import { useMemo, useState } from 'react'
import { Search } from 'lucide-react'
import clsx from 'clsx'
import CompanyRow, { CompanyTableHead } from '@/components/shared/CompanyRow'
import type { Company } from '@/lib/types'
import type { CompanyStats } from '@/lib/company-stats'

type TypeFilter = 'all' | 'ballet' | 'opera' | 'both'

const TYPE_OPTIONS: { value: TypeFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'ballet', label: 'Ballet' },
  { value: 'opera', label: 'Opera' },
  { value: 'both', label: 'Both' },
]

export default function CompanyDirectory({
  companies,
  stats,
}: {
  companies: Company[]
  stats: Record<string, CompanyStats>
}) {
  const [type, setType] = useState<TypeFilter>('all')
  const [country, setCountry] = useState('')
  const [query, setQuery] = useState('')

  const countries = useMemo(
    () => Array.from(new Set(companies.map((c) => c.country))).sort(),
    [companies]
  )

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return companies.filter((c) => {
      if (type !== 'all' && c.type !== type) return false
      if (country && c.country !== country) return false
      if (q) {
        const hay = `${c.name} ${c.name_local ?? ''} ${c.city} ${c.country}`.toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    }).sort((a, b) => (stats[b.slug]?.upcoming ?? 0) - (stats[a.slug]?.upcoming ?? 0) || a.name.localeCompare(b.name))
  }, [companies, type, country, query, stats])

  return (
    <div>
      {/* Controls */}
      <div className="flex flex-col lg:flex-row lg:items-end gap-4 py-5">
        <div
          role="group"
          aria-label="Filter by type"
          className="flex flex-wrap gap-2 self-start"
        >
          {TYPE_OPTIONS.map((o) => (
            <button
              key={o.value}
              onClick={() => setType(o.value)}
              aria-pressed={type === o.value}
              className={clsx(
                'h-11 px-4 rounded-full border text-sm font-medium transition-colors',
                type === o.value
                  ? 'bg-ivory text-stage border-ivory'
                  : 'border-[rgba(25,23,20,0.3)] hover:border-ivory'
              )}
            >
              {o.label}
            </button>
          ))}
        </div>

        <label className="flex flex-col gap-1.5">
          <span className="sr-only">Country</span>
          <select
            value={country}
            onChange={(e) => setCountry(e.target.value)}
            className="h-11 rounded-full border border-[rgba(25,23,20,0.3)] bg-stage-elevated px-4 text-sm text-ivory cursor-pointer min-w-[12rem]"
          >
            <option value="">All countries</option>
            {countries.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </label>

        <label className="flex flex-col gap-1.5 lg:ml-auto w-full lg:w-72">
          <span className="sr-only">Search companies</span>
          <div className="relative">
            <Search
              size={16}
              className="absolute left-4 top-1/2 -translate-y-1/2 text-ivory/60 z-10"
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Company, city, country"
              className="w-full h-11 rounded-full border border-[rgba(25,23,20,0.3)] bg-stage-elevated pl-10 pr-4 text-sm text-ivory placeholder:text-ivory/55"
            />
          </div>
        </label>
      </div>

      <p className="sr-only" aria-live="polite">
        {filtered.length} {filtered.length === 1 ? 'company' : 'companies'} found
      </p>

      {filtered.length > 0 ? (
        <section aria-label="Companies" className="border-t border-ivory">
          <CompanyTableHead />
          {filtered.map((company) => (
            <CompanyRow key={company.id} company={company} stats={stats[company.slug]} />
          ))}
        </section>
      ) : (
        <p className="py-20 text-center text-ivory/70 text-sm">
          No companies match these filters.
        </p>
      )}
    </div>
  )
}
