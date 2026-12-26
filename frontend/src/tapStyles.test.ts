// @vitest-environment jsdom
// What a tap looks like is all CSS, and jsdom can't press or hover, so these tests read the rules themselves.
import { beforeAll, describe, expect, it } from 'vitest'
import css from './index.css?raw'

type Found = { selector: string; media: string; style: CSSStyleDeclaration }
let rules: Found[]

beforeAll(() => {
  const style = document.head.appendChild(document.createElement('style'))
  style.textContent = css
  const collect = (list: CSSRuleList, media: string): Found[] =>
    [...list].flatMap((rule) => {
      if (rule instanceof CSSMediaRule) return collect(rule.cssRules, rule.conditionText ?? rule.media.mediaText)
      if (rule instanceof CSSStyleRule) return [{ selector: rule.selectorText, media, style: rule.style }]
      return []
    })
  rules = collect(style.sheet!.cssRules, '')
  style.remove()
})

/** The rules that style `el` in this state (":active" or ":hover"), as if it were pressed or hovered. */
const inState = (el: Element, state: string) =>
  rules.filter((r) => r.selector.includes(state) && el.matches(r.selector.replaceAll(state, '')))

/** Makes `html` and returns the element marked data-here. */
function make(html: string) {
  const box = document.createElement('div')
  box.innerHTML = html
  return box.querySelector('[data-here]')!
}

const selectedTab = '<button class="tab tab--active" data-here>Log in</button>'
const leaf = (open: boolean) =>
  `<svg><g class="leaf-button" aria-expanded="${open}"><ellipse class="leaf-button__ring" data-here /></g></svg>`

describe('hover', () => {
  it('only applies where the pointer can really hover, so it cannot stick after a tap', () => {
    const hovers = rules.filter((r) => r.selector.includes(':hover'))
    expect(hovers.length).toBeGreaterThan(0)
    for (const { selector, media } of hovers) {
      expect(media, selector).toBe('(hover: hover) and (pointer: fine)')
    }
  })

  it('leaves the gold underline of the selected tab alone', () => {
    expect(inState(make('<button data-here>Show more</button>'), ':hover').some((r) => r.style.borderColor)).toBe(true)
    expect(inState(make(selectedTab), ':hover').filter((r) => r.style.borderColor)).toEqual([])
  })
})

describe('touch', () => {
  // The property that must change, one that still shows with reduced motion and on a control that is already selected
  it.each([
    ['a plain button', '<button data-here>Show more</button>', 'background'],
    ['the main button', '<button class="primary" data-here>Log in</button>', 'background'],
    ['a text button', '<button class="link" data-here>Log out</button>', 'color'],
    ['a tab', '<button class="tab" data-here>Sign up</button>', 'color'],
    ['the selected tab', selectedTab, 'opacity'],
    ['a theme choice', '<div class="theme-picker"><label data-here><input type="radio"></label></div>', 'color'],
    ['the selected theme', '<div class="theme-picker"><label data-here><input type="radio" checked></label></div>', 'opacity'],
    ['a leaf', leaf(false), 'stroke'],
    ['the open leaf', leaf(true), 'stroke-width'],
  ])('shows a press on %s', (_, html, property) => {
    const pressed = inState(make(html), ':active').filter((r) => r.media === '')
    // The last rule wins among these; a later one must not take the change away
    const values = pressed.map((r) => r.style.getPropertyValue(property)).filter(Boolean)
    expect(values).not.toHaveLength(0)
    expect(['none', 'inherit', '1', 'transparent']).not.toContain(values.at(-1))
  })

  it('shows a press at once, with no fade in', () => {
    const [press] = inState(make('<button data-here>Show more</button>'), ':active').filter((r) => r.media === '')
    expect(press.style.transitionDuration).toBe('0s')
  })

  it('makes controls at least 44px for fingers', () => {
    const forFingers = (selector: string) =>
      rules.find((r) => r.selector === selector && r.media === '(pointer: coarse)')!.style
    expect(forFingers('button').minHeight).toBe('44px')
    const label = forFingers('.theme-picker label')
    // Sizes are ignored on an inline element
    expect([label.display, label.minWidth, label.minHeight]).toEqual(['inline-flex', '44px', '44px'])
  })

  it('turns off the browser flash, the double-tap wait and label selection', () => {
    expect(css).toMatch(/html \{[^}]*-webkit-tap-highlight-color: transparent/)
    const controls = css.match(/\nbutton, \.theme-picker label, \.leaf-button \{([^}]*)\}/)![1]
    expect(controls).toContain('touch-action: manipulation')
    expect(controls).toContain(' user-select: none')
  })
})
