/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        brand: {
          50: '#f3f6fb',
          100: '#e3ebf6',
          200: '#c5d5eb',
          300: '#9ab5d8',
          400: '#658cc0',
          500: '#3f6aa3',
          600: '#274d82',
          700: '#16325c',
          800: '#102647',
          900: '#0b1b33',
        },
        cream: {
          50: '#fdfbf7',
          100: '#faf7f0',
          200: '#f4eee1',
          300: '#e7dec9',
          400: '#d6c7a8',
        },
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'BlinkMacSystemFont', 'Segoe UI', 'Roboto', 'sans-serif'],
      },
    },
  },
  plugins: [],
};
