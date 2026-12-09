# Som do soundboard por link (Myinstants + qualquer .mp3)
03/12/2026 · bando · decisões de produto: dono (2 respostas); técnico: sessão.

## Objetivo
No soundboard, "Adicionar som" deixa de abrir direto o seletor de arquivo e abre uma janelinha com dois
caminhos: colar um link (página de som do Myinstants ou link direto de áudio de qualquer site) ou escolher
arquivo do PC. O link vira o mesmo "Novo som" de hoje (corte de 10 s, nome, emoji, Salvar), com o nome já
preenchido quando vier do Myinstants.

## Abordagem
**Processo principal (`app/main.js` + módulo novo `app/sound-link.js`)**
- IPC `sound:fromLink(url)`, no mesmo molde do `yt:playlist`: baixa no processo principal (o Myinstants
  não manda cabeçalho CORS, então o renderer não consegue baixar sozinho). **Feito com `http`/`https` do
  Node (`pinnedFetch`), não `net.fetch`** (revisão 03/12): cada redirecionamento volta pra ser conferido, e o
  socket só conecta no endereço que acabou de ser conferido (sem brecha de DNS rebinding).
- Regras do link (funções puras em `sound-link.js`, testáveis sem rede):
  - Só `http:`/`https:`, até 500 caracteres, sem usuário/senha na URL, porta padrão.
  - Recusa `localhost`, `*.local`, e IPs literais de rede privada/loopback/link-local (10/8, 172.16/12,
    192.168/16, 127/8, 169.254/16, ::1, fc00::/7). O link pode vir do chat de um amigo: o app nunca vai
    bater na rede local de quem colou.
  - Página do Myinstants (`myinstants.com/<lang>/instant/<slug>/`, com ou sem `www`): baixa o HTML
    (máx. 1 MB) e lê `og:audio` e `og:title` (tira o " - Botão sonoro"). O `og:audio` só vale se for
    `https://www.myinstants.com/media/sounds/...`.
  - Qualquer outro link: baixado como áudio direto.
- Download do áudio: redirecionamento conferido de novo contra as regras acima (manual, até 3 saltos),
  15 s sem resposta/sem bytes novos = desiste (teto total 2 min), corta em 40 MB (mesmo teto do arquivo
  local), `content-type` precisa ser `audio/*`, `video/mp4|webm|ogg` (muito áudio é servido assim) ou
  `application/octet-stream` com extensão de áudio. Devolve `{ ok, name, ext, bytes }` ou
  `{ ok: false, error }` com o texto pro toast.

**App (`app/preload.js`, `app/renderer/app.js`)**
- `bando.soundFromLink(url)` no preload.
- `addMediaFlow(g, 'sound')` abre o modal "Novo som" (passo 1): campo "Cola o link do som" (placeholder
  `myinstants.com/pt/instant/…`), botão primário "Buscar som" (Enter também), divisória "ou", botão
  "Escolher arquivo do PC", rodapé "Cancelar". Emote e figurinha seguem abrindo o arquivo direto.
- Buscar: botão vira "Buscando…" e trava; deu certo → "Abrindo…" e chama `openMediaForm(g, 'sound',
  new File([bytes], name + ext), { onError })`: o passo 1 só fecha quando o Novo som de hoje abriu; áudio
  que não decodifica mostra o erro no passo 1, com o link ainda colado. Deu errado → mensagem no
  `.form-error` do próprio modal ("Não achei som nesse link", "Esse link não é de áudio", "Áudio grande
  demais (máx. 40 MB)", "O site não respondeu"), campo segue preenchido.
- Ao abrir, se a área de transferência já tem um link http(s), ele vem colado no campo (só leitura local).

**Servidor:** nada muda. O som sobe pelo `/upload` como arquivo comum, com as mesmas travas (10 s, 200 KB,
60 por bando).

## Visual e movimento (DESIGN.md)
- Modal padrão do app (entra com `opacity` + `scale(.96→1)` 200 ms, sai sem animar). Nada novo de movimento.
- Campo `.field` de sempre; divisória "ou" 13px/600 `--muted` com linha `--line`; botões `.btn primary` e
  `.btn ghost`. Textos ≥ 15px no corpo, rótulos 12px uppercase como os outros campos.

## Decisões e trade-offs
- **Janela com 2 caminhos** (dono) — um clique a mais pra quem usa arquivo, em troca de o link ficar à vista.
- **Myinstants + qualquer .mp3** (dono) — mais flexível; o custo é o app baixar de endereço que alguém colou,
  daí a trava de rede local, prazo e tamanho.
- **Busca pelo processo principal** (sessão) — sem CORS no Myinstants, não tem outro jeito no app; segue o
  precedente do `yt:playlist`.
- **Leitura do `og:audio`** (sessão) — é o metadado público da página; se o Myinstants mudar o HTML, o link
  da página para de funcionar mas o link direto do `.mp3` segue funcionando.

## Revisão (03/12, subagente em contexto limpo; Codex não instalado nesta máquina)
13 achados. Corrigidos: área de transferência (`readText` é Promise no Electron 44), 192.0.0.0/16 inteiro
recusado (WordPress em 192.0.7x), DNS rebinding (pinnedFetch), formas IPv6 com IPv4 embutido, IPv6 literal
público, corpos de resposta abertos, DNS fora do prazo, prazo único de 15 s, User-Agent, comentário
desatualizado, passo 1 fechando antes de decodificar, `video/*`, `role=alert` com `display:none`.
Fica: fechar o passo 1 não cancela o download no processo principal (acaba sozinho em até 15 s / 40 MB);
aparelho da LAN com IPv6 global (2804:…) não é reconhecido como local.

## Fora de escopo
- Buscar sons por nome dentro do app (catálogo/busca no Myinstants).
- Importar sons em massa ou um pacote pronto de sons.
- Guardar no servidor de onde o som veio (link de origem) ou mostrar isso no soundboard.
- Comando `/som <link>` no chat e arrastar link pro soundboard.
- Link de YouTube/TikTok/Instagram (precisaria extrair o áudio de vídeo).
- Qualquer mudança no servidor ou nos limites do soundboard.

## Testes
- `test/sound-link-unit.js` (node puro): regras de URL (aceita/recusa, rede local, IP privado, porta,
  credenciais), leitura do `og:audio`/`og:title` com HTML de exemplo, limpeza do nome.
- `test/sound-link-real.js` (electron, rede): link de página do Myinstants e link direto do `.mp3` viram
  `File` decodificável; link que não é áudio dá erro certo.
- App de verdade (`npm start`): passo 1 → Novo som com nome preenchido → Salvar → som toca na grade.
