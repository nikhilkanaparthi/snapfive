import type { Config } from 'tailwindcss';

export default {
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    container: { center: true, padding: '1rem', screens: { '2xl': '1240px' } },
    extend: {
      colors: {
        // Warm, celebratory palette: marigold for joy, deep teal for calm.
        // (`gold` keeps its name so existing classes re-skin; it is marigold now.)
        ink: { DEFAULT: '#22160f', 900: '#1a110b', 800: '#2a1c14', 700: '#3a2a20' },
        ivory: '#fff6ec',
        gold: { DEFAULT: '#f4a11d', light: '#fde7c4', dark: '#b4560b' },
        teal: { DEFAULT: '#0f5e5a', dark: '#0a4441', light: '#ddf0ee' },
      },
      fontFamily: {
        sans: ['var(--font-sans)', 'system-ui', 'sans-serif'],
        display: ['var(--font-sans)', 'system-ui', 'sans-serif'],
      },
      boxShadow: {
        glass: '0 1px 0 0 rgba(255,255,255,0.08) inset, 0 20px 60px -20px rgba(0,0,0,0.45)',
        lift: '0 30px 80px -30px rgba(34,22,15,0.35)',
      },
    },
  },
  plugins: [],
} satisfies Config;
