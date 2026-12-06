'use client'

import { Suspense, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { BookOpen, CalendarDays, ChevronDown, Home, Route, Search, X } from 'lucide-react'
import clsx from 'clsx'
import { createClient } from '@/lib/auth/browser'

/**
 * Programme masthead — five destinations and a search that is always there.
 *
 *   Home · What's on ▾ · Explore ▾ · Trips · Read ▾      [ search ]   account
 *
 * Desktop: the groups open a small menu (hover or click). Phone: a tab bar at
 * the bottom of the screen — Home · What's on · Search · Trips · Read — where
 * the two groups open a sheet just above the bar, and Search (with Cities,
 * Companies and the map) is a tab of its own.
 */
interface NavLink {
  href: string
  label: string
  note?: string
}
interface NavGroup {
  key: string
  label: string
  /** Single destination (no menu). */
  href?: string
  items?: NavLink[]
  match: string[]
}

const GROUPS: NavGroup[] = [
  { key: 'home', label: 'Home', href: '/', match: [] },
  {
    key: 'whats-on',
    label: "What's on",
    match: ['/calendar', '/this-week', '/performances', '/works', '/people'],
    items: [
      { href: '/calendar', label: 'Timeline', note: 'Every run, one line' },
      { href: '/calendar?view=openings', label: 'Openings', note: 'First and last nights' },
      { href: '/calendar?view=heatmap', label: 'Busiest weeks', note: 'Where to be, and when' },
      { href: '/this-week', label: 'This week', note: 'On stage in the next seven days' },
    ],
  },
  {
    key: 'explore',
    label: 'Explore',
    match: ['/cities', '/companies', '/map', '/search'],
    items: [
      { href: '/cities', label: 'Cities', note: 'What’s on, and the stay around it' },
      { href: '/companies', label: 'Companies', note: 'The houses we follow' },
      { href: '/map', label: 'Map', note: 'Every stage on one map' },
    ],
  },
  { key: 'trips', label: 'Trips', href: '/trip-planner', match: ['/trip-planner', '/partners'] },
  {
    key: 'read',
    label: 'Read',
    match: ['/journal', '/read'],
    items: [
      { href: '/journal', label: 'Journal', note: 'Our own essays and guides' },
      { href: '/read', label: 'Ballet media', note: 'Publications worth reading' },
    ],
  },
]

function isActive(g: NavGroup, pathname: string) {
  if (g.key === 'home') return pathname === '/'
  return g.match.some((m) => pathname === m || pathname.startsWith(`${m}/`))
}

/** Does this menu link point at the page we are on (path + the view param)? */
function isCurrent(href: string, pathname: string, view: string | null) {
  const [path, query] = href.split('?')
  if (path !== pathname) return false
  const want = new URLSearchParams(query ?? '').get('view')
  return (want ?? null) === (view && view !== 'timeline' ? view : null)
}

function SearchField({ autoFocus, onDone }: { autoFocus?: boolean; onDone?: () => void }) {
  const router = useRouter()
  const ref = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (autoFocus) ref.current?.focus()
  }, [autoFocus])
  return (
    <form
      role="search"
      className="relative w-full"
      onSubmit={(e) => {
        e.preventDefault()
        const q = ref.current?.value.trim() ?? ''
        router.push(q ? `/search?q=${encodeURIComponent(q)}` : '/search')
        onDone?.()
      }}
    >
      <label htmlFor="site-search" className="sr-only">
        Search a work, an artist, a house or a city
      </label>
      <Search size={17} aria-hidden className="absolute left-3.5 top-1/2 -translate-y-1/2 text-ivory/60 pointer-events-none" />
      <input
        ref={ref}
        id="site-search"
        name="q"
        type="search"
        autoComplete="off"
        placeholder="A work, an artist, a house or a city"
        className="w-full h-11 pl-10 pr-3 rounded-[6px] bg-stage-deep/70 border border-transparent text-[15px] text-ivory placeholder:text-ivory/55 focus:outline-none focus:border-ivory/40 focus:bg-stage-elevated transition-colors"
      />
    </form>
  )
}

