// @vitest-environment jsdom
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Book, Me, Session } from './api'
import { Cluster } from './Cluster'
import { Defs } from './Defs'
import { LogPage } from './LogPage'
import { button, cleanup, click, fakeServer, flush, jsonResponse, render, stubMatchMedia } from './testDom'

const book: Book = {
  title: 'A Test Book',
  authors: 'An Author',
  publishedDate: '2020-01-01',
  genre: 'Fantasy',
  format: 'Paperback',
  isbn: '9780000000001',
  asin: 'B0TEST0001',
  averageRating: 4.2,
  pageCount: 312,
}

const sitting = (id: number, pagesRead = 1, goalPages = 20): Session => ({
  id,
  localDate: '2026-12-01',
  loggedAt: '2026-12-01T20:00:00Z',
  pagesRead,
  goalPages,
  pulledForward: `forward ${id}`,
  dragged: 'nothing',
})

async function show(changes: Partial<Book>, sessions: Session[] = [], { goal = 20, startingPage = 0 } = {}) {
  const me: Me = { id: 1, displayName: 'Reader', email: 'reader@example.com', dailyPageGoal: goal, demo: false }
  fakeServer({
    'GET /api/me/current-read': jsonResponse(200, {
      myBookId: 1, status: 'READING', startingPage, book: { ...book, ...changes },
    }),
    'GET /api/me/goal': jsonResponse(200, { dailyPageGoal: goal }),
    'GET /api/books/sessions': jsonResponse(200, sessions),
  })
  const page = render(<LogPage me={me} onLogout={() => {}} />)
  await flush()
  return page
}

const progress = (page: HTMLElement) => page.querySelector('.book__progress')!.textContent
const factNames = (page: HTMLElement) => [...page.querySelectorAll('.facts dt')].map((dt) => dt.textContent)

beforeEach(stubMatchMedia)
afterEach(cleanup)

describe('progress', () => {
  it('counts pages read once they pass the length in the catalog', async () => {
    // The starting page was not read here, so it is not counted as read
    const page = await show({}, [sitting(1, 290), sitting(2, 13)], { startingPage: 10 })
    expect(progress(page)).toBe('303 pages read · Daily goal 20 pages')
  })

  it('still says the page on the last page', async () => {
    expect(progress(await show({}, [sitting(1, 312)]))).toBe('Page 312 of 312 · Daily goal 20 pages')
  })

  it('does not say "0 pages read" when the reader started past the end', async () => {
    expect(progress(await show({}, [], { startingPage: 320 }))).toBe('Page 320 · Daily goal 20 pages')
  })

  it('leaves out an unknown length', async () => {
    expect(progress(await show({ pageCount: null }, [sitting(1, 22)]))).toBe('Page 22 · Daily goal 20 pages')
  })

  it('says "1 page"', async () => {
    const page = await show({}, [sitting(1, 1, 1)], { goal: 1 })
    expect(progress(page)).toContain('Daily goal 1 page')
    expect(progress(page)).not.toContain('1 pages')
    expect(page.querySelector('.entries .eyebrow')!.textContent).toBe('2026-12-01 · 1 / 1 page')
    expect(page.querySelector('.leaf-button title')!.textContent).toBe('2026-12-01: 1 of 1 page')
  })
})

describe('missing details', () => {
  it.each([[''], ['  ']])('names a missing author ("%s")', async (authors) => {
    expect((await show({ authors })).querySelector('.book__byline')!.textContent).toBe('Unknown author')
  })

  it('shows only the facts it has', async () => {
    expect(factNames(await show({ format: '  ', publishedDate: null }))).toEqual(['Genre'])
  })

  it('leaves the facts out when it has none', async () => {
    const page = await show({ genre: '  ', format: '', publishedDate: null })
    expect(page.querySelector('.facts')).toBeNull() // or an empty column with its line would stay
  })

  it('shows every fact of a complete book', async () => {
    expect(factNames(await show({}))).toEqual(['Genre', 'Format', 'Published'])
  })
})

