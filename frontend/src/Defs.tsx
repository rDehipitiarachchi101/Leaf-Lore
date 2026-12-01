/**
 * Shared SVG filters, mounted once and referenced by id (url(#...)) from any SVG on the page.
 * Texture and light come from lighting/noise filters rather than color gradients.
 */
export function Defs() {
  return (
    <svg width="0" height="0" aria-hidden="true" style={{ position: 'absolute' }}>
      <defs>
        {/* Fine paper grain multiplied into the shape, then a soft shadow as if lifted off the page */}
        <filter id="leaf-paper" x="-40%" y="-40%" width="180%" height="180%">
          <feTurbulence type="fractalNoise" baseFrequency="1.4" numOctaves="2" seed="4" result="noise" />
          <feColorMatrix in="noise" type="saturate" values="0" result="mono" />
          <feComponentTransfer in="mono" result="faint">
            <feFuncA type="linear" slope="0.45" />
          </feComponentTransfer>
          <feComposite in="faint" in2="SourceGraphic" operator="in" result="grainOnly" />
          <feBlend in="grainOnly" in2="SourceGraphic" mode="multiply" result="grained" />
          <feDropShadow in="grained" dx="1.2" dy="2.2" stdDeviation="1.6" className="paper-shadow" />
        </filter>

        {/* Same, lifted higher: today's leaf */}
        <filter id="leaf-paper-lifted" x="-50%" y="-50%" width="200%" height="200%">
          <feTurbulence type="fractalNoise" baseFrequency="1.4" numOctaves="2" seed="4" result="noise" />
          <feColorMatrix in="noise" type="saturate" values="0" result="mono" />
          <feComponentTransfer in="mono" result="faint">
            <feFuncA type="linear" slope="0.45" />
          </feComponentTransfer>
          <feComposite in="faint" in2="SourceGraphic" operator="in" result="grainOnly" />
          <feBlend in="grainOnly" in2="SourceGraphic" mode="multiply" result="grained" />
          <feDropShadow in="grained" dx="2.4" dy="4.5" stdDeviation="2.8" className="paper-shadow" />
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
