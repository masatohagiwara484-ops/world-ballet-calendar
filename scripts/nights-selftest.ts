/**
 * Offline self-check for src/lib/nights.ts — the single rule every view uses
 * to decide what is actually on stage. Run: npm run nights:selftest
 */
import assert from 'node:assert/strict'
import { byMonth, ENDED_RETENTION_DAYS, pageRetired, hasNightIn, isPastNight, nextOnStage, nightRows, nightState, playsIn, runSpan, nightsIn, nightsLabel, nightsOf, venueNow, NIGHTS_TBC } from '../src/lib/nights'
import { timezoneOf } from '../src/lib/geo'
import { heatmap, ledger, planTrips, runsInWeek, timeline, type Run } from '../src/lib/season'
import { icsFeed, zonedUtcStamp } from '../src/lib/calendar'
import { guardNight, planNightSync, nightHash, removedMarker, toFields, type StoredNight } from '../src/lib/night-review'
import { toCast, toNightStatus, toTime } from './scrapers/normalize'
import type { PerformanceNight } from '../src/lib/types'
import { checkedAt, freshnessLine, freshnessOf, isListable, isWithheld, latestCheck, oldestCheck } from '../src/lib/freshness'
import { formatStay } from '../src/components/shared/format'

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


/* ---------------- ingestion & review (Phase 1) ---------------- */

t('curtain times parse from every published form; UTC "Z" times are refused', () => {
  assert.equal(toTime('19:30'), '19:30')
  assert.equal(toTime('7.30pm'), '19:30')
  assert.equal(toTime('7:30 PM'), '19:30')
  assert.equal(toTime('19h30'), '19:30')
  assert.equal(toTime('19 Uhr'), '19:00')
  assert.equal(toTime('2pm'), '14:00')
  assert.equal(toTime('2026-12-12T19:30:00+01:00'), '19:30')
  assert.equal(toTime('2026-12-12T18:30:00Z'), null)
  assert.equal(toTime('2026'), null)
  assert.equal(toTime('25:00'), null)
})

t('night status and cast are normalised conservatively', () => {
  assert.equal(toNightStatus('SOLD OUT'), 'sold_out')
  assert.equal(toNightStatus('Ausverkauft'), 'sold_out')
  assert.equal(toNightStatus('Cancelled'), 'cancelled')
  assert.equal(toNightStatus('Book now'), 'scheduled')
  assert.deepEqual(toCast([{ role: ' Giselle ', name: ' Natalia  Osipova ' }, { name: '' }]), [{ role: 'Giselle', name: 'Natalia Osipova' }])
})

const stored = (over: Partial<StoredNight>): StoredNight => {
  const base = { performance_id: 'p-x', date: '2026-12-12', start_time: '19:30', status: 'scheduled' as const, venue: null, ticket_url: null, cast_members: [], cast_announced_on: null, note: null, source_url: null }
  const row = { ...base, ...over }
  return { id: over.id ?? `n-${row.date}-${row.start_time}`, content_hash: nightHash(row), review_status: 'published', change_kind: null, pending_change: null, ...row } as StoredNight
}
const incoming = (date: string, start_time: string | null, extra: Partial<PerformanceNight> = {}): PerformanceNight => ({ performance_id: 'p-x', date, start_time, status: 'scheduled', ...extra })
const opts = { today: '2026-12-10', sourceUrl: 'https://house.example/nutcracker' }

t('crawl plan: new nights pending, live nights changed only via pending_change', () => {
  const live = [stored({ date: '2026-12-12' }), stored({ date: '2026-12-14' })]
  const plan = planNightSync('p-x', [
    incoming('2026-12-12', '19:30'), // unchanged
    incoming('2026-12-14', '19:30', { cast: [{ role: 'Clara', name: 'A. Dancer' }] }), // cast announced
    incoming('2026-12-16', '14:00'), // new matinée
  ], live, opts)
  assert.equal(plan.inserts.length, 1)
  assert.equal(plan.inserts[0].review_status, 'pending')
  assert.equal(plan.updates.length, 1)
  const u = plan.updates[0]
  assert.equal(u.patch.change_kind, 'changed')
  assert.ok(u.patch.pending_change, 'live row is staged, not overwritten')
  assert.equal((u.patch as { review_status?: string }).review_status, undefined)
  assert.equal(plan.counts.added, 1)
  assert.equal(plan.counts.cast, 1)
})