/** Desktop group: a label that opens its menu on hover, focus or click. */
function DesktopGroup({ g, pathname, view }: { g: NavGroup; pathname: string; view: string | null }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  // Hover already opened it for a mouse; a mouse click must not close it again.
  const pointer = useRef<string>('')
  const active = isActive(g, pathname)
  const label = clsx(
    'h-16 inline-flex items-center gap-1 text-[13px] font-medium tracking-[0.08em] uppercase transition-colors',
    active ? 'text-gold shadow-[inset_0_-2px_0_theme(colors.gold.DEFAULT)]' : 'text-ivory hover:text-gold'
  )
  const menuId = `menu-${g.key}`

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      setOpen(false)
      button.current?.focus()
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  useEffect(() => setOpen(false), [pathname, view])

  if (!g.items) {
    return (
      <Link href={g.href!} aria-current={active ? 'page' : undefined} className={label}>
        {g.label}
      </Link>
    )
  }

  return (
    <div
      ref={ref}
      className="relative"
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
      // Tabbing out of the menu closes it.
      onBlur={(e) => {
        if (!ref.current?.contains(e.relatedTarget as Node | null)) setOpen(false)
      }}
    >
      <button
        ref={button}
        type="button"
        aria-expanded={open}
        aria-controls={menuId}
        onPointerDown={(e) => (pointer.current = e.pointerType)}
        onClick={() => {
          if (pointer.current === 'mouse') setOpen(true)
          else setOpen((v) => !v)
          pointer.current = ''
        }}
        className={label}
      >
        {g.label}
        <ChevronDown size={14} aria-hidden className={clsx('transition-transform duration-200 motion-reduce:transition-none', open && 'rotate-180')} />
      </button>
      <div
        className={clsx(
          'absolute left-1/2 -translate-x-1/2 top-full w-72 pt-0 transition-[opacity,transform] duration-200 ease-out motion-reduce:transition-none',
          open ? 'opacity-100 translate-y-0' : 'opacity-0 -translate-y-1 pointer-events-none invisible'
        )}
      >
        <ul id={menuId} className="bg-stage border border-ivory rounded-[6px] py-2 shadow-[0_12px_32px_-16px_rgba(25,23,20,0.35)]">
          {g.items.map((it) => {
            const current = isCurrent(it.href, pathname, view)
            return (
              <li key={it.href}>
                <Link
                  href={it.href}
                  aria-current={current ? 'page' : undefined}
                  className="block px-4 py-2.5 hover:bg-stage-deep/60 focus-visible:bg-stage-deep/60 outline-none"
                >
                  <span className={clsx('block font-serif text-xl leading-tight', current ? 'text-gold' : 'text-ivory')}>{it.label}</span>
                  {it.note && <span className="block text-[13px] text-ivory/65">{it.note}</span>}
                </Link>
              </li>
            )
          })}
        </ul>
      </div>
    </div>
  )
}

const TAB_ICON: Record<string, typeof Home> = {
  home: Home,
  'whats-on': CalendarDays,
  search: Search,
  trips: Route,
  read: BookOpen,
}

/** Phone tab bar: Home · What's on · Search · Trips · Read. */
function TabBar({ pathname, view }: { pathname: string; view: string | null }) {
  const [sheet, setSheet] = useState<string | null>(null)
  const sheetRef = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement | null>(null)
  useEffect(() => setSheet(null), [pathname, view])

  // Open: focus moves into the sheet, Escape closes it, the page stops scrolling.
  // Closed: focus returns to the tab that opened it.
  useEffect(() => {
    if (!sheet) return
    sheetRef.current?.querySelector<HTMLElement>('a[href]')?.focus()
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setSheet(null)
    document.addEventListener('keydown', onKey)
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const opener = trigger.current
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = prev
      opener?.focus()
    }
  }, [sheet])

  const byKey = Object.fromEntries(GROUPS.map((g) => [g.key, g]))
  const search: NavGroup = { key: 'search', label: 'Search', href: '/search', match: ['/search', '/cities', '/companies', '/map'] }
  const tabs = [byKey.home, byKey['whats-on'], search, byKey.trips, byKey.read]
  const open = sheet ? (byKey[sheet] as NavGroup) : null

  return (
    <>
      {/* Sheet for a group, just above the bar */}
      <div
        aria-hidden={!open}
        onClick={() => setSheet(null)}
        className={clsx(
          'md:hidden fixed inset-0 z-[55] bg-[rgba(25,23,20,0.35)] transition-opacity duration-300 motion-reduce:transition-none',
          open ? 'opacity-100' : 'opacity-0 pointer-events-none'
        )}
      />
      <div
        id="tab-sheet"
        ref={sheetRef}
        role="dialog"
        aria-label={open?.label}
        aria-hidden={!open}
        className={clsx(
          'md:hidden fixed inset-x-0 z-[56] bottom-[var(--tabbar)] bg-stage border-t border-ivory rounded-t-[10px] px-4 pt-3 pb-4 transition-[opacity,transform] duration-300 ease-out motion-reduce:transition-none',
          open ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-3 pointer-events-none invisible'
        )}
      >
        {open && (
          <>
            <div className="flex items-center justify-between">
              <p className="eyebrow">{open.label}</p>
              <button type="button" onClick={() => setSheet(null)} aria-label="Close" className="w-11 h-11 -mr-2 flex items-center justify-center">
                <X size={20} aria-hidden />
              </button>
            </div>
            <ul>
              {open.items!.map((it) => {
                const current = isCurrent(it.href, pathname, view)
                return (
                  <li key={it.href} className="border-b border-[rgba(25,23,20,0.16)] last:border-0">
                    <Link href={it.href} aria-current={current ? 'page' : undefined} className="min-h-[60px] py-2 flex flex-col justify-center">
                      <span className={clsx('font-serif text-2xl leading-tight', current ? 'text-gold' : 'text-ivory')}>{it.label}</span>
                      {it.note && <span className="text-[13px] text-ivory/65">{it.note}</span>}
                    </Link>
                  </li>
                )
              })}
            </ul>
          </>
        )}
      </div>

      <nav
        aria-label="Sections"
        className="md:hidden fixed inset-x-0 bottom-0 z-[57] bg-stage border-t border-ivory pb-[env(safe-area-inset-bottom)]"
      >
        <ul className="grid grid-cols-5 h-14">
          {tabs.map((t) => {
            const Icon = TAB_ICON[t.key]
            const active = sheet ? sheet === t.key : t.key === 'search' ? t.match.some((m) => pathname.startsWith(m)) : isActive(t, pathname)
            const cls = clsx(
              'h-14 w-full flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium tracking-[0.02em] transition-colors',
              active ? 'text-gold' : 'text-ivory/75'
            )
            const inner = (
              <>
                <Icon size={21} strokeWidth={active ? 2.2 : 1.7} aria-hidden />
                {t.label}
              </>
            )
            return (
              <li key={t.key}>
                {t.items ? (
                  <button
                    type="button"
                    aria-expanded={sheet === t.key}
                    aria-controls="tab-sheet"
                    onClick={(e) => {
                      trigger.current = e.currentTarget
                      setSheet((s) => (s === t.key ? null : t.key))
                    }}
                    className={cls}
                  >
                    {inner}
                  </button>
                ) : (
                  <Link href={t.href!} aria-current={isActive(t, pathname) ? 'page' : undefined} className={cls}>
                    {inner}
                  </Link>
                )}
              </li>
            )
          })}
        </ul>
      </nav>
    </>
  )
}

