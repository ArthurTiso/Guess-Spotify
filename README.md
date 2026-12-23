# Ouviu? 🎧

Jogo de adivinhar a música pelos primeiros segundos, com as músicas que você escuta no Spotify, ou sem conta,
com as paradas e playlists do Spotify. É um app web (PWA) que funciona no navegador do celular e do computador e
pode ser adicionado à tela inicial.

## Como se joga

- Cada rodada tem **6 tentativas**, com trechos de **0,5 → 1 → 2 → 4 → 8 → 16 s**. Errar ou pular libera um trecho maior.
- O palpite é escolhido numa lista de sugestões. Se você errar a música mas acertar o artista, a tentativa fica amarela.
- Pontos por rodada: 100, 80, 60, 40, 25 ou 10, conforme a tentativa em que acertou.
- **Modos:** partida de 5, 10 ou 20 músicas (com placar e resultado para compartilhar) ou infinito.
- **Sugestões:** de qualquer música (difícil) ou só das músicas da fonte escolhida (fácil).
- Estatísticas (jogadas, % de acertos, sequência e recorde) ficam salvas no navegador.

## Entrando com o Spotify

Abas da tela inicial:

| Aba | De onde vêm as músicas |
|---|---|
| **Top Spotify** | Paradas oficiais Top 50: Brasil, Global, EUA, Portugal, Argentina, Top Brasil, Today's Top Hits |
| **Seu top** | Suas mais ouvidas nas últimas 4 semanas, 6 meses ou 1 ano (até ~100 por período) |
| **Playlists** | **Músicas curtidas** (já vem marcada), suas playlists, busca no Spotify e link colado de playlist ou álbum público. Dá para marcar várias e misturar |
| **Recentes** | Suas ~50 últimas músicas tocadas |
| **Mix** | Curtidas + seu top de todos os períodos + recentes |

**Áudio** (opção "Áudio" na tela inicial):

- **Spotify Premium:** toca a música de verdade, **desde o início**, pelo player do Spotify no navegador
  (Web Playback SDK). É o modo recomendado.
- **Prévia 30 s:** usado automaticamente sem Premium ou se o player não conectar. Funciona em qualquer conta,
  mas o trecho costuma **não ser o começo** da música.

Apps do Spotify em modo de desenvolvimento aceitam **no máximo 5 pessoas**, cadastradas uma a uma
(veja o passo 4 da configuração). Quem não estiver na lista vê um aviso e pode jogar sem conta.

## Jogando sem conta

O botão **Jogar sem conta** é o caminho principal da tela inicial: não pede login nem cadastro, então não tem
limite de pessoas e contorna o limite de 5 contas do modo com login. Para jogar com as próprias músicas, a pessoa
cola o link de uma playlist pública dela (o botão "Usar minha playlist" leva direto ao campo). Para usar as
curtidas, basta adicioná-las a uma playlist pública no Spotify. O áudio é sempre a prévia de 30 s.

| Aba | De onde vêm as músicas |
|---|---|
| **Top do momento** | As mesmas paradas Top 50 do Spotify |
| **Por gênero** | Playlists de gênero do Spotify: Brasil (sertanejo, funk, pagode, samba, piseiro, forró, rock nacional, nova MPB), internacional (pop, rap, rock, indie, dance, eletrônica, R&B, reggaeton, K-pop, metal, jazz…) e décadas (anos 60 a 2010) |
| **Playlists** | Sugestões de playlists populares do Spotify, busca por nome e link colado do Spotify ou do Deezer |

A busca por nome e as sugestões de resposta usam o **Spotify** quando o Client Secret está configurado
(passo 6 da publicação); sem ele, usam o **Deezer**, e os resultados aparecem marcados "(Deezer)".

As listas de paradas, gêneros e sugestões ficam em `src/spotifyCatalog.ts`.

## Como funciona por dentro

- **Login:** OAuth com PKCE direto no navegador; os tokens ficam no `localStorage`. O Client ID já vem no código
  (`src/auth.ts`), então quem abre o site vai direto para "Entrar com Spotify".
- **Função `api/spotify.ts` (Vercel):**
  - `?url=<link>`: lê a página pública do player incorporado do Spotify (`open.spotify.com/embed/...`) e devolve as
    músicas de uma playlist ou álbum público, **até 100**, já com a prévia de 30 s. É assim que funcionam as paradas,
    os gêneros, os links colados e as playlists de outras pessoas, que a API bloqueia para apps em modo de
    desenvolvimento.
  - `?search=<texto>&type=playlist|track`: busca no Spotify com as credenciais do app (precisa de
    `SPOTIFY_CLIENT_SECRET`). Sem o segredo, responde 501 e o jogo usa o Deezer.
- **Deezer** (API pública, via JSONP): busca de reserva, prévias de reserva para músicas sem prévia no Spotify
  (achadas pelo ISRC ou por título e artista) e capas de álbum.

## Configuração

### 1. App no Spotify

1. Acesse <https://developer.spotify.com/dashboard> → **Create app**.
2. Marque **Web API** e **Web Playback SDK**.
3. Em **Redirect URIs**, adicione a URL exata onde o jogo vai rodar, **com a barra final**:
   - publicado: `https://SEU-PROJETO.vercel.app/`
   - local: `http://127.0.0.1:5173/` (o Spotify não aceita `localhost`, use `127.0.0.1`)
