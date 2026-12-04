import { addDays, format, parseISO } from 'date-fns'
import { renderWeekCard, OG_SIZE, OG_CONTENT_TYPE } from '@/lib/og'
import { getThisWeek } from '@/lib/this-week'
import { eligibleRuns, milestoneOf, selectRuns, type PostWeek } from '@/lib/social/week-pack'

export const alt = 'This week on stage — première'
export const size = OG_SIZE
export const contentType = OG_CONTENT_TYPE
export const revalidate = 3600

export default async function Image() {
  const { start, end, rangeLabel, performances } = await getThisWeek()
  // Same selection + nights rules as the Instagram post: openings and final
  // performances first, published-night runs with no night this week dropped,
  // and each row's date a true statement (never a run span read as nightly).
  // getThisWeek's `end` is inclusive (the page lists runs through that day).
  const week: PostWeek = { start, end, endExclusive: format(addDays(parseISO(end), 1), 'yyyy-MM-dd'), label: rangeLabel }
  const { runs } = eligibleRuns(performances, week)
  const top = selectRuns(runs, week, { max: 3 })
  return renderWeekCard({
    rangeLabel,
    total: runs.length,
    allVerified: top.length > 0 && top.every((p) => !!p.last_verified),
    items: top.map((p) => ({
      date: milestoneOf(p, week).short,
      title: p.title,
      company: `${p.company.name} · ${p.company.city}`,
      kind: p.kind,
    })),
  })
}
