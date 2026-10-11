# Jogo de luta na call (rascunho técnico)
2026-10-10 · bando · **DETALHE TÉCNICO** do plano `jogo-luta.md` (que manda quando os dois discordarem). Respostas do dono em 10/10: ver a seção Decisões de `jogo-luta.md`.

## Objetivo
Um quinto jogo na mesa da call: luta 2D 1x1 vista de lado, com os 14 lutadores já desenhados
(`.specs/arte/personagens-2d.md`). Dois amigos da call lutam online sem travar, e o resto da call
assiste ao vivo. Usa o mesmo esquema de mesa, fila, pódio e ranking dos outros jogos. Tem também
treino contra o computador e 2 jogadores no mesmo teclado.

## Como funciona (para o dono)
O jogo roda **inteiro e igual nos dois PCs**: 60 "quadros de lógica" por segundo, e cada quadro só
depende dos botões apertados. Os PCs trocam só os botões (uns bytes por quadro), nunca a posição
dos bonecos. Como o botão do amigo leva uns 30 a 80 ms para chegar, o seu PC **chuta** que ele
continua apertando o mesmo que antes, que é o certo em mais de 90% dos quadros. Quando o botão
de verdade chega diferente, o jogo **volta alguns quadros no tempo, refaz com o botão certo e
corrige a tela**, tudo dentro de 1/60 de segundo. Isso se chama *rollback*, e é como Street Fighter 6,
Guilty Gear e Killer Instinct jogam online. Os botões passam **direto de um PC para o outro**
(o mesmo tipo de ligação que a voz já usa). O servidor do Bando só cuida da mesa, da escolha dos
personagens e do ranking. Quem assiste recebe os botões já confirmados e vê a luta com uns 0,3 s de atraso.

## Arquitetura

### Peças (todas em JS puro, sem engine pronta)
```
app/renderer/games/luta/
  sim.js          núcleo determinístico: step(state, inP1, inP2) -> state. Sem DOM, sem relógio, sem Math.random
  golpes.js       frame data comum (soco, chute, pulo, dano...) + tabela de especiais por personagem
  dados/<slug>.json   caixas (hurt/hit/push) por ação e quadro, e ajustes do personagem (vida, velocidade, altura)
  entrada.js      teclado + Gamepad API -> 1 byte por quadro
  rollback.js     sessão de rollback (independe do transporte)
  canal.js        RTCDataChannel P2P dedicado + plano B pelo WebSocket do Hub
  view.js         desenho em Canvas 2D (atlas, câmera, HUD, efeitos)
  ia.js           CPU (gera bytes de entrada, igual a um jogador)
  assets.js       baixa/carrega atlas, sons e telas, com cache
  editor-caixas.js  ferramenta de dev (só no modo treino com flag) para ajustar as caixas
```
`sim.js`, `golpes.js` e os JSON de caixas são importados também pelo Worker (como já acontece com
`golf-sim.js`/`pool-sim.js`), para o servidor poder re-simular uma partida se precisar (ver Rede).

### Laço de 60 Hz fixo
- `requestAnimationFrame` desenha. Um acumulador de tempo roda `step()` em passos fixos de 1/60 s,
  qualquer que seja o monitor (60, 144, 240 Hz). Sem interpolação entre quadros: luta 2D desenha
  o estado do quadro atual (é o padrão do gênero, e o sprite troca a 12 fps de qualquer jeito).
- Durante a luta, a janela liga `webContents.setBackgroundThrottling(false)`. Sem isso, um alt-tab
  minimiza a janela, o Chromium segura o rAF e o adversário trava esperando. Com a janela escondida,
  a simulação segue num `setInterval` de reserva e só o desenho para.

### Estado: dado puro e números inteiros
- Todo o estado da luta é **um objeto pequeno de inteiros**: quadro, relógio, round, placar,
  semente do aleatório e, por lutador: x, y, vx, vy, vida, barra de super, estado, quadro dentro
  do estado, `hitstun`/`blockstun`, combo, lado (virado para onde), mais até 8 projéteis/invocações.
  São uns 120 inteiros. Salvar = copiar para um `Int32Array` num anel de 16 posições (microssegundos).
- **Posição em ponto fixo**: 1 unidade = 1/100 de pixel do quadro de arte (o quadro tem 512 px e o
  lutador ~380 px de altura). Gravidade, velocidade e empurrão são inteiros nessa unidade. Nada de
  `Math.sin`, divisão com resto fracionário ou ordem de chave de objeto: o mesmo código dá o mesmo
  resultado em qualquer PC (é o que o GGPO exige: determinístico, serializável e capaz de avançar
  um quadro sem desenhar).
