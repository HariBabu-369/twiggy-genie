/** @type {import('tailwindcss').Config} */
module.exports = {
  darkMode: 'class',
  content: ['./src/**/*.{js,ts,jsx,tsx,mdx}'],
  theme: {
    extend: {
      colors: {
        twiggy: {
          50: '#fff4ef',
          100: '#ffe5d9',
          200: '#ffc7b0',
          500: '#fc5c24',
          600: '#e64912',
          700: '#bf3608',
        },
      },
      fontFamily: {
        sans: ['var(--font-sans)', 'Plus Jakarta Sans', 'system-ui', 'sans-serif'],
        display: ['var(--font-display)', 'Fraunces', 'Georgia', 'serif'],
      },
    },
  },
  plugins: [],
};
