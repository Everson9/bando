# bando

## Contexto automático (ler no início da sessão, sem o usuário pedir)
1. Ler `.specs/STATE.md` (onde parei, próximo passo) se existir.
2. Consultar docs do projeto (CLAUDE.md/.specs) SÓ sob demanda — não carregar tudo por padrão.
3. Pergunta sobre código → usar grafo graphify (`graphify-out/`) se existir, não ler arquivos crus.
- **Vídeos trazidos pelo dono:** ler `~/Vault/bando/videos.md` se existir — links que a skill `video-nota` transcreveu e classificou pra este projeto; o `.md` completo fica em `~/Vault/_inbox/videos/`. É pauta pra discutir com o dono, não regra pra aplicar. Gatilho: "tem vídeo pra discutir".
- **Antes de codar feature nova:** feature nova, mudança de schema em banco com dado real, cobrança/assinatura, auth/permissão, migração ou integração nova com terceiro **não começa em código** — dispara a skill `plano-sob-fogo`: interrogatório de uma pergunta por vez, com `AskUserQuestion`, até fechar o `PLAN.md` em `.specs/planos/<slug>.md` (com **Fora de escopo** escrito) e o dono aprovar. Bug, ajuste de texto, rename e revisão de código pronto seguem direto, sem plano. Gatilhos: "me interroga", "testa meu plano", "planeja antes", "não codifica ainda".
- **FRONT — qualquer porta de entrada** (reparo, ajuste, restyle, reimplementação, refatoração, feature nova, tela nova, componente novo, projeto novo, ou o dono só comentando que está feio/genérico): carregar o contexto de front ANTES da primeira linha, sem o dono pedir. (1) `.specs/DESIGN.md` — paleta, escala de texto, escala de movimento, estado de componente, vazio/erro; valor visual que não está lá não se inventa no arquivo de tela. Não existe e o projeto tem front? Escrever um ANTES de mexer, extraindo do código o que já está decidido e perguntando ao dono o que falta (skill `plano-sob-fogo`). (2) `.specs/codebase/CONVENTIONS.md`. (3) Skill certa: `frontend-design` (tela/fluxo novo) · `svg-draw` (ícone, ilustração, animar elemento) · `svg-animations` (sintaxe SVG) · `animate` (motion de UI: entra/sai, hover, drawer, toast, transicao - decide SE anima antes de escrever) · `improve-animations` (auditar o movimento de tela pronta e sair com plano) · `review-animations` (revisar diff de motion) · `web-perf` (tela lenta) · `agent-browser`/`agent-browser-dogfood` (conferir depois de pronta, nunca antes). **Piso de legibilidade (todo projeto):** peso mínimo 600 (300/400 proibidos em título e botão); corpo nunca abaixo de 15px e apoio nunca abaixo de 11px; `letterSpacing` negativo no máximo -0.5px e só acima de 24px; contraste do texto principal >= 4.5:1 (cinza sobre cinza reprovado); `line-height` 1.4 no corpo. Furar o piso exige perguntar antes, com o motivo. **Piso de movimento (todo projeto):** acao vista 100+ vezes/dia ou disparada por teclado **nao anima**; entra/sai usa `ease-out` (**`ease-in` em UI e proibido**), movimento na tela usa `ease-in-out`; curva forte, nao a do navegador - `cubic-bezier(0.23, 1, 0.32, 1)` em UI e `cubic-bezier(0.32, 0.72, 0, 1)` em drawer; **UI abaixo de 300ms** (tooltip 125-200, dropdown 150-250, modal/drawer 200-500); **nunca `scale(0)`** - entra de `scale(0.9-0.97)` + opacity, popover escala a partir do gatilho (modal fica no centro); `prefers-reduced-motion` sai junto com a animacao, nunca depois. Valor de movimento decidido vira degrau da **escala de movimento** no `.specs/DESIGN.md`, nao fica solto no arquivo de tela. **O dono NUNCA digita comando nem cita nome de skill:** "faz essa feature", "muda isso na LP", "cria uma LP nova", "ta feio" - o pedido ja E o gatilho, a sessao carrega `DESIGN.md`/`CONVENTIONS.md` e as skills sozinha; e antes de dar tela por pronta ela mesma revisa o movimento (skill `review-animations`) e o texto contra o piso de legibilidade, consertando o que reprovar, sem perguntar se pode. **Medido em 08/09: a description do `improve-animations` NAO dispara sozinha** - pedido tipo "as animacoes tao ruins, me diz o que ta errado" foi respondido sem a skill. A sessao carrega ela **explicitamente** sempre que o pedido for auditar, melhorar ou reclamar de movimento ("ta duro", "ta travado", "anima feio", "audita o movimento"). **Fonte sem `DESIGN.md`:** herda o da casa — Barlow Condensed em app/produto, Poppins em LP de venda, pilha do sistema em painel interno; fonte diferente a sessão pergunta antes, com amostra do texto real. O `DESIGN.md` trava vocabulário, não composição: layout, hierarquia, o que se move e por quê é da sessão, e ela deve ousar; se a escala atrapalha, propor emenda no `DESIGN.md`, nunca contornar na tela.

