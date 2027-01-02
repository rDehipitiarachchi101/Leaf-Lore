import type { Session } from './api'
import { Leaf } from './Leaf'
import { leafPosition } from './leafPosition'
import { Twig } from './Twig'

const SPACING = 14 // k in the spiral formula, as in Cluster
const RADIUS = 82 // the outermost stem, plus a full-size leaf and its shadow
const GOAL = 20

/** Eight made-up sittings: enough for a small cluster, with a few short days among them. */
const sittings: Session[] = [20, 14, 20, 20, 20, 11, 20, 20].map((pagesRead, id) => ({
  id, localDate: '', loggedAt: '', pagesRead, goalPages: GOAL, pulledForward: '', dragged: '',
}))
const placed = sittings.map((session, i) => ({ session, ...leafPosition(i, SPACING) }))
const nothing = () => {}

/** A picture of what the app grows, on a sheet of paper with a made-up reflection. Only decoration: inert takes it away from the mouse, the keyboard and screen readers. */
export function LoginCluster() {
  return (
    <div className="login__cluster" inert aria-hidden="true">
      <svg viewBox={`${-RADIUS} ${-RADIUS} ${2 * RADIUS} ${2 * RADIUS}`}>
        <g filter="url(#relief)">
          {placed.map(({ session, x, y }, i) => <Twig key={session.id} x={x} y={y} bend={i % 2 === 0 ? 1 : -1} />)}
          <circle r={4.2} className="twig" />
        </g>
        {placed.map(({ session, x, y }) => (
          <Leaf key={session.id} session={session} x={x} y={y} isToday={false} open={false} tabStop={false} onToggle={nothing} onShow={nothing} />
        ))}
      </svg>
      <p>One more lantern lit</p>
    </div>
  )
}
