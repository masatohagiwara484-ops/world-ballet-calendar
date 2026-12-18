import Link from 'next/link'
import { getSiteLastChecked } from '@/lib/site-freshness'
import { formatCheckDate } from '@/lib/freshness'
import CookieSettingsLink from '@/components/consent/CookieSettingsLink'

const EXPLORE = [
  { href: '/calendar', label: "What's on" },
  { href: '/this-week', label: 'This week' },
  { href: '/cities', label: 'Cities' },
  { href: '/map', label: 'Map' },
  { href: '/companies', label: 'Companies' },
  { href: '/trip-planner', label: 'Trips' },
]

const READ = [
  { href: '/about', label: 'About' },
  { href: '/journal', label: 'Journal' },
  { href: '/read', label: 'Ballet media' },
  { href: '/partners', label: 'Travel partners' },
]

/** Contact + the legal pages, kept quiet but always reachable (ROADMAP M5/M7). */
const LEGAL = [
  { href: '/contact', label: 'Contact' },
  { href: '/privacy', label: 'Privacy' },
  { href: '/terms', label: 'Terms' },
  { href: '/disclosure', label: 'Disclosure' },
]

export default async function Footer() {
  const checked = await getSiteLastChecked()
  return (
    <footer className="mt-24 border-t border-ivory">
      <div className="mx-auto max-w-7xl px-4 md:px-8 py-12 grid gap-10 md:grid-cols-[1.4fr_1fr_1fr]">
        <div className="max-w-sm">
          <p className="font-serif italic text-4xl leading-none text-ivory">premi&egrave;re</p>
          <p className="mt-4 font-serif text-xl leading-snug text-ivory/80">
            The world&rsquo;s great stages, worth the journey. Every run is checked
            against the house&rsquo;s own listing, and shows the day we last did.
          </p>
          {checked && (
            <p className="mt-3 text-sm text-ivory/70">Latest check against the houses · {formatCheckDate(checked)}</p>
          )}
        </div>
        <nav aria-label="Explore" className="flex flex-col gap-1">
          <p className="eyebrow mb-2">Explore</p>
          {EXPLORE.map((item) => (
            <Link key={item.href} href={item.href} className="min-h-[36px] flex items-center text-[15px] text-ivory/80 hover:text-gold w-fit">
              {item.label}
            </Link>
          ))}
        </nav>
        <nav aria-label="Read" className="flex flex-col gap-1">
          <p className="eyebrow mb-2">Read &amp; plan</p>
          {READ.map((item) => (
            <Link key={item.href} href={item.href} className="min-h-[36px] flex items-center text-[15px] text-ivory/80 hover:text-gold w-fit">
              {item.label}
            </Link>
          ))}
        </nav>
      </div>
      <div className="mx-auto max-w-7xl px-4 md:px-8 py-5 border-t border-[rgba(25,23,20,0.16)] flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-ivory/70">
        <span>premi&egrave;re &copy; 2026</span>
        {/* A product that promises verified dates needs an obvious way to
            report a wrong one. */}
        {LEGAL.map((item) => (
          <Link key={item.href} href={item.href} className="min-h-[36px] flex items-center hover:text-gold">
            {item.label}
          </Link>
        ))}
        <CookieSettingsLink className="min-h-[36px] flex items-center hover:text-gold" />
      </div>
    </footer>
  )
}
