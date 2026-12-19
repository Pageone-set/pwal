/**
 * pwal design tokens — the ONLY place design values live.
 *
 * Colors are defined per theme and exposed to NativeWind as CSS variables
 * (`--c-<token>` as "R G B" triplets) by <ThemeProvider>. Components use semantic
 * Tailwind classes (`bg-surface`, `text-ink-2`, `text-income`), never hex values.
 *
 * Every text/background pair below was checked against WCAG 2.1 AA (see docs/00-design-critique.md).
 */

export const COLOR_TOKENS = [
  // surfaces
  'canvas',
  'surface',
  'subtle',
  'line',
  // text
  'ink',
  'ink-2',
  'ink-3',
  'ink-disabled',
  // brand & actions
  'primary',
  'on-primary',
  'accent',
  'link',
  'hero',
  'on-hero',
  // finance semantics
  'income',
  'income-bg',
  'expense',
  'expense-bg',
  'transfer',
  'transfer-bg',
  'pending',
  'pending-bg',
  // feedback
  'danger',
  'success',
  'focus',
] as const;
export type ColorToken = (typeof COLOR_TOKENS)[number];

export type ThemeName = 'light' | 'dark';
export type ThemeMode = ThemeName | 'system';

export const palette: Record<ThemeName, Record<ColorToken, string>> = {
  // Palette v2 "Paper & Coral" — from the user's references (Paper/Stone/Coral/Black + industrial charcoal).
  light: {
    canvas: '#F6F4F1', //     Paper
    surface: '#FFFFFF',
    subtle: '#E4DED2', //     Stone: tracks, chips, expense tiles
    line: '#E4DED2',
    ink: '#2C2C2C', //        charcoal, 12.7 on paper
    'ink-2': '#5E5850', //    6.4 on paper, 5.3 on stone
    'ink-3': '#736D64', //    5.1 on surface / 4.7 on paper (not on stone: 3.8)
    'ink-disabled': '#B5B5B5', // placeholder/disabled only
    primary: '#141414', //    black buttons, active tab
    'on-primary': '#F6F4F1', // 16.8
    accent: '#F95C4B', //     Coral: FAB, scan, logo dot, highlights. Text on it is BLACK (6.7); never white (3.2)
    link: '#B8321F', //       coral-ink for text: 6.0 on surface, 5.4 on paper
    hero: '#141414',
    'on-hero': '#F6F4F1',
    // Semantics follow the brief's hues (Emerald / Rose / Amber / Indigo), darkened for AA text.
    // The brief's raw hexes (#10B981 2.5, #EF4444 3.8, #F59E0B 2.1) fail 4.5:1 as text on white.
    income: '#047857', //     emerald-700: 5.5 surface / 5.0 paper / 5.2 on income-bg
    'income-bg': '#ECFDF5',
    expense: '#BE123C', //    rose-700: 6.3 surface / 5.7 paper / 5.7 on expense-bg
    'expense-bg': '#FFF1F2',
    transfer: '#B45309', //   amber-700: 5.0 surface / 4.6 paper / 4.8 on transfer-bg
    'transfer-bg': '#FFFBEB',
    pending: '#4338CA', //    indigo-700 (staging/inbox): 7.9 surface / 7.1 on pending-bg
    'pending-bg': '#EEF2FF',
    danger: '#A8201A', //     over budget, delete, errors: 7.3 / 6.1 on danger tint
    success: '#047857',
    focus: '#F95C4B',
  },
  dark: {
    canvas: '#121211',
    surface: '#1C1B19',
    subtle: '#2A2825',
    line: '#3A3733',
    ink: '#F6F4F1',
    'ink-2': '#B5B5B5', //    8.4
    'ink-3': '#8C877F', //    4.8
    'ink-disabled': '#5C5852',
    primary: '#F95C4B', //    coral buttons in dark, black label 5.8
    'on-primary': '#141414',
    accent: '#F95C4B',
    link: '#FF8A7A', //       8.2
    hero: '#242320', //       needs a `line` border: 1.2 vs canvas
    'on-hero': '#F6F4F1',
    income: '#34D399', //     9.0 surface / 8.0 on income-bg
    'income-bg': '#0F2A20',
    expense: '#FB7185', //    6.4 / 6.0
    'expense-bg': '#3A1520',
    transfer: '#FBBF24', //   10.3 / 8.3
    'transfer-bg': '#3A2A0E',
    pending: '#A5B4FC', //    8.6 / 7.5
    'pending-bg': '#232445',
    danger: '#FF6B6B',
    success: '#34D399',
    focus: '#F95C4B',
  },
};

