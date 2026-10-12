# Luta online direta entre os lutadores (P2P) + cortes baratos de requisição
12/10/2026 · bando · decidido pelo dono (transporte, atraso da plateia, sem freio automático); técnico pela sessão

## Objetivo
A luta online para de derrubar o servidor. Hoje cada luta de 3 min gasta 11-16 mil requisições do DO
(teclas passam pelo Hub 30x/s por lutador) e o teto grátis é 100 mil/dia para o Bando inteiro: ~6 lutas
derrubam call, chat e tudo. Com as teclas indo direto entre os dois, uma luta gasta ~400 requisições e a
call comum gasta ~80% menos.

## Medição que embasa (GraphQL da Cloudflare, 06-12/10)
- Linhas gravadas sem luta: 4-13 mil/dia (teto 100 mil). Com a correção de 564ef26 a luta grava ~300/luta: ok.
- Requisições sem luta: 28-74 mil/dia; numa call 3-7 mil/hora. 720/h por pessoa são o `ping` de latência
  (`app/renderer/app.js:1001`, a cada 5 s via `net.request`). Com luta: 21-32 mil/hora.
- Servidor fora: cada app tenta reconectar a cada 8 s (`app/renderer/net.js:47`): ~450 requisições/hora cada.

## Abordagem
1. **Rede de segurança (antes das 21h de 12/10, aconteça o que for):** `LUTA_MIN_VER` em `web/src/luta.js`
   vira 0.2.47 e deploy do worker. App 0.2.46 não abre mesa de luta online (treino e CPU seguem).
2. **Etapa `conectando` (servidor manda):** depois do carregamento a mesa vai para `etapa:'conectando'`, sem
   relógio nem W.O. correndo. Os dois abrem o canal; cada um avisa `luta:p2p {ok, epoch, tipo}` ao Hub quando o
   canal abriu e trocou um eco. O Hub só passa para `etapa:'luta'` (quadro 0) com os dois `ok` do mesmo `epoch`.
   Sem os dois em 8 s (prazo do **servidor**, pelo alarme da mesa): partida cancelada antes do primeiro quadro,
   sem ranking e sem W.O. para ninguém (estado `conectando` com prazo persistido na mesa, como os outros prazos); aviso "não deu pra ligar direto com <nome>". Como é antes do primeiro
   quadro, alegar falha não tira vantagem de luta nenhuma (Codex 3).
3. **Canal direto:** `app/renderer/games/luta/p2p.js` novo. `RTCPeerConnection` só de dados (canal `luta`,
   `ordered:false`, `maxRetransmits:0`). ICE vem do motor de voz por contrato novo: `engine.iceServers()`
   (`rtc.js`, a mesma lista e validade que a voz usa; se vencida, o motor renova como hoje). `LutaView` recebe
   `getIce` junto do `net`. Sem `/api/turn` a mais por luta (Codex 8). Sinalização por `luta:signal` no Hub:
   só entre os dois assentos da partida, com `epoch` (contador por partida, sobe a cada renegociação);
   SDP/candidato de `epoch` velho é descartado nos dois lados e no Hub (Codex 2). **O `epoch` é do Hub:** só ele
   cria e incrementa (em `conectando`, na queda pedida por um lado ou no `sid` novo), e diz em `luta:p2p:novo
   {epoch, iniciador}` quem faz a oferta (o assento 0, sempre). Cliente nunca inventa `epoch` (Codex r2-3).
4. **Teclas no canal:** pacote = lote como hoje + ack do último quadro do oponente recebido. **Cada pacote repete
   as teclas a partir do ack contíguo do oponente** (nunca só "as últimas N"): o reenvio sempre contém o buraco.
   Se as minhas teclas sem ack passarem de 32 quadros, a minha sessão também espera (não avança), então o
   pacote nunca passa de 32 quadros (Codex r3-1); envio pula se `bufferedAmount` > 4 KB (Codex 4). **ack = maior quadro contíguo recebido**
   (canal sem ordem), e as teclas locais ficam guardadas até esse ack, separado da limpeza do anel de estados
   em `rollback.js`. **Temporizador de 50 ms em `p2p.js`** reenvia o pacote atual (ou só o ack) mesmo quando a
   sessão está parada esperando, senão uma perda trava os dois para sempre (Codex r2-1, r2-2).
