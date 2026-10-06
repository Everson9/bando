# Atalhos personalizáveis + apertar pra falar
2026-10-06 · bando · decidido pelo dono (4 perguntas), resto pela sessão

## Objetivo
Em Configurações → Atalhos, a pessoa grava a tecla (ou botão lateral do mouse) de cada ação de call: mutar, ensurdecer, apertar pra falar e sair da call. Os atalhos funcionam com o jogo na frente. Em Voz e vídeo surge o modo do microfone: "Detectar voz" (como hoje) ou "Apertar pra falar".

## Abordagem
- **Escuta global:** `uiohook-napi` (N-API, prebuilds win32-x64 / darwin-x64 / darwin-arm64) no processo principal (`app/main.js`). Ela só **escuta**, não engole a tecla: o jogo continua recebendo o V do apertar pra falar, igual ao Discord. Isso substitui o `globalShortcut` atual (que só avisa quando aperta e rouba a tecla dos outros apps).
- **Fluxo:** o renderer manda pro main a lista `{ação: combinação}` e se está em call (`hotkeys:set`). O main compara cada keydown/keyup/mousedown/mouseup com a lista e manda `hotkey` com `{ação, down|up}`. Fora de call nada é enviado.
- **Combinação:** código de tecla do uiohook + Ctrl/Shift/Alt/Meta, ou botão do mouse 4/5 (botão 1-3 não pode). Guardado em `localStorage` (`bando.hotkeys`). Padrões: mutar Ctrl+Shift+M, ensurdecer Ctrl+Shift+D, apertar pra falar e sair da call sem tecla.
- **Gravar:** em Configurações → nova aba **Atalhos**, cada ação tem um botão "Gravar". Ao clicar, o main entra em modo gravação e devolve a próxima tecla/botão apertado (pega até tecla que o Chromium não vê, tipo botão do mouse e Caps Lock). Esc cancela, e "Limpar" remove o atalho. Tecla já usada por outra ação é recusada com aviso.
- **Apertar pra falar:** `engine.settings.inputMode = 'voice' | 'ptt'` (aba Voz e vídeo). Em `ptt`, a trilha do mic fica `enabled = false` e o atalho down/up liga e desliga. Ao soltar, o mic fecha 200 ms depois, pra não cortar o fim da palavra. Mutar e ensurdecer continuam valendo por cima: se estiver mutado, apertar não abre. O anel de "falando" segue como hoje.
- **Fallback:** se a `uiohook` não carregar (ex.: Mac sem permissão), volta pro `globalShortcut` para mutar/ensurdecer e mostra na aba Atalhos: "Atalhos dentro do jogo precisam de permissão" (no Mac, com botão que abre Ajustes → Acessibilidade). O apertar pra falar fica funcionando só com o Bando na frente.
- **Arquivos:** `app/main.js` (escuta, gravação, IPC), `app/preload.js` (`hotkeys.set/record/on`), `app/renderer/app.js` (aba Atalhos, modo do mic, ações), `app/renderer/rtc.js` (abrir/fechar o mic no modo ptt), `package.json` (dependência + `asarUnpack` do `.node`), `.specs/DESIGN.md` (estado "gravando" do botão).

## Decisões e trade-offs
- **Push-to-talk com jogo na frente via uiohook-napi** — entra um componente nativo de terceiro no app (+~1 MB). No Mac pede permissão de Acessibilidade, e antivírus mais chato pode estranhar quem lê teclado.
- **Só escutar, não engolir a tecla** — se a pessoa puser "mutar" em V, o V também chega no jogo e no chat. Engolir exigiria hook mais invasivo.
- **Só ações de call (4)** — câmera, live, rádio, sons e chamar a galera ficam de fora (decisão do dono).
- **Modo do mic em Voz e vídeo, como no Discord** — mais uma opção na tela de voz; em troca, não confunde mic aberto com tecla.
- **Atalhos guardados no PC (`localStorage`), não na conta** — trocar de PC perde a configuração; em troca, não mexe no servidor.
- **Só valem em call** — fora de call nada dispara (menos risco de mutar sem querer).

## Riscos e perguntas em aberto
- Build do Mac universal com módulo nativo: o electron-builder precisa juntar `prebuilds/darwin-x64` e `darwin-arm64`. Se reclamar de arquivo de uma arquitetura só, vai precisar de `mac.x64ArchFiles`. Só dá pra saber rodando o CI.
- `electron-builder` pode tentar recompilar o módulo (`npmRebuild`): com prebuild N-API não deveria, mas pode exigir `npmRebuild: false`.
- Jogo rodando como administrador no Windows: um app comum não recebe as teclas dele (limite do Windows, o Discord tem o mesmo). Não tem conserto sem rodar o Bando como admin. Vai como aviso na aba.
- Antivírus/anticheat (Vanguard, EAC) costuma aceitar hook de teclado de nível usuário, como o do Discord, mas não dá pra garantir sem testar no PC de vocês.
- Não testado aqui: Mac real (permissão de Acessibilidade).

## Fora de escopo
- Atalhos para câmera, live, rádio, sons, chamar a galera, trocar de sala.
- Atalho que toca um som específico do soundboard.
- Combinação de várias teclas que não seja modificador + 1 tecla (ex.: "A+B").
- Engolir a tecla (impedir que chegue no jogo).
- Sincronizar atalhos entre PCs pela conta.
- Som de "clique" ao abrir/fechar o mic no apertar pra falar.
- Linux.

## Como se prova que ficou pronto
- e2e: grava atalho via IPC simulado, simula down/up de apertar pra falar e confere `track.enabled` abrindo e fechando (com o atraso de 200 ms), e que mutado não abre.
- e2e: tecla repetida em duas ações é recusada, e "Limpar" remove.
- No PC daqui: `uiohook` carrega no Electron 33 empacotado (`npm run instalador`) e um Mouse 4 / V reais disparam com outra janela em foco.
- CI: build Win + Mac universal passa com o módulo nativo.
- Aba Atalhos revisada contra o piso de legibilidade (corpo ≥15px, peso ≥600) e sem animação nova fora da escala.
