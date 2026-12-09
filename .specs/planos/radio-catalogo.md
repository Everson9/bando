# Rádio: catálogo do bando (mais tocadas + histórico)

09/12/2026 · pedido do dono ("por grupo ter um catálogo de música mais escutadas e histórico, visualmente
legal"). Dono ausente: decisões técnicas e de produto tomadas pela sessão, listadas abaixo.

## Objetivo
No painel da Rádio, além da fila, duas abas por bando: **Mais tocadas** (ranking por número de vezes
que tocou) e **Histórico** (o que tocou por último, com quem pediu e quando). Um clique põe a música
de volta na fila. O painel deixa de crescer sem fim: cabeçalho, tocando agora e campo ficam presos, só
a lista da aba rola.

## Decisões
- **Conta "tocou" quando a música começa** (`musicNext` escolhe a próxima), no bando dono da sala.
  A mesma música no mesmo bando não conta de novo dentro de 10 min (repetir fila/música não infla).
- **Guardado numa linha só por bando** (`kv` `musiccat:<guildId>`, JSON): até 300 músicas e 50 no
  histórico. Custo: 1 linha escrita por música começada (cota do Durable Object: 100 mil/dia).
  Cheio: sai a de menos toques e mais antiga.
- **Chave da música**: id do YouTube; música do Spotify sem vídeo ainda usa `título|artista`.
- **Ler**: `music:catalog { guildId }`, só membro do bando. Pedido quando a aba abre, sem push.
- **Tocar de novo**: o app usa o `music:add` de hoje (link `youtu.be/<id>` ou o nome + artista);
  precisa estar na call, como sempre.
- **Visual**: abas no estilo `.pk-tabs` que já existe. Mais tocadas: posição grande (1º-3º em
  `--accent`), capa, título, artista, "N×". Histórico: capa, título, "pedido por X · há N min".
  Botão ▶ aparece no hover/foco (mesmo padrão da fila). Sem animação nova: lista vista toda hora.

## Fora de escopo
- Apagar item do catálogo, catálogo por pessoa, curtir/favoritar, estatística por tempo ouvido.
- Importar histórico antigo (começa vazio a partir do deploy).
- Mudar o Assistir junto.

## Junto (pedido do mesmo dia)
- Toast com teto de 3 e "×N" pra texto repetido: spam de soundboard com a call fora da tela
  empilhava um toast por som subindo a janela inteira. Balão de som: um por quadrado.
