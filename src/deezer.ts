// API pública do Deezer: sem login, sem chave. Usada para o modo "sem conta" e para as prévias de 30 s.
// O Deezer não envia CORS, então usamos JSONP (output=jsonp), que ele suporta oficialmente.
import type { Track } from './spotify'

const DZ = 'https://api.deezer.com'

export function jsonp(url: string, timeout = 8000): Promise<any> {
  return new Promise((resolve, reject) => {
    const cb = `__dz${Math.random().toString(36).slice(2)}`
    const s = document.createElement('script')
    const w = window as any
    const done = () => {
      clearTimeout(timer)
      delete w[cb]
      s.remove()
    }
    const timer = setTimeout(() => {
      done()
      reject(new Error('O Deezer não respondeu'))
    }, timeout)
    w[cb] = (data: any) => {
      done()
      if (data?.error) reject(new Error(`Deezer: ${data.error.message || data.error.type || 'erro'}`))
      else resolve(data)
    }
    s.onerror = () => {
      done()
      reject(new Error('Não consegui falar com o Deezer'))
    }
    s.src = `${url}${url.includes('?') ? '&' : '?'}output=jsonp&callback=${cb}`
    document.head.appendChild(s)
  })
}

export const dz = (path: string) => jsonp(DZ + path)

export function fromDeezer(d: any): Track | null {
  if (!d || d.type !== 'track' || !d.id || d.readable === false || !d.preview) return null
  return {
    id: `dz:${d.id}`,
    deezerId: d.id,
    uri: '',
    name: d.title,
    artists: [d.artist?.name].filter(Boolean),
    album: d.album?.title || '',
    image: d.album?.cover_medium || d.album?.cover,
    durationMs: (d.duration || 0) * 1000,
    previewUrl: d.preview,
  }
}

const tracks = (r: any) => (r?.data || []).map(fromDeezer).filter((t: Track | null): t is Track => !!t)

export interface DzPlaylist {
  id: number
  name: string
  image?: string
  owner: string
  total: number | null
}

const toPlaylist = (p: any): DzPlaylist => ({
  id: p.id,
  name: p.title,
  image: p.picture_medium || p.picture,
  owner: p.user?.name || p.creator?.name || 'Deezer',
  total: p.nb_tracks ?? null,
})

export interface DzGenre {
  id: number
  name: string
}

/** Paradas do momento (o Deezer adapta ao país de quem acessa). genre 0 = todos. */
export const getChart = async (genre = 0) => tracks(await dz(`/chart/${genre}/tracks?limit=100`))

export const getGenres = async (): Promise<DzGenre[]> =>
  ((await dz('/genre')).data || []).filter((g: any) => g.id !== 0).map((g: any) => ({ id: g.id, name: g.name }))

export const getChartPlaylists = async (): Promise<DzPlaylist[]> =>
  ((await dz('/chart/0/playlists?limit=50')).data || []).map(toPlaylist)

export const searchPlaylists = async (q: string): Promise<DzPlaylist[]> =>
  ((await dz(`/search/playlist?q=${encodeURIComponent(q)}&limit=25`)).data || []).map(toPlaylist)

export async function getPlaylist(id: number | string): Promise<DzPlaylist> {
  return toPlaylist(await dz(`/playlist/${id}`))
}

export async function getPlaylistTracks(id: number | string, max = 500): Promise<Track[]> {
  const out: Track[] = []
  for (let index = 0; index < max; index += 100) {
    const r = await dz(`/playlist/${id}/tracks?limit=100&index=${index}`)
    out.push(...tracks(r))
    if (!r.next || !(r.data || []).length) break
  }
  return out
}

export const searchDeezer = async (q: string): Promise<Track[]> =>
  q.trim() ? tracks(await dz(`/search?q=${encodeURIComponent(q)}&limit=10`)) : []

/** Aceita um link do Deezer (deezer.com/br/playlist/123, link.deezer.com não) ou só o número. */
export function playlistIdFromText(s: string): string | null {
  const m = s.match(/deezer\.com\/(?:[a-z]{2}\/)?playlist\/(\d+)/i) || s.trim().match(/^(\d{4,})$/)
  return m ? m[1] : null
}

/** Capa do álbum para faixas que vieram sem imagem (links públicos do Spotify). */
export async function findCover(t: Track): Promise<string | undefined> {
  // sem emojis/símbolos (ex.: "Flash (Minha Mente) 💠"), que fazem a busca do Deezer não achar nada
  const clean = (x: string) => x.replace(/[^\p{L}\p{N}\s'&.-]/gu, ' ').replace(/\s+/g, ' ').trim()
  const title = clean(t.name.replace(/\s*[([].*?[)\]]/g, '').replace(/\s+-\s+.*$/, ''))
  const artist = clean(t.artists[0] || '')
  const search = (q: string) => dz(`/search?q=${encodeURIComponent(q)}&limit=1`).catch(() => null)
  const r = (await search(`artist:"${artist}" track:"${title}"`)) ?? null
  const hit = r?.data?.[0] ?? (await search(`${artist} ${title}`))?.data?.[0] // busca livre como reserva
  return hit?.album?.cover_medium
}
