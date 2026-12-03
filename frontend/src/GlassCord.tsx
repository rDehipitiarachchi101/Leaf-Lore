import type { Point } from './leafPosition'
import { armCurve, armLeaves } from './spiralArm'
import { leafPosition } from './leafPosition'

const COIL_RADIUS = 3.2 // how far each loop swings out from the arm
const COIL_PITCH = 5.4 // distance along the arm between loops
const STEP = 0.3 // resampling distance; small enough for round loops

/** Re-space a polyline so its points sit an equal distance apart along its length. */
function resample(points: Point[], step: number): Point[] {
  const out: Point[] = [points[0]]
  let carry = 0
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]
    const b = points[i]
    const length = Math.hypot(b.x - a.x, b.y - a.y)
    let at = step - carry
    while (at <= length) {
      const t = at / length
      out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t })
      at += step
    }
    carry = length - (at - step)
  }
  return out
}

/**
 * Wrap a phone-cord coil around a path: a small circle rides along the path while spinning,
 * and because it spins faster than it moves forward, its trace curls into loops.
 * The loops shrink to nothing at both ends so the cord meets the leaf stem and the center cleanly.
 */
function coilPath(path: Point[]): string {
  const points = resample(path, STEP)
  const totalLength = (points.length - 1) * STEP
  const parts: string[] = []
  points.forEach((p, j) => {
    const prev = points[Math.max(j - 1, 0)]
    const next = points[Math.min(j + 1, points.length - 1)]
    const dx = next.x - prev.x
    const dy = next.y - prev.y
    const len = Math.hypot(dx, dy) || 1
    const tx = dx / len
    const ty = dy / len
    const s = j * STEP
    const taper = Math.min(1, s / 5, (totalLength - s) / 5)
    const phase = (2 * Math.PI * s) / COIL_PITCH
    const along = 0.75 * COIL_RADIUS * taper * Math.cos(phase)
    const across = COIL_RADIUS * taper * Math.sin(phase)
    const x = p.x + along * tx - across * ty
    const y = p.y + along * ty + across * tx
    parts.push(`${j === 0 ? 'M' : 'L'}${x.toFixed(2)},${y.toFixed(2)}`)
  })
  return parts.join('')
}

/** A four-point sparkle star, like a glint off glass. */
function Sparkle({ x, y, size, delay }: { x: number; y: number; size: number; delay: number }) {
  const r = size
  const w = size * 0.14
  return (
    <path
      className="sparkle"
      style={{ animationDelay: `${delay}s` }}
      transform={`translate(${x} ${y})`}
      d={`M0,${-r} Q${w},${-w} ${r},0 Q${w},${w} 0,${r} Q${-w},${w} ${-r},0 Q${-w},${-w} 0,${-r} Z`}
    />
  )
}

/**
 * A clear glass cord, coiled like an old telephone cord, following one visible arm of the
 * spiral from the newest leaf back to the center: today linked back to day one.
 * The glass is layered strokes rather than gradients: a darker rim (glass looks darkest at its
 * edges), a pale see-through core, and broken white highlights toward the top-left light.
 */
export function GlassCord({ leafCount, k }: { leafCount: number; k: number }) {
  if (leafCount < 2) return null
  const d = coilPath(armCurve(leafCount, k))
  const onArm = armLeaves(leafCount).map((i) => leafPosition(i, k))
  const [newest, ...rest] = onArm

  return (
    <g className="glass-cord">
      <g filter="url(#glass-shadow)">
        <path d={d} className="glass-cord__rim" />
        <path d={d} className="glass-cord__core" />
      </g>
      <path d={d} className="glass-cord__glint" transform="translate(-0.5 -0.5)" />
      <Sparkle x={newest.x - 3} y={newest.y - 4} size={5.5} delay={0} />
      {rest
        .filter((_, i) => i % 2 === 0)
        .map((p, i) => (
          <Sparkle key={i} x={p.x + 2} y={p.y - 3} size={3.2} delay={0.9 + i * 0.7} />
        ))}
    </g>
  )
}
