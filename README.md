# Ouviu? 🎧

Jogo de adivinhar a música pelos primeiros segundos, usando **as músicas que você escuta no Spotify**.
É um app web (PWA): funciona no navegador do celular e do computador, e dá para "instalar" na tela inicial.

- **Fontes (logado):**
  - **Top Spotify:** paradas oficiais do Spotify (Top 50 Brasil, Global, EUA, Portugal, Argentina…).
  - **Seu top:** suas mais ouvidas (4 semanas / 6 meses / 1 ano).
  - **Playlists:** "Músicas curtidas" (já vem marcada) + suas playlists + busca no Spotify + link colado de
    playlist/álbum público. Dá para marcar várias e misturar.
  - **Recentes** e **Mix** (curtidas + top + recentes).
- **Rodadas:** 6 tentativas com trechos de 0,5 → 1 → 2 → 4 → 8 → 16 s. Errou ou pulou, o trecho aumenta.
  Errou a música mas acertou o artista? Fica amarelo.
- **Modos:** partida de 5/10/20 músicas com pontuação e resultado para compartilhar, ou infinito.
- **Sugestões:** busca em todo o Spotify (difícil) ou só nas músicas da fonte escolhida (fácil).
- **Áudio:**
  - **Spotify Premium** (Web Playback SDK): toca a música de verdade **desde o início**. É o modo recomendado.
  - **Prévia 30s** (fallback automático sem Premium): usa a prévia de 30 s do Deezer, achada pelo ISRC.
    Funciona em qualquer conta, mas o trecho geralmente **não é o começo** da música.

- **Jogar sem conta:** botão na tela inicial. "Top do momento" usa as paradas oficiais do Spotify (Top 50 Brasil,
  Global, EUA, Portugal, Argentina…) e "Por gênero" usa playlists de gênero do Spotify (sertanejo, funk, pagode, rock,
  anos 80… — lista em `src/spotifyCatalog.ts`). Na aba Playlists dá para buscar playlists (busca do Spotify, se configurada — veja o passo 5 do deploy) ou
  colar link do Spotify/Deezer. Prévias de 30 s. Não precisa de login nem de cadastro em *User Management*.
  Também aceita **link de playlist ou álbum do Spotify** (até 100 músicas, precisa ser pública).
- **Links do Spotify / playlists bloqueadas:** a função `api/spotify.ts` (Vercel) lê a página pública do player
  incorporado do Spotify (`open.spotify.com/embed/...`). Isso também é usado quando alguém logado escolhe uma playlist
  que a API bloqueia (de outra pessoa ou do próprio Spotify). É um caminho **não oficial**: pode parar de funcionar se o
  Spotify mudar a página, e só existe no deploy do Vercel/`npm run dev` (não no GitHub Pages).

Não tem backend: o login usa OAuth PKCE direto do navegador e tudo fica no `localStorage`.

## 1. Criar o app no Spotify

1. Acesse <https://developer.spotify.com/dashboard> → **Create app**.
2. Marque **Web API** e **Web Playback SDK**.
3. Em **Redirect URIs** coloque a URL exata onde o jogo vai rodar (com a barra final), por exemplo:
   - local: `http://127.0.0.1:5173/` (o Spotify não aceita mais `localhost`, use `127.0.0.1`)
   - GitHub Pages: `https://SEU-USUARIO.github.io/ouviu/`
4. Em **User Management**, adicione o e-mail da conta Spotify de cada pessoa que vai jogar (máx. 5, incluindo você).
   Quem não estiver na lista consegue logar, mas o Spotify bloqueia os dados.

> Desde fev/2026, apps em *Development Mode* exigem que o dono tenha **Premium** e aceitam
> no máximo **5 usuários** cadastrados manualmente. Para um projeto pessoal isso basta.

## 2. Rodar localmente

```bash
npm install
npm run dev
```

Abra <http://127.0.0.1:5173/> e entre com o Spotify (o Client ID já está em `src/auth.ts`).
Para testar no celular na mesma rede você precisa de HTTPS — o mais fácil é publicar (passo 3).

