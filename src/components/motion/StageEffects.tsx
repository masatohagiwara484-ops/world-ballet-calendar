'use client'

import { useLayoutEffect } from 'react'
import { usePathname } from 'next/navigation'
import { gsap, ScrollTrigger } from '@/lib/gsap'

/**
 * Pattern C — the GSAP layer over the soft motion (MotionProvider).
 *
 *  - On each page: the headline rises out of a line (clip + lift), then the
 *    eyebrow and the lede settle in after it. A headline with `data-line`
 *    children rises line by line.
 *  - On scroll: section titles (h2 in main) rise the same way, once; tiles and
 *    rows travel further and slower than in pattern B.
 *
 * Opacity, clip and transform only, on elements React renders — the DOM is
 * never split or rewritten. Reduced motion: nothing runs.
 */

const EASE = 'expo.out'

export default function StageEffects() {
  const pathname = usePathname()

  useLayoutEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    document.documentElement.classList.add('motion-c')

    const ctx = gsap.context(() => {
      const h1 = document.querySelector<HTMLElement>('main h1')
      if (h1) {
        const lines = h1.querySelectorAll<HTMLElement>('[data-line]')
        const targets = lines.length ? Array.from(lines) : [h1]
        const tl = gsap.timeline({ delay: 0.15 })
        tl.fromTo(
          targets,
          { clipPath: 'inset(0 0 100% 0)', y: 48 },
          { clipPath: 'inset(0 0 -10% 0)', y: 0, duration: 1.3, ease: EASE, stagger: 0.18, clearProps: 'clipPath,transform' }
        )
        const header = h1.parentElement
        const around = header
          ? Array.from(header.children).filter((el) => el !== h1 && !el.contains(h1)).slice(0, 3)
          : []
        if (around.length) {
          tl.fromTo(
            around,
            { opacity: 0, y: 16 },
            { opacity: 1, y: 0, duration: 1.1, ease: 'power3.out', stagger: 0.12, clearProps: 'opacity,transform' },
            0.35
          )
        }
      }

      gsap.utils.toArray<HTMLElement>('main h2').forEach((h2) => {
        if (h2.closest('[role="dialog"]') || h2.classList.contains('sr-only')) return
        const r = h2.getBoundingClientRect()
        if (r.top < window.innerHeight * 0.9) return // already in view: leave it
        gsap.fromTo(
          h2,
          { clipPath: 'inset(0 0 100% 0)', y: 28 },
          {
            clipPath: 'inset(0 0 -10% 0)',
            y: 0,
            duration: 1.1,
            ease: EASE,
            clearProps: 'clipPath,transform',
            scrollTrigger: { trigger: h2, start: 'top 88%', once: true },
          }
        )
      })
    })

    // Layout settles after fonts and data; let ScrollTrigger measure again.
    const t = setTimeout(() => ScrollTrigger.refresh(), 400)
    return () => {
      clearTimeout(t)
      ctx.revert()
    }
  }, [pathname])

  return null
}
