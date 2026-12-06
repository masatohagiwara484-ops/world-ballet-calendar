/**
 * Day-by-day calendar self-test (src/lib/day-calendar.ts) — offline, runs in CI.
 *   npm run calendar:selftest
 * The rule under test: a dot is a published night, never a date inside a run.
 */
import assert from 'node:assert/strict'
import {
  daysWithNights,
  filterRuns,
  isISODate,
  monthGrid,
  nightIndex,
  quickRange,
  runsToConfirm,
  selectionLabel,
  shiftMonth,
} from '../src/lib/day-calendar'
import type { Run } from '../src/lib/season'

const company = (city: string, cc: string) =>
  ({ slug: city.toLowerCase(), name: `${city} Ballet`, type: 'ballet', city, country: city, country_code: cc }) as Run['company']

const run = (id: string, start: string, end: string, extra: Partial<Run> = {}, c = company('Paris', 'fr')): Run =>
  ({ id, title: id, kind: 'ballet', start_date: start, end_date: end, company: c, ...extra }) as Run

const night = (date: string, start_time: string | null, status: 'scheduled' | 'sold_out' | 'cancelled' = 'scheduled') => ({
  performance_id: 'x',
  date,
  start_time,
  status,
})

const published = run('Giselle', '2026-12-01', '2026-12-20', {
  nights: [night('2026-12-04', '19:30'), night('2026-12-06', '14:30'), night('2026-12-06', '20:00', 'sold_out'), night('2026-12-10', null, 'cancelled')],
})
const tbc = run('Onegin', '2026-12-05', '2026-12-31')
const tokyo = run('Coppélia', '2026-12-01', '2026-12-31', { kind: 'opera' } as Partial<Run>, company('Tokyo', 'jp'))
const runs = [published, tbc, tokyo]

let passed = 0
const t = (name: string, fn: () => void) => {
  fn()
  passed++
  console.log(`  ✓ ${name}`)
}

t('dots only on published nights; cancelled nights drop out', () => {
  const ix = nightIndex(runs)
  assert.deepEqual([...ix.keys()].sort(), ['2026-12-04', '2026-12-06'])
  assert.ok(!ix.has('2026-12-10'), 'a cancelled night is no dot')
  assert.ok(!ix.has('2026-12-05'), 'a date inside a run without nights is no dot')
})
t('a day lists its nights earliest curtain first', () => {
  const day = nightIndex(runs).get('2026-12-06')!
  assert.deepEqual(day.map((e) => e.night.start_time), ['14:30', '20:00'])
})
t('selection keeps only days with nights, in order', () => {
  const d = daysWithNights(nightIndex(runs), { from: '2026-12-01', to: '2026-12-05' })
  assert.deepEqual(d.map(([date]) => date), ['2026-12-04'])
})
t('runs without nights are listed apart, by overlap with the selection', () => {
  assert.deepEqual(runsToConfirm(runs, { from: '2026-12-06', to: '2026-12-06' }).map((r) => r.id), ['Coppélia', 'Onegin'])
  assert.deepEqual(runsToConfirm(runs, { from: '2026-12-02', to: '2026-12-03' }).map((r) => r.id), ['Coppélia'], 'Onegin not yet open')
  assert.ok(!runsToConfirm(runs, { from: '2026-12-01', to: '2026-12-31' }).some((r) => r.id === 'Giselle'), 'a published run is never "to be confirmed"')
})
t('filters: kind, region, city', () => {
  assert.deepEqual(filterRuns(runs, { kind: 'opera', region: '', city: '' }).map((r) => r.id), ['Coppélia'])
  assert.deepEqual(filterRuns(runs, { kind: 'all', region: 'Asia-Pacific', city: '' }).map((r) => r.id), ['Coppélia'])
  assert.deepEqual(filterRuns(runs, { kind: 'all', region: '', city: 'Paris' }).map((r) => r.id), ['Giselle', 'Onegin'])
})
t('month grid: Monday first, whole weeks, covers the month', () => {
  const g = monthGrid('2026-12-01')
  assert.equal(g[0][0], '2026-11-30') // 1 Dec 2026 is a Tuesday
  assert.ok(g.every((w) => w.length === 7))
  assert.equal(g.flat().filter((d) => d.startsWith('2026-12')).length, 31)
  assert.equal(shiftMonth('2026-12-01', 1), '2027-01-01')
})
t('quick ranges and labels', () => {
  // 2026-12-06 is a Sunday.
  assert.deepEqual(quickRange('weekend', '2026-12-06'), { from: '2026-12-06', to: '2026-12-06' })
  assert.deepEqual(quickRange('weekend', '2026-12-02'), { from: '2026-12-04', to: '2026-12-06' })
  assert.deepEqual(quickRange('next-week', '2026-12-06'), { from: '2026-12-07', to: '2026-12-13' })
  assert.equal(selectionLabel({ from: '2026-12-06', to: '2026-12-06' }), 'Sunday 6 December 2026')
  assert.equal(selectionLabel({ from: '2026-12-29', to: '2027-01-04' }), '29 December 2026 – 4 January 2027')
})

t('only real dates are accepted from a URL', () => {
  assert.ok(isISODate('2026-12-06'))
  assert.ok(!isISODate('2026-13-01') && !isISODate('2027-02-30') && !isISODate('2026-1-1') && !isISODate(undefined))
})

console.log(`✓ calendar self-test passed (${passed} checks)`)
