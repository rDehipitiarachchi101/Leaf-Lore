/// <reference types="node" />
// @vitest-environment jsdom
import { createServer, type Server, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { CurrentRead, Me, Session } from './api'
import App from './App'
import { alertText, button, byLabel, cleanup, click, fill, flush, render, stubMatchMedia } from './testDom'

// A real HTTP server that can go quiet, so the browser side of a hung request is the real thing.
// Only the clock is replaced: the test decides when the time is up.

const ME = 'GET /api/auth/me'
const OPTIONS = 'GET /api/auth/options'
const CSRF = 'GET /api/auth/csrf'
const LOGIN = 'POST /api/auth/login'
const LOGOUT = 'POST /api/auth/logout'
const READ = 'GET /api/me/current-read'
const GOAL = 'GET /api/me/goal'
const SESSIONS = 'GET /api/books/sessions'
const SAVE = 'POST /api/me/current-read/sessions'

const CANT_REACH = "Can't reach the server"

const reader: Me = { id: 7, displayName: 'Ada', email: 'ada@example.com', dailyPageGoal: 20, demo: false }

const currentRead: CurrentRead = {
  myBookId: 3,
  status: 'READING',
  startingPage: 10,
  book: {
    title: 'The Overstory',
    authors: 'Richard Powers',
    publishedDate: '2018',
    genre: 'Fiction',
    format: 'Paperback',
    isbn: '9780000000001',
    asin: null,
    averageRating: 4.2,
    pageCount: 300,
  },
}

const stored: Session = {
  id: 1,
  localDate: '2026-12-14',
  loggedAt: '2026-12-14T12:00:00Z',
  pagesRead: 12,
  goalPages: 20,
  pulledForward: 'quiet morning',
  dragged: 'phone',
}

type Answer = (res: ServerResponse) => void

const json = (body: unknown, status = 200): Answer => (res) => {
  res.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify(body))
}
const noContent: Answer = (res) => {
  res.writeHead(204).end()
}
const never: Answer = () => {}
/** The headers and the start of the JSON arrive, the rest doesn't. */
const stalls: Answer = (res) => {
  res.writeHead(200, { 'Content-Type': 'application/json' }).write('{"id": 7,')
}

let server: Server
let routes: Record<string, Answer>
let received: string[] // requests that reached the server, as "METHOD /path"
let headersArrived: string[] // requests whose response headers reached the page
let limits: { ms: number; controller: AbortController }[]

const countOf = (list: string[], key: string) => list.filter((k) => k === key).length

beforeEach(async () => {
  routes = {
    [ME]: json(reader),
    [READ]: json(currentRead),
    [GOAL]: json({ dailyPageGoal: 20 }),
    [SESSIONS]: json([]),
    [OPTIONS]: json({ signupOpen: true }),
    [CSRF]: noContent,
  }
  received = []
  headersArrived = []
  limits = []

  const keyOf = (method: string, url: string) => `${method} ${url.split('?')[0]}`
  server = createServer((req, res) => {
    const key = keyOf(req.method!, req.url!)
    received.push(key)
    const answer = routes[key] ?? json({ detail: `no route for ${key}` }, 500)
    answer(res)
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))

  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  const realFetch = globalThis.fetch
  vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
    const res = await realFetch(base + url, init)
    headersArrived.push(keyOf(init.method ?? 'GET', url))
    return res
  })
  vi.spyOn(AbortSignal, 'timeout').mockImplementation((ms) => {
    const controller = new AbortController()
    limits.push({ ms, controller })
    return controller.signal
  })

  stubMatchMedia()
  localStorage.clear()
  document.cookie = 'XSRF-TOKEN=tok' // so a POST doesn't fetch a token first
})

afterEach(async () => {
  cleanup()
  server.closeAllConnections()
  await new Promise((resolve) => server.close(resolve))
})

const clearCsrfCookie = () => {
  document.cookie = 'XSRF-TOKEN=; expires=Thu, 01 Jan 1970 00:00:00 GMT'
}

/** Poll until `ready`, and fail by name if it never is, so a missing time limit is a clear failure and not a hang. */
async function waitUntil(what: string, ready: () => boolean) {
  const giveUpAt = Date.now() + 2000
  while (!ready()) {
    if (Date.now() > giveUpAt) throw new Error(`never happened: ${what}`)
    await act(() => new Promise((resolve) => setTimeout(resolve, 5)))
  }
  await flush()
}

const serverGets = (key: string, times = 1) =>
  waitUntil(`the server gets ${key} (${times}x)`, () => countOf(received, key) >= times)

const headersOf = (key: string) => waitUntil(`headers for ${key}`, () => countOf(headersArrived, key) >= 1)

const pageShows = (page: HTMLElement, text: string) =>
  waitUntil(`the page shows "${text}"`, () => page.textContent!.includes(text))

/** End the wait of every request still open, as the browser does when the limit is reached. */
async function timeUp() {
  await act(async () => {
    for (const { controller } of limits) controller.abort(new DOMException('The operation timed out.', 'TimeoutError'))
  })
}

async function openGarden() {
  const page = render(<App />)
  await pageShows(page, 'The Overstory')
  return page
}

