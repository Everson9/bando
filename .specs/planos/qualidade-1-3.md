# Qualidade 1-3: som só do jogo na live, aviso de internet oscilando, medidas do que sobrou
13/10/2026 · bando · decisões de produto: dono (2 respostas); técnico: sessão. Origem: arena de qualidade
(scratchpad/arena-qualidade, vencedora a004), itens 1, 2 e 3.

## Objetivo
Quem faz live de uma janela (o jogo) passa a mandar só o som daquele programa, sem Spotify, notificação ou
YouTube vazando. Quem tem a internet oscilando (voz chegando atrasada, sem perder pacote) passa a saber que é
ele. E o relatório da call passa a dizer o tamanho dos buracos na voz, quanto a live congela pra quem assiste
e se o PC codifica AV1, pra decidir com número se vale a cópia dupla da voz e o AV1 (itens 4 e 5 da arena).

## Abordagem

**1. Som só do jogo (Windows 10 2004+ e 11)**
- `app/native-audio.js`: `startNativeAudio({ pid, include })`. Hoje chama `c.start(pid, false)` (exclui a
  árvore do Bando); com `include: true` chama `c.start(gamePid, true)` (só a árvore do processo do jogo).
  O resto (porta, reinício após sleep, READY_MS) fica igual.
- PID da janela: a fonte do `desktopCapturer` é `window:<HWND>:0`. Um comando no main (`audio:pidOf`) roda
  PowerShell sem janela, uma vez no início da live: `Get-Process | ? MainWindowHandle -eq <HWND>`; sem
  resultado, `Add-Type` com `GetWindowThreadProcessId` (user32). PID inválido, PID do próprio Bando ou erro:
  `null`.
- `app/capture.js` / `app/renderer/live-audio.js`: modo de áudio novo `'game'`. Janela + som ligado + escolha
  "Só do jogo" → `game` (nativo com include). Sem PID, ou o nativo falhou ao iniciar → cai no modo de hoje
  (PC inteiro menos o Bando) com toast "Não achei o som desse programa: a live leva o som do PC".
- Picker (`openScreenPicker` em `app/renderer/app.js`): embaixo da chave "Som do PC", quando a escolha é
  uma janela, um seletor de 2 opções "Só do jogo" (padrão) / "PC inteiro", lembrado no PC
  (`LS liveAudioScope`). Tela inteira: some o seletor e fica "PC inteiro". Mac: nada muda.
- Sem troca automática no meio da live. Trocar de modo = escolher de novo no Transmitir.
- Relatório: `live.audio` ganha `scope: 'game'|'pc'` e `fallback` quando caiu pro PC inteiro.

**2. Aviso de internet oscilando (só pra própria pessoa)**
- `app/renderer/app.js`, no laço de 4 s que já ajusta a folga por amigo (`tuneVoiceBuffer`): se 2 ou mais
  amigos estão com folga ≥ 300 ms ao mesmo tempo por 60 s seguidos, o problema é a chegada no meu PC
  (atraso/rajada), não um amigo só. Toast: "Sua internet tá oscilando: a voz da galera chega atrasada pra
  você. Cabo ou Wi-Fi 5 GHz resolvem." No máximo 1 vez a cada 10 min, nunca nos primeiros 60 s da call.
- Nada vai pro servidor. Os avisos que já existem (perda ao receber, perda ao enviar, filtro leve) ficam.

**3. Medidas no relatório (nenhuma escrita a mais: só campos no relatório que já sai)**
- Por amigo (`statsSummary` em `app/renderer/rtc.js`, áudio recebido): `gapMs` = buraco médio
  (`concealedSamples / concealmentEvents / 48`, em ms) e `gaps` = nº de buracos.
- Live assistida (vídeo recebido): `freezeMs` (`totalFreezesDuration`) além do `freezes` que já existe.
- Por PC, uma vez por execução: `av1` = `navigator.mediaCapabilities.encodingInfo` (type `webrtc`,
  `video/AV1`, 1280x720 30 fps) → `{ ok, smooth, powerEfficient }`, e o mesmo pra decodificar
  (`decodingInfo`). Vai em `data.pc.av1`.

## Decisões e trade-offs
- **Janela = "Só do jogo" por padrão, dá pra trocar** (dono) — jogo que toca o som por outro programa (raro)
  sai mudo até a pessoa trocar pra "PC inteiro".
- **Aviso só pra própria pessoa** (dono) — a galera não fica sabendo por que a voz dela está ruim.
- **PID pela janela via PowerShell no início da live** — 0,6 a 2 s a mais pra começar a live de uma janela;
  sem módulo nativo novo.
- **Tela inteira fica "PC inteiro"** — não tem como saber qual programa é o jogo numa tela inteira.
- **Sem troca automática no meio da live** — se o jogo trocar de processo (alguns launchers), o som some até
  transmitir de novo.
- **Aviso por folga ≥ 300 ms em 2+ amigos** — quem tem só um amigo ruim não é avisado (o problema é do amigo).
- **AV1 medido, não ligado** — a decisão de ligar fica pra depois, com os números.

## Riscos e perguntas em aberto
- `MainWindowHandle` não acha janelas que não são a principal do processo; o `Add-Type` resolve, mas compila
  C# (~1-2 s) e pode ser bloqueado por antivírus/política de PowerShell. Sem PID, cai no modo de hoje.
- Jogos com anticheat (Valorant/Vanguard, EAC) podem bloquear o loopback por processo? O modo exclude de hoje
  já captura o som deles sem problema; o include mira o mesmo processo. A testar com um jogo real.
- Jogo cujo som sai de um processo irmão (não filho) do da janela fica mudo no "Só do jogo".
- Limiar do aviso (300 ms, 2 amigos, 60 s) é chute calibrado nos relatórios do W do GP; pode irritar ou não
  disparar. Ajustar com os relatórios.
- `concealmentEvents` e `totalFreezesDuration` existem no Chromium 152? (Estão na spec e no Chrome há anos;
  confirmar no teste.)

## Fora de escopo
- Mac (o módulo nativo é só Windows).
- Escolher manualmente um programa diferente da janela compartilhada (ex.: som do Spotify na live de um jogo).
- Trocar o modo de som no meio da live sem reiniciar a transmissão.
- Mostrar pros outros que alguém está com a internet oscilando.
- Cópia dupla da voz (RED-2), AV1 ligado, teste do motor nativo, vigia do DRED (itens 4-7 da arena).
- Qualquer pesquisa ao fim da call.

## Como se prova que ficou pronto
- Teste com 2 apps de teste: live de uma janela que toca um tom (ex.: página com oscilador num Chromium à
  parte) + outro programa tocando outro tom: com "Só do jogo" quem assiste ouve só o primeiro (o outro
  ~-90 dBFS); com "PC inteiro", os dois.
- PID não encontrado (janela inventada): a live sai com o som do PC e mostra o toast de fallback.
- Tela inteira: seletor não aparece, som do PC como hoje.
- Aviso: folga de 2 amigos forçada ≥ 300 ms por 60 s mostra o toast uma vez; um amigo só não mostra.
- Relatório da call real (`test/relatorio-pc.mjs`) traz `gapMs`, `gaps`, `pc.av1`; live assistida traz
  `freezeMs`.
- Testes que já existem seguem verdes: `test/live-audio-echo.js`, `test/native-audio-unit.js`,
  `test/relatorio-pc.mjs`, `test/perfil-tela.mjs`.
