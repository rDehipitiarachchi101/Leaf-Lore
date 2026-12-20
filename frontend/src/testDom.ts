// Small helpers for component tests: render with React's act(), drive inputs like a user, fake the server.
// Not a test file itself (no .test. in the name), so vitest doesn't collect it.
import type { ReactNode } from 'react'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { vi } from 'vitest'

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
// Tells React these tests wrap updates in act(), so it doesn't warn about them
globalThis.IS_REACT_ACT_ENVIRONMENT = true

let root: Root | null = null
let container: HTMLElement | null = null

export function render(ui: ReactNode): HTMLElement {
  container = document.body.appendChild(document.createElement('div'))
  const r = createRoot(container)
  act(() => r.render(ui))
  root = r
  return container
}

/** Unmount and remove what render() made, so no component lives on into the next test. */
export function cleanup() {
  if (root) act(() => root!.unmount())
  container?.remove()
  root = null
  container = null
}

/** Type into an input or textarea. React tracks the value itself, so set it through the native setter. */
export async function fill(el: HTMLInputElement | HTMLTextAreaElement, value: string) {
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
  await act(async () => {
    Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(el, value)
    el.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

export async function click(el: HTMLElement) {
  await act(async () => el.click())
}

/** Let pending fetches and the state updates after them finish (a macrotask runs after all queued promises). */
export async function flush() {
  await act(() => new Promise((resolve) => setTimeout(resolve, 0)))
}

/** The input or textarea inside the <label> whose text starts with `text`. */
export function byLabel(within: HTMLElement, text: string) {
  const label = [...within.querySelectorAll('label')].find((l) => l.textContent!.trim().startsWith(text))
  const field = label?.querySelector<HTMLInputElement | HTMLTextAreaElement>('input, textarea')
  if (!field) throw new Error(`no field labelled "${text}"`)
  return field
}

/** A button by its exact text. Tabs are buttons too, so they are left out here: use tab() for them. */
export function button(within: HTMLElement, name: string) {
  const found = [...within.querySelectorAll<HTMLButtonElement>('button:not([role="tab"])')].find(
    (b) => b.textContent!.trim() === name,
  )
  if (!found) throw new Error(`no button "${name}"`)
  return found
}

export function tab(within: HTMLElement, name: string) {
  return [...within.querySelectorAll<HTMLButtonElement>('[role="tab"]')].find((b) => b.textContent!.trim() === name)
}

export function alertText(within: HTMLElement) {
  return within.querySelector('[role="alert"]')?.textContent ?? null
}

/** jsdom has no matchMedia, and ThemePicker asks it about the OS theme. */
export function stubMatchMedia() {
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }))
}

export type Deferred<T> = { promise: Promise<T>; resolve: (value: T) => void }

/** A promise the test resolves when it chooses, to look at the page while a request is in flight. */
export function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((r) => (resolve = r))
  return { promise, resolve }
}

export function jsonResponse(status: number, body: unknown, statusText = '') {
  return new Response(JSON.stringify(body), { status, statusText, headers: { 'Content-Type': 'application/json' } })
}

/** A Response body can be read once, so a route hit more than once needs a function. */
type Route = Response | (() => Response) | Deferred<Response>

/**
 * Stub fetch with routes keyed by "METHOD /path" (query string ignored) and record every request.
 * A request with no route rejects with "unexpected fetch: ...", so a missing stub can't pass silently.
 */
export function fakeServer(routes: Record<string, Route>) {
  const requests: { method: string; url: string; body: unknown }[] = []
  const keyOf = (method: string, url: string) => `${method} ${url.split('?')[0]}`

  vi.stubGlobal('fetch', async (input: string, init: RequestInit = {}) => {
    const method = (init.method ?? 'GET').toUpperCase()
    requests.push({ method, url: input, body: typeof init.body === 'string' ? JSON.parse(init.body) : undefined })
    const route = routes[keyOf(method, input)]
    if (!route) throw new Error(`unexpected fetch: ${keyOf(method, input)}`)
    if (route instanceof Response) return route
    if (typeof route === 'function') return route()
    return route.promise
  })

  return {
    requests,
    /** The recorded requests for one route, e.g. sent('POST /api/auth/login'). */
    sent: (key: string) => requests.filter((r) => keyOf(r.method, r.url) === key),
  }
}