- Aleatório (ex.: o Donate Surpresa do Bistecone) sai de um PRNG inteiro com semente no estado.
- `checksum(state)` = FNV-1a dos inteiros. Serve para testes e para detectar dessincronia.

### Frame data (o "quanto dura" de cada golpe)
A arte tem 6 quadros por ação e anima a 12 fps (1 quadro de arte = 5 ticks). A lógica **não fica
presa a isso**: cada golpe diz quantos ticks dura cada fase e qual quadro de arte mostrar em cada uma.
```js
// golpes.js (valores iniciais, ajustados no treino)
soco_fraco:  { arte: ['soco',1,3], startup: 4, ativo: 3, recovery: 8,  dano: 40,  hitstun: 14, blockstun: 10, empurra: 600,  nivel: 'alto' },
soco_forte:  { arte: ['soco',4,6], startup: 8, ativo: 4, recovery: 16, dano: 90,  hitstun: 20, blockstun: 14, empurra: 1200, nivel: 'alto' },
chute:       { arte: ['chute',1,3], startup: 6, ativo: 3, recovery: 12, dano: 60, hitstun: 16, blockstun: 12, empurra: 900,  nivel: 'meio' },
rasteira:    { arte: ['chute',4,6], startup: 9, ativo: 4, recovery: 20, dano: 70, derruba: true, nivel: 'baixo' },
```
- Vida 1000 por lutador (grandes 1100, ajustável no JSON). Golpes de quem já está em combo
  perdem dano aos poucos (escala de combo: 100%, 90%, 80% ... mínimo 30%).
- `nivel` decide a defesa: **alto/meio** = defende em pé ou agachado; **baixo** = só agachado.
  No MVP não tem golpe "overhead" (que exige defender em pé).
- Defender ainda tira um pouquinho (dano de raspão 10% só nos especiais) e empurra.

### Caixas de colisão (hurtbox, hitbox, pushbox)
- Cada quadro de arte tem até 3 **hurtboxes** (onde apanha), 0 ou 1 **hitbox** (onde bate) e o
  personagem tem uma **pushbox** fixa (impede um atravessar o outro). Coordenadas no espaço do
  quadro 512x512, relativas ao pivô (256, 480), em pixels inteiros. O motor espelha o x quando o
  lutador olha para a esquerda.
```json
{ "soco": { "1": { "hurt": [[-60,-380,120,380]] },
            "2": { "hurt": [[-60,-380,120,380]], "hit": [[40,-300,150,50]] } } }
```
- **Primeiro chute automático por script** (`scripts/luta-caixas.js`): lê o canal alfa de cada PNG;
  hurtbox = caixa dos pixels opacos dividida em cabeça/tronco/pernas; hitbox dos quadros "ativos" =
  o pedaço da silhueta que passa à frente da silhueta do `idle`. Isso dá 80% do trabalho nos 924 quadros.
- **Ajuste à mão no jogo**: no modo treino, `F1` liga a sobreposição (verde = hurt, vermelho = hit,
  azul = push, mais o frame data do golpe atual) e `F2` abre o editor: pausa, avança quadro a quadro,
  arrasta as caixas e salva o `dados/<slug>.json`. Só existe em build de dev.

### Máquina de estados do lutador
`intro → parado ⇄ andando (frente/trás) ⇄ agachado → pulo (subida, topo, queda, aterrissa 3 ticks)
→ ataque (startup/ativo/recovery) → defesa (em pé/agachado, blockstun) → dano (alto/baixo, hitstun)
→ no chão (derrubado ~50 ticks, invencível ao levantar) → tonto → nocaute → vitória`.
- **Defender = segurar para trás** (padrão do gênero). Para trás + baixo = defesa agachada.
- **Pulo**: arco fixo (para cima, frente, trás), ~40 ticks no ar, sem controle no ar. Quadros de arte
  do `pulo`: 1 agacha, 2 sai, 3 sobe, 4 topo, 5 desce, 6 aterrissa.
- **Ataque no ar**: não há arte própria. Proposta do MVP: chute no ar mostra o quadro 2 do `chute`
  durante a queda. Se ficar feio no teste, fica sem ataque aéreo (decidir vendo).
