import { useState } from 'react'
import type { Settings } from './Game'

const LS_SETTINGS = 'ouviu.settings'
const defaultSettings: Settings = { audio: 'auto', suggest: 'all', mode: 'match', rounds: 10 }

export function useSettings() {
  const [s, set] = useState<Settings>(() => {
    try {
      return { ...defaultSettings, ...JSON.parse(localStorage.getItem(LS_SETTINGS) || '{}') }
    } catch {
      return defaultSettings
    }
  })
  const update = (patch: Partial<Settings>) =>
    set((cur) => {
      const n = { ...cur, ...patch }
      localStorage.setItem(LS_SETTINGS, JSON.stringify(n))
      return n
    })
  return [s, update] as const
}

export function Logo() {
  return (
    <div className="logo">
      <svg viewBox="0 0 64 64" aria-hidden>
        <path d="M18 40V24M26 46V18M34 38V26M42 44V20M50 36V28" stroke="currentColor" strokeWidth="5" strokeLinecap="round" />
      </svg>
      <span>Ouviu?</span>
    </div>
  )
}

export function Option(p: { label: string; value: string; onChange: (v: string) => void; choices: [string, string][] }) {
  return (
    <div className="option">
      <span>{p.label}</span>
      <div className="chips">
        {p.choices.map(([v, l]) => (
          <button key={v} className={p.value === v ? 'on' : ''} onClick={() => p.onChange(v)}>
            {l}
          </button>
        ))}
      </div>
    </div>
  )
}
