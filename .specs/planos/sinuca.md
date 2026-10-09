# Sinuca na call (Bola 8, Sinuquinha, Mata-mata)
2026-10-09 · bando · decidido pelo dono (interrogatório plano-sob-fogo; "toma as decisões recomendadas") · Codex r1 incorporada

## Objetivo
Um quarto jogo na mesa da call: sinuca em 3D com taco de verdade e física fiel (força, colisões,
tabela, caçapas), em três modos — Bola 8, Sinuquinha (bola da vez) e Mata-mata — com o mesmo
esquema de mesa, fila, pódio e ranking que os outros jogos já têm.

## Abordagem
- **Mesma infraestrutura dos joguinhos** (`web/src/games.js`): `game: 'pool'` com opção `mode`
  (`eight` | `rotation` | `killer`); fila serial, alarme, reconexão, sair/esconder/fechar, pódio,
  "Jogar de novo", ranking. Jogadores: Bola 8 e Sinuquinha 2; Mata-mata 2 a 5.
- **Física compartilhada** `app/renderer/games/pool-sim.js` + mesa `pool-table.js` (dados): mesa
  2,54 x 1,27 m de área de jogo, bolas de 57 mm, 6 caçapas (cantos com boca de 11 cm, meio com 12 cm),
  tabelas como segmentos com as bocas (quinas) em ângulo.
  - **Solver determinístico**: passo base 1/240 s com sub-passos adaptativos — a bola mais rápida
    anda no máximo 5 mm por sub-passo (sem tunelamento, nem entre duas bolas vindo de frente).
    Em cada sub-passo: move, resolve bola-bola em **ordem fixa de índice** (i<j), 2 iterações, com
    impulso elástico (restituição 0,95) e **correção de sobreposição** meio a meio; depois tabela
    (restituição 0,75) e bocas. Nada depende de relógio nem de aleatório.
  - Atrito em duas fases por bola: **desliza** (0,2 g) até a velocidade de rolamento casar, depois
    **rola** (0,012 g); choque bola-bola zera o rolamento da bola acertada (ela sai deslizando) e a
    branca guarda o seu (o "segue" natural). Parou abaixo de 5 mm/s: para.
  - Caçapa: centro da bola dentro do raio de captura da boca com velocidade < 3 m/s cai; mais rápida
    bate na quina (som) e volta.
  - Teto: 15 s simulados; para antes quando todas param. Alvo de CPU: pior quebra < 25 ms no DO.
  - Força: puxar o taco 40% da altura da tela = tacada cheia (7 m/s na branca); velocidade
    proporcional ao arrasto (distância cresce com o quadrado → tacadas leves com controle fino).
- **Autoridade e reconciliação** (como o golfe): o PC de quem taca simula na hora a partir do estado
  do servidor (posições **quantizadas em 0,1 mm**, gravadas assim no servidor) — mesmo código, mesma
  entrada, mesmo resultado. O servidor recalcula no DO `GolfSim` (que passa a simular os dois jogos)
  e manda a **trajetória**: só as bolas que se mexem, 15 quadros/s, mm inteiros, mais eventos
  (bola-bola, tabela, caçapa) com o quadro. Se a trajetória do servidor diferir da local, ela
  substitui a partir do quadro atual (sem repetir sons já tocados). Placar, falta e vez só mudam com
  o estado do servidor.
- **Taco 3D**: atrás da branca, recua enquanto puxa e avança batendo ao soltar (som). Linha-guia
  curta da direção da branca.
- **Bola na mão** (depois de falta): modo próprio com **câmera de cima**; arrasta a branca (fantasma
  vermelho onde não pode: em cima de bola, fora da área); solta pra fixar e entra na mira. A posição
  vai **junto com a tacada** e o servidor valida: números finitos, dentro da área jogável (a 1 raio
  das tabelas), fora das bocas, sem encostar em nenhuma bola (folga 1 mm); senão recusa.
- **Turno**: 45 s contando o posicionamento e a mira. Venceu sem tacar = falta (passa a vez; Bola 8 e
  Sinuquinha dão bola na mão). Tacada só vale com `matchId` + `shotSeq` + dentro do prazo.
