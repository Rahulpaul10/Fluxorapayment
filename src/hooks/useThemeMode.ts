import { useCallback, useSyncExternalStore } from 'react'

export type ThemeMode = 'dark' | 'light'
const KEY = 'fluxora:theme'

/** The mode index.html already applied before first paint. */
const current = (): ThemeMode => (document.documentElement.dataset.mode === 'light' ? 'light' : 'dark')

/** Every component showing the theme (the top bar switch, Settings) follows the same attribute. */
const subscribe = (cb: () => void) => {
  const observer = new MutationObserver(cb)
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-mode'] })
  return () => observer.disconnect()
}

function apply(next: ThemeMode) {
  document.documentElement.dataset.mode = next
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', next === 'light' ? '#eaeef6' : '#070B1F')
  try {
    localStorage.setItem(KEY, next)
  } catch {
    /* storage blocked: the choice still applies for this visit */
  }
}

/** Light or dark, remembered on this device. The attribute change repaints through CSS variables only: no React re-render of the pages. */
export function useThemeMode() {
  const mode = useSyncExternalStore(subscribe, current, (): ThemeMode => 'dark')
  const setMode = useCallback((next: ThemeMode) => apply(next), [])
  const toggle = useCallback(() => apply(current() === 'light' ? 'dark' : 'light'), [])
  return { mode, toggle, setMode }
}
