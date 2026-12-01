import { OAK_HALF } from './leafShape'

/** One oak leaf (both halves) placed along a branch. */
function ShadowLeaf({ x, y, angle, size }: { x: number; y: number; angle: number; size: number }) {
  return (
    <g transform={`translate(${x} ${y}) rotate(${angle}) scale(${size})`}>
      <path d={OAK_HALF} />
      <path d={OAK_HALF} transform="scale(1 -1)" />
    </g>
  )
}

/** A branch silhouette, as if cast by window light through a plant. */
function Branch() {
  return (
    <g>
      <path d="M0,0 C60,30 120,40 200,90 C250,120 300,170 330,230" fill="none" strokeWidth="5" className="plant-shadow__stem" />
      <ShadowLeaf x={40} y={18} angle={-60} size={1.9} />
      <ShadowLeaf x={70} y={30} angle={70} size={1.6} />
      <ShadowLeaf x={120} y={44} angle={-40} size={2.2} />
      <ShadowLeaf x={150} y={58} angle={85} size={1.8} />
      <ShadowLeaf x={205} y={92} angle={-25} size={2.4} />
      <ShadowLeaf x={235} y={112} angle={95} size={2} />
      <ShadowLeaf x={280} y={160} angle={-5} size={2.1} />
      <ShadowLeaf x={300} y={185} angle={110} size={1.7} />
      <ShadowLeaf x={328} y={228} angle={55} size={1.9} />
    </g>
  )
}

/**
 * Fixed, non-interactive background: soft plant shadows drifting slowly.
 * The paper grain is a CSS layer on <body>.
 */
export function Backdrop() {
  return (
    <div className="backdrop" aria-hidden="true">
      <svg className="plant-shadow plant-shadow--top" viewBox="-20 -20 400 300">
        <Branch />
      </svg>
      <svg className="plant-shadow plant-shadow--bottom" viewBox="-20 -20 400 300">
        <Branch />
      </svg>
    </div>
  )
}
