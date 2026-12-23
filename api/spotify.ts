// Função do Vercel: GET /api/spotify?url=<link de playlist ou álbum do Spotify>
//
// Lê a página pública de "embed" do Spotify (o player que sites incorporam) e devolve as faixas.
// Funciona sem login e para qualquer playlist pública, inclusive as do próprio Spotify,
// mas é um caminho NÃO oficial: o Spotify pode mudar a página a qualquer momento. Limite: 100 faixas.

export interface EmbedTrack {
  id: string
  uri: string
  name: string
  artists: string[]
  album: string
  durationMs: number
  previewUrl: string | null
  image?: string
}

export interface EmbedResult {
  kind: 'playlist' | 'album'
  id: string
  name: string
  owner: string
  image?: string
  tracks: EmbedTrack[]
}

/** Aceita link (open.spotify.com/intl-pt/playlist/ID?si=…), URI (spotify:playlist:ID) ou "playlist/ID". */
export function parseSpotifyRef(input: string): { kind: 'playlist' | 'album'; id: string } | null {
  const m = input.trim().match(/(playlist|album)[/:]([A-Za-z0-9]{22})/)
  return m ? { kind: m[1] as 'playlist' | 'album', id: m[2] } : null
}

export async function fetchSpotifyCollection(input: string): Promise<{ status: number; body: EmbedResult | { error: string } }> {
  const ref = parseSpotifyRef(input)
  if (!ref) return { status: 400, body: { error: 'Link do Spotify inválido. Use o link de uma playlist ou álbum.' } }

  const res = await fetch(`https://open.spotify.com/embed/${ref.kind}/${ref.id}`, {
    headers: { 'User-Agent': 'Mozilla/5.0 (compatible; Ouviu-game/1.0)', 'Accept-Language': 'pt-BR,pt;q=0.9' },
  })
  if (res.status === 404) return { status: 404, body: { error: 'Playlist não encontrada (ela é pública?).' } }
  if (!res.ok) return { status: 502, body: { error: `O Spotify respondeu ${res.status}.` } }

  const html = await res.text()
  const m = html.match(/<script id="__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/)
  const pageProps = m && JSON.parse(m[1])?.props?.pageProps
  if (pageProps?.status === 404)
    return { status: 404, body: { error: 'Não encontrei essa playlist/álbum. Confira o link — a playlist precisa ser pública.' } }
  const entity = pageProps?.state?.data?.entity
  if (!entity?.trackList) return { status: 502, body: { error: 'Não consegui ler a playlist (o Spotify mudou a página?).' } }

  // playlists trazem a capa em coverArt.sources; álbuns em visualIdentity.image
  const sources: { url: string; width?: number }[] = [
    ...(entity.coverArt?.sources || []),
    ...(entity.visualIdentity?.image || []).map((i: any) => ({ url: i.url, width: i.maxWidth })),
  ]
  const image = sources.slice().sort((a, b) => (a.width || 0) - (b.width || 0)).find((s) => (s.width || 300) >= 250)?.url ?? sources[0]?.url

  const tracks: EmbedTrack[] = entity.trackList
    .filter((t: any) => t?.entityType === 'track' && t.isPlayable !== false && t.uri)
    .map((t: any) => ({
      id: String(t.uri).split(':').pop(),
      uri: t.uri,
      name: t.title,
      artists: String(t.subtitle || '')
        .split(/,\s*/)
        .filter(Boolean),
      album: ref.kind === 'album' ? entity.name : '',
      durationMs: t.duration || 0,
      previewUrl: t.audioPreview?.url || null,
      // num álbum todas as faixas têm a mesma capa; em playlists a capa da faixa não vem
      image: ref.kind === 'album' ? image : undefined,
    }))

  return {
    status: 200,
    body: { kind: ref.kind, id: ref.id, name: entity.name || entity.title, owner: entity.subtitle || '', image, tracks },
  }
}

// ---------------------------------------------------------------------------
// Busca (GET /api/spotify?search=<texto>&type=playlist|track)
// Usa o fluxo "client credentials" do app: precisa de SPOTIFY_CLIENT_SECRET nas variáveis de ambiente
// do Vercel. O segredo fica só no servidor. Sem ele, responde 501 e o jogo usa a busca do Deezer.
// ---------------------------------------------------------------------------

const DEFAULT_CLIENT_ID = 'b23f118532f04f2d86064b513314548d'
let appToken: { value: string; exp: number } | null = null
// sem depender dos tipos do Node: este arquivo também é importado (só tipos/parse) pelo front
const env = (k: string): string | undefined => (globalThis as any).process?.env?.[k]

async function getAppToken(): Promise<string | null> {
  const secret = env('SPOTIFY_CLIENT_SECRET')
  if (!secret) return null
  if (appToken && appToken.exp - 60_000 > Date.now()) return appToken.value
  const id = env('SPOTIFY_CLIENT_ID') || DEFAULT_CLIENT_ID
  const r = await fetch('https://accounts.spotify.com/api/token', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Authorization: `Basic ${btoa(`${id}:${secret}`)}`,
    },
    body: 'grant_type=client_credentials',
  })
  if (!r.ok) throw new Error(`login do app no Spotify falhou (${r.status}) — confira o Client Secret`)
  const j: any = await r.json()
  appToken = { value: j.access_token, exp: Date.now() + j.expires_in * 1000 }
  return appToken.value
}

