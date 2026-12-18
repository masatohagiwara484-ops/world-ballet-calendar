import type { MetadataRoute } from 'next'
import { getCompanies, getPerformances } from '@/lib/data'
import { getCities } from '@/lib/cities'
import { buildGraphAsync } from '@/lib/graph'
import { journal } from '@/data/journal'
import { SITE_URL } from '@/lib/site'
import { nightState } from '@/lib/nights'
import { citySlug, timezoneOf } from '@/lib/geo'
import type { Performance } from '@/lib/types'

/**
 * lastmod = when the page's content last changed, not the build time: the
 * newest approval (`last_verified` — a run's dates or details went live) among
 * the runs a page shows. A page with no dated runs gets no lastmod at all —
 * an absent signal is better than a false one.
 */
function changedAt(runs: Pick<Performance, 'last_verified'>[]): Date | undefined {
  let best: string | undefined
  for (const r of runs) if (r.last_verified && (!best || r.last_verified > best)) best = r.last_verified
  return best ? new Date(best) : undefined
}

function group<T>(rows: T[], key: (r: T) => string[]): Map<string, T[]> {
  const m = new Map<string, T[]>()
  for (const r of rows) for (const k of key(r)) { const l = m.get(k); if (l) l.push(r); else m.set(k, [r]) }
  return m
}
export const revalidate = 3600

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const baseUrl =
    SITE_URL

  const staticRoutes: MetadataRoute.Sitemap = [
    { url: baseUrl, changeFrequency: 'daily', priority: 1.0 },
    { url: `${baseUrl}/calendar`, changeFrequency: 'daily', priority: 0.9 },
    { url: `${baseUrl}/calendar/days`, changeFrequency: 'daily', priority: 0.8 },
    { url: `${baseUrl}/this-week`, changeFrequency: 'daily', priority: 0.7 },
    { url: `${baseUrl}/companies`, changeFrequency: 'weekly', priority: 0.8 },
    { url: `${baseUrl}/cities`, changeFrequency: 'weekly', priority: 0.8 },
    { url: `${baseUrl}/map`, changeFrequency: 'weekly', priority: 0.6 },
    { url: `${baseUrl}/journal`, changeFrequency: 'weekly', priority: 0.7 },
    { url: `${baseUrl}/trip-planner`, changeFrequency: 'daily', priority: 0.8 },
    { url: `${baseUrl}/about`, changeFrequency: 'monthly', priority: 0.5 },
    { url: `${baseUrl}/partners`, changeFrequency: 'monthly', priority: 0.4 },
  ]

  // Editorial long-tail (#9) — evergreen, so safe in the static block.
  const journalPages: MetadataRoute.Sitemap = journal.map((a) => ({
    url: `${baseUrl}/journal/${a.slug}`,
    changeFrequency: 'monthly',
    priority: 0.6,
  }))

  try {
    const [companies, performances, cities, graph] = await Promise.all([
      getCompanies(),
      getPerformances(),
      getCities(),
      buildGraphAsync(),
    ])

    const siteChanged = changedAt(performances)
    // The listing pages change whenever any run does.
    for (const r of staticRoutes) {
      if (!/\/(partners|journal|about)$/.test(r.url)) r.lastModified = siteChanged
    }
    const byCompany = group(performances, (p) => [p.company.slug])
    const byCity = group(performances, (p) => [citySlug(p.company.city)])
    const byWork = group(graph.performances, (p) => [p.work_slug])
    const byPerson = group(graph.performances, (p) => p.person_slugs)

    const companyPages: MetadataRoute.Sitemap = companies.map((c) => ({
      url: `${baseUrl}/companies/${c.slug}`,
      lastModified: changedAt(byCompany.get(c.slug) ?? []),
      changeFrequency: 'weekly',
      priority: 0.7,
    }))

    // Programmatic-SEO pages: city, work and person landing pages each match a
    // real query a culture traveller or fan types, and compound organic traffic
    // as the calendar fills. These are the no-ad-spend growth surface.
    const cityPages: MetadataRoute.Sitemap = cities.map((c) => ({
      url: `${baseUrl}/cities/${c.slug}`,
      lastModified: changedAt(byCity.get(c.slug) ?? []),
      changeFrequency: 'weekly',
      priority: 0.7,
    }))


    const workPages: MetadataRoute.Sitemap = [...graph.workBySlug.values()].map((w) => ({
      url: `${baseUrl}/works/${w.slug}`,
      lastModified: changedAt(byWork.get(w.slug) ?? []),
      changeFrequency: 'weekly',
      priority: 0.6,
    }))

    const personPages: MetadataRoute.Sitemap = [...graph.personBySlug.values()].map((p) => ({
      url: `${baseUrl}/people/${p.slug}`,
      lastModified: changedAt(byPerson.get(p.slug) ?? []),
      changeFrequency: 'weekly',
      priority: 0.5,
    }))

    // Only runs still to play: an ended run's page is the noindex record, and
    // after ENDED_RETENTION_DAYS it redirects to its work.
    const performancePages: MetadataRoute.Sitemap = performances
      .filter((p) => !nightState(p, timezoneOf(p.company.city, p.company.country_code)).ended)
      .map((p) => ({
        url: `${baseUrl}/performances/${p.id}`,
        lastModified: changedAt([p]),
        changeFrequency: 'weekly' as const,
        priority: 0.6,
      }))

    return [
      ...staticRoutes,
      ...journalPages,
      ...companyPages,
      ...cityPages,
      
      ...workPages,
      ...personPages,
      ...performancePages,
    ]
  } catch {
    return [...staticRoutes, ...journalPages]
  }
}
