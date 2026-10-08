// Owner tools against the live server (uses scripts/.release-key, same secret as publicar.js).
//   node scripts/admin.js contas                 -> list every account
//   node scripts/admin.js teste                  -> list accounts that look like test accounts
//   node scripts/admin.js teste --apagar         -> delete those (same as "Excluir minha conta")
//   node scripts/admin.js apagar <usuario> ...   -> delete these accounts by username
//   node scripts/admin.js calls [--ver]          -> people in a call now (private vs bando); --ver repeats every 10 s
// SERVER=http://localhost:8799 points it at a local "wrangler dev".
const fs = require('fs');
const path = require('path');

const SERVER = process.env.SERVER || 'https://bando.ej061222.workers.dev';
const key = (process.env.RELEASE_KEY || fs.readFileSync(path.join(__dirname, '.release-key'), 'utf8')).trim();
// Names the automated tests create (test/*.js, scripts used in sessions). Real people never match:
// they would need exactly these prefixes plus random letters.
// Only prefixes with an underscore: a bare pattern like "c + 5 letters" would catch "carlos".
const TEST = /^(ana|beto|caio)_[a-z0-9]{5}$|^smk_[a-z0-9]{6}$|^zz[a-z]*_[a-z0-9]{4,}$|^legado_(um|dois)$/;

async function call(body) {
  let r;
  for (let i = 0; i < 3; i++) { // a hub that was asleep can answer 5xx once
    r = await fetch(SERVER + '/api/admin', { method: 'POST', headers: { 'x-release-key': key, 'content-type': 'application/json' }, body: JSON.stringify(body) });
    if (r.status < 500) break;
    await new Promise((res) => setTimeout(res, 1500));
  }
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.ok) throw new Error(`servidor recusou (${r.status})`);
  return j;
}
const show = (u) => `${u.username.padEnd(22)} ${new Date(u.created).toISOString().slice(0, 16).replace('T', ' ')}  bandos:${u.bandos} dms:${u.dms}${u.online ? '  ONLINE' : ''}`;

async function calls() {
  const { bando: b } = await call({ op: 'stats' });
  const c = b.calls;
  const hora = new Date().toLocaleTimeString('pt-BR');
  if (!c) return console.log(`${hora}  em call: ${b.inCall} (servidor antigo, sem separar privada/bando)`);
  console.log(`${hora}  em call: ${c.dm.people + c.guild.people}  |  privada: ${c.dm.people} pessoa(s) em ${c.dm.rooms} call(s)  |  bando: ${c.guild.people} pessoa(s) em ${c.guild.rooms} sala(s)`);
}

(async () => {
  const [cmd, ...rest] = process.argv.slice(2);
  if (cmd === 'calls') {
    await calls();
    if (rest.includes('--ver')) setInterval(() => calls().catch((e) => console.error(e.message)), 10000);
    return;
  }
  const { users } = await call({ op: 'users' });
  if (cmd === 'contas') {
    users.sort((a, b) => a.created - b.created).forEach((u) => console.log(show(u)));
    console.log(`\n${users.length} conta(s)`);
  } else if (cmd === 'teste') {
    const list = users.filter((u) => TEST.test(u.username));
    list.forEach((u) => console.log(show(u)));
    console.log(`\n${list.length} conta(s) de teste de ${users.length}`);
    if (rest.includes('--apagar') && list.length) {
      const r = await call({ op: 'delete', ids: list.map((u) => u.id) });
      console.log(`apagadas: ${r.deleted.length}`);
    } else if (list.length) console.log('pra apagar: node scripts/admin.js teste --apagar');
  } else if (cmd === 'apagar' && rest.length) {
    const ids = rest.map((n) => users.find((u) => u.username === n.toLowerCase())?.id).filter(Boolean);
    if (ids.length !== rest.length) console.log('não achei:', rest.filter((n) => !users.some((u) => u.username === n.toLowerCase())).join(', '));
    if (ids.length) console.log('apagadas:', (await call({ op: 'delete', ids })).deleted.join(', '));
  } else {
    console.log('uso: node scripts/admin.js contas | teste [--apagar] | apagar <usuario>... | calls [--ver]');
  }
})().catch((e) => { console.error(e.message); process.exit(1); });
