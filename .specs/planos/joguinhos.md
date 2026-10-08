# Joguinhos na call (xadrez, damas, minigolf 3D) + ranking do bando
2026-10-08 · bando · decidido pelo dono (interrogatório plano-sob-fogo) · Codex r1 incorporada

## Objetivo
Quem está numa call abre uma mesa de jogo (xadrez, damas ou minigolf 3D), os outros da sala
sentam ou ficam assistindo, e a partida roda num quadrado no palco da call enquanto a voz segue.
Cada bando tem um ranking de vitórias por jogo, que o servidor conta sem dar pra forjar.

## Abordagem
- **Servidor (`web/src/worker.js`)**: estado por sala em `kv` `game:<roomId>` (mesmo molde de
  `watch:<roomId>`: só quem está na sala recebe, sala vazia apaga). Eventos `game:get`, `game:open`
  (jogo + opções), `game:sit`, `game:stand`, `game:start`, `game:move`, `game:resign`,
  `game:draw` (propor/aceitar empate), `game:close`, broadcast `game:update`. Um jogo por sala.
  - **Fila serial por sala `withGame(roomId)`** (molde do `withMusic`): **toda** mutação da mesa
    passa por ela, não só os `game:*`: alarme, `leftVoice`, `closeVoiceRoom` e a volta do
    `GolfSim`. A mesa tem um número de revisão, e quem grava confere `matchId` + revisão; se
    mudou no caminho, descarta. Partida encerrada nunca ressuscita.
  - **Freio**: todos os `game:*` de escrita entram no `WRITE_COST`. Payload limitado (lance de
    xadrez/damas <= 16 chars, tacada = dois números com faixa). Só quem está na vez pode mandar
    `game:move`, uma vez por vez.
  - **Versão**: cada `game:*` é recusado se o socket tiver `att.ver` abaixo da versão que lança os
    jogos (cliente velho ou artesanal), não só filtrado no broadcast.
  - **Relógio durável**: o DO não usa `alarm` hoje. O alarme fica marcado no menor prazo pendente
    entre as mesas (fim do tempo, fim da janela de reconexão, W.O. por AFK). Ao disparar, varre as
    mesas vencidas e fecha cada uma com resultado. Todo `game:get`/`game:move` também confere o
    prazo antes de agir.
  - **Partida com identidade**: cada partida tem `matchId` e um marcador `settled`. Fechar a
    partida (mate, tempo, W.O., desistência, alarme) e somar no `rank:` acontece num único
    `transactionSync` que só roda se `settled` ainda for falso. Assim nada conta duas vezes, e
    resultado nunca fica gravado sem ranking.
  - **Cadeira presa ao socket**: o lugar guarda `userId` + `socketId` controlador, e só esse
    socket joga. O `voice:join` já expulsa outro socket da mesma conta, então segundo PC jogando
    junto não existe: o PC novo que entra na call herda a cadeira e o antigo sai (como a voz já
    faz hoje). Na reconexão, a cadeira passa pro socket novo da mesma pessoa.
  - **Saída voluntária ≠ queda**: hoje o `voice:join` noutra sala chama `leftVoice` sem motivo,
    que cai no padrão `drop`. Passa a chamar com motivo `switch` (e `voice:leave` com `leave`), e
    só `drop` abre a janela de reconexão. Troca ou saída de propósito = desistência na hora.
  - **Limpeza**: `closeVoiceRoom` apaga `game:`. Sala esvaziada só apaga a mesa **depois que as
    reservas de reconexão (60 s) vencerem**: se todo mundo cair junto, a mesa espera. Apagar bando apaga
    `rank:<guildId>`. Apagar conta tira a pessoa de lugar/fila/assistindo e do ranking.
- **Mesa**: quem abre escolhe o jogo e as opções. Xadrez/damas: relógio de 3, 5 ou 10 min por
  jogador, ou sem tempo. Golfe: 3, 6 ou 9 buracos. A mesa tem lugares (2 no xadrez/damas, até 4 no
  golfe), uma lista "assistindo" e uma fila "próximos" pra quem espera a vez. Quem abriu aperta
  Começar.
