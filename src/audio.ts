import { getAccessToken } from './auth'
import { api, type Track } from './spotify'

export type Progress = (ms: number) => void

/** Um "motor" toca um trecho de N ms a partir do começo do áudio disponível. */
export interface AudioEngine {
  kind: 'spotify' | 'preview'
  /** Carrega a faixa (pode falhar: ex. sem prévia disponível). */
  prepare(track: Track): Promise<void>
  /** Toca de 0 até durationMs. Resolve quando parar. Deve ser chamado direto de um clique. */
  play(durationMs: number, onProgress?: Progress): Promise<void>
  stop(): void
  /** Desbloqueia áudio em celulares — chamar dentro de um clique. */
  unlock(): void
}

export class NoAudioError extends Error {}

// ---------------------------------------------------------------------------
// Prévias de 30 s (Deezer, via ISRC) — funcionam sem Premium e em qualquer navegador.
// ---------------------------------------------------------------------------

function jsonp(url: string, timeout = 8000): Promise<any> {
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
      reject(new Error('timeout'))
    }, timeout)
    w[cb] = (data: any) => {
      done()
      resolve(data)
    }
    s.onerror = () => {
      done()
      reject(new Error('jsonp error'))
    }
    s.src = `${url}${url.includes('?') ? '&' : '?'}output=jsonp&callback=${cb}`
    document.head.appendChild(s)
  })
}

const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

async function findPreview(t: Track): Promise<string | null> {
  if (t.previewUrl) return t.previewUrl
  if (t.isrc) {
    const r = await jsonp(`https://api.deezer.com/track/isrc:${encodeURIComponent(t.isrc)}`).catch(() => null)
    if (r?.preview) return r.preview
  }
  const title = t.name.replace(/\s*[([].*?[)\]]/g, '').replace(/\s+-\s+.*$/, '')
  const q = `artist:"${t.artists[0]}" track:"${title}"`
  const r = await jsonp(`https://api.deezer.com/search?q=${encodeURIComponent(q)}&limit=5`).catch(() => null)
  const hit = (r?.data || []).find((d: any) => d.preview && norm(d.artist?.name || '') === norm(t.artists[0])) || r?.data?.[0]
  return hit?.preview || null
}

export class PreviewEngine implements AudioEngine {
  kind = 'preview' as const
  private audio = new Audio()
  private raf = 0
  private finish: (() => void) | null = null

  constructor() {
    this.audio.preload = 'auto'
    this.audio.crossOrigin = null
  }

  unlock() {
    // toca silêncio uma vez para liberar o <audio> no iOS
    this.audio.muted = true
    this.audio.play().catch(() => {}).finally(() => {
      this.audio.pause()
      this.audio.muted = false
    })
  }

  async prepare(track: Track) {
    this.stop()
    const url = await findPreview(track)
    if (!url) throw new NoAudioError('Sem prévia para esta faixa')
    this.audio.src = url
    this.audio.load()
    await new Promise<void>((resolve, reject) => {
      const ok = () => (cleanup(), resolve())
      const bad = () => (cleanup(), reject(new NoAudioError('Falha ao carregar a prévia')))
      const t = setTimeout(ok, 6000) // em alguns celulares canplaythrough só vem após play()
      const cleanup = () => {
        clearTimeout(t)
        this.audio.removeEventListener('canplaythrough', ok)
        this.audio.removeEventListener('error', bad)
      }
      this.audio.addEventListener('canplaythrough', ok)
      this.audio.addEventListener('error', bad)
    })
  }

  play(durationMs: number, onProgress?: Progress): Promise<void> {
    this.stop()
    const a = this.audio
    a.currentTime = 0
    const started = a.play() // síncrono no clique (exigência do iOS)
    return new Promise<void>((resolve, reject) => {
      this.finish = resolve
      started.catch((e) => {
        this.finish = null
        reject(e)
      })
      const tick = () => {
        const ms = a.currentTime * 1000
        onProgress?.(ms)
        if (ms >= durationMs || a.ended) return this.stop()
        this.raf = requestAnimationFrame(tick)
      }
      this.raf = requestAnimationFrame(tick)
    })
  }

  stop() {
    cancelAnimationFrame(this.raf)
    this.audio.pause()
    const f = this.finish
    this.finish = null
    f?.()
  }
}

// ---------------------------------------------------------------------------
// Spotify Web Playback SDK — toca a música inteira, desde o início. Exige Premium.
// ---------------------------------------------------------------------------

declare global {
  interface Window {
    onSpotifyWebPlaybackSDKReady?: () => void
    Spotify?: any
  }
}

