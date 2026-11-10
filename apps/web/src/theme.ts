/** The theme itself is applied by /theme.js (loaded in <head>, before the first paint); this is only its handle. */
export type ThemeMode = 'auto' | 'light' | 'dark';

interface ThemeApi {
  get(): ThemeMode;
  set(mode: ThemeMode): void;
}

const api = (): ThemeApi | undefined => (window as unknown as { ChronomancerTheme?: ThemeApi }).ChronomancerTheme;

/** One click moves to the next one. */
export const THEME_ORDER: readonly ThemeMode[] = ['auto', 'light', 'dark'];

export const getTheme = (): ThemeMode => api()?.get() ?? 'auto';
export const setTheme = (mode: ThemeMode): void => api()?.set(mode);
export const nextTheme = (mode: ThemeMode): ThemeMode => THEME_ORDER[(THEME_ORDER.indexOf(mode) + 1) % THEME_ORDER.length]!;
