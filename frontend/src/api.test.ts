// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  ApiError,
  UNAUTHORIZED_EVENT,
  getCurrentRead,
  getMe,
  getSessions,
  logSession,
  login,
  logout,
} from './api'

const fetchMock = vi.fn<typeof fetch>()
const onUnauthorized = vi.fn()

function jsonResponse(status: number, body: unknown, statusText = '') {
  return new Response(JSON.stringify(body), {
    status,
    statusText,
    headers: { 'Content-Type': 'application/json' },
  })
}

/** Expire every cookie, so a cookie set by one test can't change the next. */
function clearAllCookies() {
  for (const cookie of document.cookie.split(';')) {
    const name = cookie.split('=')[0].trim()
    if (name) document.cookie = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 GMT`
  }
}

/** The URL, method and headers of the n-th fetch call. */
function call(n: number) {
  const [url, init] = fetchMock.mock.calls[n]
  return { url, init: init ?? {}, headers: new Headers(init?.headers) }
}

const sessionInput = { pagesRead: 12, localDate: '2026-12-14', pulledForward: 'quiet morning', dragged: 'phone' }

beforeEach(() => {
  clearAllCookies()
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
  window.addEventListener(UNAUTHORIZED_EVENT, onUnauthorized)
  onUnauthorized.mockClear()
})

afterEach(() => {
  window.removeEventListener(UNAUTHORIZED_EVENT, onUnauthorized)
})

describe('CSRF token', () => {
  it('sends the XSRF-TOKEN cookie back as the X-XSRF-TOKEN header on POST', async () => {
    document.cookie = 'XSRF-TOKEN=abc123'
    fetchMock.mockResolvedValue(jsonResponse(201, { id: 1 }))

    await logSession(sessionInput)

    expect(fetchMock).toHaveBeenCalledTimes(1)
    const { url, init, headers } = call(0)
    expect(url).toBe('/api/me/current-read/sessions')
    expect(init.method).toBe('POST')
    expect(init.credentials).toBe('same-origin')
    expect(headers.get('X-XSRF-TOKEN')).toBe('abc123')
    expect(headers.get('Content-Type')).toBe('application/json')
    expect(JSON.parse(init.body as string)).toEqual(sessionInput)
  })

  it('finds the token among other cookies and URL-decodes it', async () => {
    document.cookie = 'a=1'
    document.cookie = 'XSRF-TOKEN=a%3Db'
    document.cookie = 'b=2'
    fetchMock.mockResolvedValue(jsonResponse(201, { id: 1 }))

    await logSession(sessionInput)

    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(call(0).headers.get('X-XSRF-TOKEN')).toBe('a=b')
  })

  it('does not mistake a cookie that only ends in XSRF-TOKEN for the token', async () => {
    document.cookie = 'NOTXSRF-TOKEN=x'
    fetchMock.mockResolvedValue(jsonResponse(201, { id: 1 }))

    await logSession(sessionInput)

    expect(call(0).url).toBe('/api/auth/csrf')
    expect(call(1).headers.get('X-XSRF-TOKEN')).toBeNull()
  })

  it('fetches a fresh token first when the cookie is missing', async () => {
    fetchMock.mockImplementation(async (url) => {
      if (url === '/api/auth/csrf') {
        document.cookie = 'XSRF-TOKEN=fresh'
        return new Response(null, { status: 204 })
      }
      return jsonResponse(200, { id: 1 })
    })

    await login('reader@example.com', 'secret')

    expect(fetchMock).toHaveBeenCalledTimes(2)
    const csrf = call(0)
    expect(csrf.url).toBe('/api/auth/csrf')
    expect(csrf.init.method ?? 'GET').toBe('GET')
    expect(csrf.init.credentials).toBe('same-origin')
    const post = call(1)
    expect(post.url).toBe('/api/auth/login')
    expect(post.init.method).toBe('POST')
    expect(post.headers.get('X-XSRF-TOKEN')).toBe('fresh')
  })

  it('sends no token header at all if the server still sets no cookie', async () => {
    fetchMock.mockImplementation(async (url) =>
      url === '/api/auth/csrf' ? new Response(null, { status: 204 }) : jsonResponse(200, { id: 1 }),
    )

    await login('reader@example.com', 'secret')

    expect(call(1).url).toBe('/api/auth/login')
    expect(call(1).headers.has('X-XSRF-TOKEN')).toBe(false)
  })

  it('never fetches or sends a token for GET requests', async () => {
    fetchMock.mockImplementation(async () => jsonResponse(200, {}))

    await getMe()
    await getCurrentRead()

    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual(['/api/auth/me', '/api/me/current-read'])
    for (const n of [0, 1]) expect(call(n).headers.has('X-XSRF-TOKEN')).toBe(false)
  })
})

describe('401 handling', () => {
  it('announces a 401 outside /api/auth so the app can show the login screen', async () => {
    fetchMock.mockResolvedValue(jsonResponse(401, {}))

    const error = await getCurrentRead().catch((e: unknown) => e)

    expect(onUnauthorized).toHaveBeenCalledTimes(1)
    expect(error).toBeInstanceOf(ApiError)
    expect((error as ApiError).status).toBe(401)
  })

  it('stays quiet for a 401 from the auth endpoints, but still rejects', async () => {
    document.cookie = 'XSRF-TOKEN=tok'
    fetchMock.mockImplementation(async () => jsonResponse(401, {}))

    await expect(getMe()).rejects.toMatchObject({ status: 401 })
    await expect(login('reader@example.com', 'wrong')).rejects.toMatchObject({ status: 401 })

    expect(onUnauthorized).not.toHaveBeenCalled()
  })

  it('stays quiet for other error statuses', async () => {
    for (const status of [403, 500]) {
      fetchMock.mockResolvedValueOnce(jsonResponse(status, {}))
      await expect(getCurrentRead()).rejects.toMatchObject({ status })
    }
    expect(onUnauthorized).not.toHaveBeenCalled()
  })
})

describe('errors', () => {
  it('uses the problem detail from the server as the error message', async () => {
    document.cookie = 'XSRF-TOKEN=tok'
    fetchMock.mockResolvedValue(jsonResponse(400, { title: 'Bad Request', detail: 'Pages read must be positive' }))

    const error = await logSession(sessionInput).catch((e: unknown) => e)

    expect(error).toBeInstanceOf(ApiError)
    expect(error).toBeInstanceOf(Error)
    expect((error as ApiError).status).toBe(400)
    expect((error as ApiError).message).toBe('Pages read must be positive')
  })

  it('falls back to the status line when the body has no detail', async () => {
    fetchMock.mockResolvedValueOnce(new Response('<html>oops</html>', { status: 500, statusText: 'Internal Server Error' }))
    await expect(getCurrentRead()).rejects.toThrow(/^500 Internal Server Error$/)

    fetchMock.mockResolvedValueOnce(jsonResponse(500, { title: 'Oops' }, 'Internal Server Error'))
    await expect(getCurrentRead()).rejects.toThrow(/^500 Internal Server Error$/)
  })
})

describe('successful responses', () => {
  it('resolves to undefined for 204 No Content', async () => {
    document.cookie = 'XSRF-TOKEN=tok'
    fetchMock.mockResolvedValue(new Response(null, { status: 204 }))

    await expect(logout()).resolves.toBeUndefined()
  })

  it('returns the JSON body as is', async () => {
    const me = { id: 7, displayName: 'Ada', email: 'ada@example.com', dailyPageGoal: 20, demo: false }
    fetchMock.mockResolvedValue(jsonResponse(200, me))

    await expect(getMe()).resolves.toEqual(me)
  })

  it('asks for sessions by the identifiers the book has', async () => {
    fetchMock.mockResolvedValue(jsonResponse(200, []))

    await getSessions({ isbn: '978', asin: null })

    expect(call(0).url).toBe('/api/books/sessions?isbn=978')
  })
})
