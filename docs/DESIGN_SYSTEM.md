# Design System — The Printed Programme

The visual language of **première** since the 2026-12 redesign: a printed opera
programme. Warm paper, black ink, one velvet accent and a brass hairline. Flat
print surfaces — rules and small radii instead of glass, blur and glow. Quality
is defined by our own charter (CLAUDE.md §2), not by reference to other brands.

> **Source of truth: `tailwind.config.ts`** (tokens) and `src/app/globals.css`
> (CSS variables + the shared component classes). The palette may still be
> tuned; change it there and every page follows. Token *names* from earlier
> phases are kept on purpose so components re-skin without edits:
> `stage.*` = paper, `ivory.*` = ink, `gold.*` = the velvet accent.

---

## 1. Palette

| Role | Hex | Tailwind | Use |
|---|---|---|---|
| Paper (page) | `#F3EEE6` | `bg-stage` | Page background |
| Paper, raised | `#FBF8F3` | `bg-stage-elevated` | Panels, cards, sticky bars |
| Paper, warm | `#F7F2EA` | `bg-stage-raised` | Hover rows |
| Paper, deep | `#EAE3D7` | `bg-stage-deep` | Wells, the search field |
| Ink | `#191714` | `text-ivory` / `border-ivory` / `bg-ivory` | Text, structural rules, primary buttons |
| Ink, secondary | `rgba(25,23,20,0.74)` | `text-ivory/75` | Body, metadata |
| Ink, tertiary | `rgba(25,23,20,0.58)` | `text-ivory/60` | Captions only (never below 0.55) |
| Velvet | `#6E1E2B` | `text-gold` / `bg-gold` / `velvet` | Accent: links, active nav, small labels, the trip CTA |
| Velvet, hover | `#86283A` | `gold-bright` | Hover on velvet |
| Velvet, wash | `#F1E4E1` | `gold-pale` | Rare tinted backgrounds |
| Brass | `#A07A3F` | `brass` | Decorative rules, map pins — **never small text** (3.4:1) |
| Hairline | `rgba(25,23,20,0.16)` | `border-[rgba(25,23,20,0.16)]` | Row dividers |

Jewel accents (`navy #1B2A4A`, `forest #1A3A2E`, `plum #2D1B4E`) remain for
discipline tags and the company colour blocks.

Contrast: ink and velvet both pass AA for small text on paper (velvet ≈ 9:1).
Brass is decoration only.

## 2. Typography

- **Display:** Bodoni Moda (variable, optical sizes 6–96, roman + italic) —
  `font-serif`. The legacy families `font-seasons`, `font-warbler`,
  `font-playfair` and `font-display` all map to it.
- **UI / body:** Inter — `font-sans` (default).
- The wordmark is set *italic* Bodoni: `premi&egrave;re`.
- Hierarchy from size and italic, not weight. Italic velvet is the one
  emphasis (`<span class="italic text-gold">`).
- Labels: the `.eyebrow` class — Inter 12px, 600, `0.12em`, uppercase, velvet.
  Do not set labels below 11px.

## 3. Surfaces & layout

- Pages sit directly on paper. Sections are separated by a 1px **ink rule**
  (`border-ivory`); rows by the **hairline**.
- `.glass-panel` / `.glass-card` / `.glass-pill` keep their names but render as
  flat print panels: `#FBF8F3`, hairline border, 6px radius, no blur, no shadow.
- `.text-gradient-gold` renders solid velvet (gradients are retired).
- Buttons: pill (`rounded-full`), min height 44px. Primary = ink fill; the trip
  CTA = velvet fill; secondary = 1px ink outline.
- Content width `max-w-7xl`, side padding 16px on phones / 32px on desktop.

## 4. Navigation

Masthead (`src/components/layout/Navbar.tsx`): italic wordmark · search field ·
four destinations — **What's on · Cities · Companies · Journal** — and the
account link. Everything else (This week, Map, Read, Travel partners, legal) is
in the footer and the mobile menu's second group. Keep the bar at four.

## 5. Motion

Slow and soft, with a purpose (owner, 2026-12-06; CLAUDE.md §2.3).

| Token | Value | Use |
|---|---|---|
| `duration-in` / `--dur-in` | 600ms | anything arriving: menus, sheets, panels, reveals |
| `duration-out` / `--dur-out` | 350ms | anything leaving |
| `ease-soft` / `--ease-soft` | cubic-bezier(0.33, 1, 0.68, 1) | arriving (and the default for every `transition`) |
| `ease-soft-in` | cubic-bezier(0.4, 0, 0.7, 0.2) | leaving |
| default `transition` | 400ms | hovers and colour changes |

- **Page change** (`MotionProvider`): an internal link fades the page out while a
  velvet hairline runs along the top; the new page fades in over 0.8s. Query-only
  changes (filter chips) show the hairline only. Opacity only — a transform on the
  page would re-anchor its fixed bars.
- **Reveal:** add `data-reveal` to a row, tile or card; it rises 14px and fades in
  as it reaches the screen, 70ms after its neighbour. What is on screen at load
  never moves; nothing is hidden without JavaScript.
- **Panels:** `transition-[opacity,transform,visibility]` with `duration-in ease-soft`
  open and `duration-out ease-soft-in` closed, so they fade both ways. One-off
  panels use `animate-rise-in`, `animate-sheet-up` or `animate-soft-in`.
- **Pattern C layer** (`StageEffects`, GSAP): the page headline rises out of a
  line (clip + lift; `data-line` children rise one by one), the eyebrow and lede
  settle after it; section titles (`main h2`) rise the same way on scroll, once;
  reveals travel 32px over 0.9s; home numbers count up once (`CountUp`). No DOM
  is split or rewritten.
- No shimmer, glow or ambient loops. `prefers-reduced-motion` turns all of it off.

## 6. Monetisation surfaces

The city page (`/cities/[slug]`) is the travel hub: a date window → what's on →
a velvet "Make it a trip" block with hotels first, then the other partners, and
on phones a sticky "Find hotels" bar. Every partner link carries
`rel="noopener noreferrer sponsored"` and sits next to a disclosure line linking
`/disclosure`.
