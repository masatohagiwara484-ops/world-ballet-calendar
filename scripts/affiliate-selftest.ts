/**
 * Offline self-check for src/lib/affiliate.ts — every partner link must work
 * with NO ids (a plain, useful link) and earn once an id is set. The ids are
 * read when the module loads, so the "with ids" half re-runs this file in a
 * child process with fake ids in its environment.
 * Run: npm run affiliate:selftest
 */
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'

const MODE = process.env.AFFILIATE_SELFTEST_MODE ?? 'bare'

const ID_VARS = [
  'NEXT_PUBLIC_BOOKING_AID',
  'NEXT_PUBLIC_GYG_PARTNER_ID',
  'NEXT_PUBLIC_TIQETS_PARTNER',
  'NEXT_PUBLIC_TRAINLINE_PID',
  'NEXT_PUBLIC_WELCOME_PICKUPS_REF',
  'NEXT_PUBLIC_AIRALO_REF',
  'NEXT_PUBLIC_TP_MARKER',
  'NEXT_PUBLIC_TP_TRS',
  'NEXT_PUBLIC_TP_P_BOOKING',
  'NEXT_PUBLIC_TP_P_TIQETS',
  'NEXT_PUBLIC_TP_P_TRAINLINE',
  'NEXT_PUBLIC_TP_P_WELCOME_PICKUPS',
  'NEXT_PUBLIC_TP_P_AIRALO',
  'NEXT_PUBLIC_TP_CAMPAIGN_TIQETS',
]

