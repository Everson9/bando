# STATE

## Onde parei (2026-10-06 ~02h)
- v0.1.7 publicada (Windows; Mac sai via CI e `publicar.js --only=mac --version=X`).
- Feito nesta leva: modo estável da live (piso/teto de bitrate por seção SDP, Mbps ajustável), câmera com picker (Iriun/DroidCam/OBS), sons por ação + animações, cargos (dono/admin/mod) + expulsar/banir do bando + tirar/silenciar/banir da call, Rádio do bando (fila YouTube sincronizada, player hospedado em web/public/player.html).
- SFU Cloudflare ligado (secrets SFU_APP_ID/SFU_APP_TOKEN): live híbrida — 3 primeiros P2P, 4º+ via SFU. Testado (1920x1080 chega).
- Pendente: TURN key (relay de voz pra NAT fechado) — dono criou só o SFU.
- E-mail (Resend) parado até ter domínio; patch do servidor em .specs/planos/email-patch-servidor.py.
- "Cano" GPU (MediaStreamTrackGenerator) deixa a live preta: desligado (settings.gpuLive).

## Próximo passo
1. TURN key → `wrangler secret put TURN_KEY_ID/TURN_KEY_TOKEN` em web/.
2. Investigar GPU encode da tela sem o cano (ou consertar o cano).
3. Domínio → ligar e-mail.

## Decisões
- Electron (não Tauri): screen share + áudio do PC confiáveis no Windows; ~335 MB RAM ocioso (medido).
- Backend Cloudflare único DO "main" (cabe algumas centenas ativos/dia no free). Escalar = 1 DO por bando + SFU.
- Voz/live P2P mesh: voz ~8-10/call, live 1080p60 ~4-5 assistindo.
- Live só recebe quem clica "Assistir" (transceiver inactive = sender nem codifica).
- Encoder: câmera vai pra GPU (MediaFoundation); tela fica em OpenH264 (Chromium força SW pra screenshare mesmo com flag).
- Ruído: RNNoise (worklet) + noise gate; Opus com FEC.
- Mac sem assinatura: sem auto-update (aviso + link). Assinar = US$99/ano (registrado em investimentos).
- Build local Windows precisa do winCodeSign pré-extraído sem darwin (symlink sem privilégio); no CI não.
