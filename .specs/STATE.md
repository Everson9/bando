# STATE

## Onde parei (2026-10-06 ~03h30)
- v0.2.2 publicada no Windows; Mac v0.2.2 em build (CI) → publicar com `publicar.js --only=mac --version=0.2.2` se o job de fundo não terminou.
- Últimas entregas: live em VP8 + piso de banda pro VP8 + prioridade fps/resolução; download retomável; instalador fecha o app à força + instância única; soundboard, emotes, figurinhas, seletor de emoji, reações livres; comandos / com autocomplete; Rádio com busca por nome, fila editável; TURN e SFU ligados.
- Dono vai testar a live de novo com amigo (VP8). Se ainda cair: pedir o selo "limitado: CPU/internet" do quadrado do próprio sharer.

- 2026-10-06 04h: v0.2.4 (layout da call, painel da live, popup/versão mínima 0.2.3 no worker, botão Sons, contador de quem assiste). Transferência do repo hxdgDES/bando → Everson9 PEDIDA, aguardando Everson9 aceitar (e-mail, vale 1 dia); depois: `git remote set-url origin https://github.com/Everson9/bando.git` e trocar `-R hxdgDES/bando` por `Everson9/bando` nos comandos de CI.

## Próximo passo
1. Feedback da live em VP8 com jogo rodando.
2. Domínio → ligar e-mail (patch pronto).
3. Se CPU continuar limitando: módulo nativo de captura/encode na GPU (dias).

## Decisões
- Electron (não Tauri): screen share + áudio do PC confiáveis no Windows; ~335 MB RAM ocioso (medido).
- Backend Cloudflare único DO "main" (cabe algumas centenas ativos/dia no free). Escalar = 1 DO por bando + SFU.
- Voz/live P2P mesh: voz ~8-10/call, live 1080p60 ~4-5 assistindo.
- Live só recebe quem clica "Assistir" (transceiver inactive = sender nem codifica).
- Encoder: câmera vai pra GPU (MediaFoundation); tela fica em OpenH264 (Chromium força SW pra screenshare mesmo com flag).
- Ruído: RNNoise (worklet) + noise gate; Opus com FEC.
- Mac sem assinatura: sem auto-update (aviso + link). Assinar = US$99/ano (registrado em investimentos).
- Build local Windows precisa do winCodeSign pré-extraído sem darwin (symlink sem privilégio); no CI não.
