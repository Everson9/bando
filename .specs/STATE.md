# STATE

Sessões encerradas e seções antigas: texto integral em `.specs/HISTORICO.md`.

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
