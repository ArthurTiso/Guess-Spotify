import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { NoAudioError, type AudioEngine } from './audio'
import { findCover } from './deezer'
import {
  MAX_MS,
  POINTS,
  STEPS,
  judge,
  sameSong,
  localSearch,
  recordRound,
  roundEmoji,
  shuffle,
  type Attempt,
  type Stats,
} from './game'
import type { Track } from './spotify'

export interface Settings {
  audio: 'auto' | 'spotify' | 'preview'
  suggest: 'all' | 'source'
  mode: 'match' | 'endless'
  rounds: number
}

interface Result {
  track: Track
  attempts: Attempt[]
}

const scale = (ms: number) => Math.sqrt(Math.min(ms, MAX_MS) / MAX_MS) * 100
const fmt = (ms: number) => `${(ms / 1000).toFixed(ms < 10000 ? 1 : 0).replace('.', ',')}s`
// faixas do Deezer não têm id do Spotify: abre a busca do Spotify por título + artista
const spotifyLink = (t: Track) =>
  t.uri
    ? `https://open.spotify.com/track/${t.id}`
    : `https://open.spotify.com/search/${encodeURIComponent(`${t.name} ${t.artists[0] || ''}`)}`
const won = (a: Attempt[]) => a.some((x) => x.kind === 'correct')

export function Game(props: {
  pool: Track[]
  engine: AudioEngine
  settings: Settings
  sourceName: string
  /** busca usada nas sugestões (Spotify logado, Deezer no modo sem conta) */
  search: (q: string) => Promise<Track[]>
  notice?: string
  onExit: () => void
}) {
  const { pool, engine, settings } = props
  const queue = useRef<Track[]>(shuffle(pool))
  const [track, setTrack] = useState<Track | null>(null)
  const [attempts, setAttempts] = useState<Attempt[]>([])
  const [status, setStatus] = useState<'loading' | 'playing' | 'done' | 'error'>('loading')
  const [error, setError] = useState('')
  const [progress, setProgress] = useState(0)
  const [isPlaying, setIsPlaying] = useState(false)
  const [results, setResults] = useState<Result[]>([])
  const [stats, setStats] = useState<Stats | null>(null)
  const [finished, setFinished] = useState(false)

  const unlocked = STEPS[Math.min(attempts.length, STEPS.length - 1)]
  const roundNo = results.length + (status === 'done' ? 0 : 1)
  const score = results.reduce((s, r) => {
    const i = r.attempts.findIndex((a) => a.kind === 'correct')
    return s + (i >= 0 ? POINTS[i] : 0)
  }, 0)

  const nextRound = useCallback(async () => {
    engine.stop()
    setStatus('loading')
    setAttempts([])
    setProgress(0)
    setError('')
    for (let tries = 0; tries < 15; tries++) {
      if (!queue.current.length) queue.current = shuffle(pool)
      const t = queue.current.pop()!
      try {
        await engine.prepare(t)
        setTrack(t)
        setStatus('playing')
        return
      } catch (e) {
        if (e instanceof NoAudioError) continue // sem prévia: pula para outra
        setError(e instanceof Error ? e.message : String(e))
        setStatus('error')
        return
      }
    }
    setError('Não encontrei áudio para as músicas desta fonte. Tente o modo Spotify Premium ou outra fonte.')
    setStatus('error')
  }, [engine, pool])

  useEffect(() => {
    nextRound()
    return () => engine.stop()
  }, [nextRound, engine])

  const play = useCallback(
    (ms: number) => {
      setIsPlaying(true)
      setProgress(0)
      engine
        .play(ms, setProgress)
        .catch((e) => setError(`Não consegui tocar: ${e?.message || e}`))
        .finally(() => setIsPlaying(false))
    },
    [engine],
  )

  const togglePlay = () => (isPlaying ? engine.stop() : play(status === 'done' ? 30000 : unlocked))

  const finishRound = (all: Attempt[]) => {
    setStatus('done')
    setResults((r) => [...r, { track: track!, attempts: all }])
    setStats(recordRound(all))
  }

  const addAttempt = (a: Attempt) => {
    const all = [...attempts, a]
    setAttempts(all)
    if (a.kind === 'correct' || all.length >= STEPS.length) {
      finishRound(all)
      play(30000) // revela tocando
    } else {
      play(STEPS[all.length]) // toca o trecho maior
    }
  }

  const giveUp = () => {
    const all: Attempt[] = [...attempts]
    while (all.length < STEPS.length) all.push({ kind: 'skip' })
    setAttempts(all)
    finishRound(all)
    play(30000)
  }

  const next = () => {
    if (settings.mode === 'match' && results.length >= settings.rounds) {
      engine.stop()
      setFinished(true)
    } else nextRound()
  }

  if (finished) return <Summary {...props} results={results} score={score} />

  return (
    <div className="game">
      <header className="game-top">
        <button className="ghost" onClick={props.onExit} aria-label="Voltar">
          ←
        </button>
        <div className="game-meta">
          <span className="muted">{props.sourceName}</span>
          <strong>
            {settings.mode === 'match' ? `Rodada ${roundNo}/${settings.rounds}` : `Rodada ${roundNo}`} · {score} pts
          </strong>
        </div>
        <span className="badge" title="Fonte do áudio">
          {engine.kind === 'spotify' ? 'Spotify' : 'Prévia'}
        </span>
      </header>

      {props.notice && results.length === 0 && <p className="small muted notice">⚠ {props.notice}</p>}

      <ol className="attempts">
        {STEPS.map((_, i) => {
          const a = attempts[i]
          const cur = i === attempts.length && status === 'playing'
          return (
            <li key={i} className={`att ${a?.kind ?? ''} ${cur ? 'cur' : ''}`}>
              {!a ? (
                cur ? <span className="muted">Tentativa {i + 1}</span> : null
              ) : a.kind === 'skip' ? (
                <span className="muted">Pulou</span>
              ) : (
                <span>
                  {a.track.name} <span className="muted">— {a.track.artists.join(', ')}</span>
                </span>
              )}
            </li>
          )
        })}
      </ol>

      {status === 'loading' && <p className="center muted pulse">Escolhendo uma música…</p>}
      {status === 'error' && (
        <div className="card error">
          <p>{error}</p>
          <button onClick={nextRound}>Tentar outra música</button>
        </div>
      )}
      {status === 'done' && track && (
        <Reveal track={track} attempts={attempts} stats={stats} onNext={next} last={settings.mode === 'match' && results.length >= settings.rounds} />
      )}

      {(status === 'playing' || status === 'done') && (
        <div className="player">
          <div className="bar" aria-hidden>
            <div className="bar-unlocked" style={{ width: `${status === 'done' ? 100 : scale(unlocked)}%` }} />
            <div className="bar-progress" style={{ width: `${scale(progress)}%` }} />
            {STEPS.map((ms) => (
              <i key={ms} style={{ left: `${scale(ms)}%` }} />
            ))}
          </div>
          <div className="bar-labels">
            <span>{fmt(progress)}</span>
            <span>{status === 'done' ? 'ouvindo' : fmt(unlocked)}</span>
          </div>
          {error && status === 'playing' && <p className="small error-text">{error}</p>}
          <button className="play" onClick={togglePlay} aria-label={isPlaying ? 'Parar' : 'Tocar'}>
            {isPlaying ? '■' : '▶'}
          </button>
        </div>
      )}

      {status === 'playing' && track && (
        <GuessBox
          pool={pool}
          searchAll={settings.suggest === 'all'}
          search={props.search}
          onGuess={(t) => addAttempt(judge(t, track))}
          onSkip={() => addAttempt({ kind: 'skip' })}
          onGiveUp={giveUp}
          skipLabel={attempts.length < STEPS.length - 1 ? `Pular (+${fmt(STEPS[attempts.length + 1] - unlocked)})` : 'Pular'}
        />
      )}
    </div>
  )
}

