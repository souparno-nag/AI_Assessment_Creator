import type { Config } from "tailwindcss";

/** Prashna tokens: a cool lilac page, deep indigo ink, violet for anything you can edit,
 *  and a burnt orange reserved for the main action. */
const config: Config = {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        page: "#F3F2F8",
        surface: "#FFFFFF",
        ink: "#1F1B36",
        muted: "#625E7C",
        line: "#E2E0ED",
        accent: { DEFAULT: "#C84500", hover: "#A83A00" },
        spark: "#FF5701",
        violet: { DEFAULT: "#5442C0", soft: "#ECE9FB", faint: "#F7F6FC" },
        ok: { DEFAULT: "#1E7A4F", soft: "#E3F4EA" },
        bad: { DEFAULT: "#B42318", soft: "#FEF0EE" },
        easy: { DEFAULT: "#1C6B45", soft: "#E3F4EA" },
        moderate: { DEFAULT: "#845400", soft: "#FFF1D6" },
        // A true red (not the burnt orange of the main action), 6.2:1 on its soft background.
        // The PDF's DIFFICULTY_COLORS match these.
        hard: { DEFAULT: "#A8161B", soft: "#FDE3E3" }
      },
      fontFamily: {
        sans: ["var(--font-sans)", "ui-sans-serif", "system-ui", "sans-serif"],
        display: ["var(--font-display)", "Georgia", "serif"]
      },
      borderRadius: {
        card: "24px"
      },
      boxShadow: {
        pop: "0 18px 44px rgba(31, 27, 54, 0.18)"
      },
      keyframes: {
        "pulse-dot": {
          "50%": { transform: "scale(0.6)", opacity: "0.5" }
        },
        // A bar segment two fifths of the track wide, sweeping from off the left edge to off the right.
        indeterminate: {
          "0%": { transform: "translateX(-100%)" },
          "100%": { transform: "translateX(250%)" }
        }
      },
      animation: {
        "pulse-dot": "pulse-dot 1.4s ease-in-out infinite",
        indeterminate: "indeterminate 1.6s ease-in-out infinite"
      }
    }
  },
  plugins: []
};

export default config;
