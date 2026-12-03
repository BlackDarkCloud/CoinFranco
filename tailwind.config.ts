import type { Config } from 'tailwindcss';

const config: Config = {
  content: ['./app/**/*.{ts,tsx}', './components/**/*.{ts,tsx}', './modules/**/*.{ts,tsx}'],
  theme: {
    container: { center: true, padding: '1rem', screens: { '2xl': '1240px' } },
    extend: {
      colors: {
        // Black from the LCFG wordmark: neutral, confident
        ink: {
          50: '#f6f6f4', 100: '#ebebe8', 200: '#d8d8d3', 300: '#b3b3ac', 400: '#8a8a83',
          500: '#62625c', 600: '#45453f', 700: '#2e2e2a', 800: '#1c1c1a', 900: '#121211', 950: '#080808'
        },
        // Ghana yellow
        gold: {
          50: '#fffbe3', 100: '#fff4b0', 200: '#ffe970', 300: '#fddc34', 400: '#fcd116',
          500: '#e8b900', 600: '#b98f00', 700: '#8c6b00', 800: '#6b5200', 900: '#4f3d00'
        },
        // Ghana green
        leaf: {
          50: '#e9f7ef', 100: '#c9ebd8', 400: '#2fae66', 500: '#0b9a4a', 600: '#07823d', 700: '#006b3f', 800: '#00552f'
        },
        // Ghana red
        ruby: {
          50: '#fdeced', 100: '#fad0d4', 400: '#e5384b', 500: '#d4172c', 600: '#ce1126', 700: '#a50e1f', 800: '#7e0b18'
        },
        sand: '#fbfaf6'
      },
      fontFamily: {
        sans: ['"Plus Jakarta Sans Variable"', 'system-ui', 'sans-serif'],
        display: ['"Fraunces Variable"', 'Georgia', 'serif']
      },
      boxShadow: {
        card: '0 1px 2px rgba(8,8,8,0.04), 0 10px 30px -14px rgba(8,8,8,0.22)',
        glow: '0 20px 60px -20px rgba(252,209,22,0.45)'
      },
      keyframes: {
        dash: { to: { strokeDashoffset: '-200' } },
        pulseRing: { '0%': { transform: 'scale(0.6)', opacity: '0.9' }, '100%': { transform: 'scale(2.4)', opacity: '0' } },
        floaty: { '0%,100%': { transform: 'translateY(0)' }, '50%': { transform: 'translateY(-8px)' } },
        spinSlow: { to: { transform: 'rotate(360deg)' } }
      },
      animation: {
        dash: 'dash 6s linear infinite',
        pulseRing: 'pulseRing 2.4s ease-out infinite',
        floaty: 'floaty 7s ease-in-out infinite',
        spinSlow: 'spinSlow 80s linear infinite'
      },
      borderRadius: { xl: '0.875rem', '2xl': '1.25rem' }
    }
  },
  plugins: []
};

export default config;