async function main() {
  const a = await import('../src/lib/affiliate')
  const vienna = {
    city: 'Vienna',
    country: 'Austria',
    lat: 48.2,
    lng: 16.37,
    startDate: '2026-12-18',
    endDate: '2026-12-20',
    placement: 'perf-desk',
  }
  const url = (s: string) => new URL(s)
  /** The partner URL inside a Travelpayouts redirect (or the URL itself). */
  const inner = (s: string) => {
    const u = url(s)
    return u.hostname === 'tp.media' ? u.searchParams.get('u')! : s
  }
  const tp = (s: string, p: string, campaign: string) => {
    const u = url(s)
    assert.equal(u.origin + u.pathname, 'https://tp.media/r', s)
    for (const [k, v] of Object.entries({ marker: '816769', trs: '611458', p, campaign_id: campaign }))
      assert.equal(u.searchParams.get(k), v, `${k} in ${s}`)
  }
  const all = (ctx: typeof vienna) => [
    a.hotelsUrl(ctx),
    a.experiencesUrl(ctx),
    a.attractionsUrl(ctx),
    a.flightsUrl(ctx),
    a.trainsUrl(ctx),
    a.transfersUrl(ctx),
    a.esimUrl(ctx),
  ]

  if (MODE === 'bare') {
    // 1. No ids at all → plain partner URLs, no tracking params, nothing broken.
    const h = url(a.hotelsUrl(vienna))
    assert.equal(h.hostname, 'www.booking.com')
    assert.equal(h.searchParams.get('checkin'), '2026-12-18')
    assert.equal(h.searchParams.get('checkout'), '2026-12-20')
    assert.equal(h.searchParams.get('aid'), null)
    assert.equal(h.searchParams.get('label'), null, 'no label without an aid')
    // checkout never on or before checkin
    const same = url(a.hotelsUrl({ ...vienna, endDate: '2026-12-18' }))
    assert.equal(same.searchParams.get('checkout'), '2026-12-19')
    const undated = url(a.hotelsUrl({ city: 'Paris', country: 'France' }))
    assert.equal(undated.searchParams.get('checkin'), null)

    // GYG keeps its built-in production id even with no env.
    const g = url(a.experiencesUrl(vienna))
    assert.equal(g.searchParams.get('partner_id'), 'UCDLK80')
    assert.equal(g.searchParams.get('cmp'), 'perf-desk')

    // Tiqets earns out of the box through Travelpayouts, with the values of the
    // owner's own generated link (marker 816769 · trs 611458 · p 2074 · campaign 89).
    const t = url(a.attractionsUrl(vienna))
    assert.equal(t.origin + t.pathname, 'https://tp.media/r')
    for (const [k, v] of Object.entries({ marker: '816769', trs: '611458', p: '2074', campaign_id: '89', sub_id: 'perf-desk' }))
      assert.equal(t.searchParams.get(k), v, k)
    const tin = url(t.searchParams.get('u')!)
    assert.equal(tin.hostname, 'www.tiqets.com')
    assert.equal(tin.searchParams.get('q'), 'Vienna')
    assert.equal(tin.searchParams.get('partner'), null)
    // A brand with no program id stays a plain link even with the marker built in.
    assert.equal(url(a.hotelsUrl(vienna)).hostname, 'www.booking.com')

    // Programs the owner generated links for (2026-12-04) earn out of the box.
    tp(a.transfersUrl(vienna), '8919', '627')
    assert.equal(inner(a.transfersUrl(vienna)), 'https://www.welcomepickups.com/vienna/')
    assert.equal(inner(a.transfersUrl({ city: 'Tokyo', country: 'Japan' })), 'https://www.welcomepickups.com/')
    tp(a.esimUrl(vienna), '8310', '541')
    tp(a.getTransferUrl(vienna), '4439', '147')
    tp(a.yesimUrl(vienna), '5998', '224')
    tp(a.klookUrl(vienna), '4110', '137')
    assert.equal(url(inner(a.klookUrl(vienna))).searchParams.get('query'), 'Vienna')
    assert.equal(a.kiwiUrl(), 'https://kiwi.tpo.lv/WeFdCrzp')

    // Trains: a route page only with an origin, both ends Trainline countries.
    assert.equal(a.trainsUrl(vienna), 'https://www.thetrainline.com/')
    assert.equal(
      a.trainsUrl({ city: 'Budapest', country: 'Hungary', fromCity: 'Vienna', fromCountry: 'Austria' }),
      'https://www.thetrainline.com/en/train-times/vienna-to-budapest'
    )
    assert.equal(
      a.trainsUrl({ city: 'Vienna', country: 'Austria', fromCity: 'Budapest', fromCountry: 'Hungary' }),
      'https://www.thetrainline.com/en/train-times/budapest-to-vienna',
      'routes work both ways'
    )
    assert.equal(
      a.trainsUrl({ city: 'Saint Petersburg', country: 'Russia', fromCity: 'Moscow', fromCountry: 'Russia' }),
      'https://www.thetrainline.com/'
    )
    assert.equal(
      a.trainsUrl({ city: 'Birmingham', country: 'United Kingdom', fromCity: 'Stuttgart', fromCountry: 'Germany' }),
      'https://www.thetrainline.com/',
      'a pair with no known route page opens the home page'
    )

    // Flights: origin and dates carried; a one-way leg has no return.
    const f = decodeURIComponent(a.flightsUrl({ city: 'Budapest', country: 'Hungary', fromCity: 'Vienna', startDate: '2026-12-20' }))
    assert.ok(f.includes('flights from Vienna to Budapest on 2026-12-20'), f)
    assert.ok(!f.includes('through'), f)
    assert.ok(decodeURIComponent(a.flightsUrl(vienna)).includes('on 2026-12-18 through 2026-12-20'))

    // eSIM: country page for covered countries, home page otherwise.
    assert.equal(inner(a.esimUrl(vienna)), 'https://www.airalo.com/austria-esim')
    assert.equal(inner(a.esimUrl({ city: 'New York', country: 'United States' })), 'https://www.airalo.com/united-states-esim')
    assert.equal(inner(a.esimUrl({ city: 'Moscow', country: 'Russia' })), 'https://www.airalo.com/')

    // Status board: every brand with an id earns; Booking/Trainline/flights not yet.
    assert.deepEqual(
      Object.entries(a.PARTNER_STATUS).filter(([, v]) => !v).map(([k]) => k),
      ['booking', 'trainline', 'flights']
    )

    // Partner choices: one need per list, at most four, no mixing.
    const cats = ['hotels', 'flights', 'trains', 'transfers', 'experiences', 'esim'] as const
    for (const c of cats) {
      const opts = a.partnerOptions(c, vienna)
      assert.ok(opts.length >= 1 && opts.length <= a.MAX_CHOICES, `${c}: ${opts.length}`)
      assert.equal(new Set(opts.map((o) => o.id)).size, opts.length, `${c}: duplicate site`)
      for (const o of opts) {
        assert.equal(url(o.href).protocol, 'https:')
        assert.ok(['dated', 'place', 'start'].includes(o.precision), `${o.id}: precision`)
        assert.equal(typeof o.live, 'boolean', `${o.id}: live`)
      }
      // A long placement still ends in the site, after the 40-char cap.
      const long = a.partnerOptions(c, { ...vienna, placement: 'x'.repeat(60) })
      for (const o of long) {
        const sub = url(o.href).searchParams.get('sub_id') ?? url(o.href).searchParams.get('cmp') ?? url(o.href).searchParams.get('label')
        if (sub) assert.ok(sub.length <= 40 && sub.endsWith(`_${o.id}`), `${o.id}: ${sub}`)
      }
    }
    const ids = (c: (typeof cats)[number], ctx: import('../src/lib/affiliate').TripContext = vienna, lead?: string) => a.partnerOptions(c, ctx, lead).map((o) => o.id)
    assert.deepEqual(ids('esim'), ['airalo', 'yesim'])
    assert.deepEqual(ids('transfers'), ['welcomepickups', 'gettransfer'])
    assert.deepEqual(ids('flights'), ['kiwi', 'google-flights'], 'the commission-bearing link leads; unpaid Google Flights second')
    // The second hotel partner: filled from its template, every value encoded.
    const alt = a.hotelsAltUrl(
      { ...vienna, startDate: '2027-01-10', endDate: '2027-01-12', placement: 'row-stay' },
      'https://partner.example/s?aid=1&q={city}&c={country}&in={checkin}&out={checkout}&sub={subid}'
    )
    assert.equal(url(alt).searchParams.get('q'), vienna.city)
    assert.equal(url(alt).searchParams.get('in'), '2027-01-10')
    assert.equal(url(alt).searchParams.get('out'), '2027-01-12')
    assert.equal(a.hotelsAltUrl(vienna, null), '', 'no template, no link')
    assert.deepEqual(ids('hotels'), ['booking'])
    // Klook: first in Asia, last elsewhere; the attractions step leads with Tiqets.
    assert.deepEqual(ids('experiences'), ['getyourguide', 'tiqets', 'klook'])
    assert.deepEqual(ids('experiences', { city: 'Tokyo', country: 'Japan' }), ['klook', 'getyourguide', 'tiqets'])
    assert.deepEqual(ids('experiences', vienna, 'tiqets'), ['tiqets', 'getyourguide', 'klook'])
    // Each site's sub-id names the surface and the site.
    const k = a.partnerOptions('experiences', vienna).find((o) => o.id === 'klook')!
    assert.equal(url(k.href).searchParams.get('sub_id'), 'perf-desk_klook')
    assert.equal(url(a.partnerOptions('experiences', vienna)[0].href).searchParams.get('cmp'), 'perf-desk_getyourguide')
    // The bundle keeps its old shape: href/partner = the first choice.
    for (const b of a.tripBundle(vienna)) {
      assert.equal(b.href, b.options[0].href)
      assert.equal(b.partner, b.options[0].name)
    }
    // The attractions step does not repeat the tours step's GetYourGuide.
    const bundle = Object.fromEntries(a.tripBundle(vienna).map((b) => [b.key, b.options.map((o) => o.id)]))
    assert.deepEqual(bundle.attractions, ['tiqets', 'klook'])
    assert.deepEqual(bundle.experiences, ['getyourguide', 'tiqets', 'klook'])
    // Dates carried into the hotel choice.
    assert.equal(url(a.partnerOptions('hotels', vienna)[0].href).searchParams.get('checkin'), '2026-12-18')

    // Stay dating: next published night, not the run's first date.
    const now = new Date('2026-12-12T12:00:00Z')
    const run = {
      start_date: '2026-12-05',
      end_date: '2026-12-30',
      nights: [
        { performance_id: 'x', date: '2026-12-06', status: 'scheduled' as const },
        { performance_id: 'x', date: '2026-12-14', status: 'cancelled' as const },
        { performance_id: 'x', date: '2026-12-17', start_time: '19:30', status: 'scheduled' as const },
      ],
    }
    assert.deepEqual(a.performanceStay(run, 'Europe/Vienna', now), { startDate: '2026-12-17', endDate: '2026-12-19' })
    // No nights published: the run's start, or today at the venue once begun.
    assert.deepEqual(a.performanceStay({ start_date: '2026-12-20', end_date: '2026-12-30' }, 'Europe/Vienna', now), {
      startDate: '2026-12-20',
      endDate: '2026-12-22',
    })
    assert.deepEqual(a.performanceStay({ start_date: '2026-12-01', end_date: '2026-12-30' }, 'Europe/Vienna', now), {
      startDate: '2026-12-12',
      endDate: '2026-12-14',
    })
    // Venue-local "today": 23:30 UTC on the 12th is already the 13th in Tokyo.
    assert.equal(
      a.performanceStay({ start_date: '2026-12-01', end_date: '2026-12-30' }, 'Asia/Tokyo', new Date('2026-12-12T23:30:00Z')).startDate,
      '2026-12-13'
    )

    // Every link is https and parses.
    for (const s of all(vienna)) assert.equal(url(s).protocol, 'https:')

    // 2. The "with ids" half, in a child process.
    for (const mode of ['direct', 'network']) {
      execFileSync(process.execPath, [...process.execArgv, process.argv[1]], {
        stdio: 'inherit',
        env: { ...cleanEnv(), AFFILIATE_SELFTEST_MODE: mode, ...(mode === 'direct' ? DIRECT : NETWORK) },
      })
    }
    console.log('affiliate selftest: ok (no ids · direct ids · Travelpayouts)')
    return
  }

  if (MODE === 'direct') {
    const h = url(a.hotelsUrl(vienna))
    assert.equal(h.hostname, 'www.booking.com', 'a direct id is never wrapped')
    assert.equal(h.searchParams.get('aid'), '111')
    assert.equal(h.searchParams.get('label'), 'perf-desk')
    assert.equal(url(a.attractionsUrl(vienna)).searchParams.get('partner'), 'tq')
    assert.equal(url(a.transfersUrl(vienna)).hostname, 'www.welcomepickups.com', 'direct ref is never wrapped')
    assert.equal(url(a.transfersUrl(vienna)).searchParams.get('ref'), 'wp')
    assert.equal(url(a.esimUrl(vienna)).searchParams.get('rc'), 'ar')
    assert.equal(url(a.trainsUrl(vienna)).searchParams.get('partnerId'), 'tl')
    assert.ok(Object.entries(a.PARTNER_STATUS).every(([k, v]) => v === (k !== 'flights')))
    return
  }

  if (MODE === 'network') {
    // Booking via Travelpayouts: the dated search survives inside `u`.
    const h = url(a.hotelsUrl({ ...vienna, placement: 'perf desk/x' }))
    assert.equal(h.origin + h.pathname, 'https://tp.media/r')
    assert.equal(h.searchParams.get('marker'), '777')
    assert.equal(h.searchParams.get('trs'), '42')
    assert.equal(h.searchParams.get('p'), '4114')
    assert.equal(h.searchParams.get('sub_id'), 'perf_desk_x', 'sub_id is sanitised')
    const inner = url(h.searchParams.get('u')!)
    assert.equal(inner.hostname, 'www.booking.com')
    assert.equal(inner.searchParams.get('checkin'), '2026-12-18')
    assert.equal(inner.searchParams.get('checkout'), '2026-12-20')
    // campaign_id only where set
    assert.equal(url(a.attractionsUrl(vienna)).searchParams.get('campaign_id'), '89')
    assert.equal(h.searchParams.get('campaign_id'), null)
    // GYG has its built-in direct id → never wrapped, never double-tracked.
    assert.equal(url(a.experiencesUrl(vienna)).hostname, 'www.getyourguide.com')
    // Flights have no programme → untouched.
    assert.equal(url(a.flightsUrl(vienna)).hostname, 'www.google.com')
    // Brands with no p stay plain even with a marker.
    assert.ok(Object.entries(a.PARTNER_STATUS).every(([k, v]) => v === (k !== 'flights')))
    return
  }
  throw new Error(`unknown mode ${MODE}`)
}

