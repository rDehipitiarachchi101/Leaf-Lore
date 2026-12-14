import { describe, expect, it } from 'vitest'
import { GOLDEN_ANGLE, leafPosition, type Point } from './leafPosition'

const radius = (p: Point) => Math.hypot(p.x, p.y)

/** b − a as a turn in [0, 2π), so angles that differ by whole turns compare equal. */
function angleDiff(a: number, b: number): number {
  const turn = 2 * Math.PI
  return (((b - a) % turn) + turn) % turn
}

describe('GOLDEN_ANGLE', () => {
  it('is π(3 − √5) radians, about 137.508°', () => {
    expect(GOLDEN_ANGLE).toBeCloseTo(Math.PI * (3 - Math.sqrt(5)), 12)
    expect((GOLDEN_ANGLE * 180) / Math.PI).toBeCloseTo(137.508, 3)
  })
})

describe('leafPosition', () => {
  it('puts leaf 0 at the center', () => {
    for (const k of [1, 7.5, 20]) {
      const p = leafPosition(0, k)
      expect(p.x).toBeCloseTo(0, 12)
      expect(p.y).toBeCloseTo(0, 12)
    }
  })

  it('places leaf i at radius k·√i, fractional i included', () => {
    const k = 6
    for (const i of [1, 2, 2.5, 10, 100]) {
      expect(radius(leafPosition(i, k))).toBeCloseTo(k * Math.sqrt(i), 9)
    }
  })

  it('doubles the radius when the leaf index is four times larger (square-root law)', () => {
    for (const i of [1, 3, 25]) {
      expect(radius(leafPosition(4 * i, 5))).toBeCloseTo(2 * radius(leafPosition(i, 5)), 9)
    }
  })

  it('scales linearly with k', () => {
    for (const i of [1, 7, 42]) {
      const small = leafPosition(i, 3)
      const big = leafPosition(i, 6)
      expect(big.x).toBeCloseTo(2 * small.x, 9)
      expect(big.y).toBeCloseTo(2 * small.y, 9)
    }
  })

  it('turns consecutive leaves exactly one golden angle apart', () => {
    for (let i = 1; i <= 20; i++) {
      const a = leafPosition(i, 1)
      const b = leafPosition(i + 1, 1)
      expect(angleDiff(Math.atan2(a.y, a.x), Math.atan2(b.y, b.x))).toBeCloseTo(GOLDEN_ANGLE, 9)
    }
  })
})
