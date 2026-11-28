import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        canvas: "var(--color-canvas)",
        ink: {
          DEFAULT: "var(--color-ink)",
          soft: "var(--color-ink-soft)",
          muted: "var(--color-ink-muted)",
          subtle: "var(--color-ink-subtle)",
          faint: "var(--color-ink-faint)"
        },
        surface: {
          DEFAULT: "var(--color-surface)",
          muted: "var(--color-surface-muted)",
          sunken: "var(--color-surface-sunken)"
        },
        line: {
          DEFAULT: "var(--color-line)",
          strong: "var(--color-line-strong)"
        },
        accent: {
          DEFAULT: "var(--color-accent)",
          ring: "var(--color-accent-ring)",
          soft: "var(--color-accent-soft)"
        },
        success: {
          DEFAULT: "var(--color-success)",
          soft: "var(--color-success-soft)"
        },
        danger: {
          DEFAULT: "var(--color-danger)",
          soft: "var(--color-danger-soft)"
        }
      },
      fontFamily: {
        sans: ["var(--font-sans)", "ui-sans-serif", "system-ui", "sans-serif"]
      },
      borderRadius: {
        card: "var(--radius-card)",
        panel: "var(--radius-panel)",
        field: "var(--radius-field)"
      },
      boxShadow: {
        card: "var(--shadow-card)",
        sidebar: "var(--shadow-sidebar)",
        pill: "var(--shadow-pill)",
        field: "var(--shadow-field)"
      },
      keyframes: {
        shimmer: {
          "0%": { transform: "translateX(-100%)" },
          "100%": { transform: "translateX(100%)" }
        }
      },
      animation: {
        shimmer: "shimmer 1.6s ease-in-out infinite"
      }
    }
  },
  plugins: []
};

export default config;
