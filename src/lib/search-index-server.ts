/**
 * Builds the typeahead index from the live graph (published rows only).
 * Server-only: pulls in the data layer. Served by /api/search-index.
 */
import { buildGraphAsync } from './graph'
import { getCompanies } from './data'
import { citySlug } from './geo'
import { playsIn, runSpan } from './nights'
import { todayISO } from './dates'
import { shortRunLabel } from './this-week'
import type { SearchEntry, SearchIndex } from './search-index'

const KIND = { ballet: 'Ballet', opera: 'Opera' } as Record<string, string>
const ahead = (n: number) => (n === 0 ? 'Nothing on stage yet' : `${n} on stage ahead`)

export async function buildSearchIndex(): Promise<SearchIndex> {
  const [graph, companies] = await Promise.all([buildGraphAsync(), getCompanies()])
  const today = todayISO()
  // Only runs still to play count — and only those are offered as performances.
  const live = graph.performances.filter((p) => playsIn(p, today))

  const byCity = new Map<string, number>()
  const byCompany = new Map<string, number>()
  const byWork = new Map<string, number>()
  const peopleAhead = new Set<string>()
  for (const p of live) {
    byCity.set(p.company.city, (byCity.get(p.company.city) ?? 0) + 1)
    byCompany.set(p.company.slug, (byCompany.get(p.company.slug) ?? 0) + 1)
    byWork.set(p.work_slug, (byWork.get(p.work_slug) ?? 0) + 1)
    for (const s of p.person_slugs) peopleAhead.add(s)
  }

  const entries: SearchEntry[] = []

  // Cities (every city with a house we follow).
  const cities = new Map<string, { name: string; country: string }>()
  for (const c of companies) if (c.city && !cities.has(c.city)) cities.set(c.city, { name: c.city, country: c.country })
  for (const c of cities.values()) {
    const n = byCity.get(c.name) ?? 0
    entries.push({ type: 'city', label: c.name, sub: `${c.country} · ${ahead(n)}`, href: `/cities/${citySlug(c.name)}`, count: n, also: c.country })
  }

  for (const c of companies) {
    const n = byCompany.get(c.slug) ?? 0
    entries.push({
      type: 'company',
      label: c.name,
      sub: `${c.city} · ${ahead(n)}`,
      href: `/companies/${c.slug}`,
      count: n,
      also: [c.name_local, c.city, c.country, c.venue].filter(Boolean).join(' '),
    })
  }

  // Works with something ahead (a work with nothing on stage is a dead end here).
  for (const w of graph.works) {
    const n = byWork.get(w.slug) ?? 0
    if (n === 0) continue
    entries.push({
      type: 'work',
      label: w.title,
      sub: `${KIND[w.kind] ?? w.kind} · ${n} ${n === 1 ? 'production' : 'productions'} ahead`,
      href: `/works/${w.slug}`,
      count: n,
      also: w.title_original,
    })
  }

  for (const p of live) {
    const span = runSpan(p)
    entries.push({
      type: 'performance',
      label: p.title,
      sub: `${p.company.name} · ${p.company.city}${span ? ` · ${shortRunLabel(span.start, span.end)}` : ''}`,
      href: `/performances/${p.id}`,
      count: 0,
      also: [p.title_original, p.company.name, p.company.city, p.composer, p.choreographer].filter(Boolean).join(' '),
    })
  }

  // Artists credited on something still ahead.
  for (const person of graph.people) {
    if (!peopleAhead.has(person.slug)) continue
    entries.push({
      type: 'person',
      label: person.name,
      sub: person.roles.map((r) => r.charAt(0).toUpperCase() + r.slice(1)).join(' · ') || 'Artist',
      href: `/people/${person.slug}`,
      count: 0,
    })
  }

  return { generated: new Date().toISOString(), entries }
}
