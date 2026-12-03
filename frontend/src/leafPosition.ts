// The phyllotactic spiral: how sunflower seeds and pinecone scales are packed.
//
// Leaf i sits at angle i × golden angle and radius k × √i from the cluster's center.
// Works for fractional i too (e.g. 2.5 lands halfway between leaf 2 and leaf 3 along the curve),
// which is how the glass cord traces a smooth line through every leaf in order.

export type Point = { x: number; y: number }

/**
 * The golden angle, ≈ 137.508°: the full turn split in the golden ratio.
 * Written as π(3 − √5) radians because Math.cos/Math.sin take radians, not degrees.
 *
 * Why this angle: it's as far from any simple fraction of a turn as an angle can be.
 * With 120° (1/3 of a turn) every third leaf would land on the same ray and you'd get three
 * straight spokes; with 137.5° no two leaves ever line up, so the cluster fills in evenly
 * however many sessions there are.
 */
export const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5))

export function leafPosition(i: number, k: number): Point {
  const angle = i * GOLDEN_ANGLE

  // √i, not i: the area of a disc grows with r², so r ∝ √i gives every leaf the same
  // share of area and the cluster stays evenly dense instead of thinning out at the edge.
  // Leaf 0 gets radius 0: the first session sits at the center.
  const radius = k * Math.sqrt(i)

  // Polar → Cartesian. SVG's y axis points down the screen, so increasing angles
  // turn clockwise on screen (they'd turn counter-clockwise on a math-class graph).
  return { x: radius * Math.cos(angle), y: radius * Math.sin(angle) }
}
