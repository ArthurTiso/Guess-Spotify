// Cliente da função /api/spotify (ver api/spotify.ts): playlists e álbuns públicos do Spotify sem login.
import type { EmbedResult, SearchPlaylist } from '../api/spotify'
import type { Track } from './spotify'

export { parseSpotifyRef } from '../api/spotify'

export interface SpotifyCollection {
  name: string
  owner: string
  image?: string
  tracks: Track[]
}

const cache = new Map<string, Promise<SpotifyCollection>>()

export function fetchSpotifyLink(link: string): Promise<SpotifyCollection> {
  if (!cache.has(link)) {
    const p = (async () => {
      let res: Response
      try {
        res = await fetch(`api/spotify?url=${encodeURIComponent(link)}`)
      } catch {
        throw new Error('Não consegui ler o link do Spotify (sem conexão?).')
      }
      const isJson = res.headers.get('content-type')?.includes('json')
      if (!isJson) throw new Error('Links do Spotify só funcionam com o jogo publicado no Vercel (precisa da função /api/spotify).')
      const body = await res.json()
      if (!res.ok) throw new Error(body.error || `Erro ${res.status}`)
      const r = body as EmbedResult
      return {
        name: r.name,
        owner: r.owner,
        image: r.image,
        tracks: r.tracks,
      }
    })()
    p.catch(() => cache.delete(link)) // não guarda erro em cache
    cache.set(link, p)
  }
  return cache.get(link)!
}

// ---------------------------------------------------------------------------
// Busca do Spotify pela função (precisa de SPOTIFY_CLIENT_SECRET no Vercel).
// Se não estiver configurada, lança NoSpotifySearch e quem chamou usa o Deezer.
// ---------------------------------------------------------------------------
export class NoSpotifySearch extends Error {}
let searchUnavailable = false

async function spotifySearch<T>(q: string, type: 'playlist' | 'track'): Promise<T[]> {
  if (searchUnavailable) throw new NoSpotifySearch()
  const res = await fetch(`api/spotify?search=${encodeURIComponent(q)}&type=${type}`)
  if (!res.headers.get('content-type')?.includes('json')) {
    searchUnavailable = true // sem a função (ex.: GitHub Pages)
    throw new NoSpotifySearch()
  }
  const body = await res.json()
  if (res.status === 501) {
    searchUnavailable = true
    throw new NoSpotifySearch(body.error)
  }
  if (!res.ok) throw new Error(body.error || `Erro ${res.status}`)
  return body.items as T[]
}

export const searchSpotifyPlaylists = (q: string) => spotifySearch<SearchPlaylist>(q, 'playlist')
export const searchSpotifyTracks = (q: string) => spotifySearch<Track>(q, 'track')
