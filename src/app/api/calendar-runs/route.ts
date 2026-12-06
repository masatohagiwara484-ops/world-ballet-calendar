import { NextResponse } from 'next/server'
import { getPerformances } from '@/lib/data'
import { todayISO } from '@/lib/dates'
import { prepareRuns } from '@/lib/season'
import { slimRun } from '@/lib/day-calendar'

/** The day-by-day calendar's runs (published rows only, via the data layer) — rebuilt at most hourly. */
export const revalidate = 3600

export async function GET() {
  const today = todayISO()
  const rows = await getPerformances({ start_date: today })
  return NextResponse.json({ today, runs: prepareRuns(rows, today).map(slimRun) })
}