t('a time added to an untimed night is the same night, not a removal + addition', () => {
  const plan = planNightSync('p-x', [incoming('2026-12-12', '19:30')], [stored({ start_time: null })], opts)
  assert.equal(plan.inserts.length, 0)
  assert.equal(plan.counts.removed, 0)
  assert.equal(plan.updates[0].patch.change_kind, 'changed')
})

t('a live night gone from the page is staged as removed; past nights are history', () => {
  const live = [stored({ date: '2026-12-08' }), stored({ date: '2026-12-12' }), stored({ date: '2026-12-14' }), stored({ date: '2026-12-16' })]
  const plan = planNightSync('p-x', [incoming('2026-12-12', '19:30'), incoming('2026-12-16', '19:30')], live, opts)
  assert.equal(plan.counts.removed, 1)
  const r = plan.updates.find((u) => u.patch.change_kind === 'removed')!
  assert.deepEqual(r.patch.pending_change, { status: 'cancelled' })
  assert.ok(!plan.updates.some((u) => u.id.includes('2026-12-08')), '8 Dec is past — untouched')
})

t('most future nights vanishing at once is held as a broken crawl, not staged', () => {
  const live = ['2026-12-12', '2026-12-13', '2026-12-14', '2026-12-15'].map((d) => stored({ date: d }))
  const plan = planNightSync('p-x', [incoming('2026-12-12', '19:30')], live, opts)
  assert.equal(plan.counts.removed, 0)
  assert.equal(plan.counts.removalsHeld, 3)
})

t('a pending night no longer listed is deleted; a rejected night re-proposed only if different', () => {
  const plan = planNightSync('p-x', [incoming('2026-12-14', '19:30')], [
    stored({ date: '2026-12-12', review_status: 'pending' }),
    stored({ date: '2026-12-14', review_status: 'rejected' }),
  ], opts)
  assert.equal(plan.deletes.length, 1)
  assert.equal(plan.updates.length, 0, 'same as the rejected version: not proposed again')
})

t('a curtain moved on a live night (19:30 → 19:00) is a change, not a cancellation + new night', () => {
  const live = [stored({ date: '2026-12-12' }), stored({ date: '2026-12-14' })]
  const plan = planNightSync('p-x', [incoming('2026-12-12', '19:00'), incoming('2026-12-14', '19:30')], live, opts)
  assert.equal(plan.inserts.length, 0)
  assert.equal(plan.counts.removed, 0)
  assert.equal(plan.counts.changed, 1)
  assert.equal((plan.updates[0].patch.pending_change as { start_time: string }).start_time, '19:00')
})

t('a staged change or removal the owner rejected is not asked again', () => {
  const cast = { cast: [{ role: 'Clara', name: 'A. Dancer' }] }
  const proposal = toFields(incoming('2026-12-12', '19:30', cast), opts.sourceUrl)
  const live = [
    stored({ date: '2026-12-12', rejected_hash: proposal.content_hash }),
    stored({ date: '2026-12-13' }),
    stored({ date: '2026-12-14' }),
  ]
  live[2].rejected_hash = removedMarker(live[2].content_hash)
  const plan = planNightSync('p-x', [incoming('2026-12-12', '19:30', cast), incoming('2026-12-13', '19:30')], live, opts)
  assert.equal(plan.updates.length, 0, 'rejected cast change and rejected removal both stay quiet')
  assert.equal(plan.counts.removed, 0)
})

t('night guard: outside the run, odd curtain, crowded date are withheld', () => {
  const run = { start_date: '2026-12-10', end_date: '2026-12-20' }
  assert.equal(guardNight(run, { date: '2026-12-12', start_time: '19:30' }, 1), null)
  assert.equal(guardNight(run, { date: '2026-12-21', start_time: '19:30' }, 1), null, 'one day of slack')
  assert.equal(guardNight(run, { date: '2026-12-25', start_time: '19:30' }, 1), 'outside-run')
  assert.equal(guardNight(run, { date: '2026-12-12', start_time: '03:00' }, 1), 'implausible-time')
  assert.equal(guardNight(run, { date: '2026-12-12', start_time: '19:30' }, 3), 'crowded-date')
  assert.equal(guardNight(run, { date: '0026-12-12', start_time: '19:30' }, 1), 'implausible-date')
})

