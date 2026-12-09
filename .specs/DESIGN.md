# Bando — DESIGN.md

App desktop (Electron) de grupo: servidores, canais de texto, canais de voz, transmissão de tela.
Uso longo, noturno, tela cheia → tema escuro único. Identidade: grafite quase preto + verde-limão
ácido como único acento (não é o roxo do Discord de propósito).

## Paleta (tokens em `app/renderer/styles.css` :root)

| token | valor | uso |
|---|---|---|
| `--bg` | `#0E0F12` | trilho de servidores, fundo base |
| `--panel` | `#15171C` | coluna de canais, membros |
| `--raised` | `#1C1F26` | área do chat, cards, inputs |
| `--hover` | `#242832` | hover de item |
| `--line` | `#2A2F3A` | divisórias |
| `--text` | `#EEF0F3` | texto principal (16:1 sobre `--panel`) |
| `--muted` | `#A3AAB6` | texto de apoio (7.5:1 sobre `--panel`) |
| `--accent` | `#C8F25A` | acento: seleção, falando, botão primário |
| `--accent-ink` | `#101208` | texto sobre acento |
| `--danger` | `#FF5C61` | sair da call, apagar, mudo |
| `--online` | `#3DDC84` | presença |
| `--live` | `#FF4D4D` | selo AO VIVO |
| `--leak` | `#7A8291` | anel fino: mic deixando passar som que não é fala (chiado, teclado, vídeo) |
| `--sq-light` / `--sq-dark` | `#6E7686` / `#3C4250` | casas do tabuleiro (joguinhos): contraste baixo de propósito, as peças é que brilham |
| `--pc-white` / `--pc-black` | `#F4F5F7` / `#101114` | pedras das damas (as peças do xadrez são o conjunto Chessnut em SVG, Apache 2.0: glifo de fonte saía borrado e com franja colorida no Windows) |
| `--warning` | `#FAB219` | status "atenção" (só no painel do dono, /painel; sempre com ícone + texto) |

## Composição (decidida em 2026-10-06, pra não ser cópia do Discord)

- **Bandos ficam no trilho de ícones à esquerda** (76px). Abas no topo foram testadas na 0.2.9 e o dono reprovou (ruim de enxergar, 2026-10-06).
- **Salas primeiro**: na coluna esquerda, as salas de voz vêm em cima como cartões (`--raised`, raio 10) mostrando quem está dentro; a sala onde estou tem borda `--accent` + filete de 3px; sala com live tem filete `--live` e "live rolando". Canais de texto vêm embaixo, em lista simples ("Canais").
- **Galera** (coluna direita): embaixo do nome, em que sala a pessoa está ("na Resenha", verde) ou "ao vivo na Resenha" (`--live`).

## Tipo

Barlow Condensed (local, `@fontsource`). Pesos: 600 corpo, 700 título/botão, 800 marca.
Escala: 11 (selo/rótulo uppercase) · 13 (apoio) · 16 (corpo/mensagem) · 18 (nome de canal no topo)
· 24 (título de modal) · 32 (tela de entrada). Corpo `line-height: 1.45`. Tracking negativo só ≥24px, máx -0.5px.
Rótulo de seção: 12px, 700, uppercase, `letter-spacing: 0.08em`.

## Raio e espaço

Raio: 6 (input/botão) · 10 (card/modal) · 14 (ícone de servidor) · 50% (avatar).
Espaço base 4: 4 · 8 · 12 · 16 · 24 · 32.

## Movimento

