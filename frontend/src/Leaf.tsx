import type { Session } from './api'
import { OAK_HALF, OAK_VEINS } from './leafShape'

type LeafProps = {
  session: Session
  x: number
  y: number
  isToday: boolean
}

/**
 * Size and paleness come from pages read ÷ the goal snapshot stored with the session,
 * so a leaf keeps its look even if the goal changes later.
 *
 * Lighting: the leaf is folded along its midrib. Whichever half faces the light
 * (top left of the page) is drawn in the lit tone, the other in shade, so every leaf
 * in the cluster agrees on where the light is coming from.
 */
export function Leaf({ session, x, y, isToday }: LeafProps) {
  const ratio = Math.min(session.pagesRead / session.goalPages, 1)
  const met = session.pagesRead >= session.goalPages
  const scale = 0.55 + 0.45 * ratio
  const opacity = met ? 1 : 0.45 + 0.4 * ratio
  // Point the leaf away from the cluster's center
  const radians = x === 0 && y === 0 ? -Math.PI / 2 : Math.atan2(y, x)
  const degrees = (radians * 180) / Math.PI

  // Outward side of the upper half, rotated into page space: (sin θ, -cos θ).
  // It faces a top-left light when its dot product with (-1, -1) is positive.
  const upperHalfLit = Math.cos(radians) - Math.sin(radians) > 0
  const upperClass = upperHalfLit ? 'leaf__lit' : 'leaf__shade'
  const lowerClass = upperHalfLit ? 'leaf__shade' : 'leaf__lit'

  return (
    <g
      transform={`translate(${x} ${y}) rotate(${degrees}) scale(${scale})`}
      opacity={opacity}
      className={['leaf', isToday && 'leaf--today', !met && 'leaf--short'].filter(Boolean).join(' ')}
    >
      <title>{`${session.localDate}: ${session.pagesRead} of ${session.goalPages} pages`}</title>
      <g filter={isToday ? 'url(#leaf-paper-lifted)' : 'url(#leaf-paper)'}>
        <path d={OAK_HALF} className={upperClass} />
        <path d={OAK_HALF} transform="scale(1 -1)" className={lowerClass} />
        <path d={OAK_VEINS} className="leaf__vein" />
        <path d={OAK_VEINS} transform="scale(1 -1)" className="leaf__vein" />
        <path d="M-5,0 L2,0" className="leaf__stem" />
      </g>
      <path
        d="M1,0 L37,0"
        className={isToday ? 'leaf__rib leaf__rib--foil' : 'leaf__rib'}
        filter={isToday ? 'url(#foil-line)' : undefined}
      />
    </g>
  )
}