- **Tonto**: barra escondida de "atordoamento" enche com combos; cheia = tonto 90 ticks (quadro 6 do
  `defesa-dano`). Fica para a fase 3; no MVP não existe.
- Virar de lado: só no chão, fora de ataque, quando um passa do outro.

### Entrada
- 1 byte por quadro: `cima, baixo, esquerda, direita, Soco, Soco forte, Chute, Especial`.
  Esquerda/direita viram **frente/trás** dentro da simulação, conforme o lado do lutador.
- **Buffer de 6 quadros**: botão apertado até 6 quadros antes de o lutador ficar livre sai assim que
  ele fica livre (o golpe "entra" sem precisar de timing perfeito).
- **Especiais simples (recomendado)**: `Especial` = especial 1; `frente + Especial` = especial 2;
  `trás + Especial` = especial 3 (ou baixo, conforme o golpe); `Especial + Soco forte` juntos com a
  barra cheia = **Super**. Meia-lua (↓↘→) **opcional** como atalho do especial 2, janela de 15
  quadros, para quem gosta, mas nunca obrigatória.

### Barra de super, rounds e relógio
- Super 0 a 1000: ganha batendo (+ mais), apanhando (+ menos) e defendendo. Super gasta tudo.
  Especiais comuns não gastam barra; o equilíbrio vem da recuperação longa e de recarga por
  especial (ex.: cura do Jesus 1 vez por round).
- Partida: melhor de 3 rounds (quem fizer 2 primeiro), **60 s** por round. Acabou o tempo: vence
  quem tem mais vida (%); empate = round para os dois. Round 3 empatado = empate na partida.
- Fluxo: tela versus (3 s) → `ROUND 1` → `LUTE!` → luta → `K.O.`/`TEMPO` → câmera lenta curta e
  vitória do round → próximo round (vida cheia, barra de super mantida) → `VITÓRIA` e pódio.

### Câmera e cenário
- Resolução interna fixa **1280x720**, esticada para o tamanho da janela (mantém proporção, faixas
  pretas nas sobras).
- Mundo: o cenário (1536x1024) é desenhado ampliado 1,5x, o que dá uma arena de **2304 unidades**
  de largura. A câmera mostra 1600 unidades (escala 0,8 para caber em 1280 px) e segue o ponto médio
  dos dois. Distância máxima entre lutadores = largura da câmera menos uma margem, e a borda da arena
  é a "parede" (canto).
- Zoom dinâmico (aproximar quando estão perto) fica para o polimento. No MVP a câmera só anda de lado.
- Espelhar: `ctx.scale(-1, 1)` no desenho do lutador virado para a esquerda (a arte já olha para a direita).

### Canvas 2D (não WebGL)
São 2 lutadores, até 8 efeitos, 1 cenário e o HUD: o Canvas 2D desenha isso com folga e com
aceleração de GPU no Chromium. WebGL só se a medição na fase 3 (supers com invocações e muitas
partículas) mostrar quadro perdido. Também não traz uma engine (Phaser etc.): o motor de luta é a
parte que precisa ser nossa e determinística, e o desenho é a parte simples.

## Rede (rollback)

### Por que rollback, e não os outros
| Jeito | Como seria aqui | Veredito |
|---|---|---|
| Servidor autoritativo (como golfe/sinuca) | O DO rodaria 60 ticks/s e mandaria o estado. Cada botão vai ao servidor e volta: 60 a 150 ms entre apertar e ver | Ruim para luta: atraso alto, custo de CPU no DO o tempo todo |
| Lockstep (espera o botão do outro) | Atraso fixo = metade do ping. Qualquer pico de rede congela a tela | Aceitável em LAN; online trava |
| **Rollback (GGPO)** | Atraso pequeno fixo + previsão + correção | **Escolhido**. O mesmo núcleo determinístico serve para os três: o lockstep é rollback com janela 0 |

### Parâmetros
- **Atraso de entrada fixo, escolhido ao entrar na luta** pelo ping medido no canal: 1 quadro até 40 ms
  de ida e volta, 2 até 100 ms, 3 acima disso. Killer Instinct e Injustice 2 usam 3 fixos; o GGPO
  sugere ~1 em jogo de luta. Não muda no meio da luta.
- **Janela máxima de rollback: 8 quadros** (o mesmo `MAX_PREDICTION_FRAMES` do GGPO). Sem notícia do
  outro por mais que isso, o jogo **espera** (congela) em vez de chutar mais.