function ViewReader({ onView }: { onView: (v: string | null) => void }) {
  const view = useSearchParams().get('view')
  useEffect(() => onView(view), [view, onView])
  return null
}

export default function Navbar() {
  // null = not yet determined; nothing renders until then so the label never
  // flickers from "Sign in" to "Your companies" on a signed-in visitor's load.
  const [authed, setAuthed] = useState<boolean | null>(null)
  const pathname = usePathname()
  const [view, setView] = useState<string | null>(null)

  // The nav renders on every page, so this must never throw — an unconfigured
  // or unreachable Supabase simply leaves the account entry hidden.
  useEffect(() => {
    let cancelled = false
    let unsubscribe: (() => void) | undefined
    try {
      const supabase = createClient()
      supabase.auth
        .getUser()
        .then(({ data }) => {
          if (!cancelled) setAuthed(Boolean(data.user))
        })
        .catch(() => undefined)
      const { data } = supabase.auth.onAuthStateChange((_event, session) => {
        if (!cancelled) setAuthed(Boolean(session?.user))
      })
      unsubscribe = () => data.subscription.unsubscribe()
    } catch {
      // Auth unavailable — leave `authed` null.
    }
    return () => {
      cancelled = true
      unsubscribe?.()
    }
  }, [])

  const account = authed ? { href: '/my/companies', label: 'Your companies' } : { href: '/login', label: 'Sign in' }

  return (
    <>
      <header className="fixed top-0 left-0 right-0 z-50 bg-stage border-b border-ivory">
        <div className="mx-auto max-w-7xl h-16 px-4 md:px-8 flex items-center gap-6">
          <Link
            href="/"
            aria-label="première — home"
            className="font-serif italic text-[26px] leading-none text-ivory hover:text-gold transition-colors flex-shrink-0"
          >
            premi&egrave;re
          </Link>

          <nav aria-label="Primary" className="hidden md:flex items-center gap-5 lg:gap-7">
            {GROUPS.map((g) => (
              <DesktopGroup key={g.key} g={g} pathname={pathname} view={view} />
            ))}
          </nav>

          <div className="hidden md:block flex-1 max-w-xs ml-auto">
            <SearchField />
          </div>

          {authed !== null && (
            <Link
              href={account.href}
              className="ml-auto md:ml-0 h-10 px-4 inline-flex items-center rounded-full border border-ivory text-[13px] font-medium whitespace-nowrap hover:bg-ivory hover:text-stage transition-colors"
            >
              {account.label}
            </Link>
          )}
        </div>
      </header>
      <TabBar pathname={pathname} view={view} />
      {/* The ?view= param only marks the current menu item; reading it in its
          own Suspense boundary keeps every page statically renderable. */}
      <Suspense fallback={null}>
        <ViewReader onView={setView} />
      </Suspense>
    </>
  )
}