describe('opening the app', () => {
  it.each([
    ['never answers', never, () => serverGets(ME)],
    ['stops halfway through its answer', stalls, () => headersOf(ME)],
  ])("says it can't reach a server that %s, and trying again works", async (_, answer, untilStuck) => {
    routes[ME] = answer
    const page = render(<App />)
    await untilStuck()
    expect(page.textContent).toContain('Loading…')

    await timeUp()
    await pageShows(page, CANT_REACH)
    expect(alertText(page)).toBe(CANT_REACH)

    routes[ME] = json(reader)
    await click(button(page, 'Try again'))
    await pageShows(page, 'The Overstory')
    expect(alertText(page)).toBeNull()
  })

  it.each([
    ['current read', READ, json(currentRead)],
    ['sessions', SESSIONS, json([stored])],
  ])('waits for the %s, then offers another try', async (_, route, answer) => {
    routes[SESSIONS] = json([stored])
    routes[route] = never
    const page = render(<App />)
    await serverGets(route)
    expect(page.textContent).toContain('Loading…')
    expect(page.textContent).not.toContain('No leaves yet') // we don't know that yet

    await timeUp()
    await pageShows(page, CANT_REACH)
    expect(alertText(page)).toBe(CANT_REACH)
    expect(button(page, 'Log out').disabled).toBe(false)

    routes[route] = answer
    await click(button(page, 'Try again'))
    await pageShows(page, 'The Overstory')
    expect(page.textContent).toContain('quiet morning')
    expect(alertText(page)).toBeNull()
  })
})

describe('logging out', () => {
  const LOGOUT_FAILED = "Couldn't log out. Please try again."

  it('shows an error when no answer comes, and works on a second press', async () => {
    routes[LOGOUT] = never
    const page = await openGarden()
    await fill(byLabel(page, 'What dragged?'), 'my phone')
    await click(button(page, 'Log out'))
    await serverGets(LOGOUT)
    expect(button(page, 'Log out').disabled).toBe(true)

    await timeUp()
    await pageShows(page, LOGOUT_FAILED)
    expect(button(page, 'Log out').disabled).toBe(false)
    expect(page.textContent).toContain('The Overstory')
    expect(byLabel(page, 'What dragged?').value).toBe('my phone')

    routes[LOGOUT] = noContent
    await click(button(page, 'Log out'))
    await pageShows(page, 'Email')
    expect(countOf(received, LOGOUT)).toBe(2)
  })

  it('gives up on the CSRF token too, without sending the logout', async () => {
    clearCsrfCookie()
    routes[CSRF] = never
    const page = await openGarden()
    await click(button(page, 'Log out'))
    await serverGets(CSRF)

    await timeUp()
    await pageShows(page, LOGOUT_FAILED)
    expect(button(page, 'Log out').disabled).toBe(false)
    expect(countOf(received, LOGOUT)).toBe(0)
  })
})

describe('saving a sitting', () => {
  const typed = (page: HTMLElement) =>
    ['Pages read this sitting', 'What pulled you forward?', 'What dragged?'].map((label) => byLabel(page, label).value)

  async function saveSitting(page: HTMLElement) {
    await fill(byLabel(page, 'Pages read this sitting'), '12')
    await fill(byLabel(page, 'What pulled you forward?'), 'quiet morning')
    await fill(byLabel(page, 'What dragged?'), 'phone')
    await click(button(page, 'Grow a leaf'))
  }

  it('says it may already be saved when no answer comes, and never resends it', async () => {
    routes[SAVE] = never
    const page = await openGarden()
    await saveSitting(page)
    await serverGets(SAVE)
    expect(button(page, 'Growing…').disabled).toBe(true)

    await timeUp()
    await waitUntil('an error', () => alertText(page) !== null)
    expect(alertText(page)).toContain('this sitting may already be saved')
    expect(typed(page)).toEqual(['12', 'quiet morning', 'phone'])
    expect(button(page, 'Grow a leaf').disabled).toBe(false)

    await act(() => new Promise((resolve) => setTimeout(resolve, 50))) // time for a resend to reach the server
    expect(countOf(received, SAVE)).toBe(1)
  })

  it('says the sitting is saved when only reading the list back gets no answer', async () => {
    routes[SAVE] = json(stored, 201)
    const page = await openGarden()
    routes[SESSIONS] = never
    await saveSitting(page)
    await serverGets(SESSIONS, 2)

    await timeUp()
    await waitUntil('an error', () => alertText(page) !== null)
    expect(alertText(page)).toBe("Your sitting is saved, but the page couldn't show it. Reload to see it.")
    expect(typed(page)).toEqual(['', '', ''])
    expect(button(page, 'Grow a leaf').disabled).toBe(false)
    expect(countOf(received, SAVE)).toBe(1)
  })
})

describe('logging in', () => {
  it.each([
    ['never answers', never, () => serverGets(LOGIN)],
    ['stops halfway through its answer', stalls, () => headersOf(LOGIN)],
  ])('shows a readable error when the server %s', async (_, answer, untilStuck) => {
    routes[ME] = json({ detail: 'not logged in' }, 401)
    routes[LOGIN] = answer
    const page = render(<App />)
    await pageShows(page, 'Email')
    await fill(byLabel(page, 'Email'), 'ada@example.com')
    await fill(byLabel(page, 'Password'), 'a long password')
    await click(button(page, 'Log in'))
    await untilStuck()
    expect(button(page, 'Log in').disabled).toBe(true)

    await timeUp()
    await waitUntil('an error', () => alertText(page) !== null)
    expect(alertText(page)).toBe("Can't reach the server. Try again in a moment.")
    expect(button(page, 'Log in').disabled).toBe(false)
  })
})

it('gives each call one limit of 15 seconds, shared with the CSRF token it may need first', async () => {
  clearCsrfCookie()
  routes[LOGOUT] = never
  const page = await openGarden()
  await click(button(page, 'Log out'))
  await serverGets(LOGOUT)

  expect([...received].sort()).toEqual([CSRF, ME, SESSIONS, READ, GOAL, LOGOUT].sort())
  expect(limits.map((l) => l.ms)).toEqual([15_000, 15_000, 15_000, 15_000, 15_000]) // not six: the token shares one
})
