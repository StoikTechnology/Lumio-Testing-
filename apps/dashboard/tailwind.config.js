/** @type {import('tailwindcss').Config} */
export default {
  darkMode: ['class'],
  content: ['./src/**/*.{js,jsx,ts,tsx,mdx}'],
  theme: {
    extend: {
      colors: {
        lumio: {
          navy: '#0A0F2C',
          violet: '#6548E8',
          blue: '#3868FF',
          mist: '#F8FAFC',
        },
      },
    },
  },
  plugins: [],
};
