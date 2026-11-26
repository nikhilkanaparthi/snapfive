import type { Config } from 'tailwindcss';

export default {
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    container: { center: true, padding: '1rem', screens: { '2xl': '1240px' } },
    extend: {
      colors: {
        ink: { DEFAULT: '#0c0a09', 900: '#14110f', 800: '#1c1917', 700: '#292524' },
        ivory: '#faf7f2',
        gold: { DEFAULT: '#c9a45c', light: '#e8d3a2', dark: '#9c7a3a' },
      },
      fontFamily: {
        sans: ['var(--font-sans)', 'system-ui', 'sans-serif'],
        display: ['var(--font-display)', 'Georgia', 'serif'],
      },
      boxShadow: {
        glass: '0 1px 0 0 rgba(255,255,255,0.08) inset, 0 20px 60px -20px rgba(0,0,0,0.45)',
        lift: '0 30px 80px -30px rgba(12,10,9,0.35)',
      },
    },
  },
  plugins: [],
} satisfies Config;
