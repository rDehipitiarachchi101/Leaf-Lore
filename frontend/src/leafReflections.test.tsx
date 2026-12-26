// @vitest-environment jsdom
import { act, useState } from 'react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Session } from './api'
import { Cluster } from './Cluster'
import { LogPage } from './LogPage'
import { button, cleanup, click, fakeServer, flush, jsonResponse, render, stubMatchMedia } from './testDom'

const first: Session = {
  id: 11,
  localDate: '2026-12-01',
  loggedAt: '2026-12-01T20:00:00Z',
  pagesRead: 12,
  goalPages: 20,
  pulledForward: 'The storm at sea',
  dragged: 'The long letter',
}
const second: Session = {
  id: 12,
  localDate: '2026-12-02',
  loggedAt: '2026-12-02T20:00:00Z',
  pagesRead: 31,
  goalPages: 25,
  pulledForward: 'A door left open',
  dragged: 'Too many cousins',
}

const leaves = (page: HTMLElement) => [...page.querySelectorAll<SVGGElement>('g[role="button"]')]
const titleOf = (el: Element) => el.querySelector('title')?.textContent ?? ''

function leaf(page: HTMLElement, session: Session) {
  const found = leaves(page).find((l) => titleOf(l).startsWith(session.localDate))
  if (!found) throw new Error(`no leaf for ${session.localDate}`)
  return found
}

// The Reflections list shows the same text, so only ever look inside the note
const notes = (page: HTMLElement) => [...page.querySelectorAll('.leaf-note')].map((n) => n.textContent)
const isOpen = (el: Element) => el.getAttribute('aria-expanded') === 'true'

/** jsdom gives SVG elements no .click(), so testDom's click() can't be used on a leaf. */
function tap(el: Element) {
  act(() => {
    el.dispatchEvent(new MouseEvent('click', { bubbles: true }))
  })
}

function press(el: Element, type: 'keydown' | 'keyup', key: string, init: KeyboardEventInit = {}) {
  const event = new KeyboardEvent(type, { key, bubbles: true, cancelable: true, ...init })
  act(() => {
    el.dispatchEvent(event)
  })
  return event
}

afterEach(cleanup)

