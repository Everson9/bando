# Voz sempre direta (P2P com RED) em call de 3 a 8 + aviso pra quem recebe mal
12/10/2026 · bando · decidido pelo dono (teto 8, liberar pra todos de uma vez, aviso pra quem recebe); técnico pela sessão

## Objetivo
Em call de 3+, hoje a voz vai pelo SFU da Cloudflare, que não aceita RED (medido em 10/10): rajada curta de perda
vira voz de robô. Com a voz indo direto entre cada par até 8 pessoas, ela ganha o RED como já tem em call de 2.
Câmera, tela e live seguem pelo SFU. E quem recebe mal (perde a voz de todos por igual) passa a ser avisado.

## Abordagem
1. **Modo de voz separado do modo de vídeo** (`app/renderer/rtc.js`): `targetMode` (rtc.js:483) continua decidindo o
   SFU pra câmera/tela/live, sem mudança. Novo `vozDireta(room, amigo)`: verdadeiro quando a call está em modo SFU,
   tem até 8 pessoas, o amigo anuncia a capacidade `d` e a chave do servidor está ligada. Em modo P2P (call de 2 ou
   sem SFU) nada muda: a voz já vai direta com RED na ligação de sempre.
2. **Ligação só de voz, separada (Codex 9):** em modo SFU, um `RTCPeerConnection` novo por amigo (`this.vozes`,
   módulo `app/renderer/voz-direta.js`), com só o transceiver do mic (`preferAudio(tr, true)` = RED), sem câmera nem
   tela. A ligação de vídeo atual (`this.peers`) segue sendo aposentada pelo `#healthSfu` como hoje; nada de
   renegociar câmera/tela numa ligação que leva voz (some o glare do Codex 4 e o vídeo sobrando do Codex 2).
   Sinalização própria (`rtc:signal` com `ch: 'voz'`), negociação perfeita com o mesmo papel educado/mal-educado,
   e cada ligação de voz só renegocia ICE.
3. **Um caminho de voz ativo por amigo, exclusivo (Codex 1):** cada amigo tem `vozVia` = `p2p`, `voz` ou `sfu`. Só o
   `<audio>`/nó do caminho ativo toca e alimenta o medidor de quem fala e o ganho por pessoa; troca com
   make-before-break: o novo caminho só vira ativo depois de decodificar áudio (`totalSamplesReceived` subindo), e
   o velho é silenciado no mesmo passo e fechado 2 s depois. Nunca dois tocando, nunca zero enquanto um funciona.
   Isso tira a voz do `e.active === 'sfu'` (rtc.js:1942-1946, 2453-2471, 2557-2572), que passa a valer só pro vídeo.
4. **Entrada e saída do SFU:** `#enterSfu` abre as ligações de voz dos amigos com `d` (e só aposenta a voz da
   ligação de vídeo depois que a ligação de voz decodificou); `#leaveSfu` volta a voz pra ligação P2P de sempre
   (que já leva o mic) e fecha as ligações de voz depois que a P2P decodificou.
5. **Mic no SFU só quando alguém precisa (Codex 6):** publicado só se houver amigo sem `d` (versão velha), call com
   9+, ou par em reserva. Sem ninguém precisando, sem encoder a mais. O pull do mic do SFU só acontece pra esses.
6. **Reserva por par com gatilho terminal (Codex 3):** a ligação de voz com um amigo fica `failed` (ou não decodifica)
   por 15 s depois de 2 `restartIce` (que já passam pelo TURN): `vozVia` desse amigo vira `sfu`. **Protocolo (Codex
   r2-1):** o pedido vai no estado de voz que já existe: cada um anuncia em `voice:state` a lista `vozSfu` = amigos
   cuja voz precisa vir do SFU (uma mensagem por mudança, nenhuma mensagem nova no servidor). Quem aparece na lista
   de alguém publica o mic no SFU (passo 5); quem pediu puxa assim que a sessão SFU do amigo lista a trilha `mic`
   (o mesmo estado `rtc.sfu` que o `#reconcileSfu` já lê). Sem confirmação extra: a trilha aparecer é a confirmação.
   Nova tentativa direta a cada 2 min; voltou e decodificou = sai da lista e solta o pull (make-before-break do
   passo 3); o amigo despublica quando ninguém mais o lista.
7. **Capacidade desde a entrada (Codex 8):** `d` vai no `voice:join` (o servidor guarda junto de mute/deafen,
   `worker.js:1836-1866`) e no `voice:state`; amigo sem `d` = voz pelo SFU, sem tentativa direta. Nada oscila na
   janela antes do primeiro `voice:state`.
8. **Chave de desligar no servidor, ligada por padrão:** var `VOZ_DIRETA` (padrão ligado; `0` desliga) devolvida no
   `/api/turn` que o app já lê. Atende a decisão do dono (sai pra todos de uma vez) e deixa voltar atrás com um
   deploy, sem versão nova (Codex 6). **Vale na próxima entrada na call** (e na renovação do ICE, até 12 h): call em
   andamento segue como estava (Codex r2-2). Pra derrubar na hora seria um broadcast novo; fica de fora.
9. **Freio de uso:** `off` (SFU desligado) = tudo P2P como hoje, ligações de voz fecham. `relayOff` vem depois do
   `off` (SFU já recusado, `worker.js:1093`): sem TURN e sem SFU, **não há reserva**; par que não liga direto fica
   sem a voz um do outro, exatamente como hoje nesse nível (Codex r2-3). O freio não muda.
