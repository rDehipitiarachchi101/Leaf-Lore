import { useEffect, useState, type FormEvent } from 'react'
import { getAuthOptions, login, signup, tryDemo, type Me } from './api'
import { FoilText } from './FoilText'
import { ThemePicker } from './ThemePicker'

type Mode = 'login' | 'signup'

export function LoginPage({ onLoggedIn }: { onLoggedIn: (me: Me) => void }) {
  const [mode, setMode] = useState<Mode>('login')
  const [displayName, setDisplayName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [goal, setGoal] = useState('20')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [signupOpen, setSignupOpen] = useState<boolean | null>(null) // null until the server answers

  useEffect(() => {
    getAuthOptions()
      .then((options) => setSignupOpen(options.signupOpen))
      .catch(() => {}) // can't tell: just offer login and the demo
  }, [])

  async function run(action: () => Promise<Me>) {
    setBusy(true)
    setError(null)
    try {
      onLoggedIn(await action())
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault()
    run(() =>
      mode === 'login'
        ? login(email, password)
        : signup({ displayName, email, password, dailyPageGoal: Number(goal) }),
    )
  }

  return (
    <main className="login">
      <h1 className="brand"><FoilText>Leaf & Lore</FoilText></h1>
      <p className="tagline">Read a little each day, say what it stirred, watch a leaf grow.</p>

      <div className="card login__form">
        <div className="tabs" role="tablist">
          <button type="button" role="tab" aria-selected={mode === 'login'} className={mode === 'login' ? 'tab tab--active' : 'tab'} onClick={() => { setMode('login'); setError(null) }}>
            Log in
          </button>
          {signupOpen && (
            <button type="button" role="tab" aria-selected={mode === 'signup'} className={mode === 'signup' ? 'tab tab--active' : 'tab'} onClick={() => { setMode('signup'); setError(null) }}>
              Sign up
            </button>
          )}
        </div>

        <form className="login__fields" onSubmit={handleSubmit}>
          {mode === 'signup' && (
            <label>
              Name
              <input required maxLength={60} autoComplete="name" value={displayName} onChange={(e) => setDisplayName(e.target.value)} />
            </label>
          )}
          <label>
            Email
            <input type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          </label>
          <label>
            Password
            <input
              type="password"
              required
              minLength={mode === 'signup' ? 12 : undefined}
              maxLength={128}
              autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            {mode === 'signup' && <span className="muted hint">At least 12 characters. A short phrase works well.</span>}
          </label>
          {mode === 'signup' && (
            <label>
              Daily goal (pages)
              <input type="number" inputMode="numeric" required min={1} max={1000} value={goal} onChange={(e) => setGoal(e.target.value)} />
            </label>
          )}
          <button className="primary" type="submit" disabled={busy}>
            {mode === 'login' ? 'Log in' : 'Create account'}
          </button>
          {error && <p role="alert" className="error">{error}</p>}
        </form>
      </div>

      {signupOpen === false && <p className="muted">Accounts are coming soon.</p>}
      <button className="link" onClick={() => run(tryDemo)} disabled={busy}>Or wander the demo garden →</button>
      <ThemePicker />
    </main>
  )
}