t('hash ignores nothing a traveller cares about', () => {
  const a = toFields(incoming('2026-12-12', '19:30'), null)
  const b = toFields(incoming('2026-12-12', '19:30', { cast: [{ name: 'X' }] }), null)
  const c = toFields(incoming('2026-12-12', '20:00'), null)
  assert.notEqual(a.content_hash, b.content_hash)
  assert.notEqual(a.content_hash, c.content_hash)
  assert.equal(a.content_hash, toFields(incoming('2026-12-12', '19:30:00'), null).content_hash)
})

t('performance page rows: past and cancelled never bookable, next = first night ahead', () => {
  // 12 Dec 2026, 15:00 in London: the matinée has started, the evening is ahead.
  const now = new Date('2026-12-12T15:00:00Z')
  const rows = nightRows(run, LONDON, now)!
  assert.equal(rows.length, 6, 'cancelled nights are listed too')
  const at = (d: string, t: string | null) => rows.find((r) => r.night.date === d && (r.night.start_time ?? null) === t)!
  assert.ok(at('2026-12-10', '19:30').past && !at('2026-12-10', '19:30').bookable)
  assert.ok(at('2026-12-12', '14:00').past, 'matinée already started')
  assert.ok(at('2026-12-12', '19:30').isNext && at('2026-12-12', '19:30').bookable)
  assert.ok(at('2026-12-15', '19:30').cancelled && !at('2026-12-15', '19:30').bookable)
  assert.ok(at('2026-12-20', null).bookable, 'sold out is still a night ahead (returns)')
  assert.equal(rows.filter((r) => r.isNext).length, 1)
  assert.equal(nightRows(fallback, LONDON, now), null)
  const months = byMonth([...rows, { ...rows[0], night: night('2027-01-03', '19:30') }])
  assert.deepEqual(months.map(([m, r]) => [m, r.length]), [['2026-12', 6], ['2027-01', 1]])
})

// ---- Phase 3: every view reads the same nights ----------------------------
const company = (city: string, lat: number, lng: number) =>
  ({ id: `c-${city}`, slug: city.toLowerCase(), name: `${city} Ballet`, city, country: 'X', country_code: 'gb', lat, lng, type: 'ballet' }) as unknown as Run['company']
const LON = company('London', 51.5, -0.12)
const PAR = company('Paris', 48.86, 2.35)
const mk = (id: string, c: Run['company'], start: string, end: string, nights?: PerformanceNight[]): Run =>
  ({ id, company_id: c.id, company_slug: c.slug, title: id, kind: 'ballet', start_date: start, end_date: end, is_featured: false, company: c, nights }) as Run
// Confirmed: three nights in a three-week run, one cancelled.
const conf = mk('conf', LON, '2026-12-01', '2026-12-20', [
  night('2026-12-03', '19:30'),
  night('2026-12-10', '19:30', 'cancelled'),
  night('2026-12-12', '14:00'),
  night('2026-12-19', '19:30'),
])
// Fallback: same span, nights not published.
const tbc = mk('tbc', PAR, '2026-12-01', '2026-12-20')

