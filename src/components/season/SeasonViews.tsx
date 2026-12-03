/**
 * The four season views on /calendar (Task 6). Server components: every
 * selection (a run, a heatmap cell, a trip window) is a link with query
 * params, so each state is shareable and works without client JavaScript.
 *
 * Earning paths sit where the reader has just decided something — the run they
 * tapped, the week they picked, the night strip of a trip — and every partner
 * link carries rel="sponsored" with the disclosure line beside it.
 */
import Link from 'next/link'
import clsx from 'clsx'
import { format, parseISO } from 'date-fns'
import { ArrowUpRight, X } from 'lucide-react'
import { addDaysISO } from '@/lib/dates'
import { experiencesUrl, flightsUrl, hotelsUrl, trainsUrl, type TripContext } from '@/lib/affiliate'
import { ticketTarget, KIND_LABEL } from '@/components/shared/design'
import { formatRange } from '@/components/shared/format'
import { regionOf } from '@/lib/cities'
import { SITE_URL } from '@/lib/site'
import {
  daysBetween,
  heatmap,
  ledger,
  longRuns,
  runsInWeek,
  timeline,
  tripCombos,
  tripWindows,
  type KindFilter,
  type Run,
  type TripLeg,
} from '@/lib/season'

export interface CalendarParams {
  view: string
  kind: KindFilter
  region: string
  /** Raw search params — the per-view selection (run, city, week, from, show). */
  sel: Record<string, string | undefined>
}

/* ---------------- shared bits ---------------- */

function viewHref(p: CalendarParams, extra: Record<string, string>, hash = '') {
  const q = new URLSearchParams()
  if (p.view !== 'timeline') q.set('view', p.view)
  if (p.kind !== 'all') q.set('kind', p.kind)
  if (p.region) q.set('region', p.region)
  for (const [k, v] of Object.entries(extra)) if (v) q.set(k, v)
  const s = q.toString()
  return `/calendar${s ? `?${s}` : ''}${hash}`
}

const short = (iso: string) => format(parseISO(iso), 'd MMM')
/** "14–17 Dec" for a hotel stay (check-out shown as the morning you leave). */
const stayRange = (inIso: string, outIso: string) =>
  inIso.slice(0, 7) === outIso.slice(0, 7) ? `${+inIso.slice(8)}–${short(outIso)}` : `${short(inIso)} – ${short(outIso)}`

const ctxFor = (r: Run, startDate?: string, endDate?: string): TripContext => ({
  city: r.company.city,
  country: r.company.country,
  lat: r.company.lat,
  lng: r.company.lng,
  startDate,
  endDate,
})

const partner = { target: '_blank', rel: 'noopener noreferrer sponsored' } as const
const eyebrow = 'text-[11px] font-semibold tracking-[0.12em] uppercase text-gold'
const primary =
  'min-h-[48px] px-5 inline-flex items-center justify-center gap-1.5 rounded-full bg-gold text-stage text-sm font-semibold hover:bg-gold-bright transition-colors'
const outline =
  'min-h-[44px] px-4 inline-flex items-center justify-center gap-1.5 rounded-full border border-ivory text-sm font-medium hover:bg-stage-raised transition-colors'

function Disclosure({ className }: { className?: string }) {
  return (
    <p className={clsx('text-xs leading-relaxed text-ivory/65', className)}>
      Partner links — we may earn a commission, at no cost to you.{' '}
      <Link href="/disclosure" className="underline hover:text-gold">
        How we earn
      </Link>
    </p>
  )
}

function TicketLink({ run, last = false, className }: { run: Run; last?: boolean; className?: string }) {
  const t = ticketTarget(run, run.company)
  if (!t) return null
  return (
    <a href={t.url} target="_blank" rel="noopener noreferrer" className={clsx(last ? primary : outline, 'min-h-[40px] h-10 whitespace-nowrap', className)}>
      {last ? 'Last chance' : t.isBoxOffice ? 'Box office' : 'Tickets'} <ArrowUpRight size={14} aria-hidden />
    </a>
  )
}

/* ---------------- 1 · timeline ---------------- */

const LANE = 30

