# STATE

## 19/10 noite (encerramento): 0.2.55 PUBLICADA (tag v0.2.55 = 525e5e0; Windows publicado; Mac no Codemagic build 6ad6a6ccd107fa6cb21fc20e, publicado por script em background)
- Leva: queda do pc de receber do SFU com voz direta de pé reabre só ele (máx 2/min; sem voz nele nem puxando); freio de upload da voz direta (RTT médio > 600 ms ou perda > 10% na maioria dos links por 15 s: voz sobe 1x pro SFU por 10 min, dobrando; link segura 4 s na troca; cópia do SFU fecha quando ninguém precisa). test/voz-direta.js passos 1d e 3b, TUDO OK. Revisão por subagente Claude: 5 achados, todos corrigidos (41c2c21). Sem deploy do servidor.
- Decisões do dono 19/10: aviso de app velho DESCARTADO; ping de luta pulado; Phaçanha atualiza se quiser; e-mails fechados até ter domínio; limpar o temp do Claude do dinasty-studio (3,2 GB) fica com ele.
- Disco: apagados dist/ (628 MB) e cache do npm (988 MB). assets/ (976 MB, arte original, fora do git) mantido.
- **Aberto:** só monitorar câmera em call real de 3+ pelos relatórios. Dono volta "num dia cheio" pra isso.
- **Próximo:** ler relatórios da 0.2.55 (vozFlags, voz.freios no relatório, sfu-fallback deve cair bastante); se o Mac não estiver em release/latest.json (wrangler r2 object get bando-files/release/latest.json --pipe --remote), rodar o publicar do Mac.

## 19/10 noite: 0.2.54 PUBLICADA (Windows e Mac pelo Codemagic build 16; tag v0.2.54 = 05f8ef4)
- Leva: luta 2ª seguida (135ef84), live preta (195d9cd), Sensibilidade do mic com piso -70 dB depois de 1 s (71fdf00), correções da revisão (6fb712d: pacote de luta sem mid de app 0.2.53 com tick muito à frente é descartado; vigia do vídeo preto parada com app minimizado e relatório com uid).
- Codex sem créditos (dono não pagou): revisão por subagente Claude em contexto limpo, 5 achados, 4 corrigidos; o 5º (início da primeira palavra depois de silêncio longo pode perder ~10-20 ms) fica de olho.
- Sem deploy do servidor (worker igual ao d7961637). Testes: voz-direta TUDO OK, sim-luta TUDO OK, luta-rollback, vad-gate-unit.

## 19/10: Sensibilidade do mic não mudava o vazamento (71fdf00, não publicada)
- Causa: o portão de voz fechado só abaixava 30 dB (piso pras pausas entre palavras); barulho alto passava atenuado e contava como vazamento, e o slider só mexe no limiar de abrir. Agora, 1 s fechado, desce até -70 dB; pausa curta mantém -30. test/vad-gate-unit.js verde (2 casos novos).
- Fila pra próxima versão (nada publicado desde a 0.2.53): luta 2ª seguida (135ef84), live preta (195d9cd, falta rodar test/voz-direta.js com o dono fora do jogo), mic (71fdf00). Codex antes de publicar.

## 15/10 tarde (/loop, dono fora): luta que congela no começo CORRIGIDA (135ef84, não publicada)
- Causa: na luta seguinte a sessão da luta anterior seguia viva (fase open guarda pro resultado), tickava e mandava ack da luta velha pelo canal novo; a sessão nova do outro achava que eu tinha o quadro 0 dele e nunca mandava. Os dois param no quadro 8 (luta-trava 16:43, WDOTEEMO x WDOBLIZ: ultimoRemoto -1, ackDeles 0). Também explica o "congela no começo" do W do GP.
- Correção em mesa.js: sessão velha cai quando começa partida nova; pacotes levam mid e só vão pra sessão daquela partida. test/sim-luta.js agora joga 2ª luta seguida (falhava antes, verde depois); luta-rollback verde. Precisa os dois lutadores na versão nova pra valer inteiro.
- Call 16:37: todos perderam o windows1064bit (TU NAO E DE NADA, CPU 51%); 16:39 o app dele caiu pro P2P por silence (backoff 30 s derruba a call toda pra P2P via cap). Não mexido: proposta pro dono (falha de 1 não derrubar todos). WDANAMI já está na 0.2.53 e a call com ele ficou em SFU até 18:45, quando o sfu-pull dele caiu (pc disconnected) com a voz direta inteira de pé e a call toda foi pro P2P: falha só do pull (sem voz nele) não devia derrubar a call — proposta pro dono. Histórico de sfu-fallback: windows1064bit 5, jackson 6. 18:11 WDOWW caiu da internet (todos perderam ele junto), sem efeito na call. Dono (WDOTEEMO) em TURN depois de reiniciar o PC.

## 14/10 noite (encerramento): monitoramento das calls da 0.2.53
- Achados completos em `.specs/monitor/2026-10-14.md`; vigia de relatórios agora em `scripts/vigia.js` (só leitura, guarda os vistos no temp). `wrangler tail` fecha sozinho em ~1 h: não serve pra vigiar.
- **Picote de hoje:** call de 5 ficou P2P (malha) — toda call com o WDANAMI fica P2P (suspeita: app velho sem SFU). Na malha cada um sobe a voz 4x e o upload fraco do WDOBLIZ engarrafou (RTT do áudio de saída 2-4 s, gapMs 144 ms vs 11-15 dos outros).
- Servidor d7961637: op admin `users` traz `ver` (versão do app de cada socket). Phaçanha na 0.2.45. WDANAMI não estava online pra conferir.
- **Próximo:** (1) conferir versão do WDANAMI quando entrar; (2) decidir com o dono as 3 melhorias: aviso de app velho na call, freio de upload na voz direta, gapMs sem o tempo de link caído; (3) câmera em call 3+ ainda não vista na 0.2.53.

## 14/10 ~17h25: 0.2.53 PUBLICADA (servidor faf0a330; Windows local; Mac pelo Codemagic build 15; tag v0.2.53 = 15a2f45)
- Leva: som "Só do jogo", aviso de internet oscilando, medidas gapMs/freezeMs/pc.av1, Apoiar o Bando (Pix ligado), câmera com voz direta, correções do Codex. Deploy com 4 em call (ok do dono): ninguém caiu.
- Testes com o dono fora: som-do-jogo verde; voz-direta TUDO OK (passo da câmera passa); live-audio-echo 23/27 inconclusivo (tons baixos, leituras instáveis; caminho exclude sem mudança desde 0.2.52).
- Bitrise sem créditos (de novo) e GitHub Actions sem cobrança: Mac pelo Codemagic via API, Windows `npm run instalador` local (memória `mac-bitrise`).
- **Próximo:** ver na próxima call de 3+ se a câmera aparece pra todos; WDOBLIZ ligar "Quando eu falo"; ler `gapMs`/`pc.av1`/`luta-trava` nos relatórios da 0.2.53; ping em luta real.

## 14/10: Apoio configurado (c3fe149)
- Dono escolheu chave de celular (avisado que fica visível no QR): `+5581986650773`, `EVERSON JOSE`, `RECIFE`. Anúncio descartado de vez pelo dono (fica só o apoiador).
- **Câmera sumida (1181e88):** em call de 3-8 com voz direta, `remoteStream` só usava a câmera do SFU com `active === 'sfu'`; com `'voz'` voltava null (ícone sim, vídeo não). Corrigido + slot `inactive` de live não assistida volta a `recvonly` em `forgetStream`. Passo 1c novo em `test/voz-direta.js` (passou 14/10).
- Codex revisou v0.2.52..HEAD: 3 achados corrigidos no mesmo commit (troca de janela em "Só do jogo" segue o PID novo, `gapMs` consistente, aviso de oscilação só com buraco no último minuto). Codex não roda o segundo motor (Acesso negado), sem efeito.
- Relatórios 14/10: WDOBLIZ com mic vazando 79-92% (0.2.50/0.2.52); WDOGP é o amigo que mais some (`unheard`/`disconnected`) pros outros.
- Vars agora em `web/wrangler.jsonc` (`vars`): SFU_TESTERS, SFU_ENABLED, APP_OWNER, PIX_*. **Deploy é só `npx wrangler deploy`, sem `--var`.** Dry-run conferido.

## 13/10 noite (encerramento): main tem 3 commits NÃO publicados depois da 0.2.52
- **Som só do jogo na live** (5c358a2, plano `.specs/planos/qualidade-1-3.md`): janela compartilhada + som = só o processo daquela janela e filhos (loopback include do addon; PID pela janela via PowerShell no main, `audio:pidOf`); seletor "Só do jogo / PC inteiro" no Transmitir (`LS liveAudioScope`); sem PID cai no modo de hoje com toast. `test/som-do-jogo.js` verde (jogo entra, outro programa -72 dB). **Falta:** `test/live-audio-echo.js` com o dono FORA (toca som; 24/27 com volume baixo foi inconclusivo por causa do som do PC dele).
- **Aviso de internet oscilando** (2+ amigos com folga >= 300 ms por 60 s, só pra pessoa) e **medidas** (`gapMs`/`gaps` por voz, `freezeMs` por vídeo, `pc.av1`, `live.audio`) no mesmo commit.
- **Apoiar o Bando** (fd3e65d, plano `.specs/planos/apoio.md`): aba com QR Pix estático (`app/renderer/pix.js` + `vendor/qrcode.js`), selo ★ e nome dourado por 30 dias, só o `APP_OWNER` marca (clique direito). **Para ligar:** dono passa chave Pix aleatória + nome + cidade; deploy passa a levar `--var APP_OWNER:everson --var PIX_KEY:... --var "PIX_NAME:..." --var PIX_CITY:...`.
- **Arena de qualidade** (scratchpad, vencedora a004): ordem som do jogo -> aviso -> medir -> RED-2 condicional -> AV1 condicional -> spike nativo (LiveKit) -> vigiar DRED no Electron. Não sair do Chromium agora.
- Pesquisa do apoio: anúncio premiado descartado (AdSense proíbe em app, redes exigem escala, < US$10/mês); Pix por API (Mercado Pago) fica pra quando o volume pedir.
- **Regra nova (dono, 13/10):** teste que toca som pelo Windows só com o dono fora (memória `testes-sem-som-alto`); `live-audio-echo.js` agora usa tons fora de nota (1117/1489/2003 Hz).
- Hoje também: OS FUDIDOS passou pro everson; 0.2.52 publicada (Windows/Mac) com sinuca, joguinhos no perfil, plateia da luta, luta-trava, filtro leve automático, prioridade de áudio, mudo por ausência, Sensibilidade automática, linha de jogo na Galera, grade dos sons.
- **Próximo:** (1) rodar `test/live-audio-echo.js` com o dono fora; (2) receber a chave Pix e ligar o apoio; (3) publicar 0.2.53 com Codex antes (som do jogo + aviso + medidas + apoio); (4) ler `gapMs`/`pc.av1`/`luta-trava` nos relatórios.


## 13/10 ~18h56: 0.2.52 PUBLICADA (Windows e Mac pelo Codemagic; tag v0.2.52 = 1858285; servidor 18f1eff9)
- A tag v0.2.51 (2901aa3) nunca foi publicada: a 0.2.52 leva tudo dela mais o que vem aqui embaixo. Codex aprovou v0.2.50..v0.2.51 (o alerta de loop do `game:rank` foi desmentido por teste) e v0.2.51..HEAD.
- **Novos na 0.2.52:** mudo por ausência (sem teclado/mouse 5 min + sem fala 5 min, `powerMonitor.getSystemIdleTime` via `app:idle`; nunca desmuta sozinho); Sensibilidade religada uma vez quando o mic vaza > 10% de 3 min com ela desligada (`gateAutoDone`); Galera com o jogo/música numa linha própria embaixo da sala; grade do soundboard `minmax(0,1fr)` + nomes em 2 linhas. Tudo coberto em `test/relatorio-pc.mjs` (call real, SHOTS=).
- Deploy com 4 em call, com o ok do dono: ninguém caiu.
- Vento na call de 13/10: WDOBLIZ (mic vazando 10-18%, Sensibilidade desligada, longe do PC). WDOVLADMIR também vaza muito (15-38%).

