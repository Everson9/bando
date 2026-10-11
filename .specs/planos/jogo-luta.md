# Jogo de luta (Pancadaria do Bando)
2026-10-10 · bando · decidido pelo dono (13 perguntas no interrogatório) + sessão (parte técnica) · revisado pelo Codex (3 rodadas)

Detalhe técnico (frame data, caixas, controles, assets, testes): `jogo-luta-detalhes.md`. A parte de **Rede**
e de **mesa no servidor** de lá foi substituída pela seção Abordagem daqui depois da revisão. Quando os dois
discordarem, vale este arquivo.

## Objetivo
Um quinto jogo na mesa da call: luta 2D 1x1 vista de lado, com os 14 lutadores já desenhados. Dois
amigos da call lutam online sem travar, o resto assiste ao vivo e entra na fila; quem vence fica na mesa.
Vale ranking. Também dá para treinar sozinho contra um boneco e jogar 2 no mesmo PC.

## Abordagem
- **Motor nosso, sem engine pronta**, em `app/renderer/games/luta/`: `sim.js` (simulação determinística a
  60 quadros/s, `step(estado, botõesP1, botõesP2)`), `golpes.js` (frame data), `dados/<slug>.json` (caixas
  por quadro: rascunho por `scripts/luta-caixas.js` lendo a silhueta, ajuste num editor do modo treino),
  `entrada.js` (teclado + joystick), `view.js` (Canvas 2D, 1280x720 interno), `ia.js`, `assets.js`.
- **Regras de determinismo (escritas no topo de `sim.js` e cobradas pelo synctest)**: estado num `Int32Array`;
  toda conta com `|0`, `Math.imul` e divisão truncada explícita; nada de float, `Math.random`, relógio ou
  ordem de chave de objeto; ordem canônica (P1 antes de P2, projéteis por id); dois golpes no mesmo quadro =
  troca (os dois apanham). `SIM_VER` = hash do **arquivo único** gerado pelo build com `sim.js` + `golpes.js` +
  caixas + constantes (o que roda é o que se compara).
- **Laço**: um só agendador com acumulador de `performance.now()`, chamado pelo `requestAnimationFrame` e por um
  timer de reserva de 4 ms; quem chamar avança só os quadros que o tempo pede (nenhum dos dois avança o mesmo
  quadro). `setBackgroundThrottling(false)` pedido ao processo principal por IPC no início da luta e desfeito no fim.
- **Rede no MVP: um transporte só, o Hub.** Cada lutador manda **os próprios botões** ao Hub em lotes pequenos
  (`game:input {matchId, seq, de, ate, bytes}`, até 4 quadros por lote, ~20 lotes/s). O Hub confere que o assento
  é daquele socket, que `seq`/intervalo encaixa (sem buraco, sem sobreposição) e repassa ao adversário e à plateia
  (`game:frames`), e anexa ao log da partida. Os clientes rodam **rollback** por cima disso: atraso de entrada
  escolhido pelo p95 do ping medido durante a contagem do round (reavaliado entre rounds), volta até 8 quadros,
  anel de 32 estados. WebSocket não perde pacote, então não há buraco a recuperar; atraso grande vira espera
  ("aguardando <nome>..."), não chute infinito.
- **Conexão direta (RTCDataChannel) fica para depois** e só se a medição da fase 1 pedir (p95 do ping ao Hub
  acima de ~100 ms). Mesmo com ela, cada lutador continua mandando os próprios botões ao Hub para o log.
- **Servidor** (`web/src/games.js` + tabela nova): jogo `luta` com 2 assentos, fila e rei da mesa. A luta usa as
  fases que o código já entende (`open` = escolha, `playing` = carregando + lutando) e guarda a sub-etapa em
  `luta.etapa`: `boneco` (20 s) → `mapa` (20 s) → `carregando` (30 s) → `luta` → `apurando`. Cada sub-etapa tem
  prazo próprio em `luta.prazo`; `gameDeadline`/`gameTick`/`gameLeft` ganham o ramo da luta. **Saída ou prazo
  estourado antes de `luta`** cancela a partida sem ranking e a mesa volta para `open` (a fila segue). Saída em
  `luta` = W.O. para quem ficou (conta no ranking), e W.O. também depois de 10 s sem lote de um assento com o outro
  ativo, sempre decidido pelo Hub.
