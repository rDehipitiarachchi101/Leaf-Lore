import { useEffect, useState, type FormEvent } from 'react'
import { ApiError, getCurrentRead, getGoal, getSessions, localToday, logSession, type CurrentRead, type Me, type Session } from './api'
import { Cluster } from './Cluster'
import { FoilText } from './FoilText'
import { ThemePicker } from './ThemePicker'

export function LogPage({ me, onLogout }: { me: Me; onLogout: () => void }) {
  const [currentRead, setCurrentRead] = useState<CurrentRead | null>(null)
  const [goal, setGoal] = useState<number | null>(null)
  const [sessions, setSessions] = useState<Session[]>([])
  const [loadError, setLoadError] = useState<string | null>(null)
  const [noCurrentRead, setNoCurrentRead] = useState(false)

  const [pagesRead, setPagesRead] = useState('')
  const [pulledForward, setPulledForward] = useState('')
  const [dragged, setDragged] = useState('')
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)

  const today = localToday()

  // 1. Bootstrap: what book are we logging against, and what's the goal?
  // 2. Read back this book's saved sessions so the cluster reflects the database.
  useEffect(() => {
    Promise.all([getCurrentRead(), getGoal()])
      .then(async ([read, g]) => {
        setCurrentRead(read)
        setGoal(g.dailyPageGoal)
        setSessions(await getSessions(read.book))
      })
      .catch((e: Error) => {
        if (e instanceof ApiError && e.status === 404) setNoCurrentRead(true)
        else setLoadError(e.message)
      })
  }, [])

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    if (!currentRead) return
    setSaving(true)
    setSaveError(null)
    try {
      await logSession({ pagesRead: Number(pagesRead), localDate: today, pulledForward, dragged })
      // Re-fetch rather than appending locally: what's drawn is what the server stored
      setSessions(await getSessions(currentRead.book))
      setPagesRead('')
      setPulledForward('')
      setDragged('')
    } catch (err) {
      setSaveError((err as Error).message)
    } finally {
      setSaving(false)
    }
  }

  const topBar = (
    <nav className="topbar">
      <FoilText className="foil-text--small">Leaf & Lore</FoilText>
      <span className="topbar__who">
        <ThemePicker />
        <span>
          {me.displayName}
          {me.demo && ' · demo'}
        </span>
        <button className="link" onClick={onLogout}>Log out</button>
      </span>
    </nav>
  )

  if (loadError) return <main className="page">{topBar}<p role="alert">Couldn't load: {loadError}</p></main>
  if (noCurrentRead) {
    return (
      <main className="page">
        {topBar}
        <section className="card">
          <h1>Plant your first book</h1>
          <p className="muted">You don't have a current read yet. Adding books is coming next.</p>
        </section>
      </main>
    )
  }
  if (!currentRead || goal === null) return <main className="page">{topBar}<p className="muted">Loading…</p></main>

  const { book } = currentRead
  const currentPage = currentRead.startingPage + sessions.reduce((sum, s) => sum + s.pagesRead, 0)

  return (
    <main className="page">
      {topBar}
      <header className="book card">
        <div>
          <p className="eyebrow">Current read</p>
          <h1>{book.title}</h1>
          <p className="book__byline">{book.authors}</p>
          <p className="muted book__progress">Page {currentPage} of {book.pageCount ?? '?'} · Daily goal {goal} pages</p>
        </div>
        <dl className="facts">
          <div><dt>Genre</dt><dd>{book.genre ?? '—'}</dd></div>
          <div><dt>Format</dt><dd>{book.format ?? '—'}</dd></div>
          <div><dt>Published</dt><dd>{book.publishedDate ?? '—'}</dd></div>
          <div><dt>Avg rating</dt><dd>{book.averageRating ?? '—'}</dd></div>
          <div><dt>ISBN</dt><dd>{book.isbn ?? '—'}</dd></div>
          <div><dt>ASIN</dt><dd>{book.asin ?? '—'}</dd></div>
        </dl>
      </header>

      <div className="garden">
        <section className="card">
          <h2>Today's leaf</h2>
          {/* The demo is shared and the server refuses its writes, so don't offer a form that can't save */}
          {me.demo ? (
            <div className="log">
              <p className="muted">This is a shared demo garden, so it's look-only. Sign up to grow a garden of your own.</p>
              <button className="link" onClick={onLogout}>Log out and make your own garden</button>
            </div>
          ) : (
            <form className="log" onSubmit={handleSubmit}>
              <label>
                Pages read this sitting
                <input type="number" min={1} max={2000} required value={pagesRead} onChange={(e) => setPagesRead(e.target.value)} />
              </label>
              <label>
                What pulled you forward?
                <textarea required maxLength={2000} rows={2} value={pulledForward} onChange={(e) => setPulledForward(e.target.value)} />
              </label>
              <label>
                What dragged?
                <textarea required maxLength={2000} rows={2} value={dragged} onChange={(e) => setDragged(e.target.value)} />
              </label>
              <button className="primary" type="submit" disabled={saving}>{saving ? 'Growing…' : 'Grow a leaf'}</button>
              {saveError && <p role="alert" className="error">{saveError}</p>}
            </form>
          )}
        </section>

        <section className="card">
          <h2>The cluster so far</h2>
          {sessions.length === 0 ? (
            <p className="muted">No leaves yet. Log a sitting to grow the first one.</p>
          ) : (
            <Cluster sessions={sessions} today={today} />
          )}
        </section>
      </div>

      {sessions.length > 0 && (
        <section className="card">
          <h2>Reflections</h2>
          <ol className="entries">
            {[...sessions].reverse().map((s) => (
              <li key={s.id}>
                <p className="eyebrow">{s.localDate} · <strong>{s.pagesRead}</strong> / {s.goalPages} pages</p>
                <p><span className="muted">Pulled forward:</span> {s.pulledForward}</p>
                <p><span className="muted">Dragged:</span> {s.dragged}</p>
              </li>
            ))}
          </ol>
        </section>
      )}
    </main>
  )
}