## (antes) 0.2.51 montada (tag v0.2.51 = 2901aa3)
- **Sinuca:** um arrasto faz uma coisa só (os primeiros 10 px decidem: pro lado = mira, nunca taca; pra baixo = puxa); Esc/botão direito cancelam o puxão. `test/sim-jogos.js` 45 PASS.
- **Perfil:** joguinhos do bando no card (vitórias/partidas/%/posição, `game:rank` em cache de 60 s; op de teste `rank:set` com TEST_HOOKS). Codex desconfiou de loop de `game:rank`: provado que não (0 pedidos em 5 s com o card redesenhando, teste no `perfil-tela.mjs`).
- **Luta, plateia:** atraso adaptativo (`rollback.js Espectador`: cresce até onde a plateia caiu + 0,4 s, máx 5 s, devolve 1 tick a cada 5 s). `test/luta-plateia.js`: congelamentos 22 -> 1, quadros a 2x 577 -> 10. Zero requisição a mais.
- **Luta, trava:** relatório `luta-trava` (1 por luta) com sessão + canal quando um lutador fica 2 s parado. W do GP (1i2u3oi1u23n) congela no começo com o dono; ele recebe todo mundo em rajada (folga 350-600 ms pra todos, ping 35 ms, rotas trocando).
- **Voz do WDOBLIZ = PC** (i5-12450H híbrido): `pcAudio.out.r1s` 0,65 jogando com CPU 17%. Correções: `AudioWorkletThreadRealtimePriority` ligado, `UseEcoQoSForBackgroundProcess` desligado (switches.js), e **filtro leve automático** (`engine.vozSaindo`/`modoLeve`: < 90% duas leituras de 5 s -> filtro nativo do Chromium até o fim da call, toast e relatório `mic-leve`). Relatório ganhou `front` (foco/escondido).
- **Relatórios:** servidor pede o relatório de quem foi ouvido mal (`report:ask` -> `asked`, 1 a cada 3 min por pessoa); `pcAudio.out.since` agora só compara a mesma ligação (o 0,25 de antes era erro de medida).
- Requisições do DO hoje: 9,8 mil/100 mil, escritas 4,8 mil.
- Vigia de relatórios: `$TEMP/vigia.js` (ignora voice-bad sobre o WDOBLIZ e mic-dead falso dele na 0.2.49).

## 13/10 tarde: 0.2.50 PUBLICADA (Windows e Mac; Mac pelo Codemagic, build 12) — perfil + medidor de PC
- **Perfil** (plano `.specs/planos/perfil.md`, 3 rodadas do Codex no plano, 15 achados corrigidos): card ao clicar em alguém (faixa/GIF, foto GIF, bio, cores, jogando/ouvindo agora, mais joga com capa da Steam, bandos em comum, membro desde); apelido por bando (`guild:nick`, admin muda dos outros); detecção de jogo/Spotify no main (`app/activity.js` + `app/games.json` ~110 jogos, IDs conferidos na Steam; PEAK com `img` própria), ligada com aviso, 2 chaves e "Adicionar jogo". Servidor: atividade só no socket (sem escrita), `games:add` com sid, `profile:update` com dono do arquivo + 20/min, faixa protegida no sweep.
- **Relatório da call** ganhou `pc` (CPU do PC inteiro e do app, núcleos, memória), `pcAudio` (mic `dropPct`, voz entregue por segundo `out.r1s`/`out.since`; `playoutStats` não existe no Chromium 152) e, por amigo, `speechConcealPct`/`bufMs`/`bufTargetMs`. `packetsDiscarded` descartado (conta as cópias do RED: 71% numa call perfeita).
- **Folga de voz** sobe até 600 ms (passos de 100 depois de 250) pra quem segue picotando no teto.
- **Diagnóstico WDOBLIZ (13/10):** voz chega 25-30% inventada pra todos com perda ~0, ping 5 ms, piorando com o tempo = provável PC pesado (não provado). Mic-dead dele = falso positivo (amigos ouvem a -32..-40 dB). Próximo: ler os relatórios da 0.2.50 dele.
- **OS FUDIDOS** passou pro everson (dono antigo `chico_science`, conta perdida) pela op de admin `guild:owner` (deploy 5dae1968 de worktree limpo; depois o servidor inteiro bc62970b).
- Testes: `test/perfil.js` 34/34, `test/perfil-tela.mjs` (app real, card na tela, GIF parado na lista), `test/relatorio-pc.mjs` (2 apps em call), invisível 30/30, freio-relatorio 72/72. Codex no diff v0.2.49..HEAD: aprovado. Tag v0.2.50 = 98574cc.
- wrangler dev local sobe com `--compatibility-date 2026-06-24` (o binário não aceita 2026-09-01); app de teste precisa de `localhost` (CSP), não `127.0.0.1`.

## 13/10 ~02h30: 0.2.49 PUBLICADA (Windows e Mac; Mac pelo Codemagic: Bitrise sem créditos) — dono dormindo, /loop
- **Bug real achado pela vigia:** 1ª queda "pull live" (23h50, WDOVLADMIR): com a voz direta, a ligação de envio ao SFU muitas vezes só tem a live; quando a live desce (15 s sem ninguém), a m-line do BUNDLE fica `inactive` e o Chromium recusa a próxima oferta nesse pc (`RTP extension ID reassignment not supported`). Re-assistir (ou o mic da reserva) falhava 2x = call INTEIRA pro P2P. Reproduzido no `test/voz-direta.js` (parte nova 1b: live, assiste, para, assiste de novo).
- **Correções (8bb380b, 1 achado do Codex corrigido: limpar sfuFailErr na call nova; tag v0.2.49 = a1916de):** `sfu.js #ensure` abre sessão nova quando todas as transceivers estão inativas; quem faz a live só anuncia depois do pc conectar (até 5 s); live que não carrega tenta de novo 2/5/15/45 s antes de virar falha do SFU; worklet RNNoise com `port.start()` (destroy nunca chegava: cada troca de mic vazava um wasm rodando) e `fail` no wasm que não carrega (cai pro filtro do navegador); relatório traz `sfuFailErr`, `vozFlags` por amigo (d/s/c/r) e `gate` no mic-dead.
- **Testes verdes:** voz-direta (real, inteiro), sfu-3mais (real), voz-red, e2e 36/36 contra produção, unitários (sfu-mode, clock, vad-gate, recebe-mal, freio). wrangler dev local não sobe (binário velho pra compat date 2026-09-01): e2e foi contra produção.
- **Diagnóstico sem bug:** mic-dead do WDOBLIZ (1119ca…) = provável falso positivo (amigos ouvem ele a -28..-38 dB; barulho de jogo conta como voz no medidor bruto); agora o relatório traz o gate. O "sem voz direta com o WDOBLIZ" = provavelmente ele entrou antes do deploy das 22h (chave lida no join); `vozFlags` vai confirmar.
- **Próximo:** ler os relatórios novos (vozFlags, gate, sfuFailErr) quando a turma usar a 0.2.49.
- 13/10 12h30 (encerramento): servidor de pé, 3 em call, nenhum relatório real desde a 0.2.49 (os 4 da madrugada são das contas zzsfu_ do teste). DO hoje: 3 mil escritas, 5,8 mil req. Abertas: mic mudo do WDOBLIZ e reserva da voz direta (esperam os relatórios novos), ping da luta, e-mails (domínio).


## 12/10 ~22h: VOZ DIRETA LIGADA no servidor (deploy 1c371c19)
- Cota do DO voltou às 21h42 (reset é 00:00 UTC, mas levou ~40 min pra valer).
- Testes reais verdes: `test/voz-direta.js` 14/14 e `test/sfu-3mais.js` inteiro. O único FAIL da 1ª rodada era o teste: as stats do Chromium dão o Opus de dentro do RED; agora ele lê o codec da resposta SDP (de55c76). RED confirmado nas 6 ligações.
- Deploy com o ok do dono, com 2 pessoas em call (bando, 2 = p2p, seguiram em call): só as 2 `--var` de sempre (`SFU_TESTERS:zzsfu_*`, `SFU_ENABLED:1`), sem `VOZ_DIRETA:0`. Vale na próxima entrada em call de 3-8.
- **Freio de cota do DO: descartado pelo dono (12/10).** 6 usuários, uso normal 2-13 mil linhas/dia; o estouro foi só o bug da luta (já corrigido). Não repropor.
- **Próximo:** ouvir a turma numa call de 3+ (relatórios `voice-bad`, aviso de quem recebe mal); se der ruim, deploy com `--var VOZ_DIRETA:0` desliga sem versão nova.

## 12/10 ~19h50: 0.2.48 PUBLICADA com a voz direta DESLIGADA no servidor
- Dono: "pode lançar". Saiu a 0.2.48 (tag v0.2.48 = cc589e0, Windows e depois Mac, `latest.json` conferido) com o servidor b0bc514e em `VOZ_DIRETA=0`: a turma fica com a voz como antes + o aviso de quem recebe mal.
- **Próximo (às 21h, quando a cota voltar):** `node scripts/admin.js calls`; `env -u ELECTRON_RUN_AS_NODE npx electron test/voz-direta.js` (pra testar a voz direta, o teste precisa do servidor com a chave ligada: deploy sem `VOZ_DIRETA:0`, ou o teste força `vozDiretaOk`); se verde, deploy com as 2 `--var` de sempre (sem `VOZ_DIRETA:0`) = voz direta ligada pra todos na próxima entrada na call. Também `test/sfu-3mais.js`.
- Deploy agora leva 3 `--var`: `SFU_TESTERS:zzsfu_*`, `SFU_ENABLED:1`, `VOZ_DIRETA:0` (até ligar).

## 12/10 noite: 0.2.47 PUBLICADA + voz direta pronta (não publicada, falta teste com SFU real)
- **0.2.47 no ar** (servidor 545ca854 e depois 3b6a0774, Windows, Mac; tag v0.2.47 = e29d837): luta P2P, ping grátis, reconexão espaçada. Tropeço: `mac-bitrise.js` e `publicar.js --only=win` juntos regravaram o `latest.json` (Windows ficou 0.2.46); republicado, lição na memória.
- **Voz direta** (plano `.specs/planos/voz-direta.md`, aprovado; 3 rodadas do Codex no plano; código aprovado pelo Codex sem achado): em call no SFU de 3 a 8, uma ligação só de áudio por amigo com RED (`rtc.js`: `#vozAbrir`/`#onVozSignal`/`#vozReserva`, `sfuPeers[uid].active = 'voz'`); câmera/tela/live seguem no SFU; mic só sobe pro SFU quando alguém precisa; reserva por par (15 s sem som, ou 4 s calado depois de tocar) por 2 min pela lista `voz` do estado; chave `VOZ_DIRETA` no servidor (`0` desliga, vale na próxima entrada). Commits 7e99539 (aviso pra quem recebe mal: 2+ amigos com mais de 5% de perda em 20 s) e c60702d.
- **Testes:** recebe-mal-unit, sfu-mode-unit (com casos novos), sfu-mode-clock, freio-unit, voz-red, sfu-p2p-safe (parte local), e2e geral 36/36 local (uma falha intermitente em "B hears A" na 1ª rodada, passou na 2ª). **Falta:** `env -u ELECTRON_RUN_AS_NODE npx electron test/voz-direta.js` e `test/sfu-3mais.js` contra o servidor real (só depois das 21h, cota do DO). `sfu-3mais.js` agora roda com `settings.vozDireta = false` (testa o caminho de voz pelo SFU).
- **Desvio do plano:** a capacidade `d` não foi pro `voice:join` no servidor: ela vai nas flags do `video` do estado, que o servidor repassa sem ler, e o app manda o estado logo depois do join. Sem janela de oscilação: sem `d` ninguém tenta a ligação de voz.
- **Para publicar a voz direta (precisa do ok do dono):** testes reais verdes, versão 0.2.48, Windows primeiro e depois Mac (nunca os dois publicadores juntos).