- **Previsão**: repete o último botão conhecido do adversário.
- **Custo**: a simulação de 2 lutadores leva bem menos de 0,1 ms por quadro. Refazer 8 quadros cabe
  com folga num quadro de 16 ms. Medir no teste (alvo: 8 quadros refeitos < 2 ms).
- **Sincronia de relógio**: cada pacote leva "em que quadro estou". Se um PC vive adiantado mais de
  1 quadro em média, ele dorme 1 quadro de vez em quando, para os dois andarem juntos (o "timesync"
  do GGPO). Sem isso, quem tem o PC mais rápido sofre rollback o tempo todo.
- **Som e efeitos durante o rollback**: eventos (acerto, defesa, K.O.) carregam `(quadro, id)`. O
  desenho só toca o som de um evento uma vez e cancela o que foi "desfeito". É o que o GGPO manda
  fazer: adiar efeitos até o rollback acabar.

### Transporte: um RTCDataChannel só da luta
- **Uma `RTCPeerConnection` nova, só dos dois lutadores**, com um DataChannel
  `{ ordered: false, maxRetransmits: 0 }` (sem reenvio e sem fila: pacote perdido é coberto pela
  redundância). Fica separada das conexões de voz de `rtc.js`, então **não importa se a call está
  em malha ou no SFU**: a luta não encosta na voz. Usa os mesmos servidores ICE/TURN que `rtc.js`
  já pega (`/api/turn`).
- **Sinalização** pelo Hub: novo evento `game:signal`, que o servidor só repassa ao outro lutador
  da mesa (nunca à call inteira), com a mesma lógica de oferta/resposta/ICE de `rtc.js`.
- **Pacote** (~20 a 40 bytes, 60 por segundo): `[quadro atual, último quadro do outro que recebi,
  N bytes de entrada dos quadros ainda não confirmados]`. Cada pacote repete até 16 quadros de
  entrada, então perder alguns pacotes seguidos não perde botão. A cada 30 quadros vai junto o
  `checksum` de um quadro já confirmado.
- **Plano B, sem P2P** (rede corporativa, TURN fora): se o canal não abre em 5 s, os botões passam
  pelo WebSocket do Hub (`game:input`, repassado ao outro lutador). O rollback é o mesmo; só sobe o
  atraso de entrada (4 a 6 quadros) porque o WebSocket é TCP e passa pelo Cloudflare. Os dois veem
  um aviso pequeno "conexão pelo servidor". Atenção ao limitador de escrita do Hub
  (`WRITE_COST` em `web/src/worker.js`): esse evento precisa de cota própria ou de pacotes agrupados
  (6 quadros por mensagem, 10 por segundo).

### Dessincronia
- Os dois comparam o `checksum` dos quadros confirmados a cada 0,5 s. Se diferir: o lutador do
  assento 1 manda o **estado inteiro** daquele quadro (uns 500 bytes), o outro carrega e segue. A luta
  não para. O caso é gravado em log (os dois estados + as últimas 120 entradas) para achar o bug.
- Se dessincronizar 3 vezes na mesma partida, ela termina **sem ranking** ("conexão instável").

### Quem assiste
- O lutador do assento 1 manda ao Hub, a cada 100 ms, as **entradas confirmadas dos dois** (`game:frames`,
  6 bytes por quadro no total, ~360 bytes/s). O servidor repassa à sala e **guarda o log da partida**.
- Quem assiste roda o mesmo `sim.js` com esse log, uns 300 ms atrás, sem rollback nenhum. Entrou no
  meio da luta: recebe o estado do último quadro confirmado mais o log a partir dele.
- O log no servidor também resolve **o ranking**: no fim, os dois lutadores mandam
  `{vencedor, checksum final}`. Se baterem, vale. Se não baterem (ou alguém sumir), o DO `GolfSim`
  re-simula o log (~11 mil quadros numa partida de 3 rounds, poucos ms) e decide. Ninguém consegue
  "dizer que ganhou".

### Queda de conexão
- Sem pacote do outro por 1 s: aparece "aguardando <nome>..." com a luta congelada. Por 10 s:
  a partida acaba, vitória por W.O. para quem ficou (mesmo prazo de reconexão dos outros jogos fica
  longo demais para luta).

## Integração no Bando

