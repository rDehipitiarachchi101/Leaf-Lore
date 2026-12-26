import type { KeyboardEvent } from 'react'
import type { Session } from './api'
import { OAK_HALF, OAK_VEINS } from './leafShape'
import { pages } from './pages'

type LeafProps = {
  session: Session
  x: number
  y: number
  isToday: boolean
  open: boolean // this leaf's reflection is showing
  tabStop: boolean // Tab lands on this leaf; Cluster's arrow keys reach the others
  onToggle: () => void
  onShow: () => void
}

/**
 * Size and paleness come from pages read ÷ the goal snapshot stored with the session,
 * so a leaf keeps its look even if the goal changes later.
 *
 * Texture: the veins are drawn paler than the leaf, and the #relief filter reads pale lines
 * as raised ridges. The filter sits on the outer, unrotated group so every leaf is lit
 * from the same top-left light, whichever way it points.
 *
 * SVG can't contain a real <button>, so the group takes the role and handles the keys a button would.
 */
export function Leaf({ session, x, y, isToday, open, tabStop, onToggle, onShow }: LeafProps) {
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

  function handleKeyDown(e: KeyboardEvent) {
    if (e.key !== 'Enter' && e.key !== ' ') return
    e.preventDefault() // Space would scroll the page
    if (!e.repeat) onToggle()
  }

  // Tab's key-up lands on the leaf that Tab just moved to. Not onFocus: a mouse click focuses the leaf
  // before it clicks it, so opening on focus would let that same click close it again.
  function handleKeyUp(e: KeyboardEvent) {
    if (e.key === 'Tab') onShow()
  }

  return (
    <g
      className="leaf-button"
      transform={`translate(${x} ${y})`}
      role="button"
      tabIndex={tabStop ? 0 : -1}
      aria-expanded={open}
      onClick={onToggle}
      onKeyDown={handleKeyDown}
      onKeyUp={handleKeyUp}
    >
      <title>{`${session.localDate}: ${session.pagesRead} of ${pages(session.goalPages)}`}</title>
      <g
        opacity={opacity}
        className={['leaf', isToday && 'leaf--today', !met && 'leaf--short'].filter(Boolean).join(' ')}
      >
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
      {/* Marks the open or focused leaf. Outside the group above, so a pale leaf's ring isn't dimmed */}
      <g transform={orient}>
        <ellipse cx={20} rx={24} ry={12} className="leaf-button__ring" />
      </g>
    </g>
  )
}