let sdkLoading: Promise<void> | null = null
function loadSdk(): Promise<void> {
  if (window.Spotify) return Promise.resolve()
  sdkLoading ??= new Promise((resolve, reject) => {
    window.onSpotifyWebPlaybackSDKReady = () => resolve()
    const s = document.createElement('script')
    s.src = 'https://sdk.scdn.co/spotify-player.js'
    s.onerror = () => reject(new Error('Não foi possível carregar o player do Spotify'))
    document.head.appendChild(s)
  })
  return sdkLoading
}

interface PState {
  paused: boolean
  position: number
  uri: string
  at: number
}

export class SpotifyEngine implements AudioEngine {
  kind = 'spotify' as const
  private player: any
  private deviceId = ''
  private state: PState | null = null
  private waiters: ((s: PState) => boolean)[] = []
  private raf = 0
  private finish: (() => void) | null = null
  private current: Track | null = null
  private volume = 0.8

  /** Cria o player. Rejeita (ex.: conta sem Premium) — aí usamos prévias. */
  static async create(): Promise<SpotifyEngine> {
    await loadSdk()
    const e = new SpotifyEngine()
    await e.connect()
    return e
  }

  private connect(): Promise<void> {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('O player do Spotify não respondeu')), 15000)
      const fail = (msg: string) => ({ message }: { message: string }) => {
        clearTimeout(timer)
        reject(new Error(`${msg}: ${message}`))
      }
      this.player = new window.Spotify.Player({
        name: 'Ouviu? (jogo)',
        getOAuthToken: (cb: (t: string) => void) => getAccessToken().then(cb),
        volume: this.volume,
      })
      this.player.addListener('ready', ({ device_id }: { device_id: string }) => {
        this.deviceId = device_id
        clearTimeout(timer)
        resolve()
      })
      this.player.addListener('initialization_error', fail('Navegador não suportado'))
      this.player.addListener('authentication_error', fail('Erro de autenticação'))
      this.player.addListener('account_error', fail('Precisa de Spotify Premium'))
      this.player.addListener('player_state_changed', (s: any) => {
        if (!s) return
        const cur = s.track_window?.current_track
        this.state = {
          paused: s.paused,
          position: s.position,
          uri: cur?.linked_from?.uri || cur?.uri || '',
          at: performance.now(),
        }
        this.waiters = this.waiters.filter((w) => !w(this.state!))
      })
      this.player.connect().then((ok: boolean) => {
        if (!ok) fail('Falha ao conectar')({ message: 'connect() retornou false' })
      })
    })
  }

  private waitFor(pred: (s: PState) => boolean, timeout = 8000): Promise<PState> {
    return new Promise((resolve, reject) => {
      if (this.state && pred(this.state)) return resolve(this.state)
      const t = setTimeout(() => reject(new Error('O Spotify demorou para responder')), timeout)
      this.waiters.push((s) => {
        if (!pred(s)) return false
        clearTimeout(t)
        resolve(s)
        return true
      })
    })
  }

  private matches(s: PState) {
    const id = this.current?.id
    return !!id && s.uri.endsWith(id)
  }

  unlock() {
    this.player?.activateElement?.()
  }

  async prepare(track: Track) {
    this.stop()
    this.current = track
    // Carrega no mudo e pausa no 0 — assim o primeiro trecho começa na hora.
    await this.player.setVolume(0).catch(() => {})
    try {
      await api(`/me/player/play?device_id=${this.deviceId}`, {
        method: 'PUT',
        body: JSON.stringify({ uris: [track.uri], position_ms: 0 }),
      })
      await this.waitFor((s) => this.matches(s) && !s.paused, 10000).catch(() => {})
      await this.player.pause()
      await this.player.seek(0)
      await this.waitFor((s) => this.matches(s) && s.paused, 3000).catch(() => {})
    } finally {
      await this.player.setVolume(this.volume).catch(() => {})
    }
  }

  play(durationMs: number, onProgress?: Progress): Promise<void> {
    this.stop()
    this.unlock()
    return new Promise<void>((resolve, reject) => {
      this.finish = resolve
      ;(async () => {
        await this.player.seek(0)
        await this.player.resume()
        const s = await this.waitFor((st) => this.matches(st) && !st.paused, 5000)
        if (!this.finish) return
        // posição estimada = posição informada + tempo desde o evento
        const t0 = s.at - s.position
        const tick = () => {
          const ms = performance.now() - t0
          onProgress?.(Math.min(ms, durationMs))
          if (ms >= durationMs) return this.stop()
          this.raf = requestAnimationFrame(tick)
        }
        tick()
      })().catch((e) => {
        this.finish = null
        reject(e)
      })
    })
  }

  stop() {
    cancelAnimationFrame(this.raf)
    if (this.finish) this.player?.pause().catch(() => {})
    const f = this.finish
    this.finish = null
    f?.()
  }

  disconnect() {
    this.player?.disconnect()
  }
}
