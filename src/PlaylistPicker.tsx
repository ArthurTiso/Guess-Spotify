import { useEffect, useMemo, useState } from 'react'
import type { PlaylistRef } from './sources'
import { getLikedCount, getPlaylists, searchPlaylistsApi, type Playlist } from './spotify'
import { fetchSpotifyLink, parseSpotifyRef } from './spotifyEmbed'

// Aba "Playlists" do modo logado: curtidas + playlists da pessoa + busca no Spotify + link colado.

export interface PickItem {
  key: string
  ref: PlaylistRef
  name: string
  image?: string
  sub: string
}

export const LIKED: PickItem = { key: 'liked', ref: { type: 'liked' }, name: 'Músicas curtidas', sub: 'Todas as que você curtiu' }

const norm = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()

export function PlaylistPicker(p: {
  meId: string | null
  picked: Map<string, PickItem>
  onToggle: (item: PickItem) => void
  onError: (msg: string) => void
}) {
  const [own, setOwn] = useState<Playlist[] | null>(null)
  const [likedCount, setLikedCount] = useState<number | null>(null)
  const [q, setQ] = useState('')
  const [remote, setRemote] = useState<{ title: string; items: PickItem[] } | null>(null)
  const [remoteError, setRemoteError] = useState('')
  const [searching, setSearching] = useState(false)

  useEffect(() => {
    getPlaylists()
      .then(setOwn)
      .catch((e) => {
        setOwn([])
        p.onError(`Não consegui listar suas playlists: ${e.message}`)
      })
    getLikedCount()
      .then(setLikedCount)
      .catch(() => {})
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const ownIds = useMemo(() => new Set((own || []).map((x) => x.id)), [own])
  const readable = (x: Playlist) => !p.meId || x.ownerId === p.meId || x.collaborative

  const ownItem = (x: Playlist): PickItem => ({
    key: `pl:${x.id}`,
    ref: { type: 'own', id: x.id },
    name: x.name,
    image: x.image,
    sub: readable(x)
      ? `${x.owner}${x.total != null ? ` · ${x.total} músicas` : ''}`
      : `de ${x.owner} · leitura pública, até 100 músicas`,
  })

  // busca no Spotify (com o login da pessoa) ou link colado
  useEffect(() => {
    const text = q.trim()
    setRemoteError('')
    if (text.length < 2) return setRemote(null)
    const link = parseSpotifyRef(text)
    const t = setTimeout(() => {
      setSearching(true)
      const run = link
        ? fetchSpotifyLink(text).then((c) => ({
            title: link.kind === 'album' ? 'Álbum do link' : 'Playlist do link',
            items: [
              {
                key: `sp:${link.kind}:${link.id}`,
                ref: { type: 'public', ref: text } as PlaylistRef,
                name: c.name,
                image: c.image,
                sub: `${c.owner ? `${c.owner} · ` : ''}${c.tracks.length} músicas`,
              },
            ],
          }))
        : searchPlaylistsApi(text).then((list) => ({
            title: 'No Spotify',
            items: list.map((x) =>
              ownIds.has(x.id)
                ? ownItem(x)
                : {
                    key: `sp:playlist:${x.id}`,
                    ref: { type: 'public', ref: `playlist/${x.id}` } as PlaylistRef,
                    name: x.name,
                    image: x.image,
                    sub: `${x.owner}${x.total != null ? ` · ${x.total} músicas` : ''}`,
                  },
            ),
          }))
      run
        .then(setRemote)
        .catch((e) => {
          setRemote({ title: link ? 'Link' : 'No Spotify', items: [] })
          setRemoteError(e?.message || String(e))
        })
        .finally(() => setSearching(false))
    }, 350)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, ownIds])

  const isLink = !!parseSpotifyRef(q)
  const liked: PickItem = { ...LIKED, sub: likedCount != null ? `${likedCount} músicas · todas as que você curtiu` : LIKED.sub }
  const mine: PickItem[] = isLink
    ? []
    : [liked, ...(own || []).slice().sort((a, b) => Number(readable(b)) - Number(readable(a))).map(ownItem)].filter(
        (it) => !q.trim() || norm(it.name).includes(norm(q.trim())),
      )

  const row = (it: PickItem) => (
    <li key={it.key}>
      <label className={`${p.picked.has(it.key) ? 'on' : ''} ${it.sub.includes('leitura pública') ? 'dim' : ''}`}>
        <input type="checkbox" checked={p.picked.has(it.key)} onChange={() => p.onToggle(it)} />
        {it.key === 'liked' ? (
          <span className="ph liked" aria-hidden>
            ♥
          </span>
        ) : it.image ? (
          <img src={it.image} alt="" loading="lazy" />
        ) : (
          <span className="ph" />
        )}
        <span>
          {it.name}
          <small>{it.sub}</small>
        </span>
      </label>
    </li>
  )

  return (
    <>
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filtrar, buscar no Spotify ou colar link" />
      {p.picked.size > 0 && (
        <div className="chips picked">
          {[...p.picked.values()].map((it) => (
            <button key={it.key} className="on" onClick={() => p.onToggle(it)} title="Remover">
              {it.name} ✕
            </button>
          ))}
        </div>
      )}
      <p className="small muted">
        Escolha uma ou várias — as músicas são misturadas. Playlists de outras pessoas e links: até 100 músicas (precisam
        ser públicas).
      </p>

      {!isLink && (
        <>
          <p className="list-title">Suas playlists</p>
          {!own ? (
            <p className="muted pulse">Carregando playlists…</p>
          ) : (
            <ul className="playlists">
              {mine.map(row)}
              {mine.length === 0 && <li className="muted small">Nenhuma das suas playlists tem esse nome.</li>}
            </ul>
          )}
        </>
      )}

      {(remote || searching) && (
        <>
          <p className="list-title">{remote?.title ?? (isLink ? 'Link' : 'No Spotify')}</p>
          {remoteError && <p className="small error-text">{remoteError}</p>}
          {searching && !remote?.items.length ? (
            <p className="muted pulse">{isLink ? 'Lendo o link…' : 'Buscando…'}</p>
          ) : (
            <ul className="playlists">
              {remote?.items.map(row)}
              {remote && !remote.items.length && !remoteError && <li className="muted small">Nada encontrado.</li>}
            </ul>
          )}
        </>
      )}
    </>
  )
}