describe('long titles', () => {
  // jsdom does no layout, so say what the browser would measure
  const measured = (scroll: number, client: number) => {
    vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(scroll)
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(client)
  }
  const h1 = (page: HTMLElement) => page.querySelector('h1')!

  it('folds a title that does not fit, and shows all of it on request', async () => {
    measured(800, 145)
    const page = await show({})
    expect(h1(page).className).toBe('book__title--clamped')

    await click(button(page, 'Show full title'))
    expect(h1(page).className).toBe('')

    await click(button(page, 'Show less'))
    expect(h1(page).className).toBe('book__title--clamped')
  })

  it('checks again when the window or the font changes', async () => {
    let fontsLoaded!: () => void
    Object.defineProperty(document, 'fonts', {
      configurable: true,
      value: { ready: new Promise<void>((resolve) => (fontsLoaded = resolve)) },
    })
    measured(48, 48)
    const page = await show({})
    Reflect.deleteProperty(document, 'fonts')
    expect(page.querySelector('.book button')).toBeNull()

    measured(800, 145)
    fontsLoaded()
    await flush()
    button(page, 'Show full title')

    measured(48, 48)
    act(() => void window.dispatchEvent(new Event('resize')))
    expect(page.querySelector('.book button')).toBeNull()

    measured(800, 145)
    act(() => void window.dispatchEvent(new Event('resize')))
    button(page, 'Show full title')
  })

  it('keeps "Show less" while unfolded, and the keyboard on the title if the button then goes', async () => {
    measured(800, 145)
    const page = await show({})
    await click(button(page, 'Show full title'))
    measured(48, 48) // unfolded, or on a wider window, everything fits
    act(() => void window.dispatchEvent(new Event('resize')))

    button(page, 'Show less').focus()
    await click(button(page, 'Show less'))
    expect(page.querySelector('.book button')).toBeNull()
    expect(document.activeElement).toBe(h1(page))
  })

  it.each([[48], [58]])('has no button when the title fits, even if its letters reach past the line (%i px of 48)', async (scroll) => {
    const style = document.head.appendChild(document.createElement('style'))
    style.textContent = 'h1 { line-height: 48px }'
    measured(scroll, 48)
    const page = await show({})
    style.remove()
    expect(page.querySelector('.book button')).toBeNull()
  })
})

describe('many reflections', () => {
  const shown = (page: HTMLElement) => page.querySelectorAll('.entries li').length

  it('starts with the newest ten and adds more on request', async () => {
    const page = await show({}, Array.from({ length: 35 }, (_, i) => sitting(i + 1)))
    expect(shown(page)).toBe(10)
    expect(page.querySelector('.entries li')!.textContent).toContain('forward 35')

    await click(button(page, 'Show more (25 left)'))
    expect(shown(page)).toBe(30)
    button(page, 'Show more (5 left)').focus()
    await click(button(page, 'Show more (5 left)'))
    expect(shown(page)).toBe(35)
    // The button is gone, so the keyboard moves to the first entry it revealed
    expect(document.activeElement).toBe(page.querySelectorAll('.entries li')[30])
    expect(page.textContent).not.toContain('Show more')
  })

  it('has no button for ten or fewer', async () => {
    const page = await show({}, Array.from({ length: 10 }, (_, i) => sitting(i + 1)))
    expect(shown(page)).toBe(10)
    expect(page.textContent).not.toContain('Show more')
  })
})

describe('shadows', () => {
  /** Room below a shape `size` tall inside the filter that `el` uses, in cluster units. */
  function roomBelow(page: HTMLElement, el: Element, size: number) {
    const id = el.getAttribute('filter')!.match(/#([\w-]+)/)![1]
    const filter = page.querySelector(`filter[id="${id}"]`)!
    const percent = (name: string) => parseFloat(filter.getAttribute(name)!)
    return ((percent('y') + percent('height') - 100) / 100) * size
  }
  const draw = (count: number) =>
    render(<><Defs /><Cluster sessions={Array.from({ length: count }, (_, i) => sitting(i + 1))} today="2026-12-14" /></>)

  it("leaves room for a lone knot's shadow", () => {
    const page = draw(1)
    const knot = page.querySelector('.twig__knot')!
    const diameter = 2 * Number(knot.getAttribute('r'))
    // Shadow offset 2.6, plus three blurs of 0.8
    expect(roomBelow(page, knot.parentElement!, diameter)).toBeGreaterThanOrEqual(5)
  })

  it("leaves room for the deeper shadow of today's leaf", () => {
    const page = render(<><Defs /><Cluster sessions={[sitting(1)]} today="2026-12-01" /></>)
    const lifted = page.querySelector('[filter="url(#relief-lifted)"]')!
    // The smallest leaf is about 13 across. Offset 5.2, plus three blurs of 1.6
    expect(roomBelow(page, lifted, 13)).toBeGreaterThanOrEqual(10)
  })

  it("leaves room for a short glass cord's shadow", () => {
    const rim = draw(2).querySelector('.glass-cord__rim')!
    const ys = [...rim.getAttribute('d')!.matchAll(/,(-?[\d.]+)/g)].map((m) => Number(m[1]))
    const height = Math.max(...ys) - Math.min(...ys)
    // Offset 2.2, three blurs of 0.9, and half the 2.8 stroke, which the filter's box doesn't count
    expect(roomBelow(document.body, rim.parentElement!, height)).toBeGreaterThanOrEqual(6.3)
  })
})
