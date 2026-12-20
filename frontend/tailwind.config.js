/** @type {import('tailwindcss').Config} */
// Palette: "Jade pebble morning" (PERSONAL design, Dec 2026). Keep in step with src/theme.ts.
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        // 600 is the single accent (#404E3B): primary buttons, selected states, the + button.
        jade: {
          50: '#f4f7f2',
          100: '#EEF2EB',
          200: '#d6dfd0',
          300: '#BAC8B1',
          400: '#7B9669',
          500: '#5c7350',
          600: '#404E3B',
          700: '#343f30',
          800: '#2a3327',
          900: '#1f261d',
        },
        pebble: '#6C8480',
        mist: '#E6E6E6',
      },
    },
  },
  plugins: [
    require('@tailwindcss/typography'),
  ],
}
