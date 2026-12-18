'use client'

import { useEffect, useRef, useState } from 'react'
import { gsap } from '@/lib/gsap'

/**
 * Pattern C — a number that counts up once as it reaches the screen. Renders
 * the real figure on the server and without JavaScript; reduced motion keeps it.
 */
export default function CountUp({ value }: { value: number }) {
  const [shown, setShown] = useState(value)
  const ref = useRef<HTMLSpanElement>(null)

  useEffect(() => {
    const el = ref.current
    if (!el || value <= 0 || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    if (!('IntersectionObserver' in window)) return
    const obj = { n: 0 }
    let tween: gsap.core.Tween | null = null
    setShown(0)
    const io = new IntersectionObserver(
      ([en]) => {
        if (!en.isIntersecting) return
        io.disconnect()
        tween = gsap.to(obj, {
          n: value,
          duration: 1.2,
          ease: 'power2.out',
          // Floor while counting (never shows a figure above the real one),
          // and always land exactly on it — a read taken late in the ease, or
          // a tween cut short, must not leave 266 beside a heading of 269.
          onUpdate: () => setShown(Math.min(value, Math.floor(obj.n))),
          onComplete: () => setShown(value),
          onInterrupt: () => setShown(value),
        })
      },
      { rootMargin: '0px 0px -10% 0px' }
    )
    io.observe(el)
    return () => {
      io.disconnect()
      tween?.kill()
      setShown(value)
    }
  }, [value])

  return (
    <span ref={ref} className="tabular-nums">
      <span aria-hidden>{shown}</span>
      <span className="sr-only">{value}</span>
    </span>
  )
}
