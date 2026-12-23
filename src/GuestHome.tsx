import { useEffect, useMemo, useRef, useState } from 'react'
import { PreviewEngine } from './audio'
import {
  getChart,
  getChartPlaylists,
  getGenres,
  getPlaylist,
  getPlaylistTracks,
  playlistIdFromText,
  searchDeezer,
  searchPlaylists,
  type DzGenre,
  type DzPlaylist,
} from './deezer'
import { Game } from './Game'
import { dedupe, loadStats, STEPS } from './game'
import type { Track } from './spotify'
import { Logo, Option, useSettings } from './ui'

// Modo sem conta: músicas das paradas e playlists públicas do Deezer, áudio pelas prévias de 30 s.
// (As paradas/playlists do Spotify não podem ser lidas sem login — nem com login, em apps de desenvolvimento.)

type Tab = 'chart' | 'genre' | 'playlists'

const cache = new Map<string, Track[]>()
async function cached(key: string, fn: () => Promise<Track[]>) {
  if (!cache.has(key)) cache.set(key, await fn())
  return cache.get(key)!
}

export function GuestHome({ onLogin }: { onLogin: () => void }) {
  const [settings, update] = useSettings()
  const [tab, setTab] = useState<Tab>('chart')
  const [genres, setGenres] = useState<DzGenre[] | null>(null)
  const [genre, setGenre] = useState<DzGenre | null>(null)
  const [hot, setHot] = useState<DzPlaylist[] | null>(null)
  const [query, setQuery] = useState('')
  const [found, setFound] = useState<DzPlaylist[] | null>(null)
  const [picked, setPicked] = useState<Map<number, DzPlaylist>>(new Map())
  const [loading, setLoading] = useState('')
  const [error, setError] = useState('')
  const engine = useRef<PreviewEngine | null>(null)
  const [game, setGame] = useState<{ pool: Track[]; name: string; notice: string } | null>(null)
  const stats = useMemo(loadStats, [game])

  useEffect(() => {
    if (tab === 'genre' && !genres)
      getGenres()
        .then((g) => {
          setGenres(g)
          setGenre((cur) => cur ?? g[0] ?? null)
        })
        .catch((e) => setError(e.message))
    if (tab === 'playlists' && !hot) getChartPlaylists().then(setHot).catch((e) => setError(e.message))
  }, [tab, genres, hot])

  // busca de playlists (ou link/número do Deezer colado)
  useEffect(() => {
    const q = query.trim()
    if (q.length < 2) return setFound(null)
    const t = setTimeout(() => {
      const id = playlistIdFromText(q)
      ;(id ? getPlaylist(id).then((p) => [p]) : searchPlaylists(q))
        .then(setFound)
        .catch(() => setFound([]))
    }, 350)
    return () => clearTimeout(t)
  }, [query])

  const toggle = (p: DzPlaylist) =>
    setPicked((m) => {
      const n = new Map(m)
      if (n.has(p.id)) n.delete(p.id)
      else n.set(p.id, p)
      return n
    })

  const sourceName =
    tab === 'chart'
      ? 'Top do momento'
      : tab === 'genre'
        ? `Top ${genre?.name ?? ''}`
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
      if (tab === 'chart') pool = await cached('chart', () => getChart(0))
      if (tab === 'genre' && genre) pool = await cached(`g:${genre.id}`, () => getChart(genre.id))
      if (tab === 'playlists') {
        let failed = 0
        for (const [i, p] of [...picked.values()].entries()) {
          setLoading(`Carregando playlist ${i + 1}/${picked.size}…`)
          try {
            pool.push(...(await cached(`pl:${p.id}`, () => getPlaylistTracks(p.id))))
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
        search={searchDeezer}
        onExit={() => {
          engine.current?.stop()
          setGame(null)
        }}
      />
    )

  const list = found ?? hot ?? []
  const canStart = !loading && (tab !== 'playlists' || picked.size > 0) && (tab !== 'genre' || !!genre)
  const winPct = stats.played ? Math.round((stats.won / stats.played) * 100) : 0

  return (
    <div className="home">
      <header className="home-top">
        <Logo />
        <button className="link" onClick={onLogin}>
          entrar com Spotify
        </button>
      </header>

      <p className="card guest-note small">
        Jogando <b>sem conta</b>: músicas das paradas e playlists públicas, com prévias de 30 s (o trecho nem
        sempre é o começo da música). Entre com o Spotify para jogar com as <i>suas</i> músicas.
      </p>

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
          {tab === 'chart' && <p>As 100 músicas mais tocadas agora no seu país.</p>}
          {tab === 'genre' &&
            (!genres ? (
              <p className="muted pulse">Carregando gêneros…</p>
            ) : (
              <>
                <p>As mais tocadas de um gênero.</p>
                <div className="chips">
                  {genres.map((g) => (
                    <button key={g.id} className={genre?.id === g.id ? 'on' : ''} onClick={() => setGenre(g)}>
                      {g.name}
                    </button>
                  ))}
                </div>
              </>
            ))}
          {tab === 'playlists' && (
            <>
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Buscar playlist (ex.: sertanejo, anos 80) ou colar link do Deezer"
              />
              {picked.size > 0 && (
                <div className="chips picked">
                  {[...picked.values()].map((p) => (
                    <button key={p.id} className="on" onClick={() => toggle(p)} title="Remover">
                      {p.name} ✕
                    </button>
                  ))}
                </div>
              )}
              <p className="small muted">{found ? 'Resultados da busca' : 'Playlists em alta'} — escolha uma ou várias.</p>
              {!found && !hot ? (
                <p className="muted pulse">Carregando playlists…</p>
              ) : (
                <ul className="playlists">
                  {list.map((p) => (
                    <li key={p.id}>
                      <label className={picked.has(p.id) ? 'on' : ''}>
                        <input type="checkbox" checked={picked.has(p.id)} onChange={() => toggle(p)} />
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

      <footer className="small muted">Músicas e prévias fornecidas pelo Deezer.</footer>
    </div>
  )
}
