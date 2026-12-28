import { useState, type ReactNode } from 'react'

/** Logs out, and says so beside the button when that fails. There can be two on the page, far apart on a phone. */
export function LogoutButton({ onLogout, children }: { onLogout: () => void | Promise<void>; children: ReactNode }) {
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)

  async function handleClick() {
    setBusy(true)
    setFailed(false)
    try {
      await onLogout()
    } catch {
      setFailed(true)
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <button type="button" className="link" disabled={busy} onClick={handleClick}>{children}</button>
      {failed && <p role="alert" className="error hint">Couldn't log out. Please try again.</p>}
    </>
  )
}
