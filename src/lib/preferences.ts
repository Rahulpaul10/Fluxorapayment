import { useSyncExternalStore } from 'react'

/** Remembered on this device only. Nothing here is sent anywhere. */
const AUTO_RECONNECT_KEY = 'fluxora:auto-reconnect:v1'
const listeners = new Set<() => void>()

/** Reconnect the last used wallet when the app opens. On by default. */
export function readAutoReconnect(): boolean {
  try {
    return localStorage.getItem(AUTO_RECONNECT_KEY) !== '0'
  } catch {
    return true
  }
}

export function setAutoReconnect(on: boolean) {
  try {
    localStorage.setItem(AUTO_RECONNECT_KEY, on ? '1' : '0')
  } catch {
    // storage blocked: the choice cannot be remembered
  }
  listeners.forEach((l) => l())
}

const subscribe = (cb: () => void) => {
  listeners.add(cb)
  return () => listeners.delete(cb)
}

export const useAutoReconnect = (): boolean => useSyncExternalStore(subscribe, readAutoReconnect, () => true)

/** Keys this app writes that hold what you did here (not the theme or wallet-connection choice). */
const DATA_PREFIX = 'fluxora:'
// The Arc <-> Sui transfer record is kept: it is how an unfinished transfer (USDC already burned) is resumed.
const KEEP = new Set(['fluxora:theme', 'fluxora:sidebar:v1', 'fluxora:bridge-sui:v1', AUTO_RECONNECT_KEY])

/** Removes saved activity, payment records, address book and cached feeds from this browser. Returns how many entries went. */
export function clearSavedData(): number {
  let removed = 0
  try {
    const keys: string[] = []
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i)
      if (k && k.startsWith(DATA_PREFIX) && !KEEP.has(k)) keys.push(k)
    }
    for (const k of keys) {
      localStorage.removeItem(k)
      removed++
    }
    sessionStorage.clear()
  } catch {
    // storage blocked: nothing was saved to begin with
  }
  return removed
}
