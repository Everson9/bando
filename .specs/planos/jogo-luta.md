# Jogo de luta (Pancadaria do Bando)
2026-10-10 · bando · decidido pelo dono (13 perguntas no interrogatório) + sessão (parte técnica)

Detalhe técnico completo (frame data, caixas, pacotes, testes, controles, assets): `jogo-luta-detalhes.md`.
Quando os dois discordarem, vale este arquivo.

## Objetivo
Um quinto jogo na mesa da call: luta 2D 1x1 vista de lado, com os 14 lutadores já desenhados. Dois
amigos da call lutam online sem travar, o resto assiste ao vivo e entra na fila; quem vence fica na mesa.
Vale ranking. Também dá para treinar sozinho contra um boneco e jogar 2 no mesmo PC.

## Abordagem
- **Motor nosso, sem engine pronta**, em `app/renderer/games/luta/`: `sim.js` (simulação determinística a
  60 quadros/s, estado só de números inteiros, `step(estado, botõesP1, botõesP2)`), `golpes.js` (frame
  data), `dados/<slug>.json` (caixas de acerto por quadro, primeiro rascunho por `scripts/luta-caixas.js`
  lendo a silhueta, ajuste fino num editor do modo treino), `entrada.js` (teclado + joystick), `view.js`
  (Canvas 2D, 1280x720 interno), `ia.js`, `assets.js`.
- **Rede por rollback** (`rollback.js` + `canal.js`): os dois PCs rodam a mesma simulação e trocam só os
  botões por um **RTCDataChannel novo, só dos dois lutadores**, separado da voz (vale em malha ou SFU).
  Atraso de 1 a 3 quadros pelo ping, volta até 8 quadros. Sem conexão direta em 5 s: botões pelo WebSocket
  do Hub (atraso 4 a 6 quadros, aviso na tela).
- **Servidor** (`web/src/games.js`): jogo `luta` com 2 assentos, fila e rei da mesa; fases lobby → escolha
  (boneco e voto de mapa) → carregando → lutando → resultado; eventos `game:signal` (sinalização P2P só
  entre os dois), `game:input` (plano B), `game:frames` (botões confirmados, a cada 100 ms, para quem
  assiste e para o log). Ranking: os dois mandam vencedor + checksum; divergiu, o servidor re-simula o log.
  Versão própria `LUTA_MIN_VER` + `SIM_VER` igual nos dois (não mexe no `GAMES_MIN_VER` dos outros jogos).
- **Assets**: `scripts/luta-atlas.js` monta 1 atlas WebP por personagem (corte + 75%); tudo vai para o R2
  e o app baixa na primeira luta e guarda (~5 MB por luta, ~40 MB no total). Mapeamento arte → estado
  na tabela de `jogo-luta-detalhes.md`.

## Decisões e trade-offs
- **2 lutam, o resto assiste, fila com rei da mesa** (dono) — ninguém além de 2 joga ao mesmo tempo.
- **Vale ranking, conferido pelo log no servidor** (dono) — mais código no servidor (guardar log, re-simular).
- **Teclado e joystick desde a 1ª versão** (dono) — Gamepad API e tela de controles mais cedo.
- **Melhor de 3, 60 s por round** (dono) — partida curta (2 a 3 min); quem gosta de luta longa perde.
- **Lançar por etapas, 1ª versão com 2 lutadores** (dono) — a turma joga cedo, mas com elenco pequeno.
- **Primeiros 2: João Gomes e Chico Science** (dono) — dois de tamanho parecido testam menos a variedade
  de caixas que um grande x pequeno; o Balestrin/Peter entram na fase 2.
- **Especiais por botão + direção, meia-lua só como atalho** (dono) — menos "jogo de luta raiz".
- **CPU simples na 1ª versão (boneco parado/que defende)** (dono) — CPU que luta de verdade só na fase 4.
- **Assets baixados na 1ª luta e guardados** (dono) — a primeira luta demora uns segundos a mais.
- **Cenário por voto: os dois votam num mapa ou em "aleatório"; votos iguais vão, diferentes ou os dois
  aleatório = sorteio** (dono) — uma tela a mais antes da luta.
