// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { CurrentRead, Me } from './api'
import App from './App'
import {
  alertText,
  button,
  byLabel,
  cleanup,
  click,
  deferred,
  fakeServer,
  fill,
  flush,
  jsonResponse,
  render,
  stubMatchMedia,
} from './testDom'

type Routes = Parameters<typeof fakeServer>[0]

const ME = 'GET /api/auth/me'
const READ = 'GET /api/me/current-read'
const LOGOUT = 'POST /api/auth/logout'
const LOGOUT_FAILED = "Couldn't log out. Please try again."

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

const noContent = () => new Response(null, { status: 204 })
const failWith = (status: number) => () => jsonResponse(status, { detail: 'boom' })
const noNetwork = () => {
  throw new TypeError('Failed to fetch')
}

/** Everything a logged-in reader's page asks for. The fake reads this on every request, so a test can swap a route. */
function gardenRoutes(me: Me = reader): Routes {
  return {
    [ME]: () => jsonResponse(200, me),
    [READ]: () => jsonResponse(200, currentRead),
    'GET /api/me/goal': () => jsonResponse(200, { dailyPageGoal: 20 }),
    'GET /api/books/sessions': () => jsonResponse(200, []),
    'GET /api/auth/options': () => jsonResponse(200, { signupOpen: true }),
  }
}

async function renderApp() {
  const page = render(<App />)
  await flush()
  return page
}

function expectLoginPage(page: HTMLElement) {
  expect(byLabel(page, 'Email')).toBeTruthy()
  expect(alertText(page)).toBeNull()
}

const expectNoLoginPage = (page: HTMLElement) => expect(() => byLabel(page, 'Email')).toThrow()

beforeEach(() => {
  stubMatchMedia()
  localStorage.clear()
  document.cookie = 'XSRF-TOKEN=tok' // so a POST doesn't fetch a token first
})

afterEach(cleanup)

// fakeServer rejects a request that has no route, which looks like no network. So the tests that expect a failure
// also count the requests, or a wrong path here would pass them.
describe('checking the session when the app opens', () => {
  it('shows the login page when the server says logged out', async () => {
    fakeServer({ ...gardenRoutes(), [ME]: failWith(401) })
    expectLoginPage(await renderApp())
  })

  it.each([
    ['the server answers 503', failWith(503)],
    ['there is no network', noNetwork],
  ])("says the server can't be reached when %s", async (_, answer) => {
    const server = fakeServer({ ...gardenRoutes(), [ME]: answer })
    const page = await renderApp()

    expect(alertText(page)).toBe("Can't reach the server")
    expectNoLoginPage(page)
    expect(server.sent(ME)).toHaveLength(1)
  })

  it('opens the garden when trying again works', async () => {
    const routes: Routes = { ...gardenRoutes(), [ME]: failWith(503) }
    const server = fakeServer(routes)
    const page = await renderApp()

    routes[ME] = () => jsonResponse(200, reader)
    await click(button(page, 'Try again'))
    await flush()

    expect(page.textContent).toContain('The Overstory')
    expect(alertText(page)).toBeNull()
    expect(server.sent(ME)).toHaveLength(2)
  })

  it('shows the login page when trying again finds the reader logged out', async () => {
    const routes: Routes = { ...gardenRoutes(), [ME]: failWith(503) }
    fakeServer(routes)
    const page = await renderApp()

    routes[ME] = failWith(401)
    await click(button(page, 'Try again'))
    await flush()

    expectLoginPage(page)
  })

  it('shows it is trying, then offers another try when that fails too', async () => {
    const routes: Routes = { ...gardenRoutes(), [ME]: failWith(503) }
    const server = fakeServer(routes)
    const page = await renderApp()

    const answer = deferred<Response>()
    routes[ME] = answer
    await click(button(page, 'Try again'))
    expect(page.textContent).toContain('Loading…')
    expect(alertText(page)).toBeNull()
    expect(() => button(page, 'Try again')).toThrow()

    answer.resolve(jsonResponse(503, { detail: 'boom' }))
    await flush()
    expect(alertText(page)).toBe("Can't reach the server")
    expect(button(page, 'Try again').disabled).toBe(false)
    expect(server.sent(ME)).toHaveLength(2)
  })

  it('still shows the login page when a later request says the session is over', async () => {
    const server = fakeServer({ ...gardenRoutes(), [READ]: failWith(401) })
    const page = await renderApp()

    expect(server.sent(READ)).toHaveLength(1)
    expectLoginPage(page)
  })
})

