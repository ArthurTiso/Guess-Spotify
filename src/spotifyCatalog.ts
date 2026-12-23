// Playlists públicas do Spotify usadas no modo sem conta (lidas pela função /api/spotify).
// IDs conferidos em dez/2026. Se alguma sumir, o jogo mostra o erro e as outras continuam funcionando.

export interface CatalogItem {
  id: string
  label: string
}

/** "Top do momento": paradas oficiais do Spotify (Top 50 por país). */
export const TOPS: CatalogItem[] = [
  { id: '37i9dQZEVXbMXbN3EUUhlg', label: 'Brasil' },
  { id: '37i9dQZEVXbMDoHDwVN2tF', label: 'Global' },
  { id: '37i9dQZEVXbLRQDuF5jeBp', label: 'EUA' },
  { id: '37i9dQZEVXbKyJS56d1pgi', label: 'Portugal' },
  { id: '37i9dQZEVXbMMy2roB9myp', label: 'Argentina' },
  { id: '37i9dQZF1DX0FOF1IUWK1W', label: 'Top Brasil (editorial)' },
  { id: '37i9dQZF1DXcBWIGoYBM5M', label: "Today's Top Hits" },
]

/** "Por gênero": playlists de gênero (quase todas editoriais do Spotify). */
export const GENRES: { group: string; items: CatalogItem[] }[] = [
  {
    group: 'Brasil',
    items: [
      { id: '37i9dQZF1DXdSjVZQzv2tl', label: 'Sertanejo' },
      { id: '37i9dQZF1DWTkIwO2HDifB', label: 'Funk' },
      { id: '44rrWDJeyqOx4SVvUI3kZU', label: 'Pagode' }, // playlist da comunidade (não editorial)
      { id: '37i9dQZF1DWX4CmhTadwuL', label: 'Samba' },
      { id: '37i9dQZF1DXcCxkJNppBVW', label: 'Piseiro' },
      { id: '37i9dQZF1DWXFLyAKm1KMY', label: 'Forró' },
      { id: '37i9dQZF1DX2nd8BSnFnzT', label: 'Rock nacional' },
      { id: '3ymwEFPIlrZSfcevUqzzQl', label: 'Nova MPB' }, // playlist da comunidade (não editorial)
    ],
  },
  {
    group: 'Internacional',
    items: [
      { id: '37i9dQZF1DWVlYsZJXqdym', label: 'Pop' },
      { id: '37i9dQZF1DX0XUsuxWHRQd', label: 'Rap' },
      { id: '37i9dQZF1DWXRqgorJj26U', label: 'Rock clássico' },
      { id: '37i9dQZF1DWZryfp6NSvtz', label: 'Rock novo' },
      { id: '37i9dQZF1DX2Nc3B70tvx0', label: 'Indie' },
      { id: '37i9dQZF1DXaXB8fQg7xif', label: 'Dance' },
      { id: '37i9dQZF1DX4dyzvuaRJ0n', label: 'Eletrônica' },
      { id: '37i9dQZF1DX4SBhb3fqCJd', label: 'R&B' },
      { id: '37i9dQZF1DWY7IeIP1cdjF', label: 'Reggaeton' },
      { id: '37i9dQZF1DX10zKzsJ2jva', label: 'Latina' },
      { id: '37i9dQZF1DX9tPFwDMOaN1', label: 'K-pop' },
      { id: '37i9dQZF1DX1lVhptIYRda', label: 'Country' },
      { id: '37i9dQZF1DWTcqUzwhNmKv', label: 'Metal' },
      { id: '37i9dQZF1DX9wa6XirBPv8', label: 'Emo' },
      { id: '37i9dQZF1DXbITWG1ZJKYt', label: 'Jazz' },
    ],
  },
  {
    group: 'Décadas',
    items: [
      { id: '37i9dQZF1DXaKIA8E7WcJj', label: 'Anos 60' },
      { id: '37i9dQZF1DWTJ7xPn4vNaz', label: 'Anos 70' },
      { id: '37i9dQZF1DX4UtSsGT1Sbe', label: 'Anos 80' },
      { id: '37i9dQZF1DXbTxeAdrVG2l', label: 'Anos 90' },
      { id: '37i9dQZF1DX4o1oenSJRJd', label: 'Anos 2000' },
      { id: '37i9dQZF1DX5Ejj0EkURtP', label: 'Anos 2010' },
    ],
  },
]

/** Sugestões da aba Playlists (playlists populares do Spotify). */
export const SUGGESTED: string[] = [
  '37i9dQZEVXbMXbN3EUUhlg', // Top 50 Brasil
  '37i9dQZF1DX0FOF1IUWK1W', // Top Brasil
  '37i9dQZF1DXcBWIGoYBM5M', // Today's Top Hits
  '37i9dQZF1DXbYM3nMM0oPk', // Mega Hit Mix
  '37i9dQZF1DXdSjVZQzv2tl', // Esquenta Sertanejo
  '37i9dQZF1DWTkIwO2HDifB', // Funk Hits
  '44rrWDJeyqOx4SVvUI3kZU', // Pagode (comunidade)
  '37i9dQZF1DXa2PvUpywmrr', // Party Hits
  '37i9dQZF1DWSqmBTGDYngZ', // Songs to Sing in the Shower
  '37i9dQZF1DXdPec7aLTmlC', // Happy Hits!
  '37i9dQZF1DX4UtSsGT1Sbe', // All Out 80s
  '37i9dQZF1DXbTxeAdrVG2l', // All Out 90s
  '37i9dQZF1DX4o1oenSJRJd', // All Out 2000s
  '37i9dQZF1DWXRqgorJj26U', // Rock Classics
  '37i9dQZF1DX0XUsuxWHRQd', // RapCaviar
]
