'use client'

/**
 * Picker — the branded replacement for a native <select>. A button showing
 * the label and current choice; a printed-programme list in a popover.
 * Keyboard: Escape closes; options are real buttons in a listbox.
 */
import { useRef, useState } from 'react'
import clsx from 'clsx'
import { Check, ChevronDown } from 'lucide-react'
import { useDismiss } from './Calendar'

export interface PickerOption {
  value: string
  label: string
  /** Small text on the right, e.g. a count. */
  hint?: string
  /** Optional group heading the option sits under. */
  group?: string
}

export default function Picker({
  label,
  value,
  options,
  onChange,
  className,
  size = 'md',
}: {
  label: string
  value: string
  options: PickerOption[]
  onChange: (value: string) => void
  className?: string
  /** md = a pill in a filter row; lg = the tall field of a search form. */
  size?: 'md' | 'lg'
}) {
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  useDismiss(open, () => setOpen(false), box)
  const current = options.find((o) => o.value === value) ?? options[0]

  let lastGroup: string | undefined
  return (
    <div ref={box} className={clsx('relative', className)}>
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`${label}: ${current?.label ?? ''}`}
        onClick={() => setOpen((v) => !v)}
        className={clsx(
          'w-full flex items-center justify-between gap-3 text-left border bg-stage-elevated transition-colors',
          open ? 'border-ivory' : 'border-[rgba(25,23,20,0.3)] hover:border-ivory',
          size === 'lg' ? 'min-h-[64px] px-5 rounded-[14px]' : 'min-h-[44px] pl-4 pr-3 rounded-full'
        )}
      >
        <span className="flex flex-col items-start min-w-0">
          <span className="text-[10px] font-semibold tracking-[0.12em] uppercase text-gold leading-none mt-0.5">{label}</span>
          <span className={clsx('truncate', size === 'lg' ? 'font-serif text-[20px]' : 'text-sm font-medium')}>
            {current?.label}
          </span>
        </span>
        <ChevronDown size={16} aria-hidden className={clsx('shrink-0 transition-transform', open && 'rotate-180')} />
      </button>

      {open && (
        <div
          role="listbox"
          aria-label={label}
          className="absolute z-50 left-0 mt-2 min-w-full w-max max-w-[min(420px,calc(100vw-32px))] max-h-[380px] overflow-y-auto bg-stage-elevated border border-ivory rounded-[14px] shadow-[0_18px_48px_rgba(25,23,20,0.18)] py-2"
        >
          {options.map((o) => {
            const heading = o.group && o.group !== lastGroup ? o.group : null
            lastGroup = o.group
            const selected = o.value === value
            return (
              <div key={o.value || '__all'}>
                {heading && (
                  <p className="px-4 pt-3 pb-1 text-[11px] font-semibold tracking-[0.12em] uppercase text-gold">{heading}</p>
                )}
                <button
                  type="button"
                  role="option"
                  aria-selected={selected}
                  onClick={() => {
                    onChange(o.value)
                    setOpen(false)
                  }}
                  className={clsx(
                    'w-full flex items-center gap-3 px-4 min-h-[46px] text-left hover:bg-stage-raised',
                    selected && 'bg-stage-raised'
                  )}
                >
                  <Check size={15} aria-hidden className={clsx('shrink-0 text-gold', !selected && 'invisible')} />
                  <span className={clsx('flex-1 font-serif text-lg leading-tight', selected && 'text-gold')}>{o.label}</span>
                  {o.hint && <span className="text-xs text-ivory/70 tabular-nums">{o.hint}</span>}
                </button>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
