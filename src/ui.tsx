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

/** Créditos no rodapé das telas iniciais. */
export function Credits() {
  return (
    <div className="credits">
      <span>
        Feito por <b>Arthur de Morais</b>
      </span>
      <div className="credits-links">
        <a href="https://www.linkedin.com/in/arthur-de-morais-marques/" target="_blank" rel="noreferrer">
          <svg viewBox="0 0 16 16" aria-hidden>
            <rect width="16" height="16" rx="3" fill="currentColor" />
            <path d="M3.6 6.4h1.9v6H3.6zM4.55 3.5a1.1 1.1 0 1 1 0 2.2 1.1 1.1 0 0 1 0-2.2zM6.8 6.4h1.8v.8c.3-.5.9-1 1.9-1 2 0 2.3 1.3 2.3 3v3.2H11V9.6c0-.7 0-1.6-1-1.6s-1.2.8-1.2 1.5v2.9H6.8z" fill="var(--bg)" />
          </svg>
          LinkedIn
        </a>
        <a href="https://github.com/ArthurTiso" target="_blank" rel="noreferrer">
          <svg viewBox="0 0 16 16" aria-hidden>
            <path
              fill="currentColor"
              d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0 0 16 8c0-4.42-3.58-8-8-8z"
            />
          </svg>
          GitHub
        </a>
      </div>
    </div>
  )
}
