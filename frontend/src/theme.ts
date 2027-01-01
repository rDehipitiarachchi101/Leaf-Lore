/**
 * Theme choice is per device: stored in this browser only, never sent to the server.
 * The page always carries data-theme="light" | "dark"; "system" is resolved from the OS setting.
 * index.html runs the same resolution inline before first paint, so there's no flash of the wrong theme.
 */
export type ThemeChoice = 'system' | 'light' | 'dark'

/** The phone browser's bar matches the top of the page: --ground in index.css, and the same two in index.html. */
export const BAR_COLOR = { light: '#f1eadb', dark: '#0d1916' }

const STORAGE_KEY = 'leaflore-theme'
const darkQuery = () => window.matchMedia('(prefers-color-scheme: dark)')

export function readThemeChoice(): ThemeChoice {
  try {
    const stored = localStorage.getItem(STORAGE_KEY)
    if (stored === 'light' || stored === 'dark') return stored
  } catch {
    // Storage can be blocked (private windows, strict settings); fall back to the system theme
  }
  return 'system'
}

export function saveThemeChoice(choice: ThemeChoice) {
  try {
    if (choice === 'system') localStorage.removeItem(STORAGE_KEY)
    else localStorage.setItem(STORAGE_KEY, choice)
  } catch {
    // Not saved, but still applied for this visit
  }
}

export function applyThemeChoice(choice: ThemeChoice) {
  const dark = choice === 'dark' || (choice === 'system' && darkQuery().matches)
  const theme = dark ? 'dark' : 'light'
  document.documentElement.dataset.theme = theme
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', BAR_COLOR[theme])
}

/** Re-apply when the OS setting flips (only matters while the choice is "system"). */
export function onSystemThemeChange(listener: () => void): () => void {
  const query = darkQuery()
  query.addEventListener('change', listener)
  return () => query.removeEventListener('change', listener)
}
