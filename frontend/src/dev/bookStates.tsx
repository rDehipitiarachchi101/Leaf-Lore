import { StrictMode, useState } from 'react'
import { createRoot } from 'react-dom/client'
import '../index.css'
import App from '../App'
import type { LogSessionInput, Session } from '../api'
import { bookStates, type BookState, type BookStateName } from './bookFixtures'

// Dev only (see book-states.html): the real app, with fixtures answering in place of the server.

const names = Object.keys(bookStates) as BookStateName[]

function nameFromUrl(): BookStateName {
  const asked = new URLSearchParams(location.search).get('data')
  return names.find((n) => n === asked) ?? 'demo'
}

let state: BookState = bookStates[nameFromUrl()]
let sessions: Session[] = [...state.sessions]

function serve(name: BookStateName) {
  state = bookStates[name]
  sessions = [...state.sessions]
}

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

function answer(method: string, path: string, body: string): Response {
  switch (`${method} ${path}`) {
    case 'GET /api/auth/me':
      return json(200, state.me)
    case 'GET /api/me/goal':
      return json(200, { dailyPageGoal: state.me.dailyPageGoal })
    case 'GET /api/me/current-read':
      return state.book
        ? json(200, { myBookId: 1, status: 'READING', startingPage: state.startingPage, book: state.book })
        : json(404, { detail: 'No current read' })
    case 'GET /api/books/sessions':
      return json(200, sessions)
    case 'POST /api/me/current-read/sessions': {
      const input = JSON.parse(body) as LogSessionInput
      const pulledForward = input.pulledForward.trim()
      const dragged = input.dragged.trim()
      // The server refuses blank reflections and stores the rest stripped
      if (!pulledForward || !dragged) return json(400, { detail: 'Invalid request content.' })
      const saved = { ...input, pulledForward, dragged, id: sessions.length + 1, loggedAt: new Date().toISOString(), goalPages: state.me.dailyPageGoal }
      sessions = [...sessions, saved]
      return json(201, saved)
    }
    case 'GET /api/auth/options':
      return json(200, { signupOpen: false })
    case 'POST /api/auth/logout':
      return new Response(null, { status: 204 })
    default:
      return json(404, { detail: 'Not part of the fixtures. Reload to get back to the book screen.' })
  }
}

const realFetch = window.fetch.bind(window)
window.fetch = async (input, init) => {
  const url = new URL(input instanceof Request ? input.url : input, location.href)
  if (!url.pathname.startsWith('/api/')) return realFetch(input, init)
  return answer((init?.method ?? 'GET').toUpperCase(), url.pathname, String(init?.body ?? ''))
}

function BookStates() {
  const [name, setName] = useState(nameFromUrl)

  function pick(next: BookStateName) {
    history.replaceState(null, '', `?data=${next}`)
    serve(next)
    setName(next)
  }

  return (
    <>
      {/* A new key remounts the app, so it loads the picked state from the start */}
      <App key={name} />
      <div
        role="group"
        aria-label="Fixture data"
        style={{
          position: 'fixed', bottom: 12, left: '50%', transform: 'translateX(-50%)', zIndex: 10, width: 'max-content',
          maxWidth: 'calc(100vw - 16px)', display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: 2, padding: 3,
          borderRadius: 10, background: '#d4d4d4',
        }}
      >
        {names.map((n) => (
          <button
            key={n}
            aria-pressed={n === name}
            onClick={() => pick(n)}
            style={{
              font: '500 12px/1 system-ui, sans-serif', letterSpacing: 'normal', textTransform: 'none', padding: '7px 10px',
              border: 0, borderRadius: 7, color: '#222', background: n === name ? '#fff' : 'transparent',
            }}
          >
            {bookStates[n].label}
          </button>
        ))}
      </div>
    </>
  )
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BookStates />
  </StrictMode>,
)
