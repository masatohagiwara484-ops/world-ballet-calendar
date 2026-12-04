/**
 * npm run social:selftest — the weekly Instagram pack keeps the nights rules
 * and renders 1080×1350. Offline (fixtures only), CI-gated.
 *
 *   SOCIAL_SELFTEST_OUT=dir npm run social:selftest   # also write the PNGs to look at
 */
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { Company, PerformanceNight, PerformanceWithCompany } from '../src/lib/types'
import { CTA, CTA_PLAIN, NIGHTS_TBC, buildWeekPack, milestoneOf, upcomingPostWeek, weekContaining } from '../src/lib/social/week-pack'
import { renderWeekCarousel } from '../src/lib/social/instagram-cards'

let failed = 0
function check(name: string, ok: boolean, detail = '') {
  console.log(`${ok ? '✓' : '✗'} ${name}${ok || !detail ? '' : ` — ${detail}`}`)
  if (!ok) failed++
}

const house = (slug: string, name: string, city: string, type: Company['type'] = 'ballet'): Company => ({
  id: slug, slug, name, type, city, country: 'X', country_code: 'gb', lat: 0, lng: 0, is_active: true,
  instagram: slug.replace(/-/g, ''), venue: `${name} House`,
})
const night = (id: string, date: string, status: PerformanceNight['status'] = 'scheduled', start_time = '19:30'): PerformanceNight =>
  ({ performance_id: id, date, start_time, status })

function run(id: string, c: Company, title: string, start: string, end: string, extra: Partial<PerformanceWithCompany> = {}): PerformanceWithCompany {
  return {
    id, company_id: c.id, company_slug: c.slug, company: c, title, kind: c.type === 'opera' ? 'opera' : 'ballet',
    start_date: start, end_date: end, is_featured: false, last_verified: '2026-12-01T10:00:00Z',
    source_url: `https://www.${c.slug}.example/whats-on`, ...extra,
  }
}

const rb = house('royal-ballet', 'The Royal Ballet', 'London')
const pob = house('paris-opera-ballet', 'Paris Opera Ballet', 'Paris')
const onp = house('opera-national-de-paris', 'Opéra national de Paris', 'Paris', 'opera')
const met = house('metropolitan-opera', 'The Metropolitan Opera', 'New York', 'opera')
const rdb = house('royal-danish-ballet', 'The Royal Danish Ballet', 'Copenhagen')
const nntt = house('nntt', 'New National Theatre, Tokyo', 'Tokyo', 'both')

const W = weekContaining('2026-12-09') // Mon 7 → Sun 13 Dec

const fixtures: PerformanceWithCompany[] = [
  // Fallback run spanning the week — must read TBC, never as nightly.
  run('tbc', rb, 'The Nutcracker', '2026-11-28', '2027-01-08'),
  // Confirmed nights: two inside the week, one cancelled inside, one outside.
  run('conf', met, 'Tosca', '2026-12-01', '2026-12-20', {
    nights: [night('conf', '2026-12-08'), night('conf', '2026-12-10', 'cancelled'), night('conf', '2026-12-12', 'scheduled', '13:00'), night('conf', '2026-12-18')],
  }),
  // Confirmed run with no night this week — must not appear.
  run('none', rdb, 'Giselle', '2026-12-01', '2026-12-20', { nights: [night('none', '2026-12-02'), night('none', '2026-12-16')] }),
  // Opens this week.
  run('opens', rdb, 'La Sylphide', '2026-12-10', '2026-12-30'),
  // Same production listed under two companies — keep the opera company.
  run('dup-a', pob, 'Turandot', '2026-11-27', '2026-12-27', { kind: 'opera' }),
  run('dup-b', onp, 'Turandot', '2026-11-27', '2026-12-27'),
  // Non-Latin title — cannot be set by the card fonts.
  run('jp', nntt, 'フィガロの結婚', '2026-12-06', '2026-12-12', { kind: 'opera' }),
  // Outside the week entirely.
  run('later', rb, 'Swan Lake', '2027-02-01', '2027-03-01'),
]

