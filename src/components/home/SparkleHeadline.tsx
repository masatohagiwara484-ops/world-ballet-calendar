import type { CSSProperties, ReactNode } from 'react'

/**
 * Hero typography (2026-12 programme redesign).
 * The shimmer, aura and sparkles are retired: the printed-programme look sets
 * the headline in plain ink, like type on paper. The component names stay so
 * callers don't change; both now render static text (no motion to reduce).
 */
export function SparkleHeadline({
  children,
  className,
  style,
}: {
  children: ReactNode
  className?: string
  style?: CSSProperties
}) {
  return (
    <span className={className} style={{ color: 'var(--ink)', ...style }}>
      {children}
    </span>
  )
}

export function GlowText({
  children,
  className,
  style,
}: {
  children: ReactNode
  className?: string
  style?: CSSProperties
}) {
  return (
    <span className={className} style={style}>
      {children}
    </span>
  )
}
