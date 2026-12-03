/**
 * Server-rendered season views on /calendar (Task 6): the openings ledger, the
 * two-city trips and the ICS subscribe card. The timeline and heatmap, whose
 * detail opens beside the tapped item, are client components (Interactive.tsx).
 *
 * Earning paths sit where the reader has just decided something — the run they
 * tapped, the week they picked, the night strip of a trip — and every partner
 * link carries rel="sponsored" with the disclosure line beside it.
 */
import Link from 'next/link'
import clsx from 'clsx'
import { format, parseISO } from 'date-fns'
import { ArrowUpRight } from 'lucide-react'
import { addDaysISO } from '@/lib/dates'
import { flightsUrl, hotelsUrl, trainsUrl, type TripContext } from '@/lib/affiliate'
import { KIND_LABEL } from '@/components/shared/design'
import { formatRange } from '@/components/shared/format'
import { regionOf } from '@/lib/geo'
import { SITE_URL } from '@/lib/site'
import { daysBetween, ledger, longRuns, tripCombos, tripWindows, type KindFilter, type Run, type TripLeg } from '@/lib/season'
import { Disclosure, TicketLink, eyebrow, outline, partner, primary, short, stayRange, viewHref, type CalendarParams } from './shared'

/* ---------------- 2 · openings & last nights ---------------- */

