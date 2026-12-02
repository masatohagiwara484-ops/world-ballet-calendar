'use client'

import Link from 'next/link'
import { Suspense } from 'react'
import SearchBox from '@/components/search/SearchBox'
import { SparkleHeadline, GlowText } from './SparkleHeadline'

const EXAMPLE_CHIPS = [
  { label: 'Swan Lake', href: '/search?q=Swan%20Lake' },
  { label: 'Rudolf Nureyev', href: '/search?q=Rudolf%20Nureyev' },
  { label: 'Paris', href: '/search?city=Paris' },
  { label: 'La Bohème', href: '/search?q=La%20Boh%C3%A8me' },
  { label: 'Tokyo', href: '/search?city=Tokyo' },
  { label: 'Opera', href: '/search?kind=opera' },
]

export default function SearchHero() {
  return (
    <section
      aria-label="Search the world's stages"
      className="relative flex flex-col items-center justify-center px-4 pt-32 pb-16 md:pt-40 md:pb-24 border-b border-ivory"

    >

      {/* Content */}
      <div className="relative z-10 w-full max-w-3xl mx-auto text-center">
        {/* Eyebrow */}
        <p
          className="eyebrow mb-6 animate-fade-in-up"
          style={{ animationDelay: '0ms' }}
        >
          premi&egrave;re &middot; ballet &amp; opera
        </p>

        {/* Headline — 1.8× scale + shimmering sparkle (framer-motion) */}
        <h1
          className="leading-[1.05] mb-6 animate-fade-in-up"
          style={{ animationDelay: '80ms' }}
        >
          <SparkleHeadline className="font-serif text-[3.6rem] sm:text-[5.5rem] md:text-[7rem] leading-[0.98] tracking-[-0.01em]">
            The world&rsquo;s
            <br />
            great stages.
          </SparkleHeadline>
        </h1>

        {/* Tagline — 1.8× scale + gentle gold glow */}
        <p
          className="mb-5 animate-fade-in-up"
          style={{ animationDelay: '140ms' }}
        >
          <GlowText className="font-serif italic text-[1.9rem] sm:text-[2.4rem] text-gold">
            Worth the journey.
          </GlowText>
        </p>

        {/* Subhead — The Seasons font (Italiana), 1.3× scale */}
        <p
          className="text-ivory/80 text-[17px] sm:text-lg leading-relaxed max-w-xl mx-auto mb-9 animate-fade-in-up"
          style={{ animationDelay: '200ms' }}
        >
          Type a work, an artist, a company, or a city — and find the performances worth travelling for.
        </p>

        {/* Search box */}
        <div
          className="animate-fade-in-up mb-8"
          style={{ animationDelay: '280ms' }}
        >
          <Suspense fallback={<div className="h-16 bg-white/80 border border-black/10 rounded-glass animate-pulse" />}>
            <SearchBox size="hero" />
          </Suspense>
        </div>

        {/* Example chips */}
        <div
          className="flex flex-wrap items-center justify-center gap-2 animate-fade-in-up"
          style={{ animationDelay: '360ms' }}
          aria-label="Example searches"
        >
          {EXAMPLE_CHIPS.map((chip) => (
            <Link
              key={chip.href}
              href={chip.href}
              className="h-10 px-4 inline-flex items-center rounded-full border border-[rgba(25,23,20,0.3)] text-sm text-ivory/85 hover:border-ivory hover:text-gold transition-colors"
            >
              {chip.label}
            </Link>
          ))}
        </div>
      </div>
    </section>
  )
}
