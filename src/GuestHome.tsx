import { useEffect, useMemo, useRef, useState } from 'react'
import { PreviewEngine } from './audio'
import {
  getPlaylist,
  getPlaylistTracks,
  playlistIdFromText,
  searchDeezer,
  searchPlaylists,
  type DzPlaylist,
} from './deezer'
import { Game } from './Game'
import { GENRES, SUGGESTED, TOPS, type CatalogItem } from './spotifyCatalog'
import { searchSpotifyPlaylists, searchSpotifyTracks, type SpotifyCollection } from './spotifyEmbed'
import type { SearchPlaylist } from '../api/spotify'
import { fetchSpotifyLink, parseSpotifyRef } from './spotifyEmbed'
import { dedupe, loadStats, STEPS } from './game'
import type { Track } from './spotify'
import { Credits, Logo, Option, useSettings } from './ui'

// Modo sem conta: músicas das paradas e playlists públicas do Deezer, áudio pelas prévias de 30 s.
// (As paradas/playlists do Spotify não podem ser lidas sem login — nem com login, em apps de desenvolvimento.)

type Tab = 'chart' | 'genre' | 'playlists'

/** Uma playlist escolhível: do Deezer (busca/em alta) ou de um link do Spotify colado. */
interface Pick {
  key: string
  source: 'deezer' | 'spotify'
  ref: string // id do Deezer ou o link do Spotify
  name: string
  image?: string
  owner: string
  total: number | null
}

const fromSpotify = (kind: 'playlist' | 'album', id: string, ref: string, c: SpotifyCollection): Pick => ({
  key: `sp:${kind}:${id}`,
  source: 'spotify',
  ref,
  name: c.name,
  image: c.image,
  owner: `${kind === 'album' ? 'Álbum' : 'Playlist'} do Spotify${c.owner && c.owner !== 'Spotify' ? ` · ${c.owner}` : ''}`,
  total: c.tracks.length,
})

const fromSearch = (p: SearchPlaylist): Pick => ({
  key: `sp:playlist:${p.id}`,
  source: 'spotify',
  ref: `playlist/${p.id}`,
  name: p.name,
  image: p.image,
  owner: `Spotify${p.owner && p.owner !== 'Spotify' ? ` · ${p.owner}` : ''}`,
  total: p.total,
})

// sugestões de resposta no jogo: Spotify se a busca estiver configurada, senão Deezer
const guessSearch = (q: string) => searchSpotifyTracks(q).catch(() => searchDeezer(q))

const fromDz = (p: DzPlaylist): Pick => ({
  key: `dz:${p.id}`,
  source: 'deezer',
  ref: String(p.id),
  name: p.name,
  image: p.image,
  owner: p.owner,
  total: p.total,
})

const cache = new Map<string, Track[]>()
async function cached(key: string, fn: () => Promise<Track[]>) {
  if (!cache.has(key)) cache.set(key, await fn())
  return cache.get(key)!
}

