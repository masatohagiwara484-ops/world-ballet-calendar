import type { MetadataRoute } from 'next'
import { SITE_URL } from '@/lib/site'

/*
 * Disallowed: endpoints no page renders from and no searcher needs — crawling
 * them only spends server time. Deliberately NOT disallowed:
 *   - /api/search-index and /api/calendar-runs: pages render from them (the
 *     typeahead and the calendar drawer), and crawlers that run JS fetch them.
 *     ("/api/search?" — with the "?" — leaves /api/search-index allowed.)
 *   - noindex pages (/login, /my/, /unsubscribe, ended runs): a crawler must
 *     be able to fetch them to read their noindex; blocking them here could
 *     surface their bare URLs in results.
 * A new API that a page fetches must not be placed under one of these paths.
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: '*',
      allow: '/',
      disallow: [
        '/api/digest/', // weekly-digest cron (bearer-auth)
        '/api/telegram/', // Telegram approval webhook (POST)
        '/api/follow', // alert sign-up (POST only)
        '/api/suggest', // JSON, called by no page
        '/api/search?', // JSON, called by no page
        // No page calls these two today: their only caller, src/hooks/useCompanies.ts,
        // is imported nowhere. If a page starts using those hooks, remove both lines.
        '/api/companies', // also covers /api/companies/[slug]
        '/api/performances',
        '/auth/', // magic-link callback: a redirect, nothing to index
      ],
    },
    sitemap: `${SITE_URL}/sitemap.xml`,
  }
}