- **Regras (de bar)** — falta geral: branca encaçapada; não tocar bola nenhuma; primeira bola
  tocada errada. Depois de falta, o outro tem bola na mão.
  - **Bola 8**:
    - Quebra: o primeiro a jogar quebra. 8 na quebra sem falta = vence; 8 na quebra com falta = perde.
    - Mesa aberta até o primeiro encaçapamento legal depois da quebra: o grupo é o da **primeira bola
      encaçapada** nessa tacada (pela ordem de queda); o outro fica com o outro grupo. Com mesa aberta
      a 8 não pode ser a primeira tocada (falta).
    - Bolas encaçapadas ficam fora, sempre (contam pro dono do grupo, mesmo em falta ou do adversário).
    - Continua jogando se encaçapou **alguma bola do próprio grupo** sem falta.
    - A 8: só depois de limpar o próprio grupo (em tacada anterior). 8 encaçapada antes da hora, junto
      com a última bola do grupo, ou com falta = **perde**. 8 legal = **vence**.
  - **Sinuquinha**: bolas 1 a 7. A primeira tocada tem que ser a de **menor número na mesa** (bola da
    vez, tirada no começo da tacada).
    - Tacada legal: todas as bolas encaçapadas pontuam pro jogador (valor = número); continua se
      encaçapou alguma.
    - Falta: o adversário ganha os pontos da bola da vez; as bolas encaçapadas na falta **voltam** à
      mesa (ponto do pé, ou o lugar livre mais perto na linha) e não pontuam.
    - Fim: sem bolas na mesa. Mais pontos vence; empate = empate (conta partida, não vitória).
  - **Mata-mata**: cada jogador tem uma bola da cor dele (até 5) e **3 vidas**; não há branca.
    - Na sua vez você taca a sua bola. Tem que tocar a bola de outro jogador primeiro; não tocar
      ninguém = perde 1 vida.
    - Cada bola encaçapada = 1 vida a menos pro dono (a sua também, mesmo que tenha derrubado outras;
      várias vidas podem cair numa tacada). Bola encaçapada de quem ainda tem vida volta no ponto de
      saída dele (ou o lugar livre mais perto).
    - Continua jogando se derrubou bola de outro sem perder vida. Sem vida = sai (a bola some ao fim
      da tacada). O último vivo vence; todos caindo na mesma tacada = empate entre eles.
- **App**: `app/renderer/games/pool-view.js` (three.js, estilo do golfe), placar lateral por modo
  (grupos e bolas restantes na Bola 8, pontos e bola da vez na Sinuquinha, vidas no Mata-mata), sons
  de batida, tabela, caçapa e taco; avisos na tela ("Sua vez", "Falta: bola na mão", "Lisas").
- **Ranking**: aba **Sinuca** somando os três modos, e entra no Geral. Mata-mata com 3+: só o último
  vivo vence; os outros contam partida.

## Decisões e trade-offs
- **3D com taco** — mais bonito e fiel; pesa mais que o golfe (16 bolas na quebra).
- **Física fiel sem efeito escolhido** — deslizar/rolar e colisões reais; sem puxar/seguir manual.
- **Solver de sub-passos + ordem fixa** em vez de física por evento exato — mais simples e
  determinístico; custa CPU na quebra (medido, teto de 15 s).
- **Regra de bar, com os casos de borda fechados acima** — a oficial fica de fora.
- **Trajetória enxuta (só bolas em movimento, 15 quadros/s)** — animação a 15 quadros, interpolada.
- **Uma aba de ranking pra sinuca**; **Mata-mata com 3 vidas** (partida de 5 pode ser longa).
- **Mesmo DO de física do golfe** — as duas físicas dividem a fila desse DO.

## Riscos e perguntas em aberto
- CPU da quebra no DO e tamanho da trajetória: medir o pior caso (quebra a 7 m/s) antes do app.
- Mata-mata com 5 bolas sem branca: confirmar com a turma se é esse o mata-mata deles.
- Bola na mão em 3D: validar no teste com dois apps se o gesto fica claro.
- Codex r1 (10 achados) incorporado: solver/tunelamento, reconciliação, payload, validação da bola
  na mão, casos de borda dos 3 modos, relógio, UX da bola na mão.

## Fora de escopo
- Efeito escolhido pelo jogador (puxar, seguir, lateral), massé, salto.
- Regra oficial completa (cantar caçapa, tabela obrigatória, quebra válida, três faltas).
- Duplas revezando; contra o computador; replay; mira mostrando o caminho das outras bolas.
- Outras mesas/jogos (snooker, carom).

## Como se prova que ficou pronto
- `node test/pool-sim.js`: choque frontal passa a velocidade pra bola parada; ângulo ~90° entre as
  saídas; tabela devolve com perda; a branca segue depois do choque; bola lenta cai, rápida na quina
  volta; 200 quebras aleatórias sem bola sobreposta nem fora da mesa; mesma entrada = mesma saída;
  quebra < 25 ms e trajetória < 60 KB.
- `node test/pool-rules.js`: todos os casos de borda da Bola 8, Sinuquinha e Mata-mata listados acima.
- `node test/jogos.js` (sinuca): mesa nos 3 modos, bola na mão inválida recusada, tacada fora do
  prazo recusada, ranking na aba Sinuca.
