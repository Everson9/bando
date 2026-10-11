# Voz em rede ruim (09/10)

## Por quê
Call de 09/10 com o WDOBLIZ: até 29% da voz dele "inventada" pelo decodificador (o som de robô)
com só 3% de perda real. Os pacotes chegam em rajada/atrasados (Wi-Fi), o buffer adaptativo já
estava no teto. O FEC do Opus (já ligado) só cobre UM pacote perdido isolado; rajada passa.
E quem tem a internet ruim não sabe: só quem escuta percebe.

## O que entra
1. **RED na voz da conexão direta (P2P).** O transceiver do mic prefere `audio/red` (Opus com
   cópia do pacote anterior dentro do seguinte). Rajada curta passa sem robô. Custo: voz sobe de
   ~64 para ~128 kbps de upload por amigo (live usa 2-15 Mbps; desprezível).
   - Só no transceiver do **mic**. Áudio da live (160 kbps estéreo) volta explicitamente pro Opus
     puro, inclusive quando reaproveita um transceiver ocioso que foi do mic.
   - Sem `audio/red` nas capacidades (Chromium sem suporte): nada muda.
   - Funciona com amigo em versão antiga: o Chromium dele já sabe receber RED.
2. **Aviso de upload ruim pra quem fala.** A cada 4 s o app olha quantos pacotes do MEU mic os
   amigos dizem ter perdido (RTCP, `remote-inbound-rtp`). Mais de 5% numa janela de 20 s, com pelo
   menos 400 pacotes enviados: toast "Sua internet tá perdendo pacotes: sua voz pode chegar
   picotada. Cabo ou Wi-Fi 5 GHz ajudam." Uma vez a cada 10 min. Usa o toast que já existe.
3. Buffer adaptativo com teto 250 ms (já feito antes deste plano) e "Leve" removido.

## Fora de escopo
- RED no caminho do SFU (Cloudflare): **medido em 10/10, não dá.** Oferta com `red/48000` primeiro
  (test/sfu-3mais.js com `preferAudio(tr, true)` no item do mic) e a resposta do Cloudflare veio só
  com `opus`, `PCMU` e `PCMA`, então o puller recebe `audio/opus`. FEC forçado pelo field trial
  `WebRTC-Audio-OpusMinPacketLossRate` também não mudou nada num teste local (perda de 1 em 10
  descartada no receptor por encoded transform: ~9% inventado com e sem, a 64k e a 24k). Pela call
  de 09/10, os amigos não ligam o FEC sozinhos: o Cloudflare fecha o RTCP e eles não veem a perda
  de quem recebe. Caminho que sobra: voz direta (P2P com RED) mesmo em call de 3+, só vídeo pelo SFU.
- Baixar o bitrate da voz sozinho quando a rede piora.
- Detectar PC fraco engasgando e baixar a live; motivo (PC x internet) no painel.
- Redundância maior que 1 pacote (field trial do Chromium).

## Como provar que não piorou
- Teste Electron leve e mudo (`test/voz-red.js`): duas RTCPeerConnection locais, confere que o
  mic negocia `red/48000` e o áudio da live negocia `opus`, e que o mungeSdp não estraga o fmtp.
- Próxima call real: relatório `voice-bad` do WDOBLIZ deve cair (concealPct).
- Reverter = remover a chamada `preferAudio(tr, true)` em `#addStream`.
