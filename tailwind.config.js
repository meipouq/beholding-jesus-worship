/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        theme: {
          bg: '#100E0C',            // Main background (Warm Midnight)
          'bg-secondary': '#171411',// Secondary background (Warm Charcoal)
          card: '#1C1916',          // Primary card background (Warm Brown Charcoal)
          surface: '#26211C',       // Secondary card background / elevated surface
          gold: '#E9B949',          // Champagne gold
          'gold-light': '#FFC85C',  // Bright gold highlights
          ivory: '#FAF7F2',         // Warm ivory text
          muted: '#ADA59B',         // Secondary text
          border: '#39332D',        // Borders and dividers
          success: '#79BB8B',       // Success green
          error: '#E57373',         // Error red
          blue: '#789BBE',          // Muted blue
          purple: '#A58BC4',        // Muted purple
        },
        worship: {
          dark: '#100E0C',
          sidebar: '#171411',
          'sidebar-active': '#1C1916',
          'sidebar-hover': '#26211C',
          card: '#1C1916',
          bg: '#100E0C',
          'bg-muted': '#171411',
          border: '#39332D',
          'border-light': '#39332D',
          accent: '#E9B949',
          'accent-light': '#26211C',
          category: '#1C1916',
          'text-main': '#FAF7F2',
          'text-muted': '#ADA59B',
          'text-light': '#ADA59B',
          blue: '#789BBE',
          purple: '#A58BC4',
        }
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'sans-serif'],
        serif: ['Playfair Display', 'Cinzel', 'Georgia', 'serif'],
        cursive: ['"Dancing Script"', '"Caveat"', 'cursive'],
      },
      boxShadow: {
        'soft': '0 2px 10px rgba(0, 0, 0, 0.45)',
        'card': '0 6px 18px rgba(0, 0, 0, 0.22)',
        'modal': '0 20px 50px rgba(0, 0, 0, 0.8)',
        'gold': '0 0 15px rgba(229, 175, 69, 0.22)',
        'gold-lg': '0 0 25px rgba(229, 175, 69, 0.35)',
        'gold-sm': '0 0 8px rgba(229, 175, 69, 0.18)',
        'amber-glow': '0 0 18px rgba(229, 175, 69, 0.28)',
      }
    },
  },
  plugins: [],
}