5. **Queda do canal no meio da luta:** a sessão para (já espera por `MAX_ROLLBACK`); `p2p.js` renegocia com
   `epoch`+1 pelo Hub. Volta em até 10 s: segue do quadro onde parou (os dois têm tudo até o último ack;
   o que faltar vem do `luta:log`). Não volta: o Hub encerra como hoje, pelas regras de quem parou de mandar
   bloco (W.O.) ou "os dois caíram" (sem ranking). Reconexão do socket do Hub (`sid` novo,
   `games.js:445`) também dispara renegociação com `epoch`+1.
6. **Servidor continua sendo o juiz:** cada lutador manda ao Hub, 1x por segundo, um bloco com as próprias
   teclas + os `cs` que a sessão já calcula. **Blocos canônicos:** bloco `k` cobre exatamente os quadros
   `[60k, 60k+59]` (o último pode ser parcial só no fim), com `seq = k`; o Hub recusa bloco fora dessa grade
   (Codex r2-4).
   O Hub grava no `luta_log` como hoje, repassa à plateia (~1 s de atraso) e re-simula no fim para o ranking.
7. **Anti-trapaça:** todo bloco leva `rh` = hash (FNV-1a 32 bits) das teclas do oponente recebidas pelo canal
   nos quadros `[60(k-1), 60(k-1)+59]` (o intervalo do bloco `k-1` do oponente, declarado no próprio bloco). **Bloco sem `rh` (depois do primeiro) é recusado** = o lutador "parou
   de mandar" (vira W.O. pelas regras atuais). O Hub compara só quando tem os dois blocos completos daquele
   intervalo. Diferença: a luta segue, mas fica sem ranking (`ev:'luta:divergiu'`, com os dois usuários).
   Negar ranking de propósito assim vale o mesmo que sair da luta hoje, sem ganhar nada (Codex 5).
8. **Fim com marca d'água:** `game:fim` leva `ultimoQuadro`; a mesa vai para `etapa:'finalizando'` (persistida,
   com a marca de cada assento e o prazo de 5 s); blocos seguem aceitos nessa etapa. Só quando os dois logs
   chegaram à marca **e** os dois mandaram no `game:fim` o `rhFinal` (hash das teclas do oponente do início do
   último bloco dele até `ultimoQuadro`), que o Hub compara como os outros `rh`: sem isso o último bloco nunca
   seria conferido e um app adulterado trocaria justo as teclas decisivas (Codex r3-2) (ou o prazo venceu: o lado incompleto conta como quem parou de mandar) a mesa passa, numa
   transação só, para `apurando` e fotografa o log (Codex r2-5). A apuração não corta mais
   pelo menor log enquanto um lado ainda deve bloco (Codex 6, `luta.js:211,238`).
9. **Plateia/reconexão sem buraco:** `luta:log` devolve a marca por assento (último quadro gravado + pendente);
   o cliente descarta bloco ao vivo já coberto e pede de novo se aparecer lacuna, tudo por número de quadro
   (Codex 7, `mesa.js:193,233`).
10. **Observabilidade:** uma linha por partida no `console.log` (`ev:'luta:p2p'`): tipo do ICE escolhido
   (host/srflx/relay), ms até conectar, renegociações, maior pacote, divergências, motivo de luta sem ranking.
   E as mesmas contagens no relatório que o servidor já guarda da partida (Codex 9).
11. **Cortes baratos (mesma versão):**
   - Latência da call medida pelo `ping` de texto puro que o Cloudflare responde de graça
     (`setWebSocketAutoResponse` em `worker.js:325`): `net.js` mede o tempo até o `pong`; o `net.request('ping')`
     de 5 s sai. O handler `ping` do servidor fica (apps velhos).
   - Reconexão: teto de espera de 8 s sobe para 60 s depois de 5 tentativas seguidas falhando.
12. Versão 0.2.47 (app + servidor), Codex revisa antes de publicar (regra da casa).

## Decisões e trade-offs
- **Teclas direto entre os dois (P2P), como Street Fighter/Tekken/GGPO** — mais código e um caminho de rede
  novo; em troca a luta sai da cota do servidor.
