import { useEffect, useRef, useState, type FormEvent } from 'react'
import { flushSync } from 'react-dom'
import { ApiError, getCurrentRead, getGoal, getSessions, localToday, logSession, type CurrentRead, type Me, type Session } from './api'
import { BookTitle } from './BookTitle'
import { Cluster } from './Cluster'
import { DemoNote } from './DemoNote'
import { FoilText } from './FoilText'
import { LogoutButton } from './LogoutButton'
import { pages } from './pages'
import { SessionEntry } from './SessionEntry'
import { ThemePicker } from './ThemePicker'
import { Unreachable } from './Unreachable'

// The list starts with the newest few: a year of sittings would make the page tens of thousands of pixels tall
const FIRST_REFLECTIONS = 10
const MORE_REFLECTIONS = 20

export function LogPage({ me, onLogout }: { me: Me; onLogout: () => void | Promise<void> }) {
  const [currentRead, setCurrentRead] = useState<CurrentRead | null>(null)
  const [goal, setGoal] = useState<number | null>(null)
  const [sessions, setSessions] = useState<Session[]>([])
  const [loadError, setLoadError] = useState<string | null>(null)
  const [unreachable, setUnreachable] = useState(false)
  const [noCurrentRead, setNoCurrentRead] = useState(false)

  const [pagesRead, setPagesRead] = useState('')
  const [pulledForward, setPulledForward] = useState('')
  const [dragged, setDragged] = useState('')
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [reflectionsShown, setReflectionsShown] = useState(FIRST_REFLECTIONS)
  const reflections = useRef<HTMLOListElement>(null)

  const today = localToday()

  // 1. Bootstrap: what book are we logging against, and what's the goal?
  // 2. Read back this book's saved sessions so the cluster reflects the database.
  // Show nothing until both are in: without its sessions, a garden looks like it has no leaves.
  function load() {
    Promise.all([getCurrentRead(), getGoal()])
      .then(async ([read, g]) => {
        const saved = await getSessions(read.book)
        setCurrentRead(read)
        setGoal(g.dailyPageGoal)
        setSessions(saved)
      })
      .catch((e: unknown) => {
        if (!(e instanceof ApiError)) setUnreachable(true)
        else if (e.status === 404) setNoCurrentRead(true)
        else setLoadError(e.message)
      })
  }

  useEffect(load, [])

  function retry() {
    setUnreachable(false)
    load()
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    if (!currentRead) return
    setSaving(true)
    setSaveError(null)
    try {
      await logSession({ pagesRead: Number(pagesRead), localDate: today, pulledForward, dragged })
    } catch (err) {
      // Without an answer the sitting may or may not be stored, so never resend it: let the reader check first.
      // In a new tab, because reloading this one would lose what they typed
      setSaveError(
        err instanceof ApiError
          ? err.message
          : "The server didn't answer, so this sitting may already be saved. Before you try again, open Leaf & Lore in a new tab and check your reflections.",
      )
      setSaving(false)
      return
    }
    // Saved, so clear the form now: if the re-read below fails, a full form would invite saving it twice
    setPagesRead('')
    setPulledForward('')
    setDragged('')
    try {
      // Re-fetch rather than appending locally: what's drawn is what the server stored
      setSessions(await getSessions(currentRead.book))
    } catch {
      setSaveError("Your sitting is saved, but the page couldn't show it. Reload to see it.")
    } finally {
      setSaving(false)
    }
  }

  function showMoreReflections() {
    flushSync(() => setReflectionsShown(reflectionsShown + MORE_REFLECTIONS)) // now, so the new entries exist below
    // The last click removes the button: move the keyboard to the first new entry instead of losing its place
    if (reflectionsShown + MORE_REFLECTIONS >= sessions.length) {
      reflections.current?.querySelectorAll('li')[reflectionsShown]?.focus()
    }
  }

  const topBar = (
    <nav className="topbar">
      <FoilText small>Leaf & Lore</FoilText>
      <span className="topbar__who">
        <ThemePicker />
        <span>
          {me.displayName}
          {me.demo && ' · demo'}
        </span>
      </span>
      <span className="topbar__out">
        <LogoutButton onLogout={onLogout}>Log out</LogoutButton>
      </span>
    </nav>
  )

  if (loadError) return <main className="page">{topBar}<p role="alert">Couldn't load: {loadError}</p></main>
  if (unreachable) return <main className="page">{topBar}<Unreachable onRetry={retry} /></main>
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
  const totalRead = sessions.reduce((sum, s) => sum + s.pagesRead, 0)
  const currentPage = currentRead.startingPage + totalRead
  const progress =
    book.pageCount === null
      ? `Page ${currentPage}`
      : currentPage > book.pageCount && totalRead > 0
        ? `${pages(totalRead)} read` // editions differ in length, so this is allowed, but "Page 331 of 312" is nonsense
        : `Page ${currentPage}${currentPage > book.pageCount ? '' : ` of ${book.pageCount}`}`
  const facts = [
    ['Genre', book.genre],
    ['Format', book.format],
    ['Published', book.publishedDate],
  ].filter(([, value]) => value !== null && value.trim() !== '')
  const reflectionsLeft = sessions.length - reflectionsShown

  return (
    <main className="page">
      {topBar}
      <header className="book card">
        <div>
          <p className="eyebrow">Current read</p>
          <BookTitle title={book.title} />
          <p className="book__byline">{book.authors.trim() || 'Unknown author'}</p>
          <p className="muted book__progress">{progress} · Daily goal {pages(goal)}</p>
        </div>
        {facts.length > 0 && (
          <dl className="facts">
            {facts.map(([name, value]) => (
              <div key={name}><dt>{name}</dt><dd>{value}</dd></div>
            ))}
          </dl>
        )}
      </header>

      <div className="garden">
        <section className="card">
          <h2>The cluster so far</h2>
          {sessions.length === 0 ? (
            <p className="muted">No leaves yet. Log a sitting to grow the first one.</p>
          ) : (
            <>
              <p className="tap-hint">
                Tap a leaf to reread that{' '}
                <span>sitting.<svg viewBox="0 0 26 24" aria-hidden="true"><path d="M2 4 C12 2 20 8 19 20 M13.5 15 L19 21 L23.5 14" /></svg></span>
              </p>
              <Cluster sessions={sessions} today={today} />
            </>
          )}
        </section>

        <section className="card">
          <h2>Today's leaf</h2>
          {/* The demo is shared and the server refuses its writes, so don't offer a form that can't save */}
          {me.demo ? (
            <DemoNote onLogout={onLogout} />
          ) : (
            <form className="log" onSubmit={handleSubmit}>
              <label>
                Pages read this sitting
                <input type="number" inputMode="numeric" min={1} max={2000} required value={pagesRead} onChange={(e) => setPagesRead(e.target.value)} />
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
      </div>

      {sessions.length > 0 && (
        <section className="card">
          <h2>Reflections</h2>
          <ol className="entries" ref={reflections}>
            {[...sessions].reverse().slice(0, reflectionsShown).map((s) => (
              <li key={s.id} tabIndex={-1}>
                <SessionEntry session={s} />
              </li>
            ))}
          </ol>
          {reflectionsLeft > 0 && (
            <button onClick={showMoreReflections}>
              Show more ({reflectionsLeft} left)
            </button>
          )}
        </section>
      )}
    </main>
  )
}
