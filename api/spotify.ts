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

// Handler no formato das Vercel Functions (Node.js)
export default async function handler(req: any, res: any) {
  try {
    const url = new URL(req.url, 'http://localhost').searchParams.get('url') || ''
    const { status, body } = await fetchSpotifyCollection(url)
    res.setHeader('Content-Type', 'application/json; charset=utf-8')
    if (status === 200) res.setHeader('Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=86400')
    res.statusCode = status
    res.end(JSON.stringify(body))
  } catch (e: any) {
    res.statusCode = 500
    res.setHeader('Content-Type', 'application/json; charset=utf-8')
    res.end(JSON.stringify({ error: `Falha ao ler o Spotify: ${e?.message || e}` }))
  }
}
