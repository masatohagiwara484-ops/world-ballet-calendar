import type { Config } from "tailwindcss";

/**
 * Printed Programme — design tokens (2026-12 redesign).
 * Warm paper, black ink, one velvet accent and a brass hairline — the look of a
 * printed opera programme. Flat print surfaces: hairline rules, small radii,
 * no glass blur, no glow.
 *
 * Semantic names are kept so existing components re-skin without edits:
 *   `stage.*` → paper surfaces       (`bg-stage*` reads as paper)
 *   `ivory.*` → ink text             (`text-ivory*` reads as ink)
 *   `gold.*`  → the VELVET accent    (buttons, links, small labels — 9:1 on paper)
 *   `brass`   → decorative rules and marks only (never small text)
 *
 * Fonts: --font-serif = Bodoni Moda (display, optical sizes) / --font-sans = Inter (UI).
 */
const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: ["var(--font-sans)", "ui-sans-serif", "system-ui", "sans-serif"],
        serif: ["var(--font-serif)", "ui-serif", "Georgia", "serif"],
        display: ["var(--font-serif)", "ui-serif", "Georgia", "serif"],
        // "The Seasons" substitute (Italiana) — hero headline/tagline + footer brand text only.
        seasons: ["var(--font-serif)", "ui-serif", "Georgia", "serif"],
        // "Warbler" substitute (Fraunces) — company name + description text only.
        warbler: ["var(--font-serif)", "ui-serif", "Georgia", "serif"],
        // Footer brand serif (Playfair Display) — weighted elegant serif.
        playfair: ["var(--font-serif)", "ui-serif", "Georgia", "serif"],
      },
      colors: {
        // Stage — paper surfaces
        stage: {
          DEFAULT: "#F3EEE6",
          base: "#F3EEE6",
          elevated: "#FBF8F3",
          raised: "#F7F2EA",
          deep: "#EAE3D7",
        },
        // "gold" is now the VELVET accent family (names kept for back-compat)
        gold: {
          DEFAULT: "#6E1E2B",
          primary: "#6E1E2B",
          bright: "#86283A",
          pale: "#F1E4E1",
          muted: "#A07A3F",
          deep: "#6E1E2B",
          ink: "#561722",
        },
        velvet: {
          DEFAULT: "#6E1E2B",
          bright: "#86283A",
          pale: "#F1E4E1",
        },
        // Brass — decorative rules, marks and pins only (not for small text)
        brass: "#A07A3F",
        // Ink text family
        ivory: {
          DEFAULT: "#191714",
          primary: "#191714",
          secondary: "rgba(25,23,20,0.74)",
          tertiary: "rgba(25,23,20,0.58)",
        },
        // Jewel accents (kept for kind tags and company palettes)
        wine: "#6E1E2B",
        midnight: "#1B2A4A",
        navy: "#1B2A4A",
        forest: "#1A3A2E",
        plum: "#2D1B4E",

        // Back-compat aliases (old token names still referenced in some pages)
        background: "#F3EEE6",
        surface: "#FBF8F3",
        "surface-alt": "#F7F2EA",
        line: "rgba(25,23,20,0.16)",
        text: {
          primary: "#191714",
          secondary: "rgba(25,23,20,0.74)",
          tertiary: "rgba(25,23,20,0.58)",
        },
      },
      boxShadow: {
        // Print surfaces: a hairline, not a floating shadow
        glass: "0 0 0 1px rgba(25,23,20,0.14)",
        "glass-hover": "0 0 0 1px rgba(25,23,20,0.45)",
        "glow-gold": "none",
        "glow-gold-strong": "none",
        card: "0 0 0 1px rgba(25,23,20,0.14)",
        "card-hover": "0 0 0 1px rgba(25,23,20,0.45)",
        "gold-glow": "none",
      },
      backdropBlur: {
        glass: "20px",
        "glass-lg": "28px",
      },
      backdropSaturate: {
        glass: "1.4",
      },
      borderRadius: {
        glass: "6px",
        "glass-lg": "8px",
        "glass-sm": "4px",
      },
      backgroundImage: {
        "gradient-gold": "linear-gradient(135deg, #6E1E2B 0%, #6E1E2B 100%)",
        "gradient-warm": "linear-gradient(180deg, #F3EEE6 0%, #F3EEE6 100%)",
        "gradient-hero": "linear-gradient(180deg, #F3EEE6 0%, #F3EEE6 100%)",
      },
      // Motion — slow and soft (owner, 2026-12-06): things arrive in ~0.6s and
      // settle; they leave a little quicker. One curve everywhere.
      transitionTimingFunction: {
        DEFAULT: "cubic-bezier(0.33, 1, 0.68, 1)",
        soft: "cubic-bezier(0.33, 1, 0.68, 1)",
        "soft-in": "cubic-bezier(0.4, 0, 0.7, 0.2)",
      },
      transitionDuration: {
        DEFAULT: "400ms",
        in: "600ms",
        out: "350ms",
      },
      keyframes: {
        sheetUp: {
          from: { opacity: "0", transform: "translateY(32px)" },
          to: { opacity: "1", transform: "translateY(0)" },
        },
        riseIn: {
          from: { opacity: "0", transform: "translateY(10px)" },
          to: { opacity: "1", transform: "translateY(0)" },
        },
        pageIn: {
          from: { opacity: "0" },
          to: { opacity: "1" },
        },
        fadeInUp: {
          from: { opacity: "0", transform: "translateY(24px)" },
          to: { opacity: "1", transform: "translateY(0)" },
        },
        fadeIn: {
          from: { opacity: "0" },
          to: { opacity: "1" },
        },
        shimmer: {
          "0%": { backgroundPosition: "-200% 0" },
          "100%": { backgroundPosition: "200% 0" },
        },
      },
      animation: {
        "soft-in": "pageIn 0.6s cubic-bezier(0.33,1,0.68,1) backwards",
        "sheet-up": "sheetUp 0.6s cubic-bezier(0.33,1,0.68,1) backwards",
        "rise-in": "riseIn 0.6s cubic-bezier(0.33,1,0.68,1) backwards",
        "page-in": "pageIn 0.8s cubic-bezier(0.25,0.46,0.45,0.94) backwards",
        "fade-in-up": "fadeInUp 0.7s cubic-bezier(0.33,1,0.68,1) both",
        "fade-in": "fadeIn 0.5s ease both",
        shimmer: "shimmer 6s linear infinite",
      },
    },
  },
  plugins: [],
};
export default config;
