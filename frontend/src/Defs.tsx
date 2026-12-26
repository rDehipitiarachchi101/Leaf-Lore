/**
 * Shared SVG filters, mounted once and referenced by id (url(#...)) from any SVG on the page.
 * Texture and light come from lighting/noise filters rather than color gradients.
 */
/**
 * Relief lighting: turns a flat shape into a surface and lights it from the top left.
 *
 * The filter builds a height map, then lets feDiffuseLighting shade it:
 *   - the blurred outline makes the edges curve down (the dome),
 *   - brightness of the drawing makes pale lines (veins, wood grain highlights) stand up as ridges
 *     and dark lines sink in as grooves,
 *   - low-frequency noise adds crinkle.
 * The original colors are multiplied by that light, so the shape keeps its own color.
 * Apply it to an UNROTATED group: a filter works in its element's coordinates,
 * so on a rotated leaf the light would rotate with it.
 * `margin` is the room around the shape, in percent of its size; a shadow that reaches past it is cut off straight.
 */
function Relief({ id, shadowX, shadowY, shadowBlur, margin = 30 }: { id: string; shadowX: number; shadowY: number; shadowBlur: number; margin?: number }) {
  return (
    <filter id={id} x={`${-margin}%`} y={`${-margin}%`} width={`${100 + 2 * margin}%`} height={`${100 + 2 * margin}%`} colorInterpolationFilters="sRGB">
      {/* Height map */}
      <feGaussianBlur in="SourceAlpha" stdDeviation="2" result="dome" />
      <feColorMatrix in="SourceGraphic" type="luminanceToAlpha" result="brightness" />
      <feGaussianBlur in="brightness" stdDeviation="0.3" result="ridges" />
      <feTurbulence type="fractalNoise" baseFrequency="0.32" numOctaves="3" seed="2" result="crinkleNoise" />
      <feColorMatrix in="crinkleNoise" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  1 0 0 0 0" result="crinkle" />
      <feComposite in="dome" in2="ridges" operator="arithmetic" k2="0.4" k3="0.75" result="shape" />
      <feComposite in="shape" in2="crinkle" operator="arithmetic" k2="1" k3="0.22" k4="-0.11" result="height" />

      {/* Light it from the top left, then tint the original colors by that light */}
      <feDiffuseLighting in="height" surfaceScale="3.6" diffuseConstant="1" lightingColor="#ffffff" result="light">
        <feDistantLight azimuth="225" elevation="48" />
      </feDiffuseLighting>
      <feComposite in="SourceGraphic" in2="light" operator="arithmetic" k1="1.28" result="lit" />

      {/* Fine paper grain on top */}
      <feTurbulence type="fractalNoise" baseFrequency="1.4" numOctaves="2" seed="4" result="grainNoise" />
      <feColorMatrix in="grainNoise" type="saturate" values="0" result="grainMono" />
      <feComponentTransfer in="grainMono" result="grainFaint">
        <feFuncA type="linear" slope="0.35" />
      </feComponentTransfer>
      <feComposite in="grainFaint" in2="SourceAlpha" operator="in" result="grainOnly" />
      <feBlend in="grainOnly" in2="lit" mode="multiply" result="textured" />

      {/* A crisp cast shadow down and to the right, away from the light */}
      <feGaussianBlur in="SourceAlpha" stdDeviation={shadowBlur} />
      <feOffset dx={shadowX} dy={shadowY} result="shadowShape" />
      <feFlood className="paper-shadow" />
      <feComposite in2="shadowShape" operator="in" result="shadow" />
      <feMerge>
        <feMergeNode in="shadow" />
        <feMergeNode in="textured" />
      </feMerge>
    </filter>
  )
}

export function Defs() {
  return (
    <svg width="0" height="0" aria-hidden="true" style={{ position: 'absolute' }}>
      <defs>
        <Relief id="relief" shadowX={1.6} shadowY={2.6} shadowBlur={0.8} />
        {/* A lone knot is so small that its shadow needs far more room, relative to its size */}
        <Relief id="relief-small" shadowX={1.6} shadowY={2.6} shadowBlur={0.8} margin={80} />
        <Relief id="relief-lifted" shadowX={3.2} shadowY={5.2} shadowBlur={1.6} margin={80} />

        {/* Glass casts a lighter, softer shadow than leaves */}
        <filter id="glass-shadow" x="-20%" y="-20%" width="170%" height="170%">
          <feGaussianBlur in="SourceAlpha" stdDeviation="0.9" />
          <feOffset dx="1.4" dy="2.2" result="shadowShape" />
          <feFlood className="glass-shadow" />
          <feComposite in2="shadowShape" operator="in" result="shadow" />
          <feMerge>
            <feMergeNode in="shadow" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>

        {/* Driftwood grain: noise stretched along a twig's length (a twig is drawn lying along +x) */}
        <filter id="wood-grain" x="-10%" y="-40%" width="120%" height="180%" colorInterpolationFilters="sRGB">
          <feTurbulence type="fractalNoise" baseFrequency="0.06 1.3" numOctaves="3" seed="11" result="noise" />
          <feColorMatrix in="noise" type="saturate" values="0" result="mono" />
          <feComponentTransfer in="mono" result="contrast">
            <feFuncR type="linear" slope="1.6" intercept="-0.25" />
            <feFuncG type="linear" slope="1.6" intercept="-0.25" />
            <feFuncB type="linear" slope="1.6" intercept="-0.25" />
          </feComponentTransfer>
          <feComposite in="contrast" in2="SourceGraphic" operator="in" result="grainOnly" />
          <feBlend in="grainOnly" in2="SourceGraphic" mode="multiply" />
        </filter>

        {/* Gold foil: a brushed, slightly bumpy surface catching a light from the top left */}
        <filter id="foil" x="-10%" y="-30%" width="120%" height="160%">
          <feTurbulence type="fractalNoise" baseFrequency="0.02 0.55" numOctaves="2" seed="9" result="bump" />
          <feSpecularLighting in="bump" surfaceScale="2.6" specularConstant="1.05" specularExponent="18" lightingColor="#fff4d2" result="glint">
            <feDistantLight azimuth="225" elevation="42" />
          </feSpecularLighting>
          <feComposite in="glint" in2="SourceAlpha" operator="in" result="glintInside" />
          <feComposite in="SourceGraphic" in2="glintInside" operator="arithmetic" k1="0" k2="1" k3="0.55" k4="0" />
        </filter>
        {/* The same foil for a straight line (today's midrib). A horizontal line's bounding box has zero height,
            so a box-relative filter region would be empty; this one is fixed in the leaf's own coordinates. */}
        <filter id="foil-line" filterUnits="userSpaceOnUse" x="-6" y="-6" width="52" height="12">
          <feTurbulence type="fractalNoise" baseFrequency="0.35 0.08" numOctaves="2" seed="9" result="bump" />
          <feSpecularLighting in="bump" surfaceScale="2.6" specularConstant="1.05" specularExponent="18" lightingColor="#fff4d2" result="glint">
            <feDistantLight azimuth="225" elevation="42" />
          </feSpecularLighting>
          <feComposite in="glint" in2="SourceAlpha" operator="in" result="glintInside" />
          <feComposite in="SourceGraphic" in2="glintInside" operator="arithmetic" k1="0" k2="1" k3="0.55" k4="0" />
        </filter>
      </defs>
    </svg>
  )
}
