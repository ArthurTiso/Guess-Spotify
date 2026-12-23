import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv, type Plugin } from 'vite'
import spotifyHandler from './api/spotify.ts'

// No Vercel, /api/spotify é uma função. Localmente (npm run dev / preview) servimos o mesmo código aqui.
const localApi: Plugin = {
  name: 'local-api',
  configureServer(server) {
    server.middlewares.use('/api/spotify', (req, res) => void spotifyHandler(req, res))
  },
  configurePreviewServer(server) {
    server.middlewares.use('/api/spotify', (req, res) => void spotifyHandler(req, res))
  },
}

// base './' para funcionar em subpastas (ex.: GitHub Pages /ouviu/)
const config = {
  base: './',
  plugins: [react(), localApi],
  server: { host: '127.0.0.1', port: 5173 },
  preview: { host: '127.0.0.1', port: 4173 },
}

export default defineConfig(({ mode }) => {
  // SPOTIFY_CLIENT_SECRET (e opcionalmente SPOTIFY_CLIENT_ID) do .env vão para a função local
  for (const [k, v] of Object.entries(loadEnv(mode, process.cwd(), 'SPOTIFY_'))) process.env[k] ??= v
  return config
})