- `npx electron test/sim-jogos.js`: sinuca aberta, taco recua e bate, bolas andam nos dois PCs,
  bola na mão de cima, pódio. Fotos da mesa e do taco.

## Fechamentos da Codex r2
1. **Teto de 15 s**: ao bater 15 s simulados, toda bola ainda em movimento é parada onde está (fim
   forçado); caçapas/faltas/vez saem desse estado final. Tacadas reais terminam bem antes.
2. **Tacada única**: o servidor só aceita `game:move` do jogador da vez, na fase "esperando tacada"
   (mesa parada: `now >= turnAt`), com `matchId` e `shotSeq` iguais aos da mesa; a sequência é
   consumida dentro da fila serial da sala (uma tacada por `shotSeq`, duplicata recusada).
3. **Formações e reposição** (mesa de comprimento L no eixo x, largura W no z, origem no centro):
   - Branca: no ponto da cabeça (x = -L/4, z = 0).
   - Bola 8: triângulo de 15 com o ápice no ponto do pé (x = +L/4), fileiras de 1 a 5 viradas pra +x,
     bolas encostadas com folga de 0,1 mm; ordem fixa: ápice 1, 8 no centro da 3ª fileira, cantos de
     trás 9 (listrada) e 2 (lisa), o resto numa ordem fixa escrita no código.
   - Sinuquinha: fileiras 1-2-3 (6 bolas) + a 7ª atrás do meio; ápice 1 no ponto do pé.
   - Mata-mata: pontos de saída fixos — (-L/4, 0), (+L/4, 0), (0, -W/4), (0, +W/4), (0, 0) — na ordem
     dos assentos.
   - Reposição determinística: tenta o ponto; senão anda pra trás no eixo x (rumo à cabeça) em passos
     de 1 diâmetro + 2 mm; acabou a mesa, repete as tentativas deslocando ±1 diâmetro em z (primeiro
     +z, depois -z, depois ±2...). Primeiro lugar livre e válido vence.
4. **Giro na física**: cada bola tem velocidade `v` e "velocidade de rolamento" `r` (velocidade do
   ponto de contato que o giro dá). Deslizando (|v - r| > 1 mm/s): `v` perde μs·g na direção de
   (v - r) e `r` ganha 5/2·μs·g nela, até casarem (rolamento puro, como na física de sólido). Rolando:
   v = r, perde μr·g. Choque bola-bola (massas iguais): troca a componente normal de `v`; `r` de cada
   bola fica — a branca mantém o giro pra frente e "segue", a acertada sai deslizando. Tabela: inverte
   a componente normal de `v` (×0,75) e corta a mesma componente de `r` pela metade. Tacada no centro
   da branca: `v` = V, `r` = 0.
5. **Reconciliação**: quadro k da trajetória = `startMs + k/15 s` no relógio do servidor (que o app já
   acompanha). Chegando a trajetória do servidor, o app toca a partir do quadro do agora (pula o que
   passou, sem tocar sons de eventos já passados) e, no fim, **encaixa no estado final do servidor**
   (posições e bolas na mesa) — nada ressuscita, tudo termina igual em todos os PCs.
6. **Tempo esgotado** (45 s sem tacar): Bola 8 e Sinuquinha = falta (o outro tem bola na mão; na
   Sinuquinha ganha os pontos da bola da vez). Mata-mata = perde 1 vida e passa a vez.

## Fechamentos da Codex r3 (última rodada)
1. **Giro em toda colisão bola-bola** (qualquer modo, inclusive Mata-mata e choques em cadeia): cada
   bola mantém o próprio `r` e as duas trocam só a componente normal de `v`. A que estava parada sai
   deslizando (r = 0 ≠ v); a que vinha rolando continua com o giro (o "segue").
2. **Tacada validada**: ângulo finito (|ângulo| < 100 rad), força finita entre 0 e 1 (v = força × 7 m/s);
   fora disso é recusada antes de simular.
3. **Trajetória compacta**: por bola, `[quadro inicial, x0, z0, dx1, dz1, dx2, dz2, ...]` em mm inteiros
   (diferença do quadro anterior), só enquanto ela se mexe. Teto de 120 KB por tacada (medido no teste
   com a quebra mais forte).

## Medido na construção (09/10)
- Quebra: mediana 34 ms, pior 78 ms no Node (alvo de 25 ms não bateu). Aceito porque a física roda no
  DO `GolfSim`, separado do DO da call (não trava voz nem mensagens); no PC de quem taca é uma pausa de
  ~0,05 s ao soltar. Sub-passo ficou em 5 mm (8 mm deixou bolas sobrepostas em 2 de 200 quebras).
