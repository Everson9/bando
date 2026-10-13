# Perfil (card, apelido por bando, personalização, atividade)
13/10/2026 · bando · decisões de produto: dono (5 respostas); decisões técnicas: sessão

## Objetivo
Clicar em alguém (lista da galera, nome ou foto numa mensagem, quadro na call) abre um card com o perfil:
faixa (imagem ou GIF), foto (pode ser GIF), nome, @, bio, cores do card, o que está jogando/ouvindo agora,
os jogos que mais joga e o que tem em comum com você. Cada um pode ter um apelido diferente em cada bando,
e o padrão é o nome do perfil. Sai tudo numa versão só (o dono escolheu assim).

## Abordagem

**Servidor (`web/src/worker.js`)**
- Conta (`user`, guardada com `store('user')`) ganha campos opcionais: `bio` (até 190 caracteres),
  `banner` (URL de arquivo, `isFileUrl`), `theme` (`[cor1, cor2]` em `#rrggbb`) e `games` (top jogos:
  `[{id, name, min}]`, no máximo 3 mostrados e 20 guardados). Conta antiga sem os campos = card com o padrão
  (faixa na cor dela, sem bio). Não precisa de migração.
- `profile:update` aceita `bio`, `banner` (`null` apaga), `theme` (`null` volta ao padrão). A foto já aceita
  GIF (o tipo já está na lista); só o app passa a deixar escolher.