/** Brand constants (logo, splash, adaptive icon). Not theme-dependent. */
export const brand = {
  paper: '#F6F4F1',
  stone: '#E4DED2',
  coral: '#F95C4B',
  black: '#141414',
  charcoal: '#2C2C2C',
  gray: '#B5B5B5',
} as const;

export const radius = { sm: 8, md: 12, lg: 16, xl: 24, full: 9999 } as const;

/** 4pt grid. */
export const space = {
  0: 0,
  1: 4,
  2: 8,
  3: 12,
  4: 16,
  5: 20,
  6: 24,
  8: 32,
  10: 40,
  12: 48,
} as const;

/**
 * Layout rhythm on the 4-pt grid. Tailwind names: px-gutter, pb-tab-end, pb-stack-end.
 * gutter = screen side margin (same as Sheet), section = between titled sections (mt-6),
 * block = between cards in a section (gap-3), inline = icon↔text / chips / button rows (gap-2),
 * tight = title↔subtitle (mt-1), cardPad = card padding (p-4; hero p-5),
 * field = form label top margin (mt-5, mb-2), cta = primary button after the last field (mt-6).
 */
export const layout = {
  gutter: 20,
  section: 24,
  block: 12,
  inline: 8,
  tight: 4,
  cardPad: 16,
  heroPad: 20,
  field: 20,
  cta: 24,
  tabEnd: 128,
  stackEnd: 48,
} as const;

export const fontFamily = {
  regular: 'PlusJakartaSans_400Regular',
  medium: 'PlusJakartaSans_500Medium',
  semibold: 'PlusJakartaSans_600SemiBold',
  bold: 'PlusJakartaSans_700Bold',
  extrabold: 'PlusJakartaSans_800ExtraBold',
} as const;

/**
 * Type scale (px = dp). `tabular` variants MUST be used for every amount.
 * Minimum 11 (overline, uppercase bold) / 12 for everything else.
 */
export const typeScale = {
  display: { size: 32, line: 38, weight: 'bold', tracking: -0.96, tabular: true }, // hero balance
  title: { size: 22, line: 28, weight: 'bold', tracking: -0.44, tabular: false }, // screen title
  metric: { size: 20, line: 26, weight: 'bold', tracking: -0.2, tabular: true }, // bento value
  heading: { size: 16, line: 22, weight: 'semibold', tracking: 0, tabular: false }, // section
  body: { size: 14, line: 20, weight: 'medium', tracking: 0, tabular: false },
  amount: { size: 14, line: 20, weight: 'semibold', tracking: 0, tabular: true }, // list amount
  caption: { size: 12, line: 16, weight: 'medium', tracking: 0, tabular: false },
  overline: { size: 11, line: 14, weight: 'bold', tracking: 0.66, tabular: false }, // UPPERCASE
} as const;
export type TypeVariant = keyof typeof typeScale;

export const iconSize = { sm: 16, md: 20, lg: 24 } as const;

/** Android minimum touch target. */
export const minTouch = 48;

/** Motion tokens (docs/06-brand-guidelines.md §6c). Durations in ms; easings as cubic-bezier points. */
export const motion = { fast: 100, base: 180, slow: 280, emphasis: 600 } as const;
export const easing = {
  standard: [0.2, 0, 0, 1],
  decelerate: [0, 0, 0, 1],
  accelerate: [0.3, 0, 1, 1],
  spring: [0.34, 1.56, 0.64, 1],
} as const;

export const elevation = {
  card: {
    shadowColor: '#141414',
    shadowOpacity: 0.06,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 4 },
    elevation: 2,
  },
  fab: {
    shadowColor: '#F95C4B',
    shadowOpacity: 0.35,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 8 },
    elevation: 8,
  },
} as const;

// ─── CSS variable bridge ────────────────────────────────────────────────────

const hexToTriplet = (hex: string): string => {
  const n = Number.parseInt(hex.slice(1), 16);
  return `${(n >> 16) & 255} ${(n >> 8) & 255} ${n & 255}`;
};

/** `{ '--c-canvas': '244 246 249', ... }` for NativeWind `vars()`. */
export function cssVariables(theme: ThemeName): Record<`--c-${ColorToken}`, string> {
  const out = {} as Record<`--c-${ColorToken}`, string>;
  for (const token of COLOR_TOKENS) out[`--c-${token}`] = hexToTriplet(palette[theme][token]);
  return out;
}