describe('Cluster', () => {
  let page: HTMLElement
  beforeEach(() => {
    page = render(<Cluster sessions={[first, second]} today="2026-12-02" />)
  })

  it('shows no reflection until a leaf is chosen', () => {
    expect(notes(page)).toEqual([])
    expect(leaves(page).map(isOpen)).toEqual([false, false])
  })

  it("shows the tapped sitting's date, pages and both reflections", () => {
    tap(leaf(page, first))

    expect(notes(page)).toEqual([
      '2026-12-01 · 12 / 20 pagesPulled forward: The storm at seaDragged: The long letter',
    ])
    expect(isOpen(leaf(page, first))).toBe(true)
    expect(isOpen(leaf(page, second))).toBe(false)
  })

  it('closes on a second tap', () => {
    tap(leaf(page, first))
    tap(leaf(page, first))

    expect(notes(page)).toEqual([])
    expect(isOpen(leaf(page, first))).toBe(false)
  })

  it('switches when another leaf is tapped', () => {
    tap(leaf(page, first))
    tap(leaf(page, second))

    expect(notes(page)).toEqual([
      '2026-12-02 · 31 / 25 pagesPulled forward: A door left openDragged: Too many cousins',
    ])
    expect(leaves(page).map(isOpen)).toEqual([false, true])
  })

  it('exposes each leaf as a named button, with one Tab stop on the newest', () => {
    const svg = page.querySelector('svg')!
    expect(svg.getAttribute('role')).toBe('group')
    expect(svg.getAttribute('aria-label')).toBe('2 reading sessions on this book')
    expect(leaves(page).map((l) => l.getAttribute('tabindex'))).toEqual(['-1', '0'])
    expect(leaves(page).map(titleOf)).toEqual(['2026-12-01: 12 of 20 pages', '2026-12-02: 31 of 25 pages'])
  })

  it('shows the reflection of the leaf that Tab reaches', () => {
    press(leaf(page, first), 'keyup', 'Tab')
    expect(notes(page)).toEqual([expect.stringContaining(first.pulledForward)])

    press(leaf(page, second), 'keyup', 'Tab')
    expect(notes(page)).toEqual([expect.stringContaining(second.pulledForward)])

    press(leaf(page, second), 'keyup', 'Tab')
    expect(notes(page)).toEqual([expect.stringContaining(second.pulledForward)])
  })

  it('walks the leaves with the arrow keys, Home and End, showing each reflection', () => {
    act(() => leaf(page, second).focus())
    for (const [key, to] of [
      ['ArrowLeft', first], ['ArrowLeft', first], ['ArrowRight', second], ['ArrowRight', second],
      ['ArrowUp', first], ['ArrowDown', second], ['Home', first], ['End', second],
    ] as const) {
      expect(press(document.activeElement!, 'keydown', key).defaultPrevented).toBe(true)
      expect(document.activeElement).toBe(leaf(page, to))
      expect(leaf(page, to).getAttribute('tabindex')).toBe('0')
      expect(leaves(page).filter((l) => l.getAttribute('tabindex') === '0')).toHaveLength(1)
      expect(notes(page)).toEqual([expect.stringContaining(to.pulledForward)])
    }
  })

  it.each(['altKey', 'ctrlKey', 'metaKey'])('leaves browser shortcuts with %s alone', (modifier) => {
    act(() => leaf(page, second).focus())
    expect(press(leaf(page, second), 'keydown', 'ArrowLeft', { [modifier]: true }).defaultPrevented).toBe(false)
    expect(document.activeElement).toBe(leaf(page, second))
  })

  it('moves the Tab stop to the tapped leaf', () => {
    tap(leaf(page, first))
    expect(leaves(page).map((l) => l.getAttribute('tabindex'))).toEqual(['0', '-1'])
  })

  it('stays open when a click focuses the leaf first', () => {
    act(() => leaf(page, first).focus())
    expect(document.activeElement).toBe(leaf(page, first))
    tap(leaf(page, first))

    expect(notes(page)).toHaveLength(1)
  })

  it.each([['Enter'], [' ']])('toggles with the "%s" key', (key) => {
    expect(press(leaf(page, first), 'keydown', key).defaultPrevented).toBe(true)
    expect(notes(page)).toHaveLength(1)

    // Holding the key down repeats keydown; that must not flicker the note
    press(leaf(page, first), 'keydown', key, { repeat: true })
    expect(notes(page)).toHaveLength(1)

    press(leaf(page, first), 'keydown', key)
    expect(notes(page)).toEqual([])
  })

  it('ignores other keys', () => {
    expect(press(leaf(page, first), 'keydown', 'a').defaultPrevented).toBe(false)
    press(leaf(page, first), 'keyup', 'a')
    expect(notes(page)).toEqual([])
  })

  it('closes on Escape, wherever the focus is', () => {
    tap(leaf(page, first))
    press(leaf(page, first), 'keydown', 'Escape')
    expect(notes(page)).toEqual([])

    tap(leaf(page, first))
    press(document.body, 'keydown', 'Escape')
    expect(notes(page)).toEqual([])

    press(document.body, 'keydown', 'Escape')
    expect(notes(page)).toEqual([])
  })
})

it('keeps the same sitting open when a new one is logged', async () => {
  function Growing() {
    const [sessions, setSessions] = useState([first])
    return (
      <>
        {/* New objects, like a re-fetch */}
        <button onClick={() => setSessions([{ ...first }, { ...second }])}>Grow</button>
        <Cluster sessions={sessions} today="2026-12-02" />
      </>
    )
  }
  const page = render(<Growing />)
  tap(leaf(page, first))
  await click(button(page, 'Grow'))

  expect(leaves(page)).toHaveLength(2)
  expect(notes(page)).toEqual([expect.stringContaining(first.pulledForward)])
})

it('reads reflections from the sessions the log page already loaded', async () => {
  stubMatchMedia()
  const server = fakeServer({
    'GET /api/me/current-read': jsonResponse(200, {
      myBookId: 1,
      status: 'READING',
      startingPage: 0,
      book: {
        title: 'A Test Book',
        authors: 'An Author',
        publishedDate: null,
        genre: null,
        format: null,
        isbn: '9780000000001',
        asin: null,
        averageRating: null,
        pageCount: 300,
      },
    }),
    'GET /api/me/goal': jsonResponse(200, { dailyPageGoal: 20 }),
    'GET /api/books/sessions': jsonResponse(200, [first, second]),
  })
  const me = { id: 1, displayName: 'Reader', email: 'reader@example.com', dailyPageGoal: 20, demo: false }
  const page = render(<LogPage me={me} onLogout={() => {}} />)
  await flush()
  const requestsBefore = server.requests.length

  tap(leaf(page, first))
  await flush()

  expect(notes(page)).toEqual([expect.stringContaining(first.pulledForward)])
  expect(server.sent('GET /api/books/sessions')).toHaveLength(1)
  expect(server.requests).toHaveLength(requestsBefore)
  expect([...page.querySelectorAll('.entries li')].map((li) => li.textContent)).toEqual([
    '2026-12-02 · 31 / 25 pagesPulled forward: A door left openDragged: Too many cousins',
    '2026-12-01 · 12 / 20 pagesPulled forward: The storm at seaDragged: The long letter',
  ])
})
