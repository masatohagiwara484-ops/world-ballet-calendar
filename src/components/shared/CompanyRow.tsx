/**
 * CompanyRow — the ONE way a company is listed (directory, home, "your
 * companies"). Mirrors the Cities table: name + where · runs ahead · next
 * opening · Season / Trip to {city}.
 */
import Link from 'next/link'
import { formatShortDate } from './format'
import { typeLabel } from './design'
import type { Company } from '@/lib/types'
import type { CompanyStats } from '@/lib/company-stats'

/** Same rule as lib/cities citySlug — inlined so this row stays client-safe
 *  (the directory filters on the client; lib/cities pulls in the data layer). */
function citySlug(name: string): string {
  return name
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

export function CompanyTableHead() {
  return (
    <div className="hidden md:grid grid-cols-[2.2fr_0.7fr_3fr_auto] gap-6 py-3 text-xs font-semibold tracking-[0.1em] uppercase text-ivory/70 border-b border-[rgba(25,23,20,0.16)]">
      <span>Company</span>
      <span>Ahead</span>
      <span>Next opening</span>
      <span className="w-[236px] text-right">Plan</span>
    </div>
  )
}

export default function CompanyRow({ company: c, stats }: { company: Company; stats?: CompanyStats }) {
  const upcoming = stats?.upcoming ?? 0
  return (
    <div data-reveal className="grid grid-cols-[1fr_auto] md:grid-cols-[2.2fr_0.7fr_3fr_auto] gap-x-6 gap-y-1 items-center py-4 border-b border-[rgba(25,23,20,0.16)]">
      <Link href={`/companies/${c.slug}`} className="group min-w-0">
        <span className="block font-serif text-[24px] leading-tight group-hover:text-gold transition-colors">
          {c.name}
        </span>
        <span className="text-xs font-semibold tracking-[0.1em] uppercase text-ivory/65">
          {c.city} · {c.country} · {typeLabel(c.type)}
        </span>
      </Link>
      <p className="text-right md:text-left">
        <span className="font-serif text-2xl">{upcoming}</span>
        <span className="md:hidden text-sm text-ivory/70"> ahead</span>
      </p>
      <p className="col-span-2 md:col-span-1 text-[15px] min-w-0">
        {stats?.next ? (
          <>
            <span className="font-serif italic text-gold">{stats.next.title}</span>
            <span className="text-ivory/70"> · {formatShortDate(stats.next.date)}</span>
          </>
        ) : upcoming > 0 ? (
          <span className="text-ivory/70">Running now</span>
        ) : (
          <span className="text-ivory/60">No verified dates yet</span>
        )}
      </p>
      <div className="col-span-2 md:col-span-1 flex gap-2 md:justify-end pt-2 md:pt-0 md:w-[236px]">
        <Link
          href={`/companies/${c.slug}`}
          className="flex-1 md:flex-none h-11 px-5 inline-flex items-center justify-center rounded-full bg-ivory text-stage text-sm font-medium hover:bg-gold transition-colors"
        >
          Season
        </Link>
        <Link
          href={`/cities/${citySlug(c.city)}`}
          className="flex-1 md:flex-none h-11 px-5 inline-flex items-center justify-center rounded-full border border-ivory text-sm font-medium hover:bg-stage-deep transition-colors whitespace-nowrap"
        >
          Trip to {c.city}
        </Link>
      </div>
    </div>
  )
}
