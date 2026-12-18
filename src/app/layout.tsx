import type { Metadata } from 'next'
import { Inter, Bodoni_Moda } from 'next/font/google'
import Navbar from '@/components/layout/Navbar'
import Footer from '@/components/layout/Footer'
import MotionProvider from '@/components/motion/MotionProvider'
import StageEffects from '@/components/motion/StageEffects'
import CalendarDrawer from '@/components/calendar/CalendarDrawer'
import NewsletterPopup from '@/components/audience/NewsletterPopup'
import { SITE_URL, SITE_NAME } from '@/lib/site'
import { TP_DRIVE_SRC } from '@/lib/affiliate'
import { Analytics } from '@vercel/analytics/react'
import ClickTracker from '@/components/analytics/ClickTracker'
import ConsentBanner from '@/components/consent/ConsentBanner'
import ConsentScripts from '@/components/consent/ConsentScripts'
import './globals.css'

// Body / UI — Inter
const inter = Inter({
  subsets: ['latin'],
  variable: '--font-sans',
  display: 'swap',
})

// Display — Bodoni Moda, variable with optical sizes so it stays legible small.
// Every former display face (Cormorant, Italiana, Fraunces, Playfair) now maps
// here through tailwind.config.ts — one serif across the site.
const bodoni = Bodoni_Moda({
  subsets: ['latin'],
  variable: '--font-serif',
  display: 'swap',
  style: ['normal', 'italic'],
  axes: ['opsz'],
  adjustFontFallback: false,
})

export const metadata: Metadata = {
  // Required so file-based opengraph-image URLs resolve to absolute URLs that
  // social scrapers (X, LINE, iMessage, Slack…) can fetch. Without this, OG
  // image links are relative and previews silently fail.
  metadataBase: new URL(SITE_URL),
  title: {
    template: '%s — première',
    default: 'première — the world’s great stages, worth the journey',
  },
  description: 'première — the world’s great ballet and opera stages, worth the journey. Discover verified performances, plan the trip around them, and book — from the Royal Ballet to the Metropolitan Opera.',
  keywords: ['ballet', 'opera', 'performances', 'calendar', 'première'],
  openGraph: {
    type: 'website',
    locale: 'en_US',
    siteName: 'première',
  },
  twitter: {
    card: 'summary_large_image',
  },
  robots: {
    index: true,
    follow: true,
  },
}

const jsonLd = {
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'WebSite',
      name: SITE_NAME,
      url: SITE_URL,
    },
    {
      '@type': 'Organization',
      name: SITE_NAME,
      url: SITE_URL,
    },
  ],
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="en" className={`${inter.variable} ${bodoni.variable}`}>
      <body className="bg-stage text-ivory font-sans antialiased pb-[var(--tabbar)]">
        {/*
          Opening curtain animation — DISABLED (removed from the live site).
          It was freezing the page: the prime-script below locked scroll
          (`wboc-lock`) on first load and only <CurtainReveal /> could unlock it,
          so any hiccup left the site unscrollable until a reload. The component
          (src/components/loaders/CurtainReveal.tsx) and its CSS
          (`wboc-lock`/`wboc-curtain-done` in globals.css) are kept intact.

          To RE-ENABLE later, restore all three pieces:
            1. import CurtainReveal from '@/components/loaders/CurtainReveal'
            2. the prime <script> that adds wboc-lock / wboc-curtain-done
               (see git history of this file), placed before <CurtainReveal />
            3. <CurtainReveal /> just below, before <Navbar />
        */}
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
        />
        <Navbar />
        <MotionProvider>
          {children}
          <Footer />
        </MotionProvider>
        <StageEffects />
        <CalendarDrawer />
        <NewsletterPopup />
        {/* Vercel Web Analytics — cookieless visits + the custom events above. */}
        <Analytics />
        <ClickTracker />
        {/* Travelpayouts Drive — affiliate network site script (see TP_DRIVE_SRC),
            loaded only after the visitor allows it (ConsentBanner). */}
        <ConsentScripts tpDriveSrc={TP_DRIVE_SRC} />
        <ConsentBanner />
      </body>
    </html>
  )
}
