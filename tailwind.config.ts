import type { Config } from 'tailwindcss';

const config: Config = {
  darkMode: ['class'],
  content: ['./src/**/*.{ts,tsx,mdx}'],
  theme: {
    container: {
      center: true,
      padding: { DEFAULT: '1rem', md: '2rem', xl: '3rem' },
      screens: { '2xl': '1280px' },
    },
    extend: {
      colors: {
        navy: {
          DEFAULT: '#172B4D',
          50: '#EEF1F6',
          100: '#D8DFEA',
          200: '#B3C0D5',
          300: '#8599B8',
          400: '#5A739A',
          500: '#3A5580',
          600: '#274C77',
          700: '#1F3C5F',
          800: '#1A3350',
          900: '#172B4D',
        },
        academic: '#274C77',
        ivory: '#F8F7F3',
        surface: '#FFFFFF',
        mist: '#F1F2F4',
        gold: {
          DEFAULT: '#B99A5B',
          50: '#FAF6EC',
          100: '#F2E9D3',
          200: '#E4D3A6',
          300: '#D4BB79',
          400: '#C4A662',
          500: '#B99A5B',
          600: '#9A7C42',
          700: '#7A6134',
        },
        success: '#56866B',
        danger: '#B65C5C',
        border: 'hsl(var(--border))',
        input: 'hsl(var(--input))',
        ring: 'hsl(var(--ring))',
        background: 'hsl(var(--background))',
        foreground: 'hsl(var(--foreground))',
        primary: {
          DEFAULT: 'hsl(var(--primary))',
          foreground: 'hsl(var(--primary-foreground))',
        },
        secondary: {
          DEFAULT: 'hsl(var(--secondary))',
          foreground: 'hsl(var(--secondary-foreground))',
        },
        destructive: {
          DEFAULT: 'hsl(var(--destructive))',
          foreground: 'hsl(var(--destructive-foreground))',
        },
        muted: {
          DEFAULT: 'hsl(var(--muted))',
          foreground: 'hsl(var(--muted-foreground))',
        },
        accent: {
          DEFAULT: 'hsl(var(--accent))',
          foreground: 'hsl(var(--accent-foreground))',
        },
        popover: {
          DEFAULT: 'hsl(var(--popover))',
          foreground: 'hsl(var(--popover-foreground))',
        },
        card: {
          DEFAULT: 'hsl(var(--card))',
          foreground: 'hsl(var(--card-foreground))',
        },
      },
      fontFamily: {
        sans: ['var(--font-inter)', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        serif: ['var(--font-serif)', 'Georgia', 'serif'],
      },
      borderRadius: {
        lg: 'var(--radius)',
        md: 'calc(var(--radius) - 2px)',
        sm: 'calc(var(--radius) - 4px)',
      },
      boxShadow: {
        card: '0 1px 2px 0 rgb(23 43 77 / 0.04), 0 1px 3px 0 rgb(23 43 77 / 0.06)',
        raised: '0 4px 16px -4px rgb(23 43 77 / 0.12)',
      },
      keyframes: {
        'fade-in': {
          from: { opacity: '0', transform: 'translateY(4px)' },
          to: { opacity: '1', transform: 'translateY(0)' },
        },
        shimmer: {
          '100%': { transform: 'translateX(100%)' },
        },
      },
      animation: {
        'fade-in': 'fade-in 240ms ease-out',
        shimmer: 'shimmer 1.6s infinite',
      },
    },
  },
  plugins: [],
};

export default config;
