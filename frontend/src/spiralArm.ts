import { GOLDEN_ANGLE, type Point } from './leafPosition'

// The arms your eye sees in a phyllotactic spiral join every F-th leaf, where F is a Fibonacci
// number: F golden angles come out to almost exactly a whole number of turns, so leaves
// i, i−F, i−2F, … line up along a gentle curve. This builds that curve from the newest leaf back
// to the center, for the glass cord to follow.

const FIBONACCI = [1, 2, 3, 5, 8, 13, 21, 34, 55, 89, 144]
const TARGET_SWEEP = (140 * Math.PI) / 180 // a pleasing amount of curve for the whole arm

/** How far the arm turns per step of F leaves: F golden angles minus the nearest whole turns. */
function driftPerStep(step: number): number {
  const turn = step * GOLDEN_ANGLE
  return turn - 2 * Math.PI * Math.round(turn / (2 * Math.PI))
}

/** The Fibonacci step whose arm, from the newest leaf to the center, sweeps closest to the target. */
export function armStep(leafCount: number): number {
  const last = leafCount - 1
  let best = 1
  for (const step of FIBONACCI) {
    if (step > last) break
    const sweep = Math.abs(driftPerStep(step)) * (last / step)
    const bestSweep = Math.abs(driftPerStep(best)) * (last / best)
    if (Math.abs(sweep - TARGET_SWEEP) < Math.abs(bestSweep - TARGET_SWEEP)) best = step
  }
  return best
}

/** Indices of the leaves the arm passes through, newest first. */
export function armLeaves(leafCount: number): number[] {
  const step = armStep(leafCount)
  const leaves: number[] = []
  for (let i = leafCount - 1; i >= 0; i -= step) leaves.push(i)
  return leaves
}

/**
 * Points along the arm, from the newest leaf (index leafCount − 1) to the center.
 * u counts steps of F leaves; at whole u the point is exactly leafPosition(newest − u·F, k),
 * because the angles differ only by whole turns. In between, the radius follows k·√i and
 * the angle drifts smoothly, so the curve passes through every leaf on the arm.
 */
export function armCurve(leafCount: number, k: number, samplesPerStep = 48): Point[] {
  const last = leafCount - 1
  if (last < 1) return []
  const step = armStep(leafCount)
  const drift = driftPerStep(step)
  const steps = last / step
  const total = Math.ceil(steps * samplesPerStep)
  const points: Point[] = []
  for (let j = 0; j <= total; j++) {
    const u = (j / total) * steps
    const index = Math.max(last - u * step, 0)
    const angle = last * GOLDEN_ANGLE - u * drift
    const radius = k * Math.sqrt(index)
    points.push({ x: radius * Math.cos(angle), y: radius * Math.sin(angle) })
  }
  return points
}
