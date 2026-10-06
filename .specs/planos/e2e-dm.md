# Criptografia de ponta a ponta nas conversas privadas (DM)

Aprovado pelo dono em 2026-10-06 ("vai na recomendação"): ponta a ponta só nas DMs, bandos seguem como estão.

## O que muda pro usuário
- DM nova entre dois apps atualizados: texto e anexos saem do PC já embaralhados. O servidor guarda só o embaralhado.
- Cadeado no topo da DM: "criptografada de ponta a ponta" ou "sem criptografia: fulano precisa atualizar o Bando".
- Qualquer PC entra com usuário + senha e lê o histórico (a chave viaja guardada pela senha).
- **Esqueceu a senha = perdeu as DMs criptografadas.** (Hoje não existe "esqueci a senha"; quando existir, avisar isso na tela.)
- Quem já está logado vê uma vez: "Digite sua senha pra ativar a criptografia das conversas".

## Como funciona
1. **Senha não vai mais pro servidor.** O app manda `auth = PBKDF2(senha, "bando-auth:" + usuário)`; o servidor guarda `PBKDF2(auth, sal)`. App antigo que manda a senha crua continua funcionando: o servidor calcula o `auth` ele mesmo.
   - Conta antiga: no 1º login pelo app novo, ele manda senha + `auth` uma vez; o servidor confere a senha, troca pelo `auth` e marca `v2`.
2. **Chave de cada pessoa:** par ECDH P-256 gerado no PC. A privada sobe embrulhada (AES-GCM com chave `PBKDF2(senha, sal_e2e)`, que nunca sai do PC). A pública vai no perfil (`pub`).
3. **Chave da DM:** ECDH(minha privada, pública do outro) → HKDF → AES-GCM 256. Cada mensagem com IV aleatório.
4. **Mensagem:** `enc = { v: 1, iv, ct }`. O `ct` carrega `{ content, attachments }`; o servidor põe um aviso em `content` pros apps antigos.
5. **Anexo:** os bytes são embrulhados antes do upload (sobe como `.bin`); nome e tipo vão dentro do `ct`; o app baixa, desembrulha e mostra.
6. **No PC:** a privada fica no IndexedDB como CryptoKey não-exportável (login por token não pede senha).
7. Trocar senha pelo app novo re-embrulha a privada. Trocar pelo app antigo com chave ativa: servidor recusa ("atualize o app").

## Fora de escopo
- Bandos (canais) com criptografia de ponta a ponta.
- Criptografar o histórico antigo de DM (fica como está).
- Sigilo futuro (forward secrecy / Double Ratchet); chave por DM é estática.
- Código de segurança pra conferir a chave do outro (MITM pelo servidor ainda possível em tese; anotado).
- Reações, "digitando", quem está online: continuam visíveis pro servidor (metadado).
- Exportar dados descriptografado (o export do servidor traz o embaralhado).
