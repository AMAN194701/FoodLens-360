export const themes = ['light', 'dark', 'system'] as const;
export type Theme = typeof themes[number];

export function savedPreference(key: string) {
  try { return localStorage.getItem(key); } catch { return null; }
}

export function savePreference(key: string, value: string) {
  try { localStorage.setItem(key, value); } catch { /* Still applies in this session. */ }
}

export function resolveTheme(theme: Theme, prefersDark: boolean) {
  return theme === 'system' ? (prefersDark ? 'dark' : 'light') : theme;
}
