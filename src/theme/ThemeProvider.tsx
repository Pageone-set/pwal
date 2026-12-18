import { vars } from 'nativewind';
import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';
import { useColorScheme, View } from 'react-native';

import { cssVariables, palette, type ThemeMode, type ThemeName } from './tokens';

const themeVars: Record<ThemeName, ReturnType<typeof vars>> = {
  light: vars(cssVariables('light')),
  dark: vars(cssVariables('dark')),
};

interface ThemeContextValue {
  mode: ThemeMode;
  theme: ThemeName;
  colors: (typeof palette)[ThemeName];
  setMode: (mode: ThemeMode) => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

/**
 * Provides the active theme as CSS variables (for NativeWind classes) and as raw colors
 * (for APIs that need a value: StatusBar, navigation theme, SVG, charts).
 * Persisting `mode` to the settings table is wired in Phase 2.
 */
export function ThemeProvider({
  children,
  initialMode = 'system',
}: {
  children: ReactNode;
  initialMode?: ThemeMode;
}) {
  const system = useColorScheme();
  const [mode, setMode] = useState<ThemeMode>(initialMode);
  const theme: ThemeName = mode === 'system' ? (system === 'dark' ? 'dark' : 'light') : mode;

  const value = useMemo(() => ({ mode, theme, colors: palette[theme], setMode }), [mode, theme]);

  return (
    <ThemeContext.Provider value={value}>
      <View style={[{ flex: 1 }, themeVars[theme]]}>{children}</View>
    </ThemeContext.Provider>
  );
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme must be used inside <ThemeProvider>');
  return ctx;
}
