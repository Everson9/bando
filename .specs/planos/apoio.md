# Apoiar o Bando (Pix por QR code, selo de apoiador)
13/10/2026 · bando · decisões de produto: dono (4 respostas); técnico: sessão. Pesquisa: agente de 13/10
(anúncio premiado descartado; Pix automático por API fica pra depois).

## Objetivo
Uma aba "Apoiar o Bando" mostra um QR code Pix fixo da chave do dono, pra quem quiser ajudar com os custos.
Quem apoia ganha o selo "★ Apoiador" ao lado do nome (Galera, chat, card de perfil) e o nome em dourado no chat
por 30 dias a cada apoio. O dono confere o Pix no extrato e libera o selo com um clique no app.

## Abordagem
**Servidor (`web/src/worker.js`)**
- Configuração por `--var` no deploy (não é segredo: é o que aparece pra quem paga): `PIX_KEY` (chave
  aleatória do dono), `PIX_NAME` (nome que o banco mostra, até 25 letras), `PIX_CITY` (até 15). Vai pro app no
  bootstrap (`pix: { key, name, city }`); sem `PIX_KEY`, a aba diz "Apoio ainda não ligado".
- Dono do app = `APP_OWNER` (`--var`, o username, hoje `everson`). Op nova `apoio:marcar { userId }`: só a conta
  `APP_OWNER` pode; soma 30 dias em `user.apoioAte` (a partir de agora ou do fim do atual, o que for maior) e
  guarda `apoioN` (quantas vezes). Op `apoio:tirar { userId }` pra corrigir engano. Avisa com `user:update`.
- `publicUser` passa a mandar `apoioAte`. Nada de checagem a cada mensagem: o selo e a cor são decididos na tela
  com `apoioAte > agora` (venceu, some sozinho, sem tarefa agendada).
- Freio: as duas ops entram no `profileLimit` (20/min) e no `WRITE_COST`.

**App**
- Aba nova em Configurações: "Apoiar o Bando": texto curto (o Bando é grátis, o servidor tem custo, apoio é
  voluntário), o QR code Pix (BR Code estático gerado no app: EMV + CRC16, sem valor fixo, a pessoa escolhe o
  valor no banco), botão "Copiar código Pix" (copia e cola), e o que a pessoa ganha. Também um item "Apoiar o
  Bando" no menu do próprio nome.
- QR: biblioteca pequena de gerar QR copiada pra `app/renderer/vendor/` (MIT, sem rede); o código Pix é montado
  em `app/renderer/pix.js` (função pura, testável).
- Selo "★ Apoiador" (cor `--warning` #FAB219, dourado já existente na paleta) ao lado do nome na Galera, no chat e no
  card de perfil; nome dourado no chat enquanto `apoioAte > agora`.
- Clique direito numa pessoa, **só pra conta dona do app**: "Marcar como apoiador (+30 dias)" e, se já for,
  "Tirar apoiador". Toast "Fulano é apoiador até dd/mm".
- No card de perfil: "Apoiador até dd/mm" pra quem vê.

## Decisões e trade-offs
- **QR code fixo, sem API** (dono) — zero taxa e sem CNPJ, mas o app não sabe sozinho quem pagou: o dono libera à mão.
- **Selo + nome dourado** (dono) — sem emojis exclusivos nesta versão.
- **30 dias por apoio, somando** (dono) — quem para de apoiar perde o selo sozinho; apoiar duas vezes no mesmo mês
  dá 60 dias.
- **Liberação por botão no app, só pro dono** (dono) — precisa do PC; não tem painel web.
- **Chave e dono por `--var` no servidor** — trocar de chave não precisa de versão nova do app, só deploy.
- **Selo decidido na tela pela data** — quem estiver com o relógio do PC muito errado vê o selo vencer na hora
  errada (usa o relógio do servidor que o app já sincroniza, `game.offset`, quando houver).

## Riscos e perguntas em aberto
- O dono precisa criar uma **chave aleatória** no banco e informar nome/cidade exatos (o banco recusa QR com
  nome muito diferente? Em geral só mostra; testar com 1 Pix de R$ 1).
- Legal: com mimo em troca, a Receita trata como venda, não doação; com valores pequenos entra no carnê-leão
  (isento até R$ 5 mil/mês desde 2026). Texto da aba vai dizer "apoio voluntário" e que o selo é um obrigado.
  Reembolso: quem pedir em até 7 dias recebe de volta e perde o selo (direito de arrependimento).
- Pix devolvido por golpe (MED, até 80 dias) não avisa o app: o dono tira o selo à mão se acontecer.
- Nome dourado precisa passar no piso de contraste (#FAB219 sobre o fundo do chat #1C1F26 ≈ 9:1, ok).

## Fora de escopo
- Anúncio em vídeo premiado (pesquisa: viola o AdSense, nenhuma rede aceita 25 usuários, < US$ 10/mês).
- Pix automático por API (Mercado Pago) com webhook; liberação automática.
- Emojis exclusivos, balão de fala customizado, VIP permanente, níveis por valor.
- Ranking de quem mais apoiou, meta de arrecadação na tela, histórico de pagamentos.
- Nota fiscal, MEI, termos de uso completos (só o texto curto da aba).

## Como se prova que ficou pronto
- Teste de unidade do `pix.js`: o código gerado bate com um BR Code de referência (CRC16 certo) e um app de
  banco lê o QR (teste manual do dono com R$ 1).
- Teste do servidor: `apoio:marcar` pela conta dona soma 30 dias (e 60 na segunda vez); por outra conta é
  recusado; `apoio:tirar` zera; `publicUser` traz `apoioAte`.
- Teste de tela (app real): a aba mostra o QR e copia o código; a conta dona vê "Marcar como apoiador" no clique
  direito e as outras não; o selo aparece na Galera, no chat (nome dourado) e no card; com `apoioAte` no passado
  o selo some.
- `test/perfil.js` e `test/perfil-tela.mjs` seguem verdes.
