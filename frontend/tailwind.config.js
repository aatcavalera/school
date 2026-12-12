/** @type {import('tailwindcss').Config} */
module.exports = {
  darkMode: "class",
  content: ["./app/**/*.{js,ts,jsx,tsx}", "./components/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      fontFamily: {
        sans: ["var(--font-sans)", "ui-sans-serif", "system-ui", "sans-serif"],
      },
      colors: {
        brand: {
          navy: "#0B1F4B",
          royal: "#1D4ED8",
          cyan: "#00B5FF",
          teal: "#14B8A6",
          light: "#E6F4FF",
        },
        navy: {
          900: "#0b1f4d",
          800: "#0f2a63",
          700: "#14337a",
        },
      },
      boxShadow: {
        card: "0 1px 2px rgba(11, 31, 75, 0.04), 0 4px 16px -4px rgba(11, 31, 75, 0.08)",
        glow: "0 8px 24px -8px rgba(29, 78, 216, 0.45)",
      },
    },
  },
  plugins: [],
};