export function LedgerView({ runs, today, to, params }: { runs: Run[]; today: string; to: string; params: CalendarParams }) {
  const show = params.sel.show === 'opens' || params.sel.show === 'closes' ? params.sel.show : 'all'
  const weeks = ledger(runs, today, to, show)
  const long = longRuns(runs, today)
  const chip = (on: boolean) =>
    clsx('h-10 px-4 inline-flex items-center rounded-full text-sm whitespace-nowrap', on ? 'bg-ivory text-stage' : 'border border-[rgba(25,23,20,0.3)] hover:border-ivory')

  return (
    <section aria-label="Openings and last nights" className="grid gap-10 lg:grid-cols-[1fr_320px]">
      <div>
        <div className="flex gap-2 mb-2 overflow-x-auto">
          {([['all', 'Everything'], ['opens', 'Openings'], ['closes', 'Last nights']] as const).map(([k, l]) => (
            <Link key={k} href={viewHref(params, { show: k === 'all' ? '' : k })} scroll={false} className={chip(show === k)}>
              {l}
            </Link>
          ))}
        </div>
        {weeks.length === 0 && <p className="py-6 font-serif text-2xl">Nothing opens or closes in the next four weeks.</p>}
        {weeks.map((w) => (
          <div key={w.week} className="mt-7">
            <p className="pb-1.5 border-b border-ivory text-xs font-semibold tracking-[0.12em] uppercase">Week of {short(w.week)}</p>
            {w.days.map((d) => (
              <div key={d.date} className="grid md:grid-cols-[110px_1fr] gap-x-4 pt-2">
                <div className="pt-2 flex md:block items-baseline gap-2">
                  <span className="font-serif text-3xl md:text-4xl leading-none">{+d.date.slice(8)}</span>
                  <span className="block text-xs font-semibold text-ivory/70">{format(parseISO(d.date), 'EEE · MMM')}</span>
                </div>
                <div>
                  {d.entries.map((e) => (
                    <div key={`${e.run.id}-${e.type}`} className="grid grid-cols-[1fr_auto] sm:grid-cols-[96px_1fr_auto] gap-x-3 gap-y-1 items-center py-2.5 border-t border-[rgba(25,23,20,0.16)]">
                      <span className={clsx('col-span-2 sm:col-span-1 justify-self-start text-[11px] font-semibold tracking-[0.1em] uppercase', e.type === 'closes' ? 'text-ivory border-b border-ivory' : 'text-gold')}>
                        {e.type === 'opens' ? 'Opens' : e.type === 'closes' ? 'Last night' : 'One night'}
                      </span>
                      <span className="min-w-0">
                        <Link href={`/performances/${e.run.id}`} className="font-serif text-xl leading-tight hover:text-gold">
                          {e.run.title}
                        </Link>{' '}
                        <span className="text-[11px] text-ivory/65">{KIND_LABEL[e.run.kind]}</span>
                        <span className="block text-xs text-ivory/70">
                          {e.run.company.name} · {e.run.company.city}
                        </span>
                      </span>
                      <span>
                        <TicketLink run={e.run} last={e.type === 'closes'} />
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        ))}
      </div>

      <aside className="lg:sticky lg:top-28 self-start space-y-3">
        {long.length > 0 && (
          <div className="bg-ivory text-stage rounded-[6px] p-5">
            <p className="text-[11px] font-semibold tracking-[0.12em] uppercase text-stage/75">Playing now, for weeks</p>
            <p className="mt-1.5 font-serif text-2xl leading-tight">Long runs you can catch any night</p>
            {long.map((r) => (
              <Link key={r.id} href={`/performances/${r.id}`} className="block py-2.5 border-t border-[rgba(243,238,230,0.2)] mt-2.5 first-of-type:mt-3 hover:opacity-80">
                <span className="block font-serif text-lg leading-tight">{r.title}</span>
                <span className="text-xs opacity-75">
                  {r.company.name} · until {short(r.end_date)}
                </span>
              </Link>
            ))}
          </div>
        )}
        <SubscribeCard kind={params.kind} />
      </aside>
    </section>
  )
}

/* ---------------- 4 · trip combos ---------------- */

export function TripsView({ runs, today, params }: { runs: Run[]; today: string; params: CalendarParams }) {
  const windows = tripWindows(today, 4)
  const win = windows.find((w) => w.from === params.sel.from) ?? windows[0]
  const combos = tripCombos(runs, win)
  const chip = (on: boolean) =>
    clsx('h-10 px-4 inline-flex items-center rounded-full text-sm whitespace-nowrap', on ? 'bg-ivory text-stage' : 'border border-[rgba(25,23,20,0.3)] hover:border-ivory')

  return (
    <section aria-label="Two-city trips">
      <p className="text-sm font-semibold mb-2">Long weekends, Thursday to Monday</p>
      <div className="flex gap-2 overflow-x-auto pb-1">
        {windows.map((w) => (
          <Link key={w.from} href={viewHref(params, { from: w.from })} scroll={false} className={chip(w.from === win.from)}>
            {stayRange(w.from, w.to)}
          </Link>
        ))}
      </div>

      {combos.length === 0 ? (
        <div className="mt-6 border border-[rgba(25,23,20,0.16)] rounded-[6px] p-6 bg-stage-elevated">
          <p className="font-serif text-2xl">No neighbouring cities line up that weekend.</p>
          <p className="mt-2 text-ivory/75">Try another weekend, or widen the filters above.</p>
        </div>
      ) : (
        <div className="mt-6 grid gap-5">
          {combos.map((c) => (
            <TripCard key={`${c.a.city}-${c.b.city}`} combo={c} />
          ))}
          <Disclosure />
        </div>
      )}
    </section>
  )
}

function TripCard({ combo }: { combo: ReturnType<typeof tripCombos>[number] }) {
  const { a, b, km, productions } = combo
  const legCtx = (l: TripLeg): TripContext => ({ city: l.city, country: l.country, lat: l.lat, lng: l.lng, startDate: l.checkIn, endDate: l.checkOut })
  const european = regionOf(a.runs[0].company.country_code) === 'Europe' && regionOf(b.runs[0].company.country_code) === 'Europe'
  const travel = european
    ? { href: trainsUrl({ city: b.city, country: b.country, startDate: b.checkIn }), label: `Trains ${a.city} → ${b.city}` }
    : { href: flightsUrl({ city: b.city, country: b.country, startDate: b.checkIn }), label: `Flights ${a.city} → ${b.city}` }

  const nights = (l: TripLeg) => daysBetween(l.checkIn, l.checkOut)
  const Segment = ({ l, first }: { l: TripLeg; first: boolean }) => (
    <a
      href={hotelsUrl(legCtx(l))}
      {...partner}
      style={{ flexGrow: nights(l) }}
      className={clsx('basis-0 rounded-[4px] px-3 py-2.5 transition-opacity hover:opacity-90', first ? 'bg-gold text-stage' : 'bg-ivory text-stage')}
    >
      <span className="block text-xs font-semibold opacity-85">
        {format(parseISO(l.checkIn), 'EEE d')} – {format(parseISO(l.checkOut), 'EEE d MMM')} · {nights(l)} {nights(l) === 1 ? 'night' : 'nights'}
      </span>
      <span className="inline-flex items-center gap-1 text-[15px] font-semibold">
        Stay in {l.city} <ArrowUpRight size={14} aria-hidden />
      </span>
    </a>
  )

  const Leg = ({ l }: { l: TripLeg }) => (
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <Link href={`/cities/${l.slug}?from=${l.checkIn}&to=${l.checkOut}`} className="font-serif text-2xl hover:text-gold">
          {l.city}
        </Link>
        <a href={hotelsUrl(legCtx(l))} {...partner} className="text-sm font-medium text-gold hover:underline whitespace-nowrap">
          Hotels, {stayRange(l.checkIn, l.checkOut)} ↗
        </a>
      </div>
      <ul className="mt-1">
        {l.runs.map((r) => {
          const last = r.end_date < l.checkOut
          return (
            <li key={r.id} className="py-2 border-t border-[rgba(25,23,20,0.16)] flex items-center gap-3">
              <span className="flex-1 min-w-0">
                <Link href={`/performances/${r.id}`} className="block font-serif text-lg leading-tight hover:text-gold">
                  {r.title}
                </Link>
                <span className={clsx('text-xs', last ? 'text-gold font-semibold' : 'text-ivory/70')}>
                  {r.company.name} · {last ? `last night ${short(r.end_date)}` : r.start_date > l.checkIn ? `from ${short(r.start_date)}` : `until ${short(r.end_date)}`}
                </span>
              </span>
              <TicketLink run={r} last={last} />
            </li>
          )
        })}
      </ul>
    </div>
  )

  return (
    <article className="border border-ivory bg-stage-elevated rounded-[6px] p-5 md:p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className={eyebrow}>
            {productions} productions · {km.toLocaleString('en-GB')} km apart
          </p>
          <h2 className="mt-1.5 font-serif text-3xl md:text-4xl leading-tight">
            {a.city} <span className="text-brass">→</span> {b.city}
          </h2>
          <p className="mt-1 text-sm text-ivory/75">{formatRange(a.checkIn, addDaysISO(b.checkOut, -1))} · nights in both cities</p>
        </div>
        <a href={travel.href} {...partner} className={outline}>
          {travel.label} <ArrowUpRight size={14} aria-hidden />
        </a>
      </div>

      <div className="mt-4 flex gap-1.5">
        <Segment l={a} first />
        <Segment l={b} first={false} />
      </div>
      <p className="mt-1.5 text-[11px] text-ivory/65">A suggested split — check each house for the exact nights inside its run.</p>

      <div className="mt-5 grid gap-6 md:grid-cols-2 md:gap-10">
        <Leg l={a} />
        <Leg l={b} />
      </div>
    </article>
  )
}

/* ---------------- ICS subscribe ---------------- */

export function SubscribeCard({ kind }: { kind: KindFilter }) {
  const path = `/calendar/feed.ics${kind !== 'all' ? `?kind=${kind}` : ''}`
  const https = `${SITE_URL}${path}`
  const webcal = https.replace(/^https?:\/\//, 'webcal://')
  return (
    <div id="subscribe" className="scroll-mt-28 border border-ivory bg-stage-elevated rounded-[6px] p-5">
      <p className={eyebrow}>Subscribe</p>
      <p className="mt-1.5 font-serif text-2xl leading-tight">Every opening and last night, in your own calendar</p>
      <p className="mt-1.5 text-sm text-ivory/75">
        One entry per opening and per last night{kind !== 'all' ? ` (${kind} only)` : ''} — updated as houses confirm new dates.
      </p>
      <div className="mt-4 flex flex-wrap gap-2">
        <a href={webcal} className={primary}>
          Apple &amp; Outlook
        </a>
        <a href={`https://calendar.google.com/calendar/r?cid=${encodeURIComponent(webcal)}`} target="_blank" rel="noopener noreferrer" className={outline + ' min-h-[48px]'}>
          Google Calendar <ArrowUpRight size={14} aria-hidden />
        </a>
      </div>
      <a href={path} className="mt-3 inline-flex min-h-[40px] items-center text-sm text-ivory/75 underline hover:text-gold">
        Download the .ics file
      </a>
    </div>
  )
}
