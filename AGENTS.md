# Bando — instruções para quem (ou qual IA) mexe no repo

App desktop de chat, voz e live para um grupo de amigos. Electron (Windows e macOS) + servidor
em Cloudflare Workers. Leia `README.md` para a visão geral; aqui ficam as regras de trabalho.

## Onde está cada coisa
- `app/main.js` processo principal (janela, atualização, IPC, permissões) · `app/preload.js` ponte.
- `app/renderer/` interface: `app.js` (telas), `rtc.js`/`sfu.js` (voz, câmera, live), `styles.css`.
- `web/src/worker.js` servidor: Worker + Durable Object `Hub` (SQLite) + R2. `web/public/` site.
- `test/` testes (unitários `*-unit.js` rodam com `node`; o resto abre Electron).
- `scripts/` publicação, arte, utilitários. `.specs/` estado, planos e decisões.
- Visual: `.specs/DESIGN.md` manda (paleta, escala de texto e de movimento). Valor visual que não
  está lá não se inventa na tela.

## Antes de codar
- `git pull` antes de editar. Trabalho em branch própria e PR para `main`; nada direto na `main`.
- Feature nova, mudança de schema com dado real, auth/permissão ou integração com terceiro: plano
  em `.specs/planos/<slug>.md` com **Fora de escopo** escrito, antes do código.
- PR que muda comportamento atualiza o doc/plano no mesmo PR.

## Regras de ouro (cada uma custou um bug)
- **Teste sempre mudo** (`--mute-audio`) e rodado sem `ELECTRON_RUN_AS_NODE` no ambiente.
  `--mute-audio` não cala som que o processo manda direto ao sistema (live-audio-echo, som-do-jogo):
  esses só com ninguém de fone por perto.
- **Nunca matar o app por nome** (`taskkill /IM Bando.exe`): quem desenvolve usa o app ao mesmo
  tempo. Fechar teste pelo PID ou por CDP `Browser.close`.
- **Todo `wrangler deploy` reinicia o Durable Object** e derruba os sockets; o app reconecta e
  mantém a call P2P. Subir com as mesmas `--var` do deploy anterior.
- **Cota grátis do Durable Object é por conta**: 100 mil linhas escritas e 100 mil requisições por
  dia; cada mensagem de WebSocket que chega conta 1. Nada de INSERT por mensagem de tempo real:
  junta em memória e grava em bloco.
- **Dado que o cliente reporta nunca decide sozinho** ação sobre os outros.
- **Ordem do lançamento**: assets (R2) → deploy do servidor → tag → Mac/Windows. Os publicadores
  de Mac e Windows nunca juntos (os dois regravam `release/latest.json`).
- Mudança grande no coração da call entra com chave no servidor desligada e liga depois do teste.

## Lançar versão
Versões saem em lote, não uma por feature. `package.json` = última tag. Windows:
`npm run instalador` + `node scripts/publicar.js --only=win`. Mac: build no CI pela tag e
`publicar.js --only=mac --version=X`. Com a tag enviada, `node scripts/release-github.js X` espera o build, baixa os dois da GitHub Release (no D:) e publica. Nunca rotular build antigo com versão nova.
