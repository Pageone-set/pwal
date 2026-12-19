/**
 * Colors map to CSS variables set by src/theme/ThemeProvider.tsx (values in src/theme/tokens.ts).
 * Never add hex colors here or in components: add a token in tokens.ts instead.
 * @type {import('tailwindcss').Config}
 */
const tokens = [
  'canvas',
  'surface',
  'subtle',
  'line',
  'ink',
  'ink-2',
  'ink-3',
  'ink-disabled',
  'primary',
  'on-primary',
  'accent',
  'link',
  'hero',
  'on-hero',
  'income',
  'income-bg',
  'expense',
  'expense-bg',
  'transfer',
  'transfer-bg',
  'pending',
  'pending-bg',
  'danger',
  'success',
  'focus',
];

const colors = Object.fromEntries(tokens.map((t) => [t, `rgb(var(--c-${t}) / <alpha-value>)`]));

module.exports = {
  content: ['./src/**/*.{js,jsx,ts,tsx}'],
  presets: [require('nativewind/preset')],
  theme: {
    extend: {
      colors,
      borderRadius: { sm: '8px', md: '12px', lg: '16px', xl: '24px' },
      fontFamily: {
        regular: ['PlusJakartaSans_400Regular'],
        medium: ['PlusJakartaSans_500Medium'],
        semibold: ['PlusJakartaSans_600SemiBold'],
        bold: ['PlusJakartaSans_700Bold'],
        extrabold: ['PlusJakartaSans_800ExtraBold'],
      },
      fontSize: {
        display: ['32px', { lineHeight: '38px', letterSpacing: '-0.96px' }],
        title: ['22px', { lineHeight: '28px', letterSpacing: '-0.44px' }],
        metric: ['20px', { lineHeight: '26px', letterSpacing: '-0.2px' }],
        heading: ['16px', { lineHeight: '22px' }],
        body: ['14px', { lineHeight: '20px' }],
        caption: ['12px', { lineHeight: '16px' }],
        overline: ['11px', { lineHeight: '14px', letterSpacing: '0.66px' }],
      },
      // Layout spacing (see `layout` in src/theme/tokens.ts and docs/04-rules.md §Spacing).
      spacing: { gutter: '20px', 'tab-end': '128px', 'stack-end': '48px' },
      minHeight: { touch: '48px' },
      minWidth: { touch: '48px' },
    },
  },
  plugins: [],
};
