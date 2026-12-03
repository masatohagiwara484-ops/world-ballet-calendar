'use client'

/**
 * DateRangeField — a compact "from – to" field that opens the branded
 * calendar. Tap the first day, then the last; onChange fires once with both
 * (or with two empties when cleared).
 */
import { useRef, useState } from 'react'
import clsx from 'clsx'
import { CalendarDays } from 'lucide-react'
import { Calendar, MON, parts, useDismiss } from './Calendar'

function short(isoDate: string): string {
  const { d, m } = parts(isoDate)
  return `${d} ${MON[m]}`
}

export default function DateRangeField({
  label = 'Dates',
  from,
  to,
  onChange,
  className,
  placeholder = 'Any dates',
}: {
  label?: string
  /** Shown before any date is picked. */
  placeholder?: string
  from: string
  to: string
  onChange: (from: string, to: string) => void
  className?: string
}) {
  const [open, setOpen] = useState(false)
  const [draftFrom, setDraftFrom] = useState(from)
  const [draftTo, setDraftTo] = useState(to)
  const [phase, setPhase] = useState<'from' | 'to'>('from')
  const box = useRef<HTMLDivElement>(null)
  useDismiss(open, () => setOpen(false), box)

  const shown = from && to ? `${short(from)} – ${short(to)}` : from ? `From ${short(from)}` : placeholder

  return (
    <div ref={box} className={clsx('relative', className)}>
      <button
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => {
          setDraftFrom(from)
          setDraftTo(to)
          setPhase('from')
          setOpen((v) => !v)
        }}
        className={clsx(
          'w-full min-h-[44px] pl-4 pr-3 rounded-full border bg-stage-elevated flex items-center justify-between gap-3 text-left transition-colors',
          open ? 'border-ivory' : 'border-[rgba(25,23,20,0.3)] hover:border-ivory'
        )}
      >
        <span className="flex flex-col items-start">
          <span className="text-[10px] font-semibold tracking-[0.12em] uppercase text-gold leading-none mt-0.5">{label}</span>
          <span className="text-sm font-medium">{shown}</span>
        </span>
        <CalendarDays size={16} aria-hidden />
      </button>
      {open && (
        <div
          role="dialog"
          aria-label={`Choose ${label.toLowerCase()}`}
          className="absolute z-50 left-0 mt-2 w-[340px] max-w-[calc(100vw-32px)] bg-stage-elevated border border-ivory rounded-[14px] shadow-[0_18px_48px_rgba(25,23,20,0.18)]"
        >
          <Calendar
            from={draftFrom}
            to={draftTo}
            phase={phase}
            onPick={(d) => {
              if (phase === 'from' || !draftFrom || d <= draftFrom) {
                setDraftFrom(d)
                setDraftTo('')
                setPhase('to')
              } else {
                setDraftTo(d)
                setPhase('from')
                onChange(draftFrom, d)
                setOpen(false)
              }
            }}
            onClear={() => {
              setDraftFrom('')
              setDraftTo('')
              setPhase('from')
              onChange('', '')
              setOpen(false)
            }}
            onDone={() => {
              if (draftFrom && draftTo) onChange(draftFrom, draftTo)
              setOpen(false)
            }}
          />
        </div>
      )}
    </div>
  )
}
