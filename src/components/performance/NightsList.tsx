import Link from 'next/link'
import { ArrowUpRight } from 'lucide-react'
import { formatDay, formatNight } from '@/components/shared/format'
import { byMonth, nightTime, type NightRow } from '@/lib/nights'

/**
 * Every night of a run, as printed in a programme's performance calendar:
 * grouped by month; date, curtain (venue time), status, principal cast and a
 * ticket link per night. Past and cancelled nights are struck through and are
 * NOT links — nothing on them can be clicked or focused.
 * Server component; rows come from `nightRows()` in src/lib/nights.ts.
 */
interface Props {
  rows: NightRow[]
  /** City whose clock the times are in ("London time"). */
  city: string
  /** The run's own ticket page, for nights without a per-night link. */
  runTicketUrl: string | null
  /** Known people (lower-cased name → slug): only these cast names become links. */
  people: Record<string, string>
}

const monthLabel = (ym: string) =>
  new Date(`${ym}-01T00:00:00Z`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' })

function Tag({ children, tone = 'line' }: { children: React.ReactNode; tone?: 'solid' | 'line' }) {
  return (
    <span
      className={`inline-flex items-center h-6 px-2 rounded-full text-[11px] font-semibold tracking-[0.1em] uppercase ${
        tone === 'solid' ? 'bg-gold text-stage' : 'border border-gold text-gold'
      }`}
    >
      {children}
    </span>
  )
}

function NightLine({ row, city, runTicketUrl, people }: { row: NightRow } & Omit<Props, 'rows'>) {
  const { night: n, past, cancelled, isNext, bookable } = row
  const struck = past || cancelled
  const time = nightTime(n)
  const cast = n.cast ?? []
  // A crawled link is only ever an http(s) page; anything else falls back to the run's box office.
  const ownTicket = n.ticket_url && /^https?:\/\//i.test(n.ticket_url) ? n.ticket_url : null
  const ticket = bookable ? ownTicket ?? runTicketUrl : null
  const strike = struck ? 'line-through decoration-1' : ''

  return (
    <li
      className={`grid grid-cols-[1fr_auto] md:grid-cols-[200px_1fr_auto] gap-x-6 gap-y-2 py-4 border-b border-[rgba(25,23,20,0.16)] ${
        struck ? 'text-ivory/65' : ''
      }`}
    >
      {/* When */}
      <div>
        <p className={`font-serif text-2xl leading-tight ${strike}`}>
          <time dateTime={time ? `${n.date}T${time}` : n.date}>{formatNight(n.date)}</time>
        </p>
        <p className={`text-sm ${struck ? '' : 'text-ivory/75'}`}>
          {time ? (
            <>
              <span className={strike}>{time}</span> · {city} time
            </>
          ) : (
            'Curtain time to be confirmed'
          )}
        </p>
        <div className="mt-1.5 flex flex-wrap gap-1.5">
          {isNext && <Tag tone="solid">Next</Tag>}
          {cancelled && <Tag>Cancelled</Tag>}
          {!cancelled && n.status === 'sold_out' && !past && <Tag>Sold out</Tag>}
          {!cancelled && n.status === 'changed' && !past && <Tag>Changes announced</Tag>}
          {past && !cancelled && <span className="sr-only">Already performed</span>}
        </div>
      </div>

      {/* Who — principal cast as the house announced it */}
      <div className="col-span-2 md:col-span-1 md:row-start-1 md:col-start-2 min-w-0">
        {cast.length > 0 ? (
          <>
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-0.5 text-[15px]">
              {cast.map((c, i) => {
                // Link only to a people page that exists.
                const byName = people[c.name.toLowerCase()]
                const slug = c.person_slug && Object.values(people).includes(c.person_slug) ? c.person_slug : byName
                return (
                  <div key={`${c.role ?? ''}-${c.name}-${i}`} className="contents">
                    <dt className={`text-xs font-semibold tracking-[0.1em] uppercase pt-[3px] ${struck ? '' : 'text-ivory/60'}`}>
                      {c.role ?? 'Cast'}
                    </dt>
                    <dd className={`font-serif text-lg leading-snug ${strike}`}>
                      {slug && !struck ? (
                        <Link href={`/people/${slug}`} className="underline decoration-1 underline-offset-4 hover:text-gold">
                          {c.name}
                        </Link>
                      ) : (
                        c.name
                      )}
                    </dd>
                  </div>
                )
              })}
            </dl>
            {n.cast_announced_on && (
              <p className={`mt-1 text-xs ${struck ? '' : 'text-ivory/60'}`}>As announced {formatDay(n.cast_announced_on)}</p>
            )}
          </>
        ) : (
          !struck && <p className="text-[15px] text-ivory/75">Cast to be announced by the house</p>
        )}
        {(n.venue || n.note) && !struck && (
          <p className="mt-1 text-sm text-ivory/75">{[n.venue, n.note].filter(Boolean).join(' · ')}</p>
        )}
      </div>

      {/* Book — only a night still ahead is a link */}
      <div className="row-start-1 col-start-2 md:col-start-3 justify-self-end self-start">
        {ticket ? (
          <a
            href={ticket}
            target="_blank"
            rel="noopener noreferrer"
            className={`h-11 px-4 inline-flex items-center gap-1.5 rounded-full text-sm font-semibold whitespace-nowrap transition-colors ${
              isNext ? 'bg-gold text-stage hover:bg-ivory' : 'border border-ivory hover:bg-ivory hover:text-stage'
            }`}
          >
            {n.status === 'sold_out' ? 'Returns' : 'Tickets'} <ArrowUpRight size={14} aria-hidden />
            <span className="sr-only">for {formatNight(n.date)}{time ? ` at ${time}` : ''} (opens the house&rsquo;s site)</span>
          </a>
        ) : (
          <span className="text-xs font-semibold tracking-[0.1em] uppercase">{past && !cancelled ? 'Performed' : ''}</span>
        )}
      </div>
    </li>
  )
}

function Months({ rows, ...rest }: Props) {
  return (
    <>
      {byMonth(rows).map(([ym, list]) => (
        <div key={ym} className="mt-6 first:mt-0">
          <h3 className="eyebrow mb-2">{monthLabel(ym)}</h3>
          <ol className="border-t border-ivory">
            {list.map((r) => (
              <NightLine key={`${r.night.date}-${r.night.start_time ?? ''}`} row={r} {...rest} />
            ))}
          </ol>
        </div>
      ))}
    </>
  )
}

export default function NightsList(props: Props) {
  const { rows } = props
  const earlier = rows.filter((r) => r.past)
  const ahead = rows.filter((r) => !r.past)

  // Every night is behind us: the whole run, struck, is the record.
  if (ahead.length === 0) return <Months {...props} />

  return (
    <>
      {earlier.length > 0 && (
        <details className="mb-6 group">
          <summary className="cursor-pointer list-none [&::-webkit-details-marker]:hidden min-h-[44px] inline-flex items-center gap-2 text-sm font-semibold text-ivory/75 hover:text-gold">
            <span aria-hidden className="transition-transform group-open:rotate-90 motion-reduce:transition-none">›</span>
            {earlier.length} earlier {earlier.length === 1 ? 'night' : 'nights'} already performed
          </summary>
          <div className="mt-2">
            <Months {...props} rows={earlier} />
          </div>
        </details>
      )}
      <Months {...props} rows={ahead} />
    </>
  )
}
