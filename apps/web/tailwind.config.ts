import type { Config } from 'tailwindcss';
import * as path from 'path';

const config: Config = {
  darkMode: 'class',
  content: [
    './src/**/*.{ts,tsx}',
    './apps/web/src/**/*.{ts,tsx}',
    path.join(__dirname, 'src/**/*.{ts,tsx}').replace(/\\/g, '/'),
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: [
          'Inter',
          'Noto Sans Devanagari',
          'Nirmala UI',
          'Mangal',
          'ui-sans-serif',
          'system-ui',
          '-apple-system',
          'BlinkMacSystemFont',
          'Segoe UI',
          'Roboto',
          'sans-serif',
        ],
      },
      colors: {
        brand: {
          primary: 'var(--color-primary)',
          primaryHover: 'var(--color-primary-hover)',
          primarySoft: 'var(--color-primary-soft)',
          emergency: 'var(--color-emergency)',
          emergencyHover: 'var(--color-emergency-hover)',
          emergencySoft: 'var(--color-emergency-soft)',
          success: 'var(--color-success)',
          successSoft: 'var(--color-success-soft)',
          warning: 'var(--color-warning)',
          warningSoft: 'var(--color-warning-soft)',
          healthcare: 'var(--color-healthcare)',
          healthcareSoft: 'var(--color-healthcare-soft)',
        },
        surface: {
          app: 'var(--bg-app)',
          card: 'var(--bg-card)',
          elevated: 'var(--bg-elevated)',
          sidebar: 'var(--bg-sidebar)',
          border: 'var(--border-subtle)',
        },
        ink: {
          primary: 'var(--text-primary)',
          secondary: 'var(--text-secondary)',
          muted: 'var(--text-muted)',
        },
      },
    },
  },
  plugins: [],
};

export default config;