## 12/10 tarde: LUTA P2P PRONTA (não publicada) + rede de segurança no ar
- **Medido (GraphQL, 06-12/10):** sem luta o Bando grava 4-13 mil linhas/dia (folga), mas recebe 28-74 mil **requisições**/dia (teto também 100 mil). Numa call, 720 req/h por pessoa eram o `ping` de latência. A luta pelo Hub gastava ~11-16 mil req por luta: ~6 lutas/dia derrubariam tudo de novo mesmo com a correção das linhas. Medir: `node scripts/do-uso.js day` (ou `hour`, últimos 7 dias).
- **Rede de segurança (deploy 4bfdb2d1, 80a64d6):** `LUTA_MIN_VER` 0.2.47: app 0.2.46 não abre luta online (treino/CPU seguem). Servidor no ar com ela; o resto do servidor é o de f7d77305.
- **Plano** `.specs/planos/luta-p2p.md` (aprovado; 3 rodadas do Codex no plano). Dono decidiu: teclas direto entre os 2 (como SF6/GGPO), plateia ~1 s de atraso, **sem freio automático de cota por ora**.
- **Feito (a143e57 + 2 commits de correção do Codex, aprovado na 3ª rodada):** canal WebRTC entre os lutadores (`luta/p2p.js`, ICE do motor de voz `engine.iceServersAtuais()`, sinal `luta:signal` pelo Hub com epoch do Hub); etapas novas `conectando` (largada só com os dois canais abertos; 8 s sem canal = cancela sem ranking) e `finalizando` (espera os dois logs e os dois `fim` com `rhFinal`); blocos de 60 quadros ao Hub com `rh`; hash não bate = sem ranking ("teclas não batem"); plateia pelos blocos 1,5 s atrás do relógio; eco das teclas na volta de quem caiu. Ping da call agora pelo `ping` cru (grátis) e reconexão de 1 em 1 min depois de 5 falhas.
- **Testes verdes:** luta-rollback (5 cenários, inclui 25% de perda e queda com volta), luta-servidor (todos, inclui canal que não abre, epoch velho, trapaceiro), luta-sim, jogos, sim-luta (3 apps, WebRTC real: **100 mensagens ao Hub na luta inteira, eram ~3.400**), e2e geral 36/36 contra servidor local.
- **Para publicar (precisa do ok do dono):** (1) `wrangler deploy` com as 2 `--var` (servidor novo; ninguém em call, servidor fora até 21h); (2) versão 0.2.47 app + tag; (3) Mac pelo Bitrise. Ordem: servidor antes do app.
- **Risco aceito (no plano):** quem está perdendo pode anular a luta mandando hash errado (fica sem ranking em vez de W.O.); não dá pra saber quem mentiu.
- Push feito (add5cfb..b511ec6) com o token do Everson9: `T=$(gh auth token --user Everson9)` + credential helper inline.

## 12/10 madrugada: SERVIDOR FORA (cota do DO estourou) + luta corrigida e no ar
- **O que houve:** a luta online gravava 1 linha no `luta_log` por lote (~30/s por jogador) + índice + o DELETE no fim: ~43 mil linhas escritas por luta de 3 min. 2-3 lutas estouraram as 100 mil linhas/dia do plano grátis de Durable Objects. Com a gravação bloqueada, tudo dava 1101 (`Exceeded allowed rows written in Durable Objects free tier.` no `wrangler tail`): /api/turn, /api/sfu, /api/admin, entrar na call, abrir jogo. Quem estava na call seguiu (mídia não passa pelo DO); quem saiu não voltou. Os cortes de voz da noite foram reconexões recusadas.
- **Correção (564ef26 + d471799, revisada pelo Codex, 1 achado corrigido):** entradas ficam em memória (`rt.pend`) e vão pro `luta_log` em blocos de 5 s por assento (`lutaGravar`); `lutaEntradas` lê SQL + memória sem gravar. Luta de 3 min ≈ 300 linhas (~330 lutas/dia cabem). luta-servidor 38/38 (x2), luta-rollback ok.
- **Deploy feito:** versão f7d77305 (com SFU_TESTERS/SFU_ENABLED). A cota só volta às **21h BRT de 12/10** (00:00 UTC). Dono não vai pagar Workers Paid.
- **Push pendente:** `git push` falhou (remoto pede senha do Everson9; gh logado como hxdgDES). 2 commits só locais.
- **Próximo:** (1) às 21h conferir `node scripts/admin.js calls` respondendo; (2) medir o gasto real de linhas/dia do resto do Bando (nunca medido); (3) freio de linhas escritas (70% corta luta e coisas pesadas, reserva pro essencial), começa pelo plano-sob-fogo; dono ainda não aprovou.
- Só o Bando usa DO na conta Ej061222 (os outros 7 projetos: Workers/Pages sem DO).

## 0.2.46 PUBLICADA (11/10 ~21h38): Windows + Mac + servidor
- Tag v0.2.46 = a8a16a6. Servidor 74199fcb (deploy com SFU_TESTERS/SFU_ENABLED, derrubou a call de 3 por segundos com o ok do dono). Arte/sons da luta no R2 (`/luta/*` respondendo). Windows feito local (GitHub Actions sem minutos), Mac pelo Bitrise.
- Tropeço: o mac-bitrise.js publica sozinho e rodou antes do deploy; Mac ficou ~10 min com servidor velho. Ordem certa anotada na memória.
- Falta: medir o ping numa luta real com a turma; retorno do dono/turma sobre a luta, supers e sons.

