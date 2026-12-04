/**
 * Title-based content filters shared by the ingest pipeline and the cleanup tool.
 *
 * These encode editorial decisions about what belongs on a PERFORMANCE calendar:
 *   • NON_PERFORMANCE_TITLE — talks, insights and behind-the-scenes events that
 *     some house calendars list alongside real performances (the owner chose to
 *     exclude these). Galas, school shows, tours and classes are intentionally
 *     NOT matched — they are kept.
 *   • ROYAL_OPERA_BALLET_TITLE — the Royal Opera House publishes one calendar for
 *     both companies, so ballet / shared events leak onto the Royal Opera filter.
 *     These titles belong to Royal Ballet only and are dropped from Royal Opera.
 *
 * Keeping them here (not inline) lets run-ingest filter them on the way IN and
 * clean-published reject any that were already written, from one definition.
 */

/**
 * Talks / insights / behind-the-scenes — not performances.
 *
 * Second line added 2026-07-14 from a real review pass: retail / education /
 * social / backstage-tour items a curated performance calendar shouldn't list
 * as shows a traveller comes to WATCH — costume sales, guided tours
 * (German "Führung"), open adult classes, and the "Ballett & Brezeln" social.
 * This narrows the earlier "tours and classes are kept" default to exclude
 * only these clearly-non-viewable items; galas, school SHOWS, and staged
 * matinees are still deliberately kept. Owner-overridable — delete the second
 * line to restore the previous keep-everything behaviour.
 */
export const NON_PERFORMANCE_TITLE =
  /behind the scenes|insight|insider|tester|click in|kantinentalk|\btalk\b|eintauchen|open house|study day|meet the (artist|choreographer|dancer|cast|company)|im gespräch|q ?& ?a/i

// NOTE on "Führung": German compounds it, so a plain /führung/ would wrongly
// match "Aufführung" (= a performance) and "Uraufführung" (= a premiere). Match
// only the guided-tour compounds + standalone word, never the -aufführung forms.
// "company class" / "zum zuschauen" (German: "training to watch") added
// 2026-07-28 from the Tier B review pass — Staatsballett Berlin and the Royal
// Swedish Ballet list open training sessions in the same feed as their shows.
// "Relaxed Performance" is deliberately NOT matched: it is a real, staged
// performance adapted for neurodivergent audiences.
// Third pass 2026-12-02 from the 311-row stale queue: children's/adult classes
// by age band, summer-intensive showings, exhibition & costume-design tours,
// "Sip and Sketch", tea dances, public rehearsals ("Öffentliche Probe"),
// Bayerische Staatsoper's "Ballett extra" talk series, ballet conversations
// ("Ballettgespräch") and documentary screenings.
const NON_VIEWABLE_TITLE =
  /classes for ages|pre-ballet|summer intensive|exhibition tour|costume design tour|sip and sketch|tea dance|[öo]ffentliche probe|ballett extra|ballett\W*gespr[äa]ch|dokumentarfilm|documentary|costume sale|kost[üu]mverkauf|ballettf[üu]hrung|opernf[üu]hrung|hausf[üu]hrung|\bf[üu]hrung\b|guided tour|adult ballet|adult class|open class|public class|offene klasse|company class|zum zuschauen|brezeln|\bpretzel|\bworkshop\b|werkstatt|patenklasse|tanz für mich|sneak.?klub/i

// Fourth pass 2026-12-03 from the first full 37-house crawl: open trainings,
// open studios, pre-performance talks (plural — \btalk\b misses "Talks"),
// advent calendars, family mornings, chamber-music recitals (not ballet/opera),
// and short house-series names that are never a staged work on their own.
const NON_SHOW_EVENT =
  /public training|open(es)? (studio|training)|offenes training|pre[- ]?performance talks?|\btalks\b|^\s*(werk)?einf[üu]hrung(svortrag)?\b|adventskalender|advent calendar|family morning|familienvormittag|chamber music|kammermusik|^\s*(forum|tanztanz|ballettwerkstatt|matinee)\s*$/i

// Fifth pass 2026-12-04 from the review of the 242-row queue: lunchtime
// recitals, "Nightcap" / "Dance Along" events, a bare "Sensory-Friendly
// Performance" with no work named, touring dates in OTHER cities (a traveller
// would go to the wrong place), studio-company college tours, and family
// add-ons. Real touring productions at a house's own venue are not affected.
const NOT_AT_HOME_OR_NOT_A_SHOW =
  /live at lunch|nightcap|dance[- ]?alongs?|^\s*sensory-friendly performance\s*$|international tour\b|\bon tour\b|tanz(tanz)+|\bstudio company at\b|^\s*abt ?kids\s*$|^\s*abt for all\s*$/i

// Sixth pass 2026-12-04, from the published set: introductory matinees
// ("Matinee zu …"), the Vienna State Opera's children's building tour
// ("Geheimmission Zauberflöte"), and NNTT regional tour stops ("…兵庫公演").
const NOT_A_SHOW_OR_REGIONAL = /^\s*matinee zu\b|geheimmission|兵庫公演|地方公演|巡回公演/i

/** Ballet / shared RBO events that must not appear under the Royal Opera. */
export const ROYAL_OPERA_BALLET_TITLE =
  /next generation festival|live at lunch|marianela|carlos acosta/i

