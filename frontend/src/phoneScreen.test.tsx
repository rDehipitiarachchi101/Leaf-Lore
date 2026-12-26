// @vitest-environment jsdom
// The notch, the browser bar and the keypad only exist on a real phone, so these tests check what we ask it for.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import html from '../index.html?raw'
import css from './index.css?raw'
import { LoginPage } from './LoginPage'
import { byLabel, cleanup, click, fakeServer, flush, jsonResponse, render, stubMatchMedia, tab } from './testDom'
import { ThemePicker } from './ThemePicker'
import { applyThemeChoice, BAR_COLOR } from './theme'

const page = () => new DOMParser().parseFromString(html, 'text/html')
const barColor = () => document.querySelector('meta[name="theme-color"]')!.getAttribute('content')

describe('the browser bar', () => {
  beforeEach(() => {
    localStorage.clear()
    document.head.innerHTML = page().querySelector('meta[name="theme-color"]')!.outerHTML
  })
  afterEach(() => {
    document.head.innerHTML = ''
  })

  const system = (dark: boolean) => vi.stubGlobal('matchMedia', () => ({ matches: dark }))
  /** Runs the script in index.html that sets the theme before the first paint. */
  const firstPaint = () => new Function(page().querySelector('head script:not([src])')!.textContent!)()

  it("uses each theme's page color", () => {
    const grounds = [...css.matchAll(/--ground: (#\w+);/g)].map((m) => m[1])
    expect(grounds).toEqual([BAR_COLOR.light, BAR_COLOR.dark])
  })

  it.each([
    ['nothing', false, null, 'light'],
    ['nothing', true, null, 'dark'],
    ['light', true, 'light', 'light'],
    ['dark', false, 'dark', 'dark'],
  ] as const)('is right before the first paint with %s picked (system dark: %s)', (_, dark, stored, theme) => {
    system(dark)
    if (stored) localStorage.setItem('leaflore-theme', stored)
    firstPaint()
    expect(document.documentElement.dataset.theme).toBe(theme)
    expect(barColor()).toBe(BAR_COLOR[theme])
  })

  it('follows the theme picker, whatever the system prefers', () => {
    system(false)
    applyThemeChoice('dark')
    expect(barColor()).toBe(BAR_COLOR.dark)
    applyThemeChoice('system')
    expect(barColor()).toBe(BAR_COLOR.light)
  })
})

it('keeps the browser bar right when the system theme changes', () => {
  document.head.innerHTML = '<meta name="theme-color" content="">'
  localStorage.clear()
  const media = { matches: false, onChange: () => {} }
  vi.stubGlobal('matchMedia', () => ({
    get matches() {
      return media.matches
    },
    addEventListener: (_: string, listener: () => void) => (media.onChange = listener),
    removeEventListener: () => {},
  }))
  render(<ThemePicker />)
  expect(barColor()).toBe(BAR_COLOR.light)
  media.matches = true
  media.onChange()
  expect(barColor()).toBe(BAR_COLOR.dark)
  cleanup()
  document.head.innerHTML = ''
})

describe('the screen', () => {
  it('reaches the edges, and pinch zoom still works', () => {
    const viewport = page().querySelector('meta[name="viewport"]')!.getAttribute('content')!
    expect(viewport).toContain('viewport-fit=cover')
    expect(viewport).not.toMatch(/user-scalable|maximum-scale/)
  })

  it.each(['.page', '.login'])('keeps %s clear of the notch and the home bar', (selector) => {
    const rule = css.match(new RegExp(`\\n\\${selector} \\{([^}]*)\\}`))![1]
    const padding = rule.match(/padding:([^;]*);/)![1]
    for (const side of ['top', 'bottom']) expect(padding).toContain(` + env(safe-area-inset-${side}, 0px))`)
    // Without a notch the sides keep their 24px
    for (const side of ['right', 'left']) expect(padding).toContain(`max(24px, env(safe-area-inset-${side}, 0px))`)
  })

  it('does not squeeze the login form when a notch widens its sides', () => {
    expect(css).toMatch(/\n\.login \{[^}]*max-width: calc\(372px \+ max\(24px, env\([^;]*right[^;]*\+ max\(24px, env\([^;]*left/)
  })

  it('is measured with the address bar showing', () => {
    expect(css).toMatch(/\nbody \{[^}]*min-height: 100svh/)
    const login = css.match(/\n\.login \{([^}]*)\}/)![1]
    expect(login).toContain('14svh')
  })
})

it('asks for the number keypad for the daily goal', async () => {
  stubMatchMedia()
  fakeServer({ 'GET /api/auth/options': jsonResponse(200, { signupOpen: true }) })
  const login = render(<LoginPage onLoggedIn={() => {}} />)
  await flush()
  await click(tab(login, 'Sign up')!)
  expect(byLabel(login, 'Daily goal').getAttribute('inputmode')).toBe('numeric')
  cleanup()
})
