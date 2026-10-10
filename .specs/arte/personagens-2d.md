# Guia de arte — personagens 2D do jogo de luta do Bando

## Objetivo

Elenco de 15 lutadores para um jogo de luta 1x1 em 2D, visto de lado, que vai rodar dentro do Bando. O jogo será montado em cima de um repositório de jogo de luta já existente (ainda não escolhido); este guia cobre só a arte.

Regra central: **cada personagem nasce de uma folha-modelo aprovada**. Todo quadro de animação é gerado tendo a folha-modelo como referência, nunca a foto original. É isso que impede rosto, roupa e altura de mudarem entre um quadro e outro.

## Decisões técnicas (travadas)

| Item | Valor |
|---|---|
| Quadro de animação | 512×512 px, PNG com transparência |
| Pivô | pés no centro horizontal, linha do chão em y=480 |
| Direção | todo sprite olha para a **direita**; o motor espelha |
| Altura-padrão | 380 px do chão ao topo da cabeça. Grandes (Balestrin, Peter): até 420 px. Bob Esponja: 300 px |
| Animação | 12 quadros por segundo (cada quadro dura 5 ticks a 60 fps) |
| Fundo na geração | magenta liso `#FF00FF`. Nenhum personagem usa essa cor; um script remove depois |
| Entrega no jogo | quadros soltos durante a produção; spritesheet por ação montada por script no fim |

## Direção visual comum (bloco de estilo)

Este bloco entra igual em **todos** os prompts:

> 2D fighting game character art, bold cartoon style with a light anime influence, like a modern hand-drawn fighting game. Clean thick black outlines, flat vibrant colors with two-tone cel shading, light coming from the top-left. Slightly stylized proportions: head a bit larger than realistic, strong readable silhouette, hands and feet clearly drawn. Full body always visible from head to feet, nothing cropped. Plain flat magenta background (#FF00FF), no floor, no shadow, no scenery, no text, no logo, no watermark.

- Pessoas reais viram **caricatura simpática reconhecível**: rosto, cabelo, tom de pele, barba e óculos preservados, sem deboche físico.
- Personagens que já são desenho (Bob Esponja, Peter Griffin, Jesus, Jin-Woo, Nami) são **redesenhados no estilo da casa**, sem copiar o traço original, para o elenco parecer um jogo só.
- As referências são só de identidade. Vários problemas delas devem ser ignorados na geração: corte no peito, colagem com outras pessoas (Balestrin), xadrez de "transparência falsa" no fundo (Peter, Jesus, Jin-Woo), marcas e logos do fundo.

## Roupa de corpo inteiro (travada)

Quase todas as fotos cortam no peito. A roupa abaixo é a oficial, para nenhuma geração inventar uma diferente:

| # | Personagem | Corpo, roupa e acessórios |
|---|---|---|
| 01 | Júlio Balestrin | Fisiculturista enorme, careca, sorriso largo. Regata preta cavada, short de treino preto, tênis de academia, munhequeiras |
| 02 | Renato Cariani | Musculoso e tatuado nos dois braços, cabelo escuro penteado, barba curta. Camiseta preta justa, calça jogger cinza-escura, tênis preto, relógio, óculos de laboratório na testa |
| 03 | Bistecone | Jovem magro, óculos de armação preta, cabelo castanho curto. Blazer preto aberto sobre camiseta preta, headset gamer no pescoço, calça jeans escura, tênis branco |
| 04 | Eddie Murphy | Sorriso enorme característico. Jaqueta de couro preta, camiseta branca, calça jeans, tênis branco anos 80 |
| 05 | Keanu Reeves | Cabelo longo escuro e barba (versão John Wick). Terno preto de três peças, camisa preta, sapato social preto |
| 06 | Bob Esponja | **Fora do elenco (09/10):** a segurança do gerador barra o personagem a cada folha. Elenco fica com 14. |
| 07 | Jesus | Cabelo castanho longo, barba, expressão serena e gentil. Túnica clara, faixa marrom na cintura, sandálias |
| 08 | Ryan Gosling | Visual de *Drive*: jaqueta de cetim branca com escorpião dourado nas costas, camiseta branca, calça jeans, bota marrom, palito no canto da boca |
| 09 | Marina Silva | Cabelo preso em coque, rosto magro, colar discreto. Blazer branco, blusa escura, saia longa escura, sapatilha |
| 10 | João Gomes | Boné escuro, sorriso largo. Camisa xadrez vermelha de manga longa, calça jeans, cinto com fivela grande, bota de vaqueiro marrom |
| 11 | Peter Griffin | Canônico: óculos redondos, camisa branca, calça verde, cinto preto, sapato marrom |
| 12 | Chico Science | Chapéu bucket claro, óculos escuros redondos vermelhos, colar de contas. Camiseta listrada colorida, bermuda cargo, tênis |
| 13 | Caneta Azul (Manoel Gomes) | Cabelo preto curto, sorriso. Camisa social azul-clara, calça escura, sapato social, caneta esferográfica azul na mão |
| 14 | Sung Jin-Woo | Cabelo preto desarrumado, olhos com brilho roxo. Sobretudo preto longo com capuz, calça preta, botas pretas, adaga na cintura |
| 15 | Nami (LoL) | Sereia: cauda de peixe azul-esverdeada (sem pés; ela flutua na altura do chão), cajado coral, barbatanas nos braços, pele azul-clara. A linha y=480 é a ponta da cauda |

## Fluxo de produção

Cada fase só começa depois que o dono aprova a anterior.

**Fase 1 — Folha-modelo (feita: 14/15 em 09/10, falta Bob Esponja).** Uma imagem paisagem 1536×1024 por personagem, com 4 figuras de corpo inteiro lado a lado, mesma altura, mesmo design: (1) de frente em pé neutro, (2) três-quartos, (3) perfil olhando para a direita, (4) **pose de luta olhando para a direita**. Bistecone é o piloto: depois de gerado, a folha dele entra como **referência de estilo** em todas as outras, para o elenco sair coerente.

**Fase 2 — Folhas de animação.** 11 folhas por personagem (8 de movimento comum + 3 dos especiais), cada uma 1536×1024 com 6 quadros numa grade 3×2 de células 512×512 — o tamanho do quadro no jogo. Gerar a ação inteira numa imagem só mantém o personagem idêntico entre quadros; a única referência anexada é a folha-modelo. Prompts em `prompts-animacao.md` (gerados por `scripts/arte-prompts-animacao.js`).

**Fase 3 — Recorte.** `python scripts/arte-recortar.py <slug>` corta as 6 células de cada folha, troca o magenta por transparência (limpando a franja), descarta restos de quadros vizinhos, aplica uma escala única por personagem (tirada da folha `idle`) e põe os pés em x=256, com o chão da folha em y=480. Quadros de pulo continuam no ar.

**Fase 4 — Efeitos.** Projéteis, partículas, invocações (cachorro do Keanu, Burro, galinha, sombras do Jin-Woo, cavalo) em imagens próprias, nunca colados no personagem.

### Orçamento de quadros por personagem (versão jogável)

Idle 6 · andar 6 · pulo 6 · defesa e dano 6 (agachar, defesa agachado, defesa em pé, dano alto, dano baixo, tonto) · soco 6 (fraco 3 + forte 3) · chute 6 (em pé 3 + rasteira 3) · nocaute 6 (cai e levanta) · intro e vitória 6 → **48 comuns em 8 folhas**, mais **6 quadros por especial em 3 folhas** = 66 quadros por personagem, 990 no elenco. As contagens detalhadas abaixo são a versão completa, para quando o jogo estiver rodando.

## Convenção de arquivos

```
assets/personagens/<slug>/modelo.png                     folha-modelo (fase 1)
assets/personagens/<slug>/poses.png                      poses-chave (fase 2)
assets/personagens/<slug>/<acao>/<slug>_<acao>_01.png    quadros (fase 3)
assets/personagens/<slug>/fx/<efeito>_01.png             efeitos (fase 4)
```

Slugs: `balestrin`, `cariani`, `bistecone`, `eddie-murphy`, `keanu`, `bob-esponja`, `jesus`, `ryan-gosling`, `marina-silva`, `joao-gomes`, `peter-griffin`, `chico-science`, `caneta-azul`, `jin-woo`, `nami`.

## Prompt da folha-modelo (fase 1)

> Using the attached reference only for the person's identity (face, hair, skin tone, facial hair, glasses), create a character model sheet for a 2D fighting game. [BLOCO DE ESTILO]. Show the same character four times side by side, all at the same height and fully visible from head to feet: 1) front view standing neutral, 2) three-quarter view, 3) side profile facing right, 4) fighting stance facing right. Outfit: [ROUPA DA TABELA]. Ignore any cropping, other people, checkerboard pattern or logos in the reference. All four figures must be exactly the same design.

Quando houver folha piloto aprovada, acrescentar: *"Match the art style, line weight, shading and proportions of the attached style reference sheet exactly."*

## Golpes de cada personagem

### 01 — Júlio Balestrin

**Arquétipo:** brigão de perto; lento, pesado e muito forte. Base larga, punhos altos e impacto com sensação de peso.

- **Supino Humano:** aproximação (2), agarrar (3), levantar acima da cabeça (3), três repetições (6 alternados), preparação do arremesso (2), arremesso (3) e recuperação (2). Oponente em camada separada.
- **Pré-treino:** sacar shake (2), beber (4), pose energizada (3) e loop de buff tremendo (4). Efeito de aura e shake separado.
- **SUPER — Dia de Perna:** pose inicial (3), sequência de agachamentos (8), agachamento final (3), impacto no solo (3) e vitória curta (3). Rachadura, poeira e quique do inimigo separados.

### 02 — Renato Cariani

**Arquétipo:** zoneador forte com tema de química. Gestos precisos e postura confiante.

- **Fórmula Molecular:** retirar ampola (2), preparar (2), arremessar (4) e recuperar (2). Ampola, explosão e nuvem verde venenosa separados.
- **Aula na Lousa:** invocar/montar lousa (5), escrever fórmula (4), manter escudo (loop de 4) e desmontar (3). Lousa em asset separado.
- **SUPER — Reação em Cadeia:** apontar moléculas (4), conectar cadeia (6), ativar (3), proteger o rosto (3) e pose final (3). Moléculas e explosões sequenciais separadas.

### 03 — Bistecone

**Arquétipo:** caótico; streamer movido pela live. Expressões grandes, energia rápida e gestos de apresentador.

- **Chat Spam:** abrir o chat (3), digitar/comandar (4), disparar emotes (4) e recuperar (2). Emotes e efeito de lentidão separados.
- **Donate Surpresa:** reação ao alerta (3), apontar para cima (2), queda da caixa (efeito), abrir/reagir (4 variantes de 3 quadros: cura, dano, buff e trollagem).
- **SUPER — RAID:** anunciar raid (4), comemorar (4), proteger-se da multidão (3) e pose de clipe (3). Multidão/chat em camada separada. O texto “MOMENTO ÉPICO” pertence à interface, não ao sprite.

### 04 — Eddie Murphy

**Arquétipo:** caótico e cômico, com expressões faciais muito marcadas.

- **Risada Atordoante:** inspirar (2), gargalhada crescente (6), auge (3) e recuperar (2). Ondas sonoras separadas.
- **Troca de Personagem:** transição visual (4), salto como Prof. Klump (4), queda de barriga (3) e quique/levantar (4). A variante transformada precisa de folha-modelo própria.
- **SUPER — Burro do Shrek:** chamar (4), reagir à chegada (3), dupla gesticulando (8) e conclusão exausta (3). Burro e balões/ondas de fala separados.

### 05 — Keanu Reeves

**Arquétipo:** técnico e defensivo; movimentos econômicos e precisos.

- **Lápis:** sacar (2), mirar (2), lançar (3) e retornar à guarda (2). Lápis separado.
- **Bullet Time:** guarda de parry (3), inclinação para trás (5), contra-ataque (4) e recomposição (3). Afterimages e distorção separados.
- **SUPER — John Wick:** cachorro entra (4), início do gun-fu (4), combo de 12 impactos (12 poses-chave), finalização (4) e pose com cachorro (3). Cachorro, armas, flashes e impactos separados.

### 06 — Bob Esponja

**Arquétipo:** elástico, imprevisível e irritante. Squash-and-stretch mais forte que no restante do elenco.

- **Rede de Água-viva:** sacar rede (2), balançar (3), capturar (3) e puxar (3). Rede, água-viva e choque separados.
- **Hambúrguer de Siri:** produzir hambúrguer (2); variante lançar (4) ou comer/curar (5). Hambúrguer e brilho de cura separados.
- **SUPER — Imaginação:** mãos formam arco (5), arco-íris (efeito), transformação em giz de cera (4) e movimento livre (loop de 6). Versão giz do personagem e cenário são assets próprios.

### 07 — Jesus

**Arquétipo:** suporte, cura e contra-ataque. Movimentos calmos e sem agressividade gratuita.

- **Andar sobre as Águas:** gesto sereno (3), água se espalha (efeito), deslizar (6 em loop) e parar (2).
- **Multiplicação:** erguer mãos (3), pães e peixes surgirem (efeito), cura (3) e lançamento suave (4).
- **SUPER — Dar a Outra Face:** postura (4), loop de espera (4), reação ao golpe (3), devolução em luz (4) ou cura completa sem ataque (5). Luz divina e projéteis separados.

### 08 — Ryan Gosling

**Arquétipo:** técnico, frio e econômico; expressão contida.

- **Palito no Dente:** retirar/mover palito (2), lançar (3) e pose neutra (2). Palito separado.
- **Jaqueta do Escorpião:** preparar dash (2), avanço (4), pisão (3) e recuperação (2). Rastro separado.
- **SUPER — Literally Me:** olhar para a câmera (4), ambiente neon (efeito), combo lento (8 poses-chave) e final (3). Variante bônus Ken exige folha-modelo separada, guitarra (4 poses) e onda de empurrão.

### 09 — Marina Silva

**Arquétipo:** zoneadora e controladora de arena. Gestos firmes e naturais.

- **Floresta em Pé:** tocar/apontar o chão (3), crescimento (efeito em 5), sustentar (2) e recolher (2). Árvore separada.
- **Cipó:** preparar (2), chicotear (4), prender (3), puxar (4) e soltar (2). Cipó separado.
- **SUPER — Demarcação:** erguer braços (4), floresta ocupar arena (efeito), controlar cipós (6) e pose final (3). Cipós, árvores e araras em camadas separadas.

### 10 — João Gomes

**Arquétipo:** brigão móvel com linguagem corporal de vaqueiro e piseiro.

- **Laço de Vaqueiro:** girar laço (loop de 4), lançar (4), prender (2), puxar (4) e recolher (2). Laço separado.
- **Pisada do Piseiro:** preparar passo (2), pisar/dançar (6), impacto (2) e finalizar (2). Onda no chão separada.
- **SUPER — Vaquejada:** montar/entrada (5), galopar (loop de 6), puxar/derrubar (5) e saída (4). Cavalo, poeira e sanfona/nota musical separados.

### 11 — Peter Griffin

**Arquétipo:** tanque cômico. Peso exagerado e timing de pausa longa.

- **Joelho Ralado:** cair (4), segurar joelho (3), loop “ssssss” (6), contra-ataque surpresa (3) e levantar (4).
- **Barrigada:** abaixar (2), iniciar rolamento (3), loop rolando (6), colisão (2) e levantar (4).
- **SUPER — Briga com a Galinha:** encontro (3), provocação (3), troca de golpes (12 poses-chave), atravessar cenário (6) e exaustão final (4). Galinha e destroços separados.

### 12 — Chico Science

**Arquétipo:** zoneador rítmico; movimentos sincronizados com percussão.

- **Alfaia:** levantar baqueta (2), batidas alternadas (loop de 6), batida forte (3) e recuperar (2). Alfaia, baquetas e onda sonora separados.
- **Caranguejo com Cérebro:** gesto de invocação (3), soltar (3) e comemorar (2). Caranguejo: andar lateral (6) e beliscar (3).
- **SUPER — Manguebeat:** fincar antena (5), chamar batida (4), tocar no ritmo (loop de 8) e final (3). Mangue, antena, lama e indicadores rítmicos separados.

### 13 — Caneta Azul / Manoel Gomes

**Arquétipo:** caótico e repetitivo de propósito; animação simples com timing cômico.

- **Caneta Azul:** sacar (2), lançar (3) e retornar (2). Caneta azul separada.
- **Azul Caneta:** mesma base espelhada/revertida, mas com preparação propositalmente diferente (2+3+2).
- **SUPER — Hit Viral:** preparar canto (3), cantar (loop de 8), apontar (3) e pose final (3). Notas, canetas e palavras pertencem a efeitos/interface separados.

### 14 — Sung Jin-Woo

**Arquétipo:** técnico/invocador que cresce no fim da luta. Silhueta escura e movimento muito rápido.

- **Adaga Kamish:** sacar (2), entrar na sombra (2), dash/corte (4), reaparecer (2) e guardar (2). Adaga, sombra e corte separados.
- **Autoridade do Soberano:** estender mão (3), levantar alvo (loop de 3), arremessar ao chão (3) e fechar mão (2). Aura telecinética separada.
- **SUPER — ARISE:** ajoelhar/preparar (4), dizer “Levante-se” (3), exército surgir (efeito), comandar avanço (4) e pose final (3). Igris, Beru e Tusk precisam de mini folhas-modelo e ciclos próprios.

### 15 — Nami (League of Legends)

**Arquétipo:** zoneadora aquática. Movimento fluido; a cauda substitui caminhada convencional.

- **Prisão Aquática:** girar cajado (3), formar bolha (3), lançar (4) e recuperar (2). Bolha e água separados.
- **Fluxo e Refluxo:** canalizar (3), lançar (4), receber ricochete/cura (3) e pose final (2). Projétil e brilho de cura separados.
- **SUPER — Maremoto:** fincar/girar cajado (4), convocar onda (5), sustentar (4) e recuperar (3). Onda gigante, espuma e impacto separados.


## Riscos conhecidos

- **Pessoas reais:** o gerador pode recusar ou desfigurar a caricatura (mais provável com a política, Marina Silva). Se recusar: refazer só com a descrição da tabela, sem anexar a foto, e anotar aqui.
- **Personagens com dono** (Bob Esponja, Peter Griffin, Nami, Jin-Woo) e rostos de famosos servem para um jogo privado entre amigos dentro do Bando. Distribuir fora disso exige rever esses personagens.
- **Instabilidade do gerador:** em 09/10 ele caiu com `503`. Geração é feita personagem por personagem, para uma falha não derrubar o lote.