- **Plateia por blocos de 1 s pelo Hub** — quem assiste vê ~1 s atrasado; ~360 requisições por luta.
- **TURN da voz como reserva, sem volta pro Hub** — quem não liga nem pelo TURN não luta online; voltar pro Hub
  reabriria o buraco da cota.
- **Sem freio automático de cota** (dono) — se um app adulterado ou um bug novo inundar o servidor, cai tudo
  até 00:00 UTC, como hoje; nenhum aviso antes.
- **Canal sem ordem e sem retransmissão, com redundância** — pacote um pouco maior (repete teclas não
  confirmadas), em troca de nenhuma espera por retransmissão.
- **Versão mínima 0.2.47 já no deploy de hoje** — quem não atualizar fica sem luta online até atualizar.

## Riscos e perguntas em aberto
- TURN da Cloudflare cobra pelo tráfego (Realtime, 1000 GB/mês): teclas são ~100 bytes x 60/s, desprezível,
  mas não medido.
- Nada impede um app adulterado de mandar mensagens em massa ao Hub; a cota cai igual (aceito sem freio).
- Ping entre os dois lutadores pode ser pior que via Hub em algum par (raro); não medido ainda.
- O teste `luta-servidor.js` e o `sim-luta.js` precisam de um par de canais falsos/locais; o e2e com 3 apps
  precisa abrir o canal de verdade entre eles (localhost, sem TURN).
- Prazo: se não ficar revisado e testado até 21h, sai amanhã; a rede de segurança cobre.

## Revisão do Codex
- Rodada 1 (12/10): 10 achados. 1-9 incorporados acima (etapa `conectando`, `epoch`, prazo do servidor,
  janela de 32 + `bufferedAmount`, `rh` obrigatório, marca d'água no fim e no `luta:log`, ICE pelo motor de voz,
  contagem total e telemetria).
- Rodada 2 (12/10): 5 achados, todos incorporados (temporizador de reenvio/ack, ack contíguo, `epoch` só do
  Hub, blocos canônicos de 60 quadros, etapa `finalizando` persistida).
- Rodada 3 (12/10, última pelo teto): 2 achados, incorporados (reenvio a partir do ack contíguo + emissor
  espera acima de 32 sem ack; `rhFinal` no `game:fim`). Não houve rodada 4: o que sobrar aparece na revisão
  do código pronto, antes de publicar.
- **Rejeitado o 10 da rodada 1** (manter o Hub com 1 bloco/s): o oponente receberia as teclas com até 1 s de atraso e o
  rollback só volta 8 quadros (~133 ms); a luta fica injogável. Para o oponente as teclas precisam chegar em
  dezenas de ms, que pelo Hub custam ~30 mensagens/s por lutador, que é exatamente o problema.

## Fora de escopo
- Freio automático por cota (decisão do dono: sem freio por ora).
- Plateia direta nos lutadores.
- Voz sempre direta (P2P com RED): plano próprio.
- Mudar outros jogos (damas, sinuca, golfe) de transporte: são de turno e gastam pouco.
- Matchmaking, salas fora da call, ranking novo.

## Como se prova que ficou pronto
- `node test/luta-rollback.js` e `node test/luta-sim.js` verdes.
- `node test/luta-servidor.js` verde com os blocos de 1 s, a comparação de hash (divergência = sem ranking) e
  o cancelamento sem conexão direta.
- `env -u ELECTRON_RUN_AS_NODE npx electron test/sim-luta.js` verde: 2 lutam pelo canal direto, 3º assiste,
  mesmo estado final nos 3, ranking apurado.
- Contagem: numa luta do `sim-luta.js` contra o servidor local, **todas** as mensagens e requisições HTTP que
  chegam ao Hub da largada ao resultado (inclui `/api/turn`, `luta:log`, sinalização, retries) < 500.
- `luta-servidor.js` cobre: largada só com os dois `ok`, cancelamento pelo prazo do servidor, bloco sem `rh`
  recusado, `rh` divergente = sem ranking, fim esperando a marca d'água, `epoch` velho descartado.
- Latência da call aparece no painel de voz sem nenhum `net.request('ping')` saindo.
- Codex revisou (achados corrigidos ou rejeitados por escrito aqui).
- Depois de publicar: uma luta real com a turma e o gasto da hora no GraphQL (script de medição do dia 12/10).