export function TimelineView({ runs, today, from, to, params }: { runs: Run[]; today: string; from: string; to: string; params: CalendarParams }) {
  const rows = timeline(runs, from, to)
  const total = daysBetween(from, to)
  const pct = (iso: string) => (daysBetween(from, iso) / total) * 100
  const months: string[] = []
  for (let m = from; m < to; m = format(new Date(Date.UTC(+m.slice(0, 4), +m.slice(5, 7), 1)), 'yyyy-MM-dd')) months.push(m)
  const selected = runs.find((r) => r.id === params.sel.run) ?? null

  return (
    <section aria-label="Season timeline" className="min-w-0">
      {selected && <SelectedRun run={selected} runs={runs} today={today} params={params} />}

      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-[13px] text-ivory/80 mb-3">
        <span className="inline-flex items-center gap-2"><span className="w-6 h-3 rounded-[2px] bg-gold" />Ballet</span>
        <span className="inline-flex items-center gap-2"><span className="w-6 h-3 rounded-[2px] border border-ivory bg-stage-elevated" />Opera</span>
        <span className="inline-flex items-center gap-2"><span className="h-4 border-l border-dashed border-gold" />Today</span>
        <span className="md:hidden">Swipe sideways for later months →</span>
      </div>

      <div className="overflow-x-auto -mx-4 md:mx-0">
        <div className="min-w-[1080px] px-4 md:px-0">
          {/* Month axis */}
          <div className="grid grid-cols-[150px_1fr] border-b border-ivory">
            <span className="sticky left-0 bg-stage" />
            <div className="relative h-8">
              {months.map((m) => (
                <span
                  key={m}
                  className="absolute top-0 bottom-0 border-l border-ivory pl-1.5 text-xs font-semibold tracking-[0.08em] uppercase"
                  style={{ left: `${Math.max(0, pct(m))}%` }}
                >
                  {format(parseISO(m), m.slice(5, 7) === '01' ? 'MMM yyyy' : 'MMM')}
                </span>
              ))}
            </div>
          </div>

          {rows.map((c) => (
            <div key={c.city} className="grid grid-cols-[150px_1fr] border-b border-[rgba(25,23,20,0.16)]">
              <div className="sticky left-0 z-10 bg-stage py-2.5 pr-3">
                <Link href={`/cities/${c.slug}`} className="font-serif text-[22px] leading-tight hover:text-gold">
                  {c.city}
                </Link>
                <p className="text-xs text-ivory/70">
                  {c.runs} {c.runs === 1 ? 'run' : 'runs'}
                </p>
              </div>
              <div className="relative" style={{ height: c.lanes * LANE + 14 }}>
                <span className="absolute top-0 bottom-0 border-l border-dashed border-gold" style={{ left: `${pct(today)}%` }} aria-hidden />
                {c.bars.map((b) => {
                  const ballet = b.run.kind === 'ballet'
                  const on = selected?.id === b.run.id
                  const top = 7 + b.lane * LANE
                  const href = viewHref(params, { run: b.run.id }, '#selected')
                  const label = `${b.run.title}, ${b.run.company.name}, ${formatRange(b.run.start_date, b.run.end_date)}`
                  return (
                    <span key={b.run.id}>
                      <Link
                        href={href}
                        scroll={false}
                        title={label}
                        aria-label={label}
                        className={clsx(
                          'absolute h-6 rounded-[3px] flex items-center px-2 overflow-hidden transition-shadow hover:shadow-[0_0_0_2px_rgba(25,23,20,0.35)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-ivory',
                          ballet ? 'bg-gold text-stage' : 'bg-stage-elevated border border-ivory text-ivory',
                          on && 'ring-2 ring-brass ring-offset-2 ring-offset-stage'
                        )}
                        style={{ left: `${b.left}%`, width: `${b.width}%`, top }}
                      >
                        {b.inside && <span className="text-xs font-medium whitespace-nowrap">{b.run.title}</span>}
                      </Link>
                      {!b.inside && (
                        <Link
                          href={href}
                          scroll={false}
                          tabIndex={-1}
                          aria-hidden
                          className="absolute h-6 flex items-center text-xs font-medium whitespace-nowrap hover:underline"
                          style={
                            b.labelLeft
                              ? { right: `calc(${100 - b.left}% + 6px)`, top }
                              : { left: `calc(${b.left + b.width}% + 6px)`, top }
                          }
                        >
                          {b.run.title}
                        </Link>
                      )}
                    </span>
                  )
                })}
              </div>
            </div>
          ))}
        </div>
      </div>
      <p className="mt-3 text-xs text-ivory/70">
        Bars span each house&apos;s published run, first to last night. Tap one for tickets and a stay fitted to it.
      </p>
    </section>
  )
}

