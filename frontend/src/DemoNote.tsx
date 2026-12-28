import { useEffect, useState } from 'react'
import { getAuthOptions } from './api'
import { LogoutButton } from './LogoutButton'

/** Shown instead of the log form in the shared demo. Invites visitors to sign up only when they can. */
export function DemoNote({ onLogout }: { onLogout: () => void | Promise<void> }) {
  const [signupOpen, setSignupOpen] = useState(false) // closed until the server says otherwise

  useEffect(() => {
    getAuthOptions()
      .then((options) => setSignupOpen(options.signupOpen))
      .catch(() => {}) // can't tell: don't promise an account
  }, [])

  return (
    <div className="log">
      <p className="muted">
        This is a shared demo garden, so it's look-only.
        {signupOpen && ' Sign up to grow a garden of your own.'}
      </p>
      {signupOpen && <LogoutButton onLogout={onLogout}>Log out and make your own garden</LogoutButton>}
    </div>
  )
}
