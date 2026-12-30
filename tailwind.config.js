/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        // Official Waffle & Whisk Brand Tokens
        'waffle-yellow': '#FFC52F',
        'honey-orange': '#FFAA32',
        'caramel-brown': '#854412',
        'vanilla-cream': '#FFF9EF',
        'dark-chocolate': '#302219',
        'milk-white': '#FFFFFF',
        // Supporting Pastels
        'pistachio-green': '#D9EBD4',
        'strawberry-pink': '#FFDCD8',
        'blueberry-lavender': '#E7DDF8',
        'ice-blue': '#DDEBF8',
        // Semantic Scales
        waffle: {
          50: '#FFFDF4',
          100: '#FFF6D6',
          200: '#FFE89E',
          300: '#FFD866',
          400: '#FFC52F',
          500: '#FFAA32',
          600: '#D98212',
          700: '#A85B0D',
          800: '#854412',
          900: '#5C2D0A',
        },
        chocolate: {
          50: '#FAF6F2',
          100: '#F2EAE1',
          200: '#E2D3C3',
          300: '#CBB49E',
          400: '#84674F',
          500: '#73543D',
          600: '#5C4331',
          700: '#453224',
          800: '#302219',
          900: '#211610',
        },
        vanilla: {
          50: '#FFFFFF',
          100: '#FFF9EF',
          200: '#F8EFE0',
          300: '#EDE0CA',
          400: '#DECDB0',
        },
        // Keep legacy aliases so existing components never break
        choco: {
          50: '#FAF6F2',
          100: '#F2EAE1',
          200: '#E2D3C3',
          300: '#CBB49E',
          400: '#84674F',
          500: '#73543D',
          600: '#5C4331',
          700: '#453224',
          800: '#302219',
          900: '#211610',
        },
        cream: {
          50: '#FFFFFF',
          100: '#FFF8E9',
          200: '#F8EED9',
          300: '#EDE0C8',
          400: '#DECDB0',
        },
      },
      fontFamily: {
        display: ['"Bricolage Grotesque"', '"Plus Jakarta Sans"', 'sans-serif'],
        sans: ['"Plus Jakarta Sans"', 'system-ui', '-apple-system', 'sans-serif'],
      },
      borderRadius: {
        'card-lg': '22px',
        'card-sm': '14px',
        'btn': '12px',
      },
      boxShadow: {
        'soft': '0 2px 10px -2px rgba(48, 34, 25, 0.06), 0 1px 3px -1px rgba(48, 34, 25, 0.04)',
        'soft-lg': '0 10px 24px -6px rgba(48, 34, 25, 0.10), 0 4px 8px -2px rgba(48, 34, 25, 0.04)',
        'waffle': '0 6px 16px -3px rgba(255, 170, 50, 0.35)',
        'elevate': '0 12px 28px -8px rgba(48, 34, 25, 0.12)',
      },
    },
  },
  plugins: [],
};
