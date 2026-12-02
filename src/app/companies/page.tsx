import type { Metadata } from 'next'
import { getCompanies } from '@/lib/data'
import CompanyDirectory from '@/components/companies/CompanyDirectory'
import { getCompanyStats } from '@/lib/company-stats'

export const revalidate = 3600

export const metadata: Metadata = {
  title: 'Companies',
  description:
    'Explore the world&rsquo;s great ballet and opera companies — from the Royal Ballet to the Paris Opéra, the Bolshoi to the Met. Filter by type and country.',
}

export default async function CompaniesPage() {
  const [companies, stats] = await Promise.all([getCompanies(), getCompanyStats()])
  const ahead = Object.values(stats).reduce((n, s) => n + s.upcoming, 0)

  return (
    <main className="min-h-screen pt-24 md:pt-28 pb-24 px-4 md:px-8">
      <div className="max-w-7xl mx-auto">
        <header className="pb-8 border-b border-ivory grid gap-6 md:grid-cols-[1.5fr_1fr] md:items-end">
          <div>
            <p className="eyebrow mb-3">Companies</p>
            <h1 className="font-serif text-5xl md:text-7xl leading-[0.98] text-ivory">
              The companies.
              <br />
              <span className="italic text-gold">Their seasons, verified.</span>
            </h1>
          </div>
          <div className="flex gap-8 md:justify-end items-end">
            <div>
              <p className="font-serif text-5xl leading-none">{companies.length}</p>
              <p className="mt-2 text-xs font-semibold tracking-[0.1em] uppercase text-ivory/75">houses</p>
            </div>
            <div>
              <p className="font-serif text-5xl leading-none">{ahead}</p>
              <p className="mt-2 text-xs font-semibold tracking-[0.1em] uppercase text-ivory/75">performances ahead</p>
            </div>
          </div>
        </header>
        <CompanyDirectory companies={companies} stats={stats} />
      </div>
    </main>
  )
}