const DIRECT = {
  NEXT_PUBLIC_BOOKING_AID: '111',
  NEXT_PUBLIC_TIQETS_PARTNER: 'tq',
  NEXT_PUBLIC_TRAINLINE_PID: 'tl',
  NEXT_PUBLIC_WELCOME_PICKUPS_REF: 'wp',
  NEXT_PUBLIC_AIRALO_REF: 'ar',
}
const NETWORK = {
  NEXT_PUBLIC_TP_MARKER: '777',
  NEXT_PUBLIC_TP_TRS: '42',
  NEXT_PUBLIC_TP_P_BOOKING: '4114',
  NEXT_PUBLIC_TP_P_TIQETS: '2074',
  NEXT_PUBLIC_TP_CAMPAIGN_TIQETS: '89',
  NEXT_PUBLIC_TP_P_TRAINLINE: '1',
  NEXT_PUBLIC_TP_P_WELCOME_PICKUPS: '2',
  NEXT_PUBLIC_TP_P_AIRALO: '3',
}

function cleanEnv(): NodeJS.ProcessEnv {
  const e = { ...process.env }
  for (const k of ID_VARS) delete e[k]
  return e
}

// The bare run must not inherit ids from the shell (e.g. a local .env).
if (MODE === 'bare' && ID_VARS.some((k) => process.env[k])) {
  execFileSync(process.execPath, [...process.execArgv, process.argv[1]], {
    stdio: 'inherit',
    env: { ...cleanEnv(), AFFILIATE_SELFTEST_MODE: 'bare' },
  })
} else {
  main().catch((e) => {
    console.error(e)
    process.exit(1)
  })
}
