'use client'

import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ArrowRight, Building2, CalendarDays, Clock, Landmark, MapPin, Music2, Search, User, X } from 'lucide-react'
import clsx from 'clsx'
import { searchEntries, type EntryType, type SearchEntry, type SearchIndex } from '@/lib/search-index'

/**
 * The site's search: type one letter and the cities, companies, works,
 * performances and artists that match appear at once ("p" → Paris, Paris Opera
 * Ballet, Prague…). Before typing it offers the two quickest ways in — by city
 * and by company — and the visitor's recent picks.
 *
 * ARIA combobox: the input owns a listbox; arrows move, Enter opens, Escape
 * closes. The index is fetched once per visit, on first focus.
 */

let indexPromise: Promise<SearchIndex | null> | null = null
function loadIndex(): Promise<SearchIndex | null> {
  if (!indexPromise) {
    indexPromise = fetch('/api/search-index')
      .then((r) => (r.ok ? (r.json() as Promise<SearchIndex>) : null))
      .catch(() => {
        indexPromise = null // let the next focus try again
        return null
      })
  }
  return indexPromise
}

const RECENT_KEY = 'premiere:recent-search'
type Recent = Pick<SearchEntry, 'type' | 'label' | 'href' | 'sub'>
function readRecent(): Recent[] {
  try {
    const v = JSON.parse(localStorage.getItem(RECENT_KEY) ?? '[]')
    return Array.isArray(v) ? v.slice(0, 5) : []
  } catch {
    return []
  }
}
function remember(e: Recent) {
  try {
    const list = [e, ...readRecent().filter((r) => r.href !== e.href)].slice(0, 5)
    localStorage.setItem(RECENT_KEY, JSON.stringify(list))
  } catch {
    /* storage unavailable — recent picks are a convenience */
  }
}

const ICON: Record<EntryType, typeof MapPin> = {
  city: MapPin,
  company: Landmark,
  work: Music2,
  performance: CalendarDays,
  person: User,
}

interface Props {
  /** `header`: compact, the desktop masthead. `page`: large, the search page. */
  variant?: 'header' | 'page'
  initialQuery?: string
  autoFocus?: boolean
}

