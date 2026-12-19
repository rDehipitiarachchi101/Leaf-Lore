import { describe, expect, it } from 'vitest'
import { leafPosition, type Point } from './leafPosition'
import { armCurve, armLeaves, armStep } from './spiralArm'

const FIBONACCI = [1, 2, 3, 5, 8, 13, 21, 34, 55, 89, 144]
const radius = (p: Point) => Math.hypot(p.x, p.y)

/** Shortest distance from p to the segment a–b. */
function distanceToSegment(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const lengthSq = dx * dx + dy * dy
  const t = lengthSq === 0 ? 0 : Math.min(1, Math.max(0, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lengthSq))
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy))
}

function distanceToPolyline(p: Point, line: Point[]): number {
  let best = Infinity
  for (let j = 0; j + 1 < line.length; j++) best = Math.min(best, distanceToSegment(p, line[j], line[j + 1]))
  return best
}

describe('armStep', () => {
  it('is always a Fibonacci number no bigger than the newest leaf index', () => {
    for (let n = 2; n <= 300; n++) {
      const step = armStep(n)
      expect(FIBONACCI).toContain(step)
      expect(step).toBeLessThanOrEqual(n - 1)
    }
  })

  it('is 1 when there are too few leaves for a longer step', () => {
    expect(armStep(0)).toBe(1)
    expect(armStep(1)).toBe(1)
    expect(armStep(2)).toBe(1)
  })

  it('picks the step whose sweep is closest to the target', () => {
    const expected: Record<number, number> = { 3: 2, 6: 3, 10: 3, 14: 5, 50: 8, 100: 13, 500: 21, 100000: 144 }
    for (const [n, step] of Object.entries(expected)) expect(armStep(Number(n))).toBe(step)
  })
})

describe('armLeaves', () => {
  it('walks back from the newest leaf by the step', () => {
    expect(armLeaves(10)).toEqual([9, 6, 3, 0])
  })

  it('handles one leaf and no leaves', () => {
    expect(armLeaves(1)).toEqual([0])
    expect(armLeaves(0)).toEqual([])
  })

  it('starts at the newest leaf, keeps a constant gap and gets as close to the center as it can', () => {
    for (const n of [3, 6, 14, 50, 100, 500]) {
      const leaves = armLeaves(n)
      const step = armStep(n)
      expect(leaves[0]).toBe(n - 1)
      for (let u = 1; u < leaves.length; u++) expect(leaves[u - 1] - leaves[u]).toBe(step)
      const lastLeaf = leaves[leaves.length - 1]
      expect(lastLeaf).toBeGreaterThanOrEqual(0)
      expect(lastLeaf).toBeLessThan(step)
    }
  })
})

describe('armCurve', () => {
  it('is empty when there is nothing to connect', () => {
    expect(armCurve(0, 10)).toEqual([])
    expect(armCurve(1, 10)).toEqual([])
  })

  it('starts at the newest leaf and ends at the center', () => {
    for (const n of [2, 3, 10, 14, 50, 100]) {
      for (const k of [1, 12]) {
        const curve = armCurve(n, k)
        const newest = leafPosition(n - 1, k)
        expect(curve[0].x).toBeCloseTo(newest.x, 9)
        expect(curve[0].y).toBeCloseTo(newest.y, 9)
        expect(curve[curve.length - 1].x).toBeCloseTo(0, 9)
        expect(curve[curve.length - 1].y).toBeCloseTo(0, 9)
      }
    }
  })

  it('has ceil(steps × samplesPerStep) + 1 points', () => {
    for (const n of [2, 10, 14, 100]) {
      const steps = (n - 1) / armStep(n)
      for (const samples of [1, 7, 48]) {
        expect(armCurve(n, 1, samples)).toHaveLength(Math.ceil(steps * samples) + 1)
      }
    }
  })

  it('lands exactly on each arm leaf when the steps divide evenly', () => {
    // 10 leaves: step 3, so (10 − 1) / 3 = 3 whole steps and sample u·48 is arm leaf u
    const k = 9
    const curve = armCurve(10, k, 48)
    armLeaves(10).forEach((leaf, u) => {
      const expected = leafPosition(leaf, k)
      expect(curve[u * 48].x).toBeCloseTo(expected.x, 9)
      expect(curve[u * 48].y).toBeCloseTo(expected.y, 9)
    })
  })

  it('passes through every arm leaf when the steps do not divide evenly', () => {
    // The samples are spread evenly over a fractional number of steps, so they don't fall
    // exactly on whole steps; the leaves still lie on the line between neighbouring samples.
    for (const n of [14, 100, 500]) {
      const k = 10
      const curve = armCurve(n, k)
      for (const leaf of armLeaves(n)) {
        expect(distanceToPolyline(leafPosition(leaf, k), curve)).toBeLessThan(1e-3 * k)
      }
    }
  })

  it('moves steadily inward, never past the newest leaf', () => {
    for (const n of [3, 10, 14, 50, 100, 500]) {
      const k = 4
      const radii = armCurve(n, k).map(radius)
      const outer = k * Math.sqrt(n - 1)
      for (let j = 0; j < radii.length; j++) {
        expect(radii[j]).toBeGreaterThanOrEqual(0)
        expect(radii[j]).toBeLessThanOrEqual(outer + 1e-9)
        if (j > 0) expect(radii[j]).toBeLessThanOrEqual(radii[j - 1] + 1e-9)
      }
    }
  })
})
