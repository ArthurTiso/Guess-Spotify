import { useEffect, useMemo, useRef, useState } from 'react'
import { PreviewEngine, SpotifyEngine, type AudioEngine } from './audio'
import { clientIdFromEnv, getClientId, handleRedirect, isLoggedIn, login, logout, redirectUri, setClientId } from './auth'
import { Game, type Settings } from './Game'
import { loadStats, STEPS } from './game'
import { loadSource, sourceLabel, TOP_LABEL, type Source } from './sources'
import { ApiError, getMe, getPlaylists, type Playlist, type TopRange, type Track } from './spotify'

const LS_SETTINGS = 'ouviu.settings'
const defaultSettings: Settings = { audio: 'auto', suggest: 'all', mode: 'match', rounds: 10 }

function useSettings() {
  const [s, set] = useState<Settings>(() => {
    try {
      return { ...defaultSettings, ...JSON.parse(localStorage.getItem(LS_SETTINGS) || '{}') }
    } catch {
      return defaultSettings
    }
  })
  const update = (patch: Partial<Settings>) =>
    set((cur) => {
      const n = { ...cur, ...patch }
      localStorage.setItem(LS_SETTINGS, JSON.stringify(n))
      return n
    })
  return [s, update] as const
}

type Phase = 'boot' | 'setup' | 'login' | 'home'

export default function App() {
  const [phase, setPhase] = useState<Phase>('boot')
  const [authError, setAuthError] = useState('')

  useEffect(() => {
    handleRedirect()
      .then((err) => {
        if (err) setAuthError(err)
      })
      .catch((e) => setAuthError(String(e)))
      .finally(() => setPhase(!getClientId() ? 'setup' : isLoggedIn() ? 'home' : 'login'))
  }, [])

  return (
    <main>
      {phase === 'boot' && <p className="center muted pulse">Carregando…</p>}
      {phase === 'setup' && <Setup onDone={() => setPhase('login')} />}
      {phase === 'login' && <Login error={authError} onChangeClient={() => setPhase('setup')} />}
      {phase === 'home' && (
        <Home
          onLogout={() => {
            logout()
            setPhase('login')
          }}
        />
      )}
    </main>
  )
}

function Logo() {
  return (
    <div className="logo">
      <svg viewBox="0 0 64 64" aria-hidden>
        <path d="M18 40V24M26 46V18M34 38V26M42 44V20M50 36V28" stroke="currentColor" strokeWidth="5" strokeLinecap="round" />
      </svg>
      <span>Ouviu?</span>
    </div>
  )
}

function Setup({ onDone }: { onDone: () => void }) {
  const [id, setId] = useState(getClientId())
  return (
    <div className="narrow">
      <Logo />
      <div className="card">
        <h2>Configurar app do Spotify</h2>
        <ol className="steps">
          <li>
            Abra o{' '}
            <a href="https://developer.spotify.com/dashboard" target="_blank" rel="noreferrer">
              Spotify Developer Dashboard
            </a>{' '}
            e crie um app (marque <b>Web API</b> e <b>Web Playback SDK</b>).
          </li>
          <li>
            Em <i>Redirect URIs</i>, adicione exatamente:
            <code className="copy">{redirectUri()}</code>
          </li>
          <li>
            Em <i>User Management</i>, adicione o e-mail da sua conta Spotify (e de até 4 amigos).
          </li>
          <li>Cole o Client ID abaixo.</li>
        </ol>
        <input value={id} onChange={(e) => setId(e.target.value)} placeholder="Client ID" spellCheck={false} />
        <button
          disabled={id.trim().length < 20}
          onClick={() => {
            setClientId(id)
            onDone()
          }}
        >
          Salvar
        </button>
      </div>
    </div>
  )
}

function Login({ error, onChangeClient }: { error: string; onChangeClient: () => void }) {
  return (
    <div className="narrow hero">
      <Logo />
      <p className="lead">Adivinhe a música em meio segundo — com as músicas que você escuta.</p>
      {error && <p className="card error">{error}</p>}
      <button className="big" onClick={login}>
        Entrar com Spotify
      </button>
      {!clientIdFromEnv() && (
        <button className="link" onClick={onChangeClient}>
          Trocar Client ID
        </button>
      )}
    </div>
  )
}

/** Traduz erros do Spotify (principalmente 403) em algo que dá para resolver. */
function explainError(e: any, source?: Source): string {
  if (!(e instanceof ApiError)) return e?.message || String(e)
  const raw = `(Spotify: ${e.status} em ${e.path} — "${e.message}")`
  if (e.status === 403 && /regist|dashboard/i.test(e.message))
    return `Esta conta do Spotify não está liberada no app. O e-mail em "User Management" precisa ser exatamente o da conta Spotify desta pessoa (veja em spotify.com → Conta). Depois de adicionar, espere alguns minutos, toque em "sair" e entre de novo. ${raw}`
  if (e.status === 403 && source?.kind === 'playlists')
    return `O Spotify bloqueou esta playlist. Apps em modo de desenvolvimento só conseguem ler playlists criadas por você (ou colaborativas) — playlists seguidas, de amigos ou do próprio Spotify ficam de fora. Dica: no Spotify, adicione as músicas dela a uma playlist sua. ${raw}`
  if (e.status === 403) return `O Spotify recusou o acesso. ${raw}`
  return `Erro ao falar com o Spotify ${raw}`
}

