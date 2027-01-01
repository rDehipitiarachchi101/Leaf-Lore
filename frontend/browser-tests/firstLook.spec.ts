// What a visitor meets first: a login page where the demo can be entered at once, then a garden whose leaves
// come before the form and work from the keyboard. Needs a real browser for layout and for real Tab presses.
import { expect, test, type Page } from '@playwright/test'
import type { CurrentRead, Me, Session } from '../src/api'

const me: Me = { id: 1, displayName: 'Demo Reader', email: 'demo@example.com', dailyPageGoal: 20, demo: true }

const read: CurrentRead = {
  myBookId: 1,
  status: 'READING',
  startingPage: 0,
  book: {
    title: 'A Short Title', authors: 'An Author', publishedDate: '2020-01-01', genre: 'Fantasy', format: 'Paperback',
    isbn: '9780000000000', asin: null, averageRating: 4.2, pageCount: 300,
  },
}

const sessions: Session[] = ['2026-01-01', '2026-01-02', '2026-01-03'].map((localDate, i) => ({
  id: i + 1, localDate, loggedAt: `${localDate}T12:00:00Z`, pagesRead: 20, goalPages: 20,
  pulledForward: `Forward ${i + 1}`, dragged: 'Nothing',
}))

/** Answers the API: logged out until the demo is entered. */
async function open(page: Page, signupOpen = false) {
  let loggedIn = false
  await page.route('**/*', (route) => {
    const { hostname, pathname } = new URL(route.request().url())
    if (hostname !== '127.0.0.1') return route.abort() // web fonts: don't depend on the network
    if (!pathname.startsWith('/api')) return route.continue()
    if (pathname === '/api/auth/demo') loggedIn = true
    const answers: Record<string, unknown> = {
      '/api/auth/options': { signupOpen },
      '/api/auth/demo': me,
      '/api/auth/csrf': {},
      ...(loggedIn && {
        '/api/auth/me': me,
        '/api/me/current-read': read,
        '/api/me/goal': { dailyPageGoal: 20 },
        '/api/books/sessions': sessions,
      }),
    }
    return pathname in answers ? route.fulfill({ json: answers[pathname] }) : route.fulfill({ status: 401, json: {} })
  })
  await page.goto('/')
  await expect(signupOpen ? page.getByRole('tab', { name: 'Sign up' }) : page.getByText('Accounts are coming soon.')).toBeVisible()
}

const demoButton = (page: Page) => page.getByRole('button', { name: 'Wander the demo garden' })
const note = (page: Page) => page.locator('.leaf-note')

for (const [width, height] of [[390, 844], [375, 667], [1280, 800]]) {
  test(`the demo button needs no scrolling at ${width}x${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    await open(page)
    await expect(demoButton(page)).toBeInViewport({ ratio: 1 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth), 'page width in px').toBeLessThanOrEqual(width)
  })
}

for (const width of [280, 320, 390, 1280]) {
  test(`the tilted paper sheet stays clear of its neighbors at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 })
    await open(page)
    const sheet = (await page.locator('.login__cluster').boundingBox())! // the box around the tilted corners
    const tagline = (await page.locator('.tagline').boundingBox())!
    expect(sheet.y).toBeGreaterThanOrEqual(tagline.y + tagline.height)
    const button = (await demoButton(page).boundingBox())! // as wide as the column
    expect(sheet.y + sheet.height).toBeLessThanOrEqual(button.y)
    expect(sheet.x).toBeGreaterThanOrEqual(button.x)
    expect(sheet.x + sheet.width).toBeLessThanOrEqual(button.x + button.width)
  })
}

test.describe('a phone', () => {
  test.use({ viewport: { width: 320, height: 700 }, hasTouch: true, isMobile: true })

  test('the login tabs are big enough for fingers', async ({ page }) => {
    await open(page, true)
    // A narrow letter, like the real one: the fallback fonts are wider and would hide a tab that is too small
    await page.addStyleTag({ content: '.tab { font-stretch: condensed; font-family: "Arial Narrow", sans-serif; letter-spacing: -1px }' })
    for (const tab of await page.getByRole('tab').all()) {
      const { width, height } = (await tab.boundingBox())!
      expect(width).toBeGreaterThanOrEqual(44)
      expect(height).toBeGreaterThanOrEqual(44)
    }
  })
})

test('the arrow after the tap hint stays on the line of its last word', async ({ page }) => {
  await open(page)
  await demoButton(page).click()
  const hint = page.locator('.tap-hint')
  for (let width = 280; width <= 420; width += 5) {
    await page.setViewportSize({ width, height: 800 })
    const [word, arrow] = await hint.evaluate((p) => {
      const range = document.createRange()
      range.selectNodeContents(p.querySelector('span')!.firstChild!)
      return [range.getBoundingClientRect(), p.querySelector('svg')!.getBoundingClientRect()].map(({ top, bottom }) => ({ top, bottom }))
    })
    expect(arrow.top, `at ${width}px`).toBeLessThan(word.bottom)
    expect(arrow.bottom, `at ${width}px`).toBeGreaterThan(word.top)
  }
})

test('Tab goes from the demo button to the form, past the picture of leaves', async ({ page }) => {
  await open(page)
  await page.keyboard.press('Tab')
  await expect(demoButton(page)).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(page.getByRole('tab', { name: 'Log in' })).toBeFocused()
  await expect(page.locator('.login__cluster [role="button"]')).toHaveCount(8) // drawn, but never focused above
})

test('the picture of leaves is out of reach for the mouse and screen readers', async ({ page }) => {
  await open(page)
  const picture = page.locator('.login__cluster')
  await expect(picture).toHaveAttribute('aria-hidden', 'true')
  await picture.scrollIntoViewIfNeeded()
  for (const leaf of await picture.locator('[role="button"]').all()) {
    const { x, y, width, height } = (await leaf.boundingBox())!
    await page.mouse.click(x + width / 2, y + height / 2)
    expect(await page.evaluate(() => document.activeElement!.tagName)).toBe('BODY')
  }
})

for (const width of [280, 320, 390, 860]) {
  test(`the login page fits at ${width}px with text at twice the size`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 })
    await open(page, true)
    await page.addStyleTag({ content: 'html { font-size: 200% }' })
    expect(await page.evaluate(() => document.documentElement.scrollWidth), 'page width in px').toBeLessThanOrEqual(width)
  })
}

test('every leaf can be opened with the keyboard alone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await open(page)
  await page.keyboard.press('Tab')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('heading', { name: 'The cluster so far' })).toBeVisible()
  await expect(note(page)).toHaveCount(0) // nothing opens by itself

  const newest = page.getByRole('button', { name: '2026-01-03' })
  for (let i = 0; i < 5 && !(await newest.evaluate((leaf) => leaf === document.activeElement)); i++) await page.keyboard.press('Tab')
  await expect(newest).toBeFocused()
  await expect(note(page)).toContainText('Forward 3')
  await page.keyboard.press('ArrowLeft')
  await expect(note(page)).toContainText('Forward 2')
  await page.keyboard.press('Home')
  await expect(note(page)).toContainText('Forward 1')
  await page.keyboard.press('Enter')
  await expect(note(page)).toHaveCount(0)
  await page.keyboard.press('Space')
  await expect(note(page)).toContainText('Forward 1')
  await page.keyboard.press('Escape')
  await expect(note(page)).toHaveCount(0)
})
