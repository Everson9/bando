# STATE

Sessões encerradas e seções antigas: texto integral em `.specs/HISTORICO.md`.

## 09/12 (corrida autônoma, dono fora)
- **Repo Everson9/bando PÚBLICO** (dono autorizou). Histórico de 471 commits varrido por segredo antes: limpo. AGENTS.md público só com regras do projeto; rotina do ecossistema em AGENTS.local.md + CLAUDE.local.md (fora do git). README novo. Bando marcado como dupla (Arthur). CI novo (ci.yml: sintaxe + unit + gitleaks) em PR e main.
- **Mergeados:** #2 (limpeza/público) e #1 (Arthur: som do soundboard por link do Myinstants/.mp3 + fix do seletor da vigia de live preta: `$` trocado por `$$`).
- **PR #3 aberto** (fix/mac-mic-e-update): flood de permissão de mic no Mac (rtc.js reabria o mic a cada 700 ms sem teto; agora pergunta ao macOS 1x pelo main, negado não chama getUserMedia, teto 3 reaberturas/30 s) + Mac atualiza sozinho (CI gera Bando-Mac.zip, publicar.js sobe com sha256, worker /download/mac-zip, app baixa/confere/ditto + script sh troca o .app depois de sair, com rollback e fallback admin). Revisão em contexto limpo: 8 achados, todos corrigidos. scripts/release-github.js: Windows e Mac pelo GitHub Actions (grátis agora), baixa no D: e publica.
- **PR #4 aberto** (feat/radio-catalogo): Rádio com abas Fila · Mais tocadas · Histórico por bando (kv musiccat:<guild>, 1 linha escrita por música) e só a lista rola; toast com teto 3 e ×N (spam de soundboard com a call fora da tela empilhava toast subindo a janela). Plano .specs/planos/radio-catalogo.md.
- **Próximo:** merge #3/#4 com CI verde → release em lote (deploy do worker junto, Codex revisa antes de publicar). A 1ª versão com o zip ainda atualiza pelo link no Mac; a seguinte troca sozinha: conferir num Mac real. Apple Developer (US$99/ano) registrado no painel como futuro.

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
