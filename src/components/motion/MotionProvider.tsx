'use client'

import { Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { usePathname, useSearchParams } from 'next/navigation'

/**
 * Site-wide motion — slow and soft (owner, 2026-12-06).
 *
 *  - Page change: on an internal link click the current page fades out and a
 *    hairline runs along the top; the new page fades in. Same for a path
 *    change from code (search's Enter) or back/forward.
 *    Only when the path changes — a filter chip on the same page just shows
 *    the hairline.
 *  - Reveal: anything marked `data-reveal` rises in as it reaches the screen,
 *    a beat after its neighbours. What is on screen at load is left alone.
 *
 * Navigation itself stays with Next's <Link>; this only listens. With reduced
 * motion none of it runs.
 */

const STAGGER_MS = 70
const MAX_STAGGER = 8
const SAFETY_MS = 10000

function reducedMotion() {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

/** The link a click will follow inside the site, or null. */
function internalTarget(e: MouseEvent): URL | null {
  if (e.defaultPrevented) return null
  if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return null
  const a = (e.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null
  if (!a) return null
  if (a.target && a.target !== '_self') return null
  if (a.hasAttribute('download')) return null
  const url = new URL(a.href, location.href)
  if (url.origin !== location.origin) return null
  // Calendar links open the drawer in place (CalendarDrawer) — no page change.
  if (
    url.pathname === '/calendar/days' &&
    location.pathname !== '/calendar/days' &&
    document.documentElement.dataset.calendarDrawer &&
    !a.hasAttribute('data-calendar-page')
  )
    return null
  if (url.pathname === location.pathname && url.search === location.search) return null // same page or a #section
  return url
}

function RouteWatcher({ onChange }: { onChange: (key: string) => void }) {
  const pathname = usePathname()
  const search = useSearchParams()
  const key = `${pathname}?${search.toString()}`
  useEffect(() => onChange(key), [key, onChange])
  return null
}

export default function MotionProvider({ children }: { children: React.ReactNode }) {
  const [leaving, setLeaving] = useState(false)
  const [bar, setBar] = useState<'idle' | 'loading' | 'done'>('idle')
  const safety = useRef<ReturnType<typeof setTimeout>>()
  const page = useRef<HTMLDivElement>(null)
  const lastPath = useRef<string | null>(null)

  const finish = useCallback(() => {
    clearTimeout(safety.current)
    setLeaving(false)
    setBar((b) => (b === 'loading' ? 'done' : b))
  }, [])

  // A route has arrived (path or query). A new path fades in.
  const onRoute = useCallback(
    (key: string) => {
      const path = key.split('?')[0]
      const prev = lastPath.current
      lastPath.current = path
      if (prev === null) return // first load: the CSS fade already ran
      finish()
      const el = page.current
      if (path !== prev && el && !reducedMotion()) {
        el.classList.remove('animate-page-in')
        void el.offsetWidth // restart the animation
        el.classList.add('animate-page-in')
      }
    },
    [finish]
  )

  // Listen to link clicks (capture, so it runs before the link navigates).
  useEffect(() => {
    if (reducedMotion()) return
    const onClick = (e: MouseEvent) => {
      const url = internalTarget(e)
      if (!url) return
      setBar('idle')
      requestAnimationFrame(() => setBar('loading'))
      if (url.pathname !== location.pathname) setLeaving(true)
      clearTimeout(safety.current)
      safety.current = setTimeout(finish, SAFETY_MS)
    }
    window.addEventListener('click', onClick, true)
    return () => {
      window.removeEventListener('click', onClick, true)
      clearTimeout(safety.current)
    }
  }, [finish])

  // Reveal on scroll, with a small stagger among things arriving together.
  useEffect(() => {
    if (reducedMotion() || !('IntersectionObserver' in window)) return
    const root = document.documentElement
    const seen = new WeakSet<Element>()

    const io = new IntersectionObserver(
      (entries) => {
        let n = 0
        for (const en of entries) {
          if (!en.isIntersecting) continue
          const el = en.target as HTMLElement
          el.style.setProperty('--reveal-delay', `${Math.min(n, MAX_STAGGER) * STAGGER_MS}ms`)
          el.setAttribute('data-in', '')
          io.unobserve(el)
          n += 1
        }
      },
      { rootMargin: '0px 0px -8% 0px' }
    )

    const scan = (initial: boolean) => {
      document.querySelectorAll<HTMLElement>('[data-reveal]:not([data-in])').forEach((el) => {
        if (seen.has(el)) return
        seen.add(el)
        if (initial) {
          // Already on screen at load: show as is, no movement.
          const r = el.getBoundingClientRect()
          if (r.top < window.innerHeight && r.bottom > 0) {
            el.setAttribute('data-in', '')
            return
          }
        }
        io.observe(el)
      })
    }

    scan(true)
    root.classList.add('motion')

    let queued = false
    const mo = new MutationObserver(() => {
      if (queued) return
      queued = true
      queueMicrotask(() => {
        queued = false
        scan(false)
      })
    })
    mo.observe(document.body, { childList: true, subtree: true })

    return () => {
      io.disconnect()
      mo.disconnect()
      root.classList.remove('motion')
    }
  }, [])

  return (
    <>
      <div className="nav-progress" data-state={bar} aria-hidden onTransitionEnd={() => bar === 'done' && setBar('idle')} />
      <Suspense fallback={null}>
        <RouteWatcher onChange={onRoute} />
      </Suspense>
      <div id="page" ref={page} className="animate-page-in" data-leaving={leaving ? 'true' : undefined}>
        {children}
      </div>
    </>
  )
}
