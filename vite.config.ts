import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// base './' para funcionar em subpastas (ex.: GitHub Pages /ouviu/)
export default defineConfig({
  base: './',
  plugins: [react()],
  server: { host: '127.0.0.1', port: 5173 },
  preview: { host: '127.0.0.1', port: 4173 },
})