- **Regras no servidor**: xadrez com `chess.js` (BSD-2), **vendorizado como um arquivo ESM** em
  `app/renderer/vendor/chess.js` (com o cabeçalho de licença), importado pelo app por caminho
  relativo e pelo worker por import (`../../app/renderer/vendor/chess.js`, empacotado pelo
  wrangler). Damas com um módulo próprio (regra brasileira: 8x8, captura obrigatória pelo maior
  número, dama voa) em `app/renderer/games/damas.js`, importado pelos dois lados do mesmo jeito.
  O servidor valida cada lance e decide mate, empate, tempo e desistência. O relógio é do servidor
  (`turnStartedAt` + tempo restante).
- **Minigolf 3D**: three.js vendorizado em `app/renderer/vendor/three.module.min.js` (~700 KB, sem
  CDN, licença MIT junto). A **física roda só no servidor**, numa **classe de DO separada
  `GolfSim`** (migration `v2`, uma instância por sala, `idFromName(roomId)`): o DO principal chama
  com `fetch` e espera de forma assíncrona. A simulação não bloqueia a voz/sinalização de ninguém.
  - Física própria em `web/src/golf-sim.js`: bola contra planos, caixas, rampas retas e caixas
    que giram por tempo (moinho), passo fixo de 1/120 s, teto de 15 s simulados.
  - O `GolfSim` é **sem estado**: cada chamada leva pista, buraco, posição da bola, `matchId` e
    `shotSeq`. O DO principal só aplica a resposta se `matchId` e `shotSeq` ainda baterem com a
    mesa (tacada atrasada de partida fechada é jogada fora).
  - Quem taca manda só `{ângulo, força}`. O `GolfSim` devolve a **trajetória com autoridade**
    (posição a 30 Hz, quantizada em mm, e eventos de batida/buraco). O DO principal grava o
    resultado e repassa a trajetória pra sala, e **todo PC, inclusive o de quem tacou, anima
    exatamente essa trajetória**. Não existe física no app, então não há o que divergir. A mira
    no app é só uma seta de direção e força.
  - Pistas são dados (`web/src/golf-course.js`, servido também pro app): 9 buracos cartoon com
    blocos, rampas, moinho, túnel reto e paredes em ângulo. **Sem looping** (precisaria de colisão
    em superfície curva). Limite de 8 tacadas por buraco. Vence quem fizer menos tacadas no total.
- **App (`app/renderer/app.js` + `app/renderer/games/*.js`)**: botão de controle novo na call
  ("Jogos"), modal pra abrir a mesa, tile `game` no palco ao lado do `watch` (vídeo e jogo podem
  estar no palco juntos, e o clique escolhe qual fica grande). O palco força 16:9 em todo tile:
  o tabuleiro (quadrado) fica à esquerda, em `aspect-ratio: 1` na altura toda, e a coluna da
  direita mostra jogadores, relógio, fila e assistindo. Nada deforma, nem em foco/tela cheia.
  Xadrez e damas em DOM/SVG; golfe
  num `<canvas>` com three.js, que só carrega quando uma partida de golfe abre.
- **Ciclo da mesa** (casos fechados):
  - Criador sai antes de começar: a mesa passa pro próximo sentado. Sem ninguém sentado, fecha.
  - Fim de xadrez/damas: o vencedor fica sentado e o primeiro da fila "próximos" entra no lugar
    de quem perdeu (rei da mesa). Num empate os dois saem e entram os dois primeiros da fila. Golfe:
    todo mundo continua e a fila ocupa os lugares vagos.
  - Empate no xadrez: afogamento, 3 repetições, 50 lances, material insuficiente ou acordo
    (`game:draw`). Nas damas: acordo ou 20 lances só de damas sem captura. Empate conta partida e
    não conta vitória. Empate no golfe (menor total igual): vitória pra todos os empatados.
  - Sem relógio, vez parada por 3 min: o adversário ganha o botão "Ganhar por W.O.".
  - Queda de rede/suspensão: **janela de reconexão de 60 s** pela identidade da partida (userId,
    não socket). O relógio continua correndo. Volta na mesma sala dentro de 60 s e segue jogando.
    Sair da sala de propósito ou trocar de sala = desistência na hora.
  - Golfe com saída no meio: a pessoa sai da partida (sem vitória) e o resto continua. Se sobrar 1
    numa partida que começou com 2+, ele ganha.
  - Moderador (ou quem abriu) fecha a mesa: antes de começar, sem efeito. No meio, a partida acaba
    **sem resultado** pra ninguém.
