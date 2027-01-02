// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Me } from './api'
import { LoginPage } from './LoginPage'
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
  tab,
} from './testDom'

const me: Me = { id: 7, displayName: 'Ada', email: 'ada@example.com', dailyPageGoal: 20, demo: false }
const signupOpen = () => jsonResponse(200, { signupOpen: true })

function clearAllCookies() {
  for (const cookie of document.cookie.split(';')) {
    const name = cookie.split('=')[0].trim()
    if (name) document.cookie = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 GMT`
  }
}

let onLoggedIn: ReturnType<typeof vi.fn<(me: Me) => void>>

beforeEach(() => {
  stubMatchMedia()
  localStorage.clear()
  clearAllCookies()
  // With the cookie already there, api.ts never needs to fetch /api/auth/csrf
  document.cookie = 'XSRF-TOKEN=tok'
  onLoggedIn = vi.fn<(me: Me) => void>()
})

afterEach(() => {
  cleanup()
  clearAllCookies()
})

/** Render the page and wait for the options request, so later checks don't race the mount effect. */
async function renderPage() {
  const page = render(<LoginPage onLoggedIn={onLoggedIn} />)
  await flush()
  return page
}

async function logIn(page: HTMLElement, email = 'ada@example.com', password = 'correct horse') {
  await fill(byLabel(page, 'Email'), email)
  await fill(byLabel(page, 'Password'), password)
  await click(button(page, 'Log in'))
  await flush()
}

describe('logging in', () => {
  it('sends the email and password and hands the user to onLoggedIn', async () => {
    const server = fakeServer({ 'GET /api/auth/options': signupOpen(), 'POST /api/auth/login': jsonResponse(200, me) })
    const page = await renderPage()

    await logIn(page, 'ada@example.com', 'correct horse')

    const posts = server.sent('POST /api/auth/login')
    expect(posts).toHaveLength(1)
    expect(posts[0].body).toStrictEqual({ email: 'ada@example.com', password: 'correct horse' })
    expect(onLoggedIn).toHaveBeenCalledTimes(1)
    expect(onLoggedIn).toHaveBeenCalledWith(me)
    expect(alertText(page)).toBeNull()
  })

  it('shows the server message for wrong credentials and lets the user try again', async () => {
    fakeServer({
      'GET /api/auth/options': signupOpen(),
      'POST /api/auth/login': jsonResponse(401, { detail: 'Email or password is incorrect' }),
    })
    const page = await renderPage()

    await logIn(page)

    expect(alertText(page)).toBe('Email or password is incorrect')
    expect(onLoggedIn).not.toHaveBeenCalled()
    expect(button(page, 'Log in').disabled).toBe(false)
  })

  it('shows the rate limit message', async () => {
    fakeServer({
      'GET /api/auth/options': signupOpen(),
      'POST /api/auth/login': jsonResponse(429, { detail: 'Too many attempts. Try again in a few minutes.' }),
    })
    const page = await renderPage()

    await logIn(page)

    expect(alertText(page)).toBe('Too many attempts. Try again in a few minutes.')
    expect(onLoggedIn).not.toHaveBeenCalled()
  })

  it('falls back to the status line when the error is not JSON', async () => {
    fakeServer({
      'GET /api/auth/options': signupOpen(),
      'POST /api/auth/login': new Response('<html>oops</html>', { status: 500, statusText: 'Internal Server Error' }),
    })
    const page = await renderPage()

    await logIn(page)

    expect(alertText(page)).toBe('500 Internal Server Error')
  })

  it('disables both buttons while a request is in flight, so it cannot be sent twice', async () => {
    const pending = deferred<Response>()
    const server = fakeServer({ 'GET /api/auth/options': signupOpen(), 'POST /api/auth/login': pending })
    const page = await renderPage()

    await fill(byLabel(page, 'Email'), 'ada@example.com')
    await fill(byLabel(page, 'Password'), 'correct horse')
    await click(button(page, 'Log in'))

    expect(button(page, 'Log in').disabled).toBe(true)
    expect(button(page, 'Or wander the demo garden →').disabled).toBe(true)
    await click(button(page, 'Log in'))
    expect(server.sent('POST /api/auth/login')).toHaveLength(1)

    pending.resolve(jsonResponse(401, { detail: 'Email or password is incorrect' }))
    await flush()

    expect(button(page, 'Log in').disabled).toBe(false)
    expect(button(page, 'Or wander the demo garden →').disabled).toBe(false)
  })

  it('does not submit with an empty form or an invalid email', async () => {
    const server = fakeServer({ 'GET /api/auth/options': signupOpen() })
    const page = await renderPage()

    await click(button(page, 'Log in'))
    expect(server.sent('POST /api/auth/login')).toHaveLength(0)

    // Each field is required on its own: one filled in is still not enough
    await fill(byLabel(page, 'Email'), 'ada@example.com')
    await click(button(page, 'Log in'))
    expect(server.sent('POST /api/auth/login')).toHaveLength(0)

    await fill(byLabel(page, 'Email'), '')
    await fill(byLabel(page, 'Password'), 'correct horse')
    await click(button(page, 'Log in'))
    expect(server.sent('POST /api/auth/login')).toHaveLength(0)

    await fill(byLabel(page, 'Email'), 'not-an-email')
    await fill(byLabel(page, 'Password'), 'correct horse')
    await click(button(page, 'Log in'))
    expect(server.sent('POST /api/auth/login')).toHaveLength(0)
  })
})

describe('sign up availability', () => {
  it('says accounts are coming soon and hides the tab when signup is closed', async () => {
    const server = fakeServer({ 'GET /api/auth/options': jsonResponse(200, { signupOpen: false }) })
    const page = await renderPage()

    expect(server.sent('GET /api/auth/options')).toHaveLength(1)
    expect(page.textContent).toContain('Accounts are coming soon.')
    expect(tab(page, 'Sign up')).toBeUndefined()
  })

  it('offers only login and the demo when the options request fails', async () => {
    const server = fakeServer({ 'GET /api/auth/options': jsonResponse(500, {}, 'Internal Server Error') })
    const page = await renderPage()

    expect(server.sent('GET /api/auth/options')).toHaveLength(1)
    expect(page.textContent).not.toContain('Accounts are coming soon.')
    expect(tab(page, 'Sign up')).toBeUndefined()
    expect(alertText(page)).toBeNull()
  })
})

describe('the main button', () => {
  const DEMO = 'Wander the demo garden'
  const DEMO_LINK = 'Or wander the demo garden →'
  const mainButtons = (page: HTMLElement) => [...page.querySelectorAll('button.primary')].map((b) => b.textContent)
  const signup = (open: boolean) => ({ 'GET /api/auth/options': jsonResponse(200, { signupOpen: open }) })

  it.each([
    ['signup is closed', signup(false)],
    ['the options request fails', { 'GET /api/auth/options': jsonResponse(500, {}) }],
    ['the server has not answered', { 'GET /api/auth/options': deferred<Response>() }],
  ])('is the demo when %s', async (_, options) => {
    const demo = { ...me, demo: true }
    fakeServer({ ...options, 'POST /api/auth/demo': jsonResponse(200, demo) })
    const page = await renderPage()

    expect(mainButtons(page)).toEqual([DEMO])
    expect(() => button(page, DEMO_LINK)).toThrow()

    await click(button(page, DEMO))
    await flush()
    expect(onLoggedIn).toHaveBeenCalledWith(demo)
  })

  it('is the form when signup is open, and the demo is a link', async () => {
    fakeServer(signup(true))
    const page = await renderPage()

    expect(mainButtons(page)).toEqual(['Log in'])
    expect(() => button(page, DEMO)).toThrow()
    expect(button(page, DEMO_LINK).className).toBe('link')
  })

  it.each([[false, DEMO], [true, DEMO_LINK]])('shows a demo error right after its button (signup open: %s)', async (open, name) => {
    fakeServer({ ...signup(open), 'POST /api/auth/demo': jsonResponse(503, { detail: 'Demo account is missing' }) })
    const page = await renderPage()

    await click(button(page, name))
    await flush()

    // On a phone the login form is below the screen, so an error there would go unseen
    expect(button(page, name).nextElementSibling!.textContent).toBe('Demo account is missing')
  })

  it('clears a demo error when the tab changes', async () => {
    fakeServer({ ...signup(true), 'POST /api/auth/demo': jsonResponse(503, { detail: 'Demo account is missing' }) })
    const page = await renderPage()
    await click(button(page, DEMO_LINK))
    await flush()
    expect(page.querySelector('[role="alert"]')).not.toBeNull()

    await click(tab(page, 'Sign up')!)

    expect(page.querySelector('[role="alert"]')).toBeNull()
  })
})

describe('signing up', () => {
  async function openSignup() {
    const server = fakeServer({
      'GET /api/auth/options': signupOpen(),
      'POST /api/auth/signup': jsonResponse(201, me),
    })
    const page = await renderPage()
    await click(tab(page, 'Sign up')!)
    return { server, page }
  }

  it('shows the extra fields and the 12 character rule', async () => {
    const { page } = await openSignup()

    expect(byLabel(page, 'Name').required).toBe(true)
    expect(byLabel(page, 'Name').maxLength).toBe(60)
    const goal = byLabel(page, 'Daily goal (pages)') as HTMLInputElement
    expect(goal.value).toBe('20')
    expect(goal.required).toBe(true)
    expect(goal.min).toBe('1')
    expect(goal.max).toBe('1000')
    // jsdom (like browsers for script edits) never reports tooShort, so check the rule itself
    expect(byLabel(page, 'Password').minLength).toBe(12)
    expect(byLabel(page, 'Password').maxLength).toBe(128)
    expect(page.textContent).toContain('At least 12 characters.')
    expect(button(page, 'Create account')).toBeTruthy()
  })

  it('has no minimum length in login mode', async () => {
    fakeServer({ 'GET /api/auth/options': signupOpen() })
    const page = await renderPage()

    expect(byLabel(page, 'Password').hasAttribute('minlength')).toBe(false)
    expect(byLabel(page, 'Password').maxLength).toBe(128)
    expect(page.textContent).not.toContain('At least 12 characters.')
  })

  it('does not submit without a name', async () => {
    const { server, page } = await openSignup()

    await fill(byLabel(page, 'Email'), 'ada@example.com')
    await fill(byLabel(page, 'Password'), 'a long enough phrase')
    await click(button(page, 'Create account'))

    expect(server.sent('POST /api/auth/signup')).toHaveLength(0)
  })

  it('sends the new account with the goal as a number', async () => {
    const { server, page } = await openSignup()

    await fill(byLabel(page, 'Name'), 'Ada')
    await fill(byLabel(page, 'Email'), 'ada@example.com')
    await fill(byLabel(page, 'Password'), 'a long enough phrase')
    await click(button(page, 'Create account'))
    await flush()

    const posts = server.sent('POST /api/auth/signup')
    expect(posts).toHaveLength(1)
    expect(posts[0].body).toStrictEqual({
      displayName: 'Ada',
      email: 'ada@example.com',
      password: 'a long enough phrase',
      dailyPageGoal: 20,
    })
    expect(onLoggedIn).toHaveBeenCalledWith(me)
  })

  it('shows the conflict message for an email already in use', async () => {
    fakeServer({
      'GET /api/auth/options': signupOpen(),
      'POST /api/auth/signup': jsonResponse(409, { detail: 'An account with that email already exists' }),
    })
    const page = await renderPage()
    await click(tab(page, 'Sign up')!)

    await fill(byLabel(page, 'Name'), 'Ada')
    await fill(byLabel(page, 'Email'), 'ada@example.com')
    await fill(byLabel(page, 'Password'), 'a long enough phrase')
    await click(button(page, 'Create account'))
    await flush()

    expect(alertText(page)).toBe('An account with that email already exists')
    expect(onLoggedIn).not.toHaveBeenCalled()
  })

  it('clears a signup error when going back to the Log in tab', async () => {
    fakeServer({
      'GET /api/auth/options': signupOpen(),
      'POST /api/auth/signup': jsonResponse(409, { detail: 'An account with that email already exists' }),
    })
    const page = await renderPage()
    await click(tab(page, 'Sign up')!)
    await fill(byLabel(page, 'Name'), 'Ada')
    await fill(byLabel(page, 'Email'), 'ada@example.com')
    await fill(byLabel(page, 'Password'), 'a long enough phrase')
    await click(button(page, 'Create account'))
    await flush()
    expect(alertText(page)).toBe('An account with that email already exists')

    await click(tab(page, 'Log in')!)
    expect(alertText(page)).toBeNull()
  })

  it('clears a login error when switching to the Sign up tab', async () => {
    fakeServer({
      'GET /api/auth/options': signupOpen(),
      'POST /api/auth/login': jsonResponse(401, { detail: 'Email or password is incorrect' }),
    })
    const page = await renderPage()
    await logIn(page)
    expect(alertText(page)).toBe('Email or password is incorrect')

    await click(tab(page, 'Sign up')!)
    expect(alertText(page)).toBeNull()
  })
})

describe('demo garden', () => {
  it('logs in as the demo user without sending a body', async () => {
    const demo = { ...me, demo: true }
    const server = fakeServer({ 'GET /api/auth/options': signupOpen(), 'POST /api/auth/demo': jsonResponse(200, demo) })
    const page = await renderPage()

    await click(button(page, 'Or wander the demo garden →'))
    await flush()

    const posts = server.sent('POST /api/auth/demo')
    expect(posts).toHaveLength(1)
    expect(posts[0].body).toBeUndefined()
    expect(onLoggedIn).toHaveBeenCalledWith(demo)
  })

  it('shows the error when the demo account is missing', async () => {
    fakeServer({
      'GET /api/auth/options': signupOpen(),
      'POST /api/auth/demo': jsonResponse(503, { detail: 'Demo account is missing' }),
    })
    const page = await renderPage()

    await click(button(page, 'Or wander the demo garden →'))
    await flush()

    expect(alertText(page)).toBe('Demo account is missing')
    expect(onLoggedIn).not.toHaveBeenCalled()
  })
})