## 11/10 fim de noite — PRONTO PRA SUBIR, esperando o dono testar e autorizar (nada publicado)
**O que sobe (v0.2.45..HEAD, 82 commits):** jogo de luta completo (14 lutadores, 42 especiais com som próprio, supers cinematográficos, CPU, treino, pausa, controle, online com rollback e ranking pela re-simulação); lobby novo dentro da mesa em todos os jogos + cartão leve pra quem não joga; sinuca com câmera/mira nova; rádio com repetir; sons de mute/call mais altos; guarda do laço de update; (a fila do CircleCI foi criada e removida depois: nada líquido).
**Revisão:** Codex revisou a luta + lobby (2 rodadas, 4 achados, todos corrigidos: 6dd1392, 6ddef05), a rádio (antes) e o resto (sinuca/update/CI) em 11/10: aprovado sem achado; as correções dos achados e os arquivos fora de app/web (bitrise.yml, wrangler.jsonc, .gitignore, rota /luta/*): aprovados. Cobertura: todo arquivo que muda desde a v0.2.45. Testes verdes: unitários (damas, freio, golfe, sinuca, hotkeys, invisível, sfu-mode, vad, áudio nativo), jogos, luta-sim/rollback/servidor (servidor 3x seguidas), storage, sim-jogos, sim-luta, radio-repetir. e2e contra produção 34/36: as 2 falhas são o repetir da rádio, que só existe no servidor novo (esperado até subir o servidor).
**Dono testa:** `env -u ELECTRON_RUN_AS_NODE npx electron test/luta-preview.js`.
**Pra subir (só com o "pode subir" do dono):** (1) `node scripts/luta-subir.js --remote` (arte e sons da luta pro R2, ~49 MB); (2) servidor: deploy do worker (LUTA_MIN_VER 0.2.46, MAX_QUADROS 18000, music:loop); (3) versão 0.2.46 do app, tag, Mac pelo Bitrise (`node scripts/mac-bitrise.js`); (4) medir o ping numa luta real.

## 11/10 noite — supers cinematográficos + jogo leve pra quem não joga (dono fora, /loop; nada publicado)
- **Jogo pesa só em quem joga/assiste** (a2d8d3d): mesa nova abre só pra quem abriu ou sentou; o resto da call vê um cartão leve ("Mesa de X · Ana esperando", Sentar / Ver a mesa / Assistir), sem 3D, sem arte baixada, sem laço de animação. Minimizar derruba a view.
- **Supers I+U viraram cena** (7fc8b06 + 9385524): pegada curta (caixa ou projétil); acertou limpo, a luta congela (relógio parado, faixas pretas, câmera perto) e toca a piada do personagem com 12 quadros novos do atacante, reações cômicas de quem apanha (susto, amarrado, tonto, chamuscado, achatado, voando), objetos, legendas, tinta e sons; ~280 de dano nos tempos da cena e queda no fim. Defendido = só bloqueio. Os 14 roteiros em `golpes.js` (CINE); motor em `sim.js` (G.CINE/CINEF/CINEP, determinístico); desenho em `view.js` (cena/objetoCena/comTinta/cenaTela). Nami = Maremoto da ult do LoL (levanta e atordoa), pedido do dono.
- Arte: 42 folhas (super2-a, super2-b, dano-super × 14) + 15 objetos pelo Codex (`.specs/arte/prompts-super.md`, `scripts/arte-prompts-super.js`, `FOLHAS_MD=... node scripts/arte-folhas.js`). Efeitos que vieram em fundo escuro: recortados (`dark_to_alpha`) ou como luz. Foto de uma cena: `env -u ELECTRON_RUN_AS_NODE npx electron test/luta-treino.js --foto x.png --cena cine --par cariani,marina-silva`.
- Torneio refeito: 44-56% (Jesus cura menos e tem 1040 de vida, Balestrin pega mais longe, Eddie/Ryan batem mais, onda da Nami mais leve). Teto de quadros do servidor 14000 -> 18000 (a cena para o relógio).
- Testes verdes: luta-sim (cena + super defendido), luta-rollback, luta-servidor, jogos, sim-jogos, sim-luta.
- **A arte nova está só neste PC** (assets/ é ignorado no git): no lançamento, `node scripts/luta-subir.js --remote` sobe tudo (já era passo do lançamento).
- Preview pra testar: `env -u ELECTRON_RUN_AS_NODE npx electron test/luta-preview.js` (treino: Tab troca modo, I+U com a barra cheia = super).
- Depois: as 14 cenas conferidas em foto e enquadradas (f1035af); **sons próprios** dos especiais e supers, 30 sintetizados em `scripts/som-gerar.js` (d6720a4) — validados por número, o dono ainda não ouviu.

## 11/10 tarde — pedidos do dono FEITOS (dono fora, /loop; nada publicado). Ele testa de novo.
Preview do Bando inteiro com bot: `env -u ELECTRON_RUN_AS_NODE npx electron test/luta-preview.js`.
1. Jogabilidade (ff438a6): toque duplo frente = dash, toque duplo trás = backdash com invulnerabilidade no começo; andar +20%; pulo mais alto e longo (passa por cima); **mana** (barra azul embaixo do super): especial custa 28-56% por golpe, recarrega sozinha, dá 2 seguidos e depois respira; super não gasta mana; CPU respeita. Balanceamento refeito por torneio (43-56%).
2. Os 14 lutadores no online (`ONLINE` = todos em `elenco.js`) — decisão do dono, item (1) do lançamento resolvido.
3. Lobby novo em TODOS os jogos (902c237): sem painel lateral. Barra em cima (jogadores, status, Minimizar, Fechar mesa) + cartão de lobby sobre a mesa antes da partida (lugares "Lugar vago · Sentar", fila, quem assiste, ações). Minimizar virou flag da mesa (antes era por partida e a mesa voltava a cada revanche = o "bugado pra sair"). Miniatura mostra só o tabuleiro.
4. Pausa na luta: Esc ou Start do controle (Continuar, Configurações, Minimizar, Desistir/Sair do treino). Treino pausa de verdade; online a luta segue pro outro lado.
5. Controle: aviso ao conectar/desconectar, botões listados e remapeáveis nas Configurações (clica e aperta no controle).
Testes verdes: luta-sim, luta-rollback, luta-servidor, jogos, sim-luta (15), sim-jogos (o "taco de quem assiste" da sinuca falhou 1 vez e passou na repetição: intermitente).
Codex revisou tudo (11/10): 2 furos de cliente adulterado (travar o rollback do outro; fim falso repetido), corrigidos em 6dd1392; lobby e outros jogos sem achado.
Para lançar continua: `node scripts/luta-subir.js --remote`, versão 0.2.46, medir ping.

## 11/10 ~04h45 — FIM DA NOITE (dono dormindo): jogo de luta pronto pra lançar, falta só o lançamento
**O que o dono testa de manhã (2 min):** `env -u ELECTRON_RUN_AS_NODE npx electron test/luta-treino.js` — abre contra a CPU (médio). Tab troca modo (CPU médio/difícil/fácil, bonecos, 2 no PC), 1/2 trocam o lutador (os 14), J soco, U forte, K chute, baixo+K rasteira, **I especial, frente+I especial 2, I+U com a barra cheia = SUPER**, segurar pra trás defende.
**Pronto e testado (nada publicado):** online pela call (rollback pelo Hub, plateia, ranking pela re-simulação, rei da mesa, revanche automática, reconexão pelo log), 14 lutadores com 42 especiais, CPU 3 níveis, treino na mesa, HUD com a arte, vitória/combo/perfeito, zoom de câmera, configurações (volumes, teclas, aviso de conflito com atalhos), balanceamento por torneio (44-59%; João x Chico 29 x 31). Revisão por outro agente: 2 bugs sérios + 10 riscos, todos corrigidos (a54ac9f).
**Testes (todos verdes na última rodada):** `node test/luta-sim.js`, `node test/luta-rollback.js`, `node test/luta-servidor.js`, `node test/jogos.js`, `env -u ELECTRON_RUN_AS_NODE npx electron test/sim-luta.js`. Balanceamento: `node scripts/luta-torneio.js 5`.
**Para lançar (precisa do dono):** (1) decidir se abre os 14 no online já (`ONLINE` em `app/renderer/games/luta/elenco.js`) ou só João x Chico como combinado; (2) Codex revisar o código da luta (regra da casa antes de publicar); (3) `node scripts/luta-subir.js --remote` sobe ~41 MB de arte/som pro R2 (produção); (4) versão 0.2.46 (app + servidor; `LUTA_MIN_VER` já é 0.2.46); (5) medir o ping com o dono numa luta real.

## 11/10 madrugada (dono dormindo, /loop) — JOGO DE LUTA FASE 1 PRONTA (não publicada)
- Online pelo Hub com rollback funcionando no app de verdade: `test/sim-luta.js` (Ana abre a mesa pelo botão, Beto senta, Caio na fila e assistindo; escolha e mapa por clique; arte carrega; Ana bate pelo teclado; 3 apps terminam no mesmo estado; servidor apura 2 x 0 pela re-simulação; ranking aba Luta; próxima luta começa sozinha com o Caio). Servidor: `test/luta-servidor.js` 37/37 (validação de lotes, W.O., fim falso sem ranking, cancelar antes da luta). Outros jogos: `test/jogos.js` verde.
- Peças: `web/src/luta.js` (+ganchos em `games.js`, `LUTA_MIN_VER` = 0.2.46), `app/renderer/games/luta/{rollback,mesa,assets,sons,elenco,apurar,versao}.js`, `scripts/{luta-atlas.py,luta-subir.js,luta-simver.js}`, rota `/luta/*` no Worker.
- Para lançar: `node scripts/luta-subir.js --remote` (28 MB pro R2, produção), Codex revisar, versão 0.2.46 (app + servidor), medir ping com o dono.
- Depois (mesma madrugada), ainda sem publicar: **especiais dos 14** (42 golpes em moldes: projétil, choque de projéteis, caixa própria, avanço, super com barra/invencível/multi-acerto, contra-ataque, agarrão, escudo, cura, barra; `golpes.js` guarda também o desenho de cada um), **CPU** em 3 níveis (`ia.js`), **treino na mesa** enquanto espera (14 lutadores, teclas 1/2, Esc sai), **HUD com a arte** (retratos, super em 3 segmentos, relógio), **tela de vitória**, atlas e caixas dos 14 prontos (online segue com 2: `ONLINE` em `elenco.js`). Treino local: `env -u ELECTRON_RUN_AS_NODE npx electron test/luta-treino.js` (abre contra a CPU; Tab troca modo; 1/2 trocam lutador; I especial, frente+I especial 2, I+U super com barra cheia).

## 11/10 ~madrugada — voz robotizada: diagnóstico + medição do RED no SFU (só doc, nada no app)
- **Diagnóstico pelos relatórios `voice-bad`** (09-10/10): 3 tipos de robô. (1) **Perda no recebimento**: dono na call de 4 (SFU) perdia ~3% de TODOS os amigos por igual, com picos nos mesmos minutos, enquanto outros na mesma call recebiam os mesmos amigos com 0% = rede/PC do dono (yasukin hoje igual). (2) **Atraso/rajada sem perda**: WDOBLIZ chega com 0% perda e 12-32% inventado (Wi-Fi dele); RED não ajuda, buffer já no teto 250 ms. (3) PC pesado: fora do alcance da rede.
- **Medido: Cloudflare SFU NÃO aceita RED** (oferta com `red/48000` primeiro, resposta só `opus/PCMU/PCMA`). FEC forçado (field trial `WebRTC-Audio-OpusMinPacketLossRate`) não mudou nada em teste local. Registrado em `.specs/planos/voz-rede-ruim.md`. Código revertido, nada pendurado.
- **Decidido com o dono, PRÓXIMA SESSÃO:** voz SEMPRE direta (P2P com RED) em qualquer tamanho de call; câmera e live seguem no SFU. Peso: ~128 kbps por amigo de upload/download (call de 5 ≈ 0,5 Mbps), leve. Resolve o tipo (1), não o (2) nem o (3). Mexe na troca de modo (sfu-mode): começa pelo `plano-sob-fogo`, não por código. Opcional junto: aviso "sua internet tá perdendo a voz de todo mundo" pra quem recebe.
- Nada publicado (outra sessão no jogo de luta).

## 10/10 madrugada — JOGO DE LUTA: plano aprovado, fase 0 pronta, arte/som do jogo gerando
- **Plano** `.specs/planos/jogo-luta.md` (aprovado pelo dono; 13 decisões dele + 3 rodadas do Codex, 39 furos corrigidos) + detalhe técnico `jogo-luta-detalhes.md`. Decisões-chave: 2 lutam e o resto assiste (rei da mesa), vale ranking pela re-simulação do servidor, botões passam pelo Hub (cada assento manda os seus) com rollback nos clientes, P2P só se o ping pedir, melhor de 3 / 60 s, teclado+joystick, lançar por etapas começando com **João Gomes x Chico Science**, voto de mapa (iguais vão, diferentes/aleatório = sorteio), 20 s por tela de escolha.
- **Fase 0 pronta** (`app/renderer/games/luta/`): `sim.js` determinístico (Int32Array, ponto fixo, troca de golpes, hitstop, rounds/relógio/K.O.), `golpes.js`, caixas automáticas por silhueta (`scripts/luta-caixas.py`, hitbox só na ponta do membro), `entrada.js` (teclado+joystick), `view.js` (Canvas 1280x720, câmera, HUD, faíscas, gemidos), `treino.html/js` (boneco parado, boneco que defende, 2 no mesmo PC; F1 caixas, F2 editor de caixas que grava `dados/<slug>.js`). Abrir: `env -u ELECTRON_RUN_AS_NODE npx electron test/luta-treino.js` (com `--foto x.png` tira foto muda; `--editor` foto do editor). `node test/luta-sim.js` 18/18 (determinismo, synctest de 1-8 quadros < 1 ms, cenários).
- **Arte do jogo: 118/118 PRONTAS e processadas** em `assets/jogo-luta/final/` (WebP, ~25 MB, conferidas em mosaico; 29 efeitos com fundo escuro foram repintados pelo `arte-repintar-lote.js`, retrato do Peter passou na 2ª rodada). Origem: (`scripts/arte-manifesto.js` → `arte-assets.json`, 118 imagens; `arte-gerar.js` roda no Codex): 12 cenários, telas (título, menu, seleção, versus, vitória, config, 6 de carregamento com duplas), textos ROUND/LUTE/K.O., HUD, 13/14 retratos (Peter barrado pela segurança), efeitos. O gerador põe **fundo escuro em todo efeito**; a saída é `scripts/arte-repintar-lote.js` (Codex repinta só o fundo da imagem descartada; testado no cachorro do Keanu). Efeitos de luz em fundo preto (mistura aditiva). `scripts/arte-processar.py` gera os prontos em `assets/jogo-luta/final/` (WebP, recorte, folhas em 6 quadros).
- **Som**: vozes de lutador prontas e validadas (`scripts/som-vozes.py`, edge-tts Antonio/Francisca, 84 clipes: esforço, golpe forte, poder, dor, pulo, nocaute, vitória; validação achou e corrigiu fade que mutava tudo). `scripts/som-gerar.js` (impactos, menu, 5 músicas sintetizadas) existe mas **não rodou**: dono barrou 2x, perguntar antes.
- Próximo: fase 1 (online pelo Hub: mesa `luta` em `web/src/games.js`, `game:input`/`game:ack`/`game:fim`, `luta_log`, rollback, re-simulação no GolfSim, atlas + download do R2, testes de rollback e e2e). Antes de liberar pra turma: medir o ping p95 ao Hub.

## 10/10 ~17h — app não abre (Windows) + rádio repetir + sons mais fortes — NÃO PUBLICADO (sai junto com a leva do jogo de luta)
- **Aviso "Parte deste aplicativo foi bloqueado" = Smart App Control do Windows 11**: barra exe sem assinatura e não tem "executar assim mesmo". Só some assinando o .exe (certificado de código; já está em investimentos, o gatilho chegou). Contorno do amigo: Segurança do Windows → Controle de aplicativos e navegador → Controle Inteligente → Desativado.
- **App fechando sozinho depois de atualização** (suspeita forte): a atualização na abertura chamava quitAndInstall; se o Bando-Setup.exe era barrado (Smart App Control/antivírus) ou falhava, o app fechava toda vez que abria. Agora `app/main.js` grava `userData/update-attempt.json` antes de instalar; se a abertura seguinte ainda é a mesma versão, pula a atualização por 24 h e abre o app, e o aviso de atualização diz que não instalou da última vez, com link pra baixar. + janela aparece em 10 s mesmo sem `ready-to-show`. **Entrou por engano no commit fb87b04 da outra sessão** (arte-recortar); o código está certo.
- **Rádio: repetir** (cbe1628): `music:loop` off/all/one no servidor (all = quem sai volta pro fim com chave nova, inclusive pular/tocar agora; one = recomeça com chave nova; erro ou "acabou" em < 5 s passa pra próxima). Botão no painel (desligado → fila → esta, selo "1") e `/repetir [fila|esta|nao]`. **Precisa `wrangler deploy` junto com a release** (app novo com servidor velho: botão dá erro).
- **Sons**: mutar/desmutar, ensurdecer, entrar/sair da call com 2+ notas e direção (desce = desligou, sobe = ligou); mutar +9 dB de pico e o dobro da duração (medido renderizando offline).
- Testes: `test/radio-repetir.js` 15/15; e2e local 36/36 (inclui o botão). Codex revisou: 1 achado (fila cheia perdia música no repetir fila), corrigido.
- Próximo: publicar junto com a leva do jogo (versão + `wrangler deploy`); comprar certificado de assinatura Windows antes de divulgar fora do círculo.

## 10/10 noite — arte: ELENCO COMPLETO, 14/14 personagens com 11 folhas e 66 quadros cada
- Completos e recortados (conferidos em mosaico): Balestrin, Bistecone, Cariani, Eddie Murphy, Keanu, Jesus, Ryan Gosling, Marina Silva, João Gomes, Peter Griffin, Chico Science, Caneta Azul, Sung Jin-Woo, Nami. Cortado: só o Bob Esponja (de ontem). Total 924 quadros em `assets/personagens/<slug>/<acao>/` (assets/ fora do git).
- Geração automática: `node scripts/arte-folhas.js [slugs]` (Codex por linha de comando, 1 folha por chamada, pula o que existe, espera 503, descarta folha sem fundo magenta, recorta o personagem ao fechar). Logs em `assets/personagens/<slug>/logs/`.
- Achado: o 503 do gerador vinha de ANEXO GRANDE (modelo.png 1,7 MB, ou a imagem gerada devolvida pra retoque). Anexar `modelo-ref.jpg` de 1024 px e proibir retoque resolveu. O `service_tier` não tinha nada a ver.
- Fundo escuro com brilho em vez de magenta (5 de ~80 folhas): o script refaz; se teimar, `node scripts/arte-repintar.js <slug> <acao>` pede ao Codex pra repintar só o fundo (usado no idle e andar do João).
- Peter Griffin: personagem com dono, a segurança barrou várias folhas (moderation_blocked), mas passaram depois de algumas tentativas (o bloqueio varia por tentativa).
- `arte-recortar.py`: descarta lasca que encosta na borda da célula com menos de 15% da figura (ponta de tênis da fileira de cima). Todos recortados de novo com a regra.
- Próximo: efeitos separados (projéteis, poderes) e ligar os quadros no motor do jogo.

## SESSÃO ENCERRADA 09/10 ~22h — próximo: continuar fase 2 da arte do jogo de luta
- Amanhã: chat NOVO no Codex por leva (para a cada ~2 personagens), colar o prompt de continuação (lê `.specs/arte/prompts-animacao.md`, pula o que existe, ignora Bob). Depois de cada leva: `python scripts/arte-recortar.py <slug>` e conferir.
- `assets/personagens/bob-esponja/` tem 4 folhas órfãs (Bob cortado): ignorar ou apagar.

## 09/10 ~22h30 — sinuca: câmera e assistir (1eea75d, ainda não publicado)
- Dono em call de 4 (SFU): voz não piora com o tempo; os 3 amigos sobem e descem juntos = lado do dono (Riot Client baixando no PC); WDOBLIZ sempre o pior (rede dele).
- Mira nova: arrastar pra baixo = força, pro lado = mira (0,0015 rad/px; 0,0004 depois de puxar; Shift ×0,25), câmera acompanha o taco; setas ↑↓ sobem/descem a câmera.
- Câmera: começa virada pra bola que você pode acertar (aimBall em pool-rules), clique numa bola vira pra ela, setas giram (Shift fino), botão direito arrastando gira. Quem assiste fica com a mesa inteira de cima e vê o taco do amigo puxar e bater (strokeOf lê ângulo/força do rastro da branca); a tacada toca inteira a partir de quando chega (antes chegava começada e a câmera voava no meio).
- test/sim-jogos.js (Electron real) TUDO OK com checagens novas: mira inicial, arrasto lateral, seta sobe câmera, clique na bola, taco do amigo antes das bolas, quem assiste de cima. Release: amanhã, junto com a outra sessão (dono pediu pra não subir hoje).

## 09/10 noite — jogo de luta: guia de arte revisado + folhas-modelo pelo Codex
- `.specs/arte/personagens-2d.md` reescrito: specs travadas (quadro 512×512, pés em y=480, olha pra direita, 12 fps, fundo magenta #FF00FF pra recorte), bloco de estilo único, roupa de corpo inteiro travada por personagem (fotos cortam no peito), fases: folha-modelo → folhas de animação (11 por personagem, 66 quadros) → recorte por script → efeitos.
- Folhas-modelo geradas pelo Codex (gpt-image nativo), uma por vez, via `node scripts/arte-modelos.js <slug...>` (pula quem já tem modelo.png; refs + piloto como referência de estilo; apagar modelo.png pra refazer). Saída: `assets/personagens/<slug>/modelo.png` + `codex.log`. Piloto Bistecone aprovado pela sessão (corpo inteiro, rosto fiel, 4 vistas iguais).
- `codex exec` daqui falhou com 503 no gerador; o dono gerou as folhas-modelo no chat do Codex com `.specs/arte/prompts-folha-modelo.md`. **14/15 prontas e coerentes** (conferidas em mosaico): Bob Esponja saiu como esponja genérica de boxe (gerador fugiu do personagem com dono); a segurança do gerador barra o original, então a esponja boxeadora virou a versão oficial (guia atualizado). Balestrin ganhou tatuagem e bigode não pedidos (refazer se o dono quiser).
- Fase 2 pronta pra gerar: `.specs/arte/prompts-animacao.md` (165 folhas = 15 × 11; cada uma 1536×1024, grade 3×2 de quadros 512) gerado por `scripts/arte-prompts-animacao.js`. Anexo único: a `modelo.png` do personagem. Salvar em `assets/personagens/<slug>/folhas/<acao>.png`.
- Fase 3: `python scripts/arte-recortar.py <slug>` corta, tira magenta, remove restos vizinhos, escala única por personagem (pela folha idle), pés em (256, 480). Testado com folha sintética do Bistecone.
- Fase 2 rodando no chat do Codex (para sozinho a cada ~22 imagens = 2 personagens; mandar o prompt de continuação, que pula o que existe). **Completos e recortados: Balestrin, Bistecone, Cariani, Eddie Murphy, Keanu** (11 folhas, 66 quadros cada; faltam 9: Jesus, Ryan, Marina, João Gomes, Peter, Chico, Caneta Azul, Jin-Woo, Nami; **Bob Esponja cortado do elenco** pelo dono, a segurança do gerador travava toda folha, elenco = 14), consistência ótima. Recorte ajustado: pose larga (nocaute) não corta mais na borda.
- Próximo: as outras 13 levas; recortar cada uma com `python scripts/arte-recortar.py <slug>` e conferir. Nota: o pulo vem com a subida desenhada no quadro; se o motor do jogo fizer a física do pulo, recortar o pulo com o chão por quadro (ajuste no script).

## 09/10 — referências visuais reunidas
- Criada `assets/referencias-pessoas-personagens/` com 15 imagens pedidas: Júlio Balestrin, Renato Cariani, Bistecone, Eddie Murphy, Keanu Reeves, Bob Esponja, Jesus (ilustração 2D), Ryan Gosling, Marina Silva, João Gomes, Peter Griffin, Chico Science, Manoel Gomes/Caneta Azul, Sung Jin-Woo e Nami (LoL).
- `FONTES.md` registra a origem e o alerta de licença; `baixar-imagens.ps1` permite refazer os downloads. Arquivos JPG/PNG validados por dimensão; Jin-Woo mantido em WebP.
- Correção: o avatar robô que o site de Bistecone usava foi substituído por uma foto real de Davi “Bisteconee” Rodrigues no Prêmio eSports Brasil (GE, 1080×1920). A subpasta `png/` agora contém as 15 referências padronizadas em PNG para a futura geração dos personagens 2D do jogo.
- Tentativa de gerar o elenco 2D com a ferramenta embutida de imagem: duas chamadas falharam antes de produzir arquivo (`503 connection timeout` e `network error decoding response`). Próximo passo: repetir quando o serviço normalizar ou, com autorização explícita do dono, usar o fallback CLI/API que exige `OPENAI_API_KEY` local.
- Criado `.specs/arte/personagens-2d.md`: elenco completo (15/15), direção visual, folha-modelo obrigatória de corpo inteiro, animações comuns, convenção de arquivos e decomposição em quadros/camadas dos 45 golpes. Novo teste da folha-modelo do Bistecone falhou com `503 remote connection failure`; geração registrada como pendência no Vault.

## SESSÃO ENCERRADA 09/10 ~19h45 — próximo: retorno da galera / nova feature
- No ar: servidor 0.2.44, app 0.2.45 (Windows + Mac). Pendências do Bando: só os 2 e-mails que dependem de domínio.
- Voz em rede ruim: acompanhar pelos relatórios (painel → "Voz minuto a minuto"); dono reporta quando uma voz ficar ruim.
- Release: Codex revisa antes; Mac via `node scripts/mac-bitrise.js <versão>`.

## 0.2.45 PUBLICADA (09/10 ~19h15): Windows + Mac (só app; servidor = 0.2.44)
- Retorno do dono 09/10 ~19h30, em call na 0.2.45: "call tá boa, sem vento" (corte por voz e supressão de ruído aprovados no uso real). Falta só o número do WDOBLIZ no relatório (voz minuto a minuto).
- 784b93f: "demônios invisíveis" = blocos deslizantes do mundo de fogo nasciam na origem e caíam no grupo do mundo verde (invisíveis no fogo). Posicionados na criação; test/golf-mundos.js confere cada peça móvel no mundo certo. Codex revisou (nada).
- **Mac agora sai pelo Bitrise** (fila grátis do Codemagic travou horas em 09/10; Bitrise começou em segundos): `node scripts/mac-bitrise.js <versão>` dispara o workflow 'mac' na tag, espera, baixa e publica. Token em scripts/.bitrise-token (gitignored, token de workspace 'Claudio'); chave SSH só-leitura "Bitrise (read-only)" no repo; config em bitrise.yml (enviar com --sync-config se mudar). Codemagic fica de reserva. CircleCI descartado.

## 0.2.44 PUBLICADA (09/10 ~18h): servidor + Windows; Mac via Codemagic (fila do plano grátis estava travada à tarde)
- 065379e: confirmação (ex.: sair) aparece em tela cheia.
- ad8bca6: Mundo Invertido v2 — mundos a 60 m (só o da câmera é desenhado, céu/névoa próprios, clarão ao atravessar), portais de ida e volta em todo buraco (roxo leva pro fogo, ciano volta), demônios que andam e rebatem a bola, sons de portal/lava/impulso/bola/demônio (antes não existiam). Jogos exigem 0.2.44. Fotos: Desktop/fotos-joguinhos/mundo-invertido-v2.
- fbcdeab + 7c0800f: relatório de call com voiceLog por amigo (inventado por minuto, reconexões, troca de rota); painel mostra "Voz minuto a minuto" e marca "piorou com o tempo".
- Revisado pelo Codex antes (1 achado, corrigido em 7c0800f). Regra nova: toda publicação passa pelo Codex antes.
- Pendências que sobram: só testar com a galera (joguinhos, voz em rede ruim, live) + e-mails que dependem de domínio.

## 0.2.43 PUBLICADA (09/10 ~16:35): servidor + Windows; Mac via Codemagic (ver linha abaixo). Tag v0.2.43 = 6c02966
- Golfe: buraco voltou (gramado afunda no funil + sombra), buraco mais generoso, sons sem loop.
- Golfe mapa 2 "Mundo Invertido" (6 buracos: portais, rio de lava, impulso, blocos que se mexem, chão de fogo, céu vermelho). Escolha de mapa ao abrir a mesa.
- Golfe: as bolas de todo mundo ficam no mapa e batem umas nas outras (servidor simula tudo; bola empurrada pro buraco conta).
- Sinuca nova, 3 modos (Bola 8, Sinuquinha, Mata-mata até 5), 3D com taco que puxa e bate, bola na mão, 45 s por tacada, ranking "Sinuca". Plano: .specs/planos/sinuca.md.
- Sons que tocavam do nada: (1) jogos tocavam de novo ao receber o estado da mesa (entrar/sair da call, reconexão) -> só toca evento fresco; (2) "entrou/saiu da call" comparava socket, reconexão trocava o socket -> compara pessoa e o "saiu" espera 4 s (c26c027, 6c02966, Codex revisou).
- Jogos exigem app 0.2.43 (GAMES_MIN_VER).
- Próximo: dono e amigos testam sinuca, mapa novo e se os sons pararam; conferir o concealPct do WDOBLIZ no relatório.
- **Voz (sessão paralela, 09/10 tarde), também nesta 0.2.43:**
  - Diagnóstico da call com WDOBLIZ (relatórios 15:22-15:37): estava no "Leve" (leak 34-65%, AGC subindo o vento até -7 dBFS com o mic largado) e com upload perdendo ~4% em rajada (até 29% da voz inventada com 3% de perda; buffer travado no teto de 150 ms; rota trocando entre relay e direto).
  - Em 8c493e1 (commitado pela outra sessão): "Leve" removido (quem estava nele migra pra 'ai'), toggle chamado "Supressão de ruído", buffer adaptativo até 250 ms, cache do soundboard limitado a 16 sons (falha não fica cacheada).
  - 7941a6c + c41b13e: RED no mic da conexão direta (SFU fora) e toast "Sua internet tá perdendo pacotes" (>5% em 20 s, 1x/10 min). test/voz-red.js 11/11. Revisado pelo Codex (2 bugs no aviso, corrigidos). Plano: .specs/planos/voz-rede-ruim.md.
  - Memória: app do dono estável em ~760 MB depois de 3,5 h; varredura não achou vazamento relevante além do soundboard.
  - Próximo: na call real depois da 0.2.43, conferir o concealPct do WDOBLIZ no relatório.


## 0.2.42 PUBLISHED — Windows + Mac (2026-10-09 ~01:50), app only (server = 0.2.41)
- **Mic: corte por voz** no caminho IA (padrao): app/renderer/noise/vadGateWorklet.js abre quando o RNNoise ouve voz (probabilidade exposta por app/renderer/noise/rnnoiseVadWorklet.js, gerado por scripts/patch-rnnoise.js) E acima da sensibilidade do usuario; rampas suaves, piso -30 dB, hold 300 ms. Leve e fallback seguem no corte por volume.
- **Numeros:** teclado nas pausas -33.4 -> -45.9 dB no Chromium real (test/vadgate-electron.js), tools/voice-bench: BAK 3.41 -> 3.67, OVRL 2.38 -> 2.45, STOI 0.766 -> 0.770, SIG 2.82 -> 2.78; keyboard.py -24.0 -> -28.8. Fala no mesmo volume.
- tools/voice-bench roda no Windows agora (wrtcns.exe, PESQ opcional: sem compilador C aqui). Resultados em tools/voice-bench/results (gitignored).
- **Incidente:** TaskStop no release40.sh NAO matou o script; ele subiu o servidor (mesmo codigo) e republicou Mac como 0.2.40 por ~1h. Corrigido pela 0.2.42. Licao: parar script de fundo = matar a arvore (taskkill /T no PID do bash), conferir com wmic.
- Pendente do dono: testar joguinhos (0.2.42 tem tudo) e confirmar; call real (mic USB, live).

## 0.2.41 PUBLISHED — Windows + Mac (2026-10-09 ~00:50) + server c1a83c25
- Tudo da 0.2.40 (golfe rodada 3, sair/esconder/fechar, podio) + Sair da live / Sair do video com texto. Dono testa os jogos e confirma.
- Proximo (dono dormindo, /loop): vazamento de ruido de fundo no motor de voz atual, so com numero do tools/voice-bench; acumular pra UM lancamento.

## 0.2.39 PUBLISHED — Windows + Mac (2026-10-08 ~23:00), app only: golf camera holds still while aiming, softer wheel, sounds for table opened / match started

## 0.2.38 PUBLISHED — Windows + Mac (2026-10-08 ~22:40) + server eb52dd61
- **Mac volta a sair**: Codemagic (codemagic.yaml; app criado via API com deploy key read-only no Everson9/bando; token local em scripts/.codemagic-token, gitignored). Disparo: POST api.codemagic.io/builds {appId 6ac83b065a1fc22d3c314846, workflowId mac, tag vX}. Artefato zip -> dist/Bando-Mac.dmg -> publicar.js --only=mac --version=X.
- **GitHub**: gh e git agora na conta Everson9; hxdgDES removido do repo (dono pediu). Convite pendente pra MatthewConquer (nao mexi).
- Golfe depois do teste do dono: camera ia pra proxima bola (travava), quadro nao estoura o tile, sons (WebAudio, dorme apos 3 s), avisos na tela, pontos nos 9 buracos (6 tacadas max; acertou = 7-tacadas), mapas rodam entre partidas (so 1 mapa hoje), foto de perfil nos jogos, aviso de vez no xadrez/damas.
- Jogos exigem app >= 0.2.38 (app velho nao recebe a mesa). Codex 2 rodadas aprovado no fim.
- Pendente: dono confirmar os jogos pra fechar a pendencia; voice-bench (pend nova).


## 0.2.37 PUBLISHED — Windows (2026-10-08 ~21:34, 5 online notified) + server 0524f403 (DO GolfSim criado, migration v2)
- Joguinhos lote 1 (plano .specs/planos/joguinhos.md): xadrez, damas, minigolfe 3D (9 buracos), ranking por bando com aba Geral.
- Golfe: so a bola da vez aparece; forca cheia ~19 m; moinhos fora de rampa e longe das paredes; visual (grama listrada, ceu, ilha com arvores).
- Call: miniaturas sem barra de rolagem (roda do mouse), botoes encolhem/quebram linha em janela estreita.
- Codex revisou 3 vezes (aprovado). Testes: jogos.js, damas-unit 24/24, golf-sim 23/23, sim-jogos 21/21.
- **Dono vai testar** e confirmar pra fechar a pendencia dos joguinhos. Mac segue em 0.2.32.

## 0.2.36 PUBLISHED — Windows (2026-10-08 ~19:39, 4 online notified) + server 3e5a06d8: Assistir junto fixes (2026-10-08 night, owner away in /loop)
- Owner's prints: tile drawn off to one side after leaving fullscreen; bar buttons overlapping (and the tile's fullscreen button over the bar); no "close video" button; YouTube chrome (title, share, "Mais vídeos") all over the video.
- **Server/player (web/public/player.html, served — fixes reach 0.2.35 users on deploy):** a sheet over the embed so hover never reaches YouTube (its chrome fades while playing); paused = frosted cover "PAUSADO"; `setSize` on every resize (the fullscreen glitch); iv_load_policy 3, captions module unloaded.
- **Server:** `watch:stop` ("Encerrar"): ends the video + drops the queued ones the caller could remove (a mod clears all).
- **App (needs a release):** bar = info group + buttons group that wraps to its own line when narrow; "Encerrar" (red, controllers only); skip only when there's a queue; fullscreen moved into the bar.
- Tests: assistir-junto 33/33, sim-assistir 16/16 (layout wide + 760px window, frosted pause shot).
- **Deploy pending:** `cd web && npx wrangler deploy --var "SFU_TESTERS:zzsfu_*" --var "SFU_ENABLED:1"` ONLY with `node scripts/admin.js calls` at 0 (19:30 there were 2 in call). App 0.2.36 release: owner decides (batch rule).
- Also committed a6a909b (admin `calls` + panel tiles from another session, it was working).

## 0.2.35 PUBLISHED — Windows (2026-10-08 ~19:04, 3 online notified) + server fba23adf
- **Mover de call** (plan mover-call.md):
  - moderator and up, drag in the sidebar or right-click › "Mover pra <sala>";
  - server `voice:move` with ack from the moved person's app (10 s), newest moveId wins, old app = notice.
- **Assistir junto** (plan youtube-junto.md):
  - "TV" button in the call; video/Shorts/YouTube live; collective tile featured, synced to the server clock;
  - controls: who put it on + mods (anyone if that person left); the Rádio pauses/resumes on its own;
  - "Sair do vídeo" per person;
  - YouTube/Spotify icons in the Rádio.
- **Codex r9 (fixed):** duration only from a controller or 2 people agreeing; the Rádio doesn't play over a video; room switch clears the video.
- **Tests:**
  - mover-call 16/16, sim-mod-mute 25/25;
  - assistir-junto 30/30, sim-assistir 13/13 (real YouTube);
  - e2e 34/0, freio-relatorio 72/72, invisivel 30/30;
  - call-restart 12/12, sim-mic 21/21.
- Mac still on 0.2.32 (Actions without minutes). Mini-games: pending (plan-first).


## 0.2.34 PUBLISHED — Windows (2026-10-08 ~18:03, 5 online notified)
- "Gravar e ouvir (5 s)" in Settings › Voz: the mic through the real chain + a local WebRTC loop (call Opus munge, 64 kbps), recorded and played back. "Testar" only draws the level bar.
- Built locally (Actions without minutes; the tag's CI fails without a runner). Mac stays on 0.2.32.

## 0.2.33 PUBLISHED — Windows only (2026-10-08 ~17:52, 4 online notified) + server 5ac81016
- **Owner authorized everything** (closed his Bando by PID, tests, deploy, publish) and asked for Codex before going up.
- **Server 5ac81016:**
  - SFU vars kept;
  - SFU: only a session advertised in a room the caller is in can be pulled (Codex r8);
  - invisible hidden from outsiders;
  - reports hardened;
  - brake logging.
- **0.2.33 app:**
  - 0.2.25 voice engine (browser AGC + RNNoise + gate; DFN removed, installer 101.9 MB);
  - adaptive jitter buffer, voice 64 kbps;
  - leaking-mic ring;
  - mic-dead/voice-bad reports;
  - quiet update (wscript card in the corner, targeted icon refresh, no taskkill /T);
  - native audio stop after 5 s;
  - voice delay in the panel.
- **Tests:**
  - sfu-3mais 32/32 (x2, on the new server);
  - e2e 34/0, call-restart 12/12, sim-mic 21/21, sim-mod-mute 20/20;
  - smoke-app 9/9, e2e-dm 15/15;
  - freio-relatorio 72/72, invisivel 30/30;
  - native-audio-unit 47/47.
- **Mac NOT built:** GitHub Actions without minutes (tag v0.2.33 run 37842285321 failed without a runner). latest.json: win 0.2.33, mac 0.2.32. Windows built locally (`npx electron-builder --win nsis --publish never`, postinstall patch present).
- **Next:**
  - owner decides on Actions (pay / public / wait for the 1st);
  - background leak ON TOP of the old engine, measured on the voice-bench (soft gate, voice-relative cut);
  - watch the reports (mic-dead, voice-bad, leak, voiceBuf) in the panel.

## 08/10 night: voice engine back to 0.2.25 (owner's call) + GitHub Actions minutes probably out
- **Engine (c843abe):**
  - browser AGC + RNNoise + gate again;
  - DeepFilterNet3 and our own AGC REMOVED (app -23 MB). The 16:44 reports showed every mic at -48..-60 dBFS raw (without the browser AGC, Windows doesn't raise the mic), cut words, and choppiness on gaming PCs.
  - The AGC with background cut lives on in tools/voice-bench/agc_0233.js (bench only).
- **Kept in the batch:** adaptive jitter buffer per friend (Wi-Fi), voice at 64 kbps, "leaking mic" ring (--leak), mic-dead/voice-bad reports, SFU security, invisible, native audio, voice delay in the panel.
- **Background leak:** next step = alternatives ON TOP of the old engine (soft gate, voice-relative cut without AGC), only with a bench number.
- **GitHub Actions:** jobs since 19:50 fail in 2 s without a runner (minutes probably out: 8 releases today, Mac counts 10x, 2 voice-benches). The owner needs to check github.com/settings/billing. Without minutes no installer comes out of CI. Options: pay the overage / make the repo public (nothing secret tracked) / build Windows locally.
- **Voice-bench runs 37831626656 and 37833923868:** shards OK, the report didn't come out (no runner). Shards ~30 MB downloadable; `python tools/voice-bench/metrics.py report <dir>` builds the summary locally (soundfile installed).
- **Other session:** scripts/admin.js `calls` + panel tiles uncommitted (not mine, left as is).

## BATCH READY, NOT PUBLISHED (2026-10-08 afternoon): server deploy + 0.2.33
**Before publishing:** test/sfu-3mais.js (real SFU) + test/e2e.js with the owner's Bando closed. Everything after 03d5c1b is in .specs/planos/loop-revisao-0810.md (SFU security, invisible, AGC background cut/gain 32, DFN, native audio, brake, panel, voice delay).
**Order:** (1) `wrangler deploy` WITH `--var "SFU_TESTERS:zzsfu_*" --var "SFU_ENABLED:1"`, with nobody in a call; (2) bump 0.2.33 + tag + CI + publicar.js.

- **Automatic reports** (b5302ef):
  - `mic-dead`: the raw mic hears a voice (> -26 dBFS for 4 s within 30 s) and the processed mic never lights the ring. Once per call, with a retry.
  - `voice-bad`: a friend's voice > 8% concealed in 20 s. Once per friend per 5 min; restarts on SFU↔P2P.
  - The server accepts both triggers; the panel shows "Mic mudo" / "Voz picotando".
  - The app needs the new server: with the old one the report is refused and just doesn't go out.
- **Review by 3 agents (6 findings, all fixed):**
  - malformed report blanked the panel / invalid JSON broke the export (558d9cd);
  - the AGC never stopped (one processor left per mic rebuild) + gate below -62 stayed open in the pauses (e64556e);
  - installer `taskkill /T` could kill itself + double click on "Atualizar agora" = second installer without force-run (03d5c1b).
- **Tests:**
  - freio-relatorio 65/65;
  - unit tests freio 32, sfu-mode 28, invisivel 17, hotkeys ok, native-audio 45/45;
  - manual CI build (run 37823447917) compiled the NSIS with the changes.
- **Codex r7** (reports) fixed before b5302ef.

## 0.2.32 PUBLISHED (Win + Mac, 2026-10-08 ~14h52, 2 online notified)
- **Blank icon after updating to 0.2.31 (my fault):**
  - the old uninstaller (0.2.30) refreshed the icons with Bando.exe moved away;
  - 0.2.31's installer had no refresh left, so the blank stayed.
- **Fix:** `patch-nsis.js` v2. On update, the installer sends SHCNE_UPDATEITEM for the exe and the shortcuts (desktop, Start menu, taskbar pin); the uninstaller doesn't refresh.
- **On the owner's PC:** UPDATEITEM and `ie4uinit -ClearIconCache` were NOT enough. It only came back after an Explorer restart (owner authorized).
  - The friends who went to 0.2.31 have a blank icon: restart the PC or Explorer.
  - 0.2.31's uninstaller no longer refreshes on update, so it shouldn't happen again.
- **Overlay:** re-applies skipTaskbar every 30 s (an Explorer restart showed it as a second Bando on the taskbar).
- **0.2.31 → 0.2.32 is the first update with the new card** (wscript, corner, not TopMost) and no flash. Confirm with the owner: no console, card in the corner, desktop doesn't flash, icon doesn't go blank.
- **Tag v0.2.32:** a command the owner rejected left the version commit + local tag behind; the tag was moved to b1aab5a before the push.

## 0.2.31 PUBLISHED (Win + Mac, 2026-10-08 ~14h06, 2 online notified)
- 0.2.29 and 0.2.30 were built and never published; 0.2.31 carries everything.
- **Mic (follow-up to 0.2.28):**
  - AGC noise floor by minimum statistics (the quietest block of the last ~3 s; before, it crept up during speech and a quiet mic never got gain in a long monologue);
  - gain capped so floor + gain ≤ -62 dBFS (hiss in the pauses stays under the gate). A floor above -56 still goes over the gate, since the AGC cuts at most -6 dB;
  - speaking ring with an 85 ms window (512 samples missed syllables).
- **"Reportar problema" now carries:**
  - `micAgc` (gainDb / speechDb / floorDb / speechPct of whoever sends it);
  - `level` (dBFS) for each inbound audio stream.
  - Next step: when a friend sounds "quiet", that friend reports WHILE TALKING and the listener reports too. Read it in the panel.
- **Windows update:**
  - the card now goes through wscript (no console flash), not TopMost, bottom-right; fallback to cmd start if WSH is missing or blocked;
  - `scripts/patch-nsis.js` (postinstall) takes the SHChangeNotify out of updates (the desktop was flashing and the icon went blank). Confirmed in the CI log: patched + NSIS compiled.
  - **Takes effect only on the NEXT update after 0.2.31** (the old version launches the card; the old uninstaller does the uninstall's refresh, so that part waits two updates).
- **Codex r5 + r6:** all findings fixed or explained (`.claude/codex-review/r5|r6`).
- **Not tested:** a real update on the owner's PC (rule: don't open the packaged build). The update to 0.2.32 is the proof.

## 0.2.28 PUBLISHED (Win + Mac) (2026-10-08 ~13h04, 2 people online notified)
- **0.2.27 was too quiet:** with the browser AGC off, the compressor only gave ~+8.6 dB. Friends had to shout to be heard and to light the speaking ring.
- **Fix (9190a8b):** `app/renderer/agcWorklet.js` replaces the compressor. It's a speech-keyed AGC:
  - learns only from blocks 10 dB over the tracked noise floor and aims at ~-20 dBFS RMS;
  - gain from -6 to +24 dB, up 6 dB/s, down 30 dB/s;
  - holds its gain in the pauses.
  - Chain: denoiser → AGC → gate → limiter (-3 dB).
- **Speaking ring** now lights from RMS 0.025 (~-32 dBFS), down from 0.035.
- **Measured offline:** input -45..-12 dBFS → speech -27..-20 dBFS, peaks ≤ -10.5, pauses not lifted. In Electron's Chromium, a -45 dBFS tone → -23 dB.
- **Not run:** the call battery (owner in a call and gaming). The next real call is the test.
- **Mac published too (~13h16):** the CI mac job had failed on GitHub runner capacity; the rerun passed.
- No server change in this version.

## 0.2.27 PUBLISHED (2026-10-08 ~00h09, 3 people online notified)
- **The 0.2.26 robotic voice was my bug**: the mic compressor stacked +6.8 dB on top of Chromium's automatic makeup gain (~+16 dB on quiet speech, peaks over 0 dBFS). Fixed:
  - chain is now denoiser → compressor (threshold -24, ratio 2.5) → gate → limiter (-3 dB);
  - quiet speech +8.6 dB, peaks ≤ -2.5 dBFS (measured offline).
  - The Codex review (r4) caught the gate sitting before the compressor (it cut quiet mics) and the sealed DM file running past 15 MB; both fixed.
- **What's in it:**
  - DeepFilterNet3 as the default denoiser (RNNoise fallback, too-slow-PC fallback);
  - SFU mic Opus at 96 kbps + FEC;
  - 10 s sound cut editor;
  - WebP tuning, 15 MB limit, old-installer cleanup, cron orphan sweep;
  - Win10 native live audio that restarts on device change / wake;
  - e2e.js on GitHub Windows (`e2e-windows.yml`, 34/34).
- **Server 3237eceb:** SFU on for everyone (`--var SFU_TESTERS:zzsfu_* --var SFU_ENABLED:1`), **CF_API_TOKEN + CF_ACCOUNT_ID set** (a full read token, the owner chose it; expires per the panel/CF), cron every 10 min, at most 1 Cloudflare read per minute.
- **If the SFU robotizes again:** deploy without `SFU_ENABLED` (calls go P2P). There's no telemetry for robotic audio yet: add a `call-end` report + concealment/flap triggers (diagnosis in the 08/10 conversation).

## 0.2.26 PUBLISHED (2026-10-07 ~20h47, owner authorized with 2 people in a call)
- **Server 89625843:** deployed with `--var "SFU_TESTERS:zzsfu_*" --var "SFU_ENABLED:1"`. **SFU on for EVERYONE.** Every future deploy needs those two `--var`s, otherwise the SFU turns off.
- **What's in it:**
  - calls with 3+ people via the SFU (VP8), with automatic fallback to P2P;
  - 1 TB brake (80% live 720p30 / 95% SFU off / 98% TURN cut, short TURN credentials from 95%, estimate caps);
  - call reports in the panel (30 days);
  - invisible mode;
  - Electron 44.7.0;
  - live PC sound with no call echo: Win11 via restrictOwnAudio, Win10 2004+ via native WASAPI process loopback (`loopback-capture`, `app/native-audio.js`);
  - mic with AGC off in AI mode plus a compressor after RNNoise;
  - "Atualizando o Bando…" card;
  - round-3 fixes and the sticker file.
- **Final battery:** 509 checks, 0 failures.
- **Watch in the real call:**
  - the 3+ switch to the SFU;
  - the live with sound (no echo);
  - mic loudness for people with a quiet mic (the compressor replaced the AGC);
  - the brake in the panel. Without CF_API_TOKEN it relies on the 0.2.26 apps' estimate.
- **Next batch (pend.js):**
  - DeepFilterNet3 (measure spikes in Electron);
  - Opus 64 kbps for the mic on the SFU;
  - native audio without a fallback if the Windows audio service restarts;
  - soundboard trim;
  - CF token (owner).
- **Benchmark:** `tools/voice-bench` + `voice-bench.yml` (manual, ~25 min on GitHub).

## 07/10 (owner awake): 0.2.25, calls with 3+ people via the SFU (off for friends)
- **SFU fixed:** VP8 through Cloudflare works. Hardware H.264 doesn't (viewer decodes 0 frames, codecId undefined; remapping the PT didn't help). So the SFU leg uses VP8 and H.264 GPU stays for P2P.
- **Calls with 3+ people via the SFU** (plan `.specs/planos/sfu-3mais.md` + design `sfu-3mais-design.md`). Mode per call, switching without a gap (worst 0.5 s), automatic fallback to P2P. Rides the existing `sfu` field of the voice state, with no server change.
  - **Off for friends:** the server only gives the SFU to `SFU_TESTERS=zzsfu_*`. That is a plain var passed with `--var` on deploy, so **any deploy without `--var "SFU_TESTERS:zzsfu_*"` turns it off for the tests too**.
  - To turn it on for everyone: `SFU_ENABLED=1`. Friends pick it up on the next call join (they re-ask every 30 min in the background).
- **0.2.25:** SFU engine (inactive for friends) + "Atualizando o Bando…" card on Windows (`app/update-bridge.js`; it only shows on the NEXT update, since the old version is the one doing the install) + 3 round-3 fixes + sticker file freed + `app/switches.js`.
- **Server** (deployed with no one in a call): SFU only for testers + session owner check + sticker freed.
- **Tests:** full battery 289 checks / 0 failures. New: `sfu-3mais`, `sfu-p2p-safe`, `sfu-mode-unit`, `sfu-mode-clock`, `sim-*` (6).
- **Pending SFU work:**
  - automatic brake at 80/95% of the 1 TB;
  - call report;
  - measure how the live bitrate over the SFU ramps up;
  - a live started inside an SFU call stays VP8 if the call drops to P2P;
  - not tested: a real call with 12+ people, double live audio.
- **Server ping ~160 ms is the floor:** the DO sits in the US. Hint 'sam' lands in MIA/IAD; Miami saves ~20 ms; not worth migrating. It doesn't affect voice.
- Runner lesson: PowerShell output comes back with \r, so `tr -d '\r'` before taskkill. Don't edit a .sh while bash is running it.

## Noite 06→07/10 (dono dormindo, /loop)
- **0.2.24 (~01h):** rodada 2 do Codex: 48 achados, 38 confirmados e corrigidos (10 descartados com motivo), + ajustes dos revisores. Principais: call não cai mais por ACK perdido no resume; mic volta sozinho se o USB cair/voltar; sem piso global de 1 Mbps (live consegue descer em rede ruim); vigia de live travada que reinicia o "assistir" (2x, depois avisa); trocar senha / "desconectar outros PCs" gera token novo (cópia roubada cai); limite de tentativa de senha também no trocar senha/apagar conta/chave; limites de tamanho de mensagem/sinal; tetos de bando/sessão; apagar conta em lotes; DM protegida não cai pra texto aberto com a chave travada; anexos cifrados carregam só quando aparecem na tela; PTT com teto de 90 s se o soltar se perder. Servidor 09a3e83c (ninguém em call). Testes verdes: call+câmeras 9/9, call+reinício 12/12, DMs 15/15, live tela 7/7 e janela 9/9, app real 8/8, hotkeys-unit.
- `test/call-restart.js` deixava 4 wrangler órfãos por rodada no Windows: corrigido (mata a árvore pelo comando).
- **0.2.24 PUBLICADA (~01h10)**, 4 online avisados.
- Rodada 3 do Codex (só o diff das rodadas 1-2, caça regressão, `.claude/codex-review/r3/`): rtc/main/sfu sem achado; 3 leves corrigidos e **commitados, NÃO publicados** (próximo lote, app + servidor): unmute do moderador some se a pessoa estava ensurdecida; observer das imagens cifradas segurando a caixa de mensagens antiga; limpeza de arquivo contava link digitado como texto. DMs 15/15, call+câmeras 9/9, app real 8/8 com eles.
- `test/smoke-app.mjs` deixava o app de teste aberto no Windows: corrigido (mata a árvore antes do shell).
- Laço parado: fila de achados reais secou (rodada 1: 51, rodada 2: 38, rodada 3: 3 leves).
- **0.2.23 publicada (~00h15):** 51 correções da revisão do Codex (verificadas uma a uma; 13 descartadas), desenho da live com tamanho fixo, aviso "Janela minimizada"/"Esperando a imagem", fila de join, chave de DM só com prova de senha, SFU desligado também no servidor (SFU_ENABLED). Testes verdes: call+câmeras 9/9, call+reinício 12/12, DMs 15/15, live tela 7/7 e janela 9/9, app real 8/8.
- **Painel do dono:** `/painel` (chave = scripts/.release-key). Consumo do plano grátis via GraphQL (`web/src/usage.js`); cron de hora em hora quando existirem os segredos CF_API_TOKEN + CF_ACCOUNT_ID (dono cria o token: Account Analytics Read). Enquanto isso `node scripts/painel.js` manda a leitura do PC. Leitura 07/10 ~00h: live/TURN 3,2/1000 GB (0,3%), DO 25,9k/100k no dia (26%, quase tudo teste), R2 1,87/10 GB (19%, inclui balde takes-videos de outro projeto).
- Testes: janelas no 2º monitor sem foco (`test/_quiet.js`); NÃO rodar `test/e2e.js` com o Bando do dono aberto.

## 0.2.22 publicada (2026-10-06 ~22h30, dono autorizou com a turma em call)
- Desempenho (auditoria 42 agentes): live sem cópia antecipada pro SFU; ~5 fps sem ninguém assistindo; câmera 15 fps com 3+; animações finitas; áudio dorme fora da call; iframe da Rádio removido; live sem GPU travada em 720p30.
- **SFU QUEBRADO (bug antigo):** quem assistia pelo SFU recebia pacotes e 0 quadros (H.264 publicado PT 106, SFU oferece PT 125; tirar o munge do push não resolveu; VP8 nem publicou). Desligado: todo mundo assiste direto (P2P_VIEWERS 99) com carga por espectador (3 → 3 Mbps; 4+ → 2,2 Mbps/30fps). Reproduzir: `SFU_USERS=a,b,c SFU_PW=... npx electron test/sfu-live.js` (contas que já existem; o roteiro ainda espera SFU no 2º espectador).
- Ferramenta: `node scripts/admin.js contas | teste [--apagar] | apagar <usuario>` (/api/admin, chave do release). 176 contas de teste apagadas; 37 restam.
- Selo da live via SFU: tamanho/fps lidos do vídeo da tela. Aviso de versão nova no Mac testado no Bando.app real (Mac do GitHub).
- **NÃO rodar test/e2e.js com o Bando do dono aberto:** os atalhos simulados chegam no app dele.
- **Configurações simples IMPLEMENTADAS, não publicadas** (commits 95ff731 + b7c73f7, plano `.specs/planos/config-simples.md`): Recomendado + Opções avançadas em todas as abas, live "Automática" que desce/sobe sozinha (qualityLimitationReason), migração do localStorage. Testado: 6 abas desenham (fotos via `SHOTS=<dir> node test/smoke-app.mjs`), DMs 15/15, call+câmeras 9/9, live 2 espectadores ok. **Falta antes de publicar** (precisa do dono fora da call / Bando fechado): `test/e2e.js` completo (simula atalhos), olhar a janela da live por dentro, ver a qualidade automática agir com jogo pesando.
- Depois: consertar SFU.
- Correção: a linha do 0.2.21 abaixo ("SFU ok, quadros fluindo") estava errada — o vídeo contado era a câmera da Ana, não a live via SFU.

## Lote 0.2.21 PUBLICADO (2026-10-06 ~20h, dono autorizou; servidor 19h50, app 20h00)
- Pós-deploy: e2e com SFU=1 contra produção ok (live via SFU 1280x720, quadros fluindo). Selo de estatística fica vazio na live via SFU (só visual).
- **Ordem obrigatória:** `wrangler deploy` (servidor novo aceita app velho) → esperar o DO trocar (~5 min; `music:shuffle` deixa de dar "evento desconhecido") → tag v0.2.21 → CI → publicar. App 0.2.21 com servidor velho NÃO loga (manda `auth`, não a senha).
- **Call (bug antigo, existia na 0.2.19):** com 3+ pessoas, um par às vezes nunca conectava ("não escuto fulano"). Causas: oferta durante resposta pendente descartada; candidatos ICE cedo jogados fora; os dois ofereciam juntos e o Chromium ficava sem endereço. Correções em rtc.js + vigias (re-oferta 6 s, reconstrução 12 s). `test/call-restart.js` (3 apps, reinício do servidor, um sem servidor 35 s): antes ~1/2 falhava, depois 10/10 rápidos e 3/3 completos.
- **DM ponta a ponta** (plano `.specs/planos/e2e-dm.md`): senha não vai mais pro servidor (`auth` = PBKDF2), chave ECDH por conta embrulhada pela senha, texto e anexos selados. Conta antiga migra no 1º login. `test/e2e-dm.js` 15/15; migração testada com conta no formato antigo (17/17).
- **Rádio** (servidor já publicado): Spotify (música/álbum/playlist/artista → toca do YouTube), playlist do YouTube (o app lê pela internet do usuário quando o YouTube barra a Cloudflare — só com o app 0.2.21), embaralhar, limpar fila, fila 100.
- Incidente: 4 deploys em 40 min derrubaram a call da turma → regra na memória: deploy só em lote e sem ninguém em call.
- **Live** (dono: ~10 fps com 3-4 na call): 720p60 padrão (4,5 Mbps, piso 1,5), 720p30, 1080p30; 1080p60/1440p saíram. Só o 1º espectador direto, do 2º em diante SFU (P2P_VIEWERS 3→1). Câmera mais leve conforme a call cresce (1,8/1,2/0,7 Mbps, 480p com 3+).
- **Câmera preta pros amigos** = mesmo bug da negociação: `test/call-restart.js CAM=1` falhou 2/3 com o código antigo, 0 com o novo.
- **Mac:** workflow `.github/workflows/mac-tests.yml` (só manual: `gh workflow run mac-tests.yml -R Everson9/bando`). Roda num Mac do GitHub: DMs protegidas, `test/smoke-app.mjs` no app do código e no **Bando.app empacotado** (universal), call de 3 com câmeras, call com reinício. **Resultado 06/10 (código do lote 0.2.21): tudo verde no Mac** — DMs 15/15, app do código 8/8, Bando.app empacotado 8/8 (darwin, atalhos nativos ok), call 3 + câmeras 9/9 (run 37530552374), call com reinício 12/12 (run 37536125672). Opção only_restart economiza minutos de Mac (cota 10x). Lição: teste com janelas empilhadas precisa das mesmas flags anti-"dormir" do main.js, senão o mic da janela coberta fica mudo no macOS.

## 0.2.20 — segurança + LGPD (2026-10-06 tarde)
- Servidor publicado (~17h40; o DO só trocou pro código novo ~5 min depois do deploy — conferir com `curl /api/export` = 401, não 426).
- Login vence com 60 dias sem uso (`sessions.created` = último uso). Trocar senha e "Sair dos outros PCs" (`auth:logout-others`) derrubam os outros logins (evento `auth:ended`).
- Presença, perfil e quem está em qual call só vão pra quem divide bando/DM (`relatedIds`). Ao entrar num bando, servidor manda presença + `voice:update` pros dois lados.
- `guild:join`: 10 códigos errados em 10 min trava. Cadastro: máx 6 contas/IP/dia (memória). Senha nova 8+ (login antigo de 6 continua).
- Apagar msg/canal/bando apaga os arquivos do R2 — só se `customMetadata.owner` = autor (link de outro não apaga arquivo alheio).
- `auth:delete` (senha): bando próprio passa pro admin → mod → membro mais antigo; DMs somem inteiras (`dm:delete`); msgs + arquivos + foto apagados. `GET /api/export` (x-token) → JSON com perfil, bandos, conversas, logins, mensagens.
- `/privacidade` no site + rodapé; aceite (13+) no cadastro (`termsAt`). Configurações → Minha conta → Privacidade e dados.
- Teste: script de 28 checagens contra wrangler dev (tudo ok) + e2e completo ok.
- **Em aberto:** criptografia de ponta a ponta das mensagens (decisão de produto, perguntado ao dono); e-mail de contato na política quando tiver domínio.

## Depois da 0.2.9 (2026-10-06, dono acordado) — 0.2.10 publicada ~10h, 0.2.11 em build
- Bandos voltaram pro trilho de ícones à esquerda (dono reprovou as abas no topo: ruim de enxergar). Cartões de sala e "na Resenha" ficam.
- Atalhos personalizáveis + apertar pra falar (plano .specs/planos/atalhos.md, aprovado): app/hotkeys.js com uiohook-napi (só escuta, só em call); aba Configurações → Atalhos; modo do mic em Voz e vídeo. Build: asarUnpack + npmRebuild false. CI Win+Mac passou (run 37464949218). Falta: teste com teclado real dentro de jogo e Mac real (permissão de Acessibilidade).
- 0.2.11: Configurações → Notificações (aviso do Windows, som de msg, piscar, chamadas, sons da call — por PC); clique direito em bando/canal → Silenciar; Renomear canal/sala (dono/admin, evento `channel:rename`, servidor publicado).

- 0.2.12 (~11h): atalhos valem fora da call; filtro de repetição por tempo (AltGr/keyup perdido travava a tecla); log em %APPDATA%/Bando/hotkeys.log (só modificadores, teclas de atalho e botões laterais). Dono tinha gravado mutar = Alt Gr e não funcionou na 0.2.11 — confirmar com o log. **Incidente:** abri dist/win-unpacked (0.2.10) pra teste, o updater instalou por cima e reiniciou o Bando do dono às 10:47; perfis de teste não se atualizam mais.

- 0.2.13: atalhos também pela própria janela do Bando (no PC do dono o uiohook NÃO recebe teclas com o Bando em foco — log provou: Alt Gr chega com Google/Antigravity na frente, nada com o Bando na frente); pressão vista pelos dois em <250 ms conta 1x; gravar atalho também pela janela.
- 0.2.15: sobreposição no jogo (app/overlay.js: janela transparente, clique atravessa, sempre por cima; aparece em call com outro app na frente; anel verde = falando). Voz e vídeo: liga/desliga + canto; atalho "Mostrar / esconder sobreposição". Não injeta no jogo → tela cheia exclusiva pode esconder.
- Diagnóstico: inspector do main do app do dono via `process._debugProcess(pid)` + CDP em 127.0.0.1:9229 (só leitura). Meus keyTap de teste também chegam no Bando do dono — não usar com ele aberto.

- 0.2.17: aba Sobreposição (tamanho, fundo, brilho, nomes, só quem fala, arrastar pra posicionar, atalho, prévia); uploads viram WebP (avatar/ícone 256 quadrado do centro, chat ≤2048, emote 128, figurinha 320; GIF intacto); avatar oval/vazando corrigido (img absoluta).
- 0.2.18: revisão Codex (gpt-5.5, 3 rodadas → aprovado) + agente: PTT não fica preso (fail-safe por repetição, exceto modificadores), cota de upload reservada antes do await e devolvida em falha, nome malformado não queima cota, chamar a galera limitado por pessoa. Servidor publicado.

- 0.2.19: revisão gpt-5.6-sol (config do Codex corrigida de gpt-6.1-sol → gpt-5.6-sol; backup config.toml.bak-antes-modelo-5.6): macOS janela fechada, status de atalho após permissão, conversão de imagem em fila, Pronto cortado, bando silenciado sem chamar. Sobreposição arrastável: não redesenha durante o arrasto, posição arrastada vence atualização velha, após Pronto mostra 2 s e some.

## Corrida da noite 2026-10-06 (dono dormindo, /loop) → v0.2.9
- **v0.2.9 publicada ~04h08 (Win+Mac)** + servidor e site (~03h40). Feed conferido (latest.yml 0.2.9, exe 74390287 bytes). Fluxo: tag `v*` → CI → `gh run download -R Everson9/bando` → copiar pra dist/ → `node scripts/publicar.js`. O publicar agora recusa exe velho em dist/ (aconteceu 1 min: 0.2.8 rotulado 0.2.9, sem efeito porque o latest.yml era o velho).
- **Bug de call corrigido (existia desde a v0.2.5):** depois de reconectar ao servidor, o app derrubava em 20 s os amigos que não tinham caído (timer de "órfão" nunca limpo) e os dois lados podiam travar renegociando ("order of m-lines"), live não chegava. Agora limpa o timer, recalcula polite e, se a oferta não encaixa, recria a conexão. e2e checa 23 s depois.
- Live GPU lê os quadros direto da captura (MediaStreamTrackProcessor → canvas → `requestFrame`), sem `<video>` escondido. Banco `test/live-bench.js` (sem servidor): 58 fps vs 55-57 do caminho antigo vs 49 do OpenH264 cru, em 1080p60 neste PC. `jitterBufferTarget` testado: trava o vídeo (0 fps) → não usar.
- Live: canvas manda 1 quadro por quadro capturado (`captureStream(0)` + `requestFrame`) em vez de reamostrar a 60 Hz (tirava/repetia quadro = engasgo).
- Atalhos globais Ctrl+Shift+M/D (funcionam com o jogo na frente, só durante call; liga/desliga em Voz).
- Volume de amigo até 200% (GainNode acima de 100%).
- Visual: bandos viraram abas no topo; salas de voz em cartões no alto da coluna; Galera mostra em que sala cada um está (DESIGN.md → Composição).
- "Chamar a galera" (sino no painel de voz, ou /chamar): avisa quem está online e fora da call.
- Servidor (publicado): upload sem tamanho recusado, 500 MB/dia por conta, editar msg exige acesso, `voice:summon`, e a limpeza de socket velho com 'drop' (5f8afc4).
- e2e: usa as mesmas flags do app (caminho GPU testado), aceita `SERVER=http://localhost:8799` (wrangler dev com `--compatibility-date 2026-06-24`; se der "conn new", tem dois workerd na mesma porta → matar por PID e subir de novo). Cobre também trocar a fonte da live e chamar a galera.
- Stitch MCP: respondeu (projeto criado) mas `generate_screen_from_text` deu timeout 2x sem gerar tela. Redesign feito na mão.

## Onde parei (2026-10-06 ~06h)
- v0.2.8 (Win+Mac): bandeja (X esconde, clique direito → Sair), som do PC exclui o próprio app no Win11 (`loopbackWithoutChrome`; Win10 não suporta → aviso), sem filtros de voz no som da live, canvas resiste a perda de contexto, fallback sem som se a captura de áudio falhar (caminho Win11 não testado aqui).
- v0.2.6 publicada (Windows; Mac via CI em Everson9/bando). Repo agora é **Everson9/bando** (privado); hxdgDES/bando arquivado. hxdgDES é colaborador (push) → `gh ... -R Everson9/bando` funciona com a conta ativa.
- Servidor publicado com: fechamento correto do WebSocket, `/api/release` (aviso de versão nova, secret RELEASE_KEY + `scripts/.release-key` local), versão mínima 0.2.3, remoção de conexão duplicada na call.
- Live: tela → canvas → H.264 na GPU (MediaFoundation) quando `mediaCapabilities.encodingInfo(webrtc).powerEfficient`; senão VP8 na CPU. Lab no PC do dono (jogo pesado): GPU ~53 fps vs CPU ~38 fps em 1080p. Continua mandando com a janela minimizada (watchdog).
- Calls sobrevivem a queda do servidor: peers re-key por userId (#adopt), grace de 20 s.
- Atualiza ao abrir (splash) — caminho "tem versão nova" ainda não visto rodando de verdade.

## Próximo passo
1. Turma atualizar pra 0.2.21 (correção da call só vale entre quem está na versão nova). Amigo do Mac: instalar 0.2.21 e liberar Acessibilidade.
2. Testar apertar pra falar dentro de jogo de verdade (e no Mac). Se falhar, ler %APPDATA%/Bando/hotkeys.log.
3. Próximo lote: selo de estatística vazio na live via SFU; teste do aviso de atualização no Mac (app velho + versão nova).
4. Domínio → e-mail (cadastro com confirmação + esqueci senha) e e-mail de contato na /privacidade.

## Decisões
- Electron (não Tauri): screen share + áudio do PC confiáveis no Windows; ~335 MB RAM ocioso (medido).
- Backend Cloudflare único DO "main" (cabe algumas centenas ativos/dia no free). Escalar = 1 DO por bando + SFU.
- Voz/live P2P mesh: voz ~8-10/call, live 1080p60 ~4-5 assistindo.
- Live só recebe quem clica "Assistir" (transceiver inactive = sender nem codifica).
- Encoder: câmera vai pra GPU (MediaFoundation). Captura de tela crua o Chromium força pra SW; por isso a live passa por canvas (trilha de canvas pega a GPU). Sem GPU: VP8.
- Ruído: RNNoise (worklet) + noise gate; Opus com FEC.
- Mac sem assinatura: sem auto-update (aviso + link). Assinar = US$99/ano (registrado em investimentos).
- Build local Windows precisa do winCodeSign pré-extraído sem darwin (symlink sem privilégio); no CI não.
