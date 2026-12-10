# Changelog

## 0.2.58 — 2026-12-10

### Novo
- **Mac (macOS 15 ou mais novo): transmitir pela janela do próprio Mac.** Em *Transmitir*, o Mac abre a janela dele pra escolher a tela ou janela; não precisa mais ligar o Bando em *Gravação de Tela* nos Ajustes. Durante a live, *Trocar tela ou janela* abre a janela do Mac de novo. Se ela falhar, o Bando volta pro seletor dele.

### Corrigido
- **Mac: permissão antiga travando mic ou tela.** Uma vez por versão, se o mic ou a gravação de tela estiverem negados, o Bando limpa a permissão antiga dele e o Mac pergunta de novo, com o botão que leva direto à chave certa.

## 0.2.57 — 2026-12-10

### Corrigido
- **Mac: permissão do microfone pedida sem parar e lista de telas vazia na live.** O app do Mac saía sem assinatura, e sem ela o macOS não guarda a permissão que a pessoa dá. Agora o app sai assinado: o macOS pergunta o microfone uma vez por versão e lembra.
- **Mac: transmitir a tela sem a permissão de Gravação de Tela.** Em vez de "Nada aqui.", o seletor explica o que falta e tem o botão *Abrir Ajustes*. Depois de ligar o Bando lá, é só abrir o app de novo.

### Por dentro
- O build do Mac confere a assinatura do app dentro do .zip e do .dmg; o teste de atualização no Mac confere que a versão nova chega assinada.

## 0.2.56 — 2026-12-09

### Novo
- **Rádio: catálogo do bando.** Abas *Fila · Mais tocadas · Histórico*: ranking das músicas mais tocadas no bando e o que tocou por último, com quem pediu. Um clique põe de volta na fila. Só a lista rola; o topo do painel fica parado.
- **Soundboard: som por link.** "Adicionar som" aceita link de página do Myinstants ou link direto de áudio (.mp3, .ogg…), além do arquivo do PC. (por Arthur Bernardo)
- **Mac atualiza sozinho.** O botão de atualizar baixa a versão nova, confere, troca o Bando em Aplicativos e reabre. Antes ele só baixava o .dmg no navegador e o app velho continuava aberto.

### Corrigido
- **Mac: pedido de permissão do microfone repetido (~200 vezes) ao entrar na call.** O app reabria o mic sem parar quando o macOS ainda não tinha liberado; agora pergunta uma vez e tenta de novo no máximo 3 vezes a cada 30 s.
- **Avisos empilhando pela tela.** No máximo 3 avisos ao mesmo tempo; o mesmo aviso repetido vira "×N" (soundboard tocado muitas vezes com a call fora da tela).
- **Live preta:** a vigia que religa uma live sem imagem nunca rodava (erro a cada 2 s); agora roda, só em vídeo visível.

### Por dentro
- Repositório público; CI em todo PR (sintaxe, testes, varredura de segredo) e testes em Mac de verdade (atualização de ponta a ponta e mic).
- Instaladores de Windows e Mac compilados no GitHub Actions (`scripts/release-github.js`).
