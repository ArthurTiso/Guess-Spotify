import { useEffect, useMemo, useRef, useState } from 'react'
import { Credits, Logo, Option, useSettings } from './ui'
import { PreviewEngine, SpotifyEngine, type AudioEngine } from './audio'
import { clientIdFromEnv, getClientId, handleRedirect, isLoggedIn, login, logout, redirectUri, setClientId } from './auth'
import { Game, type Settings } from './Game'
import { GuestHome } from './GuestHome'
import { loadStats, STEPS } from './game'
import { loadSource, sourceLabel, TOP_LABEL, type Source } from './sources'
import { LIKED, PlaylistPicker, type PickItem } from './PlaylistPicker'
import { ApiError, getMe, searchTracks, type TopRange, type Track } from './spotify'
import { TOPS, type CatalogItem } from './spotifyCatalog'

type Phase = 'boot' | 'setup' | 'login' | 'home' | 'guest'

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
      {phase === 'login' && (
        <Login error={authError} onChangeClient={() => setPhase('setup')} onGuest={() => setPhase('guest')} />
      )}
      {phase === 'guest' && <GuestHome onLogin={login} />}
      {phase === 'home' && (
        <Home
          onLogout={() => {
            logout()
            setPhase('login')
          }}
          onGuest={() => {
            logout()
            setPhase('guest')
          }}
        />
      )}
    </main>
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

function Login({ error, onChangeClient, onGuest }: { error: string; onChangeClient: () => void; onGuest: () => void }) {
  return (
    <div className="narrow hero">
      <Logo />
      <p className="lead">Adivinhe a música em meio segundo — com as músicas que você escuta.</p>
      {error && <p className="card error">{error}</p>}
      <div className="choice">
        <button className="big" onClick={onGuest}>
          Jogar sem conta
        </button>
        <p className="small muted">
          Para qualquer pessoa: paradas, gêneros e qualquer playlist pública do Spotify — inclusive as suas, é só colar o
          link.
        </p>
      </div>
      <div className="choice">
        <button className="big ghost" onClick={login}>
          Entrar com Spotify
        </button>
        <p className="small muted">
          Só para contas convidadas: o Spotify limita apps pessoais a 5 contas. Com login você joga com suas curtidas, seu
          top e suas playlists.
        </p>
      </div>
      {!clientIdFromEnv() && (
        <button className="link" onClick={onChangeClient}>
          Trocar Client ID
        </button>
      )}
      <Credits />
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
    return `O Spotify bloqueou esta playlist e a leitura pelo link público também falhou — ela provavelmente é privada. Torne-a pública no Spotify ou adicione as músicas a uma playlist sua. ${raw}`
  if (e.status === 403) return `O Spotify recusou o acesso. ${raw}`
  return `Erro ao falar com o Spotify ${raw}`
}

type SpotifyStatus = { s: 'off' } | { s: 'connecting' } | { s: 'ready'; engine: SpotifyEngine } | { s: 'error'; msg: string }

function Home({ onLogout, onGuest }: { onLogout: () => void; onGuest: () => void }) {
  const [settings, update] = useSettings()
  const [me, setMe] = useState<{ display_name?: string; id: string } | null>(null)
  const [source, setSource] = useState<Source>({ kind: 'chart', id: TOPS[0].id, label: TOPS[0].label })
  const [chart, setChart] = useState<CatalogItem>(TOPS[0])
  const [range, setRange] = useState<TopRange>('medium_term')
  const [picked, setPicked] = useState<Map<string, PickItem>>(() => new Map([[LIKED.key, LIKED]]))
  const [tab, setTab] = useState<'chart' | 'top' | 'playlists' | 'recent' | 'mix'>('chart')
  const [loading, setLoading] = useState('')
  const [error, setError] = useState('')
  const [blocked, setBlocked] = useState(false) // conta fora da lista do app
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
          : (setError(explainError(e)), e instanceof ApiError && e.status === 403 && setBlocked(true)),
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
    if (tab === 'chart') setSource({ kind: 'chart', id: chart.id, label: chart.label })
    if (tab === 'recent') setSource({ kind: 'recent' })
    if (tab === 'mix') setSource({ kind: 'mix' })
    if (tab === 'top') setSource({ kind: 'top', range })
    if (tab === 'playlists') {
      const chosen = [...picked.values()]
      setSource({
        kind: 'playlists',
        refs: chosen.map((p) => p.ref),
        label: chosen.length === 1 ? chosen[0].name : `${chosen.length} playlists`,
      })
    }
  }, [tab, chart, range, picked])

  const togglePick = (it: PickItem) =>
    setPicked((m) => {
      const n = new Map(m)
      if (n.has(it.key)) n.delete(it.key)
      else n.set(it.key, it)
      return n
    })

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
        search={searchTracks}
        onExit={() => {
          game.engine.stop()
          setGame(null)
        }}
      />
    )

  // playlists que a pessoa pode ler (dela ou colaborativas) primeiro
  const canStart = !loading && (source.kind !== 'playlists' || source.refs.length > 0)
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
              ['chart', 'Top Spotify'],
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
          {tab === 'chart' && (
            <>
              <p>As 50 mais tocadas agora no Spotify (paradas oficiais).</p>
              <div className="chips">
                {TOPS.map((t) => (
                  <button key={t.id} className={chart.id === t.id ? 'on' : ''} onClick={() => setChart(t)}>
                    {t.label}
                  </button>
                ))}
              </div>
            </>
          )}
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
          {tab === 'playlists' && (
            <PlaylistPicker meId={me?.id ?? null} picked={picked} onToggle={togglePick} onError={setError} />
          )}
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

      {error && (
        <div className="card error">
          <p>{error}</p>
          {blocked && (
            <button className="ghost" onClick={onGuest}>
              Jogar sem conta enquanto isso
            </button>
          )}
        </div>
      )}

      <div className="start">
        <button className="big" disabled={!canStart} onClick={start}>
          {loading || (source.kind === 'playlists' && !source.refs.length ? 'Escolha uma playlist' : 'Jogar')}
        </button>
      </div>

      <footer className="small muted">
        Dados e áudio fornecidos pelo Spotify. Projeto pessoal, sem fins comerciais.
        <Credits />
      </footer>
    </div>
  )
}
