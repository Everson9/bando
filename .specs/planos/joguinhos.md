# Joguinhos na call (xadrez, damas, minigolf 3D) + ranking do bando
2026-10-08 · bando · decidido pelo dono (interrogatório plano-sob-fogo)

## Objetivo
Quem está numa call abre uma mesa de jogo (xadrez, damas ou minigolf 3D), os outros da sala
sentam ou ficam assistindo, e a partida roda num quadrado no palco da call enquanto a voz segue.
Cada bando tem um ranking de vitórias por jogo, que o servidor conta sem dar pra forjar.

## Abordagem
- **Servidor (`web/src/worker.js`)**: estado por sala em `kv` `game:<roomId>` (mesmo molde de
  `watch:<roomId>`: só quem está na sala recebe, sala vazia apaga). Eventos `game:get`, `game:open`
  (jogo + opções), `game:sit`, `game:stand`, `game:start`, `game:move`, `game:resign`, `game:close`,
  broadcast `game:update`. Um jogo por sala.
- **Mesa**: quem abre escolhe o jogo e as opções. Xadrez/damas: relógio de 3, 5 ou 10 min por
  jogador, ou sem tempo. Golfe: 3, 6 ou 9 buracos. A mesa tem lugares (2 no xadrez/damas, até 4 no
  golfe), uma lista "assistindo" e uma fila "próximos" pra quem espera a vez. Quem abriu aperta
  Começar.
- **Regras no servidor**: xadrez com `chess.js` (MIT, empacotado pelo wrangler e pelo app). Damas
  com um módulo próprio (regra brasileira: 8x8, captura obrigatória, dama voa) em
  `app/renderer/games/damas.js`, importado pelos dois lados. O servidor valida cada lance e decide
  xeque-mate, empate, tempo e desistência. O relógio é do servidor (`turnStartedAt` + tempo
  restante), igual ao Assistir junto.
- **Minigolf 3D**: three.js vendorizado em `app/renderer/vendor/three.module.min.js` (~700 KB, sem
  CDN). A física é **nossa e determinística** (bola esfera contra caixas, rampas, cilindros e peças
  que giram por tempo fixo, passo fixo de 1/120 s, sem aleatório) em `app/renderer/games/golf-sim.js`,
  importada pelo app e pelo worker. Quem taca manda só `{ângulo, força}`. O servidor roda a mesma
  simulação, grava onde a bola parou e repassa o lance. Cada PC anima o mesmo trajeto. As pistas
  são dados (`golf-course.js`): 9 buracos em estilo cartoon (blocos, rampas, moinho, looping), com
  limite de 8 tacadas por buraco. Vence quem fizer menos tacadas no total.
- **App (`app/renderer/app.js` + `games/*.js`)**: botão de controle novo na call ("Jogos"), modal
  pra abrir a mesa, tile `game` no palco ao lado do `watch` (vídeo e jogo podem estar no palco
  juntos, e o clique escolhe qual fica grande). Xadrez e damas em DOM/SVG; golfe num `<canvas>`
  com three.js, que só carrega quando uma partida de golfe abre.
- **Ranking**: `kv` `rank:<guildId>` = `{ chess|damas|golf: { userId: { w, p } } }`, gravado pelo
  servidor no fim da partida. Só em sala de bando. Na call privada (DM) dá pra jogar, mas não conta.
  Item "Ranking" na coluna do bando, abaixo dos canais, abre uma tela com abas Xadrez / Damas /
  Golfe (vitórias e partidas). No fim da partida, o quadrado mostra o placar rápido.

## Decisões e trade-offs
- **Quadrado no palco da call** — o jogo divide espaço com as câmeras e o vídeo. Em tela pequena
  fica apertado, e tem tela cheia pra isso.
- **Um jogo por sala** — dois grupos querendo jogos diferentes precisam de salas diferentes.
- **Mesa aberta, sem desafio direto** — não dá pra chamar alguém específico pelo menu. Quem quer
  jogar com alguém pede na voz.
- **Vídeo e jogo juntos no palco** — palco mais cheio, e quem joga pode ficar com o vídeo pequeno.
- **Relógio escolhido na mesa (3/5/10/sem tempo)** — sem tempo, a partida pode travar com alguém
  AFK. Sair da call conta como desistência.
