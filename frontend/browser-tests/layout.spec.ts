// Long text from a reader or a book must wrap, not stretch the page sideways: on a stretched page the leaves
// can't be tapped. On the narrowest phones, a very long title must also fold so that the leaves aren't pushed far
// down. jsdom does no layout, so this needs a real browser.
import { expect, test, type Page } from '@playwright/test'
import type { CurrentRead, Me, Session } from '../src/api'

const LONG_WORD = 'm'.repeat(200)
const LONG_NAME = 'm'.repeat(60) // the longest name signup accepts

const me: Me = { id: 1, displayName: 'Reader', email: 'reader@example.com', dailyPageGoal: 20, demo: false }

const read: CurrentRead = {
  myBookId: 1,
  status: 'READING',
  startingPage: 0,
  book: {
    title: 'A Short Title',
    authors: 'An Author',
    publishedDate: '2020-01-01',
    genre: 'Fantasy',
    format: 'Paperback',
    isbn: '9780000000000',
    asin: null,
    averageRating: 4.2,
    pageCount: 300,
  },
}

const session: Session = {
  id: 1,
  localDate: '2026-01-01',
  loggedAt: '2026-01-01T12:00:00Z',
  pagesRead: 20,
  goalPages: 20,
  pulledForward: 'The plot',
  dragged: 'Nothing',
}

type Data = { me: Me; read: CurrentRead; session: Session }

// Each case makes one field long, so the name of a failing test says which place broke
// inNote: the long text is also shown in the note that opens when its leaf is tapped
const cases: { name: string; longText: string; data: Data; inNote?: boolean }[] = [
  { name: 'reflection', longText: LONG_WORD, inNote: true, data: { me, read, session: { ...session, pulledForward: LONG_WORD } } },
  { name: 'book title', longText: LONG_WORD, data: { me, read: { ...read, book: { ...read.book, title: LONG_WORD } }, session } },
  { name: 'author line', longText: LONG_WORD, data: { me, read: { ...read, book: { ...read.book, authors: LONG_WORD } }, session } },
  { name: 'display name', longText: LONG_NAME, data: { me: { ...me, displayName: LONG_NAME }, read, session } },
]

/** Answers the API calls the page makes, so no backend is needed. */
async function cannedApi(page: Page, data: Data) {
  const answers: Record<string, unknown> = {
    '/api/auth/me': data.me,
    '/api/me/current-read': data.read,
    '/api/me/goal': { dailyPageGoal: data.me.dailyPageGoal },
    '/api/books/sessions': [data.session],
  }
  await page.route('**/*', (route) => {
    const { hostname, pathname } = new URL(route.request().url())
    if (hostname !== '127.0.0.1') return route.abort() // web fonts: don't depend on the network
    if (pathname in answers) return route.fulfill({ json: answers[pathname] })
    // `vite preview` also uses the dev proxy, so any other API call would reach a backend running on this machine
    if (pathname.startsWith('/api')) return route.abort()
    return route.continue()
  })
}

for (const width of [375, 1024]) {
  test.describe(`${width}px wide`, () => {
    test.use({ viewport: { width, height: 800 } })

    for (const { name, longText, data, inNote } of cases) {
      test(`a long ${name} does not stretch the page`, async ({ page }) => {
        await cannedApi(page, data)
        await page.goto('/')

        // The reflections appear after the last API answer, so the page is complete from here on
        await expect(page.getByRole('heading', { name: 'Reflections' })).toBeVisible()
        await expect(page.getByText(longText)).toBeVisible()

        const pageWidth = () => page.evaluate(() => document.documentElement.scrollWidth)
        expect(await pageWidth(), 'page width in px').toBeLessThanOrEqual(width)

        if (inNote) {
          await page.getByRole('button', { name: data.session.localDate }).click()
          // The Reflections list shows the same text, so look only inside the note
          await expect(page.locator('.leaf-note').getByText(longText)).toBeVisible()
          expect(await pageWidth(), 'page width in px with the note open').toBeLessThanOrEqual(width)
        }
      })
    }
  })
}

test.describe('320px wide', () => {
  test.use({ viewport: { width: 320, height: 800 } })

  test('the book card leaves out its catalog numbers, and long facts stay inside it', async ({ page }) => {
    const book = { ...read.book, isbn: '9780000000000', asin: 'B0WMWMWMWM', averageRating: 4.27, genre: 'Autobiographical historical fiction', format: LONG_WORD }
    await cannedApi(page, { me, read: { ...read, book }, session })
    await page.goto('/')
    await expect(page.getByRole('heading', { name: 'Reflections' })).toBeVisible()

    const card = page.locator('.book')
    await expect(card).toContainText(book.genre)
    for (const hidden of [book.isbn, book.asin, '4.27', 'Avg rating', 'ISBN', 'ASIN']) await expect(card).not.toContainText(hidden)

    const edge = await card.evaluate((element) => element.getBoundingClientRect().right - parseFloat(getComputedStyle(element).paddingRight))
    const textEdges = await page.locator('.facts dd').evaluateAll((values) =>
      values.map((value) => {
        const text = document.createRange()
        text.selectNodeContents(value)
        return text.getBoundingClientRect().right
      }),
    )
    expect(Math.max(...textEdges)).toBeLessThanOrEqual(edge + 0.5)
  })

  test('a very long title takes three lines until it is opened', async ({ page }) => {
    const title = 'A Very Long Title '.repeat(30).trim()
    await cannedApi(page, { me, read: { ...read, book: { ...read.book, title } }, session })
    await page.goto('/')
    await expect(page.getByRole('heading', { name: 'Reflections' })).toBeVisible()

    const titleLines = () =>
      page.locator('.book h1').evaluate((h1) => h1.clientHeight / parseFloat(getComputedStyle(h1).lineHeight))
    // Three lines plus a little padding for letter tails is about 3.1
    expect(await titleLines(), 'title height in lines, folded').toBeLessThan(3.5)

    await page.getByRole('button', { name: 'Show full title' }).click()
    await expect.poll(titleLines, { message: 'title height in lines, opened' }).toBeGreaterThan(3.5)
  })
})
