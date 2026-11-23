import { createRoot } from 'react-dom/client'
import App from './App'
import './index.css'

// Sem StrictMode de propósito: ele duplica efeitos e carregaria duas músicas no player.
createRoot(document.getElementById('root')!).render(<App />)
