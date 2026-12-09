# Bando

Chat, voz e transmissão de tela para um grupo de amigos. App desktop (Windows e macOS) feito em
Electron, com servidor em Cloudflare Workers.

O que tem: contas e bandos (servidores), canais de texto e voz, DM, anexos, reações, emotes e
figurinhas, voz com supressão de ruído (RNNoise) e portão por voz, câmera, live de tela com áudio,
Rádio (YouTube sincronizado com fila), soundboard, cargos e moderação, jogos em grupo e
atualização automática.

## Rodar

```bash
npm install
npm start            # abre o app
npm run segundo      # segunda janela com outro perfil, para testar call consigo mesmo
```

Servidor (`web/`): `cd web && npx wrangler dev` local, `npm run site` publica.

## Testes

Unitários sem janela: `node test/<nome>-unit.js`. Os demais abrem o Electron de verdade
(`npx electron test/<nome>.js`) e rodam mudos. Detalhes e regras em `AGENTS.md`.

## Estrutura

| Pasta | O quê |
|---|---|
| `app/` | processo principal, preload e interface (`app/renderer/`) |
| `web/` | Worker + Durable Object + site público |
| `test/` | testes unitários e de app real |
| `scripts/` | publicação, arte, utilitários |
| `tools/voice-bench/` | bancada de medição de voz |
| `.specs/` | estado, planos, design e decisões |

## Contribuir

Branch própria e PR para `main`. Feature nova começa com um plano em `.specs/planos/`.
Leia `AGENTS.md` antes.
