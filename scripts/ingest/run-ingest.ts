/**
 * Ingestion orchestrator — the cron entry point.
 *
 *   npx tsx scripts/ingest/run-ingest.ts --all --fixture
 *     → run every source against its local fixture, offline (no writes)
 *   npx tsx scripts/ingest/run-ingest.ts --all --live
 *     → fetch + extract + resolve + diff, write pending rows to Supabase
 *   npx tsx scripts/ingest/run-ingest.ts --selftest
 *     → prove the differ classifies new / unchanged / date-changed / cancelled
 *
 * Pipeline per source: discover → fetch → extract → normalize → resolve → diff
 * → write pending. NOTHING is ever published here; the owner approves via Telegram.
 *
 * Extraction is feed-first and cost-disciplined:
 *   • feed_kind ∈ {ical,rss,jsonld} → deterministic parse, NO model call
 *   • feed_kind = html with a CSS adapter → the adapter (free template path)
 *   • feed_kind = html with no adapter → one Haiku call, gated by a page-hash
 *     cache so an unchanged page costs nothing on a re-run
 */
import { config } from 'dotenv'
import { readFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { companies } from '../../src/data/companies'
import { formatDigest, sendDigest, sendNotice, type DigestLine } from '../../src/lib/telegram'
import type { ScraperAdapter, RawPerformance } from '../scrapers/types'
import { normalizeMany } from '../scrapers/normalize'
import { contentHash, pageHash } from './hash'
import { diffRun } from './differ'
import { resolveEntities } from './resolver'
import { extractFeed, type FeedKind } from './extract-feed'
import { extractWpCalendar } from './extract-wp-calendar'
import { extractJsonApi, type JsonApiConfig } from './extract-json-api'
import { isNonPerformance, ROYAL_OPERA_BALLET_TITLE } from './filters'
import { extractWithLlm, LLM_CONFIDENCE } from './extract-llm'
import { renderPage, renderPages } from './fetch-browser'
import {
  getWriter,
  getSourceState,
  saveSourceState,
  fetchExistingForSource,
  upsertEntities,
  upsertCredits,
  writePending,
  markCancelledPending,
  markSeen,
  bumpMisses,
  publishIds,
  rejectIds,
  recordBatch,
  syncNights,
} from './state'
import { partitionForPublish, describeHidden } from '../../src/lib/review-guard'
import { describeNightCounts, describeNightPublish, publishNightsFor } from '../../src/lib/night-review'
import type { ExistingRow, IngestPerformance } from './types'
import type { PerformanceNight } from '../../src/lib/types'

config({ path: '.env.local' })

const __dirname = dirname(fileURLToPath(import.meta.url))

/** A data source: a company slug + listing URL + how to extract it. */
interface SourceConfig {
  companySlug: string
  url: string
  /** 'html' uses the adapter (if present) or the LLM; feeds, 'wp-ajax' and
   *  'json-api' parse deterministically. */
  kind: 'html' | FeedKind | 'wp-ajax' | 'json-api'
  /**
   * For kind:'json-api' — a house whose SPA fetches its schedule from a plain
   * JSON endpoint (found via `npm run probe:network`). `url` is that endpoint;
   * this maps its field names. New National Theatre Tokyo is the first case.
   */
  jsonApi?: JsonApiConfig
  /**
   * For kind:'wp-ajax' — a house whose listing is a client-side calendar widget
   * backed by a WordPress admin-ajax.php action (American Ballet Theatre is the
   * proven case). `params` replicates the exact default-checked category/
   * taxonomy checkboxes the page's own JS sends — discover them with
   * `curl .../admin-ajax.php` from a residential IP + `inspect-dump.ts`, never
   * guessed. `categoryLabel` keeps only rows tagged with it (drops Training/
   * Community/Opportunities noise sharing the same calendar).
   */
  wpAjax?: {
    action: string
    params: Record<string, string[]>
    categoryLabel: string
  }
  /**
   * Default performance kind ('ballet'|'opera') applied to any extracted row
   * that doesn't supply its own. Feeds (iCal/JSON-LD) never set kind, so this
   * is required for all non-LLM sources. LLM path infers it from page content.
   */
  performanceKind?: 'ballet' | 'opera'
  /** CSS-template adapter for an HTML source; absent → LLM extraction. */
  adapter?: ScraperAdapter
  /** Render with a headless browser before extracting — for JS-rendered listing
   *  pages with no static feed. Requires the optional local Playwright tool. */
  render?: boolean
  /** Best-effort selector to wait for after render (the listings container). */
  waitForSelector?: string
  /** For URL-paginated listings (e.g. Royal Ballet's ?page=N): total page count.
   *  Each page is loaded in the same browser session; combined HTML is split by
   *  PAGE_BREAK so the extractor sees every page's <main> independently. */
  maxPages?: number
  /** URL query-param name for URL pagination (default 'page'). */
  pageParam?: string
  /**
   * Source-scoped title exclusion. Some house calendars list events outside the
   * company's own art form (the Met's calendar carries ABT ballet + concerts).
   * A matching title is dropped before write — better a missing row than a
   * misattributed one. Distinct from JUNK_TITLE, which is the global junk filter.
   */
  excludeTitle?: RegExp
  /**
   * When a house serves opera AND ballet from ONE mixed calendar (Vienna: the
   * genre URL tag doesn't survive the crawl's month pagination), keep only the
   * rows the extractor classified as this art form — so the opera company never
   * shows a ballet and vice-versa. Uses the LLM's per-row kind, so set this
   * INSTEAD of performanceKind (which would force every row to one kind and
   * defeat the filter).
   */
  filterKind?: 'ballet' | 'opera'
  /**
   * Additional pages to crawl alongside `url`, for houses that publish NO
   * combined season listing — Boston Ballet and Houston Ballet give every
   * production its own detail page and nothing that lists them together, so the
   * set of detail pages IS the listing. All pages render in one browser session
   * and are concatenated with PAGE_BREAK before extraction. `url` stays the
   * canonical source_url (the diff key and provenance link), so adding or
   * removing an entry here never re-keys existing rows.
   */
  extraUrls?: string[]
}

/**
 * Feed URLs discovered by `npm run discover:feeds` (Tier A). Paste the EXACT
 * feed URL from docs/FEED_DISCOVERY.md ("Houses ready to ingest now"). A house
 * whose URL is left blank is skipped (with a notice) — fill it to activate it.
 *
 * iCal/RSS: the URL must be the feed endpoint itself (.ics / .xml / /feed).
 * JSON-LD : the URL is the listing page that embeds <script type=ld+json>.
 */
// (Teatro Colón & Opera Australia RSS were removed: inspect:feed proved them to
//  be news/empty, not performances. Both moved to the render path below.)

/**
 * Source registry — only houses with a verified official feed (Tier A). The old
 * CSS-adapter sources were removed: those houses expose no working feed, and
 * brittle selectors were the road to wrong data. No-feed houses are added later
 * via the AI-extraction path, never by fabrication. Each source is the same
 * SourceConfig contract; feeds parse deterministically with no model call.
 */
const SOURCES: Record<string, SourceConfig> = {
  // JSON-LD embedded in the calendar page — the probe confirmed Event objects.
  // This is the ONLY confirmed real season feed: the German .ics links turned out
  // to be single-event files, and the Teatro Colón / Opera Australia WordPress
  // /feed/ URLs were news/empty (verified via `inspect:feed`). Every other house
  // therefore uses the render path below.
  // Opera-only: the Met calendar also lists ABT ballet (summer season) and
  // concerts/galas at the Opera House. Those are dropped so the Metropolitan
  // Opera page shows only genuine operas. The markers below are specific to the
  // non-opera events and are checked NOT to match real operas (e.g. "Silent
  // Night" and "Lincoln in the Bardo" are operas and survive).
  'metropolitan-opera': {
    companySlug: 'metropolitan-opera',
    url: 'https://www.metopera.org/calendar',
    kind: 'jsonld',
    // metopera.org 403s a plain fetch even from a residential IP (its bot wall
    // demands a real browser). Render the page with headless Chrome first, THEN
    // pull the JSON-LD Event objects out of the rendered HTML — deterministic
    // parse, no model call, but past the 403. extract() still branches on
    // kind:'jsonld', so rendering only changes HOW the HTML is fetched.
    render: true,
    performanceKind: 'opera',
    excludeTitle: /\bABT\b|\bin concert\b|\bconcert\b|\bsymphony\b|\bjubilee\b|\bcelebration\b|\btoast\b|special guest artist|grand finals/i,
  },
  // ABT's "Performances" page renders an empty <main> — the Master Calendar is
  // a client-side FullCalendar widget with NO listing text in the served HTML
  // at all (confirmed via inspect-dump.ts: <body> text was 6,841 chars of pure
  // nav chrome). No amount of HTML-scope fixing or LLM prompting can recover
  // data that was never in the page. Its own calendar.js POSTs to
  // admin-ajax.php?action=get_calendar_events with every category/taxonomy
  // checkbox checked (discovered 2026-07-13 via curl from a residential IP +
  // reading the theme's calendar.js); replicating that POST gets the same
  // JSON the widget renders. Deterministic, no model call — confidence 1.
  'american-ballet-theatre': {
    companySlug: 'american-ballet-theatre',
    url: 'https://www.abt.org/wp-admin/admin-ajax.php',
    kind: 'wp-ajax',
    performanceKind: 'ballet',
    wpAjax: {
      action: 'get_calendar_events',
      categoryLabel: 'Performance',
      params: {
        'event_category[]': ['Performance', 'Special Events', 'Training', 'Community', 'Opportunities', 'Virtual'],
        'filter_events[]': ['24', '26', '25', '28', '30', '27', '29'],
        'filter_performance[]': ['33', '32', '234', '31', '34'],
        'filters_membership[]': ['35', '38', '36', '39', '37'],
        'filter_dancer_training[]': ['42', '41', '40', '43'],
        'filter_teacher_training[]': ['44'],
      },
    },
  },
}

/**
 * No-feed ballet houses whose listings are JavaScript-rendered. These use the
 * local Playwright path (render → AI extract → Telegram review). Fill each
 * house's real what's-on URL to activate it (blank = skipped). Royal Ballet's
 * URL is known from the operator; the others need their season/what's-on URL.
 */
// The old /en/season/ballet URL returns HTTP 404 — it simply doesn't exist, which
// is the whole reason Paris extracted 0 rows for weeks. The real listings live
// under /en/programme/season-YY-YY/shows-<genre> and are SERVER-RENDERED (the
// browser fires no schedule XHR — only analytics), so the normal render + LLM
// path works. NOTE: the season slug is hardcoded and needs a yearly bump.
const PARIS_OPERA_BALLET_LISTING = 'https://www.operadeparis.fr/en/programme/season-26-27/shows-ballet'
const NYCB_LISTING = 'https://www.nycballet.com/season-and-tickets/'
const SF_BALLET_LISTING = 'https://www.sfballet.org/calendar/'

const RENDER_SOURCES: Record<string, SourceConfig> = {
  // Royal Ballet & Royal Opera: same RBO site, different hotFilter.
  // URL-paginated (?page=1/2/3); maxPages:3 loads all pages in one session.
  'royal-ballet': { companySlug: 'royal-ballet', url: 'https://www.rbo.org.uk/tickets-and-events?hotFilter=ballet-and-dance', kind: 'html', render: true, performanceKind: 'ballet', maxPages: 3 },
  // The RBO site serves one calendar for both companies; drop ballet/shared
  // events from the opera filter so Royal Opera shows only genuine opera.
  'royal-opera': { companySlug: 'royal-opera', url: 'https://www.rbo.org.uk/tickets-and-events?hotFilter=opera', kind: 'html', render: true, filterKind: 'opera', maxPages: 3, excludeTitle: ROYAL_OPERA_BALLET_TITLE },
  // Paris Opera — dedicated ballet and opera season pages.
  // filterKind (not performanceKind) so a genre chip the crawler happens to trip
  // can't land operas under the ballet company, as it did at Vienna.
  'paris-opera-ballet': { companySlug: 'paris-opera-ballet', url: PARIS_OPERA_BALLET_LISTING, kind: 'html', render: true, filterKind: 'ballet' },
  'opera-national-de-paris': { companySlug: 'opera-national-de-paris', url: 'https://www.operadeparis.fr/en/programme/season-26-27/shows-opera', kind: 'html', render: true, filterKind: 'opera' },
  // US companies. (american-ballet-theatre moved to SOURCES — wp-ajax, see above)
  'new-york-city-ballet': { companySlug: 'new-york-city-ballet', url: NYCB_LISTING, kind: 'html', render: true, performanceKind: 'ballet' },
  'san-francisco-ballet': { companySlug: 'san-francisco-ballet', url: SF_BALLET_LISTING, kind: 'html', render: true, performanceKind: 'ballet' },
  // German companies — expose only per-event .ics files (no season feed), so
  // render their calendar pages and AI-extract.
  'hamburg-ballett': { companySlug: 'hamburg-ballett', url: 'https://hamburgballett.die-hamburgische-staatsoper.de/en/calendar/ballet', kind: 'html', render: true, performanceKind: 'ballet' },
  'stuttgart-ballet': { companySlug: 'stuttgart-ballet', url: 'https://www.stuttgart-ballet.de/schedule/calendar/', kind: 'html', render: true, performanceKind: 'ballet' },
  'bayerische-staatsoper': { companySlug: 'bayerische-staatsoper', url: 'https://www.staatsoper.de/en/performances.html', kind: 'html', render: true, performanceKind: 'opera' },
  // Austrian companies.
  // Vienna: the /performance-plan/season/ SPA shell serves no listing text; the
  // real data is the server-rendered calendar SEARCH page the site's own
  // frontend loads (found via DevTools Network, 2026-07). Genre-tagged so opera
  // → the opera company and ballet → the ballet company. NOTE: the season slug
  // (2026-27) is hardcoded and needs bumping each new season.
  'wiener-staatsoper': { companySlug: 'wiener-staatsoper', url: 'https://www.wiener-staatsoper.at/en/calendar/search/2026-27/?tags=genres%3Aoper', kind: 'html', render: true, filterKind: 'opera' },
  'wiener-staatsballett': { companySlug: 'wiener-staatsballett', url: 'https://www.wiener-staatsoper.at/en/calendar/search/2026-27/?tags=genres%3Aballette', kind: 'html', render: true, filterKind: 'ballet' },
  // The Vienna State Ballet is resident at BOTH Vienna houses — several of its
  // productions (Masterpieces for Two, Carmen Suite, Marie Antoinette, Max und
  // Moritz) play only at the Volksoper and are absent from the Staatsoper
  // calendar entirely. Same CMS, so the same calendar-search URL shape; ingested
  // into the SAME company, like NNTT's two divisional feeds. filterKind drops
  // the Volksoper's own operetta/musical programming.
  // URL BLANK = skipped. The guessed calendar-search path (same shape as
  // wiener-staatsoper.at, shared CMS) returned a 34-char empty document, so it
  // doesn't exist. Needs the real Volksoper listing URL — the one whose page
  // actually shows Masterpieces for Two / Carmen Suite / Marie Antoinette /
  // Max und Moritz with their dates. Paste it here to activate.
  'wiener-staatsballett-volksoper': { companySlug: 'wiener-staatsballett', url: 'https://www.volksoper.at/schedule/', kind: 'html', render: true, filterKind: 'ballet' },
  // Italian / Danish / Dutch / Canadian / Australian / Japanese companies.
  'teatro-alla-scala': { companySlug: 'teatro-alla-scala', url: 'https://www.teatroallascala.org/en/season/2026-2027/index.html', kind: 'html', render: true },
  // Owner-verified listing URLs (2026-07). Each was checked in a browser to show
  // real titles + dates — the lesson from Paris, whose configured URL was a 404.
  'royal-danish-ballet': { companySlug: 'royal-danish-ballet', url: 'https://www.kglteater.dk/en/ballet/', kind: 'html', render: true, performanceKind: 'ballet' },
  // Season-scoped path; needs a yearly bump like Paris/Vienna.
  'dutch-national-ballet': { companySlug: 'dutch-national-ballet', url: 'https://www.operaballet.nl/en/program/season-26-27/ballet', kind: 'html', render: true, performanceKind: 'ballet' },
  'national-ballet-of-canada': { companySlug: 'national-ballet-of-canada', url: 'https://national.ballet.ca/performances/202627-season/', kind: 'html', render: true, performanceKind: 'ballet' },
  'australian-ballet': { companySlug: 'australian-ballet', url: 'https://australianballet.com.au/whats-on', kind: 'html', render: true, performanceKind: 'ballet' },
  // /en/performance/ is the ENGLISH listing; the old /performances/ path served
  // the Japanese shell with no extractable listing.
  'tokyo-ballet': { companySlug: 'tokyo-ballet', url: 'https://thetokyoballet.com/en/performance/', kind: 'html', render: true, performanceKind: 'ballet' },
  // NNTT's schedule page is a JS shell; the operas load from a plain JSON feed
  // (found via probe:network). Fetch it directly — deterministic, no model call.
  // Titles come from the JP `detail` field; the `url` slug carries the original
  // opera name if an English swap is wanted later.
  'new-national-theatre-tokyo': {
    companySlug: 'new-national-theatre-tokyo',
    url: 'https://www.nntt.jac.go.jp/opera/js/performance.json',
    kind: 'json-api',
    performanceKind: 'opera',
    jsonApi: {
      titleField: 'detail',
      startField: 'startDate',
      endField: 'endDate',
      ticketField: 'ticketurl',
      urlField: 'url',
    },
  },
  // NNTT's ballet division — a parallel JSON feed of the same shape, ingested
  // into the SAME company (type 'both') so the house shows opera + ballet like
  // Teatro alla Scala. Separate source_url keeps the two diffs independent.
  'new-national-theatre-tokyo-ballet': {
    companySlug: 'new-national-theatre-tokyo',
    url: 'https://www.nntt.jac.go.jp/ballet/js/performance.json',
    kind: 'json-api',
    performanceKind: 'ballet',
    jsonApi: {
      titleField: 'detail',
      startField: 'startDate',
      endField: 'endDate',
      ticketField: 'ticketurl',
      urlField: 'url',
    },
  },
  // Teatro Colón & Opera Australia: RSS was news/empty (verified via inspect:feed),
  // so render the real calendar page and AI-extract instead.
  'teatro-colon': { companySlug: 'teatro-colon', url: 'https://teatrocolon.org.ar/calendario/', kind: 'html', render: true, performanceKind: 'opera' },
  'opera-australia': { companySlug: 'opera-australia', url: 'https://opera.org.au/whats-on/', kind: 'html', render: true, performanceKind: 'opera' },

  // --- Tier B expansion (2026-07). Listing URLs verified in a browser by the
  // owner before wiring, the lesson from Paris (whose configured URL was a 404).
  'english-national-ballet': { companySlug: 'english-national-ballet', url: 'https://www.ballet.org.uk/whats-on/', kind: 'html', render: true, performanceKind: 'ballet' },
  'birmingham-royal-ballet': { companySlug: 'birmingham-royal-ballet', url: 'https://www.brb.org.uk/whats-on', kind: 'html', render: true, performanceKind: 'ballet' },
  // Boston publishes NO combined listing — the tickets page links out to one
  // detail page per production, so the SET of detail pages is the listing.
  // Owner-supplied, 2026-07. Update this list each season.
  'boston-ballet': {
    companySlug: 'boston-ballet',
    url: 'https://www.bostonballet.org/home/tickets-performances/',
    kind: 'html',
    render: true,
    performanceKind: 'ballet',
    extraUrls: [
      'https://www.bostonballet.org/performances/fall-experience/',
      'https://www.bostonballet.org/performances/the-nutcracker/',
      'https://www.bostonballet.org/performances/winter-experience/',
      'https://www.bostonballet.org/performances/coppelia/',
      'https://www.bostonballet.org/performances/cinderella/',
      'https://www.bostonballet.org/performances/spring-experience-2027/',
    ],
  },
  // Season-scoped path — needs a yearly bump, like Paris/Vienna/Dutch. The
  // season page omits The Nutcracker (it sells separately), which is why the
  // first crawl returned a season with no Nutcracker at all; its own page is
  // crawled alongside.
  'houston-ballet': {
    companySlug: 'houston-ballet',
    url: 'https://www.houstonballet.org/seasontickets/2026-2027-season/',
    kind: 'html',
    render: true,
    performanceKind: 'ballet',
    extraUrls: ['https://www.houstonballet.org/seasontickets/2026-2027-season/the-nutcracker-2026/'],
  },
  // operan.se is the Royal Swedish OPERA's site; the genre query narrows it to
  // dance, but filterKind guards against opera bleeding in the way it did at Vienna.
  'royal-swedish-ballet': { companySlug: 'royal-swedish-ballet', url: 'https://www.operan.se/en/productions?genres=Ballet&genres=Dance', kind: 'html', render: true, filterKind: 'ballet' },
  'staatsballett-berlin': { companySlug: 'staatsballett-berlin', url: 'https://www.staatsballett-berlin.de/en/schedule.html', kind: 'html', render: true, performanceKind: 'ballet' },

  // --- Tier B, second batch (owner-verified URLs, 2026-08-01) ---
  // PNB sells The Nutcracker off its own page, like Houston — crawl both.
  'pacific-northwest-ballet': {
    companySlug: 'pacific-northwest-ballet',
    url: 'https://www.pnb.org/season/',
    kind: 'html',
    render: true,
    performanceKind: 'ballet',
    extraUrls: ['https://www.pnb.org/nutcracker/'],
  },
  'joffrey-ballet': { companySlug: 'joffrey-ballet', url: 'https://joffrey.org/performances-and-tickets/26-27-season/', kind: 'html', render: true, performanceKind: 'ballet' },
  'washington-ballet': { companySlug: 'washington-ballet', url: 'https://www.washingtonballet.org/2026-27-subscriptions/', kind: 'html', render: true, performanceKind: 'ballet' },
  // One repertoire page serves both arts (the owner's two links were #ballet /
  // #opera anchors on it), so filter rather than force a kind.
  'finnish-national-ballet': { companySlug: 'finnish-national-ballet', url: 'https://oopperabaletti.fi/en/repertoire/', kind: 'html', render: true, filterKind: 'ballet' },
  'hong-kong-ballet': { companySlug: 'hong-kong-ballet', url: 'https://www.hkballet.com/en/see-hkb', kind: 'html', render: true, performanceKind: 'ballet' },
  // opera.hu is the HUNGARIAN State Opera — the spreadsheet had this URL on the
  // Teatro Real row, which is a different house (teatroreal.es, Madrid).
  // Wired to the house the URL actually belongs to; Teatro Real still needs one.
  'hungarian-state-opera': { companySlug: 'hungarian-state-opera', url: 'https://www.opera.hu/en/programme/repertoire/?evad=2026-2027', kind: 'html', render: true },
  'nederlands-dans-theater': { companySlug: 'nederlands-dans-theater', url: 'https://www.ndt.nl/en/visit/calendar/', kind: 'html', render: true, performanceKind: 'ballet' },
  'ballett-zurich': { companySlug: 'ballett-zurich', url: 'https://www.opernhaus.ch/en/spielplan/ballett-2627/', kind: 'html', render: true, performanceKind: 'ballet' },
}

/** All registered sources (feeds + render). `--all` runs every activated one. */
const ALL_SOURCES: Record<string, SourceConfig> = { ...SOURCES, ...RENDER_SOURCES }

interface Args {
  adapter?: string
  all: boolean
  fixture: boolean
  live: boolean
  /**
   * Operator path: extract from HTML the owner saved with their OWN browser into
   * scripts/ingest/.local/<slug>.html. This sidesteps the datacenter-IP 403 wall
   * (ROADMAP #12) entirely — the page was fetched by a real logged-in visitor —
   * and writes pending rows to Supabase for the same Telegram approval gate.
   */
  local: boolean
  selftest: boolean
  /** Bypass the page-hash cache and re-extract even if the page is unchanged —
   *  needed after an EXTRACTION-LOGIC change (the cache only knows the page
   *  didn't change, not that our parser did). */
  force: boolean
}

function parseArgs(argv: string[]): Args {
  const a: Args = { all: false, fixture: false, live: false, local: false, selftest: false, force: false }
  for (let i = 0; i < argv.length; i++) {
    const t = argv[i]
    if (t === '--adapter' || t === '--source') a.adapter = argv[++i]
    else if (t === '--all') a.all = true
    else if (t === '--fixture') a.fixture = true
    else if (t === '--live') a.live = true
    else if (t === '--local') a.local = true
    else if (t === '--selftest') a.selftest = true
    else if (t === '--force') a.force = true
  }
  // --local implies a real write (pending → review), like --live.
  if (!a.fixture && !a.live && !a.local && !a.selftest) a.fixture = true
  return a
}

/**
 * UA for live fetches. Defaults to a real browser string so that public
 * listing/feed pages the operator can open in their own browser are also
 * fetchable from their machine — many houses 403 a bot UA from any IP. This is
 * NOT bot-evasion: we only read pages a browser would, respect robots, and never
 * defeat an active challenge/CAPTCHA. Override with INGEST_UA if needed.
 */
const INGEST_UA =
  process.env.INGEST_UA ??
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36'

/** Where the operator drops browser-saved HTML for the `--local` path. */
const LOCAL_DIR = join(__dirname, '.local')

/**
 * Resolve the saved-HTML file for a source. Accepts a few extensions a browser's
 * "Save As" produces so the operator doesn't have to rename anything:
 *   <slug>.html  ·  <slug>.htm  ·  <slug>.txt
 */
function localPathFor(slug: string): string | null {
  for (const ext of ['html', 'htm', 'txt']) {
    const p = join(LOCAL_DIR, `${slug}.${ext}`)
    if (existsSync(p)) return p
  }
  return null
}

async function loadContent(src: SourceConfig, args: Args): Promise<string> {
  // Operator path: read the page the owner saved from their own browser.
  if (args.local) {
    const p = localPathFor(src.companySlug)
    if (!p) {
      throw new Error(
        `no saved HTML at ${join('scripts/ingest/.local', `${src.companySlug}.html`)} — ` +
          `open ${src.url} in your browser, Save As → "Page Source"/"Web Page, HTML Only", ` +
          `name it ${src.companySlug}.html, and drop it in scripts/ingest/.local/`
      )
    }
    console.log(`  · reading saved HTML: ${p}`)
    return readFile(p, 'utf8')
  }
  if (args.live) {
    // wp-ajax: replicate the calendar widget's own POST — never rendered HTML.
    if (src.kind === 'wp-ajax') {
      if (!src.wpAjax) throw new Error(`${src.companySlug}: kind 'wp-ajax' requires a wpAjax config`)
      // A rolling window, re-computed fresh on every run so the source never
      // goes stale. Start is 45 DAYS IN THE PAST, not today: a production that
      // opened before today (still running) has its true opening night before
      // "now", and starting the window at today would silently truncate it —
      // confirmed live 2026-07-14, Swan Lake's real run is 07-13→07-18 but a
      // today-anchored window recorded 07-14→07-18, one night short. 45 days
      // comfortably covers any ballet/opera run length. End is +14 months out.
      const startDate = new Date()
      startDate.setDate(startDate.getDate() - 45)
      const start = startDate.toISOString().slice(0, 10)
      const endDate = new Date()
      endDate.setMonth(endDate.getMonth() + 14)
      const end = endDate.toISOString().slice(0, 10)

      const body = new URLSearchParams()
      body.append('action', src.wpAjax.action)
      body.append('start', start)
      body.append('end', end)
      for (const [key, values] of Object.entries(src.wpAjax.params)) {
        for (const v of values) body.append(key, v)
      }

      const res = await fetch(src.url, {
        method: 'POST',
        headers: {
          'user-agent': INGEST_UA,
          'content-type': 'application/x-www-form-urlencoded',
          accept: 'application/json, text/javascript, */*; q=0.9',
        },
        body: body.toString(),
      })
      if (!res.ok) throw new Error(`HTTP ${res.status} ${res.statusText}`)
      return res.text()
    }
    // JS-rendered listings need a real browser; static pages/feeds use fetch.
    if (src.render) {
      const renderOpts = {
        ua: INGEST_UA,
        waitForSelector: src.waitForSelector,
        maxPages: src.maxPages,
        pageParam: src.pageParam,
      }
      // No combined listing at this house: crawl url + each production page.
      if (src.extraUrls?.length) {
        return renderPages([src.url, ...src.extraUrls], renderOpts)
      }
      return renderPage(src.url, renderOpts)
    }
    const res = await fetch(src.url, {
      headers: {
        'user-agent': INGEST_UA,
        accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,text/calendar;q=0.9,*/*;q=0.8',
        'accept-language': 'en;q=0.9',
      },
      redirect: 'follow',
    })
    if (!res.ok) throw new Error(`HTTP ${res.status} ${res.statusText}`)
    return res.text()
  }
  // wp-ajax fixtures are the raw JSON response, not a rendered HTML page.
  const ext = src.kind === 'wp-ajax' || src.kind === 'json-api' ? 'json' : 'html'
  return readFile(join(__dirname, '..', 'scrapers', 'fixtures', `${src.companySlug}.${ext}`), 'utf8')
}

/** Extract raw performances by source kind. Confidence: feed/adapter=1.0, LLM=0.85. */
async function extract(src: SourceConfig, content: string): Promise<{ raws: RawPerformance[]; confidence: number }> {
  let raws: RawPerformance[]
  let confidence: number
  if (src.kind === 'wp-ajax') {
    raws = extractWpCalendar(content, src.companySlug, src.wpAjax!.categoryLabel)
    confidence = 1
  } else if (src.kind === 'json-api') {
    raws = extractJsonApi(content, src.companySlug, src.jsonApi!)
    confidence = 1
  } else if (src.kind !== 'html') {
    raws = extractFeed(src.kind, content, src.companySlug)
    confidence = 1
  } else if (src.adapter) {
    raws = src.adapter.parse(content)
    confidence = 1
  } else {
    // Pass the listing URL so the extractor can absolutize booking links into
    // ticket_url (relative hrefs would otherwise be dropped by the normalizer).
    raws = await extractWithLlm(content, src.companySlug, src.url)
    confidence = LLM_CONFIDENCE
  }
  // Feeds (iCal/JSON-LD) carry no discipline field, so stamp the source's
  // declared kind onto any row that didn't set its own. Without this every
  // feed row is rejected by the normalizer ("invalid kind").
  if (src.performanceKind) {
    for (const r of raws) if (!r.kind) r.kind = src.performanceKind
  }
  return { raws, confidence }
}

const companyIdMap = () => new Map(companies.map((c) => [c.slug, c.id]))

/**
 * Obvious non-performance junk that some house calendars expose (e.g. the Met's
 * own "Load Test Prod" sentinel rows dated 2050). Dropped before anything is
 * written — a single fabricated row destroys the trust the product is built on.
 */
const JUNK_TITLE = /\b(load[\s-]*test|test\s*prod(uction)?|lorem ipsum|placeholder|do not (use|book))\b/i

/**
 * Two per-night rows further apart than this are treated as SEPARATE
 * engagements, never bridged into one continuous run. Proven necessary from
 * ABT's Master Calendar: "Swan Lake" plays 06-17→06-20, then a 23-day silence
 * (other ballets rotate through the same rep season), then 07-13→07-18 — same
 * title, same venue, but collapsing them into "06-17→07-18" would tell a
 * traveller they could book any night in that month, when most of those
 * nights aren't Swan Lake at all. 14 days is comfortably below that 23-day
 * gap while still tolerating a normal run's rest days/dark nights.
 */
const MAX_RUN_GAP_DAYS = 14
const DAY_MS = 24 * 60 * 60 * 1000
const daysBetween = (a: string, b: string): number => (new Date(b).getTime() - new Date(a).getTime()) / DAY_MS

/**
 * Collapse rows that share an id into one production per continuous run
 * (earliest start … latest end, split on any gap over MAX_RUN_GAP_DAYS).
 * JSON-LD/iCal/wp-ajax calendars emit ONE event per performance date, so a
 * single run arrives as dozens of same-id rows; without merging, the upsert
 * hits "ON CONFLICT cannot affect row a second time" and the entire batch
 * fails. Splitting on gaps keeps a rotating-repertory season's separate
 * engagements from being reported as one falsely-continuous date range.
 * Split blocks after the first get their id suffixed (`-2`, `-3`, …) so both
 * remain stable, distinct rows across re-runs. Junk titles are filtered here.
 */
function collapseProductions<
  T extends { id: string; title: string; start_date: string; end_date: string; nights?: PerformanceNight[] },
>(
  rows: T[],
  excludeTitle?: RegExp
): { kept: T[]; dropped: number; collapsed: number } {
  const byId = new Map<string, T[]>()
  let dropped = 0
  for (const r of rows) {
    if (
      JUNK_TITLE.test(r.title) ||
      isNonPerformance(r.title) ||
      (excludeTitle && excludeTitle.test(r.title))
    ) {
      dropped += 1
      continue
    }
    const list = byId.get(r.id)
    if (list) list.push(r)
    else byId.set(r.id, [r])
  }

  const merged: T[] = []
  for (const group of byId.values()) {
    group.sort((a, b) => a.start_date.localeCompare(b.start_date))
    let block: T | null = null
    let blockNum = 1
    for (const r of group) {
      if (!block) {
        block = { ...r, nights: r.nights ? [...r.nights] : undefined }
        continue
      }
      if (daysBetween(block.end_date, r.start_date) > MAX_RUN_GAP_DAYS) {
        merged.push(finishNights(block))
        blockNum += 1
        block = { ...r, id: `${r.id}-${blockNum}`, nights: r.nights ? [...r.nights] : undefined }
        continue
      }
      if (r.start_date < block.start_date) block.start_date = r.start_date
      if (r.end_date > block.end_date) block.end_date = r.end_date
      // NIGHTS: a run keeps its nights only if EVERY row in it was a single
      // night. One range row ("12 Sep – 4 Oct") means the page did not list the
      // nights of this run, and a partial list must never pass for the whole.
      block.nights = block.nights && r.nights ? [...block.nights, ...r.nights] : undefined
    }
    if (block) merged.push(finishNights(block))
  }

  // Drop productions that already ENDED — a discovery/travel calendar shows only
  // what a traveller can still book. Filters Vienna's past-season rows (Kallirhoe
  // 2025-10, etc.) that its search page lists alongside the upcoming season.
  const today = new Date().toISOString().slice(0, 10)
  const kept = merged.filter((r) => r.end_date >= today)
  dropped += merged.length - kept.length

  return { kept, dropped, collapsed: rows.length - dropped - kept.length }
}

/**
 * Point a block's nights at the block's own id (split blocks are suffixed
 * `-2`, `-3`…), drop exact repeats (a listing item straddling a chunk split),
 * and sort by date, then curtain.
 */
function finishNights<T extends { id: string; nights?: PerformanceNight[] }>(block: T): T {
  if (!block.nights) return block
  const seen = new Map<string, PerformanceNight>()
  for (const n of block.nights) {
    const key = `${n.date}|${n.start_time ?? ''}`
    const prev = seen.get(key)
    // Two rows for the same night: keep the richer one (cast, time, link).
    if (!prev || (n.cast?.length ?? 0) > (prev.cast?.length ?? 0)) seen.set(key, n)
  }
  // An untimed row for a date that also has a timed row is the same night.
  const timedDates = new Set([...seen.values()].filter((n) => n.start_time).map((n) => n.date))
  const nights = [...seen.values()]
    .filter((n) => n.start_time || !timedDates.has(n.date))
    .map((n) => ({ ...n, performance_id: block.id }))
    .sort((a, b) => a.date.localeCompare(b.date) || (a.start_time ?? '').localeCompare(b.start_time ?? ''))
  return { ...block, nights }
}

/** Per-source outcome — collected into the end-of-run summary. */
interface SourceResult {
  ok: boolean
  line: string
}

/**
 * TRUST GUARD: a run that extracted ZERO productions against a source that
 * already has published rows is almost certainly a broken fetch/extraction
 * (site layout changed, JS didn't render, `<main>` moved, API down) — NOT the
 * house going dark. diffRun() has no way to tell the two apart: it marks every
 * previously-seen id "not present this run" → cancelled either way. Left
 * unguarded, one bad crawl silently un-publishes an entire house's live season
 * (this is exactly what happened to american-ballet-theatre's 4 published
 * rows on 2026-07-13). So: 0 kept + existing rows present == treat the run as
 * FAILED and touch nothing, rather than as "everything cancelled".
 *
 * A house that is genuinely dark (real season end) will keep failing this way
 * every run — which is the correct, safe failure mode: the owner sees a
 * standing "extraction failed" line instead of the site quietly going empty.
 */
export function isFailedExtraction(keptCount: number, existingCount: number): boolean {
  return keptCount === 0 && existingCount > 0
}

/**
 * Consecutive runs a published row must be MISSING before it is cancelled. The
 * crawl's rendered card count varies slightly run-to-run (pagination/network
 * timing), so a one-run absence is usually a flaky render, not a real
 * cancellation. Requiring two misses debounces that flicker; at a once-daily
 * cadence a show must be gone two days running before it leaves the site.
 */
const MISS_THRESHOLD = 2

/** Run one source through the full pipeline. */
async function runSource(src: SourceConfig, args: Args, runId: string): Promise<SourceResult> {
  // --local writes pending rows too, so it needs the Supabase writer like --live.
  const write = args.live || args.local
  const writer = write ? getWriter() : null
  const mode = args.local ? 'local' : args.live ? 'live' : 'fixture'
  console.log(`\n=== ${src.companySlug} (${mode}, ${src.adapter ? 'adapter' : src.kind}) ===`)

  let content: string
  try {
    content = await loadContent(src, args)
  } catch (err) {
    console.warn(`  ! could not load source (${msg(err)}); skipping.`)
    return { ok: false, line: `⚠️ ${src.companySlug}: load failed (${msg(err)})` }
  }

  // Snapshot the existing rows for this source — used both by the cache gate
  // below and by the differ later, so we fetch it once.
  const existing = writer
    ? await fetchExistingForSource(writer, src.url)
    : new Map<string, ExistingRow>()

  // Cache gate: an unchanged page hash means SKIP (no extraction, no LLM spend)
  // — but ONLY when we already have rows stored for this source. A matching hash
  // with zero stored rows means a previous run fetched the page yet failed to
  // extract (model API down / out of credit / a since-fixed bug); we must RETRY,
  // not skip it forever. The hash is persisted only AFTER a successful extraction
  // (below), so a failed/empty run never poisons the cache.
  let autoApprove = false
  let pageHashValue: string | null = null
  if (writer) {
    const state = await getSourceState(writer, src.companySlug)
    autoApprove = state?.auto_approve ?? false
    pageHashValue = pageHash(content)
    if (!args.force && state?.last_hash === pageHashValue && existing.size > 0) {
      console.log(`  · page unchanged since last run, ${existing.size} rows stored — skipping (0 cost)`)
      return { ok: true, line: `· ${src.companySlug}: unchanged` }
    }
    if (args.force && state?.last_hash === pageHashValue) {
      console.log('  · --force: re-extracting despite unchanged page (extraction logic changed)')
    }
    if (state?.last_hash === pageHashValue && existing.size === 0) {
      console.log('  · page unchanged but 0 rows stored — RE-extracting (previous run failed)')
    }
  }

  // Extract → normalize.
  let raws: RawPerformance[]
  let confidence: number
  try {
    const r = await extract(src, content)
    raws = r.raws
    confidence = r.confidence
  } catch (err) {
    console.warn(`  ! extraction threw (${msg(err)}); skipping.`)
    return { ok: false, line: `⚠️ ${src.companySlug}: extraction failed (${msg(err)})` }
  }
  const { valid: allValid, rejected } = normalizeMany(raws, companyIdMap())
  // Genre split for mixed-calendar houses: keep only rows the extractor tagged
  // as this source's art form (Vienna's one calendar carries both).
  const valid = src.filterKind ? allValid.filter((v) => v.kind === src.filterKind) : allValid
  if (src.filterKind && valid.length !== allValid.length) {
    console.log(`  · genre filter (${src.filterKind}): kept ${valid.length}/${allValid.length} rows`)
  }
  // Collapse per-date events into one row per production, and drop junk. This
  // is what makes the upsert safe (no duplicate ids in a batch) and the calendar
  // correct (one entry per production run, not one per night).
  const { kept, dropped, collapsed } = collapseProductions(valid, src.excludeTitle)
  console.log(
    `  parsed ${raws.length} → ${valid.length} valid, ${rejected.length} rejected` +
      ` → ${kept.length} productions (collapsed ${collapsed} dates, dropped ${dropped} junk) (confidence ${confidence})`
  )
  // Surface WHY rows were dropped — essential for diagnosing a source that
  // returns rows but normalizes to zero (almost always a date-format issue).
  if (rejected.length) {
    const sample = rejected.slice(0, 8)
    console.log(`  · rejection reasons (showing ${sample.length}/${rejected.length}):`)
    for (const r of sample) {
      const t = (r.raw.title ?? '?').slice(0, 44)
      console.log(`      - "${t}" [start="${r.raw.start_date ?? ''}" end="${r.raw.end_date ?? ''}"] → ${r.reason}`)
    }
  }

  // Persist the page hash ONLY now that extraction yielded usable productions —
  // so a failed/empty run (0 productions) is retried on the next pass instead of
  // being wrongly cached as "unchanged". This is what lets a re-run skip the
  // companies that already succeeded while re-attempting the ones that didn't.
  if (writer && pageHashValue && kept.length > 0) {
    await saveSourceState(writer, src.companySlug, { last_hash: pageHashValue })
  }

  // TRUST GUARD — see isFailedExtraction() doc comment. A zero-extraction run
  // must never reach diffRun(): diffRun cannot distinguish "this house has
  // nothing this run" from "the crawl broke", and would mark every published
  // row for this source as cancelled.
  if (isFailedExtraction(kept.length, existing.size)) {
    console.warn(
      `  ! extraction returned 0 productions but ${existing.size} row(s) already exist for this source ` +
        `— treating as a FAILED crawl, not a mass cancellation. No rows changed.`
    )
    return { ok: false, line: `⚠️ ${src.companySlug}: extraction failed (0 productions, ${existing.size} preserved)` }
  }

  // Provenance per production row.
  const base = new Map<string, Pick<IngestPerformance, 'source_url' | 'content_hash' | 'confidence'>>()
  for (const v of kept) base.set(v.id, { source_url: src.url, content_hash: contentHash(v), confidence })

  // Resolve entities + enrich performances.
  const resolved = resolveEntities(companies, kept, base)

  // Diff against the DB snapshot for this source (empty offline → all 'new').
  const { rows, cancelled, counts } = diffRun(resolved.performances, existing)

  console.log(
    `  diff: new=${counts.new} date-changed=${counts['date-changed']} ` +
      `price-changed=${counts['price-changed']} unchanged=${counts.unchanged} cancelled=${counts.cancelled}`
  )
  for (const r of rows) console.log(`    ${badge(r.change_kind)} ${r.id}  ${r.title}  ${r.start_date}→${r.end_date}`)
  for (const c of cancelled) console.log(`    ✗ CANCELLED ${c.id}`)

  if (!writer) {
    console.log('  (dry run — set SUPABASE_SERVICE_ROLE_KEY for live writes)')
    return { ok: true, line: `(dry) ${src.companySlug}: ${rows.length} rows` }
  }

  // Write: entities first, then pending performances, then credits, then cancels.
  // CRITICAL: write ONLY changed rows. An 'unchanged' row already exists in the
  // DB exactly as-is; re-upserting it would reset its review_status back to
  // 'pending' (toRow always stamps 'pending'), silently UN-PUBLISHING rows the
  // owner already approved — the root cause of the live site going empty after a
  // re-crawl. Skipping unchanged rows preserves their published state.
  const changed = rows.filter((r) => r.change_kind !== 'unchanged')
  await upsertEntities(writer, resolved)
  const writtenIds = await writePending(writer, changed)
  await upsertCredits(writer, resolved.credits)

  // NIGHTS — staged for review alongside the runs (never published here). The
  // differ may have re-pointed a re-titled run at its existing id, so nights
  // follow the run by title + dates, not by the crawl's own id.
  const nightsByRun = new Map(kept.filter((k) => k.nights?.length).map((k) => [`${k.title}|${k.start_date}|${k.end_date}`, k.nights!]))
  const nightRuns = rows
    .map((r) => ({ id: r.id, nights: nightsByRun.get(`${r.title}|${r.start_date}|${r.end_date}`) }))
    .filter((r) => r.nights)
    .map((r) => ({ id: r.id, nights: r.nights!.map((n) => ({ ...n, performance_id: r.id })) }))
  const nightChanges = await syncNights(writer, nightRuns, src.url)
  if (nightRuns.length || nightChanges.size) {
    console.log(
      `  nights: ${nightRuns.length}/${rows.length} runs list their nights` +
        (nightChanges.size ? ` · ${nightChanges.size} with changes to review` : ' · no night changes')
    )
    for (const [id, c] of nightChanges) console.log(`    🌙 ${id}  ${describeNightCounts(c)}`)
  }

  // Cancellation debounce (migration 006): every row seen this run has its miss
  // streak reset; a row absent this run is only cancelled once it has been
  // missing MISS_THRESHOLD runs in a row — so a single flaky render can't
  // un-publish a real, still-running show.
  await markSeen(writer, rows.map((r) => r.id))
  const cancelIds = await bumpMisses(
    writer,
    cancelled.map((c) => ({ id: c.id, miss_count: existing.get(c.id)?.miss_count })),
    MISS_THRESHOLD
  )
  await markCancelledPending(writer, cancelIds)
  const cancelledNow = cancelled.filter((c) => cancelIds.includes(c.id))
  const heldCount = cancelled.length - cancelledNow.length
  console.log(
    `  ↑ wrote ${writtenIds.length} pending rows (+${cancelledNow.length} cancelled` +
      `${heldCount ? `, ${heldCount} missing held <${MISS_THRESHOLD} runs` : ''}, ` +
      `${rows.length - changed.length} unchanged preserved) to Supabase`
  )

  const chatId = process.env.TELEGRAM_CHAT_ID ?? null

  // AUTO-APPROVE (earned): a trusted source whose run is ALL new additions, at
  // high confidence, with no date changes or cancellations, publishes directly
  // with a notify-only summary. Anything else routes to manual review.
  const autoEligible =
    autoApprove &&
    confidence >= 0.9 &&
    cancelledNow.length === 0 &&
    changed.length > 0 &&
    changed.every((r) => r.change_kind === 'new') &&
    // A change to nights of a run already live (cast, time, a dropped night)
    // always goes to the owner — auto-approve only ever ADDS.
    [...nightChanges.keys()].every((id) => changed.some((r) => r.id === id))

  if (autoEligible) {
    // Earned trust buys a source the right to skip the OWNER, never the guard.
    // Eligibility turns on confidence and change kind — neither of which rules out
    // a year-0026 date, the exact artefact partitionForPublish exists to catch.
    // This is the one publish path with no human between the parser and the site,
    // so it is the one that can least afford to be unguarded.
    const { publishIds: safeIds, hideIds, hidden } = partitionForPublish(
      changed.map((r) => ({
        id: r.id,
        title: r.title,
        start_date: r.start_date,
        end_date: r.end_date,
        change_kind: r.change_kind ?? 'new',
      }))
    )
    await publishIds(writer, safeIds)
    if (hideIds.length) await rejectIds(writer, hideIds)
    // Nights ride with their runs, through the same night guard.
    const nightResult = await publishNightsFor(writer, safeIds)
    if (nightResult.published || nightResult.hidden.length) console.log(`  ✓ nights: ${describeNightPublish(nightResult)}`)
    const withheld = describeHidden(hidden)
    console.log(
      `  ✓ auto-approved ${safeIds.length} new rows (trusted source)` +
        (withheld ? `, withheld ${withheld}` : '')
    )
    if (chatId) {
      const name = companies.find((c) => c.slug === src.companySlug)?.name ?? src.companySlug
      await sendNotice(
        chatId,
        `✅ *${name}* — ${safeIds.length} new auto-published (run ${runId})` +
          (withheld ? `\n_Withheld: ${withheld}._` : '')
      ).catch(() => {})
    }
    return { ok: true, line: `✅ ${src.companySlug}: ${safeIds.length} auto-published` }
  }

  // One Telegram digest per company per run — only when something changed. Only
  // rows that ACTUALLY cancelled (past the miss debounce) go in the digest;
  // still-held misses are silent until they cross the threshold.
  // Runs whose only change is in their nights are part of the batch too, so
  // approving it reaches them.
  const nightOnly = [...nightChanges.keys()].filter((id) => !changed.some((r) => r.id === id) && !cancelledNow.some((c) => c.id === id))
  const allIds = [...changed.map((r) => r.id), ...cancelledNow.map((c) => c.id), ...nightOnly]
  if (allIds.length > 0) {
    const batchId = `${runId}:${src.companySlug}`
    const lines: DigestLine[] = [
      ...changed.map((r) => ({
        change_kind: r.change_kind,
        title: r.title,
        start_date: r.start_date,
        end_date: r.end_date,
        was: r.change_kind === 'date-changed' ? existing.get(r.id)?.start_date : undefined,
        kind: r.kind,
        price: r.price_range,
        confidence: r.confidence,
      })),
      ...cancelledNow.map((c) => ({ change_kind: 'cancelled', title: c.id, start_date: c.start_date, end_date: c.end_date })),
      ...[...nightChanges].map(([id, c]) => {
        const r = rows.find((x) => x.id === id)
        return {
          change_kind: 'nights',
          title: r?.title ?? id,
          start_date: r?.start_date ?? '',
          end_date: r?.end_date ?? '',
          kind: r?.kind,
          note: describeNightCounts(c),
        }
      }),
    ]
    let messageId: string | null = null
    if (chatId) {
      const companyName = companies.find((c) => c.slug === src.companySlug)?.name ?? src.companySlug
      const text = formatDigest({ companyName, runId, batchId, lines, sourceUrl: src.url, confidence })
      try {
        messageId = await sendDigest(chatId, text, batchId, src.url)
      } catch (err) {
        console.warn(`  ! telegram digest failed: ${msg(err)}`)
      }
    }
    await recordBatch(writer, {
      id: batchId,
      company_slug: src.companySlug,
      run_id: runId,
      telegram_chat_id: chatId,
      telegram_message_id: messageId,
      performance_ids: allIds,
      counts,
    })
  }
  const pendingN = changed.length + cancelledNow.length + nightOnly.length
  return {
    ok: true,
    line: pendingN > 0 ? `📝 ${src.companySlug}: ${pendingN} pending review` : `· ${src.companySlug}: no changes`,
  }
}

/** Offline proof that the differ tags every change kind correctly. */
function selftest(): void {
  console.log('=== differ self-test ===')
  const mk = (over: Partial<IngestPerformance>): IngestPerformance => ({
    id: 'p-x',
    company_id: 'c',
    company_slug: 'royal-ballet',
    title: 'Swan Lake',
    kind: 'ballet',
    start_date: '2026-09-12',
    end_date: '2026-10-04',
    is_featured: false,
    content_hash: '',
    confidence: 1,
    ...over,
  })
  const a = mk({ id: 'p-a' })
  const b = mk({ id: 'p-b' })
  const c = mk({ id: 'p-c', price_range: '£20–£100' })
  for (const r of [a, b, c]) r.content_hash = contentHash(r)

  const existing = new Map<string, ExistingRow>([
    ['p-b', { id: 'p-b', content_hash: 'STALE', start_date: '2026-12-08', end_date: '2026-12-30', price_range: null }],
    ['p-c', { id: 'p-c', content_hash: 'STALE', start_date: '2026-09-12', end_date: '2026-10-04', price_range: '£10–£50' }],
    ['p-gone', { id: 'p-gone', content_hash: 'x', start_date: '2026-01-01', end_date: '2026-01-02', price_range: null }],
  ])

  const { rows, cancelled, counts } = diffRun([a, b, c], existing)
  for (const r of rows) console.log(`  ${badge(r.change_kind)}  ${r.id}`)
  for (const c2 of cancelled) console.log(`  ✗ CANCELLED  ${c2.id}`)

  const ok =
    rows.find((r) => r.id === 'p-a')?.change_kind === 'new' &&
    rows.find((r) => r.id === 'p-b')?.change_kind === 'date-changed' &&
    rows.find((r) => r.id === 'p-c')?.change_kind === 'price-changed' &&
    counts.cancelled === 1
  console.log(ok ? '\n  ✓ all change kinds classified correctly' : '\n  ✗ classification FAILED')

  // Trust guard: 0 extracted + published rows already present must be flagged
  // as a failed crawl BEFORE it ever reaches diffRun — never as a mass cancel.
  const guardOk =
    isFailedExtraction(0, 4) === true &&
    isFailedExtraction(0, 0) === false &&
    isFailedExtraction(3, 4) === false
  console.log(
    guardOk
      ? '  ✓ zero-extraction guard blocks a false mass-cancellation'
      : '  ✗ zero-extraction guard FAILED'
  )

  // Title drift: the LLM re-words the SAME production between runs, so its
  // title-derived id changes ("TanzTanzTanz" → "Tanz Tanz"). Without a rescue
  // that lands on the site twice — once as new, once awaiting cancellation.
  const drifted = mk({ id: 'p-tanz-tanz', start_date: '2027-01-10', end_date: '2027-01-11' })
  drifted.content_hash = contentHash(drifted)
  const driftExisting = new Map<string, ExistingRow>([
    ['p-tanztanztanz', { id: 'p-tanztanztanz', content_hash: 'STALE', start_date: '2027-01-10', end_date: '2027-01-11', price_range: null }],
    // Same company, different dates — must NOT be claimed by the rescue.
    ['p-other', { id: 'p-other', content_hash: 'y', start_date: '2027-05-01', end_date: '2027-05-09', price_range: null }],
  ])
  const drift = diffRun([drifted], driftExisting)
  const driftOk =
    drift.rows.length === 1 &&
    drift.rows[0].id === 'p-tanztanztanz' &&
    drift.rows[0].change_kind !== 'new' &&
    drift.counts.cancelled === 1 &&
    drift.cancelled[0]?.id === 'p-other'
  console.log(
    driftOk
      ? '  ✓ title-drift rescue keeps a re-titled production as ONE row'
      : '  ✗ title-drift rescue FAILED'
  )
  // NIGHTS: per-night rows collapse into ONE run that keeps every night; a run
  // with any range row keeps none (a partial list must never pass for the whole);
  // a gap split gives each block its own nights under its own id.
  const night = (date: string, time: string | null, cast: string[] = []) => {
    const r = normalizeMany(
      [{ company_slug: 'royal-ballet', title: 'The Nutcracker', kind: 'ballet', start_date: date, start_time: time ?? undefined, cast: cast.map((name) => ({ name })) }],
      companyIdMap()
    ).valid[0]
    return r
  }
  const nightRows = [
    night('2099-12-12', '19:30'),
    night('2099-12-12', '14:00'),
    night('2099-12-12', null), // same date already timed → folded away
    night('2099-12-14', '7.30pm', ['A. Dancer']),
    night('2099-12-14', '7.30pm'), // duplicate across chunks → richer one kept
    night('2099-12-31', '19:30'), // 17-day gap → second run
  ]
  const nk = collapseProductions(nightRows).kept
  const first = nk.find((k) => !k.id.endsWith('-2'))
  const second = nk.find((k) => k.id.endsWith('-2'))
  const rangeMix = collapseProductions([
    night('2099-12-12', '19:30'),
    { ...night('2099-12-13', null), end_date: '2099-12-20', nights: undefined },
  ]).kept[0]
  const nightsOk =
    nk.length === 2 &&
    first?.nights?.map((n) => `${n.date} ${n.start_time}`).join(',') === '2099-12-12 14:00,2099-12-12 19:30,2099-12-14 19:30' &&
    first.nights?.[2].cast?.[0]?.name === 'A. Dancer' &&
    first.nights.every((n) => n.performance_id === first.id) &&
    second?.nights?.length === 1 &&
    second.nights[0].performance_id === second.id &&
    rangeMix.nights === undefined
  console.log(
    nightsOk
      ? '  ✓ per-night rows keep their nights through the run merge (times, cast, gap split)'
      : '  ✗ night collapse FAILED'
  )
  if (!ok || !guardOk || !driftOk || !nightsOk) process.exit(1)
}

const badge = (k?: string) =>
  k === 'new' ? '+ NEW   ' : k === 'date-changed' ? '~ DATE  ' : k === 'price-changed' ? '~ PRICE ' : k === 'cancelled' ? '✗ CANCEL' : '· same  '
const msg = (e: unknown): string => {
  if (e instanceof Error) return e.message
  if (typeof e === 'object' && e !== null) {
    const o = e as Record<string, unknown>
    return (o.message as string) ?? (o.code as string) ?? JSON.stringify(e)
  }
  return String(e)
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2))
  if (args.selftest) return selftest()

  const selected = args.all
    ? Object.values(ALL_SOURCES)
    : args.adapter && ALL_SOURCES[args.adapter]
      ? [ALL_SOURCES[args.adapter]]
      : []

  // Skip feed houses whose URL has not been pasted in yet (blank = not ready).
  const targets = selected.filter((s) => {
    if (s.url && s.url.trim()) return true
    const how = s.render
      ? "set its what's-on URL in RENDER_SOURCES"
      : 'paste its feed URL from docs/FEED_DISCOVERY.md'
    console.warn(`  · ${s.companySlug}: source URL not set — ${how} to activate.`)
    return false
  })

  if (selected.length === 0) {
    console.error(
      `Usage: tsx scripts/ingest/run-ingest.ts --all [--fixture|--live|--local]\n` +
        `       tsx scripts/ingest/run-ingest.ts --source <name> [--fixture|--live|--local]\n` +
        `       tsx scripts/ingest/run-ingest.ts --selftest\n\n` +
        `  --local  extract from HTML you saved into scripts/ingest/.local/<slug>.html\n` +
        `           (your own browser fetched it → no datacenter-IP 403). Writes\n` +
        `           pending rows for Telegram approval, exactly like --live.\n\n` +
        `Sources: ${Object.keys(ALL_SOURCES).join(', ')}`
    )
    process.exit(args.adapter ? 1 : 0)
  }

  const runId = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')
  let anyFailed = false
  const summary: string[] = []
  for (const src of targets) {
    try {
      const res = await runSource(src, args, runId)
      summary.push(res.line)
      if (!res.ok) anyFailed = true
    } catch (err) {
      anyFailed = true
      summary.push(`⚠️ ${src.companySlug}: crashed (${msg(err)})`)
      console.warn(`  ! ${src.companySlug} failed: ${msg(err)}`)
    }
  }

  // End-of-run report — one Telegram message so the owner sees the whole crawl
  // at a glance (auto-published, pending, skipped, errors).
  console.log(`\n=== run ${runId} summary ===\n${summary.join('\n')}`)
  if (args.live || args.local) {
    const chatId = process.env.TELEGRAM_CHAT_ID
    if (chatId) {
      await sendNotice(chatId, `🗂 *Ingest run ${runId}*\n${summary.join('\n')}`).catch(() => {})
    }
  }
  process.exit(args.fixture && anyFailed ? 1 : 0)
}

main().catch((err) => {
  console.error('Ingestion run crashed:', msg(err))
  process.exit(1)
})
