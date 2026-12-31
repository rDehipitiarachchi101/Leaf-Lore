// The top bar must stay small on a narrow phone: two rows, with "Log out" beside the wordmark.
import { expect, test, type Page } from '@playwright/test'
import type { Me } from '../src/api'

const reader: Me = { id: 1, displayName: 'Demo Reader', email: 'reader@example.com', dailyPageGoal: 20, demo: false }

/** No current read is the smallest page that has the top bar. */
async function open(page: Page, me: Me) {
  await page.route('**/*', (route) => {
    const { hostname, pathname } = new URL(route.request().url())
    if (hostname !== '127.0.0.1') return route.abort() // web fonts: don't depend on the network
    if (pathname === '/api/auth/me') return route.fulfill({ json: me })
    if (pathname === '/api/me/goal') return route.fulfill({ json: { dailyPageGoal: 20 } })
    if (pathname === '/api/me/current-read') return route.fulfill({ status: 404, json: { detail: 'No current read' } })
    if (pathname.startsWith('/api')) return route.abort()
    return route.continue()
  })
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Plant your first book' })).toBeVisible()
}

const parts = (page: Page) => ({
  logo: page.locator('.topbar .foil-text'),
  themes: page.locator('.topbar .theme-picker'),
  name: page.locator('.topbar').getByText('Demo Reader'),
  logOut: page.getByRole('button', { name: 'Log out' }),
})

/** The parts of the top bar grouped into rows: parts whose heights overlap share a row. */
async function rows(page: Page) {
  const boxes = await Promise.all(
    Object.entries(parts(page)).map(async ([name, part]) => ({ name, ...(await part.boundingBox())! })),
  )
  const found: { names: string[]; bottom: number }[] = []
  for (const { name, y, height } of boxes.sort((a, b) => a.y - b.y)) {
    const row = found.at(-1)
    if (row && y < row.bottom) {
      row.names.push(name)
      row.bottom = Math.max(row.bottom, y + height)
    } else {
      found.push({ names: [name], bottom: y + height })
    }
  }
  return found.map((row) => row.names.sort())
}

/** What Tab reaches, in order, until it leaves the top bar. */
async function tabOrder(page: Page) {
  const reached: string[] = []
  for (let i = 0; i < 2; i++) {
    await page.keyboard.press('Tab')
    reached.push(await page.evaluate(() => (document.activeElement!.closest('.theme-picker') ? 'themes' : document.activeElement!.textContent!)))
  }
  return reached
}

for (const width of [320, 390]) {
  // The theme picker is wider with a mouse than with touch, so check both
  for (const touch of [true, false]) {
    test.describe(`${width}px wide with ${touch ? 'touch' : 'a mouse'}`, () => {
      test.use({ viewport: { width, height: 700 }, hasTouch: touch, isMobile: touch })

      for (const demo of [false, true]) {
        test(`the top bar has two rows${demo ? ' in the demo' : ''}`, async ({ page }) => {
          await open(page, { ...reader, demo })
          expect(await rows(page)).toEqual([['logOut', 'logo'], ['name', 'themes']])
          expect(await page.evaluate(() => document.documentElement.scrollWidth), 'page width in px').toBe(width)
        })
      }
    })
  }

  test.describe(`a ${width}px phone`, () => {
    test.use({ viewport: { width, height: 700 }, hasTouch: true, isMobile: true })

    test('its controls are big enough for fingers, and Tab follows the rows', async ({ page }) => {
      await open(page, reader)
      for (const control of [parts(page).logOut, ...(await page.locator('.topbar label').all())]) {
        expect((await control.boundingBox())!.height).toBeGreaterThanOrEqual(44)
      }
      expect(await tabOrder(page)).toEqual(['Log out', 'themes'])
    })
  })
}

for (const width of [320, 640, 768, 1024]) {
  test(`text at 200% still shows the whole name on a ${width}px screen`, async ({ page }) => {
    await page.setViewportSize({ width, height: 700 })
    await open(page, reader)
    await page.addStyleTag({ content: 'html { font-size: 200% }' })
    const name = (await parts(page).name.boundingBox())!
    // Room for the longer word, so neither breaks in the middle
    expect(name.width).toBeGreaterThan(140)
    expect(name.x + name.width).toBeLessThanOrEqual(width)
    expect(await page.evaluate(() => document.documentElement.scrollWidth), 'page width in px').toBe(width)
  })
}

test('a wide top bar is one row, with "Log out" last', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await open(page, reader)
  expect(await rows(page)).toEqual([['logOut', 'logo', 'name', 'themes']])
  expect(await tabOrder(page)).toEqual(['themes', 'Log out'])
})
