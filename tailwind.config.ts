import type { Config } from 'tailwindcss';

const config: Config = {
  content: ['./app/**/*.{ts,tsx}', './components/**/*.{ts,tsx}', './modules/**/*.{ts,tsx}'],
  theme: {
    container: { center: true, padding: '1rem', screens: { '2xl': '1240px' } },
    extend: {
      colors: {
        // Deep indigo: trust and seriousness
        ink: {
          50: '#f3f5fb',
          100: '#e3e8f5',
          200: '#c6cfea',
          300: '#9aa9d6',
          400: '#6c7fbf',
          500: '#4b5ea6',
          600: '#3a4889',
          700: '#2f3a6f',
          800: '#232b52',
          900: '#161b36',
          950: '#0d1022'
        },
        // Warm kente gold: commerce and African identity
        gold: {
          50: '#fff9eb',
          100: '#fdefc7',
          200: '#fbdd8a',
          300: '#f8c64d',
          400: '#f5b024',
          500: '#e8920c',
          600: '#c96d07',
          700: '#a04d0a',
          800: '#823c10',
          900: '#6b3211'
        },
        // Forest green: community and success states
        leaf: {
          50: '#eefbf3',
          100: '#d6f5e1',
          500: '#1f9d55',
          600: '#157f44',
          700: '#126539'
        },
        sand: '#faf7f2'
      },
      fontFamily: {
        sans: ['"Plus Jakarta Sans Variable"', 'system-ui', 'sans-serif'],
        display: ['"Fraunces Variable"', 'Georgia', 'serif']
      },
      boxShadow: {
        card: '0 1px 2px rgba(22,27,54,0.04), 0 8px 24px -12px rgba(22,27,54,0.18)'
      },
      borderRadius: { xl: '0.875rem', '2xl': '1.25rem' }
    }
  },
  plugins: []
};

export default config;
