import { useLayoutEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'

/** The book's title, cut to three lines (.book__title--clamped) with a button for the rest when it doesn't fit. */
export function BookTitle({ title }: { title: string }) {
  const heading = useRef<HTMLHeadingElement>(null)
  const toggle = useRef<HTMLButtonElement>(null)
  const [expanded, setExpanded] = useState(false)
  const [cut, setCut] = useState(false)

  // Whether it fits depends on the width and the font, so ask the browser instead of counting letters
  useLayoutEffect(() => {
    if (expanded) return // nothing is cut now; keep the button so the title can be folded again
    let current = true
    function measure() {
      const h = heading.current
      if (!current || !h) return
      // Tall letters stick out of their line a little even when the title fits; a cut title hides a whole line
      const halfLine = parseFloat(getComputedStyle(h).lineHeight) / 2 || 0
      setCut(h.scrollHeight - h.clientHeight > halfLine)
    }
    measure()
    document.fonts?.ready.then(measure)
    window.addEventListener('resize', measure)
    return () => {
      current = false
      window.removeEventListener('resize', measure)
    }
  }, [title, expanded])

  function handleToggle() {
    flushSync(() => setExpanded(!expanded)) // now, so the check below sees the new page
    // On a wider window the title may fit after all, which removes the button: don't lose the keyboard's place
    if (!toggle.current) heading.current?.focus()
  }

  return (
    <>
      <h1 ref={heading} tabIndex={-1} className={expanded ? undefined : 'book__title--clamped'}>{title}</h1>
      {cut && (
        <button ref={toggle} className="link" aria-expanded={expanded} onClick={handleToggle}>
          {expanded ? 'Show less' : 'Show full title'}
        </button>
      )}
    </>
  )
}
