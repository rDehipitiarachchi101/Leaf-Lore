/** Display text in gold foil: an SVG <text> lit by the #foil filter. */
export function FoilText({ children, className }: { children: string; className?: string }) {
  return (
    <svg className={['foil-text', className].filter(Boolean).join(' ')} viewBox="0 0 400 64" role="img" aria-label={children}>
      <text x="200" y="48" textAnchor="middle" filter="url(#foil)">
        {children}
      </text>
    </svg>
  )
}