10. **Aviso pra quem recebe mal (Codex 5):** agregador próprio por amigo em `app.js`, a cada 4 s, com deltas de
   `concealedSamples`/`totalSamplesReceived` (fração inventada) e de `packetsReceived`/`packetsLost` (perda), da
   trilha de voz ativa de cada amigo. Dispara se, numa janela de 20 s, 2+ amigos têm perda > 5% **e** cada um com
   400+ pacotes recebidos na janela. Toast "Sua internet tá perdendo a voz de todo mundo. Cabo ou Wi-Fi 5 GHz
   ajudam." No máximo 1 a cada 10 min. Separado do `checkVoiceBad` (que segue como está).
11. **Relatório** (`call:report`): caminho da voz de cada amigo (`vozVia`), RED negociado ou não, e **contadores
   acumulados na sessão** (reservas, segundos em reserva, renegociações) que vão no próximo relatório que já seria
   mandado. Nenhum gatilho novo, nenhum relatório a mais na cota de 20/dia (Codex r2-4).
12. **Orçamento de sinalização no DO (Codex 7):** entrar no SFU numa call de 8 = 28 pares x (offer + answer + ~6
   candidatos) ≈ 230 mensagens no DO, uma vez por troca de modo (a histerese já segura 10 s pra voltar). Candidatos
   em lote de 100 ms numa mensagem só por par (`rtc:signal` com lista): ~3 mensagens por par (~85 por troca). O
   teste mede.

## Decisões e trade-offs
- **Teto de 8 pessoas** (dono) — call de 9+ continua com robô em rajada; acima disso o upload (~100 kbps por amigo)
  e a CPU (um encoder por ligação) pesam em quem tem PC/internet fraca.
- **Liberar pra todos de uma vez** (dono), **com chave de desligar no servidor ligada por padrão** — sem fase de
  teste com poucos; voltar atrás é um deploy, não uma versão nova.
- **Ligação de voz separada da de vídeo em modo SFU** (Codex 9) — até 7 conexões a mais por PC numa call de 8; em
  troca, nenhuma renegociação de câmera/tela numa ligação que leva voz.
- **Mic no SFU só sob demanda** — a reserva de um par demora ~1-2 s pra subir (publicar + puxar) em vez de ser
  instantânea; em troca, sem encoder e upload sobrando no caso normal.
- **Aviso pra quem recebe só com 2+ amigos ruins** — quem tem internet ruim numa call de 2 não é avisado; evita
  culpar a pessoa errada.

## Riscos e perguntas em aberto
- Upload e CPU reais com 8 e RED não medidos (estimado ~100 kbps e um encoder por amigo).
- RED aumenta o atraso da voz? (RED com distância 1 não deveria; medir no `voz-red.js`.)
- Amigo em versão velha numa call de 3+: voz dele pelo SFU (sem RED) — esperado, some quando todos atualizarem.
- NAT simétrico dos dois lados com TURN (freio abaixo de `off`): a ligação de voz vai pelo TURN; se nem assim
  ligar, reserva do SFU. No `relayOff` (sem TURN e sem SFU) aquele par fica sem a voz um do outro, como hoje.
- Reserva sob demanda: os ~1-2 s sem a voz daquele amigo quando a ligação direta cai.

## Revisão do Codex
- Rodada 1 (12/10): 9 achados, todos incorporados: ligação só de voz separada (9, que resolve 1, 2 e 4), caminho
  de voz exclusivo por amigo, gatilho terminal da reserva, métrica certa do aviso, mic no SFU sob demanda + chave no
  servidor, orçamento de sinalização com candidatos em lote, `d` no `voice:join`.
- Rodada 2 (12/10): 4 achados, incorporados: pedido de reserva pela lista `vozSfu` no `voice:state`, chave vale na
  próxima entrada, sem reserva no `relayOff`, contadores de reserva no próximo relatório.
- Rodada 3 (12/10, última pelo teto): 1 achado (Riscos contradizia o passo 9 sobre o `relayOff`), corrigido. O que
  sobrar aparece na revisão do código pronto.

## Fora de escopo
- RED no SFU (Cloudflare não aceita, medido).
- Câmera/tela/live direta em call de 3+.
- Baixar bitrate da voz sozinho quando a rede piora; FEC forçado.
- Fase de teste com poucos (decisão do dono); a chave do servidor existe só pra desligar.
- Mudar a luta, os jogos e o rádio.

## Como se prova que ficou pronto
- `node test/sfu-mode-unit.js` e `node test/sfu-mode-clock.js` verdes, com casos novos: 3-8 pessoas = voz direta,
  9 = voz pelo SFU, amigo sem `d` = voz pelo SFU, `VOZ_DIRETA=0` = jeito de hoje.
- `test/voz-red.js` verde e com caso novo: ligação "só voz" negocia `red/48000` e nenhum vídeo.
- Teste Electron novo `test/voz-direta.js` (SFU real com as contas `zzsfu_*`, como o `sfu-3mais.js`): 3 apps em modo
  SFU, voz de cada par pela ligação de voz com RED, câmera pelo SFU, um caminho de voz tocando por amigo (nunca 2,
  nunca 0 na troca), derrubar a ligação de voz de um par faz a voz dele vir pela reserva do SFU e voltar depois;
  `VOZ_DIRETA=0` volta tudo pro jeito de hoje; contagem de mensagens de sinalização no DO na entrada no SFU.
- `test/sfu-3mais.js`, `test/sfu-p2p-safe.js`, e2e geral 36/36.
- Unitário do aviso: perda alta de 2 amigos dispara, de 1 não, e não repete antes de 10 min.
- Depois de publicar: próxima call de 4+ da turma, relatórios `voice-bad` comparados com os de 09-10/10.