function Reveal(p: { track: Track; attempts: Attempt[]; stats: Stats | null; onNext: () => void; last: boolean }) {
  const ok = won(p.attempts)
  const idx = p.attempts.findIndex((a) => a.kind === 'correct')
  // foca "Próxima" com atraso: o Enter que escolheu a resposta não pode "clicar" nele e pular a revelação
  const nextBtn = useRef<HTMLButtonElement>(null)
  const [cover, setCover] = useState(p.track.image)
  useEffect(() => {
    // guarda a capa achada na própria faixa, para o resumo da partida também mostrar
    if (!p.track.image)
      findCover(p.track).then((c) => {
        if (!c) return
        p.track.image = c
        setCover(c)
      })
  }, [p.track])
  useEffect(() => {
    const t = setTimeout(() => nextBtn.current?.focus(), 500)
    return () => clearTimeout(t)
  }, [])
  return (
    <div className={`card reveal ${ok ? 'ok' : 'fail'}`}>
      {cover && <img src={cover} alt="" />}
      <div className="reveal-info">
        <p className="eyebrow">{ok ? `Acertou na ${idx + 1}ª! +${POINTS[idx]}` : 'Não foi dessa vez'}</p>
        <h2>{p.track.name}</h2>
        <p className="muted">{p.track.artists.join(', ')}</p>
        <p className="muted small">{p.track.album}</p>
        <p className="emoji">{roundEmoji(p.attempts)}</p>
        {p.stats && (
          <p className="small muted">
            Sequência: {p.stats.streak} · Recorde: {p.stats.bestStreak}
          </p>
        )}
        <div className="row">
          <a className="btn ghost" href={spotifyLink(p.track)} target="_blank" rel="noreferrer">
            Abrir no Spotify
          </a>
          <button onClick={p.onNext} ref={nextBtn}>
            {p.last ? 'Ver resultado' : 'Próxima →'}
          </button>
        </div>
      </div>
    </div>
  )
}

