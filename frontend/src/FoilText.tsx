/** Display text in gold foil: an SVG <text> lit by the #foil filter. Small is for the top bar, flush with its left edge. */
export function FoilText({ children, small = false }: { children: string; small?: boolean }) {
  return (
    <svg className={small ? 'foil-text foil-text--small' : 'foil-text'} viewBox={small ? '0 0 230 64' : '0 0 400 64'} role="img" aria-label={children}>
      <text x={small ? 0 : 200} y="48" textAnchor={small ? 'start' : 'middle'} filter="url(#foil)">
        {children}
      </text>
    </svg>
  )
}
