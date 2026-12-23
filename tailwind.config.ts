import type { Config } from "tailwindcss";

const token = (name: string) => `hsl(var(--${name}) / <alpha-value>)`;

export default {
  darkMode: ["class"],
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      fontFamily: {
        // Typefaces already on the visitor's computer; nothing is downloaded (docs/DESIGN.md).
        serif: ["Charter", "Bitstream Charter", "Sitka Text", "Cambria", "Georgia", "serif"],
        sans: ["system-ui", "-apple-system", "Segoe UI", "Roboto", "Helvetica Neue", "sans-serif"],
      },
      colors: {
        background: token("background"),
        foreground: token("foreground"),
        card: token("card"),
        muted: { DEFAULT: token("muted"), foreground: token("muted-foreground") },
        border: token("border"),
        input: token("input"),
        primary: { DEFAULT: token("primary"), foreground: token("primary-foreground") },
        risk: token("risk"),
        bar: token("bar"),
      },
    },
  },
  plugins: [],
} satisfies Config;
