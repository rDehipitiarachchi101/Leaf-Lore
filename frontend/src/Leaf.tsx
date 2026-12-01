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
 * Texture: the veins are drawn paler than the leaf, and the #relief filter reads pale lines
 * as raised ridges. The filter sits on the outer, unrotated group so every leaf is lit
 * from the same top-left light, whichever way it points.
 */
export function Leaf({ session, x, y, isToday }: LeafProps) {
  const ratio = Math.min(session.pagesRead / session.goalPages, 1)
  const met = session.pagesRead >= session.goalPages
  const scale = 0.55 + 0.45 * ratio
  const opacity = met ? 1 : 0.5 + 0.35 * ratio
  // Point the leaf away from the cluster's center
  const radians = x === 0 && y === 0 ? -Math.PI / 2 : Math.atan2(y, x)
  const orient = `rotate(${(radians * 180) / Math.PI}) scale(${scale})`

  // The half whose outward side faces the top-left light gets the lighter tone (a gentle fold)
  const upperHalfLit = Math.cos(radians) - Math.sin(radians) > 0
  const upperClass = upperHalfLit ? 'leaf__lit' : 'leaf__shade'
  const lowerClass = upperHalfLit ? 'leaf__shade' : 'leaf__lit'

  return (
    <g
      transform={`translate(${x} ${y})`}
      opacity={opacity}
      className={['leaf', isToday && 'leaf--today', !met && 'leaf--short'].filter(Boolean).join(' ')}
    >
      <title>{`${session.localDate}: ${session.pagesRead} of ${session.goalPages} pages`}</title>
      <g filter={isToday ? 'url(#relief-lifted)' : 'url(#relief)'}>
        <g transform={orient}>
          <path d={OAK_HALF} className={upperClass} />
          <path d={OAK_HALF} transform="scale(1 -1)" className={lowerClass} />
          <path d={OAK_VEINS} className="leaf__vein" />
          <path d={OAK_VEINS} transform="scale(1 -1)" className="leaf__vein" />
          <path d="M-1,0 L37,0" className="leaf__rib" />
        </g>
      </g>
      {isToday && (
        <g transform={orient}>
          <path d="M1,0 L37,0" className="leaf__rib leaf__rib--foil" filter="url(#foil-line)" />
        </g>
      )}
    </g>
  )
}
