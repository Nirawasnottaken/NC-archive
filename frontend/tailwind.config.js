/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        google: {
          blue: '#1a73e8',
          hover: '#1557b0',
          darkBg: '#202124',
          darkSurface: '#292a2d',
          darkBorder: '#3c4043',
          lightBg: '#ffffff',
          lightSurface: '#f8fafd',
          lightBorder: '#dadce0',
        }
      }
    },
  },
  plugins: [],
}