### Mesa (servidor, `web/src/games.js`)
- Novo jogo `luta: { seats: 2, min: 2, name: 'Luta' }`, com a mesma fila, "rei da mesa" (quem
  vence fica, o próximo da fila entra), sair/esconder/fechar e pódio dos outros jogos.
- Fases da mesa: `lobby` → `escolha` (cada lutador escolhe personagem e vota no cenário ou em "aleatório";
  votos iguais = esse cenário, diferentes ou os dois aleatório = sorteio; 20 s por tela, acabou o tempo vale onde o cursor está) → `carregando` (cada app avisa quando
  baixou os assets **e** o DataChannel abriu) → `lutando` → resultado.
- `game:move` ganha os tipos `escolher`, `pronto`, `resultado`. Eventos novos: `game:signal`
  (sinalização P2P), `game:input` (plano B), `game:frames` (entradas confirmadas para quem assiste).
- **Versão**: `GAMES_MIN_VER` vale para todos os jogos, então subir ele por causa da luta expulsa
  apps velhos do xadrez também. Proposta: `LUTA_MIN_VER` só para a mesa de luta, e um `SIM_VER`
  (hash de `sim.js` + `golpes.js` + caixas) que os dois apps precisam ter **igual** para sentar
  juntos. Senão, o rollback dessincroniza na hora.

### App (`app/renderer/app.js`)
- A mesa aparece no palco como as outras (estado `game`, handler `game:update` ~linha 3514).
  A luta precisa de espaço: ao começar, ela toma o palco (como já faz `S.focusKey = 'game'`) e
  tem botão de tela cheia. Quem assiste pode esconder e continuar na call.
- O `view.js` da luta é carregado só quando aparece uma mesa de luta, e sai com ela (igual ao
  `golfDrop()` do three.js).
- **Teclado**: as teclas da luta só valem com o jogo em foco. Conflito com a tecla de
  push-to-talk e os atalhos globais (`hotkeys:set`) precisa ser checado: a tela de controles
  avisa se uma tecla da luta é a mesma do push-to-talk.

### Ranking
- Aba **Luta** no ranking, entra no Geral (como Sinuca). Vitória/partida por pessoa. Bônus barato:
  o personagem mais usado e o com mais vitórias de cada um.
- Treino e 2 jogadores no mesmo teclado **não contam**.

### Modos locais
- **Treino contra a CPU**: CPU em `ia.js`, que gera entrada como um jogador (anda, defende quando
  vê golpe vindo, pune recuperação longa, usa especial de longe), com "tempo de reação" de 12/8/4
  quadros para fácil/médio/difícil e aleatório pela semente do estado (determinístico, dá para
  testar). Também: boneco parado, boneco que defende tudo, vida infinita e sobreposição de caixas.
  Abre fora da call também (menu do Bando), sem mesa no servidor.
- **2 jogadores no mesmo teclado/2 controles**: os dois bytes de entrada vêm do mesmo PC. É o modo
  de testar tudo sem rede e serve para quem está junto no mesmo lugar.

### Controles
| Ação | Online/treino (1 jogador) | Local P1 | Local P2 | Controle (padrão "standard") |
|---|---|---|---|---|
| Mover | WASD ou setas | WASD | Setas | Direcional e analógico esquerdo (zona morta 0,5) |
| Soco | J | C | Num 1 | X (Xbox) / Quadrado |
| Soco forte | U | F | Num 4 | Y / Triângulo |
| Chute | K | V | Num 2 | A / Xis |
| Especial | I | G | Num 5 | B / Bola (RB também) |
| Pausa/menu | Esc | Esc | — | Start |
- Gamepad API lida dentro do passo de 60 Hz (`navigator.getGamepads()` a cada quadro). Remapear
  teclas e botões fica na tela de configurações (fase 4).

### Assets: tamanho e empacotamento
- Hoje: 924 quadros PNG de 512x512 = **102 MB** em disco (medido, ~100 KB cada). Telas, cenários,
  retratos, HUD e efeitos somam mais ~115 MB em PNG. Isso não vai assim para o jogo.