t('sync: lists, timeline, ledger and heatmap all count the same real nights', () => {
  assert.deepEqual(runSpan(conf), { start: '2026-12-03', end: '2026-12-19' })
  assert.equal(playsIn(conf, '2026-12-07', '2026-12-13'), true, 'the 12th')
  assert.equal(playsIn(conf, '2026-12-04', '2026-12-09'), false, 'a gap week inside the span')
  assert.equal(playsIn(conf, '2026-12-10', '2026-12-10'), false, 'cancelled night is not on stage')
  assert.equal(playsIn(tbc, '2026-12-04', '2026-12-09'), true, 'fallback counts by span')
  assert.equal(nextOnStage(conf, '2026-12-04'), '2026-12-12')
  assert.equal(playsIn(tbc, '2026-11-04', null), true, 'open-ended window (start only)')
  assert.equal(playsIn(conf, null, '2026-12-05'), true, 'open start')
  assert.equal(playsIn(conf, '2026-12-20', null), false, 'nothing after the last night')

  const bar = timeline([conf, tbc], '2026-12-01', '2027-01-01').flatMap((c) => c.bars)
  assert.equal(bar.find((b) => b.run.id === 'conf')!.ticks!.length, 3, 'one tick per real night')
  assert.equal(bar.find((b) => b.run.id === 'tbc')!.ticks, null)

  const opens = ledger([conf, tbc], '2026-12-01', '2026-12-31').flatMap((w) => w.days.flatMap((d) => d.entries.map((e) => [d.date, e.type, e.run.id, e.night?.start_time ?? null])))
  // A matinée and an evening on the run's only date: one "one night" entry, not opens + last night the same day.
  const twice = mk('twice', LON, '2026-12-05', '2026-12-05', [night('2026-12-05', '14:00'), night('2026-12-05', '19:30')])
  const one = ledger([twice], '2026-12-01', '2026-12-31').flatMap((w) => w.days.flatMap((d) => d.entries.map((e) => e.type)))
  assert.deepEqual(one, ['one-night'])
  assert.deepEqual(opens.filter((e) => e[2] === 'conf'), [
    ['2026-12-03', 'opens', 'conf', '19:30'],
    ['2026-12-19', 'closes', 'conf', '19:30'],
  ])

  // Weeks from 30 Nov: real nights on the 3rd, 12th, 19th; the span alone would light 21 Dec's week too.
  const late = mk('late', LON, '2026-12-01', '2026-12-28', [night('2026-12-02', '19:30'), night('2026-12-28', '19:30')])
  const heat = heatmap([conf, tbc, late], '2026-11-30', 4)
  const row = (c: string) => heat.rows.find((r) => r.city === c)!.counts
  assert.deepEqual(row('London'), [2, 1, 1, 0], 'late is dark 7–27 Dec even though its span covers it')
  assert.deepEqual(row('Paris'), [1, 1, 1, 0])
  assert.equal(runsInWeek([late], 'London', '2026-12-14').length, 0)
})

t('sync: trips count a confirmed run only on a night you stay; confirmed breaks ties', () => {
  // Stay 4–9 Dec: London's real nights (3rd, 12th) fall outside it.
  const plans = planTrips([conf, tbc, mk('tbc-lon', LON, '2026-12-01', '2026-12-20')], { from: '2026-12-04', to: '2026-12-09', cities: 2, reach: 'near' })
  const london = plans[0].legs.find((l) => l.city === 'London')!
  assert.ok(!london.runs.some((r) => r.id === 'conf'), 'no night of conf during the stay')
  // Stay 11–14 Dec: conf plays the 12th.
  const p2 = planTrips([conf, tbc], { from: '2026-12-11', to: '2026-12-14', cities: 2, reach: 'near' })[0]
  assert.equal(p2.confirmed, 1)
  assert.equal(p2.productions, 2)
})

t('sync: ICS entries are timed in the house clock when the curtain is known', () => {
  const ics = icsFeed('x', [
    { uid: 'a', date: '2026-12-12', summary: 'Timed', time: '14:00', tz: 'Europe/London' },
    { uid: 'b', date: '2026-12-13', summary: 'All day' },
  ])
  assert.match(ics, /DTSTART:20261212T140000Z/, 'London in winter = UTC')
  assert.match(ics, /DTSTART;VALUE=DATE:20261213/)
  assert.equal(zonedUtcStamp('2026-07-01', '19:30', 'Europe/London'), '20260701T183000Z', 'BST')
  assert.equal(zonedUtcStamp('2026-12-12', '18:30', 'Asia/Tokyo'), '20261212T093000Z')
  assert.equal(zonedUtcStamp('2026-03-29', '19:30', 'Europe/Paris'), '20260329T173000Z', 'the day clocks go forward')
  assert.ok(!/URL:.*\\;/.test(icsFeed('x', [{ uid: 'u', date: '2026-12-12', summary: 's', url: 'https://h.example/t?a=1;b=2,3' }])), 'URL not TEXT-escaped')
})