- Modal: entra `opacity 0→1` + `scale(.96→1)`, 200ms `cubic-bezier(0.23,1,0.32,1)`. Sai sem animar.
- Toast: sobe 8px + opacity, 180ms mesma curva.
- Anel de "falando": sem transição de entrada (feedback em tempo real), só `box-shadow` liga/desliga.
- Quadrado novo na call: `opacity` + `scale(.96→1)`, 220ms, curva de UI.
- Pessoa entrando na lista de voz (sidebar): `opacity` + `translateY(-4px→0)`, 180ms.
- Selo AO VIVO: pulso de opacidade 1.6s `ease-in-out`, **3 vezes e para** (animação infinita fazia a janela redesenhar a call inteira; custo no PC de quem joga).
- Botão de controle da call: aperto `scale(.94)` 120ms; botões normais `scale(.97)`.
- Botão de live/câmera ligados: halo verde 2.4s `ease-in-out` 2 vezes, depois anel fixo de 2px (`rgba(200,242,90,.55)`).
- Rádio: música nova na fila desliza 12px + brilho verde 1.2s; "tocando agora" troca com `scale(.97→1)` 280ms; confirmação ✓ desenha o traço em 300ms e some em 2.6s.
- Soundboard: botão do som aperta `scale(.94)` e pisca verde; balão "🔊 nome" sobe sobre o quadrado de quem tocou (2.2s).
- Card de perfil (0.2.50): entra `opacity` + `scale(.96→1)` a partir do lado de quem foi clicado (`transform-origin`), 160ms curva de UI. Sai sem animar. A prévia em Minha conta não anima.
- Hover de lista, troca de canal, mensagem nova: **não anima** (ação de 100+ vezes/dia).
- Joguinhos: peça **não anima** ao mover (lance chega do servidor, o tabuleiro redesenha). Seleção = anel `--accent` 3px por dentro; destino = bolinha `--accent` 75%; último lance = casa com `--accent` 16%; xeque = brilho `--danger` no rei.
- `prefers-reduced-motion`: corta todas.

## Estados

