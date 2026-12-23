import { getAccessToken } from './auth'

const API = 'https://api.spotify.com/v1'

export interface Track {
  id: string
  uri: string
  name: string
  artists: string[]
  album: string
  image?: string
  durationMs: number
  isrc?: string
  previewUrl?: string | null
  /** faixas vindas do Deezer (modo sem conta) */
  deezerId?: number
}

export interface Playlist {
  id: string
  name: string
  image?: string
  owner: string
  ownerId: string
  collaborative: boolean
  total: number | null
}

export class ApiError extends Error {
  status: number
  path: string
  constructor(status: number, msg: string, path = '') {
    super(msg)
    this.status = status
    this.path = path.replace(API, '').split('?')[0]
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

export async function api<T = any>(path: string, init: RequestInit = {}, retry = 0): Promise<T> {
  const token = await getAccessToken(retry === 1)
  const res = await fetch(path.startsWith('http') ? path : API + path, {
    ...init,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...init.headers },
  })
  if (res.status === 401 && retry === 0) return api(path, init, 1)
  if (res.status === 429 && retry < 4) {
    await sleep((Number(res.headers.get('Retry-After')) || 2) * 1000)
    return api(path, init, retry + 1)
  }
  if (!res.ok) {
    let msg = res.statusText
    try {
      msg = (await res.json()).error?.message || msg
    } catch {
      /* corpo vazio */
    }
    throw new ApiError(res.status, msg, path)
  }
  const text = await res.text()
  return (text ? JSON.parse(text) : null) as T
}

export function toTrack(raw: any): Track | null {
  if (!raw || raw.type !== 'track' || raw.is_local || !raw.id) return null
  const imgs = raw.album?.images || []
  return {
    id: raw.id,
    uri: raw.uri,
    name: raw.name,
    artists: (raw.artists || []).map((a: any) => a.name),
    album: raw.album?.name || '',
    // a menor imagem >= 300px, senão a primeira
    image: (imgs.filter((i: any) => (i.width ?? 640) >= 300).pop() || imgs[0])?.url,
    durationMs: raw.duration_ms,
    isrc: raw.external_ids?.isrc,
    previewUrl: raw.preview_url,
  }
}

async function pool<T>(tasks: (() => Promise<T>)[], size = 4): Promise<T[]> {
  const out: T[] = new Array(tasks.length)
  let i = 0
  await Promise.all(
    Array.from({ length: Math.min(size, tasks.length) }, async () => {
      while (i < tasks.length) {
        const n = i++
        out[n] = await tasks[n]()
      }
    }),
  )
  return out
}

/** Busca todas as páginas de um endpoint paginado (limit/offset). */
async function paged<T>(
  path: string,
  map: (item: any) => T | null,
  onProgress?: (done: number, total: number) => void,
  limit = 50,
): Promise<T[]> {
  const sep = path.includes('?') ? '&' : '?'
  const first = await api(`${path}${sep}limit=${limit}&offset=0`)
  const total: number = first.total ?? first.items.length
  let done = first.items.length
  onProgress?.(done, total)
  const offsets: number[] = []
  for (let o = limit; o < total; o += limit) offsets.push(o)
  const pages = await pool(
    offsets.map((o) => async () => {
      const p = await api(`${path}${sep}limit=${limit}&offset=${o}`)
      done += p.items.length
      onProgress?.(done, total)
      return p.items as any[]
    }),
  )
  return [first.items, ...pages].flat().map(map).filter((x): x is T => x !== null)
}

export const getMe = () => api('/me')

export const getLikedTracks = (onProgress?: (d: number, t: number) => void) =>
  paged('/me/tracks', (i) => toTrack(i.track), onProgress)

export type TopRange = 'short_term' | 'medium_term' | 'long_term'

export async function getTopTracks(range: TopRange): Promise<Track[]> {
  // o Spotify entrega no máximo ~100 faixas do seu top
  const [a, b] = await Promise.all([
    api(`/me/top/tracks?time_range=${range}&limit=50&offset=0`),
    api(`/me/top/tracks?time_range=${range}&limit=50&offset=49`).catch(() => ({ items: [] })),
  ])
  return [...a.items, ...b.items].map(toTrack).filter((t): t is Track => !!t)
}

export async function getRecentTracks(): Promise<Track[]> {
  const r = await api('/me/player/recently-played?limit=50')
  return r.items.map((i: any) => toTrack(i.track)).filter((t: Track | null): t is Track => !!t)
}

export async function getPlaylists(): Promise<Playlist[]> {
  return paged('/me/playlists', (p) =>
    p
      ? {
          id: p.id,
          name: p.name,
          image: p.images?.[p.images.length - 1]?.url ?? p.images?.[0]?.url,
          owner: p.owner?.display_name || p.owner?.id || '',
          ownerId: p.owner?.id || '',
          collaborative: !!p.collaborative,
          // em 2026 o campo "tracks" virou "items" na API
          total: p.items?.total ?? p.tracks?.total ?? null,
        }
      : null,
  )
}

export async function getPlaylistTracks(id: string, onProgress?: (d: number, t: number) => void): Promise<Track[]> {
  // cada entrada passou a vir em "item" (antes "track")
  const map = (e: any) => toTrack(e?.item && typeof e.item === 'object' ? e.item : e?.track)
  try {
    return await paged(`/playlists/${id}/items?additional_types=track`, map, onProgress)
  } catch (e) {
    if (e instanceof ApiError && (e.status === 404 || e.status === 405)) {
      return paged(`/playlists/${id}/tracks`, map, onProgress) // apps antigos/extended quota
    }
    throw e
  }
}

export async function searchTracks(q: string): Promise<Track[]> {
  if (!q.trim()) return []
  const r = await api(`/search?type=track&limit=10&q=${encodeURIComponent(q)}`)
  return (r.tracks?.items || []).map(toTrack).filter((t: Track | null): t is Track => !!t)
}

/** Busca playlists no Spotify com o login do usuário (máx. 10 resultados em apps de desenvolvimento). */
export async function searchPlaylistsApi(q: string): Promise<Playlist[]> {
  if (!q.trim()) return []
  const r = await api(`/search?type=playlist&limit=10&q=${encodeURIComponent(q)}`)
  return (r.playlists?.items || [])
    .filter((p: any) => p?.id)
    .map((p: any) => ({
      id: p.id,
      name: p.name,
      image: p.images?.[p.images.length - 1]?.url ?? p.images?.[0]?.url,
      owner: p.owner?.display_name || p.owner?.id || '',
      ownerId: p.owner?.id || '',
      collaborative: !!p.collaborative,
      total: p.items?.total ?? p.tracks?.total ?? null,
    }))
}

/** Quantas músicas curtidas a pessoa tem (1 requisição). */
export const getLikedCount = async (): Promise<number> => (await api('/me/tracks?limit=1')).total ?? 0