- **20 s por tela de escolha; acabou, vale onde o cursor está** (dono) — quem demora pega o que estava marcado.
- **Mesmo boneco nos dois lados, com paleta de cor alternativa feita por código** (dono) — a cor alternativa
  pode ficar estranha em algum personagem (ajustar por personagem).
- **Torcida/reações de quem assiste só no polimento** (dono) — a 1ª versão é só assistir.
- **Rollback P2P em vez de servidor autoritativo** (sessão) — determinismo vira obrigação: qualquer valor fora
  do estado quebra a sincronia.
- **Canvas 2D, sem WebGL nem engine** (sessão) — se os supers com muitas partículas pesarem, migrar o desenho depois.
- **Especiais em 6 moldes (projétil, investida, agarrão, fortalecer/curar, contra-ataque, invocação/área)**
  (sessão) — especial que não cabe num molde é simplificado.
- **Efeitos de luz em fundo preto com mistura aditiva** (sessão) — precisam do modo `lighter` no desenho.

## Riscos e perguntas em aberto
- **Determinismo + rollback com a voz dividindo a CPU** (o maior): synctest desde o 1º dia, estado só de
  inteiros, recuperação por envio de estado inteiro em dessincronia; 3 dessincronias = partida sem ranking.
- **Conexão direta não abrir** em alguma rede da turma: plano B pelo WebSocket com atraso maior; medir com
  os amigos de verdade na fase 1.
- **Só 6 quadros por ação**: golpes podem parecer pulados; sem arte de ataque no ar, soco agachado e agarrão
  comum. Hitstop e moldes disfarçam; senão, gerar quadros extras.
- **Balancear 14 personagens** leva tempo de teste com gente jogando.
- **Teclado**: ghosting no modo 2 jogadores e conflito com a tecla de push-to-talk (a tela de controles avisa).
- **Limitador de escrita do Hub** (`WRITE_COST` em `web/src/worker.js`): `game:frames` e o plano B precisam de
  cota própria ou pacotes agrupados.
- Em aberto: tamanho real dos atlas (estimado ~25 MB o elenco) só se sabe no primeiro atlas montado.
- Em aberto: retrato do Peter Griffin barrado pela segurança do gerador na 1ª tentativa (o lote tenta de novo).
- Em aberto: efeitos sonoros de golpe/menu e as músicas — `scripts/som-gerar.js` existe mas não rodou
  (dono barrou duas vezes; decidir antes da fase 4). As vozes (gemidos) estão prontas e validadas.

## Fora de escopo
- Mais de 2 lutadores ao mesmo tempo (2x2, times, todos contra todos) e torneio chaveado.
- MMR/nível, temporadas, replay salvo para assistir depois.
- Cancelamento de combo, agarrão comum, parry, corrida/dash, ataques agachados próprios.
- Modo história/arcade, falas dos personagens, finalizações.
- Celular e web: só o app Electron.
- Bob Esponja e as variantes transformadas (Prof. Klump, Ken, giz de cera).
- Reações da plateia antes da fase 4.

## Como se prova que ficou pronto
Fase 1 (a que vai para a turma):
- `node test/luta-sim.js`: 10 mil quadros com as mesmas entradas dão o mesmo checksum; synctest (voltar 1 a 8 quadros e refazer) sem divergência.
- `node test/luta-rollback.js`: dois PCs simulados com 60 ms ± 20, 5% de perda e um apagão de 500 ms terminam 3 rounds com estados iguais; refazer 8 quadros < 2 ms.
- `node test/jogos.js` (luta): mesa, fila/rei da mesa, escolha com 20 s, voto de mapa (iguais, diferentes, aleatório), versão diferente não senta, resultado conta no ranking, divergente é re-simulado.
- `npx electron test/sim-jogos.js` (luta): dois apps reais escolhem João Gomes e Chico, o DataChannel abre, socos roteirizados tiram vida nos dois, um terceiro app assistindo chega ao mesmo checksum; fotos.
- Luta real com o dono e um amigo na call, sem travada perceptível; Codex revisa antes de publicar.