- Canal vazio: título grande "#canal começa aqui" + linha de apoio.
- Sem servidor: tela com dois cartões — Criar bando / Entrar com código.
- Erro de conexão: faixa fina no topo `--danger` com "reconectando…".
- Call sem vídeo: grade de avatares grandes, anel `--accent` quando fala.
- Assistir junto (0.2.35): quadrado coletivo primeiro na grade, fundo preto, embed do YouTube em cima e barra `--panel` embaixo (15px/600): ícone do YouTube, título (corta com reticências), "por Fulano", tempo `--muted` tabular ("AO VIVO" em live), botões 30px `--raised` (pausar/tocar, −10, +10, próximo, fila "+N", volume, "Sair do vídeo") — os de controle só pra quem pode. "sincronizando…" em selo escuro no canto durante anúncio/carregamento. Quem saiu vê o cartão "Vídeo rolando: título" + "Voltar pro vídeo". Na fileira de miniaturas (focus-row) a barra some. Sem animação além da de entrada de quadrado que já existe.
- Ícone de origem (0.2.35): glifo 16px nas cores da marca (YouTube vermelho #FF0000, Spotify verde #1DB954) antes do "pedido por" na Rádio (tocando agora e fila) e na barra/cartão do Assistir junto. Só indica de onde veio; nunca é botão nem link.
- Mover de sala (0.2.35, moderador): quem o moderador pode mover fica arrastável na lista da sala (cursor de mão); a sala sob o arraste ganha contorno tracejado 2px `--accent`. Sem animação (resposta direta ao gesto). Botão direito na pessoa › "Mover pra <sala>" faz o mesmo. Quem foi movido vê o toast "Fulano te moveu pra <sala>".
- Mic vazando som (0.2.33): quem manda som que não é fala (abaixo do limiar do anel verde, acima de ~-56 dBFS) por 1,5 s ganha um anel fino `--leak` (2px no avatar da grade, 1px no da lista, borda do quadrado); some 1 s depois que o som para. Nunca junto do verde (falando ganha). Sem animação: é feedback em tempo real, como o anel de falando.
- Presença: bolinha `--online` = online, cinza `#5B6270` = offline. **Invisível** (só no meu próprio avatar): anel oco `--muted` sobre `--bg` + rótulo "Invisível" (700, `--muted`) no painel do usuário e na minha linha da Galera. Escolha Online / Invisível no menu que abre clicando no meu nome (painel do usuário ou minha linha na Galera), com ✓ `--accent` na opção atual; sem animação (ação simples).
- Corte de som do soundboard (áudio > 10 s): no modal "Novo som", cartão `--bg` com forma de onda em `--raised` (84px); barras dentro do trecho `--accent`, fora `#4A5160`; janela de 10 s com borda 2px `--accent`, fundo `rgba(200,242,90,.10)`, alças de 4×26px. Clique centra, arrastar move, setas ±0,1 s (Shift ±1 s), Home/End, Espaço ouve. "Ouvir trecho" ↔ "Parar" com cursor branco de 2px correndo. **Sem animação** (arrastar é resposta direta). Som ≤ 10 s mostra só a duração + "Ouvir". Botão final: Salvar.
- Selo da live de quem transmite (linha no quadrado, sem números por padrão): "Live lisa", "PC no limite: …", "Internet apertou: …", "Ninguém assistindo ainda". Os números (resolução, fps, placa de vídeo) só aparecem com "Mostrar detalhes da live" ligado.

- Perfil (0.2.50, plano perfil.md): card de 340px (`--panel`, raio 10, sombra) com faixa de 120px (imagem/GIF, ou a 1ª cor do tema / cor da pessoa), foto 88px sobreposta com anel de 5px, e um miolo `--bg` com o texto. **Cores do perfil**: degradê das duas cores na moldura do card e o miolo vira `rgba(14,15,18,.78)` — o texto nunca fica direto sobre a cor escolhida (contraste ≥4.5:1 em qualquer cor). Nome 24/800, @ 15/600 `--muted` (com o nome do perfil quando há apelido), seções com rótulo de 12px uppercase: Sobre mim, Jogando agora (capa da Steam 92×43 + "há N min"), Ouvindo agora (glifo do Spotify 36px), Mais joga (3 capas 460:215 + horas), Bandos em comum (chips 28px), Membro desde. Capa que não carrega vira ícone de controle em `--raised`. GIF de foto anima no card; nas listas mostra o 1º quadro e anima só no hover.
- Rádio, catálogo do bando (09/12, plano radio-catalogo.md): abas `.pk-tabs` **Fila · Mais tocadas · Histórico** abaixo do volume; cabeçalho, tocando agora e campo ficam fixos e só a lista da aba rola. Mais tocadas: posição 15/800 `--muted` (1º-3º em 22px `--accent`), 1º lugar com fundo `rgba(200,242,90,.10)` → `--raised`, "N×" 14/800 à direita e filete de 2px `--accent` a 55% no pé da linha com a largura proporcional aos toques do 1º. Histórico: "pedido por X · há N min". ▶ "Pôr na fila" no hover/foco (some o N×). Vazio: ícone de música 32px `--accent` + título 16 + uma linha de apoio. Sem animação nova (lista vista toda hora).
- Toasts: no máximo 3 na tela (o mais velho sai); o mesmo texto de novo vira "×N" no que está aparecendo.
- Galera: "jogando X" / "ouvindo Y" com ícone 13px no lugar do status, quando a pessoa não está em sala (sala ganha).

## Configurações (2026-10-06)

- No máximo 3 escolhas visíveis por controle. A padrão leva o selo `Recomendado` (`.rec-tag`, mesmo visual do `.cam-tag`: 11px, 800, uppercase, `--accent` sobre `--hover`). Nos atalhos o selo diz `Padrão`.
- Palavra técnica (Mbps, fps, resolução, GPU, servidor) só aparece dentro de "Opções avançadas" ou com "Mostrar detalhes da live" ligado.
- "Opções avançadas" é `<details class="advanced opts">`, uma por superfície. O resumo é 15px/700 `--muted` (vira `--text` no hover), com ▸/▾. Começa fechado, abre na hora sem animação (ação simples e frequente) e lembra aberto/fechado por PC (`LS adv:<id>`).
- Linha de qualidade da live: `.presets.three` (3 colunas). A qualidade exata fica no avançado.
