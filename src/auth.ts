// Login com Spotify via Authorization Code + PKCE — roda 100% no navegador, sem backend.
const AUTH_URL = 'https://accounts.spotify.com/authorize'
const TOKEN_URL = 'https://accounts.spotify.com/api/token'

export const SCOPES = [
  'user-library-read', // músicas curtidas
  'user-top-read', // seu top
  'user-read-recently-played',
  'playlist-read-private',
  'playlist-read-collaborative',
  'user-read-private',
  'streaming', // Web Playback SDK (Premium)
  'user-read-playback-state',
  'user-modify-playback-state',
].join(' ')

const LS_CLIENT = 'ouviu.clientId'
const LS_TOKEN = 'ouviu.token'
const SS_VERIFIER = 'ouviu.pkce'

interface StoredToken {
  access: string
  refresh: string
  expiresAt: number
}

// Client ID do app do Spotify (não é segredo: no login PKCE ele fica visível no navegador de qualquer forma).
// Pode ser sobrescrito no build com VITE_SPOTIFY_CLIENT_ID.
const BUILT_IN_CLIENT_ID = 'b23f118532f04f2d86064b513314548d'

export function getClientId(): string {
  return (
    (import.meta.env.VITE_SPOTIFY_CLIENT_ID as string | undefined) ||
    BUILT_IN_CLIENT_ID ||
    localStorage.getItem(LS_CLIENT) ||
    ''
  )
}
export function setClientId(id: string) {
  localStorage.setItem(LS_CLIENT, id.trim())
}
export function clientIdFromEnv(): boolean {
  return !!(import.meta.env.VITE_SPOTIFY_CLIENT_ID || BUILT_IN_CLIENT_ID)
}

export function redirectUri(): string {
  return location.origin + location.pathname
}

function b64url(bytes: Uint8Array): string {
  let s = ''
  bytes.forEach((b) => (s += String.fromCharCode(b)))
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

export async function login() {
  const verifier = b64url(crypto.getRandomValues(new Uint8Array(48)))
  const challenge = b64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))))
  const state = b64url(crypto.getRandomValues(new Uint8Array(12)))
  sessionStorage.setItem(SS_VERIFIER, JSON.stringify({ verifier, state }))
  const params = new URLSearchParams({
    response_type: 'code',
    client_id: getClientId(),
    scope: SCOPES,
    redirect_uri: redirectUri(),
    code_challenge_method: 'S256',
    code_challenge: challenge,
    state,
  })
  location.assign(`${AUTH_URL}?${params}`)
}

function save(json: { access_token: string; refresh_token?: string; expires_in: number }, prevRefresh = '') {
  const t: StoredToken = {
    access: json.access_token,
    refresh: json.refresh_token || prevRefresh,
    expiresAt: Date.now() + json.expires_in * 1000,
  }
  localStorage.setItem(LS_TOKEN, JSON.stringify(t))
}

function load(): StoredToken | null {
  try {
    return JSON.parse(localStorage.getItem(LS_TOKEN) || 'null')
  } catch {
    return null
  }
}

/** Chamado na inicialização: troca o ?code= da URL por tokens. */
export async function handleRedirect(): Promise<string | null> {
  const q = new URLSearchParams(location.search)
  const code = q.get('code')
  const error = q.get('error')
  if (!code && !error) return null
  history.replaceState(null, '', redirectUri())
  if (error) return `O Spotify recusou o login: ${error}`
  const saved = JSON.parse(sessionStorage.getItem(SS_VERIFIER) || 'null')
  sessionStorage.removeItem(SS_VERIFIER)
  if (!saved || saved.state !== q.get('state')) return 'Login expirado, tente de novo.'
  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      code: code!,
      redirect_uri: redirectUri(),
      client_id: getClientId(),
      code_verifier: saved.verifier,
    }),
  })
  if (!res.ok) return `Falha ao trocar o código de login (${res.status}).`
  save(await res.json())
  return null
}

let refreshing: Promise<string> | null = null

export function isLoggedIn() {
  return !!load()
}

export function logout() {
  localStorage.removeItem(LS_TOKEN)
}

export async function getAccessToken(force = false): Promise<string> {
  const t = load()
  if (!t) throw new Error('not-logged-in')
  if (!force && t.expiresAt - 60_000 > Date.now()) return t.access
  refreshing ??= (async () => {
    try {
      const res = await fetch(TOKEN_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: t.refresh, client_id: getClientId() }),
      })
      if (!res.ok) {
        logout()
        throw new Error('not-logged-in')
      }
      save(await res.json(), t.refresh)
      return load()!.access
    } finally {
      refreshing = null
    }
  })()
  return refreshing
}