- **Ranking**: `kv` `rank:<guildId>` = `{ chess|damas|golf: { userId: { w, p } } }`, gravado pelo
  servidor no fim da partida. Só em sala de bando. Na call privada (DM) dá pra jogar, mas não conta.
  Item "Ranking" na coluna do bando, abaixo dos canais, abre uma tela com abas Xadrez / Damas /
  Golfe (vitórias e partidas). No fim da partida, o quadrado mostra o placar rápido.
- **Observabilidade**: cada partida fechada vira uma linha no log do DO (jogo, duração, como
  acabou: mate/tempo/W.O./desistência/queda/fechada), e cada recusa de `game:*` registra o motivo.
  O `GolfSim` mede o ms de cada tacada. O `/painel` ganha os contadores partidas hoje, mesas
  abertas agora, ms médio/máx da tacada e recusas. Uma mesa presa (sem lance e sem prazo há 30
  min) é fechada sem resultado e contada.

## Decisões e trade-offs
- **Quadrado no palco da call** — o jogo divide espaço com as câmeras e o vídeo. Em tela pequena
  fica apertado, e tem tela cheia pra isso.
- **Um jogo por sala** — dois grupos querendo jogos diferentes precisam de salas diferentes.
- **Mesa aberta, sem desafio direto** — não dá pra chamar alguém específico pelo menu. Quem quer
  jogar com alguém pede na voz.
- **Vídeo e jogo juntos no palco** — palco mais cheio, e quem joga pode ficar com o vídeo pequeno.
- **Relógio escolhido na mesa (3/5/10/sem tempo)** — sem tempo, só o W.O. de 3 min destrava
  alguém AFK.
- **Golfe 3D** — fica bonito, mas custa ~3x o trabalho do 2D, three.js aumenta o instalador em
  ~0,7 MB, a GPU trabalha durante a partida (pode competir com o jogo do dono) e PC fraco pode
  rodar mal.
- **Golfe um de cada vez** — partida de 4 pessoas é mais lenta. Em troca, nada diverge entre os
  PCs.
- **Física própria, só no servidor** — sem looping nem superfícies curvas. A bola de quem tacou só
  começa a andar quando a trajetória volta do servidor (~100-300 ms; a animação do taco cobre).
- **DO `GolfSim` separado** — mais uma classe e uma migration, e uma chamada a mais por tacada. Em
  troca, a simulação não trava a voz do app inteiro.
- **Servidor confere tudo** — ninguém forja vitória, mas toda regra (xadrez, damas, golfe) tem que
  rodar no worker.
- **Rei da mesa no xadrez/damas** — quem ganha muito joga muito. Quem perde volta pro fim da fila.
- **Reconexão de 60 s** — quem caiu de verdade trava a partida por até 1 min antes de perder.
- **Ranking de vitórias, por bando** — não pesa a força de quem perdeu (sem ELO), e quem joga mais
  sobe mais.
- **Sem bot** — quem está sozinho só pode treinar golfe, e o treino não conta no ranking.

## Riscos e perguntas em aberto
- Custo de CPU do `GolfSim` por tacada: medir no `wrangler dev`. O limite de CPU por requisição
  do plano atual do Workers **precisa ser conferido** antes de codar o golfe. Se não couber,
  cortar passos (60 Hz) ou subir de plano (vira item de investimento).
