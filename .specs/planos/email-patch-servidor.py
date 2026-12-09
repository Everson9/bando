import os
os.chdir(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'))

def patch(p, pairs):
    s = open(p, encoding='utf8').read()
    for old, new in pairs:
        assert old in s, (p, old[:70])
        s = s.replace(old, new, 1)
    open(p, 'w', encoding='utf8').write(s)

patch('web/src/worker.js', [
("""      CREATE INDEX IF NOT EXISTS messages_channel_ts ON messages (channel, ts);""",
"""      CREATE INDEX IF NOT EXISTS messages_channel_ts ON messages (channel, ts);
      CREATE TABLE IF NOT EXISTS codes (user_id TEXT NOT NULL, purpose TEXT NOT NULL, code_hash TEXT NOT NULL, expires INTEGER NOT NULL, tries INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (user_id, purpose));"""),
# helpers on the class
("""  // ---------- sockets ----------""",
"""  // ---------- e-mail (Resend) ----------
  // Only on when a sender on a verified domain is configured (RESEND_KEY + EMAIL_FROM secrets).
  emailOn() { return !!(this.env.RESEND_KEY && this.env.EMAIL_FROM); }
  userByLogin(login) {
    const l = String(login || '').trim().toLowerCase();
    return Object.values(this.users).find((u) => u.username === l || (u.email && u.email === l));
  }
  async sha(text) {
    const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
    return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
  }
  async sendCode(user, purpose, to = user.email) {
    if (!this.emailOn() || !to) return { ok: false, error: 'E-mail desligado no servidor' };
    const now = Date.now();
    if (user.lastCodeAt && now - user.lastCodeAt < 60_000) return { ok: false, error: 'Espera 1 minuto pra pedir outro código' };
    const code = String(crypto.getRandomValues(new Uint32Array(1))[0] % 1_000_000).padStart(6, '0');
    this.sql.exec('INSERT OR REPLACE INTO codes (user_id, purpose, code_hash, expires, tries) VALUES (?, ?, ?, ?, 0)', user.id, purpose, await this.sha(user.id + code), now + 15 * 60_000);
    user.lastCodeAt = now; this.store('user', user);
    const title = purpose === 'reset' ? 'Seu código pra trocar a senha' : 'Confirme seu e-mail no Bando';
    const html = `<div style="font-family:Arial,sans-serif;background:#0E0F12;color:#EEF0F3;padding:32px;border-radius:12px;max-width:440px">
      <div style="color:#C8F25A;font-weight:800;letter-spacing:.2em">BANDO</div>
      <h2 style="margin:16px 0 8px">${title}</h2>
      <p style="color:#A3AAB6;margin:0 0 20px">Oi, ${user.name.replace(/[<>&]/g, '')}! Use este código no app (vale 15 minutos):</p>
      <div style="font-size:36px;font-weight:800;letter-spacing:.3em;color:#C8F25A">${code}</div>
      <p style="color:#A3AAB6;font-size:13px;margin-top:24px">Não pediu isso? Pode ignorar este e-mail.</p></div>`;
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { authorization: `Bearer ${this.env.RESEND_KEY}`, 'content-type': 'application/json' },
      body: JSON.stringify({ from: this.env.EMAIL_FROM, to: [to], subject: `${code} é seu código do Bando`, html, text: `${title}: ${code} (vale 15 minutos)` }),
    });
    if (!r.ok) { console.error('resend', r.status, await r.text()); return { ok: false, error: 'Não consegui mandar o e-mail agora' }; }
    return { ok: true };
  }
  async checkCode(user, purpose, code) {
    const row = [...this.sql.exec('SELECT code_hash, expires, tries FROM codes WHERE user_id = ? AND purpose = ?', user.id, purpose)][0];
    if (!row || Date.now() > row.expires) return 'Código vencido. Pede outro.';
    if (row.tries >= 5) return 'Errou demais. Pede outro código.';
    if (!safeEqual(await this.sha(user.id + String(code || '').trim()), row.code_hash)) {
      this.sql.exec('UPDATE codes SET tries = tries + 1 WHERE user_id = ? AND purpose = ?', user.id, purpose);
      return 'Código errado';
    }
    this.sql.exec('DELETE FROM codes WHERE user_id = ? AND purpose = ?', user.id, purpose);
    return null;
  }
  needsVerify(u) { return this.emailOn() && u.email && !u.emailVerified; }

  // ---------- sockets ----------"""),
("""  publicUser(u) { return u && { id: u.id, name: u.name, username: u.username, color: u.color, avatar: u.avatar || null, status: u.status || '' }; }""",
"""  publicUser(u) { return u && { id: u.id, name: u.name, username: u.username, color: u.color, avatar: u.avatar || null, status: u.status || '' }; }
  selfUser(u) { return { ...this.publicUser(u), email: u.email || null, emailVerified: !!u.emailVerified }; }"""),
("""      me: this.publicUser(me),
      guilds:""", """      me: this.selfUser(me),
      emailOn: this.emailOn(),
      guilds:"""),
# register: email
("""        const password = String(d.password || '');
        if (!/^[a-z0-9_.]{3,20}$/.test(username)) return { ok: false, error: 'Usuário: 3 a 20 letras, números, _ ou .' };""",
"""        const password = String(d.password || '');
        const email = String(d.email || '').trim().toLowerCase();
        if (!/^[a-z0-9_.]{3,20}$/.test(username)) return { ok: false, error: 'Usuário: 3 a 20 letras, números, _ ou .' };
        if (this.emailOn() && !email) return { ok: false, error: 'Coloca seu e-mail' };
        if (email && !/^[^\\s@]{1,64}@[^\\s@]{1,190}\\.[a-z]{2,}$/.test(email)) return { ok: false, error: 'E-mail inválido' };
        if (email && Object.values(this.users).some((u) => u.email === email)) return { ok: false, error: 'Esse e-mail já tem conta. Tenta "Esqueci a senha".' };"""),
("""        this.users[u.id] = u; this.store('user', u);
        return this.login(ws, u, this.newSession(u.id));
      }, true),""",
"""        if (email) u.email = email;
        this.users[u.id] = u; this.store('user', u);
        if (this.needsVerify(u)) {
          const sent = await this.sendCode(u, 'verify');
          return { ok: true, needVerify: true, username: u.username, email: u.email, warn: sent.ok ? null : sent.error };
        }
        return this.login(ws, u, this.newSession(u.id));
      }, true),

      'auth:config': H(function () { return { ok: true, email: this.emailOn() }; }, true),

      'auth:verify': H(async function ({ ws, d }) {
        const u = this.userByLogin(d.username);
        if (!u) return { ok: false, error: 'Conta não encontrada' };
        if (u.emailVerified) return this.login(ws, u, this.newSession(u.id));
        const err = await this.checkCode(u, 'verify', d.code);
        if (err) return { ok: false, error: err };
        u.emailVerified = true; this.store('user', u);
        return this.login(ws, u, this.newSession(u.id));
      }, true),

      'auth:resend': H(async function ({ d }) {
        const u = this.userByLogin(d.username);
        if (!u || !this.needsVerify(u)) return { ok: true };
        return this.sendCode(u, 'verify');
      }, true),

      'auth:forgot': H(async function ({ d }) {
        const u = this.userByLogin(d.login);
        if (!u || !u.email) return { ok: false, error: 'Não achei conta com e-mail com esse usuário/e-mail' };
        const r = await this.sendCode(u, 'reset');
        return r.ok ? { ok: true, username: u.username, hint: u.email.replace(/^(.{2}).*(@.*)$/, '$1•••$2') } : r;
      }, true),

      'auth:reset': H(async function ({ ws, d }) {
        const u = this.userByLogin(d.login);
        if (!u) return { ok: false, error: 'Conta não encontrada' };
        if (String(d.password || '').length < 6) return { ok: false, error: 'Senha precisa de 6+ caracteres' };
        const err = await this.checkCode(u, 'reset', d.code);
        if (err) return { ok: false, error: err };
        Object.assign(u, await hashPassword(String(d.password)));
        u.emailVerified = true; // they proved access to the mailbox
        this.store('user', u);
        this.sql.exec('DELETE FROM sessions WHERE user_id = ?', u.id);
        for (const s of this.sockets()) if (s.att.userId === u.id) try { s.ws.close(4001, 'senha trocada'); } catch {}
        return this.login(ws, u, this.newSession(u.id));
      }, true),

      'profile:email': H(async function ({ me, d }) {
        const email = String(d.email || '').trim().toLowerCase();
        if (!/^[^\\s@]{1,64}@[^\\s@]{1,190}\\.[a-z]{2,}$/.test(email)) return { ok: false, error: 'E-mail inválido' };
        if (Object.values(this.users).some((u) => u.email === email && u.id !== me.id)) return { ok: false, error: 'Esse e-mail já é de outra conta' };
        me.email = email; me.emailVerified = false; this.store('user', me);
        const sent = this.emailOn() ? await this.sendCode(me, 'verify') : { ok: true };
        return { ok: true, me: this.selfUser(me), sent: sent.ok, warn: sent.ok ? null : sent.error };
      }),

      'profile:verify': H(async function ({ me, d }) {
        const err = await this.checkCode(me, 'verify', d.code);
        if (err) return { ok: false, error: err };
        me.emailVerified = true; this.store('user', me);
        return { ok: true, me: this.selfUser(me) };
      }),

      'profile:resend': H(async function ({ me }) {
        if (!me.email || me.emailVerified) return { ok: true };
        return this.sendCode(me, 'verify');
      }),"""),
# login: unverified e-mail gets a code instead of a session
("""        this.fails.delete(username);
        return this.login(ws, u, this.newSession(u.id));""",
"""        this.fails.delete(username);
        if (this.needsVerify(u)) {
          const sent = await this.sendCode(u, 'verify');
          return { ok: true, needVerify: true, username: u.username, email: u.email, warn: sent.ok ? null : sent.error };
        }
        return this.login(ws, u, this.newSession(u.id));"""),
# login by e-mail too
("""        const u = Object.values(this.users).find((x) => x.username === username);
        if (!u) return fail();""",
"""        const u = this.userByLogin(username);
        if (!u) return fail();"""),
("""        this.toAll('user:update', this.publicUser(me));
        return { ok: true, me: this.publicUser(me) };""",
"""        this.toAll('user:update', this.publicUser(me));
        return { ok: true, me: this.selfUser(me) };"""),
])
print('ok')
