// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { CurrentRead, Me } from './api'
import { LogPage } from './LogPage'
import { button, byLabel, cleanup, click, deferred, fakeServer, flush, jsonResponse, render, stubMatchMedia } from './testDom'

const visitor: Me = { id: 1, displayName: 'Guest', email: 'guest@example.com', dailyPageGoal: 20, demo: true }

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

const pageRoutes = {
  'GET /api/me/current-read': () => jsonResponse(200, currentRead),
  'GET /api/me/goal': () => jsonResponse(200, { dailyPageGoal: 20 }),
  'GET /api/books/sessions': () => jsonResponse(200, []),
}

const OPTIONS = 'GET /api/auth/options'
const SENTENCE = 'Sign up to grow a garden of your own.'
const BUTTON = 'Log out and make your own garden'

beforeEach(stubMatchMedia)
afterEach(cleanup)

async function renderPage(me: Me = visitor, onLogout: () => void = () => {}) {
  const page = render(<LogPage me={me} onLogout={onLogout} />)
  await flush()
  return page
}

function expectNoInvitation(page: HTMLElement) {
  expect(page.textContent).toContain('look-only')
  expect(page.textContent).not.toMatch(/sign up|account|your own/i)
  expect(() => button(page, BUTTON)).toThrow()
  expect(button(page, 'Log out')).toBeTruthy() // the top bar's way out stays
}

it('invites demo visitors to sign up when signup is open', async () => {
  fakeServer({ ...pageRoutes, [OPTIONS]: jsonResponse(200, { signupOpen: true }) })
  const onLogout = vi.fn()
  const page = await renderPage(visitor, onLogout)

  expect(page.textContent).toContain(SENTENCE)
  await click(button(page, BUTTON))
  expect(onLogout).toHaveBeenCalledTimes(1)
})

it('does not invite them when signup is closed', async () => {
  const server = fakeServer({ ...pageRoutes, [OPTIONS]: jsonResponse(200, { signupOpen: false }) })
  const page = await renderPage()

  expect(server.sent(OPTIONS)).toHaveLength(1)
  expectNoInvitation(page)
})

it('does not invite them until the server has answered', async () => {
  const answer = deferred<Response>()
  const server = fakeServer({ ...pageRoutes, [OPTIONS]: answer })
  const page = await renderPage()

  expect(server.sent(OPTIONS)).toHaveLength(1)
  expectNoInvitation(page)

  answer.resolve(jsonResponse(200, { signupOpen: true }))
  await flush()
  expect(page.textContent).toContain(SENTENCE)
  expect(button(page, BUTTON)).toBeTruthy()
})

it.each([
  ['the server answers with an error', { [OPTIONS]: () => jsonResponse(500, { detail: 'boom' }) }],
  ['the request never gets through', {}], // fakeServer rejects a request that has no route
])('does not invite them when %s', async (_, optionsRoute) => {
  const server = fakeServer({ ...pageRoutes, ...optionsRoute })
  const page = await renderPage()

  expect(server.sent(OPTIONS)).toHaveLength(1)
  expectNoInvitation(page)
  expect(page.querySelector('[role="alert"]')).toBeNull()
})

it('gives other readers the log form and does not ask about signup', async () => {
  const server = fakeServer(pageRoutes)
  const page = await renderPage({ ...visitor, demo: false })

  expect(byLabel(page, 'Pages read this sitting')).toBeTruthy()
  expect(page.textContent).not.toContain('look-only')
  expect(server.sent(OPTIONS)).toHaveLength(0)
})