- **Lotes idempotentes e presos ao relógio do servidor**: o Hub devolve a cada lote o último quadro aceito daquele
  assento (`game:ack`). Ao reconectar, o cliente recebe esse número e reenvia dali; trecho repetido com os mesmos
  bytes é ignorado, com bytes diferentes é recusado. O Hub recusa lote que passe de `quadro esperado pelo relógio
  do servidor desde o início da luta + 30` (ninguém manda botão do futuro para segurar W.O. ou encher o log).
- **Fim da luta e reconexão**: cada cliente manda `game:fim {matchId, quadro}` quando o `sim` dele termina a partida.
  O Hub entra em `apurando` quando o log **dos dois** assentos cobre o maior quadro de fim recebido (só um avisou:
  espera 5 s e apura com o que tem). A re-simulação decide; se ela disser que a partida não tinha acabado naquele
  quadro, fica sem ranking. O assento é da **pessoa logada** (`userId` + `matchId`), não do socket: socket novo da
  mesma pessoa assume o assento e o antigo é desligado da partida, e aí o reenvio pelo `game:ack` continua dali.
- **Log fora do estado da mesa**: o log de botões não passa pelo `gameSet` nem pelo broadcast da mesa: vai numa
  tabela própria `luta_log(matchId, assento, de, ate, bytes)`, com teto de **14 mil quadros por assento** (melhor de
  3 dá ~10,8 mil mais intros e K.O.), e é apagado quando o ranking fecha (ou 24 h depois, se a partida morreu).
- **Ranking sempre pela re-simulação, fora do Hub**: no fim da luta a mesa entra em `apurando` e o Hub manda o log
  (os botões que **cada assento mandou pelo próprio socket**) ao DO `GolfSim`, que roda o `sim` e devolve vencedor e
  checksum; o Hub não trava esperando (é um `fetch` assíncrono) e só então grava ranking, pódio e rei da mesa por um
  caminho próprio da luta (`lutaApurar`), sem mexer no `gameFinish` síncrono dos outros jogos. Sem resposta em 10 s:
  partida sem ranking. O que os clientes dizem é só conferência. `SIM_VER` do servidor tem que bater com o dos dois.
- **Plateia**: recebe `game:frames` e roda o mesmo `sim`, uns 300 ms atrás. Quem entra no meio recebe o log desde
  o quadro 0 e avança rápido sem desenhar (nada de estado vindo de jogador).
- **Versão**: guarda por jogo, não global: `LUTA_MIN_VER` vale para abrir/sentar/assistir a mesa de luta, e o
  `GAMES_MIN_VER` dos outros jogos não sobe por causa dela. App sem a luta só não vê essa mesa.
- **Limites**: `game:input` com tamanho máximo (~64 bytes), cota própria por socket (fora do `WRITE_COST` geral,
  ~30 mensagens/s) e `matchId` + `seq` obrigatórios; mensagem de outra partida ou fora de ordem é descartada.
- **Medição** (por partida, junto do resultado, para o painel): ping p50/p95 ao Hub, atraso de entrada usado,
  quadros previstos, rollbacks (quantidade, profundidade máxima, tempo máximo de refazer), esperas, dessincronias
  detectadas pelo checksum, tempo de carregamento, motivo de partida sem ranking.
- **Assets**: `scripts/luta-atlas.js` monta 1 atlas WebP por personagem (corte + 75%); tudo vai para o R2 e o app
  baixa na primeira luta e guarda (~5 MB por luta, ~40 MB no total), conferindo hash.