function GuessBox(p: {
  pool: Track[]
  searchAll: boolean
  search: (q: string) => Promise<Track[]>
  onGuess: (t: Track) => void
  onSkip: () => void
  onGiveUp: () => void
  skipLabel: string
}) {
  const [q, setQ] = useState('')
  const [remote, setRemote] = useState<Track[]>([])
  const [sel, setSel] = useState(0)
  const local = useMemo(() => localSearch(p.pool, q), [p.pool, q])

  useEffect(() => {
    setSel(0)
    if (!p.searchAll || q.trim().length < 2) return setRemote([])
    const t = setTimeout(() => {
      p.search(q).then(setRemote).catch(() => setRemote([]))
    }, 300)
    return () => clearTimeout(t)
  }, [q, p.searchAll, p.search])

  const options = useMemo(() => {
    // junta busca local + remota sem repetir a mesma música (mesmo id ou mesmo título/artista)
    const out: Track[] = []
    for (const t of [...local, ...remote]) if (!out.some((o) => sameSong(o, t))) out.push(t)
    return out.slice(0, 8)
  }, [local, remote])

  const choose = (t: Track) => {
    setQ('')
    setRemote([])
    p.onGuess(t)
  }

  return (
    <div className="guess">
      {q && options.length > 0 && (
        <ul className="suggestions" role="listbox">
          {options.map((t, i) => (
            <li key={t.id} role="option" aria-selected={i === sel}>
              <button className={i === sel ? 'sel' : ''} onClick={() => choose(t)}>
                {t.image && <img src={t.image} alt="" loading="lazy" />}
                <span>
                  {t.name}
                  <small>{t.artists.join(', ')}</small>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <input
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder={p.searchAll ? 'Qual é a música? Busque título ou artista' : 'Qual é a música? (só da fonte escolhida)'}
        autoComplete="off"
        enterKeyHint="search"
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') (e.preventDefault(), setSel((s) => Math.min(s + 1, options.length - 1)))
          if (e.key === 'ArrowUp') (e.preventDefault(), setSel((s) => Math.max(s - 1, 0)))
          if (e.key === 'Enter' && options[sel]) choose(options[sel])
          if (e.key === 'Escape') setQ('')
        }}
      />
      <div className="row">
        <button className="ghost" onClick={p.onSkip}>
          {p.skipLabel}
        </button>
        <button className="ghost danger" onClick={p.onGiveUp}>
          Desistir
        </button>
      </div>
    </div>
  )
}

function Summary(p: { results: Result[]; score: number; sourceName: string; onExit: () => void }) {
  const hits = p.results.filter((r) => won(r.attempts)).length
  const max = p.results.length * POINTS[0]
  const text = [
    `Ouviu? 🎧 ${p.sourceName}`,
    `${p.score}/${max} pts · ${hits}/${p.results.length} acertos`,
    ...p.results.map((r) => roundEmoji(r.attempts)),
  ].join('\n')
  const [copied, setCopied] = useState(false)
  const share = async () => {
    if (navigator.share) return navigator.share({ text }).catch(() => {})
    await navigator.clipboard.writeText(text)
    setCopied(true)
  }
  return (
    <div className="game">
      <div className="card summary">
        <p className="eyebrow">Fim de partida</p>
        <h1>{p.score} pts</h1>
        <p className="muted">
          {hits} de {p.results.length} músicas · {p.sourceName}
        </p>
        <ul className="summary-list">
          {p.results.map((r, i) => (
            <li key={i}>
              {r.track.image ? <img src={r.track.image} alt="" /> : <span className="ph" aria-hidden />}
              <span>
                {r.track.name}
                <small>{r.track.artists.join(', ')}</small>
              </span>
              <span className="emoji small">{roundEmoji(r.attempts)}</span>
            </li>
          ))}
        </ul>
        <div className="row">
          <button className="ghost" onClick={share}>
            {copied ? 'Copiado!' : 'Compartilhar'}
          </button>
          <button onClick={p.onExit}>Jogar de novo</button>
        </div>
      </div>
    </div>
  )
}
