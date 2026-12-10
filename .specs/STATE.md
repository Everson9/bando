# STATE

Sessões encerradas e seções antigas: texto integral em `.specs/HISTORICO.md`.

## 10/12: 0.2.58 PUBLICADA (tag v0.2.58; Windows e Mac assinado ad-hoc; sem deploy do servidor)
- macOS 15+ no app instalado: live pela janela do próprio Mac (useSystemPicker, experimental no Electron), sem precisar de Gravação de Tela. Cancelar a janela não é erro; outra falha desliga a janela do Mac naquela sessão e volta o seletor do Bando. Testes (app não empacotado) seguem no seletor do Bando; BANDO_SYSTEM_PICKER=1 força.
- Uma vez por versão: mic/tela 'denied' → tccutil reset só do com.bando.app (registro velho do app sem assinatura parecia ligado e não funcionava).
- GPU travou em live pela janela do Mac: encerra e pede pra transmitir de novo (não abre a janela do Mac sozinho).
- **Confirmado pelo Jackson (Mac, 0.2.58, 10/12 noite): "o Bando ficou perfeito"** — mic e live ok. Relatórios dele na 0.2.58: mic vivo (-28 dB), só 2 voice-bad de rede (~9% inventado).
- wdanami baixou a 0.2.58 (online 10/12 23:16), mas relata trava de permissão; nenhum relatório dele na 0.2.58 ainda. Passos dados ao dono: abrir de Aplicativos (não de dentro do dmg: App Translocation esquece permissão), `tccutil reset Microphone|ScreenCapture com.bando.app`, Gatekeeper "Abrir Mesmo Assim".
- **Próximo:** saber qual trava era (print) e se resolveu. Diabinho na tela do dono: se foi no minigolfe é o demônio do buraco de fogo (pedido 09/10); se foi em jogo de fora, ver print.

## 10/12: 0.2.57 PUBLICADA (tag v0.2.57; Windows e Mac; sem deploy do servidor)
- Bug do Mac (Jackson, 0.2.56): mic pedido sem parar e lista de telas vazia. Causa: o app do Mac NUNCA foi assinado (electron-builder 25 trata identity "-" como nome de certificado, não acha e pula). Sem assinatura o macOS não guarda permissão.
- Correção: scripts/mac-adhoc-sign.js (afterPack, codesign --deep -s -; pula as pastas *-temp do universal; Arch.universal é 4, não 3). build.yml reprova se o app do zip/dmg não passar codesign --verify --strict. mac-update.yml: app velho sem assinatura atualiza pra um assinado e confere. Seletor de tela no Mac sem Gravação de Tela: aviso + "Abrir Ajustes".
- Cada versão nova ainda pede mic/tela 1x (ad-hoc muda por build). Gravação de Tela: ligar nos Ajustes e reabrir; se o Bando já estava ligado lá, desligar e ligar.
- **Próximo:** confirmar com o Jackson que a 0.2.57 chegou sozinha, que o mic parou de repetir e que a lista de telas aparece.

## 09/12 (encerramento): 0.2.56 PUBLICADA (tag v0.2.56; Windows e Mac; worker ae09e1e8)
- Entrou: Rádio com catálogo por bando (Mais tocadas/Histórico), som do soundboard por link (PR #1 do Arthur), Mac atualiza sozinho (zip + sha256 + troca do .app; servidor de update FIXO no oficial, versão do pacote conferida), fim do flood de permissão de mic no Mac (teto 3 reaberturas/30 s), toast com teto 3 e ×N, vigia de live preta funcionando ($$, só vídeo visível).
- Provado em Mac real (GitHub Actions): test/mac-update.mjs (0.0.1 → nova em /Applications, 8/8) e test/mic-flood.js (novo 4 aberturas; código velho 24-38, controle negativo). Bateria .github/workflows/mac-suite.yml: 25/27 passam (PR #7); sim-assistir fora (YouTube bloqueia runner), voz-direta cancelado por tempo.
- Repo PÚBLICO. CI em todo PR (ci.yml). Release: tag → build.yml compila Win+Mac → release-assets.yml anexa na GitHub Release → node scripts/release-github.js X baixa no D: (CDN; artefato direto saía a 150 KB/s) e publica.
- PIX_KEY/PIX_NAME viraram secret do Worker (saíram do wrangler.jsonc público). Todo deploy novo mantém os secrets; não recolocar como var.
- Codex sem créditos até 21/12: revisões por subagente em contexto limpo (achou bloqueador: update do Mac aceitava servidor vindo do renderer; corrigido).
- **Primeira vez no Mac:** quem está na 0.2.55 baixa o dmg e arrasta uma última vez; a partir da 0.2.56 atualiza sozinho. macOS pede o mic 1x por versão (sem assinatura Apple: investimento registrado, US$99/ano).
- **Próximo:** confirmar com a galera do Mac que a 0.2.57 (quando sair) troca sozinha; ler relatórios da 0.2.56; mic quase mudo da Ana visto 1x no call-restart antigo no Mac (não repetiu na main atual) — observar.

## 19/10 noite (encerramento): 0.2.55 PUBLICADA (tag v0.2.55 = 525e5e0; Windows publicado; Mac publicado (Codemagic build 6ad6a6ccd107fa6cb21fc20e))
- Leva: queda do pc de receber do SFU com voz direta de pé reabre só ele (máx 2/min; sem voz nele nem puxando); freio de upload da voz direta (RTT médio > 600 ms ou perda > 10% na maioria dos links por 15 s: voz sobe 1x pro SFU por 10 min, dobrando; link segura 4 s na troca; cópia do SFU fecha quando ninguém precisa). test/voz-direta.js passos 1d e 3b, TUDO OK. Revisão por subagente Claude: 5 achados, todos corrigidos (41c2c21). Sem deploy do servidor.
- Decisões do dono 19/10: aviso de app velho DESCARTADO; ping de luta pulado; Phaçanha atualiza se quiser; e-mails fechados até ter domínio; limpar o temp do Claude do dinasty-studio (3,2 GB) fica com ele.
- Disco: apagados dist/ (628 MB) e cache do npm (988 MB). assets/ (976 MB, arte original, fora do git) mantido.
- **Aberto:** só monitorar câmera em call real de 3+ pelos relatórios. Dono volta "num dia cheio" pra isso.
- **Próximo:** ler relatórios da 0.2.55 (vozFlags, voz.freios no relatório, sfu-fallback deve cair bastante); se o Mac não estiver em release/latest.json (wrangler r2 object get bando-files/release/latest.json --pipe --remote), rodar o publicar do Mac.

## 19/10 noite: 0.2.54 PUBLICADA (Windows e Mac pelo Codemagic build 16; tag v0.2.54 = 05f8ef4)
- Leva: luta 2ª seguida (135ef84), live preta (195d9cd), Sensibilidade do mic com piso -70 dB depois de 1 s (71fdf00), correções da revisão (6fb712d: pacote de luta sem mid de app 0.2.53 com tick muito à frente é descartado; vigia do vídeo preto parada com app minimizado e relatório com uid).
- Codex sem créditos (dono não pagou): revisão por subagente Claude em contexto limpo, 5 achados, 4 corrigidos; o 5º (início da primeira palavra depois de silêncio longo pode perder ~10-20 ms) fica de olho.
- Sem deploy do servidor (worker igual ao d7961637). Testes: voz-direta TUDO OK, sim-luta TUDO OK, luta-rollback, vad-gate-unit.