## Decisões e trade-offs
- **2 lutam, o resto assiste, fila com rei da mesa** (dono) — ninguém além de 2 joga ao mesmo tempo.
- **Vale ranking, decidido pela re-simulação do servidor** (dono + revisão) — o servidor guarda e roda o log de toda partida ranqueada.
- **Teclado e joystick desde a 1ª versão** (dono) — Gamepad API e tela de controles mais cedo.
- **Melhor de 3, 60 s por round** (dono) — partida curta (2 a 3 min); quem gosta de luta longa perde.
- **Lançar por etapas, 1ª versão com 2 lutadores** (dono) — a turma joga cedo, com elenco pequeno.
- **Primeiros 2: João Gomes e Chico Science** (dono) — tamanhos parecidos testam pouco as caixas de um grandão; Balestrin/Peter entram na fase 2.
- **Especiais por botão + direção, meia-lua só como atalho** (dono) — menos "jogo de luta raiz".
- **CPU simples na 1ª versão (boneco parado/que defende)** (dono) — CPU que luta de verdade só na fase 4.
- **Assets baixados na 1ª luta e guardados** (dono) — a primeira luta demora uns segundos a mais.
- **Cenário por voto: iguais vão, diferentes ou os dois "aleatório" = sorteio** (dono) — uma tela a mais antes da luta.
- **20 s por tela de escolha; acabou, vale onde o cursor está** (dono) — quem demora pega o que estava marcado.
- **Mesmo boneco nos dois lados, com paleta alternativa por código** (dono) — a cor alternativa pode ficar estranha em algum personagem.
- **Torcida/reações só no polimento** (dono) — a 1ª versão é só assistir.
- **Rollback com os botões passando pelo Hub, sem P2P no MVP** (revisão do Codex) — um pouco mais de atraso que a conexão direta (o botão vai ao servidor e volta), em troca de anti-trapaça, plateia e um transporte só.
- **Sem correção de dessincronia por envio de estado** (revisão) — se o sim divergir (bug), a luta segue torta até o fim e o ranking sai da re-simulação; o log da dessincronia vai para a medição.
- **Canvas 2D, sem WebGL nem engine** (sessão) — se os supers pesarem, migrar o desenho depois.
- **Especiais em 6 moldes** (sessão) — especial que não cabe num molde é simplificado.
- **Efeitos de luz em fundo preto com mistura aditiva** (sessão) — precisam do modo `lighter` no desenho.
- **Variação de som sorteada pelo hash (quadro, evento)** (revisão) — o mesmo evento toca o mesmo som depois de um rollback e na plateia.

## Andamento (11/10 madrugada)
- Fase 0 e fase 1 implementadas e testadas (sem publicar): `sim.js`, `rollback.js` (sessão + espectador + retomada), servidor em `web/src/luta.js` + ganchos em `games.js`, atlas e manifesto (`scripts/luta-atlas.py`, `scripts/luta-subir.js`, rota `/luta/*`), tela no app (`luta/mesa.js` + `renderLutaTile` em `app.js`).
- Testes: `test/luta-sim.js`, `test/luta-rollback.js`, `test/luta-servidor.js` (37), `test/sim-luta.js` (3 apps reais), `test/jogos.js` segue verde.
- Desvios do plano: a escolha e o mapa vivem dentro de `playing` (sub-etapas `boneco`/`mapa`/`carregando`/`luta`/`apurando`) e não em `open`; o `setBackgroundThrottling` não precisou de IPC porque a janela principal já roda com `backgroundThrottling: false` (voz); a revanche começa sozinha 10 s depois do resultado.
- Falta para lançar a fase 1: subir os assets pro R2 (`node scripts/luta-subir.js --remote`), Codex revisar o código, medir o ping p95 ao Hub com o dono, versão 0.2.46.
- Também feito na mesma madrugada (adiantando fases 2-4, sem abrir online): caixas e atlas dos 14, **42 especiais** (moldes: projétil, choque, caixa própria, avanço, super invencível com multi-acerto e troca de cenário, contra-ataque, agarrão, escudo, cura, barra), **CPU** em 3 níveis, **treino na mesa** enquanto espera, **HUD com a arte**, tela de **vitória**, **combo** e **PERFEITO**, **configurações** (volumes e teclas, com aviso de conflito com os atalhos do app), **balanceamento** por torneio da CPU (`scripts/luta-torneio.js`: 44-59%, João x Chico 29 x 31 em 60), teste de **reconexão** pelo log do Hub.
- Decisão pendente do dono: abrir os 14 no online já no lançamento (é só pôr os slugs em `ONLINE` de `elenco.js`) ou manter os 2 pra testar a rede primeiro (como decidido no interrogatório).

## Riscos e perguntas em aberto
- **Onde o Hub mora**: é um DO único (`idFromName('main')`); se ele estiver longe do Brasil, o ping sobe e o
  rollback trabalha mais. A fase 1 mede (p95) antes de liberar para a turma; acima de ~100 ms, a conexão direta
  sobe de prioridade.
- **Determinismo com a voz dividindo a CPU**: synctest desde o 1º dia e as regras acima; a re-simulação no servidor
  protege o ranking, mas uma dessincronia estraga a luta para os dois. A medição conta cada uma.
