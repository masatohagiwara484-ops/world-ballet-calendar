'use client'

/**
 * Compare companies — the Timeline view (owner, 2026-12-09).
 *
 * The reader picks up to ten companies and puts them in the order they want;
 * each becomes one compact strip across the months. A run is a line from its
 * first night to its last |———|, a published night is a dot on it, and a run
 * whose nights the house has not published is a dashed line ("Nights to be
 * confirmed"). Titles live in the list under the board, so shrinking the
 * strips never hides a word. Rows reorder by dragging the handle (mouse or
 * touch) or with the arrow keys on it.
 */
import { useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from 'react'
import Link from 'next/link'
import clsx from 'clsx'
import { addMonths, format, parseISO } from 'date-fns'
import { GripVertical, X } from 'lucide-react'
import Picker from '@/components/ui/Picker'
import { KIND_LABEL } from '@/components/shared/design'
import { formatRange } from '@/components/shared/format'
import { companiesOf, companyStrips, daysBetween, type Run } from '@/lib/season'
import { nightsOf, runSpan, NIGHTS_TBC } from '@/lib/nights'
import { TicketLink, eyebrow, viewHref, type CalendarParams } from './shared'

export const MAX_COMPARE = 10
const STORE = 'premiere.compare'
/** First choice for a reader who has not picked yet — those present are used. */
const DEFAULTS = ['paris-opera-ballet', 'royal-ballet', 'wiener-staatsballett']

/** Height of one lane (one run, or overlapping runs stacked), px. */
const LANE = 22

function cleanSlugs(list: string[], known: Set<string>) {
  const out: string[] = []
  for (const s of list) if (known.has(s) && !out.includes(s) && out.length < MAX_COMPARE) out.push(s)
  return out
}

function syncUrl(href: string) {
  window.history.replaceState(window.history.state, '', href)
}

export default function CompareBoard({
  pool,
  offered,
  today,
  from,
  to,
  params,
}: {
  /** Every run of the chosen kind — a company already on the board stays whatever the filters say. */
  pool: Run[]
  /** Companies the region / country filters offer for adding. */
  offered: { slug: string; name: string; city: string; country: string; runs: number }[]
  today: string
  from: string
  to: string
  params: CalendarParams
}) {
  const all = useMemo(() => companiesOf(pool), [pool])
  const known = useMemo(() => new Set(all.map((c) => c.slug)), [all])
  const fromUrl = params.sel.compare

  const [slugs, setSlugs] = useState<string[]>(() => {
    const asked = cleanSlugs((fromUrl ?? '').split(','), known)
    if (asked.length) return asked
    const d = cleanSlugs(DEFAULTS, known)
    return d.length ? d : all.slice(0, 3).map((c) => c.slug)
  })
  // A reader's own board comes back on their next visit (a shared link wins).
  useEffect(() => {
    if (!fromUrl) {
      try {
        const saved = cleanSlugs((window.localStorage.getItem(STORE) ?? '').split(','), known)
        if (saved.length) setSlugs(saved)
      } catch {
        /* storage unavailable — the defaults stand */
      }
    }
  }, [fromUrl, known])

  const commit = (next: string[]) => {
    setSlugs(next)
    syncUrl(viewHref(params, { compare: next.join(',') }))
    try {
      window.localStorage.setItem(STORE, next.join(','))
    } catch {
      /* fine — the URL still carries it */
    }
  }

  const [openSlug, setOpenSlug] = useState<string | null>(null)
  const [runId, setRunId] = useState<string | null>(null)
  const shown = openSlug && slugs.includes(openSlug) ? openSlug : slugs[0] ?? null

  const strips = useMemo(() => companyStrips(pool, slugs, from, to), [pool, slugs, from, to])
  const total = daysBetween(from, to)
  const months = useMemo(() => {
    const out: { iso: string; left: number; width: number }[] = []
    for (let m = parseISO(from); format(m, 'yyyy-MM-dd') < to; m = addMonths(m, 1)) {
      const iso = format(m, 'yyyy-MM-dd')
      const next = format(addMonths(m, 1), 'yyyy-MM-dd')
      const a = daysBetween(from, iso)
      const b = Math.min(total, daysBetween(from, next))
      out.push({ iso, left: (a / total) * 100, width: ((b - a) / total) * 100 })
    }
    return out
  }, [from, to, total])
  const todayPct = today >= from && today < to ? ((daysBetween(from, today) + 0.5) / total) * 100 : null

  /* ---- drag to reorder ---- */
  const list = useRef<HTMLOListElement>(null)
  const [drag, setDrag] = useState<{ i: number; dy: number; to: number; h: number } | null>(null)
  const start = useRef<{ y: number; mids: number[]; tops: number[] } | null>(null)

  const onDown = (i: number) => (e: RPointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0) return
    const rows = [...(list.current?.querySelectorAll<HTMLElement>(':scope > li') ?? [])]
    const rects = rows.map((r) => r.getBoundingClientRect())
    start.current = { y: e.clientY, mids: rects.map((r) => r.top + r.height / 2), tops: rects.map((r) => r.top) }
    e.currentTarget.setPointerCapture(e.pointerId)
    setDrag({ i, dy: 0, to: i, h: rects[i]?.height ?? 0 })
  }
  const onMove = (e: RPointerEvent<HTMLButtonElement>) => {
    if (!drag || !start.current) return
    const dy = e.clientY - start.current.y
    const centre = start.current.mids[drag.i] + dy
    let target = 0
    start.current.mids.forEach((m, j) => {
      if (j !== drag.i && m < centre) target++
    })
    setDrag({ ...drag, dy, to: target })
  }
  const onUp = () => {
    if (drag && drag.to !== drag.i) {
      const next = [...slugs]
      const [moved] = next.splice(drag.i, 1)
      next.splice(drag.to, 0, moved)
      commit(next)
    }
    setDrag(null)
    start.current = null
  }
  const nudge = (i: number, by: number) => {
    const j = i + by
    if (j < 0 || j >= slugs.length) return
    const next = [...slugs]
    ;[next[i], next[j]] = [next[j], next[i]]
    commit(next)
    // Keep the keyboard on the row that moved.
    requestAnimationFrame(() => list.current?.querySelectorAll<HTMLElement>('[data-handle]')[j]?.focus())
  }
  const shift = (j: number) => {
    if (!drag || j === drag.i) return 0
    if (drag.i < drag.to && j > drag.i && j <= drag.to) return -drag.h
    if (drag.i > drag.to && j >= drag.to && j < drag.i) return drag.h
    return 0
  }

  const addable = offered.filter((c) => !slugs.includes(c.slug))
  const full = slugs.length >= MAX_COMPARE
  const filtered = !!(params.region || params.country)

  const detail = strips.find((s) => s.slug === shown) ?? null
  const panel = useRef<HTMLDivElement>(null)
  const openRun = (slug: string, id: string | null) => {
    setOpenSlug(slug)
    setRunId(id)
    requestAnimationFrame(() => {
      const el = panel.current
      if (!el) return
      const r = el.getBoundingClientRect()
      if (r.top > window.innerHeight - 120) {
        const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
        el.scrollIntoView({ block: 'start', behavior: reduce ? 'auto' : 'smooth' })
      }
    })
  }

  return (
    <section aria-label="Compare companies" className={clsx(drag && 'select-none')}>
      {/* Choose */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <p className="text-sm text-ivory/75">
          <span className="font-semibold text-ivory tabular-nums">{slugs.length}</span> of {MAX_COMPARE} companies · drag{' '}
          <GripVertical size={13} aria-hidden className="inline -mt-0.5" /> to reorder
        </p>
        {full ? (
          <p className="text-sm text-ivory/70">Up to {MAX_COMPARE} companies — remove one to add another.</p>
        ) : addable.length ? (
          <Picker
            label={filtered ? 'Add a company · filtered' : 'Add a company'}
            value=""
            options={[
              { value: '', label: 'Choose…' },
              ...addable
                .slice()
                .sort((a, b) => a.country.localeCompare(b.country) || a.name.localeCompare(b.name))
                .map((c) => ({ value: c.slug, label: c.name, hint: c.city, group: c.country })),
            ]}
            onChange={(v) => v && commit([...slugs, v])}
            className="w-full sm:w-[300px]"
          />
        ) : (
          <p className="text-sm text-ivory/70">Every company in this selection is on the board.</p>
        )}
      </div>

      {/* Legend */}
      <p className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 text-[13px] text-ivory/75">
        <span className="inline-flex items-center gap-2">
          <Line kind="ballet" tbc={false} width={34} /> Ballet
        </span>
        <span className="inline-flex items-center gap-2">
          <Line kind="opera" tbc={false} width={34} /> Opera
        </span>
        <span className="inline-flex items-center gap-2">
          <Line kind="opera" tbc={false} width={34} dots={[25, 55, 80]} /> Published nights
        </span>
        <span className="inline-flex items-center gap-2">
          <Line kind="opera" tbc width={34} /> {NIGHTS_TBC}
        </span>
      </p>

      {slugs.length === 0 ? (
        <div className="mt-5 border border-[rgba(25,23,20,0.16)] rounded-[6px] p-6 bg-stage-elevated">
          <p className="font-serif text-2xl">Choose companies to compare.</p>
          <p className="mt-2 text-ivory/75">Add up to {MAX_COMPARE} and their seasons line up month by month.</p>
        </div>
      ) : (
        <div className="mt-4 -mx-4 md:mx-0 overflow-x-auto overscroll-x-contain border-y border-ivory">
          <div className="min-w-full w-max [--m:52px] md:[--m:88px]">
            {/* Month axis */}
            <div className="flex border-b border-[rgba(25,23,20,0.3)]">
              <div className="sticky left-0 z-20 shrink-0 w-[140px] md:w-[232px] bg-stage px-4 md:px-3 py-2 text-[10px] font-semibold tracking-[0.12em] uppercase text-gold">
                Company
              </div>
              <div className="relative h-8" style={{ width: `calc(var(--m) * ${months.length})` }}>
                {months.map((m, i) => (
                  <span
                    key={m.iso}
                    className="absolute top-0 bottom-0 pl-1.5 pt-2 border-l border-[rgba(25,23,20,0.3)] text-[11px] md:text-xs font-semibold uppercase tracking-[0.06em] whitespace-nowrap"
                    style={{ left: `${m.left}%`, width: `${m.width}%` }}
                  >
                    {format(parseISO(m.iso), 'MMM')}
                    {(i === 0 || m.iso.slice(5, 7) === '01') && (
                      <span className="font-normal text-ivory/60"> {format(parseISO(m.iso), 'yy')}</span>
                    )}
                  </span>
                ))}
              </div>
            </div>

            {/* Strips */}
            <ol ref={list} aria-label="Companies on the board — drag the handle or use the arrow keys to reorder">
              {slugs.map((slug, i) => {
                const s = strips.find((x) => x.slug === slug)
                const c = all.find((x) => x.slug === slug)
                if (!c) return null
                const dragging = drag?.i === i
                const lanes = s?.lanes ?? 1
                const on = shown === slug
                return (
                  <li
                    key={slug}
                    className={clsx(
                      'flex border-b border-[rgba(25,23,20,0.12)] last:border-b-0 bg-stage',
                      dragging ? 'relative z-30 shadow-[0_10px_30px_rgba(25,23,20,0.18)]' : drag && 'transition-transform duration-200 ease-soft'
                    )}
                    style={{ transform: dragging ? `translateY(${drag!.dy}px)` : `translateY(${shift(i)}px)` }}
                  >
                    <div
                      className={clsx(
                        'sticky left-0 z-10 shrink-0 w-[140px] md:w-[232px] flex items-center border-r border-[rgba(25,23,20,0.12)]',
                        on ? 'bg-stage-raised' : 'bg-stage'
                      )}
                    >
                      <button
                        type="button"
                        data-handle
                        aria-label={`Move ${c.name} — drag, or press the up and down arrows`}
                        onPointerDown={onDown(i)}
                        onPointerMove={onMove}
                        onPointerUp={onUp}
                        onPointerCancel={onUp}
                        onKeyDown={(e) => {
                          if (e.key === 'ArrowUp') {
                            e.preventDefault()
                            nudge(i, -1)
                          }
                          if (e.key === 'ArrowDown') {
                            e.preventDefault()
                            nudge(i, 1)
                          }
                        }}
                        className={clsx(
                          'shrink-0 w-7 md:w-9 self-stretch inline-flex items-center justify-center text-ivory/50 hover:text-ivory touch-none select-none',
                          dragging ? 'cursor-grabbing text-ivory' : 'cursor-grab'
                        )}
                      >
                        <GripVertical size={16} aria-hidden />
                      </button>
                      <button
                        type="button"
                        onClick={() => openRun(slug, null)}
                        aria-pressed={on}
                        className="flex-1 min-w-0 py-2 text-left"
                      >
                        <span className="block font-serif text-[14px] md:text-[17px] leading-[1.15] line-clamp-2 md:line-clamp-1">{c.name}</span>
                        <span className="block text-[11px] text-ivory/65 truncate">
                          {c.city}
                          <span className="hidden md:inline"> · {c.country}</span>
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => commit(slugs.filter((x) => x !== slug))}
                        aria-label={`Remove ${c.name}`}
                        className="shrink-0 w-7 md:w-8 h-10 inline-flex items-center justify-center text-ivory/45 hover:text-ivory"
                      >
                        <X size={14} aria-hidden />
                      </button>
                    </div>
                    <div className="relative" style={{ width: `calc(var(--m) * ${months.length})`, minHeight: lanes * LANE + 20 }}>
                      {months.map((m) => (
                        <span key={m.iso} aria-hidden className="absolute top-0 bottom-0 border-l border-[rgba(25,23,20,0.08)]" style={{ left: `${m.left}%` }} />
                      ))}
                      {todayPct !== null && (
                        <span aria-hidden className="absolute top-0 bottom-0 border-l border-dashed border-gold/60" style={{ left: `${todayPct}%` }} />
                      )}
                      <div className="absolute inset-x-0 top-1/2 -translate-y-1/2" style={{ height: lanes * LANE }}>
                      {s?.lines.map((l) => (
                        <button
                          key={l.run.id}
                          type="button"
                          onClick={() => openRun(slug, l.run.id)}
                          title={`${l.run.title} · ${formatRange(runSpan(l.run)!.start, runSpan(l.run)!.end)}`}
                          aria-label={`${l.run.title}, ${KIND_LABEL[l.run.kind]}, ${formatRange(runSpan(l.run)!.start, runSpan(l.run)!.end)}`}
                          className={clsx(
                            'absolute flex items-center rounded-[2px] hover:bg-[rgba(25,23,20,0.06)] focus-visible:outline focus-visible:outline-1 focus-visible:outline-ivory',
                            runId === l.run.id && on && 'bg-[rgba(110,30,43,0.1)]'
                          )}
                          style={{ left: `${l.left}%`, width: `max(${l.width}%, 10px)`, top: l.lane * LANE, height: LANE }}
                        >
                          <Line kind={l.run.kind} tbc={l.dots === null} dots={l.dots ?? undefined} />
                        </button>
                      ))}
                      </div>
                      {s && s.lines.length === 0 && (
                        <span className="absolute left-2 top-1/2 -translate-y-1/2 text-[12px] italic text-ivory/55 whitespace-nowrap">
                          Nothing published in this period yet
                        </span>
                      )}
                    </div>
                  </li>
                )
              })}
            </ol>
          </div>
        </div>
      )}

      {/* What the tapped company plays */}
      {detail && (
        <div ref={panel} className="mt-6 scroll-mt-24">
          <div className="flex items-baseline justify-between gap-3 border-b border-ivory pb-2">
            <h2 className="font-serif text-2xl md:text-3xl leading-tight">{detail.name}</h2>
            <p className="text-sm text-ivory/65 shrink-0">
              {detail.city}, {detail.country}
            </p>
          </div>
          {detail.lines.length === 0 ? (
            <p className="py-4 text-ivory/70">Nothing published in this period yet.</p>
          ) : (
            <ol>
              {detail.lines.map((l, n) => {
                const span = runSpan(l.run)!
                const nights = nightsOf(l.run)
                const hit = runId === l.run.id
                return (
                  <li
                    key={l.run.id}
                    className={clsx(
                      'py-3 border-b border-[rgba(25,23,20,0.12)] grid grid-cols-[1.5rem_1fr] md:grid-cols-[1.5rem_1fr_auto] gap-x-3 gap-y-2 items-baseline',
                      hit && 'bg-stage-raised -mx-2 px-2'
                    )}
                  >
                    <span className="text-xs text-ivory/55 tabular-nums">{n + 1}</span>
                    <div className="min-w-0">
                      <p className={eyebrow}>{KIND_LABEL[l.run.kind]}</p>
                      <Link href={`/performances/${l.run.id}`} className="font-serif text-xl leading-tight hover:text-gold">
                        {l.run.title}
                      </Link>
                      <p className="text-sm text-ivory/75 tabular-nums">
                        {formatRange(span.start, span.end)}
                        {nights ? ` · ${nights.length} night${nights.length === 1 ? '' : 's'}` : ` · ${NIGHTS_TBC}`}
                      </p>
                    </div>
                    <div className="col-start-2 md:col-start-3 flex flex-wrap gap-2">
                      <TicketLink run={l.run} className="min-h-[40px] h-10" />
                      <Link
                        href={`/performances/${l.run.id}`}
                        className="min-h-[40px] px-4 inline-flex items-center rounded-full border border-ivory text-sm font-medium hover:bg-stage-raised"
                      >
                        Details
                      </Link>
                    </div>
                  </li>
                )
              })}
            </ol>
          )}
        </div>
      )}
    </section>
  )
}

/** One run drawn as |———|: end caps, a rule between (dashed when nights are unpublished), dots on nights. */
function Line({ kind, tbc, dots, width }: { kind: Run['kind']; tbc: boolean; dots?: number[]; width?: number }) {
  const colour = kind === 'ballet' ? 'border-gold' : 'border-ivory'
  return (
    <span aria-hidden className="relative flex items-center h-3 w-full" style={width ? { width } : undefined}>
      <span className={clsx('absolute left-0 top-0 bottom-0 border-l-2', colour)} />
      <span className={clsx('absolute right-0 top-0 bottom-0 border-r-2', colour)} />
      <span className={clsx('absolute left-0 right-0 top-1/2 -translate-y-1/2', tbc ? 'border-t-2 border-dashed' : 'border-t-2', colour)} />
      {dots?.map((d) => (
        <span
          key={d}
          className={clsx('absolute top-1/2 -translate-x-1/2 -translate-y-1/2 w-[7px] h-[7px] rounded-full', kind === 'ballet' ? 'bg-gold' : 'bg-ivory')}
          style={{ left: `${d}%` }}
        />
      ))}
    </span>
  )
}
