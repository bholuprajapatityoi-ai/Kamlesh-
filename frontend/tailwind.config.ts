import type { Config } from 'tailwindcss';

export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        golu: {
          bg: '#050B18',
          surface: '#0C162D',
          card: '#111E3A',
          border: '#1F335C',
          blue: '#2563EB',
          cyan: '#06B6D4',
          emerald: '#10B981',
          amber: '#F59E0B',
          coral: '#F43F5E',
        },
      },
      boxShadow: {
        orb: '0 0 40px rgba(6, 182, 212, 0.35)',
        glass: '0 8px 32px rgba(2, 6, 23, 0.45)',
      },
    },
  },
  plugins: [],
} satisfies Config;
