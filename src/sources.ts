import { dedupe } from './game'
import {
  getLikedTracks,
  getPlaylistTracks,
  getRecentTracks,
  getTopTracks,
  type TopRange,
  type Track,
} from './spotify'

export type Source =
  | { kind: 'liked' }
  | { kind: 'top'; range: TopRange }
  | { kind: 'recent' }
  | { kind: 'playlists'; ids: string[]; label: string }
  | { kind: 'mix' }

export const TOP_LABEL: Record<TopRange, string> = {
  short_term: 'últimas 4 semanas',
  medium_term: 'últimos 6 meses',
  long_term: 'último ano',
}

export function sourceLabel(s: Source): string {
  switch (s.kind) {
    case 'liked':
      return 'Músicas curtidas'
    case 'top':
      return `Seu top · ${TOP_LABEL[s.range]}`
    case 'recent':
      return 'Tocadas recentemente'
    case 'playlists':
      return s.label
    case 'mix':
      return 'Mix de tudo'
  }
}

const cache = new Map<string, Track[]>()

async function cached(key: string, fn: () => Promise<Track[]>) {
  if (!cache.has(key)) cache.set(key, await fn())
  return cache.get(key)!
}

export type ProgressFn = (msg: string) => void

export async function loadSource(s: Source, progress: ProgressFn): Promise<Track[]> {
  const liked = () =>
    cached('liked', () => getLikedTracks((d, t) => progress(`Carregando curtidas… ${d}/${t}`)))
  const top = (r: TopRange) => cached(`top:${r}`, () => getTopTracks(r))
  switch (s.kind) {
    case 'liked':
      return dedupe(await liked())
    case 'top':
      progress('Carregando seu top…')
      return dedupe(await top(s.range))
    case 'recent':
      progress('Carregando histórico…')
      return dedupe(await cached('recent', getRecentTracks))
    case 'playlists': {
      const all: Track[] = []
      for (const [i, id] of s.ids.entries()) {
        const tag = s.ids.length > 1 ? ` (${i + 1}/${s.ids.length})` : ''
        all.push(
          ...(await cached(`pl:${id}`, () =>
            getPlaylistTracks(id, (d, t) => progress(`Carregando playlist${tag}… ${d}/${t}`)),
          )),
        )
      }
      return dedupe(all)
    }
    case 'mix': {
      const parts = await Promise.all([
        liked(),
        top('short_term'),
        top('medium_term'),
        top('long_term'),
        cached('recent', getRecentTracks).catch(() => []),
      ])
      return dedupe(parts.flat())
    }
  }
}