- `scripts/luta-atlas.js` (roda no PC do dev, uma vez por mudança de arte):
  1. corta o espaço vazio de cada quadro (guarda o deslocamento para manter o pivô);
  2. reduz para **75%** (quadro de 384 px; o lutador aparece com ~300 px numa tela 720p, então
     não perde nitidez);
  3. monta **1 atlas por personagem** (WebP com transparência, qualidade ~85, até 4096x4096, mais de
     uma página se não couber) + um JSON com o retângulo e o deslocamento de cada quadro.
  - Estimativa: corte ~40% da área, escala 56% da área, WebP ~1/4 do PNG → **~1,5 a 2 MB por
    personagem, ~25 MB o elenco**. Cenários em WebP 1536x1024 ~300 KB cada (~4 MB), telas e HUD
    ~6 MB, efeitos ~5 MB, sons OGG ~3 MB. **Total ~40 MB.** Medir no primeiro atlas real e corrigir.
- **Onde fica**: recomendação é **não pôr no instalador**, e sim baixar do R2 do Cloudflare na
  primeira vez que a pessoa abre ou assiste uma luta, com cache em `userData` e versão por hash
  (manifesto `luta/manifest.json`). Baixa só os 2 personagens e o cenário da luta (~5 MB); o resto vem
  em segundo plano. Assim o instalador e cada atualização não engordam 40 MB.
- **Tela de carregamento**: as 6 artes `carregando-<a>-x-<b>` são confrontos específicos. Se o
  confronto tem arte, usa; senão usa `tela-versus` com os dois retratos e a barra de progresso do
  download.

## Arte e som (como os assets gerados entram)
| Asset | Onde entra |
|---|---|
| `idle`, `andar`, `pulo` | parado (loop), andar (loop; para trás toca invertido), pulo (6 fases) |
| `defesa-dano` 1-6 | 1 agachado, 2 defesa agachada, 3 defesa em pé, 4 dano alto, 5 dano baixo, 6 tonto |
| `soco` 1-3 / 4-6 | soco fraco / soco forte |
| `chute` 1-3 / 4-6 | chute / rasteira (baixo + Chute) |
| `nocaute` 1-6 | cai (1-3), no chão, levanta (4-6) |
| `intro-vitoria` 1-6 | intro (1-3) antes do round, vitória (4-6) |
| 3 pastas de especial | 6 quadros cada; o "resto" do golpe (o cachorro, a lousa, o cavalo) vem dos efeitos |
| `cenarios/*.png` (12) | arenas; chão nos 20% de baixo = linha y do chão do mundo |
| `telas/*` | título, menu, seleção, versus, vitória, configurações, carregando |
| `ui/texto-*` | ROUND 1/2/FINAL, LUTE!, K.O., TEMPO, PERFEITO, VITÓRIA, EMPATE, SUPER, COMBO, VS, logo |
| `ui/hud-*` | barras de vida e super, relógio, marcadores de round, moldura de retrato, cursores P1/P2 |
| `retratos/*` | seleção de personagem e HUD (Peter Griffin deu erro na geração: falta refazer) |
| `fx/comum` e `fx/<slug>` (folhas 3x2) | impacto leve/forte, bloqueio, poeira, K.O., ativação do super, aura, fumaça, tontura, cura; projéteis e invocações de cada um |

**Especiais em moldes, não 42 códigos diferentes.** O guia descreve sequências longas, mas a arte
tem 6 quadros por especial. Cada especial vira um de 6 moldes com parâmetros:
`projétil` (lápis, caneta, ampola, bolha), `investida` (Jaqueta do Escorpião, Adaga Kamish, Barrigada),
`agarrão` (Supino Humano, Laço, Cipó), `fortalecer/curar` (Pré-treino, Multiplicação), `contra-ataque`
(Bullet Time, Dar a Outra Face, Joelho Ralado), `invocação/área` (Floresta em Pé, Lousa, caranguejo,
onda no chão). Supers = um molde com cena: escurece a tela, `texto-super`, 6 quadros do personagem +
o efeito grande (cachorro, cavalo, exército de sombras, maremoto). Um especial que não cabe em molde
nenhum fica simplificado até caber.

**Vozes** (`som/vozes/<voz>/<tipo>-<n>.ogg`): voz por personagem num JSON (feminino: Marina Silva, Nami;
masculino-grave: Balestrin, Peter Griffin, Keanu; masculino: o resto). Soco fraco/chute =
`esforco` (nem sempre, 1 em 3, para não cansar), forte = `golpe-forte`, especial e super = `poder`,
apanhou = `dor`, apanhou forte/derrubado = `dor-forte`, pulo = `pulo`, K.O. = `nocaute`, vitória =
`vitoria`. Variação `-<n>` sorteada **fora** da simulação (som não é estado).
**Efeitos e música**: `scripts/som-gerar.js` ainda não rodou; roda quando chegar a fase 4
(impactos, menus e 5 músicas em loop). Volume pelo mesmo `gameVolume` dos outros jogos e abaixa
sozinho quando alguém fala na call.