describe('logging out', () => {
  it('shows the login page once the server has logged the reader out', async () => {
    const server = fakeServer({ ...gardenRoutes(), [LOGOUT]: noContent })
    const page = await renderApp()
    await click(button(page, 'Log out'))
    await flush()

    expectLoginPage(page)
    expect(server.sent(LOGOUT)).toHaveLength(1)
  })

  it.each([
    ['the server answers 502', failWith(502)],
    ['there is no network', noNetwork],
  ])('keeps the garden and the typed reflection, and shows an error, when %s', async (_, answer) => {
    const server = fakeServer({ ...gardenRoutes(), [LOGOUT]: answer })
    const page = await renderApp()
    await fill(byLabel(page, 'What dragged?'), 'my phone')
    await click(button(page, 'Log out'))
    await flush()

    expect(server.sent(LOGOUT)).toHaveLength(1)
    expectNoLoginPage(page)
    expect(alertText(page)).toBe(LOGOUT_FAILED)
    expect(page.textContent).toContain('The Overstory')
    expect(byLabel(page, 'What dragged?').value).toBe('my phone')
    expect(button(page, 'Log out').disabled).toBe(false)
  })

  it('logs out on a second press after the first one failed', async () => {
    const routes: Routes = { ...gardenRoutes(), [LOGOUT]: failWith(502) }
    const server = fakeServer(routes)
    const page = await renderApp()
    await click(button(page, 'Log out'))
    await flush()
    expect(alertText(page)).toBe(LOGOUT_FAILED)

    routes[LOGOUT] = noContent
    await click(button(page, 'Log out'))
    await flush()
    expectLoginPage(page)
    expect(server.sent(LOGOUT)).toHaveLength(2)
  })

  it('counts a 401 as logged out', async () => {
    const server = fakeServer({ ...gardenRoutes(), [LOGOUT]: failWith(401) })
    const page = await renderApp()
    await click(button(page, 'Log out'))
    await flush()

    expect(server.sent(LOGOUT)).toHaveLength(1)
    expectLoginPage(page)
  })

  it('ignores a second press while the first is still being answered', async () => {
    const answer = deferred<Response>()
    const server = fakeServer({ ...gardenRoutes(), [LOGOUT]: answer })
    const page = await renderApp()
    await click(button(page, 'Log out'))
    expect(button(page, 'Log out').disabled).toBe(true)

    await click(button(page, 'Log out'))
    expect(server.sent(LOGOUT)).toHaveLength(1)

    answer.resolve(noContent())
    await flush()
    expectLoginPage(page)
  })

  it('shows a demo visitor the error beside the button they pressed, not in the top bar', async () => {
    const server = fakeServer({ ...gardenRoutes({ ...reader, demo: true }), [LOGOUT]: failWith(502) })
    const page = await renderApp()
    const pressed = button(page, 'Log out and make your own garden')
    await click(pressed)
    await flush()

    expect(server.sent(LOGOUT)).toHaveLength(1)
    const alerts = page.querySelectorAll('[role="alert"]')
    expect(alerts).toHaveLength(1)
    expect(alerts[0].textContent).toBe(LOGOUT_FAILED)
    expect(alerts[0].closest('.log')).toBe(pressed.closest('.log'))
  })
})
