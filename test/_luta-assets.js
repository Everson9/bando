// The fighting game art (assets/jogo-luta/final) is not in git: on a dev PC it comes from the art
// pipeline, in the app from the server's /luta/ (uploaded by scripts/luta-subir.js). CI machines
// (the Mac suite) fetch the published copy into the same folder so sim-luta / luta-preview /
// luta-treino can run. Prints the manifest's "gerado" (the cache key) and exits non-zero if any
// file the manifest lists could not be fetched.
// Run: node test/_luta-assets.js [server]          (KEY_ONLY=1 prints the key without downloading)
const fs = require('fs');
const path = require('path');

const SERVER = (process.argv[2] || 'https://bando.ej061222.workers.dev').replace(/\/$/, '');
const OUT = path.join(__dirname, '..', 'assets', 'jogo-luta', 'final');

(async () => {
  const r = await fetch(SERVER + '/luta/manifest.json');
  if (!r.ok) throw new Error('manifest: ' + r.status);
  const text = await r.text();
  const m = JSON.parse(text);
  console.log('gerado=' + m.gerado);
  if (process.env.KEY_ONLY) return;
  fs.mkdirSync(OUT, { recursive: true });
  fs.writeFileSync(path.join(OUT, 'manifest.json'), text);
  // The server only serves plain names (no dotfiles like .subido.json): those are bookkeeping, not art.
  const files = Object.entries(m.arquivos).filter(([rel]) => !rel.split('/').some((p) => p.startsWith('.')));
  let fails = 0, done = 0, bytes = 0;
  const queue = files.slice();
  const worker = async () => {
    for (let f; (f = queue.shift());) {
      const [rel, info] = f;
      const dest = path.join(OUT, rel);
      if (fs.existsSync(dest) && fs.statSync(dest).size === info.b) { done++; continue; }
      let ok = false;
      for (let tries = 0; tries < 3 && !ok; tries++) {
        try {
          const res = await fetch(`${SERVER}/luta/${rel}?v=${info.h}`);
          if (!res.ok) throw new Error(String(res.status));
          const buf = Buffer.from(await res.arrayBuffer());
          fs.mkdirSync(path.dirname(dest), { recursive: true });
          fs.writeFileSync(dest, buf);
          bytes += buf.length; ok = true;
        } catch (e) { if (tries === 2) { console.log('FAIL ' + rel + ': ' + e.message); fails++; } }
      }
      done++;
    }
  };
  await Promise.all(Array.from({ length: 8 }, worker));
  console.log(`${done} arquivos, ${(bytes / 1e6).toFixed(1)} MB baixados, ${fails} falha(s)`);
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('FAIL ' + (e?.stack || e)); process.exit(1); });
