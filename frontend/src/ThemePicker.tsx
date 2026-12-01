import { useEffect, useState } from 'react'
import { applyThemeChoice, onSystemThemeChange, readThemeChoice, saveThemeChoice, type ThemeChoice } from './theme'

const OPTIONS: { value: ThemeChoice; label: string }[] = [
  { value: 'system', label: 'System' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
]

/** System / Light / Dark, as a radio group so keyboard arrows and screen readers work out of the box. */
export function ThemePicker() {
  const [choice, setChoice] = useState<ThemeChoice>(readThemeChoice)

  useEffect(() => {
    applyThemeChoice(choice)
    if (choice !== 'system') return
    return onSystemThemeChange(() => applyThemeChoice('system'))
  }, [choice])

  function choose(next: ThemeChoice) {
    saveThemeChoice(next)
    setChoice(next)
  }

  return (
    <fieldset className="theme-picker">
      <legend>Theme</legend>
      {OPTIONS.map(({ value, label }) => (
        <label key={value}>
          <input type="radio" name="theme" value={value} checked={choice === value} onChange={() => choose(value)} />
          {label}
        </label>
      ))}
    </fieldset>
  )
}
