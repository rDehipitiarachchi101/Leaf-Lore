import { useEffect, useState } from 'react'
import { ApiError, getMe, logout, UNAUTHORIZED_EVENT, type Me } from './api'
import { Backdrop } from './Backdrop'
import { Defs } from './Defs'
import { LoginPage } from './LoginPage'
import { LogPage } from './LogPage'

// undefined = still checking the session, null = logged out, 'unreachable' = couldn't find out
type SessionState = Me | null | undefined | 'unreachable'

const isLoggedOut = (e: unknown) => e instanceof ApiError && e.status === 401

/** Only a 401 means logged out. After any other failure (server down, no network) we don't know. */
const checkSession = (): Promise<SessionState> =>
  getMe().catch((e: unknown) => (isLoggedOut(e) ? null : 'unreachable'))

export default function App() {
  const [me, setMe] = useState<SessionState>(undefined)

  useEffect(() => {
    checkSession().then(setMe)
    const onUnauthorized = () => setMe(null)
    window.addEventListener(UNAUTHORIZED_EVENT, onUnauthorized)
    return () => window.removeEventListener(UNAUTHORIZED_EVENT, onUnauthorized)
  }, [])

  function retry() {
    setMe(undefined)
    checkSession().then(setMe)
  }

  async function handleLogout() {
    try {
      await logout()
    } catch (e) {
      // The session may still be alive, so keep the garden open. LogoutButton shows the error
      if (!isLoggedOut(e)) throw e
    }
    setMe(null)
  }

  return (
    <>
      <Defs />
      <Backdrop />
      {me === undefined ? (
        <main className="page"><p className="muted">Loading…</p></main>
      ) : me === 'unreachable' ? (
        <main className="page">
          <section className="card">
            <div className="log">
              <p role="alert">Can't reach the server</p>
              <p className="muted">Try again in a moment.</p>
              <button className="primary" onClick={retry}>Try again</button>
            </div>
          </section>
        </main>
      ) : me === null ? (
        <LoginPage onLoggedIn={setMe} />
      ) : (
        <LogPage me={me} onLogout={handleLogout} />
      )}
    </>
  )
}