- **Só 6 quadros por ação**: golpes podem parecer pulados; sem arte de ataque no ar, soco agachado e agarrão comum.
  Hitstop e moldes disfarçam; senão, gerar quadros extras.
- **Balancear 14 personagens** leva tempo de teste com gente jogando.
- **Teclado**: ghosting no modo 2 jogadores e conflito com a tecla de push-to-talk (a tela de controles avisa).
- Em aberto: tamanho real dos atlas (estimado ~25 MB o elenco) só se sabe no primeiro atlas montado.
- Em aberto: efeitos sonoros de golpe/menu e músicas — `scripts/som-gerar.js` existe mas não rodou (o dono barrou
  duas vezes; decidir antes da fase 4). As vozes (gemidos) estão prontas e validadas.

## Revisão do Codex (rodada 1) — o que entrou e o que não
Aceitos: trapaça pelo log do assento 1 e pelo resultado combinado (1, 2, 4), correção por estado vindo de jogador (3),
pacotes perdidos e confirmação ambígua (5, 6: some com o WebSocket), anel pequeno (7), atraso medido uma vez só (8),
transporte dividido e sinalização vazando (9, 10, 11, 12: some sem P2P no MVP), fases da mesa e `gameFinish`/`gameLeft`
(13, 14, 15), versão global (16), `SIM_VER` frouxo (17), regras de determinismo (18), som fora do estado (19), dois
relógios (20), `setBackgroundThrottling` no processo certo (21), plateia com estado de jogador (22), log no estado da
mesa (23), cota e tamanho de mensagem (24, 25), W.O. pelo Hub (26), prazo de carregamento (27), `matchId`/`seq` (28),
teto e retenção do log (29), medição (30), alternativa mais simples (31: adotada).
Rejeitados: nenhum.

**Rodada 2** — aceitos os 6: duas telas de escolha com prazo próprio (1), re-simulação assíncrona no `GolfSim`
com caminho próprio de apuração (2), ack e reenvio idempotente na reconexão (3), teto por assento (4), lote preso
ao relógio do servidor (5), saída antes da luta cancela sem ranking (6).

**Rodada 3 (última)** — aceitos os 2: fim da luta apurado só com o log dos dois cobrindo o quadro de fim (1),
assento preso à pessoa logada e não ao socket (2). Teto de 3 rodadas atingido.

## Fora de escopo
- Mais de 2 lutadores ao mesmo tempo (2x2, times, todos contra todos) e torneio chaveado.
- Conexão direta P2P na fase 1 (só entra se a medição pedir).
- MMR/nível, temporadas, replay salvo para assistir depois.
- Cancelamento de combo, agarrão comum, parry, corrida/dash, ataques agachados próprios.
- Modo história/arcade, falas dos personagens, finalizações.
- Celular e web: só o app Electron.
- Bob Esponja e as variantes transformadas (Prof. Klump, Ken, giz de cera).
- Reações da plateia antes da fase 4.

## Como se prova que ficou pronto
Fase 1 (a que vai para a turma):
- `node test/luta-sim.js`: 10 mil quadros com as mesmas entradas dão o mesmo checksum; synctest (voltar 1 a 8 quadros e refazer) sem divergência; o build do servidor e o do app dão o mesmo `SIM_VER`.
- `node test/luta-rollback.js`: dois clientes ligados por um "Hub" falso com 60 ms ± 20 e um engasgo de 500 ms terminam 3 rounds com estados iguais; refazer 8 quadros < 2 ms.
- `node test/jogos.js` (luta): mesa, fila/rei da mesa, escolha com 20 s, voto de mapa (iguais, diferentes, aleatório), carregamento com prazo, saída antes da luta cancela sem ranking, versão diferente não senta, lote de outro assento/partida/fora de ordem/do futuro é recusado, reenvio depois de reconectar é aceito sem duplicar, W.O. pelo Hub, ranking sai da re-simulação (inclusive quando os dois clientes mentem o vencedor), log apagado no fim.
- `npx electron test/sim-jogos.js` (luta): dois apps reais escolhem João Gomes e Chico, socos roteirizados tiram vida nos dois, um terceiro app assistindo (inclusive entrando no meio) chega ao mesmo checksum; fotos.
- Medição de uma luta real com o dono e um amigo: p95 do ping ao Hub e rollbacks dentro do aceitável; Codex revisa o código antes de publicar.