export function GuestHome({ onLogin }: { onLogin: () => void }) {
  const [settings, update] = useSettings()
  const [tab, setTab] = useState<Tab>('chart')
  const [top, setTop] = useState<CatalogItem>(TOPS[0])
  const [genre, setGenre] = useState<CatalogItem>(GENRES[0].items[0])
  const [hot, setHot] = useState<Pick[] | null>(null)
  const [hotDone, setHotDone] = useState(false)
  const [query, setQuery] = useState('')
  const [found, setFound] = useState<Pick[] | null>(null)
  const [searchError, setSearchError] = useState('')
  const [foundFrom, setFoundFrom] = useState<'spotify' | 'deezer'>('spotify')
  const [picked, setPicked] = useState<Map<string, Pick>>(new Map())
  const [loading, setLoading] = useState('')
  const [error, setError] = useState('')
  const engine = useRef<PreviewEngine | null>(null)
  const [game, setGame] = useState<{ pool: Track[]; name: string; notice: string } | null>(null)
  const stats = useMemo(loadStats, [game])

  // sugestões: playlists populares do Spotify, aparecendo conforme carregam (na ordem da lista)
  useEffect(() => {
    if (tab !== 'playlists' || hot) return
    const slots: (Pick | null)[] = SUGGESTED.map(() => null)
    let pending = SUGGESTED.length
    setHot([])
    SUGGESTED.forEach((id, i) =>
      fetchSpotifyLink(`playlist/${id}`)
        .then((c) => (slots[i] = fromSpotify('playlist', id, `playlist/${id}`, c)))
        .catch(() => {})
        .finally(() => {
          pending--
          setHot(slots.filter((s): s is Pick => !!s))
          if (!pending) setHotDone(true)
          if (!pending && !slots.some(Boolean))
            setError('Não consegui carregar as sugestões do Spotify. Busque uma playlist ou cole um link.')
        }),
    )
  }, [tab, hot])

  // busca de playlists, ou link colado (Spotify: playlist/álbum; Deezer: playlist ou número)
  useEffect(() => {
    const q = query.trim()
    setSearchError('')
    if (q.length < 2) return setFound(null)
    const t = setTimeout(() => {
      const sp = parseSpotifyRef(q)
      const dzId = sp ? null : playlistIdFromText(q)
      const run: Promise<Pick[]> = sp
        ? fetchSpotifyLink(q).then((c) => [fromSpotify(sp.kind, sp.id, q, c)])
        : dzId
          ? getPlaylist(dzId).then((p) => [fromDz(p)])
          : searchSpotifyPlaylists(q)
              .then((l) => {
                setFoundFrom('spotify')
                return l.map(fromSearch)
              })
              .catch(async () => {
                setFoundFrom('deezer')
                return (await searchPlaylists(q)).map(fromDz)
              })
      run.then(setFound).catch((e) => {
        setFound([])
        setSearchError(e?.message || String(e))
      })
    }, 350)
    return () => clearTimeout(t)
  }, [query])

  const searchInput = useRef<HTMLInputElement>(null)
  // atalho da dica: vai para a aba Playlists e foca o campo para colar o link
  const goToMyPlaylist = () => {
    setTab('playlists')
    setTimeout(() => {
      searchInput.current?.focus()
      searchInput.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    }, 50)
  }

  const toggle = (p: Pick) =>
    setPicked((m) => {
      const n = new Map(m)
      if (n.has(p.key)) n.delete(p.key)
      else n.set(p.key, p)
      return n
    })

  const sourceName =
    tab === 'chart'
      ? `Top do momento · ${top.label}`
      : tab === 'genre'
        ? genre.label
        : picked.size === 1
          ? [...picked.values()][0].name
          : `${picked.size} playlists`

  const start = async () => {
    setError('')
    const eng = (engine.current ??= new PreviewEngine())
    eng.unlock() // dentro do clique (celulares)
    setLoading('Carregando músicas…')
    try {
      let pool: Track[] = []
      let notice = ''
      // paradas e gêneros: playlists do Spotify, lidas pelo link público
      const fromSpotify = async (item: CatalogItem) =>
        cached(`sp:${item.id}`, async () => (await fetchSpotifyLink(`playlist/${item.id}`)).tracks)
      if (tab === 'chart') pool = await fromSpotify(top)
      if (tab === 'genre') pool = await fromSpotify(genre)
      if (tab === 'playlists') {
        let failed = 0
        for (const [i, p] of [...picked.values()].entries()) {
          setLoading(`Carregando playlist ${i + 1}/${picked.size}…`)
          try {
            pool.push(
              ...(await cached(p.key, async () =>
                p.source === 'spotify' ? (await fetchSpotifyLink(p.ref)).tracks : getPlaylistTracks(p.ref),
              )),
            )
          } catch {
            failed++
          }
        }
        if (failed) notice = `${failed} playlist(s) não puderam ser carregadas e foram puladas.`
      }
      pool = dedupe(pool)
      if (pool.length < 2) throw new Error('Essa fonte tem poucas músicas com prévia. Escolha outra.')
      setGame({ pool, name: sourceName, notice })
    } catch (e: any) {
      setError(e?.message || String(e))
    } finally {
      setLoading('')
    }
  }

  if (game)
    return (
      <Game
        pool={game.pool}
        engine={engine.current!}
        settings={settings}
        sourceName={game.name}
        notice={game.notice}
        search={guessSearch}
        onExit={() => {
          engine.current?.stop()
          setGame(null)
        }}
      />
    )

  const list = found ?? hot ?? []
  const canStart = !loading && (tab !== 'playlists' || picked.size > 0)
  const winPct = stats.played ? Math.round((stats.won / stats.played) * 100) : 0

  return (
    <div className="home">
      <header className="home-top">
        <Logo />
        <button className="link" onClick={onLogin}>
          entrar com Spotify
        </button>
      </header>

      <div className="card guest-note small">
        <p>
          Quer jogar com as <i>suas</i> músicas? Cole o link de uma playlist sua (pública) na aba Playlists. Para usar
          as curtidas, adicione-as a uma playlist pública no Spotify.
        </p>
        <button className="ghost" onClick={goToMyPlaylist}>
          Usar minha playlist
        </button>
        <p className="tiny">Sem conta o áudio é a prévia de 30 s, e o trecho nem sempre é o começo da música.</p>
      </div>

      {stats.played > 0 && (
        <div className="stats">
          <div>
            <b>{stats.played}</b>
            <span>jogadas</span>
          </div>
          <div>
            <b>{winPct}%</b>
            <span>acertos</span>
          </div>
          <div>
            <b>{stats.streak}</b>
            <span>sequência</span>
          </div>
          <div>
            <b>{stats.bestStreak}</b>
            <span>recorde</span>
          </div>
        </div>
      )}

      <section>
        <h3>De onde vêm as músicas?</h3>
        <div className="tabs" role="tablist">
          {(
            [
              ['chart', 'Top do momento'],
              ['genre', 'Por gênero'],
              ['playlists', 'Playlists'],
            ] as const
          ).map(([k, label]) => (
            <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>
              {label}
            </button>
          ))}
        </div>

        <div className="card tab-body">
          {tab === 'chart' && (
            <>
              <p>As 50 mais tocadas agora no Spotify (paradas oficiais).</p>
              <div className="chips">
                {TOPS.map((t) => (
                  <button key={t.id} className={top.id === t.id ? 'on' : ''} onClick={() => setTop(t)}>
                    {t.label}
                  </button>
                ))}
              </div>
            </>
          )}
          {tab === 'genre' && (
            <>
              <p>Playlists de gênero do Spotify.</p>
              {GENRES.map((g) => (
                <div key={g.group} className="genre-group">
                  <span className="small muted">{g.group}</span>
                  <div className="chips">
                    {g.items.map((it) => (
                      <button key={it.id} className={genre.id === it.id ? 'on' : ''} onClick={() => setGenre(it)}>
                        {it.label}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </>
          )}
          {tab === 'playlists' && (
            <>
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                ref={searchInput}
                placeholder="Buscar playlist ou colar link do Spotify/Deezer"
              />
              {searchError && <p className="small error-text">{searchError}</p>}
              {picked.size > 0 && (
                <div className="chips picked">
                  {[...picked.values()].map((p) => (
                    <button key={p.key} className="on" onClick={() => toggle(p)} title="Remover">
                      {p.name} ✕
                    </button>
                  ))}
                </div>
              )}
              <p className="small muted">
                {found ? `Resultados da busca${foundFrom === 'deezer' ? ' (Deezer)' : ''}` : 'Sugestões do Spotify'} — escolha
                uma ou várias. Playlists do Spotify: até 100 músicas.
              </p>
              {!found && !hot?.length && !hotDone ? (
                <p className="muted pulse">Carregando playlists…</p>
              ) : (
                <ul className="playlists">
                  {list.map((p) => (
                    <li key={p.key}>
                      <label className={picked.has(p.key) ? 'on' : ''}>
                        <input type="checkbox" checked={picked.has(p.key)} onChange={() => toggle(p)} />
                        {p.image ? <img src={p.image} alt="" loading="lazy" /> : <span className="ph" />}
                        <span>
                          {p.name}
                          <small>
                            {p.owner}
                            {p.total != null ? ` · ${p.total} músicas` : ''}
                          </small>
                        </span>
                      </label>
                    </li>
                  ))}
                  {list.length === 0 && <li className="muted small">Nenhuma playlist encontrada.</li>}
                </ul>
              )}
            </>
          )}
        </div>
      </section>

      <section>
        <h3>Partida</h3>
        <div className="options">
          <Option
            label="Modo"
            value={settings.mode}
            onChange={(v) => update({ mode: v as typeof settings.mode })}
            choices={[
              ['match', `${settings.rounds} músicas`],
              ['endless', 'Infinito'],
            ]}
          />
          {settings.mode === 'match' && (
            <Option
              label="Rodadas"
              value={String(settings.rounds)}
              onChange={(v) => update({ rounds: Number(v) })}
              choices={[
                ['5', '5'],
                ['10', '10'],
                ['20', '20'],
              ]}
            />
          )}
          <Option
            label="Sugestões"
            value={settings.suggest}
            onChange={(v) => update({ suggest: v as typeof settings.suggest })}
            choices={[
              ['all', 'Qualquer música'],
              ['source', 'Só da fonte (fácil)'],
            ]}
          />
        </div>
        <p className="small muted">
          Trechos: {STEPS.map((s) => (s < 1000 ? `${s / 1000}`.replace('.', ',') : s / 1000)).join(' → ')} segundos.
        </p>
      </section>

      {error && <p className="card error">{error}</p>}

      <div className="start">
        <button className="big" disabled={!canStart} onClick={start}>
          {loading || (tab === 'playlists' && !picked.size ? 'Escolha uma playlist' : 'Jogar')}
        </button>
      </div>

      <footer className="small muted">
        Músicas e prévias do Spotify; capas e busca de reserva pelo Deezer.
        <Credits />
      </footer>
    </div>
  )
}
