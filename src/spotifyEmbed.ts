// Cliente da função /api/spotify (ver api/spotify.ts): playlists e álbuns públicos do Spotify sem login.
import type { EmbedResult } from '../api/spotify'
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