async function main() {
  // Week arithmetic
  check('week is Mon–Sun', W.start === '2026-12-07' && W.end === '2026-12-13' && W.endExclusive === '2026-12-14', JSON.stringify(W))
  check('Friday prepares the coming Monday', upcomingPostWeek('2026-12-04').start === '2026-12-07')
  check('Monday posts its own week', upcomingPostWeek('2026-12-07').start === '2026-12-07')
  check('Sunday prepares the next day', upcomingPostWeek('2026-12-13').start === '2026-12-14')

  const pack = buildWeekPack(fixtures, W)
  const ids = pack.slides.map((s) => s.id)
  const byId = Object.fromEntries(pack.slides.map((s) => [s.id, s]))

  check('run with no night this week is left out', !ids.includes('none') && pack.skipped.some((s) => s.id === 'none'))
  check('runs outside the week are ignored', !ids.includes('later'))
  check('duplicate keeps the opera company', ids.includes('dup-b') && !ids.includes('dup-a'), ids.join(','))
  check('non-Latin title is held back for a human', !ids.includes('jp') && pack.skipped.some((s) => s.id === 'jp'))

  const tbc = byId['tbc']
  check('TBC run has no nights list', !!tbc && tbc.nights === null)
  check('TBC run headline is its end date only', !!tbc && tbc.milestoneLabel === 'In the repertoire until 8 January', tbc?.milestoneLabel)

  const conf = byId['conf']
  check('confirmed run lists only scheduled nights in the week', !!conf && conf.nights?.map((n) => n.date).join(',') === '2026-12-08,2026-12-12', JSON.stringify(conf?.nights))
  check('night times are venue-local HH:MM', conf?.nights?.[1]?.time === '13:00')
  check('opening run is labelled', byId['opens']?.milestoneLabel === 'Opens Thursday 10 December', byId['opens']?.milestoneLabel)

  // Copy never presents a span as nightly.
  const allCopy = [pack.caption, pack.captionJa, ...pack.altText, ...pack.slides.flatMap((s) => [s.milestoneLabel, s.milestoneShort, s.runLabel])].join('\n')
  check('no "every night"/"nightly" wording anywhere', !/every night|nightly|daily|毎晩|連日/i.test(allCopy.replace(/not a show every night/g, '').replace(/毎晩上演されるわけではありません/g, '')))
  check('alt text says TBC for the TBC run', pack.altText.some((a) => a.includes('The Nutcracker') && a.includes(NIGHTS_TBC)))
  check('one alt text per image', pack.altText.length === pack.slides.length + 2)
  check('caption carries the CTA and handles', pack.caption.includes('link in bio') && pack.caption.includes('@metropolitanopera'))
  check('hashtags: 12 at most, all #lowercase', pack.hashtags.length <= 12 && pack.hashtags.every((h) => /^#[a-z0-9]+$/.test(h)), pack.hashtags.join(' '))
  check('pick overrides selection', buildWeekPack(fixtures, W, { pick: ['opens'] }).slides.map((s) => s.id).join() === 'opens')
  check('empty week makes no slides', buildWeekPack([], W).slides.length === 0)

  // Milestones follow published nights, cancelled ones dropped.
  const lastCancelled = run('lc', met, 'Aida', '2026-11-01', '2026-12-12', {
    nights: [night('lc', '2026-11-20'), night('lc', '2026-12-09'), night('lc', '2026-12-12', 'cancelled')],
  })
  check('final night = last night still on', milestoneOf(lastCancelled, W).long === 'Final performance Wednesday 9 December', milestoneOf(lastCancelled, W).long)

  // The "dates confirmed" claim only when every slide is verified.
  check('verified week uses the signature CTA', pack.allVerified && pack.caption.includes(CTA))
  const unverified = buildWeekPack([run('u', rb, 'Giselle', '2026-12-08', '2026-12-20', { last_verified: undefined })], W)
  check('unverified slide drops the verification claim', !unverified.allVerified && unverified.caption.includes(CTA_PLAIN) && !unverified.caption.includes('confirmed against'))

  // Pixels
  const pngs = await renderWeekCarousel(pack)
  const dims = pngs.map((b) => [b.readUInt32BE(16), b.readUInt32BE(20)])
  check('every slide renders 1080×1350 PNG', pngs.length === pack.slides.length + 2 && dims.every(([w, h]) => w === 1080 && h === 1350), JSON.stringify(dims))

  const out = process.env.SOCIAL_SELFTEST_OUT
  if (out) {
    await mkdir(out, { recursive: true })
    await Promise.all(pngs.map((b, i) => writeFile(join(out, `${String(i + 1).padStart(2, '0')}.png`), b)))
    console.log(`  wrote ${pngs.length} PNGs → ${out}`)
  }

  if (failed) {
    console.error(`\n${failed} check(s) failed`)
    process.exit(1)
  }
  console.log('\nsocial selftest passed')
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
