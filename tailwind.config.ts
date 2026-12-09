import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}", "./lib/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        olive: {
          50: "#f4f6ec",
          100: "#e6ebd3",
          200: "#ccd6a8",
          300: "#a9b873",
          400: "#869a4a",
          500: "#6b7d38",
          600: "#53622b",
          700: "#414d24",
          800: "#2f381b",
          900: "#1f2713",
          950: "#141a0b",
        },
        cream: { DEFAULT: "#faf6ec", 50: "#fdfbf5", 100: "#faf6ec", 200: "#f3ecda" },
        beige: { DEFAULT: "#e8dec6", 100: "#f1ead9", 200: "#e8dec6", 300: "#d8c9a6", 400: "#c2ae82" },
        gold: { DEFAULT: "#b8964a", 300: "#dcc37f", 400: "#c9a85c", 500: "#b8964a", 600: "#977a37", 700: "#745d2a" },
        ink: "#232617",
      },
      fontFamily: {
        display: ["var(--font-amiri)", "Amiri", "serif"],
        sans: ["var(--font-tajawal)", "Tajawal", "system-ui", "sans-serif"],
        latin: ["var(--font-cormorant)", "Cormorant Garamond", "Georgia", "serif"],
      },
      boxShadow: {
        soft: "0 1px 2px rgba(31,39,19,.06), 0 8px 24px -12px rgba(31,39,19,.18)",
        lift: "0 2px 4px rgba(31,39,19,.06), 0 18px 40px -16px rgba(31,39,19,.28)",
      },
      keyframes: {
        rise: { "0%": { opacity: "0", transform: "translateY(14px)" }, "100%": { opacity: "1", transform: "none" } },
        fade: { "0%": { opacity: "0" }, "100%": { opacity: "1" } },
        drift: { "0%,100%": { transform: "translateY(0) rotate(0deg)" }, "50%": { transform: "translateY(-8px) rotate(.6deg)" } },
      },
      animation: {
        rise: "rise .7s cubic-bezier(.2,.7,.2,1) both",
        fade: "fade .5s ease both",
        drift: "drift 9s ease-in-out infinite",
      },
    },
  },
  plugins: [],
};

export default config;
