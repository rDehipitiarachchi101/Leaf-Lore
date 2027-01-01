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
const SAVE = 'POST /api/me/current-read/sessions'
const DEMO = 'POST /api/auth/demo'

const DEMO_BUTTON = 'Wander the demo garden' // its label while signup is closed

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

// What the proxy sends: no JSON detail and, over HTTP/2, no status text either
const proxyError = (status: number) => () => new Response(null, { status })
const appError = (status: number) => () => jsonResponse(status, { detail: 'boom' })

/** Everything a logged-in reader's page asks for. The fake reads this on every request, so a test can swap a route. */
function gardenRoutes(): Routes {
  return {
    [ME]: () => jsonResponse(200, reader),
    [READ]: () => jsonResponse(200, currentRead),
    'GET /api/me/goal': () => jsonResponse(200, { dailyPageGoal: 20 }),
    'GET /api/books/sessions': () => jsonResponse(200, []),
  }
}

async function renderApp() {
  const page = render(<App />)
  await flush()
  return page
}

async function saveSitting(page: HTMLElement) {
  await fill(byLabel(page, 'Pages read this sitting'), '12')
  await fill(byLabel(page, 'What pulled you forward?'), 'quiet morning')
  await fill(byLabel(page, 'What dragged?'), 'phone')
  await click(button(page, 'Grow a leaf'))
  await flush()
}

beforeEach(() => {
  stubMatchMedia()
  localStorage.clear()
  document.cookie = 'XSRF-TOKEN=tok' // so a POST doesn't fetch a token first
})

afterEach(cleanup)

// fakeServer rejects a request that has no route, which looks like no answer. So every test also counts the
// requests, or a wrong path here would pass.
describe.each([502, 504])('a %i from the proxy counts as no answer', (status) => {
  it('offers another try when the garden cannot load', async () => {
    const routes = { ...gardenRoutes(), [READ]: proxyError(status) }
    const server = fakeServer(routes)
    const page = await renderApp()
    expect(alertText(page)).toBe("Can't reach the server")
    expect(server.sent(READ)).toHaveLength(1)

    routes[READ] = () => jsonResponse(200, currentRead)
    await click(button(page, 'Try again'))
    await flush()
    expect(page.textContent).toContain('The Overstory')
    expect(alertText(page)).toBeNull()
    expect(server.sent(READ)).toHaveLength(2)
  })

  it('shows a readable error under the demo button', async () => {
    const server = fakeServer({
      [ME]: () => jsonResponse(401, { detail: 'not logged in' }),
      'GET /api/auth/options': () => jsonResponse(200, { signupOpen: false }),
      [DEMO]: proxyError(status),
    })
    const page = await renderApp()
    await click(button(page, DEMO_BUTTON))
    await flush()

    expect(alertText(page)).toBe("Can't reach the server. Try again in a moment.")
    expect(button(page, DEMO_BUTTON).disabled).toBe(false)
    expect(server.sent(DEMO)).toHaveLength(1)
  })

  it('warns that a sitting may already be saved, keeps what was typed and never resends it', async () => {
    const server = fakeServer({ ...gardenRoutes(), [SAVE]: proxyError(status) })
    const page = await renderApp()
    await saveSitting(page)

    expect(alertText(page)).toContain('this sitting may already be saved')
    expect(byLabel(page, 'Pages read this sitting').value).toBe('12')
    expect(byLabel(page, 'What pulled you forward?').value).toBe('quiet morning')
    expect(byLabel(page, 'What dragged?').value).toBe('phone')
    expect(button(page, 'Grow a leaf').disabled).toBe(false)
    expect(server.sent(SAVE)).toHaveLength(1)
  })
})

describe.each([500, 503])("a %i is the app's own answer, so its message is shown", (status) => {
  it('when a save fails', async () => {
    const server = fakeServer({ ...gardenRoutes(), [SAVE]: appError(status) })
    const page = await renderApp()
    await saveSitting(page)

    expect(alertText(page)).toBe('boom')
    expect(server.sent(SAVE)).toHaveLength(1)
  })

  it('when the garden cannot load', async () => {
    const server = fakeServer({ ...gardenRoutes(), [READ]: appError(status) })
    const page = await renderApp()

    expect(alertText(page)).toBe("Couldn't load: boom")
    expect(() => button(page, 'Try again')).toThrow()
    expect(server.sent(READ)).toHaveLength(1)
  })
})
