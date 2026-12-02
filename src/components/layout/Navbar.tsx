'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { Menu, Search, X } from 'lucide-react'
import clsx from 'clsx'
import { createClient } from '@/lib/auth/browser'

/**
 * Programme masthead — search in the bar, four destinations.
 *
 * The season is reached three ways: by what is on (calendar + search), by city
 * (what's on there + the trip around it), and by company. Everything else —
 * this week, the map, the reading list, partners — lives in the footer and the
 * mobile menu's second group, so the top bar never grows past four.
 */
const LINKS = [
  { href: '/calendar', label: "What's on", match: ['/calendar', '/search', '/this-week', '/performances', '/works', '/people'] },
  { href: '/cities', label: 'Cities', match: ['/cities', '/trips', '/map'] },
  { href: '/companies', label: 'Companies', match: ['/companies'] },
  { href: '/journal', label: 'Journal', match: ['/journal'] },
]

const MORE = [
  { href: '/this-week', label: 'This week' },
  { href: '/map', label: 'Map' },
  { href: '/read', label: 'Read' },
  { href: '/partners', label: 'Travel partners' },
]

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
      <Search
        size={17}
        aria-hidden
        className="absolute left-3.5 top-1/2 -translate-y-1/2 text-ivory/60 pointer-events-none"
      />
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

export default function Navbar() {
  const [open, setOpen] = useState(false)
  const [searchOpen, setSearchOpen] = useState(false)
  // null = not yet determined; nothing renders until then so the label never
  // flickers from "Sign in" to "Your companies" on a signed-in visitor's load.
  const [authed, setAuthed] = useState<boolean | null>(null)
  const pathname = usePathname()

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

  const account = authed
    ? { href: '/my/companies', label: 'Your companies' }
    : { href: '/login', label: 'Sign in' }

  useEffect(() => {
    setOpen(false)
    setSearchOpen(false)
  }, [pathname])

  const isActive = (match: string[]) => match.some((m) => pathname.startsWith(m))

  return (
    <header className="fixed top-0 left-0 right-0 z-50 bg-stage border-b border-ivory">
      <div className="mx-auto max-w-7xl h-16 px-4 md:px-8 flex items-center gap-6">
        <Link
          href="/"
          aria-label="première — home"
          className="font-serif italic text-[26px] leading-none text-ivory hover:text-gold transition-colors flex-shrink-0"
        >
          premi&egrave;re
        </Link>

        <div className="hidden md:block flex-1 max-w-md">
          <SearchField />
        </div>

        <nav aria-label="Primary" className="hidden md:flex items-center gap-7 ml-auto">
          {LINKS.map((link) => {
            const active = isActive(link.match)
            return (
              <Link
                key={link.href}
                href={link.href}
                aria-current={active ? 'page' : undefined}
                className={clsx(
                  'text-[13px] font-medium tracking-[0.08em] uppercase py-2 transition-colors',
                  active ? 'text-gold shadow-[inset_0_-1px_0_#6E1E2B]' : 'text-ivory hover:text-gold'
                )}
              >
                {link.label}
              </Link>
            )
          })}
          {authed !== null && (
            <Link
              href={account.href}
              className="h-10 px-4 inline-flex items-center rounded-full border border-ivory text-[13px] font-medium hover:bg-ivory hover:text-stage transition-colors"
            >
              {account.label}
            </Link>
          )}
        </nav>

        <div className="md:hidden ml-auto flex items-center">
          <button
            className="w-11 h-11 flex items-center justify-center text-ivory"
            aria-label={searchOpen ? 'Close search' : 'Search'}
            aria-expanded={searchOpen}
            onClick={() => {
              setSearchOpen((v) => !v)
              setOpen(false)
            }}
          >
            {searchOpen ? <X size={21} /> : <Search size={20} />}
          </button>
          <button
            className="w-11 h-11 flex items-center justify-center text-ivory"
            aria-label={open ? 'Close menu' : 'Open menu'}
            aria-expanded={open}
            onClick={() => {
              setOpen((v) => !v)
              setSearchOpen(false)
            }}
          >
            {open ? <X size={22} /> : <Menu size={22} />}
          </button>
        </div>
      </div>

      {searchOpen && (
        <div className="md:hidden px-4 pb-3 border-t border-[rgba(25,23,20,0.16)] pt-3 bg-stage">
          <SearchField autoFocus onDone={() => setSearchOpen(false)} />
        </div>
      )}

      {open && (
        <div className="md:hidden bg-stage border-t border-[rgba(25,23,20,0.16)] px-4 pb-5">
          <nav aria-label="Mobile" className="flex flex-col">
            {LINKS.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                aria-current={isActive(link.match) ? 'page' : undefined}
                className={clsx(
                  'min-h-[52px] flex items-center font-serif text-2xl border-b border-[rgba(25,23,20,0.16)]',
                  isActive(link.match) ? 'text-gold' : 'text-ivory'
                )}
              >
                {link.label}
              </Link>
            ))}
            <div className="grid grid-cols-2 gap-x-4 pt-3">
              {MORE.map((link) => (
                <Link key={link.href} href={link.href} className="min-h-[44px] flex items-center text-[15px] text-ivory/80">
                  {link.label}
                </Link>
              ))}
              {authed !== null && (
                <Link href={account.href} className="min-h-[44px] flex items-center text-[15px] font-medium text-gold">
                  {account.label}
                </Link>
              )}
            </div>
          </nav>
        </div>
      )}
    </header>
  )
}
