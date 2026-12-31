import { useEffect, useState, type FormEvent } from 'react'
import { getAuthOptions, login, signup, tryDemo, type Me } from './api'
import { FoilText } from './FoilText'
import { LoginCluster } from './LoginCluster'
import { ThemePicker } from './ThemePicker'

type Mode = 'login' | 'signup'

export function LoginPage({ onLoggedIn }: { onLoggedIn: (me: Me) => void }) {
  const [mode, setMode] = useState<Mode>('login')
  const [displayName, setDisplayName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [goal, setGoal] = useState('20')
  const [error, setError] = useState<string | null>(null)
  const [demoError, setDemoError] = useState<string | null>(null) // apart, so it shows beside the button that was pressed
  const [busy, setBusy] = useState(false)
  const [signupOpen, setSignupOpen] = useState<boolean | null>(null) // null until the server answers

  useEffect(() => {
    getAuthOptions()
      .then((options) => setSignupOpen(options.signupOpen))
      .catch(() => {}) // can't tell: just offer login and the demo
  }, [])

  async function run(action: () => Promise<Me>, showError = setError) {
    setBusy(true)
    setError(null)
    setDemoError(null)
    try {
      onLoggedIn(await action())
    } catch (err) {
      showError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  function switchTo(next: Mode) {
    setMode(next)
    setError(null)
    setDemoError(null)
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault()
    run(() =>
      mode === 'login'
        ? login(email, password)
        : signup({ displayName, email, password, dailyPageGoal: Number(goal) }),
    )
  }

  const wanderDemo = () => run(tryDemo, setDemoError)

  return (
    <main className="login">
      <div className="login__intro">
        <h1 className="brand"><FoilText>Leaf & Lore</FoilText></h1>
        <p className="login__lead">A reading tracker that remembers what you thought</p>
        <p className="tagline">Read a little each day, say what it stirred, watch a leaf grow.</p>
        <LoginCluster />
        {/* Until people can sign up, the demo is what a visitor came for. Once they can, it steps back below the card */}
        {!signupOpen && (
          <>
            <button className="primary" onClick={wanderDemo} disabled={busy}>Wander the demo garden</button>
            {demoError && <p role="alert" className="error">{demoError}</p>}
            {/* Always here, so the card below doesn't jump when the server answers */}
            <p className="muted login__soon">{signupOpen === false && 'Accounts are coming soon.'}</p>
          </>
        )}
      </div>

      <div className="login__entry">
        <div className="card login__form">
          <div className="tabs" role="tablist">
            <button type="button" role="tab" aria-selected={mode === 'login'} className={mode === 'login' ? 'tab tab--active' : 'tab'} onClick={() => switchTo('login')}>
              Log in
            </button>
            {signupOpen && (
              <button type="button" role="tab" aria-selected={mode === 'signup'} className={mode === 'signup' ? 'tab tab--active' : 'tab'} onClick={() => switchTo('signup')}>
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
            <button className={signupOpen ? 'primary' : undefined} type="submit" disabled={busy}>
              {mode === 'login' ? 'Log in' : 'Create account'}
            </button>
            {error && <p role="alert" className="error">{error}</p>}
          </form>
        </div>

        {signupOpen && <button className="link" onClick={wanderDemo} disabled={busy}>Or wander the demo garden →</button>}
        {signupOpen && demoError && <p role="alert" className="error">{demoError}</p>}
        <ThemePicker />
      </div>
    </main>
  )
}