## Testes
- `node test/luta-sim.js` (unitário, rápido):
  - mesmas entradas = mesmo `checksum` em 10 mil quadros (entradas aleatórias com semente), rodando
    duas vezes e também salvando/carregando o estado no meio;
  - **modo "synctest"** (o do GGPO): a cada quadro volta de 1 a 8 quadros, refaz e confere que o
    checksum é igual ao da primeira vez. É o teste que pega estado escondido fora do `state`;
  - frame data: soco fraco acerta no quadro 5, defesa em pé segura alto e não segura rasteira, empurrão
    no canto, combo escala dano, relógio zerado decide pela vida, K.O. duplo.
- `node test/luta-rollback.js`: dois "PCs" no mesmo processo ligados por um canal falso com
  **atraso, variação e perda** (ex.: 60 ms ± 20, 5% de perda; e um apagão de 500 ms). 3 rounds de
  entradas aleatórias: os estados confirmados batem quadro a quadro; mede quantos quadros foram
  refeitos e o tempo máximo de refazer 8 (< 2 ms). Também o plano B pelo "WebSocket".
- `node test/jogos.js` (luta): mesa abre, escolha com prazo, versão diferente não senta, resultado
  combinado conta no ranking, resultado divergente é resolvido pela re-simulação do log.
- `npx electron test/sim-jogos.js` (luta): dois apps de verdade contra o `wrangler dev`, Ana e Beto
  abrem a mesa, escolhem personagem, o DataChannel abre, entradas roteirizadas (avançar e socar)
  derrubam a vida do outro nos dois PCs, um terceiro app assistindo vê o mesmo checksum no fim. Fotos.
  Testes mudos, e fechados por PID ao terminar (regras do dono).

## Fases
| Fase | O que entra | Tamanho |
|---|---|---|
| **0 · Núcleo local** | `sim.js`, frame data dos golpes comuns, caixas automáticas + editor, câmera, 1 cenário, 2 personagens (dono escolheu **João Gomes e Chico Science**), treino com boneco, 2 jogadores no mesmo teclado, `luta-sim.js` com synctest | médio-grande (~4 a 5 sessões) |
| **1 · MVP online** | `rollback.js`, DataChannel + sinalização, plano B pelo WebSocket, mesa no `games.js`, escolha, carregando, rounds e relógio, HUD simples (barras desenhadas, sem arte ainda), espectadores, ranking com re-simulação, atlas por script, download do R2, testes de rollback e e2e | grande (~5 a 6 sessões). **Aqui a turma já joga** |
| **2 · Elenco completo** | os outros 12: caixas automáticas + ajuste no editor, vida/velocidade/altura de cada um (Nami flutua, Peter e Balestrin grandes), seleção com os 14 retratos, os 12 cenários | médio (~3 sessões; maior parte é ajuste de caixa) |
| **3 · Especiais e supers** | 6 moldes de especial, 42 especiais parametrizados, 14 supers com cena, barra de super, tonto, efeitos de impacto/bloqueio/poeira, CPU usando especiais | o maior (~6 a 8 sessões) |
| **4 · Polimento** | sons (rodar `som-gerar.js`, vozes), músicas, todas as telas geradas, textos ROUND/K.O., zoom de câmera, tremida de impacto e "hitstop" (congela 4 a 8 quadros no acerto forte), configurações (remapear, volume, atraso manual), CPU fácil/médio/difícil | médio (~3 a 4 sessões) |

## Riscos
- **O mais arriscado: determinismo + rollback no Electron com a voz rodando.** Um único valor fora
  do estado (um `Date.now()`, um float, o som decidindo algo) dessincroniza a luta. Defesa: synctest
  desde o primeiro dia, estado só de inteiros e a recuperação por envio de estado. Junto vem o
  timesync: com a CPU dividida entre voz, vídeo e jogo, um PC atrasar quadros vira rollback constante.
- **P2P não abrir** em algumas redes: o plano B pelo WebSocket existe, mas com atraso maior e com
  picos (TCP). Medir com os amigos de verdade cedo (fase 1), não no fim.