4. Em **User Management**, adicione o e-mail da conta Spotify de cada pessoa que vai jogar logada
   (máx. 5, incluindo você). Precisa ser exatamente o e-mail da conta, e pode levar alguns minutos para valer.

> Desde fev/2026, apps em *Development Mode* exigem que o dono tenha **Premium**, aceitam no máximo
> **5 usuários** e têm limites menores (por exemplo, a busca devolve até 10 resultados).

Para usar outro app do Spotify, troque `BUILT_IN_CLIENT_ID` em `src/auth.ts` e `DEFAULT_CLIENT_ID` em
`api/spotify.ts`, ou defina `VITE_SPOTIFY_CLIENT_ID` e `SPOTIFY_CLIENT_ID` no Vercel.

### 2. Rodar localmente

```bash
npm install
npm run dev
```

Abra <http://127.0.0.1:5173/>. O `npm run dev` também serve a função `/api/spotify`. Para testar a busca do
Spotify no modo sem conta, crie um arquivo `.env` (já está no `.gitignore`) com:

```
SPOTIFY_CLIENT_SECRET=seu-client-secret
```

Para testar no celular é preciso HTTPS; o mais fácil é publicar.

### 3. Publicar no Vercel

O repositório é privado, e o Vercel publica de repositório privado de graça. Ele também roda a função
`api/spotify.ts`.

1. Em <https://vercel.com/new>, entre com o GitHub e importe o repositório `Guess-Spotify`.
2. O Vercel detecta o Vite sozinho (build `npm run build`, pasta `dist`). Clique em **Deploy**.
3. Copie a URL gerada e adicione em **Redirect URIs** no painel do Spotify, com a barra final.
4. A cada push na `main`, o Vercel publica de novo.
5. No celular, abra a URL e use "Adicionar à tela inicial".
6. **Opcional, recomendado:** para a busca do modo sem conta usar o Spotify, pegue o segredo no painel do Spotify
   (app → *Settings* → *View client secret*). No Vercel, em *Settings → Environment Variables*, crie
   `SPOTIFY_CLIENT_SECRET` com esse valor e faça **Redeploy**. O segredo fica só no servidor: nunca coloque no
   código nem numa variável com prefixo `VITE_`, que vai para o navegador.

| Variável (Vercel) | Obrigatória | Para quê |
|---|---|---|
| `SPOTIFY_CLIENT_SECRET` | não | Busca do Spotify no modo sem conta |
| `SPOTIFY_CLIENT_ID` | não | Só se usar outro app do Spotify na função |
| `VITE_SPOTIFY_CLIENT_ID` | não | Só se usar outro app do Spotify no login |

**GitHub Pages:** existe um workflow manual (`.github/workflows/pages.yml`), mas o Pages não roda a função
`api/spotify.ts`. Lá funcionam o modo logado com a sua biblioteca e as playlists do Deezer; paradas, gêneros,
links do Spotify e playlists de outras pessoas, não. Com repositório privado, o Pages também exige GitHub Pro.

## Limitações conhecidas

- **Política do Spotify:** a [Developer Policy](https://developer.spotify.com/policy) proíbe usar a plataforma em
  jogos e quizzes (inclusive "name that tune"), e a leitura da página pública do player é um caminho não oficial.
  Para uso pessoal, entre amigos, o risco prático é o Spotify desativar o Client ID. **Não publique como produto.**
- A leitura pública pode parar de funcionar se o Spotify mudar a página do player. Nesse caso o jogo mostra um erro
  claro, e o modo logado com a sua biblioteca continua funcionando.
- Playlists de outras pessoas, do Spotify ou coladas por link: **até 100 músicas**, e precisam ser públicas.
- "Seu top" é limitado pelo Spotify a ~100 músicas por período.
- No iPhone o player do Spotify tem limitações para tocar sozinho; se não conectar, o jogo usa as prévias de 30 s.
- No modo Spotify Premium, o tempo dos trechos depende da resposta do player (±0,1 s).

## Estrutura

```
api/spotify.ts          função do Vercel: leitura pública de playlists/álbuns e busca do Spotify
src/main.tsx            entrada do app
src/App.tsx             login, tela inicial do modo logado e tradução de erros do Spotify
src/PlaylistPicker.tsx  aba Playlists do modo logado (curtidas, suas playlists, busca, link)
src/GuestHome.tsx       tela inicial do modo sem conta
src/Game.tsx            tela do jogo, revelação e resultado da partida
src/game.ts             regras: trechos, pontos, comparação de respostas, estatísticas
src/sources.ts          monta o "baralho" de músicas de cada fonte do modo logado
src/audio.ts            áudio: SpotifyEngine (Web Playback SDK) e PreviewEngine (prévias de 30 s)
src/auth.ts             login PKCE e renovação do token
src/spotify.ts          chamadas à Web API do Spotify (curtidas, top, playlists, busca)
src/spotifyEmbed.ts     cliente da função /api/spotify
src/spotifyCatalog.ts   playlists do Spotify usadas nas paradas, gêneros e sugestões
src/deezer.ts           API pública do Deezer (busca, prévias e capas) via JSONP
src/ui.tsx              peças compartilhadas (logo, opções, configurações)
```
