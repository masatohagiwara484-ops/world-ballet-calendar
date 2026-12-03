/**
 * Offline self-check for src/lib/nights.ts — the single rule every view uses
 * to decide what is actually on stage. Run: npm run nights:selftest
 */
import assert from 'node:assert/strict'
import { hasNightIn, isPastNight, nightState, nightsIn, nightsLabel, nightsOf, venueNow, NIGHTS_TBC } from '../src/lib/nights'
import { timezoneOf } from '../src/lib/geo'
import type { PerformanceNight } from '../src/lib/types'

const night = (date: string, start_time: string | null, status: PerformanceNight['status'] = 'scheduled'): PerformanceNight => ({
  performance_id: 'rb-nutcracker',
  date,
  start_time,
  status,
})

const run = {
  start_date: '2026-12-10',
  end_date: '2026-12-20',
  nights: [
    night('2026-12-18', '19:30'),
    night('2026-12-10', '19:30'),
    night('2026-12-12', '14:00'),
    night('2026-12-12', '19:30'),
    night('2026-12-15', '19:30', 'cancelled'),
    night('2026-12-20', null, 'sold_out'),
  ],
}
const fallback = { start_date: '2026-12-10', end_date: '2026-12-20' }
const LONDON = timezoneOf('London', 'gb')
let passed = 0
const t = (name: string, fn: () => void) => {
  fn()
  passed += 1
  console.log(`  ✓ ${name}`)
}

console.log('nights self-test')

t('timezones resolve by city before country', () => {
  assert.equal(LONDON, 'Europe/London')
  assert.equal(timezoneOf('Seattle', 'us'), 'America/Los_Angeles')
  assert.equal(timezoneOf('Saint Petersburg', 'ru'), 'Europe/Moscow')
})

t('venue clock follows the venue timezone', () => {
  // 23:30 UTC on 11 Dec is already 12 Dec in Tokyo.
  const at = new Date('2026-12-11T23:30:00Z')
  assert.deepEqual(venueNow('Asia/Tokyo', at), { date: '2026-12-12', time: '08:30' })
  assert.deepEqual(venueNow('Europe/London', at), { date: '2026-12-11', time: '23:30' })
})

t('nightsOf sorts by date then curtain and drops cancelled', () => {
  const n = nightsOf(run)!
  assert.deepEqual(n.map((x) => `${x.date} ${x.start_time}`), [
    '2026-12-10 19:30',
    '2026-12-12 14:00',
    '2026-12-12 19:30',
    '2026-12-18 19:30',
    '2026-12-20 null',
  ])
  assert.equal(nightsOf(fallback), null)
  assert.equal(nightsOf({ ...fallback, nights: [] }), null)
})

t('a night is past once its curtain is up; untimed nights last the whole day', () => {
  const at = new Date('2026-12-12T15:00:00Z') // 15:00 London
  assert.equal(isPastNight(night('2026-12-12', '14:00'), LONDON, at), true)
  assert.equal(isPastNight(night('2026-12-12', '19:30'), LONDON, at), false)
  assert.equal(isPastNight(night('2026-12-12', null), LONDON, at), false)
  assert.equal(isPastNight(night('2026-12-11', '19:30'), LONDON, at), true)
})

t('nightState counts total, remaining and next', () => {
  const s = nightState(run, LONDON, new Date('2026-12-12T15:00:00Z'))
  assert.equal(s.confirmed, true)
  assert.equal(s.total, 5)
  assert.equal(s.remaining, 3)
  assert.equal(s.next?.date, '2026-12-12')
  assert.equal(s.next?.start_time, '19:30')
  assert.equal(s.ended, false)
  assert.equal(nightState(run, LONDON, new Date('2026-12-21T09:00:00Z')).ended, true)
})

t('fallback runs are unconfirmed and end after their end date', () => {
  const s = nightState(fallback, LONDON, new Date('2026-12-12T12:00:00Z'))
  assert.equal(s.confirmed, false)
  assert.equal(s.total, null)
  assert.equal(s.ended, false)
  assert.equal(nightState(fallback, LONDON, new Date('2026-12-21T12:00:00Z')).ended, true)
})

t('only real nights count inside a stay; fallback counts by span, flagged', () => {
  // Stay 13→15 Dec (nights of 13 and 14): the run is dark — nothing to see.
  assert.deepEqual(nightsIn(run, '2026-12-13', '2026-12-15'), [])
  assert.deepEqual(hasNightIn(run, '2026-12-13', '2026-12-15'), { hit: false, confirmed: true })
  assert.deepEqual(hasNightIn(run, '2026-12-17', '2026-12-19'), { hit: true, confirmed: true })
  // Cancelled 15 Dec does not count.
  assert.deepEqual(hasNightIn(run, '2026-12-15', '2026-12-16'), { hit: false, confirmed: true })
  assert.deepEqual(hasNightIn(fallback, '2026-12-13', '2026-12-15'), { hit: true, confirmed: false })
  assert.deepEqual(hasNightIn(fallback, '2026-12-21', '2026-12-23'), { hit: false, confirmed: false })
})

t('labels never imply nightly shows for unconfirmed runs', () => {
  assert.equal(nightsLabel(fallback, LONDON, new Date('2026-12-01T12:00:00Z')), NIGHTS_TBC)
  assert.equal(nightsLabel(run, LONDON, new Date('2026-12-01T12:00:00Z')), '5 nights')
  assert.equal(nightsLabel(run, LONDON, new Date('2026-12-12T15:00:00Z')), '3 of 5 nights left')
  assert.equal(nightsLabel(run, LONDON, new Date('2026-12-21T12:00:00Z')), 'Ended')
})

t('a run whose every night is cancelled reads "Cancelled", not "0 performances"', () => {
  const off = { ...fallback, nights: [night('2026-12-12', '19:30', 'cancelled')] }
  const s = nightState(off, LONDON, new Date('2026-12-01T12:00:00Z'))
  assert.equal(s.cancelled, true)
  assert.equal(nightsLabel(off, LONDON, new Date('2026-12-01T12:00:00Z')), 'Cancelled')
})

console.log(`\n✓ nights self-test passed (${passed} checks)`)