export default function Typeahead({ variant = 'page', initialQuery = '', autoFocus }: Props) {
  const router = useRouter()
  const uid = useId().replace(/:/g, '')
  const listId = `ta-${uid}`
  const [query, setQuery] = useState(initialQuery)
  const [open, setOpen] = useState(false)
  const [index, setIndex] = useState<SearchIndex | null>(null)
  const [loading, setLoading] = useState(false)
  const [active, setActive] = useState(-1)
  const [recent, setRecent] = useState<Recent[]>([])
  const wrap = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLInputElement>(null)

  const ensureIndex = useCallback(() => {
    if (index) return
    setLoading(true)
    void loadIndex().then((ix) => {
      setIndex(ix)
      setLoading(false)
    })
  }, [index])

  useEffect(() => {
    if (autoFocus) input.current?.focus()
  }, [autoFocus])

  // /search?q=giselle → /search (the Search tab): the box follows the address.
  useEffect(() => {
    setQuery(initialQuery)
  }, [initialQuery])

  // ⌘K / Ctrl+K jumps to the masthead search from anywhere.
  useEffect(() => {
    if (variant !== 'header') return
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        input.current?.focus()
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [variant])

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (!wrap.current?.contains(e.target as Node)) {
        setOpen(false)
        setActive(-1)
      }
    }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [open])

  const groups = useMemo(() => (index ? searchEntries(index.entries, query) : []), [index, query])

  // Before typing: by city, by company (busiest first), recent picks.
  const starters = useMemo(() => {
    if (!index) return { cities: [], companies: [] }
    const top = (t: EntryType, n: number) =>
      index.entries
        .filter((e) => e.type === t && e.count > 0)
        .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))
        .slice(0, n)
    return { cities: top('city', 8), companies: top('company', 6) }
  }, [index])

  const typed = query.trim().length > 0
  // Every selectable row, in on-screen order, for the arrow keys.
  const options: Recent[] = !index
    ? []
    : typed
      ? groups.flatMap((g) => g.items)
      : variant === 'header'
        ? [...recent, ...starters.cities, ...starters.companies]
        : recent
  const allHref = `/search?q=${encodeURIComponent(query.trim())}`

  function go(e: Recent) {
    remember({ type: e.type, label: e.label, href: e.href, sub: e.sub })
    if (variant === 'header') setQuery('')
    setOpen(false)
    setActive(-1)
    router.push(e.href)
  }

  function submit() {
    if (active >= 0 && options[active]) return go(options[active])
    if (!typed) return
    setOpen(false)
    router.push(allHref)
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Escape') {
      e.preventDefault()
      setOpen(false)
      setActive(-1)
      return
    }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      if (!open) setOpen(true)
      const n = options.length
      if (!n) return
      setActive((i) => (e.key === 'ArrowDown' ? (i + 1) % n : i <= 0 ? n - 1 : i - 1))
    }
  }

  const optionId = (i: number) => `${listId}-o${i}`
  let cursor = -1
  // A plain function (not a component), so rows are not remounted on each keystroke.
  const row = (e: Recent, key: string, Icon: typeof MapPin = ICON[e.type]) => {
    cursor += 1
    const i = cursor
    return (
      <li key={key} role="presentation">
        <Link
          id={optionId(i)}
          role="option"
          aria-selected={active === i}
          href={e.href}
          tabIndex={-1}
          onMouseEnter={() => setActive(i)}
          onClick={(ev) => {
            ev.preventDefault()
            go(e)
          }}
          className={clsx(
            'flex items-center gap-3 px-4 py-2.5 transition-colors',
            active === i ? 'bg-stage-deep' : 'hover:bg-stage-deep/60',
          )}
        >
          <Icon size={17} aria-hidden className="flex-shrink-0 text-ivory/55" />
          <span className="min-w-0">
            <span className="block font-serif text-lg leading-tight truncate">{e.label}</span>
            {e.sub && <span className="block text-[13px] text-ivory/65 truncate">{e.sub}</span>}
          </span>
        </Link>
      </li>
    )
  }

  const header = variant === 'header'
  // On /search the directory sits right below the box, so the empty panel only
  // offers recent picks there; the header keeps its own city/company starters.
  const shown = open && (index != null || loading) && (typed || header || recent.length > 0)

  return (
    <div ref={wrap} className="relative w-full">
      <form
        role="search"
        onSubmit={(e) => {
          e.preventDefault()
          submit()
        }}
      >
        <label htmlFor={`${listId}-input`} className="sr-only">
          Search a city, a company, a work or an artist
        </label>
        <Search
          size={header ? 17 : 20}
          aria-hidden
          className={clsx('absolute top-1/2 -translate-y-1/2 text-ivory/60 pointer-events-none', header ? 'left-3.5' : 'left-4')}
        />
        <input
          ref={input}
          id={`${listId}-input`}
          type="search"
          role="combobox"
          aria-expanded={shown}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={shown && active >= 0 ? optionId(active) : undefined}
          autoComplete="off"
          spellCheck={false}
          value={query}
          placeholder={header ? 'A city, a company, a work…' : 'Start typing — a city, a company, a work, an artist'}
          onFocus={() => {
            ensureIndex()
            setRecent(readRecent())
            setActive(-1)
            setOpen(true)
          }}
          onChange={(e) => {
            setQuery(e.target.value)
            setActive(-1)
            setOpen(true)
          }}
          onKeyDown={onKeyDown}
          className={clsx(
            'w-full rounded-[6px] text-ivory placeholder:text-ivory/55 focus:outline-none transition-colors [&::-webkit-search-cancel-button]:appearance-none',
            header
              ? 'h-11 pl-10 pr-14 bg-stage-deep/70 border border-transparent text-[15px] focus:border-ivory/40 focus:bg-stage-elevated'
              : 'h-14 pl-12 pr-12 bg-stage-elevated border border-ivory text-[17px]',
          )}
        />
        {header && !typed && (
          <kbd className="absolute right-3 top-1/2 -translate-y-1/2 text-[11px] text-ivory/50 border border-ivory/25 rounded px-1.5 py-0.5 font-sans pointer-events-none">
            ⌘K
          </kbd>
        )}
        {typed && (
          <button
            type="button"
            aria-label="Clear search"
            onClick={() => {
              setQuery('')
              setActive(-1)
              input.current?.focus()
            }}
            className="absolute right-1.5 top-1/2 -translate-y-1/2 w-10 h-10 flex items-center justify-center text-ivory/60 hover:text-ivory"
          >
            <X size={18} aria-hidden />
          </button>
        )}
      </form>

      <div
        className={clsx(
          'absolute z-[60] left-0 mt-2 bg-stage border border-ivory rounded-[6px] shadow-[0_16px_40px_-20px_rgba(25,23,20,0.45)] overflow-y-auto overscroll-contain transition-[opacity,transform,visibility] motion-reduce:transition-none',
          header ? 'w-[min(560px,calc(100vw-2rem))] max-h-[70vh]' : 'right-0 max-h-[min(70vh,560px)]',
          shown ? 'opacity-100 translate-y-0 duration-in ease-soft' : 'opacity-0 translate-y-2 pointer-events-none invisible duration-out ease-soft-in',
        )}
      >
        <ul id={listId} role="listbox" aria-label="Search suggestions" className="py-2">
          {open && loading && !index && (
            <li role="presentation" className="px-4 py-3 text-sm text-ivory/65">
              Opening the index…
            </li>
          )}

          {open && index && typed && groups.length === 0 && (
            <li role="presentation" className="px-4 py-3 text-[15px] text-ivory/75">
              Nothing we follow matches &ldquo;{query.trim()}&rdquo;. Try a city or a house.
            </li>
          )}

          {open &&
            index &&
            typed &&
            groups.map((g) => (
              <li key={g.type} role="presentation">
                <p className="px-4 pt-3 pb-1 text-[11px] font-semibold tracking-[0.12em] uppercase text-gold">{g.label}</p>
                <ul role="group" aria-label={g.label}>
                  {g.items.map((e) => row(e, e.href))}
                </ul>
              </li>
            ))}

          {open && !typed && index && (
            <>
              {recent.length > 0 && (
                <li role="presentation">
                  <p className="px-4 pt-3 pb-1 text-[11px] font-semibold tracking-[0.12em] uppercase text-gold">Recent</p>
                  <ul role="group" aria-label="Recent">
                    {recent.map((e) => row(e, `r-${e.href}`, Clock))}
                  </ul>
                </li>
              )}
              {header && (
                <>
                  <li role="presentation">
                    <p className="px-4 pt-3 pb-1 text-[11px] font-semibold tracking-[0.12em] uppercase text-gold">
                      Search by city
                    </p>
                    <ul role="group" aria-label="Search by city">
                      {starters.cities.map((e) => row(e, `c-${e.href}`))}
                    </ul>
                  </li>
                  <li role="presentation">
                    <p className="px-4 pt-3 pb-1 text-[11px] font-semibold tracking-[0.12em] uppercase text-gold">
                      Search by company
                    </p>
                    <ul role="group" aria-label="Search by company">
                      {starters.companies.map((e) => row(e, `k-${e.href}`, Building2))}
                    </ul>
                  </li>
                </>
              )}
            </>
          )}
        </ul>

        {open && typed && (
          <Link
            href={allHref}
            onClick={() => setOpen(false)}
            className="flex items-center justify-between gap-3 px-4 min-h-[48px] border-t border-[rgba(25,23,20,0.16)] text-sm font-semibold hover:text-gold"
          >
            Every performance matching &ldquo;{query.trim()}&rdquo; <ArrowRight size={15} aria-hidden />
          </Link>
        )}
        {open && header && !typed && index && (
          <div className="grid grid-cols-2 border-t border-[rgba(25,23,20,0.16)] text-sm font-semibold">
            <Link
              href="/cities"
              onClick={() => setOpen(false)}
              className="min-h-[44px] flex items-center justify-center hover:text-gold"
            >
              All cities
            </Link>
            <Link
              href="/companies"
              onClick={() => setOpen(false)}
              className="min-h-[44px] flex items-center justify-center border-l border-[rgba(25,23,20,0.16)] hover:text-gold"
            >
              All companies
            </Link>
          </div>
        )}
      </div>
      <p className="sr-only" aria-live="polite">
        {shown && typed && index
          ? groups.length
            ? `${groups.reduce((n, g) => n + g.items.length, 0)} suggestions`
            : 'No matches'
          : ''}
      </p>
    </div>
  )
}