type SpotifyStatus = { s: 'off' } | { s: 'connecting' } | { s: 'ready'; engine: SpotifyEngine } | { s: 'error'; msg: string }

function Home({ onLogout }: { onLogout: () => void }) {
  const [settings, update] = useSettings()
  const [me, setMe] = useState<{ display_name?: string; id: string } | null>(null)
  const [source, setSource] = useState<Source>({ kind: 'liked' })
  const [range, setRange] = useState<TopRange>('medium_term')
  const [playlists, setPlaylists] = useState<Playlist[] | null>(null)
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [filter, setFilter] = useState('')
  const [tab, setTab] = useState<'liked' | 'top' | 'playlists' | 'recent' | 'mix'>('liked')
  const [loading, setLoading] = useState('')
  const [error, setError] = useState('')
  const [sp, setSp] = useState<SpotifyStatus>({ s: 'off' })
  const preview = useRef<PreviewEngine | null>(null)
  const [game, setGame] = useState<{ pool: Track[]; engine: AudioEngine; name: string; notice: string } | null>(null)
  const stats = useMemo(loadStats, [game])

  useEffect(() => {
    getMe()
      .then(setMe)
      .catch((e) =>
        String(e).includes('not-logged-in')
          ? onLogout()
          : setError(explainError(e)),
      )
  }, [onLogout])

  // Conecta o player do Spotify em segundo plano (precisa existir antes do clique em "Jogar").
  useEffect(() => {
    if (settings.audio === 'preview' || sp.s !== 'off') return
    setSp({ s: 'connecting' })
    SpotifyEngine.create()
      .then((engine) => setSp({ s: 'ready', engine }))
      .catch((e) => setSp({ s: 'error', msg: e.message }))
  }, [settings.audio, sp.s])

  useEffect(() => {
    if (tab === 'playlists' && !playlists)
      getPlaylists()
        .then(setPlaylists)
        .catch((e) => setError(`Não consegui listar playlists. ${explainError(e)}`))
  }, [tab, playlists])

  useEffect(() => {
    if (tab === 'liked') setSource({ kind: 'liked' })
    if (tab === 'recent') setSource({ kind: 'recent' })
    if (tab === 'mix') setSource({ kind: 'mix' })
    if (tab === 'top') setSource({ kind: 'top', range })
    if (tab === 'playlists') {
      const chosen = (playlists || []).filter((p) => picked.has(p.id))
      setSource({
        kind: 'playlists',
        ids: chosen.map((p) => p.id),
        label: chosen.length === 1 ? chosen[0].name : `${chosen.length} playlists`,
      })
    }
  }, [tab, range, picked, playlists])

  const start = async () => {
    setError('')
    // Escolhe o motor de áudio e desbloqueia o som DENTRO do clique (exigência de celulares).
    let engine: AudioEngine
    if (settings.audio !== 'preview' && sp.s === 'ready') engine = sp.engine
    else if (settings.audio === 'spotify') {
      return setError(
        sp.s === 'error' ? `Player do Spotify indisponível: ${sp.msg}` : 'O player do Spotify ainda está conectando…',
      )
    } else engine = preview.current ??= new PreviewEngine()
    engine.unlock()

    setLoading('Carregando músicas…')
    try {
      let notice = ''
      const pool = await loadSource(source, setLoading, (w) => (notice = w))
      if (pool.length < 2) throw new Error('Essa fonte tem poucas músicas. Escolha outra.')
      setGame({ pool, engine, name: sourceLabel(source), notice })
    } catch (e: any) {
      setError(explainError(e, source))
    } finally {
      setLoading('')
    }
  }

  if (game)
    return (
      <Game
        pool={game.pool}
        engine={game.engine}
        settings={settings}
        sourceName={game.name}
        notice={game.notice}
        onExit={() => {
          game.engine.stop()
          setGame(null)
        }}
      />
    )

  // playlists que a pessoa pode ler (dela ou colaborativas) primeiro
  const readable = (p: Playlist) => !me || p.ownerId === me.id || p.collaborative
  const visible = (playlists || [])
    .filter((p) => p.name.toLowerCase().includes(filter.toLowerCase()))
    .sort((a, b) => Number(readable(b)) - Number(readable(a)))
  const canStart = !loading && (source.kind !== 'playlists' || source.ids.length > 0)
  const winPct = stats.played ? Math.round((stats.won / stats.played) * 100) : 0

  return (
    <div className="home">
      <header className="home-top">
        <Logo />
        <div className="user">
          <span className="muted">{me?.display_name || me?.id || ''}</span>
          <button className="link" onClick={onLogout}>
            sair
          </button>
        </div>
      </header>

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
              ['liked', 'Curtidas'],
              ['top', 'Seu top'],
              ['playlists', 'Playlists'],
              ['recent', 'Recentes'],
              ['mix', 'Mix'],
            ] as const
          ).map(([k, label]) => (
            <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>
              {label}
            </button>
          ))}
        </div>

        <div className="card tab-body">
          {tab === 'liked' && <p>Aleatório entre todas as suas músicas curtidas.</p>}
          {tab === 'recent' && <p>Suas últimas ~50 músicas tocadas.</p>}
          {tab === 'mix' && <p>Curtidas + seu top de todos os períodos + recentes, tudo junto.</p>}
          {tab === 'top' && (
            <>
              <p>As músicas que você mais escutou, segundo o Spotify.</p>
              <div className="chips">
                {(Object.keys(TOP_LABEL) as TopRange[]).map((r) => (
                  <button key={r} className={range === r ? 'on' : ''} onClick={() => setRange(r)}>
                    {TOP_LABEL[r]}
                  </button>
                ))}
              </div>
            </>
          )}
          {tab === 'playlists' &&
            (!playlists ? (
              <p className="muted pulse">Carregando playlists…</p>
            ) : (
              <>
                <input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Filtrar playlists" />
                <p className="small muted">
                  Escolha uma ou várias — as músicas são misturadas. Só playlists criadas por você (ou colaborativas)
                  funcionam com certeza.
                </p>
                <ul className="playlists">
                  {visible.map((p) => (
                    <li key={p.id}>
                      <label className={`${picked.has(p.id) ? 'on' : ''} ${readable(p) ? '' : 'dim'}`}>
                        <input
                          type="checkbox"
                          checked={picked.has(p.id)}
                          onChange={() =>
                            setPicked((s) => {
                              const n = new Set(s)
                              if (n.has(p.id)) n.delete(p.id)
                              else n.add(p.id)
                              return n
                            })
                          }
                        />
                        {p.image ? <img src={p.image} alt="" loading="lazy" /> : <span className="ph" />}
                        <span>
                          {p.name}
                          <small>
                            {readable(p) ? p.owner : `⚠ de ${p.owner} — o Spotify pode bloquear`}
                            {readable(p) && p.total != null ? ` · ${p.total} músicas` : ''}
                          </small>
                        </span>
                      </label>
                    </li>
                  ))}
                  {visible.length === 0 && <li className="muted small">Nenhuma playlist.</li>}
                </ul>
              </>
            ))}
        </div>
      </section>

      <section>
        <h3>Partida</h3>
        <div className="options">
          <Option
            label="Modo"
            value={settings.mode}
            onChange={(v) => update({ mode: v as Settings['mode'] })}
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
            onChange={(v) => update({ suggest: v as Settings['suggest'] })}
            choices={[
              ['all', 'Todo o Spotify'],
              ['source', 'Só da fonte (fácil)'],
            ]}
          />
          <Option
            label="Áudio"
            value={settings.audio}
            onChange={(v) => {
              update({ audio: v as Settings['audio'] })
              if (sp.s === 'error') setSp({ s: 'off' })
            }}
            choices={[
              ['auto', 'Automático'],
              ['spotify', 'Spotify Premium'],
              ['preview', 'Prévia 30s'],
            ]}
          />
        </div>
        <p className="small muted audio-status">
          {settings.audio === 'preview'
            ? 'Usando prévias de 30s (funciona sem Premium, mas o trecho não é o começo da música).'
            : sp.s === 'ready'
              ? '● Player do Spotify conectado — os trechos tocam desde o início da música.'
              : sp.s === 'connecting'
                ? 'Conectando ao player do Spotify…'
                : sp.s === 'error'
                  ? `Player do Spotify indisponível (${sp.msg}).${settings.audio === 'auto' ? ' Usaremos prévias de 30s.' : ''}`
                  : ''}
        </p>
        <p className="small muted">
          Trechos: {STEPS.map((s) => (s < 1000 ? `${s / 1000}`.replace('.', ',') : s / 1000)).join(' → ')} segundos.
        </p>
      </section>

      {error && <p className="card error">{error}</p>}

      <div className="start">
        <button className="big" disabled={!canStart} onClick={start}>
          {loading || (source.kind === 'playlists' && !source.ids.length ? 'Escolha uma playlist' : 'Jogar')}
        </button>
      </div>

      <footer className="small muted">Dados e áudio fornecidos pelo Spotify. Projeto pessoal, sem fins comerciais.</footer>
    </div>
  )
}

function Option(p: { label: string; value: string; onChange: (v: string) => void; choices: [string, string][] }) {
  return (
    <div className="option">
      <span>{p.label}</span>
      <div className="chips">
        {p.choices.map(([v, l]) => (
          <button key={v} className={p.value === v ? 'on' : ''} onClick={() => p.onChange(v)}>
            {l}
          </button>
        ))}
      </div>
    </div>
  )
}
