import type { Config } from 'tailwindcss';

const config: Config = {
  content: ['./app/**/*.{js,ts,jsx,tsx,mdx}', './lib/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        ink: '#120d24',
        'ink-2': '#1a1433',
        panel: '#221a40',
        cream: '#fff1dc',
        muted: '#b9aed2',
        sun: '#ffc845',
        coral: '#ff4f8b',
        line: 'rgba(255, 241, 220, 0.12)',
      },
      fontFamily: {
        display: ['Unbounded Variable', 'system-ui', 'sans-serif'],
        sans: ['Onest Variable', 'system-ui', 'sans-serif'],
      },
    },
  },
  plugins: [],
};

export default config;
