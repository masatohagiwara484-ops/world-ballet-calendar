/**
 * Per-company season summary for list surfaces (companies directory, home):
 * how many runs are still ahead and which one opens next. One pass over the
 * dataset; derived, never stored.
 */
import { getPerformances } from './data'
import { todayISO } from './dates'

export interface CompanyStats {
  /** Runs still playing on or after today. */
  upcoming: number
  /** The soonest run that opens on or after today. */
  next: { title: string; date: string } | null
}

export async function getCompanyStats(): Promise<Record<string, CompanyStats>> {
  const performances = await getPerformances()
  const today = todayISO()
  const out: Record<string, CompanyStats> = {}
  for (const p of performances) {
    if (p.end_date < today) continue
    const s = (out[p.company_slug] ??= { upcoming: 0, next: null })
    s.upcoming += 1
    if (p.start_date >= today && (!s.next || p.start_date < s.next.date)) {
      s.next = { title: p.title, date: p.start_date }
    }
  }
  return out
}