t('Phase 4: an ended page stays the record for 60 days, then retires', () => {
  const at = (iso: string) => new Date(`${iso}T12:00:00Z`)
  assert.equal(ENDED_RETENTION_DAYS, 60)
  // Fallback run (no nights): last night = end_date 2026-12-20.
  assert.ok(nightState(fallback, LONDON, at('2026-12-30')).ended, '10 days on: ended (banner)')
  assert.ok(!pageRetired(fallback, LONDON, at('2026-12-30')), '10 days on: page stays')
  assert.ok(!pageRetired(fallback, LONDON, at('2027-02-18')), 'day 60: page stays')
  assert.ok(pageRetired(fallback, LONDON, at('2027-02-19')), 'day 61: redirects')
  assert.ok(!pageRetired(fallback, LONDON, at('2026-12-15')), 'still running: never retired')
  // Confirmed run: the clock starts at the last real night, not the stored end.
  const early = { start_date: '2026-12-01', end_date: '2026-12-31', nights: [night('2026-12-05', '19:30'), night('2026-12-10', '19:30')] }
  assert.ok(pageRetired(early, LONDON, at('2027-02-09')), '61 days after the last real night')
  assert.ok(!pageRetired(early, LONDON, at('2027-02-08')), '60 days after the last real night')
  // Every night cancelled: retires 60 days after the stored end.
  const off = { start_date: '2026-12-01', end_date: '2026-12-20', nights: [night('2026-12-05', '19:30', 'cancelled')] }
  assert.ok(!pageRetired(off, LONDON, at('2027-02-18')) && pageRetired(off, LONDON, at('2027-02-19')), 'cancelled run retires from its end')
})

t('Freshness: every check moves the date; 90 days unchecked withholds the run', () => {
  const now = new Date('2026-12-18T12:00:00Z')
  assert.equal(checkedAt({ last_checked: '2026-12-08T00:00:00Z', last_verified: '2026-07-30T00:00:00Z' }), '2026-12-08T00:00:00Z', 'a later check beats an old approval')
  assert.equal(checkedAt({ last_checked: null, last_verified: '2026-12-04T00:00:00Z' }), '2026-12-04T00:00:00Z', 'pre-014 rows fall back to the approval')
  assert.equal(freshnessOf({ last_checked: '2026-12-01T00:00:00Z' }, now), 'fresh')
  assert.equal(freshnessOf({ last_checked: '2026-10-01T00:00:00Z' }, now), 'aging')
  assert.equal(freshnessOf({ last_checked: '2026-08-04T00:00:00Z' }, now), 'stale')
  assert.equal(freshnessOf({}, now), 'unchecked')
  assert.ok(isListable({ last_checked: '2026-10-01T00:00:00Z' }, now) && !isListable({ last_checked: '2026-08-04T00:00:00Z' }, now) && !isListable({}, now))
  assert.match(freshnessLine({ last_checked: '2026-12-08T09:00:00Z' }, now)!, /^Checked against the official site · 8 Dec 2026$/)
  assert.match(freshnessLine({ last_checked: '2026-10-01T09:00:00Z' }, now)!, /reconfirm with the house$/)
  assert.ok(!isWithheld({ last_verified: '2026-06-01T00:00:00Z' }, now), 'before migration 014 nothing is withheld')
  assert.ok(isWithheld({ last_checked: null, last_verified: '2026-06-01T00:00:00Z' }, now), 'after 014, 90 days unchecked is withheld')
  assert.equal(oldestCheck([{ last_checked: '2026-12-01T00:00:00Z' }, { last_verified: '2026-11-05T00:00:00Z' }]), '2026-11-05T00:00:00Z')
  assert.equal(oldestCheck([{ last_checked: '2026-12-01T00:00:00Z' }, {}]), null, 'one unchecked run: no claim')
  assert.equal(latestCheck([{ last_checked: '2026-12-01T00:00:00Z' }, { last_verified: '2026-12-05T00:00:00Z' }, {}]), '2026-12-05T00:00:00Z')
  // The stay label reads the same dates as the hotel link (check-out = the morning you leave).
  assert.equal(formatStay('2026-12-17', '2026-12-19'), 'Check in 17 Dec · out 19 Dec 2026 · 2 nights')
})

console.log(`\n✓ nights self-test passed (${passed} checks)`)
