// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { CurrentRead, Me, Session } from './api'
import { LogPage } from './LogPage'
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

const me: Me = { id: 7, displayName: 'Ada', email: 'ada@example.com', dailyPageGoal: 20, demo: false }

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

/** The three routes the page loads from, with sessions answered in order (the last answer repeats). */
function loadRoutes(...sessionAnswers: Session[][]) {
  let n = 0
  return {
    'GET /api/me/current-read': () => jsonResponse(200, currentRead),
    'GET /api/me/goal': () => jsonResponse(200, { dailyPageGoal: 20 }),
    'GET /api/books/sessions': () => jsonResponse(200, sessionAnswers[Math.min(n++, sessionAnswers.length - 1)]),
  }
}

function clearAllCookies() {
  for (const cookie of document.cookie.split(';')) {
    const name = cookie.split('=')[0].trim()
    if (name) document.cookie = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 GMT`
  }
}

beforeEach(() => {
  // Pin "today" so the logged date can't change at midnight; only Date is faked, timers stay real
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 11, 14, 12))
  stubMatchMedia()
  localStorage.clear()
  clearAllCookies()
  document.cookie = 'XSRF-TOKEN=tok'
})

afterEach(() => {
  cleanup()
  clearAllCookies()
  vi.useRealTimers()
})

async function renderPage(props: { me?: Me; onLogout?: () => void } = {}) {
  const page = render(<LogPage me={props.me ?? me} onLogout={props.onLogout ?? (() => {})} />)
  await flush()
  return page
}

const pages = (page: HTMLElement) => byLabel(page, 'Pages read this sitting')
const pulled = (page: HTMLElement) => byLabel(page, 'What pulled you forward?')
const dragged = (page: HTMLElement) => byLabel(page, 'What dragged?')

async function fillForm(page: HTMLElement, pagesRead: string) {
  await fill(pages(page), pagesRead)
  await fill(pulled(page), 'quiet morning')
  await fill(dragged(page), 'phone')
}

describe('loading', () => {
  it('shows the current read, the goal and an empty cluster', async () => {
    const server = fakeServer(loadRoutes([]))
    const page = await renderPage()

    expect(page.querySelector('h1')!.textContent).toBe('The Overstory')
    expect(page.textContent).toContain('Page 10 of 300 · Daily goal 20 pages')
    expect(page.textContent).toContain('No leaves yet.')
    expect(server.sent('GET /api/books/sessions').map((r) => r.url)).toEqual(['/api/books/sessions?isbn=9780000000001'])
  })

  it('invites the reader to plant a book when there is no current read', async () => {
    fakeServer({
      'GET /api/me/current-read': jsonResponse(404, { detail: 'No current read' }),
      'GET /api/me/goal': jsonResponse(200, { dailyPageGoal: 20 }),
    })
    const page = await renderPage()

    expect(page.textContent).toContain('Plant your first book')
    expect(alertText(page)).toBeNull()
  })

  it('shows other load errors', async () => {
    fakeServer({
      'GET /api/me/current-read': jsonResponse(500, { detail: 'boom' }),
      'GET /api/me/goal': jsonResponse(200, { dailyPageGoal: 20 }),
    })
    const page = await renderPage()

    expect(alertText(page)).toBe("Couldn't load: boom")
    expect(page.textContent).not.toContain('Plant your first book')
  })
})

describe('the log form', () => {
  it('has the limits the server expects', async () => {
    fakeServer(loadRoutes([]))
    const page = await renderPage()

    const input = pages(page) as HTMLInputElement
    expect(input.required).toBe(true)
    expect(input.min).toBe('1')
    expect(input.max).toBe('2000')
    expect(input.getAttribute('inputmode')).toBe('numeric') // the digits-only keypad on a phone
    for (const area of [pulled(page), dragged(page)]) {
      expect(area.required).toBe(true)
      // jsdom never reports tooLong, so check the limit itself
      expect(area.maxLength).toBe(2000)
    }
  })

  it('does not submit when empty or out of range', async () => {
    const server = fakeServer(loadRoutes([]))
    const page = await renderPage()

    await click(button(page, 'Grow a leaf'))
    expect(server.sent('POST /api/me/current-read/sessions')).toHaveLength(0)

    for (const value of ['0', '2001']) {
      await fillForm(page, value)
      await click(button(page, 'Grow a leaf'))
      expect(server.sent('POST /api/me/current-read/sessions')).toHaveLength(0)
    }
  })

  it('does not submit with one reflection missing', async () => {
    const server = fakeServer(loadRoutes([]))
    const page = await renderPage()

    await fill(pages(page), '12')
    await fill(pulled(page), 'quiet morning')
    await click(button(page, 'Grow a leaf'))
    expect(server.sent('POST /api/me/current-read/sessions')).toHaveLength(0)

    await fill(pulled(page), '')
    await fill(dragged(page), 'phone')
    await click(button(page, 'Grow a leaf'))
    expect(server.sent('POST /api/me/current-read/sessions')).toHaveLength(0)
  })

  it('saves the sitting, re-reads the sessions and clears the form', async () => {
    const server = fakeServer({
      ...loadRoutes([], [stored]),
      'POST /api/me/current-read/sessions': jsonResponse(201, stored),
    })
    const page = await renderPage()

    await fillForm(page, '12')
    await click(button(page, 'Grow a leaf'))
    await flush()

    const posts = server.sent('POST /api/me/current-read/sessions')
    expect(posts).toHaveLength(1)
    expect(posts[0].body).toStrictEqual({
      pagesRead: 12,
      localDate: '2026-12-14',
      pulledForward: 'quiet morning',
      dragged: 'phone',
    })
    expect(server.sent('GET /api/books/sessions')).toHaveLength(2)

    const entry = page.querySelector('.entries li')!.textContent
    expect(entry).toContain('2026-12-14 · 12 / 20 pages')
    expect(entry).toContain('Pulled forward: quiet morning')
    expect(entry).toContain('Dragged: phone')
    expect(page.textContent).toContain('Page 22 of 300')
    expect(page.querySelector('svg[aria-label="1 reading session on this book"]')).not.toBeNull()
    expect([pages(page).value, pulled(page).value, dragged(page).value]).toEqual(['', '', ''])
  })

  it('shows a busy button while saving', async () => {
    const pending = deferred<Response>()
    const server = fakeServer({ ...loadRoutes([], [stored]), 'POST /api/me/current-read/sessions': pending })
    const page = await renderPage()

    await fillForm(page, '12')
    await click(button(page, 'Grow a leaf'))

    expect(button(page, 'Growing…').disabled).toBe(true)
    await click(button(page, 'Growing…'))
    expect(server.sent('POST /api/me/current-read/sessions')).toHaveLength(1)

    pending.resolve(jsonResponse(201, stored))
    await flush()

    expect(button(page, 'Grow a leaf').disabled).toBe(false)
  })

  it('shows a server error and keeps what the reader typed', async () => {
    const server = fakeServer({
      ...loadRoutes([]),
      'POST /api/me/current-read/sessions': jsonResponse(400, { detail: 'Pages read must be positive' }),
    })
    const page = await renderPage()

    await fillForm(page, '12')
    await click(button(page, 'Grow a leaf'))
    await flush()

    expect(alertText(page)).toBe('Pages read must be positive')
    expect([pages(page).value, pulled(page).value, dragged(page).value]).toEqual(['12', 'quiet morning', 'phone'])
    expect(button(page, 'Grow a leaf').disabled).toBe(false)
    expect(server.sent('GET /api/books/sessions')).toHaveLength(1)
  })
})

describe('top bar', () => {
  // main has no read-only demo mode (the demo user can log like anyone), only this label
  it('marks the demo user', async () => {
    fakeServer(loadRoutes([]))
    const page = await renderPage({ me: { ...me, demo: true } })
    expect(page.querySelector('.topbar__who')!.textContent).toContain('Ada · demo')
  })

  it('shows no demo label for a normal user', async () => {
    fakeServer(loadRoutes([]))
    const page = await renderPage()
    expect(page.querySelector('.topbar__who')!.textContent).toContain('Ada')
    expect(page.textContent).not.toContain('· demo')
  })

  it('logs out', async () => {
    fakeServer(loadRoutes([]))
    const onLogout = vi.fn()
    const page = await renderPage({ onLogout })

    await click(button(page, 'Log out'))

    expect(onLogout).toHaveBeenCalledTimes(1)
  })
})

describe('the cluster card', () => {
  const HINT = 'Tap a leaf to reread that sitting.'

  it("comes before today's leaf, says what a tap does and opens nothing by itself", async () => {
    fakeServer(loadRoutes([stored]))
    const page = render(<LogPage me={me} onLogout={() => {}} />)
    await flush()

    expect([...page.querySelectorAll('.garden h2')].map((h) => h.textContent)).toEqual(['The cluster so far', "Today's leaf"])
    expect(page.textContent).toContain(HINT)
    expect(page.querySelector('.leaf-note')).toBeNull()
  })

  it('does not mention tapping before there is a leaf', async () => {
    fakeServer(loadRoutes([]))
    const page = render(<LogPage me={me} onLogout={() => {}} />)
    await flush()

    expect(page.textContent).toContain('No leaves yet.')
    expect(page.textContent).not.toContain(HINT)
  })
})
