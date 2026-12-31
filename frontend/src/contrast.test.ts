// The small gray text sits on the page, on cards and over the plant shadows, so its color has to work on all of them.
import { describe, expect, it } from 'vitest'
import css from './index.css?raw'

type Rgb = number[]

const themes = {
  light: css.match(/\n:root \{([^}]*)\}/)![1],
  dark: css.match(/\n:root\[data-theme='dark'\] \{([^}]*)\}/)![1],
}

function hex(theme: string, token: string): Rgb {
  const value = theme.match(new RegExp(`--${token}: #([0-9a-f]{6});`))![1]
  return [0, 2, 4].map((i) => parseInt(value.slice(i, i + 2), 16))
}

/** The background once the plant shadow has fallen on it. */
function shaded(theme: string, ground: Rgb): Rgb {
  const [r, g, b, alpha] = theme.match(/--plant-shadow: rgba\(([^)]*)\)/)![1].split(',').map(Number)
  return ground.map((channel, i) => channel * (1 - alpha) + [r, g, b][i] * alpha)
}

/** WCAG contrast ratio, 1 to 21. */
function contrast(a: Rgb, b: Rgb) {
  const luminance = (color: Rgb) => {
    const [r, g, b] = color.map((c) => (c / 255 <= 0.04045 ? c / 255 / 12.92 : ((c / 255 + 0.055) / 1.055) ** 2.4))
    return 0.2126 * r + 0.7152 * g + 0.0722 * b
  }
  const [dark, light] = [luminance(a), luminance(b)].sort((x, y) => x - y)
  return (light + 0.05) / (dark + 0.05)
}

describe.each(Object.entries(themes))('gray text in the %s theme', (_, theme) => {
  const ground = hex(theme, 'ground')
  it.each([
    ['the page', ground],
    ['a card', hex(theme, 'paper')],
    ['a field', hex(theme, 'paper-sunk')],
    ['a plant shadow', shaded(theme, ground)],
    ['two overlapping plant shadows', shaded(theme, shaded(theme, ground))],
  ])('is readable on %s', (_, background) => {
    expect(contrast(hex(theme, 'ink-muted'), background)).toBeGreaterThanOrEqual(4.5)
  })

  // The gray is close to the ink, so the underline is what tells the selected theme or tab apart
  it.each(['.theme-picker label:has(input:checked)', '.tab--active'])('leaves %s with a visible underline', (selector) => {
    const token = css.split(`\n${selector} {`)[1].match(/border-bottom-color: var\(--([\w-]+)\)/)![1]
    expect(contrast(hex(theme, token), ground)).toBeGreaterThanOrEqual(3)
  })
})
