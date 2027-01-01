// Types and calls for the Spring Boot API. Shapes mirror the backend's records.

export type Book = {
  title: string
  authors: string
  publishedDate: string | null
  genre: string | null
  format: string | null
  isbn: string | null
  asin: string | null
  averageRating: number | null
  pageCount: number | null
}

export type CurrentRead = {
  myBookId: number
  status: 'SEED' | 'READING' | 'PAUSED' | 'FINISHED'
  startingPage: number
  book: Book
}

export type Session = {
  id: number
  localDate: string // YYYY-MM-DD, the reader's calendar day
  loggedAt: string
  pagesRead: number
  goalPages: number // goal snapshot stamped by the server
  pulledForward: string
  dragged: string
}

// Only what the reader knows. The server adds the goal and timestamp.
export type LogSessionInput = {
  pagesRead: number
  localDate: string
  pulledForward: string
  dragged: string
}

export type Me = {
  id: number
  displayName: string
  email: string
  dailyPageGoal: number
  demo: boolean
}

/**
 * The app itself answered with an error. Any other error from these calls, including a proxy's 502 or 504,
 * means no complete answer came, so a write may still have happened.
 */
export class ApiError extends Error {
  readonly status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

/** Fired whenever the server says we're not logged in, so the app can show the login screen. */
export const UNAUTHORIZED_EVENT = 'leaflore:unauthorized'

// Without a limit, a server that never answers leaves the page waiting forever. It is longer than the 10 s the
// backend allows one database query, so a single stuck query still gets its own error back.
const REQUEST_TIME_LIMIT_MS = 15_000

// The proxy in front of the app sends these itself when the app is down, restarting or too slow
const PROXY_ERRORS = [502, 504]

/** Spring Security puts the CSRF token in a readable cookie; it must be echoed back in a header. */
function csrfToken(): string | null {
  const match = document.cookie.match(/(?:^|;\s*)XSRF-TOKEN=([^;]+)/)
  return match ? decodeURIComponent(match[1]) : null
}

/** Make sure a CSRF cookie exists (logout clears it), fetching a fresh one if needed. */
async function ensureCsrfToken(signal: AbortSignal): Promise<string | null> {
  if (!csrfToken()) await fetch('/api/auth/csrf', { credentials: 'same-origin', signal })
  return csrfToken()
}

async function request<T>(url: string, init: RequestInit = {}): Promise<T> {
  // One limit for the whole call: the token, the wait for an answer and reading its body
  const signal = AbortSignal.timeout(REQUEST_TIME_LIMIT_MS)
  try {
    const headers = new Headers(init.headers)
    const method = (init.method ?? 'GET').toUpperCase()
    if (method !== 'GET') {
      const token = await ensureCsrfToken(signal)
      if (token) headers.set('X-XSRF-TOKEN', token)
    }
    const res = await fetch(url, { ...init, headers, credentials: 'same-origin', signal })
    if (!res.ok) {
      // Not the app's answer, so treat it like a lost connection (see the catch): a write may still have happened
      if (PROXY_ERRORS.includes(res.status)) throw new Error(`No answer from the app: ${res.status}`)
      if (res.status === 401 && !url.startsWith('/api/auth/')) {
        window.dispatchEvent(new Event(UNAUTHORIZED_EVENT))
      }
      const problem = await res.json().catch(() => null)
      throw new ApiError(res.status, problem?.detail ?? `${res.status} ${res.statusText}`)
    }
    if (res.status === 204) return undefined as T
    return (await res.json()) as T // await here, so a body that stalls is caught below
  } catch (e) {
    if (e instanceof ApiError) throw e
    throw new Error("Can't reach the server. Try again in a moment.", { cause: e })
  }
}

const postJson = <T>(url: string, body?: unknown) =>
  request<T>(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })

// Auth
export const getAuthOptions = () => request<{ signupOpen: boolean }>('/api/auth/options')
export const getMe = () => request<Me>('/api/auth/me')
export const login = (email: string, password: string) => postJson<Me>('/api/auth/login', { email, password })
export const signup = (input: { displayName: string; email: string; password: string; dailyPageGoal: number }) =>
  postJson<Me>('/api/auth/signup', input)
export const tryDemo = () => postJson<Me>('/api/auth/demo')
export const logout = () => postJson<void>('/api/auth/logout')

export const getCurrentRead = () => request<CurrentRead>('/api/me/current-read')

export const getGoal = () => request<{ dailyPageGoal: number }>('/api/me/goal')

export const logSession = (input: LogSessionInput) => postJson<Session>('/api/me/current-read/sessions', input)

export function getSessions(book: Pick<Book, 'isbn' | 'asin'>) {
  const params = new URLSearchParams()
  if (book.isbn) params.set('isbn', book.isbn)
  if (book.asin) params.set('asin', book.asin)
  return request<Session[]>(`/api/books/sessions?${params}`)
}

/** Today's date in the reader's own timezone, as YYYY-MM-DD. */
export const localToday = () => new Date().toLocaleDateString('en-CA')
