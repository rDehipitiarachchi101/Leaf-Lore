/** Twig thickness at the cluster's center and where it meets a leaf, in cluster units. */
const BASE_WIDTH = 3.4
const TIP_WIDTH = 0.9

/**
 * A tapered twig from the cluster's center (0,0) out to a leaf's stem at (x, y).
 * Drawn lying along +x and rotated into place, so the driftwood grain filter
 * (noise stretched along x) always runs the length of the wood.
 */
export function Twig({ x, y, bend }: { x: number; y: number; bend: number }) {
  const length = Math.hypot(x, y)
  if (length < 1) return null
  const degrees = (Math.atan2(y, x) * 180) / Math.PI
  const mid = length / 2
  const b = bend * Math.min(length * 0.08, 4) // a gentle, length-relative curve
  const outline =
    `M0,${-BASE_WIDTH} Q${mid},${b - (BASE_WIDTH + TIP_WIDTH) / 2} ${length},${-TIP_WIDTH} ` +
    `L${length},${TIP_WIDTH} Q${mid},${b + (BASE_WIDTH + TIP_WIDTH) / 2} 0,${BASE_WIDTH} Z`
  // A few pale grain highlights along the wood; the relief filter raises them into ridges
  const grain = [-0.45, 0.1, 0.55]
    .map((t) => `M${length * 0.06},${t * BASE_WIDTH} Q${mid},${b + t * (BASE_WIDTH + TIP_WIDTH) / 2} ${length * 0.9},${t * TIP_WIDTH}`)
    .join(' ')

  return (
    <g transform={`rotate(${degrees})`} filter="url(#wood-grain)">
      <path d={outline} className="twig" />
      <path d={grain} className="twig__grain" />
    </g>
  )
}
