// Soundboard sound from a link against the real Myinstants (network). Same module and the same
// network path the app's main process uses (app/sound-link.js: pinnedFetch + dns lookup).
// Usage: node test/sound-link-real.js
const S = require('../app/sound-link.js');
const dns = require('dns');

let falhas = 0;
const ok = (c, m) => { console.log(`${c ? 'OK  ' : 'FALHA'} ${m}`); if (!c) falhas++; };
const lookup = (h, o) => dns.promises.lookup(h, o);
const env = { fetchImpl: S.pinnedFetch(lookup), lookup };
const mp3 = (b) => { const a = new Uint8Array(b); return (a[0] === 0x49 && a[1] === 0x44 && a[2] === 0x33) || (a[0] === 0xff && (a[1] & 0xe0) === 0xe0); };

(async () => {
  let r = await S.fetchSoundFromLink('https://www.myinstants.com/pt/instant/faaah-63455/', env);
  ok(r.ok && r.name === 'FAAAH' && r.ext === 'mp3' && mp3(r.bytes), `página do Myinstants: ${r.error || `${r.name}.${r.ext}, ${r.bytes.byteLength} bytes`}`);
  r = await S.fetchSoundFromLink('myinstants.com/pt/instant/faaah-63455', env);
  ok(r.ok && r.name === 'FAAAH', `copiado sem https e sem www: ${r.error || r.name}`);
  r = await S.fetchSoundFromLink('https://www.myinstants.com/media/sounds/faaah.mp3', env);
  ok(r.ok && r.name === 'faaah' && mp3(r.bytes), `link direto do .mp3: ${r.error || r.name}`);
  r = await S.fetchSoundFromLink('http://www.myinstants.com/media/sounds/faaah.mp3', env);
  ok(r.ok && mp3(r.bytes), `http que redireciona pra https: ${r.error || 'ok'}`);
  r = await S.fetchSoundFromLink('https://www.myinstants.com/pt/index/br/', env);
  ok(!r.ok && r.error === S.ERR.notAudio, `página que não é de um som: ${r.error}`);
  r = await S.fetchSoundFromLink('https://www.myinstants.com/pt/instant/nao-existe-de-jeito-nenhum-999999/', env);
  ok(!r.ok, `som que não existe: ${r.error}`);

  console.log(falhas ? `\n${falhas} falha(s)` : '\ntudo OK');
  process.exit(falhas ? 1 : 0);
})();