## 3. Publicar (para jogar no celular)

O repositório é **privado**, então o jeito gratuito é o **Vercel** (ou Netlify), que publica direto de repositório privado:

1. Entre em <https://vercel.com/new> com sua conta do GitHub e importe o repositório `ouviu`.
2. O Vercel detecta Vite sozinho (build `npm run build`, pasta `dist`). Clique em **Deploy**.
3. Copie a URL gerada (ex.: `https://ouviu-xyz.vercel.app/`) e adicione-a em **Redirect URIs** no painel do Spotify, com a barra final.
4. O Client ID já está no código (`src/auth.ts`), então quem abrir o site vai direto para "Entrar com Spotify".
   Para usar outro app do Spotify, troque `BUILT_IN_CLIENT_ID` ou defina `VITE_SPOTIFY_CLIENT_ID` no Vercel.
5. **Busca do Spotify no modo sem conta (opcional, recomendado):** no painel do Spotify, abra o app → *Settings* →
   *View client secret* e copie. No Vercel: *Settings → Environment Variables* → crie `SPOTIFY_CLIENT_SECRET` com esse
   valor e faça **Redeploy**. Sem isso, a busca de playlists e as sugestões de resposta usam o Deezer.
   O segredo fica só no servidor (função `api/spotify.ts`). Nunca coloque ele com prefixo `VITE_` nem no código.
   Localmente: crie um arquivo `.env` com `SPOTIFY_CLIENT_SECRET=...` (já está no `.gitignore`).

A cada push na `main` o Vercel publica de novo. No Netlify é igual: build `npm run build`, pasta `dist`.

**GitHub Pages:** só funciona com repositório privado se você tiver GitHub Pro. Nesse caso, ative
*Settings → Pages → Source: GitHub Actions* e rode o workflow `Deploy no GitHub Pages` manualmente
(o arquivo explica como fazer ele rodar a cada push).

No celular, abra a URL e use "Adicionar à tela inicial" para ficar com cara de app.

## Limitações conhecidas

- **Política do Spotify:** a [Developer Policy](https://developer.spotify.com/policy) proíbe usar a
  plataforma em jogos/quizzes (inclusive "name that tune"). Para uso pessoal em Development Mode o
  risco prático é o Spotify desativar o Client ID; **não publique isso como produto**.
- Playlists editoriais/algorítmicas do Spotify (Top 50, Descobertas da Semana…) e playlists de outras
  pessoas podem retornar erro para apps em Development Mode. Use playlists suas
  (dica: salve uma cópia de uma playlist do Spotify como sua).
- "Seu top" é limitado pelo Spotify a ~100 músicas por período.
- No iPhone o Web Playback SDK tem limitações de autoplay; se o player não conectar, o jogo cai
  automaticamente para as prévias de 30 s.
- O tempo dos trechos no modo Spotify depende da resposta do player (±0,1 s).

## Estrutura

```
src/auth.ts      login PKCE + refresh do token
src/spotify.ts   chamadas à Web API (curtidas, top, playlists, busca)
src/sources.ts   monta o "baralho" de músicas para cada fonte
src/audio.ts     motores de áudio: SpotifyEngine (SDK) e PreviewEngine (Deezer)
src/deezer.ts    API pública do Deezer (paradas, gêneros, playlists, busca) via JSONP
src/GuestHome.tsx tela inicial do modo sem conta
src/PlaylistPicker.tsx aba Playlists do modo logado (curtidas, suas playlists, busca, link)
src/ui.tsx       peças compartilhadas (logo, opções, configurações)
src/spotifyEmbed.ts cliente da função /api/spotify
src/spotifyCatalog.ts playlists do Spotify usadas nas paradas e nos gêneros
api/spotify.ts   função do Vercel: lê playlists/álbuns públicos do Spotify sem login
src/game.ts      regras: trechos, pontuação, comparação de respostas, estatísticas
src/Game.tsx     tela do jogo
src/App.tsx      configuração, login e tela inicial
```