## Ao encerrar / pausar (sem o usuário pedir)
1. Atualizar `.specs/STATE.md`: o que foi feito, o que ficou aberto, próximo passo.
2. Atualizar `~/Vault/pendencias.md` (seção deste projeto) — **ler o arquivo antes de escrever.** Item que já está `[x]` ou sumiu de lá foi fechado pelo dono no painel (vem carimbado *feita pelo dono no painel*): é palavra final — não reabrir nem recriar a partir do STATE; refletir o fechamento no STATE do projeto. Antes de escrever pendência nova, **reler cada `[ ]` da seção contra o que o STATE diz que foi feito hoje**: item que o STATE fecha, o vault fecha junto, com nota do que provou (commit/migration/arquivo) — senão STATE e vault discordam (aconteceu em 28/08: DPAs feitos no commit, `[ ]` no vault). O `encerra.js` cruza `[ ]` × commits × STATE e solta `AVISO` por item suspeito: responder a cada um, fechando ou dizendo por que fica, e rodar de novo com `--avisos-lidos` (sem isso AVISO é FALTA). Item novo: uma linha só, sem quebrar em 80 colunas. **Mexer nisso é pelo `pend.js`, não editando o arquivo à mão:** `node ~/Vault/scripts/pend.js listar --projeto bando` (ver o que está aberto), `pend.js feito "<trecho>" --nota "<o que provou>"` (fechar — ele recusa sem a prova), `pend.js add "<texto>" --projeto bando` (abrir, sempre na seção canônica do projeto), `pend.js pular|mover|apagar`. Ele acha o item pelo texto, para quando fica ambíguo e regenera o painel.
3. Aprendizado reusável → `~/Vault/bando/RESUMO.md` (a regra destilada, com o porquê).
4. **Rodar `node ~/Vault/scripts/sync-vault.js`.** Sem isto o vault fica só nesta máquina, sem backup no GitHub.
5. Repassar as linhas do `encerra.js` ao dono.
6. Mostrar em 3 linhas o que gravou.

## Regras de ouro
- (preencher conforme o projeto)

## Custo / upgrade de plano — vai pro PAINEL, não pras pendências
Algo que se resolve com CARTÃO e não com código (conta de loja, plano subindo de Free pra Pro,
domínio, taxa de gateway, ferramenta paga) registra na hora, sem perguntar:

```
node ~/Vault/scripts/investimento.js add "<o quê>" --projeto bando --gatilho "<o que faz o custo aparecer>" --quando agora|lancamento|crescer|futuro [--custo N --moeda USD|BRL] [--ciclo unico|mensal|anual|variavel] [--de "<plano de hoje>" --para "<plano depois>"] [--porque "<por quê>"] [--conferir]
```

Sem saber o preço: omitir `--custo` (o item fica fora das somas, e o painel diz quantos ficaram).
`--gatilho` é obrigatório. Isso **não** entra no `pendencias.md`: pendência se fecha com
código, isso se fecha pagando. O comando já regenera o painel.

**Três leituras:** `--obrigatorio` (sem isso não lança, não há decisão),
`--assinantes N` (só entra com N assinaturas ativas), ou nenhum dos dois — e aí é decisão de
produto, tomada aqui dentro e devolvida ao painel com
`investimento.js decidir "<nome>" --vale sim|nao|depois --porque "<motivo>"`.

**Gatilho "revisa os custos" / "o que eu tenho que pagar":** rodar
`node ~/Vault/scripts/investimento.js revisar --projeto bando --medir`, conferir com o dono o que só
ele sabe (preço de hoje, se a conta já existe), corrigir com `add`/`pago` e fechar em três
linhas: o que muda hoje, o que muda no lançamento, o que ainda não dá pra saber.

## Outro motor — quando NÃO é o Claude que faz
Doutrina: `~/Vault/delegacao.md`. Um lembrete mecânico dispara sozinho (hook `delegar.js hook`), mas a decisão é sua.
- **Revisar código → sempre outro motor.** `codex exec "revisa <alvo>: bug, regressão, segurança"` ou o subagente `codex:codex-rescue`. Auto-revisão é o pior caso conhecido: o autor defende o que escreveu.
- **Changelog / doc externa / versão nova → `opencode run "<pergunta>"`** (Nemotron, fora da cota do plano).
- **Dentro da Orca, delegação abre TERMINAL** (no mobile a chamada por dentro da sessão travava a tela, e delegação invisível não se audita): `node ~/Vault/scripts/delegar-terminal.js abrir codex|opencode "<tarefa>"`. Um terminal por motor, reusado na sessão; o `encerra.js` fecha o que abriu.
- **Varredura ampla → script primeiro.** Extrai e filtra com grep/script; o modelo julga a lista curta.
- **Classificar/extrair/resumir em lote → `node ~/Vault/scripts/roteador.js <classe> --prompt - --json`.**
- **Paralelo só com contrato fechado**, um escritor por pasta (worktree). `~/Vault` é compartilhado.
- **Decisão cara com mais de um caminho bom → oferecer a skill `arena`** (8 subagentes se atacam, juiz com régua): vale continuar a ideia, recorte, preço, escopo de MVP, headline. Oferecer em uma linha, nunca rodar sem o dono topar; sem fato na mesa, pesquisa antes.

## GATILHOS (agir automático, sem pedir detalhes)
- **Pendência mexe NA HORA, pelo `pend.js`** — fechou algo agora: `node ~/Vault/scripts/pend.js feito "<trecho>" --nota "<o que provou>"`; apareceu coisa nova: `pend.js add "<texto>" --projeto bando`. Não guardar pro encerramento: sessão que acaba sem "encerra" leva junto o que só estava na cabeça dela.
Se o usuário disser "encerra", "vou fechar", "fim", "tchau", "vou sair", "salva aí", "parar por aqui": rodar a rotina de encerramento INTEIRA (os 6 passos acima), sozinho. NÃO perguntar "quer que eu atualize?" — o gatilho JÁ é a autorização.
Se disser "por onde paramos", "oi", "resume": ler STATE.md e dar contexto + próximo passo.
