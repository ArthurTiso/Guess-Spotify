import { dedupe } from './game'
import { fetchSpotifyLink } from './spotifyEmbed'
import {
  ApiError,
  getLikedTracks,
  getPlaylistTracks,
  getRecentTracks,
  getTopTracks,
  type TopRange,
  type Track,
} from './spotify'

/** Um item escolhido na aba Playlists. */
export type PlaylistRef =
  | { type: 'liked' } // músicas curtidas
  | { type: 'own'; id: string } // da biblioteca: API, com leitura pública se a API bloquear
  | { type: 'public'; ref: string } // link colado ou resultado de busca: leitura pública

export type Source =
  | { kind: 'chart'; id: string; label: string } // paradas do Spotify (playlist pública)
  | { kind: 'top'; range: TopRange }
  | { kind: 'recent' }
  | { kind: 'playlists'; refs: PlaylistRef[]; label: string }
  | { kind: 'mix' }

export const TOP_LABEL: Record<TopRange, string> = {
  short_term: 'últimas 4 semanas',
  medium_term: 'últimos 6 meses',
  long_term: 'último ano',
}

export function sourceLabel(s: Source): string {
  switch (s.kind) {
    case 'chart':
      return `Top do momento · ${s.label}`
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

const blocked = (e: unknown) => e instanceof ApiError && (e.status === 403 || e.status === 404)

/** Carrega as faixas de uma fonte. Partes bloqueadas pelo Spotify são puladas e avisadas via `warn`. */
export async function loadSource(s: Source, progress: ProgressFn, warn: (msg: string) => void = () => {}): Promise<Track[]> {
  const liked = () =>
    cached('liked', () => getLikedTracks((d, t) => progress(`Carregando curtidas… ${d}/${t}`)))
  const top = (r: TopRange) => cached(`top:${r}`, () => getTopTracks(r))
  const publicTracks = (ref: string) =>
    cached(`pub:${ref}`, async () => (await fetchSpotifyLink(ref)).tracks)
  switch (s.kind) {
    case 'chart':
      progress('Carregando as paradas…')
      return dedupe(await publicTracks(`playlist/${s.id}`))
    case 'top':
      progress('Carregando seu top…')
      return dedupe(await top(s.range))
    case 'recent':
      progress('Carregando histórico…')
      return dedupe(await cached('recent', getRecentTracks))
    case 'playlists': {
      const all: Track[] = []
      let firstError: unknown = null
      let failed = 0
      let viaEmbed = 0
      // Playlists que a API bloqueia em apps de desenvolvimento (de outras pessoas / do Spotify):
      // tenta a leitura pública pelo player incorporado (até 100 músicas).
      const load = (id: string, onProg: (d: number, t: number) => void) =>
        getPlaylistTracks(id, onProg).catch(async (e) => {
          if (!blocked(e)) throw e
          try {
            const c = await fetchSpotifyLink(`playlist/${id}`)
            viaEmbed++
            return c.tracks
          } catch {
            throw e
          }
        })
      for (const [i, ref] of s.refs.entries()) {
        const tag = s.refs.length > 1 ? ` (${i + 1}/${s.refs.length})` : ''
        try {
          if (ref.type === 'liked') all.push(...(await liked()))
          else if (ref.type === 'public') {
            progress(`Carregando playlist${tag}…`)
            all.push(...(await publicTracks(ref.ref)))
          } else
            all.push(
              ...(await cached(`pl:${ref.id}`, () =>
                load(ref.id, (d, t) => progress(`Carregando playlist${tag}… ${d}/${t}`)),
              )),
            )
        } catch (e) {
          // com várias escolhidas, uma que falhe é pulada; sozinha, mostra o erro
          if (s.refs.length === 1 || (e instanceof ApiError && !blocked(e))) throw e
          firstError ??= e
          failed++
        }
      }
      if (!all.length && firstError) throw firstError
      const notes = []
      if (viaEmbed) notes.push(`${viaEmbed} playlist(s) lida(s) pelo link público (até 100 músicas cada).`)
      if (failed) notes.push(`${failed} playlist(s) não puderam ser carregadas e foram puladas.`)
      if (notes.length) warn(notes.join(' '))
      return dedupe(all)
    }
    case 'mix': {
      const parts = await Promise.allSettled([
        liked(),
        top('short_term'),
        top('medium_term'),
        top('long_term'),
        cached('recent', getRecentTracks),
      ])
      const ok = parts.flatMap((p) => (p.status === 'fulfilled' ? p.value : []))
      const bad = parts.filter((p) => p.status === 'rejected')
      if (!ok.length && bad.length) throw (bad[0] as PromiseRejectedResult).reason
      if (bad.length) warn('Parte das músicas não pôde ser carregada e foi pulada.')
      return dedupe(ok)
    }
  }
}
