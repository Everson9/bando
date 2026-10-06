# STATE

## Onde parei (2026-10-06)
- Bando v0.1.2 em build no GitHub Actions (repo privado hxdgDES/bando, workflow build.yml → artefatos `windows` e `mac`).
- Publicado: v0.1.1 Windows em https://bando.ej061222.workers.dev (Worker `bando` + Durable Object `Hub` + R2 `bando-files`).
- Dono testando com amigos: **sem áudio entre casas diferentes** → falta TURN. Código pronto (`/api/turn` no worker, `engine.iceProvider` no app); falta o dono criar TURN key no dash Cloudflare (conta ej061222) e eu rodar `wrangler secret put TURN_KEY_ID` / `TURN_KEY_TOKEN` em `web/`.

## Próximo passo
1. Receber TURN key → secrets → testar `/api/turn` com token (relay: true).
2. Baixar artefatos do run v0.1.2 (`gh run download <id> -R hxdgDES/bando -D dist`), `node scripts/publicar.js` (win+mac+feed de update).
3. Confirmar que o app instalado do dono (0.1.1) se atualiza sozinho pra 0.1.2 (primeiro teste real do auto-update).

## Decisões
- Electron (não Tauri): screen share + áudio do PC confiáveis no Windows; ~335 MB RAM ocioso (medido).
- Backend Cloudflare único DO "main" (cabe algumas centenas ativos/dia no free). Escalar = 1 DO por bando + SFU.
- Voz/live P2P mesh: voz ~8-10/call, live 1080p60 ~4-5 assistindo.
- Live só recebe quem clica "Assistir" (transceiver inactive = sender nem codifica).
- Encoder: câmera vai pra GPU (MediaFoundation); tela fica em OpenH264 (Chromium força SW pra screenshare mesmo com flag).
- Ruído: RNNoise (worklet) + noise gate; Opus com FEC.
- Mac sem assinatura: sem auto-update (aviso + link). Assinar = US$99/ano (registrado em investimentos).
- Build local Windows precisa do winCodeSign pré-extraído sem darwin (symlink sem privilégio); no CI não.
