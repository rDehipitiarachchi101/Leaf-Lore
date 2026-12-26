import { useEffect, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react'
import type { Session } from './api'
import { GlassCord } from './GlassCord'
import { Leaf } from './Leaf'
import { leafPosition } from './leafPosition'
import { SessionEntry } from './SessionEntry'
import { Twig } from './Twig'

const SPACING = 14 // k in the spiral formula
const PAD = 52 // room for a full-size leaf and its shadow around the outermost stems

/** One book's cluster: one leaf per session, placed by leafPosition(i). Tapping a leaf shows its reflection. */
export function Cluster({ sessions, today }: { sessions: Session[]; today: string }) {
  // The id, not the session: the list is re-fetched after each new sitting
  const [openId, setOpenId] = useState<number | null>(null)
  // One Tab stop for the whole cluster, or a year of sittings is 365 of them. It starts on the newest leaf
  const [lastUsedId, setLastUsedId] = useState<number | null>(null)
  const tabStopId = lastUsedId ?? sessions.at(-1)?.id
  const openSession = sessions.find((s) => s.id === openId)

  // On the document, because focus may have left the leaf by the time Escape is pressed
  useEffect(() => {
    function closeOnEscape(e: KeyboardEvent) {
      if (e.key === 'Escape') setOpenId(null)
    }
    document.addEventListener('keydown', closeOnEscape)
    return () => document.removeEventListener('keydown', closeOnEscape)
  }, [])

  /** Arrow keys walk the leaves in reading order; Home and End jump to the oldest and newest. */
  function moveFocus(e: ReactKeyboardEvent<SVGSVGElement>) {
    if (e.altKey || e.ctrlKey || e.metaKey) return
    const leaves = [...e.currentTarget.querySelectorAll<SVGGElement>('.leaf-button')]
    const from = leaves.findIndex((l) => l === e.target)
    const steps: Record<string, number> = {
      ArrowRight: from + 1, ArrowDown: from + 1, ArrowLeft: from - 1, ArrowUp: from - 1, Home: 0, End: leaves.length - 1,
    }
    if (from === -1 || !(e.key in steps)) return
    e.preventDefault() // these keys would scroll the page
    const to = Math.max(0, Math.min(steps[e.key], leaves.length - 1))
    leaves[to].focus()
    setLastUsedId(sessions[to].id)
    setOpenId(sessions[to].id)
  }

  const placed = sessions.map((s, i) => ({ s, ...leafPosition(i, SPACING) }))

  // Fit the view to wherever the leaves ended up, so any placement rule stays visible
  const xs = placed.map((p) => p.x).concat(0)
  const ys = placed.map((p) => p.y).concat(0)
  const minX = Math.min(...xs) - PAD
  const minY = Math.min(...ys) - PAD
  const width = Math.max(...xs) - minX + PAD
  const height = Math.max(...ys) - minY + PAD

  return (
    <>
      <svg
        className="cluster"
        viewBox={`${minX} ${minY} ${width} ${height}`}
        role="group"
        aria-label={`${sessions.length} reading session${sessions.length === 1 ? '' : 's'} on this book`}
        onKeyDown={moveFocus}
      >
        {/* The branch: one twig out to each leaf, lit and shadowed as one piece of wood */}
        <g filter={placed.length < 3 ? 'url(#relief-small)' : 'url(#relief)'}>
          {placed.map(({ s, x, y }, i) => (
            <Twig key={s.id} x={x} y={y} bend={i % 2 === 0 ? 1 : -1} />
          ))}
          <circle r={4.2} className="twig twig__knot" />
        </g>
        {placed.map(({ s, x, y }) => (
          <Leaf
            key={s.id}
            session={s}
            x={x}
            y={y}
            isToday={s.localDate === today}
            open={s.id === openId}
            tabStop={s.id === tabStopId}
            onToggle={() => {
              setLastUsedId(s.id)
              setOpenId((id) => (id === s.id ? null : s.id))
            }}
            onShow={() => setOpenId(s.id)}
          />
        ))}
        {/* On top: it's clear glass, so the leaves show through it */}
        <GlassCord leafCount={placed.length} k={SPACING} />
      </svg>
      {/* Always here, so screen readers announce the note when it appears inside */}
      <div role="status">
        {openSession && (
          <div className="leaf-note">
            <SessionEntry session={openSession} />
          </div>
        )}
      </div>
    </>
  )
}
