# STATE

## Onde parei (2026-10-06 ~06h)
- v0.2.8 (Win+Mac): bandeja (X esconde, clique direito → Sair), som do PC exclui o próprio app no Win11 (`loopbackWithoutChrome`; Win10 não suporta → aviso), sem filtros de voz no som da live, canvas resiste a perda de contexto, fallback sem som se a captura de áudio falhar (caminho Win11 não testado aqui).
- v0.2.6 publicada (Windows; Mac via CI em Everson9/bando). Repo agora é **Everson9/bando** (privado); hxdgDES/bando arquivado. hxdgDES é colaborador (push) → `gh ... -R Everson9/bando` funciona com a conta ativa.
- Servidor publicado com: fechamento correto do WebSocket, `/api/release` (aviso de versão nova, secret RELEASE_KEY + `scripts/.release-key` local), versão mínima 0.2.3, remoção de conexão duplicada na call.
- Live: tela → canvas → H.264 na GPU (MediaFoundation) quando `mediaCapabilities.encodingInfo(webrtc).powerEfficient`; senão VP8 na CPU. Lab no PC do dono (jogo pesado): GPU ~53 fps vs CPU ~38 fps em 1080p. Continua mandando com a janela minimizada (watchdog).
- Calls sobrevivem a queda do servidor: peers re-key por userId (#adopt), grace de 20 s.
- Atualiza ao abrir (splash) — caminho "tem versão nova" ainda não visto rodando de verdade.

## Próximo passo
1. Na próxima versão: conferir o splash "Atualizando…" ao abrir.
2. Feedback da live em jogo na v0.2.6 (selo deve mostrar GPU).
3. Domínio → e-mail.

## Decisões
- Electron (não Tauri): screen share + áudio do PC confiáveis no Windows; ~335 MB RAM ocioso (medido).
- Backend Cloudflare único DO "main" (cabe algumas centenas ativos/dia no free). Escalar = 1 DO por bando + SFU.
- Voz/live P2P mesh: voz ~8-10/call, live 1080p60 ~4-5 assistindo.
- Live só recebe quem clica "Assistir" (transceiver inactive = sender nem codifica).
- Encoder: câmera vai pra GPU (MediaFoundation); tela fica em OpenH264 (Chromium força SW pra screenshare mesmo com flag).
- Ruído: RNNoise (worklet) + noise gate; Opus com FEC.
- Mac sem assinatura: sem auto-update (aviso + link). Assinar = US$99/ano (registrado em investimentos).
- Build local Windows precisa do winCodeSign pré-extraído sem darwin (symlink sem privilégio); no CI não.
