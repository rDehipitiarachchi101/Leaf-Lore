/** Shown when no complete answer came from the server, so there is nothing to say about the reader's garden yet. */
export function Unreachable({ onRetry }: { onRetry: () => void }) {
  return (
    <section className="card">
      <div className="log">
        <p role="alert">Can't reach the server</p>
        <p className="muted">Try again in a moment.</p>
        <button className="primary" onClick={onRetry}>Try again</button>
      </div>
    </section>
  )
}
