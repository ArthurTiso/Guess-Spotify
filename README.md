# Ouviu? 🎧

Jogo de adivinhar a música pelos primeiros segundos, usando **as músicas que você escuta no Spotify**.
É um app web (PWA): funciona no navegador do celular e do computador, e dá para "instalar" na tela inicial.

- **Fontes:** músicas curtidas (aleatório entre todas), seu top (4 semanas / 6 meses / 1 ano), uma ou várias playlists suas, tocadas recentemente, ou um mix de tudo.
- **Rodadas:** 6 tentativas com trechos de 0,5 → 1 → 2 → 4 → 8 → 16 s. Errou ou pulou, o trecho aumenta.
  Errou a música mas acertou o artista? Fica amarelo.
- **Modos:** partida de 5/10/20 músicas com pontuação e resultado para compartilhar, ou infinito.
- **Sugestões:** busca em todo o Spotify (difícil) ou só nas músicas da fonte escolhida (fácil).
- **Áudio:**
  - **Spotify Premium** (Web Playback SDK): toca a música de verdade **desde o início**. É o modo recomendado.
  - **Prévia 30s** (fallback automático sem Premium): usa a prévia de 30 s do Deezer, achada pelo ISRC.
    Funciona em qualquer conta, mas o trecho geralmente **não é o começo** da música.

Não tem backend: o login usa OAuth PKCE direto do navegador e tudo fica no `localStorage`.

## 1. Criar o app no Spotify

1. Acesse <https://developer.spotify.com/dashboard> → **Create app**.
2. Marque **Web API** e **Web Playback SDK**.
3. Em **Redirect URIs** coloque a URL exata onde o jogo vai rodar (com a barra final), por exemplo:
   - local: `http://127.0.0.1:5173/` (o Spotify não aceita mais `localhost`, use `127.0.0.1`)
   - GitHub Pages: `https://SEU-USUARIO.github.io/ouviu/`
4. Em **User Management**, adicione o e-mail da sua conta Spotify (e de quem mais for jogar).
5. Copie o **Client ID**.

> Desde fev/2026, apps em *Development Mode* exigem que o dono tenha **Premium** e aceitam
> no máximo **5 usuários** cadastrados manualmente. Para um projeto pessoal isso basta.

## 2. Rodar localmente

```bash
npm install
npm run dev
```

Abra <http://127.0.0.1:5173/>, cole o Client ID e entre com o Spotify.
Para testar no celular na mesma rede você precisa de HTTPS — o mais fácil é publicar (passo 3).

## 3. Publicar (para jogar no celular)

**GitHub Pages:** suba este repositório, vá em *Settings → Pages → Source: GitHub Actions*.
O workflow em `.github/workflows/pages.yml` publica a cada push na `main`.
(Opcional: crie a variável `SPOTIFY_CLIENT_ID` em *Settings → Secrets and variables → Actions → Variables*
para não precisar colar o Client ID no app.)

Também funciona em Vercel/Netlify/Cloudflare Pages: comando `npm run build`, pasta `dist`.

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
src/game.ts      regras: trechos, pontuação, comparação de respostas, estatísticas
src/Game.tsx     tela do jogo
src/App.tsx      configuração, login e tela inicial
```
