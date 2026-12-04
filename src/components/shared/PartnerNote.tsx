/**
 * PartnerNote — the one-line affiliate disclosure under any list whose
 * "Stay" buttons open partner sites (Brand Charter: every partner link sits
 * beside the disclosure line). Server component.
 */
import Link from 'next/link'
import clsx from 'clsx'

export default function PartnerNote({ className }: { className?: string }) {
  return (
    <p className={clsx('mt-3 text-xs leading-relaxed text-ivory/65', className)}>
      &ldquo;Stay&rdquo; opens partner sites — we may earn a commission, at no cost to you.{' '}
      <Link href="/disclosure" className="inline-block py-2 -my-2 underline hover:text-gold transition-colors duration-300">
        How we earn
      </Link>
    </p>
  )
}