function SelectedRun({ run, runs, today, params }: { run: Run; runs: Run[]; today: string; params: CalendarParams }) {
  const checkIn = run.start_date > today ? run.start_date : today
  const lastOut = addDaysISO(run.end_date, 1)
  const out = addDaysISO(checkIn, 2) < lastOut ? addDaysISO(checkIn, 2) : lastOut
  const also = runs.filter((r) => r.id !== run.id && r.company.city === run.company.city && r.start_date <= run.end_date && r.end_date >= checkIn)
  const venue = run.venue ?? run.company.venue
  return (
    <div id="selected" className="scroll-mt-28 mb-6 border border-ivory bg-stage-elevated rounded-[6px] p-5 md:p-6 relative">
      <Link href={viewHref(params, {})} scroll={false} aria-label="Close" className="absolute top-3 right-3 w-10 h-10 inline-flex items-center justify-center rounded-full hover:bg-stage-raised">
        <X size={18} aria-hidden />
      </Link>
      <div className="grid gap-5 lg:grid-cols-[1fr_auto] lg:items-end">
        <div className="pr-10">
          <p className={eyebrow}>{KIND_LABEL[run.kind]} · {run.company.city}</p>
          <Link href={`/performances/${run.id}`} className="block mt-1.5 font-serif text-3xl md:text-4xl leading-tight hover:text-gold">
            {run.title}
          </Link>
          <p className="mt-1 text-[15px] text-ivory/75">
            {run.company.name}
            {venue ? ` · ${venue}` : ''} · {formatRange(run.start_date, run.end_date)}
          </p>
          {also.length > 0 && (
            <p className="mt-2 text-sm">
              Also in {run.company.city} then:{' '}
              {also.slice(0, 3).map((r, i) => (
                <span key={r.id}>
                  {i > 0 && ', '}
                  <Link href={viewHref(params, { run: r.id }, '#selected')} scroll={false} className="font-semibold hover:text-gold">
                    {r.title}
                  </Link>
                </span>
              ))}
            </p>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <TicketLink run={run} className="!bg-gold !text-stage !border-gold h-12 min-h-[48px] px-5" />
          <a href={hotelsUrl(ctxFor(run, checkIn, out))} {...partner} className={outline + ' min-h-[48px]'}>
            Hotels, {stayRange(checkIn, out)} <ArrowUpRight size={14} aria-hidden />
          </a>
          <Link href={`/performances/${run.id}`} className={outline + ' min-h-[48px]'}>
            Details
          </Link>
        </div>
      </div>
      <Disclosure className="mt-3" />
    </div>
  )
}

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

/* ---------------- 3 · heatmap ---------------- */

function shade(n: number) {
  if (n === 0) return 'text-ivory/30'
  if (n >= 5) return 'bg-gold text-stage'
  if (n >= 3) return 'bg-[rgba(110,30,43,0.62)] text-stage'
  if (n === 2) return 'bg-[rgba(110,30,43,0.3)]'
  return 'bg-[rgba(110,30,43,0.13)]'
}

export function HeatmapView({ runs, today, firstWeek, params }: { runs: Run[]; today: string; firstWeek: string; params: CalendarParams }) {
  const { weeks, rows } = heatmap(runs, firstWeek, 13)
  // The selection — or, before the reader picks, the single busiest week.
  let pick = rows.find((r) => r.slug === params.sel.city && weeks.includes(params.sel.week ?? ''))
  let week = pick ? params.sel.week! : ''
  if (!pick) {
    let best = -1
    for (const r of rows)
      r.counts.forEach((n, i) => {
        if (n > best) {
          best = n
          pick = r
          week = weeks[i]
        }
      })
  }
  const cols = { gridTemplateColumns: `128px repeat(${weeks.length}, minmax(40px, 1fr))` }

  return (
    <section aria-label="Busiest weeks by city" className="grid gap-8 lg:grid-cols-[1fr_360px] items-start">
      <div className="min-w-0">
        <div className="overflow-x-auto -mx-4 md:mx-0">
          <div className="min-w-[700px] px-4 md:px-0">
            <div className="grid gap-1 items-end pb-1.5 border-b border-ivory" style={cols}>
              <span className="sticky left-0 bg-stage text-xs text-ivory/70">Week of</span>
              {weeks.map((w) => (
                <span key={w} className={clsx('text-[11px] font-semibold text-center leading-tight', w === week && 'text-gold')}>
                  {+w.slice(8)}
                  <br />
                  {format(parseISO(w), 'MMM')}
                </span>
              ))}
            </div>
            {rows.map((r) => (
              <div key={r.city} className="grid gap-1 items-center py-[3px]" style={cols}>
                <Link href={`/cities/${r.slug}`} className="sticky left-0 z-10 bg-stage font-serif text-lg leading-tight truncate hover:text-gold">
                  {r.city}
                </Link>
                {r.counts.map((n, i) => {
                  const on = pick?.city === r.city && weeks[i] === week
                  const label = `${r.city}, week of ${short(weeks[i])}: ${n} ${n === 1 ? 'production' : 'productions'}`
                  return n === 0 ? (
                    <span key={i} className="h-10 flex items-center justify-center text-sm text-ivory/30" aria-label={label}>
                      ·
                    </span>
                  ) : (
                    <Link
                      key={i}
                      href={viewHref(params, { city: r.slug, week: weeks[i] }, '#week')}
                      scroll={false}
                      aria-label={label}
                      aria-current={on ? 'true' : undefined}
                      className={clsx(
                        'h-10 rounded-[3px] flex items-center justify-center text-sm font-semibold tabular-nums transition-shadow hover:shadow-[0_0_0_2px_#191714]',
                        shade(n),
                        on && 'outline outline-2 outline-ivory outline-offset-1'
                      )}
                    >
                      {n}
                    </Link>
                  )
                })}
              </div>
            ))}
          </div>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-3 text-xs text-ivory/70">
          Productions on stage that week
          {[1, 2, 3, 5].map((n) => (
            <span key={n} className="inline-flex items-center gap-1">
              <span className={clsx('w-5 h-3.5 rounded-[2px]', shade(n))} />
              {n === 5 ? '5+' : n === 3 ? '3–4' : n}
            </span>
          ))}
          <span className="md:hidden">· Swipe for later weeks →</span>
        </div>
      </div>

      {pick && <WeekPanel runs={runsInWeek(runs, pick.city, week)} city={pick.city} slug={pick.slug} week={week} today={today} />}
    </section>
  )
}

function WeekPanel({ runs, city, slug, week, today }: { runs: Run[]; city: string; slug: string; week: string; today: string }) {
  if (!runs.length) return null
  const checkIn = week > today ? week : today
  const weekOut = addDaysISO(week, 7)
  const out = addDaysISO(checkIn, 3) < weekOut ? addDaysISO(checkIn, 3) : weekOut
  const ctx = ctxFor(runs[0], checkIn, out)
  return (
    <aside id="week" className="scroll-mt-28 lg:sticky lg:top-28 border border-ivory bg-stage-elevated rounded-[6px] p-5">
      <p className={eyebrow}>
        {city} · week of {short(week)}
      </p>
      <p className="mt-1.5 font-serif text-3xl leading-tight">
        {runs.length} {runs.length === 1 ? 'production' : 'productions'} on stage
      </p>
      <a href={hotelsUrl(ctx)} {...partner} className={primary + ' w-full mt-4 min-h-[52px] text-base'}>
        Hotels in {city}, {stayRange(checkIn, out)} <ArrowUpRight size={16} aria-hidden />
      </a>
      <ul className="mt-4">
        {runs.map((r) => {
          const last = r.end_date >= week && r.end_date <= addDaysISO(week, 6)
          return (
            <li key={r.id} className="py-2.5 border-t border-[rgba(25,23,20,0.16)] flex items-center gap-3">
              <span className="flex-1 min-w-0">
                <Link href={`/performances/${r.id}`} className="block font-serif text-lg leading-tight hover:text-gold">
                  {r.title}
                </Link>
                <span className={clsx('text-xs', last ? 'text-gold font-semibold' : 'text-ivory/70')}>
                  {KIND_LABEL[r.kind]} · {last ? `last night ${short(r.end_date)}` : r.start_date > week ? `from ${short(r.start_date)}` : `until ${short(r.end_date)}`}
                </span>
              </span>
              <TicketLink run={r} />
            </li>
          )
        })}
      </ul>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <a href={experiencesUrl(ctx)} {...partner} className={outline}>
          Things to do <ArrowUpRight size={14} aria-hidden />
        </a>
        <a href={flightsUrl(ctx)} {...partner} className={outline}>
          Flights <ArrowUpRight size={14} aria-hidden />
        </a>
      </div>
      <Link href={`/cities/${slug}?from=${checkIn}&to=${out}`} className="mt-3 inline-flex min-h-[40px] items-center text-sm font-medium text-gold hover:underline">
        Plan these dates in {city} →
      </Link>
      <Disclosure className="mt-1" />
    </aside>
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
