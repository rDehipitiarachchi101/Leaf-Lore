import type { Session } from './api'
import { pages } from './pages'

/** What one sitting says: its date, pages and both reflections. The parent decides the layout. */
export function SessionEntry({ session }: { session: Session }) {
  return (
    <>
      <p className="eyebrow">{session.localDate} · <strong>{session.pagesRead}</strong> / {pages(session.goalPages)}</p>
      <p className="reflection"><span className="muted">Pulled forward:</span> {session.pulledForward}</p>
      <p className="reflection"><span className="muted">Dragged:</span> {session.dragged}</p>
    </>
  )
}
