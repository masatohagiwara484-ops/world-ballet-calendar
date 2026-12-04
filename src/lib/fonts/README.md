# Bundled fonts for generated images

Static TTF cuts used by Satori (`next/og`) for share cards (`src/lib/og.tsx`) and
Instagram slides (`src/lib/social/`). Loaded via `src/lib/print-brand.ts`.

| File | Family | Cut |
|---|---|---|
| `BodoniModa-400/600.ttf`, `-I400/-I500.ttf` | Bodoni Moda | opsz 28, Latin subset |
| `Inter-400/500/600.ttf` | Inter | static |

Both families: SIL Open Font License 1.1 (Google Fonts). Satori cannot read woff2
or variable fonts, hence static TTFs. The Bodoni subset has no hyphen glyph —
set URLs and anything with `-` in Inter.
