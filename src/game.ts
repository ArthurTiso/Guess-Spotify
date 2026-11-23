import type { Track } from './spotify'

/** Duração liberada em cada tentativa (ms). 6 tentativas. */
export const STEPS = [500, 1000, 2000, 4000, 8000, 16000]
export const POINTS = [100, 80, 60, 40, 25, 10]
export const MAX_MS = STEPS[STEPS.length - 1]

export type Attempt = { kind: 'skip' } | { kind: 'wrong' | 'artist' | 'correct'; track: Track }

/** Remove acentos, "(Remastered 2011)", "- Ao Vivo", feat. etc. para comparar versões da mesma música. */
export function normTitle(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s*[([].*?[)\]]/g, '')
    .replace(/\s+-\s+.*$/, '')
    .replace(/\bfeat\.?.*$|\bft\..*$/, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}
const normArtist = (s: string) => normTitle(s)

export function sameArtist(a: Track, b: Track) {
  const set = new Set(a.artists.map(normArtist))
  return b.artists.some((x) => set.has(normArtist(x)))
}

export function sameSong(a: Track, b: Track) {
  if (a.id === b.id) return true
  if (a.isrc && b.isrc && a.isrc === b.isrc) return true
  return normTitle(a.name) === normTitle(b.name) && sameArtist(a, b)
}

export function judge(guess: Track, answer: Track): Attempt {
  if (sameSong(guess, answer)) return { kind: 'correct', track: guess }
  return { kind: sameArtist(guess, answer) ? 'artist' : 'wrong', track: guess }
}

/** Remove duplicatas (mesma música em vários álbuns/playlists). */
export function dedupe(tracks: Track[]): Track[] {
  const seen = new Set<string>()
  const out: Track[] = []
  for (const t of tracks) {
    const k = `${normTitle(t.name)}|${normArtist(t.artists[0] || '')}`
    if (seen.has(t.id) || seen.has(k)) continue
    seen.add(t.id)
    seen.add(k)
    out.push(t)
  }
  return out
}

export function shuffle<T>(arr: T[]): T[] {
  const a = arr.slice()
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

/** Busca local (na fonte escolhida) por título/artista. */
export function localSearch(pool: Track[], q: string, limit = 6): Track[] {
  const terms = normTitle(q).split(' ').filter(Boolean)
  if (!terms.length) return []
  const scored: [number, Track][] = []
  for (const t of pool) {
    const title = normTitle(t.name)
    const hay = `${title} ${t.artists.map(normArtist).join(' ')}`
    if (!terms.every((w) => hay.includes(w))) continue
    scored.push([title.startsWith(terms.join(' ')) ? 0 : title.includes(terms[0]) ? 1 : 2, t])
  }
  return scored.sort((a, b) => a[0] - b[0]).slice(0, limit).map((x) => x[1])
}

// ---------------------------------------------------------------------------
// Estatísticas (localStorage)
// ---------------------------------------------------------------------------
export interface Stats {
  played: number
  won: number
  dist: number[] // acertos por tentativa
  streak: number
  bestStreak: number
}
const LS_STATS = 'ouviu.stats'

export function loadStats(): Stats {
  try {
    const s = JSON.parse(localStorage.getItem(LS_STATS) || 'null')
    if (s) return s
  } catch {
    /* ignore */
  }
  return { played: 0, won: 0, dist: STEPS.map(() => 0), streak: 0, bestStreak: 0 }
}

export function recordRound(attempts: Attempt[]): Stats {
  const s = loadStats()
  const idx = attempts.findIndex((a) => a.kind === 'correct')
  s.played++
  if (idx >= 0) {
    s.won++
    s.dist[idx]++
    s.streak++
    s.bestStreak = Math.max(s.bestStreak, s.streak)
  } else s.streak = 0
  localStorage.setItem(LS_STATS, JSON.stringify(s))
  return s
}

export function roundEmoji(attempts: Attempt[]): string {
  const cells = STEPS.map((_, i) => {
    const a = attempts[i]
    if (!a) return '⬜'
    return { skip: '⬛', wrong: '🟥', artist: '🟨', correct: '🟩' }[a.kind]
  })
  return cells.join('')
}