- Tamanho da trajetória: 15 s a 30 Hz com 3 coordenadas em mm dá ~450 pontos, ~5 KB em JSON. Se
  doer, manda em delta/inteiros. Medir.
- GPU: medir o three.js com o jogo do dono aberto. Golfe ocioso (esperando a vez) cai pra 30 fps,
  e o quadrado fora de foco para de desenhar.
- Mac continua na 0.2.32 enquanto o Actions estiver sem minutos, e app velho não vê jogo. Quem
  está na call com app velho vê a sala sem o quadrado, e o servidor recusa `game:*` dele.
- Damas brasileiras vs. internacionais/americanas: assumido regra brasileira. Confirmar com a turma.
- Pistas 3D desenhadas por código: a qualidade visual depende de iteração com print. Precisa de
  rodadas de "tá feio" do dono.
- Codex r3 (3 achados, última rodada) incorporada: tudo que mexe na mesa entra na fila com
  revisão, sem segundo PC espectador (a voz já é um socket por conta), troca de sala com motivo
  `switch`.
- Codex r2 (5 achados) incorporada: sala vazia espera a reconexão, cadeira presa ao socket,
  `matchId`/`settled` com transação única, `GolfSim` sem estado validando `matchId`/`shotSeq`,
  tabuleiro dentro do tile 16:9.
- Codex r1 (12 achados) incorporada inteira: fila serial, freio, alarme, DO separado, sem looping,
  trajetória com autoridade, reconexão, limpeza, ciclo da mesa, vendorização, versão,
  observabilidade.

## Fora de escopo
- FPS / tiro (nem 3D, nem arena 2D) — outro plano, se a turma ainda quiser depois do golfe.
- Sinuca — vem num lote seguinte, reaproveitando a física do golfe.
- Bot / jogar contra o computador.
- Desafio direto pelo menu da pessoa.
- Mais de um jogo por sala.
- ELO / ranking geral do app / temporadas / reset de ranking.
- Golfe com todos tacando ao mesmo tempo; looping/superfícies curvas; editor de pista; mais de um
  percurso.
- Chat ou reações dentro do jogo (a voz e o chat da sala já existem).
- Versão Mac nova (depende dos minutos do Actions).

## Como se prova que ficou pronto
- `node test/jogos.js` (servidor, wrangler dev):
  - abrir, sentar, começar, fila e rei da mesa;
  - lance ilegal recusado no xadrez e nas damas;
  - mate, tempo esgotado, W.O., empate e desistência dão o resultado certo;
  - golfe só aceita a trajetória do `GolfSim`;
  - ranking soma só em sala de bando, e quem não está na sala não recebe nada;
  - lances simultâneos passam pela fila serial;
  - o alarme fecha a partida por tempo com todo mundo parado;
  - queda de 30 s volta e segue; queda de 70 s perde; todo mundo cai junto e a mesa espera;
  - PC novo da mesma conta herda a cadeira; trocar de sala = desistência na hora (não abre
    reconexão); alarme e lance no mesmo instante não ressuscitam a partida; resultado nunca conta duas vezes (alarme + lance final
    juntos); tacada atrasada de partida fechada é ignorada;
  - cliente velho é recusado e mesa presa é fechada;
  - apagar bando/conta limpa o ranking.
- `node test/golf-sim.js`: as 9 pistas têm sequência de tacadas que termina no buraco; tacada de
  força máxima nunca atravessa parede (1000 tacadas aleatórias com semente); a trajetória cabe no
  tamanho e no ms medidos.
- `npx electron test/sim-jogos.js` (dois apps reais): xadrez de ponta a ponta (mate do pastor),
  damas com captura, golfe de 3 buracos com print de cada pista, vídeo + jogo juntos no palco,
  ranking aparecendo.
- CPU de uma tacada no `GolfSim` medida contra o limite do plano, e fps do golfe medido num PC
  com jogo aberto.
- O dono olha os prints das pistas e do tabuleiro, e só lança com o "tá bom" dele.
