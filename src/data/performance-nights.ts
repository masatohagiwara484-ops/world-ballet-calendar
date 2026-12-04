/**
 * Static floor for performance nights — the individual performances inside a
 * run (see docs/features/performance-nights-spec.md).
 *
 * Empty on purpose: nights are only ever published from a verified source
 * through the approval gate. A run with no nights here (or in Supabase) is
 * shown as "nights to be confirmed" — never as a show every night.
 */
import type { PerformanceNight } from '@/lib/types'

export const performanceNights: PerformanceNight[] = []