/** True when a title is a talk / behind-the-scenes event, not a performance. */
export function isNonPerformance(title: string): boolean {
  return (
    NON_PERFORMANCE_TITLE.test(title) ||
    NON_VIEWABLE_TITLE.test(title) ||
    NON_SHOW_EVENT.test(title) ||
    NOT_AT_HOME_OR_NOT_A_SHOW.test(title) ||
    NOT_A_SHOW_OR_REGIONAL.test(title)
  )
}

/**
 * Visiting companies a house hosts in its own listings. They are real shows,
 * but they are NOT this company's season — listing them under it misattributes
 * them (2026-12-03 crawl: Ballet Black and London City Ballet under the Royal
 * Ballet). Keyed by company slug; extend as new guests appear.
 */
const GUEST_COMPANY_TITLE: Record<string, RegExp> = {
  'royal-ballet': /ballet black|london city ballet|guest company|visiting company/i,
  'royal-danish-ballet': /g[öo]teborgsoperans|danskompani/i,
  // Opera Australia also sells musicals and orchestral concerts — not opera.
  'opera-australia': /my fair lady|les mis[ée]rables|\bsymphony no|great opera hits/i,
}

/**
 * Houses that list their touring dates next to their home season. A row whose
 * venue is known and is NOT one of these is a tour stop in another city — real,
 * but filed under the wrong city for a traveller. Unknown venue → kept.
 */
const HOME_VENUE: Record<string, RegExp> = {
  'american-ballet-theatre': /koch theater|metropolitan opera house/i,
}

/** True when the row's venue is known and is not the company's home venue. */
export function isAwayVenue(companySlug: string, venue: string | null | undefined): boolean {
  const home = HOME_VENUE[companySlug]
  return Boolean(home && venue && venue.trim() && !home.test(venue))
}

/** Title folded for duplicate detection: no article, year, case or punctuation. */
function dupKey(title: string): string {
  return title
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/^\s*(the|a|an|la|le|les|il|lo|der|die|das|el)\s+/, '')
    .replace(/\b(19|20)\d{2}\b/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, '')
}

interface DupRow {
  id: string
  title: string
  start_date: string
  end_date: string | null
}

/**
 * Ids of rows that duplicate another row of the same company: same work (title
 * equal, or one title a prefix of the other once folded) and a date range lying
 * inside the other's. E.g. "Nutcracker 24–25 Jan" inside "The Nutcracker 16–25
 * Jan", or "2027 Opening Night Gala Performance" vs "2027 Opening Night Gala".
 * Of two identical ranges, the longer title goes. Only rows in `candidates`
 * are ever returned; `others` are compared against but never dropped.
 */
export function findDuplicates<T extends DupRow>(candidates: T[], others: DupRow[] = []): string[] {
  const all = [...candidates, ...others.filter((o) => !candidates.some((c) => c.id === o.id))]
  const out = new Set<string>()
  for (const a of candidates) {
    const ka = dupKey(a.title)
    if (ka.length < 5) continue
    const aEnd = a.end_date ?? a.start_date
    for (const b of all) {
      if (b.id === a.id || out.has(b.id)) continue
      const kb = dupKey(b.title)
      if (kb.length < 5) continue
      if (!(ka === kb || ka.startsWith(kb) || kb.startsWith(ka))) continue
      const bEnd = b.end_date ?? b.start_date
      const inside = a.start_date >= b.start_date && aEnd <= bEnd
      if (!inside) continue
      const same = a.start_date === b.start_date && aEnd === bEnd
      if (same && (a.title.length < b.title.length || (a.title.length === b.title.length && a.id < b.id))) continue
      out.add(a.id)
      break
    }
  }
  return [...out]
}

/**
 * A ballet company and the opera company sharing its house. The house's listing
 * can put an opera under the ballet company too (2026-12-04: twelve Paris operas
 * under paris-opera-ballet, several with another production's dates). A ballet
 * row whose work also exists under the sibling opera company is misfiled.
 */
const OPERA_SIBLING: Record<string, string> = {
  'paris-opera-ballet': 'opera-national-de-paris',
  'royal-ballet': 'royal-opera',
  'wiener-staatsballett': 'wiener-staatsoper',
}

interface CompanyRow {
  id: string
  company_slug: string
  title: string
}

/** Ids of ballet-company rows whose title is an opera of the sibling opera company. */
export function findMisfiled(rows: CompanyRow[]): string[] {
  const out: string[] = []
  for (const r of rows) {
    const sibling = OPERA_SIBLING[r.company_slug]
    if (!sibling) continue
    const k = dupKey(r.title)
    if (k.length < 4) continue
    if (rows.some((o) => o.company_slug === sibling && dupKey(o.title) === k)) out.push(r.id)
  }
  return out
}

/** True when a row should be dropped from the given company (editorial rules). */
export function isExcludedForCompany(companySlug: string, title: string): boolean {
  if (isNonPerformance(title)) return true
  if (companySlug === 'royal-opera' && ROYAL_OPERA_BALLET_TITLE.test(title)) return true
  if (GUEST_COMPANY_TITLE[companySlug]?.test(title)) return true
  return false
}