export interface SearchPlaylist {
  id: string
  name: string
  image?: string
  owner: string
  total: number | null
}

const pickImage = (imgs: any[] = []) =>
  imgs
    .slice()
    .sort((a, b) => (a.width || 0) - (b.width || 0))
    .find((i) => (i.width || 300) >= 250)?.url ?? imgs[0]?.url

export async function searchSpotify(q: string, type: string): Promise<{ status: number; body: any }> {
  q = q.trim().slice(0, 100)
  if (!q) return { status: 200, body: { items: [] } }
  if (type !== 'playlist' && type !== 'track') return { status: 400, body: { error: 'type inválido' } }
  const token = await getAppToken()
  if (!token) return { status: 501, body: { error: 'Busca do Spotify não configurada (falta SPOTIFY_CLIENT_SECRET).', code: 'no-secret' } }

  const doSearch = (t: string) =>
    fetch(`https://api.spotify.com/v1/search?type=${type}&limit=10&q=${encodeURIComponent(q)}`, {
      headers: { Authorization: `Bearer ${t}` },
    })
  let r = await doSearch(token)
  if (r.status === 401) {
    appToken = null
    r = await doSearch((await getAppToken())!)
  }
  if (!r.ok) return { status: 502, body: { error: `A busca do Spotify respondeu ${r.status}.` } }
  const j: any = await r.json()

  if (type === 'playlist') {
    // a busca às vezes devolve itens null; em 2026 "tracks" virou "items" na playlist
    const items: SearchPlaylist[] = (j.playlists?.items || [])
      .filter((p: any) => p?.id)
      .map((p: any) => ({
        id: p.id,
        name: p.name,
        image: pickImage(p.images),
        owner: p.owner?.display_name || p.owner?.id || '',
        total: p.items?.total ?? p.tracks?.total ?? null,
      }))
    return { status: 200, body: { items } }
  }
  const items = (j.tracks?.items || [])
    .filter((t: any) => t?.id && t.type === 'track')
    .map((t: any) => ({
      id: t.id,
      uri: t.uri,
      name: t.name,
      artists: (t.artists || []).map((a: any) => a.name),
      album: t.album?.name || '',
      image: pickImage(t.album?.images),
      durationMs: t.duration_ms,
      isrc: t.external_ids?.isrc,
      previewUrl: t.preview_url ?? null,
    }))
  return { status: 200, body: { items } }
}

// Handler no formato das Vercel Functions (Node.js)
export default async function handler(req: any, res: any) {
  try {
    const params = new URL(req.url, 'http://localhost').searchParams
    const search = params.get('search')
    const { status, body } =
      search !== null
        ? await searchSpotify(search, params.get('type') || 'playlist')
        : await fetchSpotifyCollection(params.get('url') || '')
    res.setHeader('Content-Type', 'application/json; charset=utf-8')
    if (status === 200)
      res.setHeader('Cache-Control', `public, s-maxage=${search !== null ? 600 : 3600}, stale-while-revalidate=86400`)
    res.statusCode = status
    res.end(JSON.stringify(body))
  } catch (e: any) {
    res.statusCode = 500
    res.setHeader('Content-Type', 'application/json; charset=utf-8')
    res.end(JSON.stringify({ error: `Falha ao ler o Spotify: ${e?.message || e}` }))
  }
}
