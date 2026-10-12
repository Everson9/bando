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
2. **Canal direto:** `app/renderer/games/luta/p2p.js` novo. Ao começar a partida, os dois assentos abrem um
   `RTCPeerConnection` só de dados (canal `luta`, `ordered:false`, `maxRetransmits:0`), ICE com os mesmos
   servidores STUN/TURN da voz (`/api/turn`, já em cache no app). Sinalização por evento novo `luta:signal`
   no Hub, que só repassa entre os dois assentos da partida (poucas mensagens por luta). Independe da call
   estar em P2P ou SFU.
3. **Teclas:** `SessaoRollback` (`rollback.js`) já é independente de transporte. Pelo canal vão os lotes
   como hoje, mas **cada pacote repete tudo que o outro ainda não confirmou** (estilo GGPO), com ack do
   último quadro recebido; perda de pacote não precisa de retransmissão.
4. **Servidor continua sendo o juiz:** cada lutador manda ao Hub, 1x por segundo, um bloco com as próprias
   teclas daquele segundo + os checksums (`cs`) que a sessão já calcula (`game:input` aceita bloco de até
   ~70 quadros em vez de `LOTE_MAX`). O Hub grava no `luta_log` como hoje, repassa à plateia (~1 s de atraso)
   e re-simula no fim para o ranking. Reconexão continua pelo log.
5. **Anti-trapaça:** cada bloco leva também o hash das teclas do oponente que esse lutador recebeu pelo canal.
   Hub compara com o que o oponente gravou; diferença = luta sem ranking e registro no `console.log`
   (`ev:'luta:divergiu'`). Ranking só vale pela re-simulação do log do servidor, como hoje.
6. **Sem conexão direta em 6 s** (nem pelo TURN): partida cancelada sem ranking, aviso "não deu pra ligar
   direto com <nome>". Não volta a passar as teclas pelo Hub.
7. **Cortes baratos (mesma versão):**
   - Latência da call medida pelo `ping` de texto puro que o Cloudflare responde de graça
     (`setWebSocketAutoResponse` em `worker.js:325`): `net.js` mede o tempo até o `pong`; o `net.request('ping')`
     de 5 s sai. O handler `ping` do servidor fica (apps velhos).
   - Reconexão: teto de espera de 8 s sobe para 60 s depois de 5 tentativas seguidas falhando.
8. Versão 0.2.47 (app + servidor), Codex revisa antes de publicar (regra da casa).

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
- Contagem: numa luta do `sim-luta.js` contra o servidor local, `game:input` + `luta:signal` recebidos pelo
  Hub < 500.
- Latência da call aparece no painel de voz sem nenhum `net.request('ping')` saindo.
- Codex revisou (achados corrigidos ou rejeitados por escrito aqui).
- Depois de publicar: uma luta real com a turma e o gasto da hora no GraphQL (script de medição do dia 12/10).
