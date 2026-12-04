/**
 * The Printed Programme, for generated images — share cards (og.tsx) and the
 * Instagram renderer (src/lib/social/). One place for the colours and the two
 * typefaces so every picture première puts into the world matches the site.
 *
 * Source of truth for the values: tailwind.config.ts + docs/DESIGN_SYSTEM.md.
 * If the palette is tuned there, tune it here too.
 *
 * Fonts: Bodoni Moda (display, opsz 28 static cut — keeps its hairlines at
 * phone size) + Inter (UI), both SIL OFL 1.1, bundled as static TTFs in
 * ./fonts because Satori cannot read woff2 or variable fonts.
 */
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'

export const PAPER = '#F3EEE6'
export const PAPER_RAISED = '#FBF8F3'
export const INK = '#191714'
export const INK_2 = 'rgba(25,23,20,0.74)'
export const INK_3 = 'rgba(25,23,20,0.58)'
export const RULE = 'rgba(25,23,20,0.16)'
export const VELVET = '#6E1E2B'
/** Decorative rules and marks only — never small text. */
export const BRASS = '#A07A3F'

export const SERIF = 'Bodoni Moda'
export const SANS = 'Inter'

type Weight = 400 | 500 | 600
export type FontDef = { name: string; data: Buffer; weight: Weight; style: 'normal' | 'italic' }

// Resolved from the project root at RUNTIME. (import.meta.url is baked in at
// build time as /vercel/path0/…, which does not exist in the function — every
// OG card 500'd.) outputFileTracingIncludes ships the files to <cwd>/src/lib/fonts.
// Scripts (npm run social:*) run from the repo root, so the same path holds.
const FONT_DIR = join(process.cwd(), 'src', 'lib', 'fonts')

const FILES: Array<[string, string, Weight, 'normal' | 'italic']> = [
  ['BodoniModa-400.ttf', SERIF, 400, 'normal'],
  ['BodoniModa-600.ttf', SERIF, 600, 'normal'],
  ['BodoniModa-I400.ttf', SERIF, 400, 'italic'],
  ['BodoniModa-I500.ttf', SERIF, 500, 'italic'],
  ['Inter-400.ttf', SANS, 400, 'normal'],
  ['Inter-500.ttf', SANS, 500, 'normal'],
  ['Inter-600.ttf', SANS, 600, 'normal'],
]

let fontsPromise: Promise<FontDef[]> | null = null

/** Load + cache the brand TTFs (read once per process / lambda). */
export function loadBrandFonts(): Promise<FontDef[]> {
  if (!fontsPromise) {
    fontsPromise = Promise.all(
      FILES.map(async ([file, name, weight, style]): Promise<FontDef> => ({
        name,
        weight,
        style,
        data: await readFile(join(FONT_DIR, file)),
      }))
    ).catch((err) => {
      // A missing font degrades the card to next/og's default face — never a 500.
      console.error('[print-brand] fonts unavailable, using the default face', err)
      return []
    })
  }
  return fontsPromise
}