- `publicUser` passa a mandar `bio`, `banner`, `theme`, `games` e `created` (pro "Membro desde"; Codex r3 #1).
- **Arquivo de outra conta (Codex r3 #4):** `avatar` e `banner` novos só valem se o arquivo no R2 for da própria
  conta (`head` → `customMetadata.owner === me.id`, o mesmo teste do `dropFiles`). Senão a op recusa.
- **Arquivo trocado (Codex #2):** hoje `profile:update` sobrescreve o `avatar` sem apagar o arquivo velho. Passa
  a chamar `dropFiles([velho], me.id)` quando `avatar` ou `banner` muda, **depois** de trocar o campo e gravar a
  conta (Codex r2 #4: antes disso `referencedKeys()` ainda vê o arquivo velho e o `dropFiles` não apaga). E `referencedKeys()` (linha ~407) passa a
  marcar o `banner` junto com o `avatar`; sem isso o sweep de órfãos apagaria uma faixa em uso.
- **Freio de escrita (Codex #4):** `profile:update` entra no `WRITE_COST` (1) e ganha limite próprio de 20 por
  minuto por conta (`limGet/limSet`). Hoje ele não tem nenhum, e um app alterado repetiria o estouro de cota do DO.
- Bando (`guild`) ganha `nicks: { userId: apelido }` (até 32 caracteres). Op nova `guild:nick { guildId, userId, nick }`:
  vale pra própria pessoa ou pra admin do bando (`g.roles[me] === 'admin'` ou o dono). `nick` vazio apaga.
  Sai do bando = o apelido some junto, nos dois caminhos: `removeMember` (expulso, banido, conta excluída) **e**
  `guild:leave` (saída própria, linha ~1592, que não passa por `removeMember`; Codex #3). Limite de 10 trocas por minuto
  por pessoa (o mesmo `limGet/limSet` do invisível). Avisa os membros com `guild:update`.
- **Atividade (jogando/ouvindo) não grava nada no banco.** Isso importa porque o DO já estourou a cota de
  escrita uma vez. Op `activity:set { game?, music? }` (`null` = parou), no máximo 1 a cada 15 s **por conta**.
- **Vários PCs da mesma conta (Codex #5):** cada socket guarda o seu (`att.activity`, com `at`), e o que os amigos
  veem é calculado por conta: o jogo mais recente entre os sockets que têm jogo, e a música mais recente entre
  os que têm música. Fechar um PC recalcula a partir dos que sobraram (não apaga o jogo do outro). O limite de
  15 s conta por conta, não por socket.
- **Limpeza sempre explícita (Codex #6):** o evento `activity { userId, game, music }` sai toda vez que o valor
  calculado da conta muda, incluindo pra vazio: quando o socket fecha, quando a pessoa fica invisível (manda vazio
  pros outros, mesmo sem ela ter pedido) e quando desliga a chave (o app manda `activity:set` vazio na hora). No
  app de quem recebe, a atividade de alguém também some sozinha quando ele vai offline (`presence` false).
  Quem entra recebe no `init` a atividade calculada de quem está online e não invisível. Vai pra `relatedIds`.
  **Ressincronizar (Codex r2 #1):** voltar do invisível manda a atividade atual pros amigos; entrar num bando
  (`guild:join`) manda a atividade de quem entrou pros membros e a dos membros online pra quem entrou.
- **Tamanho (Codex r2 #3):** `activity.game` = `{ id ≤ 64, name ≤ 64, since }`, `activity.music` =
  `{ title ≤ 100, artist ≤ 100, since }`; campo fora do formato = a op é recusada inteira.
- **Jogos mais jogados (Codex #7):** o app manda só a partida que acabou, nunca a lista inteira:
  op `games:add { id, name, min, sid }` quando o jogo fecha (uma escrita por partida). O servidor soma em
  `user.games` (até 20 jogos, os de menos minutos saem), ignora `sid` repetido (guarda os últimos 20 `sid`, então
  o reenvio depois de cair a conexão não conta em dobro) e só aceita `min` inteiro de 1 a 720 (Codex r3 #3: negativo, decimal ou texto = recusado). `id` ≤ 64,
  `name` ≤ 64, `sid` ≤ 40 só `[\w-]` (Codex r2 #3). **Reenvio de verdade (Codex r2 #2):** o `net.js` descarta o
  que é pedido offline, então a partida que acabou vai antes pra uma fila no `localStorage` do app e só sai dela
  quando o servidor responde ok; a fila tenta de novo a cada `connect`. Assim dois PCs somam
  em vez de um apagar o outro. Entra no `WRITE_COST` (1) e no mesmo limite de 20 por minuto. Não confere
  minuto por minuto (é vitrine, não ranking).

**App: detecção (`app/main.js` + `preload.js`)**
- A cada 20 s o processo principal lista os programas abertos (Windows: `tasklist /fo csv /nh`; Mac: `ps -axco command`),
  sem janela aparecendo e sem permissão extra. O `tasklist` não traz título de janela (Codex #1), então o
  Spotify é lido à parte e só quando o `Spotify.exe` aparece na lista.
- Jogo: compara com uma lista que vai junto no app (`app/games.json`: nome do executável → nome do jogo + appid
  da Steam pra capa). Começa com uns 150 jogos populares (Valorant, CS2, LoL, Fortnite, Minecraft, Roblox,
  Marvel Rivals, Wuthering Waves, GTA V, Rust, Peak, R.E.P.O...). Jogo fora da lista: botão "Adicionar jogo"
  nas configurações mostra os programas abertos e a pessoa escolhe e dá o nome (fica salvo no PC).
- Capa do jogo: imagem pública da Steam pelo appid (`cdn.cloudflare.steamstatic.com/steam/apps/<id>/header.jpg`).
  Sem appid = ícone genérico de controle.
- Spotify: Windows lê o título da janela do `Spotify.exe` com `tasklist /v /fo csv /fi "imagename eq Spotify.exe"`
  (a coluna "Título da janela"; sem PowerShell, que demora ~1 s pra abrir) (vem "Artista - Música"; pausado vem só "Spotify",
  e aí não mostra nada); Mac pergunta ao Spotify via `osascript`. Só mostra o nome da música e do artista, com
  o ícone do Spotify.
- Duas chaves nas configurações (Privacidade): "Mostrar o jogo que estou jogando" e "Mostrar o que estou ouvindo".
  Vêm ligadas. Na 1ª vez que detecta algo aparece um aviso ("seus amigos vão ver o que você joga/ouve") com
  botão de desligar.

**App: telas (`app/renderer/app.js`, `styles.css`)**
- **Card de perfil** (popover ancorado em quem foi clicado; no quadro da call abre ao lado). Clique esquerdo
  abre o card; o direito continua abrindo o menu de hoje. De cima pra baixo: faixa (GIF anima), foto grande com a
  bolinha de status, nome (o apelido do bando, se tiver), @usuário e o nome do perfil quando o apelido for
  diferente, status curto, bio, "Jogando agora" / "Ouvindo agora" (com o tempo), "Mais joga" (até 3 capas com
  as horas), "Em comum" (bandos em comum, calculado no app com os bandos e membros que ele já tem) e
  "Membro desde". Amigos em comum saiu (Codex r3 #2: o Bando não tem lista de amigos; o app só conhece as
  relações dele mesmo). Embaixo: Mensagem e Ligar. Fundo em
  degradê com as cores do `theme`, e o texto sempre sobre uma camada escura que garante contraste 4.5:1.
- **Editar perfil** (aba Conta das configurações): foto e faixa (imagem ou GIF, até 15 MB), bio, as duas cores
  do card, e a prévia do card ao vivo do lado, como no Discord.
- **Apelido:** no menu de clique direito do membro aparece "Mudar apelido" (o seu, ou de qualquer um se for admin).
  E nas configurações do bando, "Meu apelido neste bando".
- O nome que aparece no bando (galera, mensagens, call, menções) passa a ser `nick || name`, numa função só
  (`displayName(userId, guildId)`) usada em todo lugar. Na conversa privada é sempre o nome do perfil.
- Galera: embaixo do nome aparece "jogando Valorant" / "ouvindo X" quando a pessoa não estiver em sala (a sala
  continua tendo prioridade).
- GIF nas listas (galera, mensagens) anima só no hover; no card anima sempre (como o Discord, pra não pesar o PC
  de quem joga).
- Visual segue `.specs/DESIGN.md` (Barlow Condensed, tokens, piso de legibilidade e de movimento). O card entra
  com opacity + scale 0.96 a partir do gatilho, 160 ms `cubic-bezier(0.23, 1, 0.32, 1)`, e sai sem animação.
  O degrau entra na escala de movimento do `DESIGN.md`.

## Decisões e trade-offs
- **Tudo numa versão só** (dono) — demora mais pra turma testar qualquer pedaço.
- **Apelido: a pessoa + admin do bando** (dono) — admin pode zoar o apelido dos outros (é o que o Discord faz).
- **Só o apelido muda por bando; foto, faixa e bio são iguais em todo lugar** (dono) — sem foto por bando.
- **Detecção vem ligada com aviso na 1ª vez** (dono) — quem não lê o aviso mostra o jogo sem ter escolhido.
- **Atividade só em memória, sem banco** — se o servidor reinicia, a atividade some até o próximo envio (no máximo 20 s).
- **Lista de jogos dentro do app, não no servidor** — jogo novo na lista só chega com versão nova (o "Adicionar jogo" cobre o resto).
- **Jogos mais jogados contados pelo próprio app** — dá pra trapacear editando o app; não vale a pena proteger uma vitrine.
- **Capa pela Steam pública** — jogo fora da Steam (Valorant, LoL, Fortnite) fica com a capa escolhida à mão na lista (URL fixa em `games.json`) ou com o ícone genérico.
- **Spotify pelo título da janela, sem login** — sem capa do álbum e sem barra de progresso; não depende da API do Spotify (que exige app registrado e login de cada um).
- **GIF anima só no hover nas listas** — fica menos "vivo" que o card, mas não come CPU de quem joga.

## Riscos e perguntas em aberto
- `tasklist` a cada 20 s no PC de quem joga: medir o custo (esperado < 50 ms). Se pesar, sobe pra 60 s.
- Antivírus pode estranhar o app listando processos. Não deve, `tasklist` é comando do Windows, mas vale olhar.
- Mac: `osascript` pro Spotify pode pedir permissão de "Automação" na 1ª vez. Se o Mac pedir, a música no Mac vai pro "Fora de escopo" e fica só o jogo.
- Nome do executável muda com atualização de jogo (ex.: `VALORANT-Win64-Shipping.exe`): a lista vai ter que ser mantida.
- Payload do `init` cresce com bio/faixa/jogos de todo mundo: com 6-30 pessoas é irrelevante, mas não escala pra milhares.
- O GIF da faixa pode ter até 15 MB e baixa toda vez que alguém abre o card: o cache do Chromium resolve na 2ª vez, mas a 1ª pode demorar no Wi-Fi ruim.
- Apelido ofensivo feito por admin: não tem como recorrer além de sair do bando. Aceito pro tamanho da turma.

- `tasklist /v` é mais lento que o simples (consulta janela de cada processo); filtrado só pelo Spotify deve ficar curto, medir.

## Revisão do Codex (rodada 1, 13/10)
7 achados, todos aceitos e já no plano: Spotify não vem no `tasklist` simples (#1), arquivo velho não era apagado
e o sweep apagaria a faixa (#2), apelido órfão na saída própria (#3), `profile:update` sem freio de escrita (#4),
atividade com vários PCs da mesma conta (#5), atividade velha ficando na tela (#6), jogos mais jogados com dois
PCs se sobrescrevendo (#7).

## Revisão do Codex (rodada 2, 13/10)
4 achados, todos aceitos e já no plano: ressincronizar a atividade na volta do invisível e no `guild:join`;
fila local pra partida que acabou com a conexão caída; limite de tamanho nos campos de atividade e jogos; apagar
o arquivo velho só depois de gravar a conta.

## Revisão do Codex (rodada 3, 13/10, última)
4 achados, todos aceitos e já no plano: `created` no `publicUser`; amigos em comum sai (fica só bandos em comum);
`min` inteiro de 1 a 720; foto e faixa só com arquivo da própria conta. Teto de 3 rodadas atingido.

## Fora de escopo
- Amigos em comum (o Bando não tem lista de amigos).
- Foto, faixa ou bio por bando (só apelido).
- Mural de widgets, lista de desejos, pronomes, "se sua vida tivesse uma canção", placa/selo, decoração e moldura de avatar.
- Efeitos pagos tipo Nitro (nome com estilo/efeito, avatar decorado).
- Capa do álbum e barra de progresso do Spotify, outros players (YouTube Music, Deezer, Apple Music).
- Conectar contas (Steam, Xbox, Twitch, Riot) por login.
- Ranking ou competição de horas jogadas entre amigos.
- Atualizar a lista de jogos pelo servidor sem versão nova.
- Notificação "fulano começou a jogar X".
- Card de perfil na versão web/painel (só no app).

## Como se prova que ficou pronto
- Teste de unidade do servidor: `profile:update` com bio/banner/theme válidos e inválidos (texto gigante, URL externa, cor errada); `guild:nick` próprio = ok, admin no outro = ok, membro comum no outro = recusado, nick some ao sair do bando.
- Teste e2e (2 apps, `--mute-audio`): A muda bio/faixa/cores e B vê no card sem reiniciar; A põe apelido no bando 1 e B vê o apelido no bando 1 e o nome normal no bando 2 e na conversa privada.
- Teste de unidade: `games:add` com o mesmo `sid` duas vezes conta uma vez; dois PCs somam; `profile:update` e `games:add` acima do limite por minuto são recusados; trocar a faixa apaga o arquivo velho e o sweep não apaga a faixa em uso.
- Teste de atividade com 2 sockets da mesma conta: um joga X e o outro Y, fechar um mantém o outro; ficar invisível limpa no amigo na hora.
- Teste de atividade: processo falso com nome de jogo da lista faz B ver "jogando X" em até 25 s; fechar o processo some em até 25 s; chave desligada não manda nada; invisível não manda nada.
- Contagem de escritas do DO numa hora de teste com atividade ligada: não cresce com a atividade (só `games` no fim da partida).
- Conferir na tela, com o app de pé (`agent-browser`/CDP): card abre no clique da galera, da mensagem e da call; contraste do texto do card com cores claras e escuras do tema; GIF anima no card e só no hover na lista.
- Revisão de movimento (`review-animations`) e do piso de legibilidade antes de dar como pronta.
- `tasklist` medido no PC: tempo por varredura anotado no STATE.
