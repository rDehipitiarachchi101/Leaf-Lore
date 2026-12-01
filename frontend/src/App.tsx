import { useEffect, useState } from 'react'
import { getMe, logout, UNAUTHORIZED_EVENT, type Me } from './api'
import { Backdrop } from './Backdrop'
import { Defs } from './Defs'
import { LoginPage } from './LoginPage'
import { LogPage } from './LogPage'

export default function App() {
  // undefined = still checking the session, null = logged out
  const [me, setMe] = useState<Me | null | undefined>(undefined)

  useEffect(() => {
    getMe().then(setMe).catch(() => setMe(null))
    const onUnauthorized = () => setMe(null)
    window.addEventListener(UNAUTHORIZED_EVENT, onUnauthorized)
    return () => window.removeEventListener(UNAUTHORIZED_EVENT, onUnauthorized)
  }, [])

  async function handleLogout() {
    await logout().catch(() => undefined)
    setMe(null)
  }

  return (
    <>
      <Defs />
      <Backdrop />
      {me === undefined ? (
        <main className="page"><p className="muted">Loading…</p></main>
      ) : me === null ? (
        <LoginPage onLoggedIn={setMe} />
      ) : (
        <LogPage me={me} onLogout={handleLogout} />
      )}
    </>
  )
}
