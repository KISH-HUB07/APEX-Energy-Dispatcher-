/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,jsx,ts,tsx}"],
  theme: {
    extend: {
      fontFamily: {
        sans:    ["Inter", "-apple-system", "BlinkMacSystemFont", "Segoe UI", "sans-serif"],
        mono:    ["JetBrains Mono", "Cascadia Code", "Fira Code", "ui-monospace", "monospace"],
        display: ["Rajdhani", "Inter", "sans-serif"],
      },
      colors: {
        apex: {
          bg:       "#080c14",
          surface:  "#0d1420",
          card:     "#111926",
          cyan:     "#00d4ff",
          green:    "#00e5a0",
          amber:    "#ffb800",
          red:      "#ff3b5c",
          violet:   "#a78bfa",
          blue:     "#3b82f6",
        },
      },
    },
  },
  plugins: [],
};
