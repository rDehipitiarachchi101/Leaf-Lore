// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { applyThemeChoice, onSystemThemeChange, readThemeChoice, saveThemeChoice } from './theme'

const KEY = 'leaflore-theme'

/** jsdom has no matchMedia, so stand in a fake that reports the given OS preference. */
function stubSystemTheme(prefersDark: boolean) {
  const query = { matches: prefersDark, addEventListener: vi.fn(), removeEventListener: vi.fn() }
  const matchMedia = vi.fn(() => query)
  vi.stubGlobal('matchMedia', matchMedia)
  return { query, matchMedia }
}

function blockStorage(method: 'getItem' | 'setItem' | 'removeItem') {
  vi.spyOn(Storage.prototype, method).mockImplementation(() => {
    throw new DOMException('blocked', 'SecurityError')
  })
}

beforeEach(() => {
  localStorage.clear()
  delete document.documentElement.dataset.theme
})

describe('readThemeChoice', () => {
  it('defaults to system when nothing is stored', () => {
    expect(readThemeChoice()).toBe('system')
  })

  it('returns a stored light or dark choice', () => {
    localStorage.setItem(KEY, 'light')
    expect(readThemeChoice()).toBe('light')
    localStorage.setItem(KEY, 'dark')
    expect(readThemeChoice()).toBe('dark')
  })

  it('ignores values it does not recognise', () => {
    for (const bad of ['purple', '', 'DARK']) {
      localStorage.setItem(KEY, bad)
      expect(readThemeChoice()).toBe('system')
    }
  })

  it('falls back to system when storage is blocked', () => {
    blockStorage('getItem')
    expect(() => readThemeChoice()).not.toThrow()
    expect(readThemeChoice()).toBe('system')
  })
})

describe('saveThemeChoice', () => {
  it('stores light and dark so they read back the same', () => {
    saveThemeChoice('dark')
    expect(localStorage.getItem(KEY)).toBe('dark')
    expect(readThemeChoice()).toBe('dark')
    saveThemeChoice('light')
    expect(localStorage.getItem(KEY)).toBe('light')
    expect(readThemeChoice()).toBe('light')
  })

  it('removes the stored value for system', () => {
    localStorage.setItem(KEY, 'dark')
    saveThemeChoice('system')
    expect(localStorage.getItem(KEY)).toBeNull()
  })

  it('does not throw when storage is blocked', () => {
    blockStorage('setItem')
    blockStorage('removeItem')
    expect(() => saveThemeChoice('dark')).not.toThrow()
    expect(() => saveThemeChoice('system')).not.toThrow()
  })
})

describe('applyThemeChoice', () => {
  it('uses an explicit choice whatever the OS prefers', () => {
    stubSystemTheme(true)
    applyThemeChoice('light')
    expect(document.documentElement.dataset.theme).toBe('light')
    stubSystemTheme(false)
    applyThemeChoice('dark')
    expect(document.documentElement.dataset.theme).toBe('dark')
  })

  it('follows the OS for system', () => {
    const { matchMedia } = stubSystemTheme(true)
    applyThemeChoice('system')
    expect(document.documentElement.dataset.theme).toBe('dark')
    expect(matchMedia).toHaveBeenCalledWith('(prefers-color-scheme: dark)')

    stubSystemTheme(false)
    applyThemeChoice('system')
    expect(document.documentElement.dataset.theme).toBe('light')
  })
})

describe('onSystemThemeChange', () => {
  it('listens for changes and the returned function stops listening', () => {
    const { query } = stubSystemTheme(false)
    const listener = () => {}
    const stop = onSystemThemeChange(listener)
    expect(query.addEventListener).toHaveBeenCalledWith('change', listener)
    expect(query.removeEventListener).not.toHaveBeenCalled()
    stop()
    expect(query.removeEventListener).toHaveBeenCalledWith('change', listener)
  })
})
