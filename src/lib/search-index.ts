/**
 * Instant search — the typeahead's index and ranking. Pure and client-safe.
 *
 * The server builds a small index of everything worth jumping to (cities,
 * companies, works, runs still ahead, artists) once per hour
 * (`/api/search-index`); the browser ranks it as you type, so "p" shows Paris,
 * Paris Opera Ballet, Prague… with no round trip.
 */

export type EntryType = 'city' | 'company' | 'work' | 'performance' | 'person'

export interface SearchEntry {
  type: EntryType
  label: string
  /** Second line: "France · 12 on stage", "Paris Opera Ballet · Paris · 5–31 Dec". */
  sub: string
  href: string
  /** Runs ahead (cities, companies, works) — ranks ties, never shown as a promise. */
  count: number
  /** Extra folded words that also match: local name, city, country, composer… */
  also?: string
}

export interface SearchIndex {
  generated: string
  entries: SearchEntry[]
}

/** Lower-case, accents stripped, punctuation to spaces: "Opéra-Comique" → "opera comique". */
export function fold(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[’'`]/g, '')
    .replace(/[^a-z0-9぀-ヿ㐀-鿿]+/g, ' ')
    .trim()
}

export const GROUP_ORDER: EntryType[] = ['city', 'company', 'work', 'performance', 'person']
export const GROUP_LABEL: Record<EntryType, string> = {
  city: 'Cities',
  company: 'Companies',
  work: 'Works',
  performance: 'Performances',
  person: 'Artists',
}
const GROUP_LIMIT: Record<EntryType, number> = { city: 3, company: 4, work: 4, performance: 4, person: 3 }

/**
 * How well one entry answers the query (lower is better; null = no match).
 *   0 the name starts with the whole query
 *   1 every query word starts a word of the name
 *   2 … of the name or its other words (local name, city, composer) — 3+ letters
 *   3 the name contains the query (3+ letters)
 */
export function scoreEntry(e: SearchEntry, q: string): number | null {
  const name = fold(e.label)
  if (!q) return null
  if (name.startsWith(q)) return 0
  const tokens = q.split(' ').filter(Boolean)
  const nameWords = name.split(' ')
  const startsIn = (words: string[], t: string) => words.some((w) => w.startsWith(t))
  if (tokens.every((t) => startsIn(nameWords, t))) return 1
  // Other words (city, composer, local name) only from 3 letters — otherwise
  // "p" would list every performance in Paris.
  if (q.length < 3) return null
  const allWords = [...nameWords, ...fold(e.also ?? '').split(' ')]
  if (tokens.every((t) => startsIn(allWords, t))) return 2
  if (q.length >= 3 && name.includes(q)) return 3
  return null
}

export interface ResultGroup {
  type: EntryType
  label: string
  items: SearchEntry[]
}

/** Grouped results in a fixed order: cities, companies, works, performances, artists. */
export function searchEntries(entries: SearchEntry[], query: string): ResultGroup[] {
  const q = fold(query)
  if (!q) return []
  const scored = new Map<EntryType, { e: SearchEntry; s: number }[]>()
  for (const e of entries) {
    const s = scoreEntry(e, q)
    if (s == null) continue
    const list = scored.get(e.type) ?? []
    list.push({ e, s })
    scored.set(e.type, list)
  }
  return GROUP_ORDER.flatMap((type) => {
    const list = scored.get(type)
    if (!list?.length) return []
    list.sort((a, b) => a.s - b.s || b.e.count - a.e.count || a.e.label.localeCompare(b.e.label))
    return [{ type, label: GROUP_LABEL[type], items: list.slice(0, GROUP_LIMIT[type]).map((x) => x.e) }]
  })
}