- **Arte com 6 quadros**: golpes de 3 quadros podem parecer "pulados", e não há arte de ataque no ar,
  soco agachado nem agarrão comum. Os moldes e o hitstop disfarçam; se não der, gerar quadros extras
  (custa geração).
- **Caixas em 924 quadros**: o script dá o rascunho, mas balancear 14 personagens leva tempo de teste
  com gente jogando.
- **Teclado**: ghosting (teclados baratos não leem 3+ teclas juntas) no modo de 2 jogadores, e
  conflito com o push-to-talk.
- **Peso**: 40 MB de assets e a memória dos atlas (14 atlas não carregam juntos; só os 2 da luta).
- **Personagens com dono e pessoas reais**: já anotado no guia de arte. O jogo é privado da turma.

## Fora de escopo
- Mais de 2 lutadores ao mesmo tempo (2x2, time, todos contra todos).
- Partida ranqueada por nível/MMR, temporadas, torneio com chave.
- Replay salvo e assistir depois (o log existe no servidor, mas sem tela para isso agora).
- Combos com cancelamento, agarrão comum, parry, corrida/dash, ataques agachados próprios, "overhead".
- Modo história, arcade, falas e finalizações.
- Celular/web: só o app Electron.
- Personagem 15 (Bob Esponja) e as variantes transformadas (Prof. Klump, Ken, versão giz de cera).
- Editor de caixas para o usuário final (é ferramenta de dev).

## Perguntas para o dono
1. **Quem joga?** Recomendo: **2 lutam e o resto da call assiste**, com fila e "rei da mesa" (quem
   vence fica, o próximo entra). É o que deixa a call inteira junta no jogo.
2. **Valendo ranking ou só por diversão?** Recomendo: **conta no ranking** (aba Luta e Geral), com
   o servidor conferindo pelo log, e treino/local fora do ranking.
3. **Teclado ou controle?** Recomendo: **os dois desde o MVP**. A Gamepad API custa pouco e quem tem
   controle joga muito melhor luta.
4. **Quantos rounds e quanto tempo?** Recomendo: **melhor de 3, 60 s por round** (uma partida de
   ~2 a 3 min, para a fila andar).
5. **Contra o computador?** Recomendo: **sim, mas simples**, como treino (e para quem está sozinho),
   na fase 1 só com o boneco e a CPU de verdade na fase 3/4.
6. **Lançar com os 14 ou com poucos?** Recomendo: **lançar para a turma com 2 (fase 1) para testar a
   rede com gente de verdade**, depois os 14 sem especiais, depois os especiais. Não esperar tudo pronto.
7. **Quais 2 primeiro?** Recomendo **Keanu e Balestrin** (técnico e leve x grande e lento).
8. **Especiais por botão ou por comando de fliperama (meia-lua)?** Recomendo: **botão + direção**, com
   a meia-lua como atalho opcional. A turma não é toda de jogo de luta.
9. **Assets baixados na hora ou dentro do instalador?** Recomendo: **baixar do servidor na primeira luta**
   e guardar no PC (~5 MB por luta, ~40 MB no total), para não engordar cada atualização.
10. **Quem assiste pode torcer?** (reações/emoji na tela da luta). Recomendo: **depois**, na fase 4.

## Fontes
- GGPO, guia do desenvolvedor (determinismo, salvar/carregar/avançar, atraso ~1 quadro em luta, adiar
  efeitos durante rollback, SyncTest): https://github.com/pond3r/ggpo/blob/master/doc/DeveloperGuide.md
- GGPO, `MAX_PREDICTION_FRAMES = 8`: https://github.com/pond3r/ggpo/blob/master/src/lib/ggpo/sync.h
- Infil, "Netcode explicado" (atraso fixo + rollback; KI e Injustice 2 com 3 quadros; 0 a 8 quadros
  selecionáveis em outros; previsão repete a última entrada; entrada muda em ~8% dos quadros; KI jogável a ~200 ms):
  https://words.infil.net/w02-netcode.html e https://words.infil.net/w02-netcode-p4.html
- netplayjs (só referência; rollback + WebRTC, estado serializável, modo lockstep para estado
  não serializável): https://github.com/rameshvarun/netplayjs
- RTCDataChannel sem ordem e sem reenvio (`ordered`, `maxRetransmits`):
  https://developer.mozilla.org/en-US/docs/Web/API/RTCPeerConnection/createDataChannel
- Gamepad API: https://developer.mozilla.org/en-US/docs/Web/API/Gamepad_API/Using_the_Gamepad_API