- **Golfe 3D** — fica bonito, mas custa ~3x o trabalho do 2D, three.js aumenta o instalador em
  ~0,7 MB, a GPU trabalha durante a partida (pode competir com o jogo do dono) e PC fraco pode
  rodar mal.
- **Golfe um de cada vez** — partida de 4 pessoas é mais lenta. Em troca, nada diverge entre os
  PCs.
- **Física própria em vez de cannon-es/rapier** — só esfera contra formas simples, nada de rolar
  sobre malha qualquer. As pistas ficam limitadas a peças que a física conhece.
- **Servidor confere tudo** — o servidor é um DO único, e cada tacada roda a simulação lá (estimado
  em poucos ms). Isso ocupa a mesma fila de mensagens da voz/sinalização.
- **Ranking de vitórias, por bando** — não pesa a força de quem perdeu (sem ELO), e quem joga mais
  sobe mais.
- **Sem bot** — quem está sozinho só pode treinar golfe, e o treino não conta no ranking.

## Riscos e perguntas em aberto
- Determinismo da física entre o V8 do Electron e o do worker: as mesmas operações em `float64`
  dão o mesmo resultado, mas `Math.sin/cos` podem diferir no último bit entre versões de V8. Pra
  evitar isso, só se usa `Math.sqrt` e aritmética no loop, e as peças que giram usam tabela
  pré-calculada. O app sempre ajusta a bola pra posição final que o servidor manda, então uma
  divergência só aparece como um pulinho.
- Custo de CPU no DO: medir uma tacada de 10 s simulados no `wrangler dev`. Se passar de ~20 ms,
  limitar passos/peças ou mover o golfe pra um DO próprio.
- GPU: medir o three.js com o jogo do dono aberto. Golfe ocioso (esperando a vez) cai pra 30 fps,
  e o quadrado fora de foco para de desenhar.
- Mac continua na 0.2.32 enquanto o Actions estiver sem minutos, e app velho não vê jogo. O
  servidor manda `game:update` só pra quem anuncia suporte (versão >= a que lança).
- Damas brasileiras vs. internacionais/americanas: assumido regra brasileira (8x8, dama voa,
  captura obrigatória pelo maior número). Confirmar com a turma.
- Pistas 3D desenhadas por código: a qualidade visual depende de iteração com print. Precisa de
  rodadas de "tá feio" do dono.

## Fora de escopo
- FPS / tiro (nem 3D, nem arena 2D) — outro plano, se a turma ainda quiser depois do golfe.
- Sinuca — vem num lote seguinte, reaproveitando a física do golfe.
- Bot / jogar contra o computador.
- Desafio direto pelo menu da pessoa.
- Mais de um jogo por sala.
- ELO / ranking geral do app / temporadas / reset de ranking.
- Golfe com todos tacando ao mesmo tempo; editor de pista; mais de um percurso.
- Chat ou reações dentro do jogo (a voz e o chat da sala já existem).
- Versão Mac nova (depende dos minutos do Actions).

## Como se prova que ficou pronto
- `node test/jogos.js` (servidor, wrangler dev): abrir/sentar/começar/fila; lance ilegal recusado
  no xadrez e nas damas; xeque-mate, tempo esgotado e desistência dão vitória certa; quem sai da
  call perde; o golfe só aceita a posição que o servidor simulou; o ranking soma só em sala de
  bando; quem não está na sala não recebe nada.
- `test/golf-sim.js`: a mesma tacada dá exatamente o mesmo resultado em Node e no Electron (100
  tacadas aleatórias com semente, comparação bit a bit), e as 9 pistas têm uma tacada possível.
- `npx electron test/sim-jogos.js` (dois apps reais): xadrez de ponta a ponta (mate do pastor),
  damas com captura, golfe de 3 buracos com print de cada pista, vídeo + jogo juntos no palco,
  ranking aparecendo.
- CPU de uma tacada no DO medida (< 20 ms) e fps do golfe medido num PC com jogo aberto.
- O dono olha os prints das pistas e do tabuleiro, e só lança com o "tá bom" dele.
