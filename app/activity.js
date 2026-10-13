// What the person is playing / listening to (plan .specs/planos/perfil.md). The renderer calls
// scan() every 20 s; nothing here keeps state or talks to the server.
//   Windows: `tasklist` (the plain listing has no window titles, so Spotify's title is read with a
//            second `tasklist /v` filtered to Spotify.exe, only when Spotify is open).
//   Mac:     `ps -axco command`, and AppleScript for Spotify.
// No shell, no window flashing (windowsHide), no extra permission on Windows.
const { execFile } = require('child_process');
const GAMES = require('./games.json');

const run = (cmd, args, extra) => new Promise((resolve) => {
  execFile(cmd, args, { windowsHide: true, timeout: 8000, maxBuffer: 4 * 1024 * 1024, ...extra }, (err, out) => resolve(err ? '' : String(out)));
});

// One CSV line of tasklist ("a","b",...) into its fields.
function csv(line) {
  const out = [];
  const re = /"((?:[^"]|"")*)"/g;
  let m;
  while ((m = re.exec(line))) out.push(m[1].replace(/""/g, '"'));
  return out;
}
const base = (exe) => exe.toLowerCase().replace(/\.exe$/, '');

const BY_EXE = new Map();
for (const g of GAMES) for (const e of g.exe) BY_EXE.set(e, g);
const slug = (s) => s.toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);

async function processNames() {
  if (process.platform === 'win32') {
    const out = await run('tasklist', ['/fo', 'csv', '/nh']);
    return out.split(/\r?\n/).map((l) => csv(l)[0]).filter(Boolean).map(base);
  }
  if (process.platform === 'darwin') {
    const out = await run('ps', ['-axco', 'command']);
    return out.split('\n').slice(1).map((l) => l.trim().toLowerCase()).filter(Boolean);
  }
  return [];
}

// "Artista - Música" from the Spotify window. Paused shows just "Spotify", "Spotify Premium" etc.:
// that is no music. A title with more " - " keeps the rest in the song ("Song - Remastered").
function splitSong(title) {
  const t = String(title || '').trim();
  const i = t.indexOf(' - ');
  if (i <= 0 || /^spotify( free| premium)?$/i.test(t)) return null;
  const artist = t.slice(0, i).trim().slice(0, 100), song = t.slice(i + 3).trim().slice(0, 100);
  return artist && song ? { title: song, artist } : null;
}

async function spotify() {
  if (process.platform === 'win32') {
    // Through cmd with code page 65001: tasklist writes the OEM code page otherwise and accents break
    // ("Matuê"). /v filtered to one image is ~150 ms; unfiltered it takes 8 s+ (measured 13/10).
    const out = await run('cmd', ['/d /s /c "chcp 65001>nul & tasklist /v /fo csv /nh /fi "imagename eq Spotify.exe""'], { windowsVerbatimArguments: true });
    // Spotify runs several processes; only the main window has a real title (the rest say N/A).
    for (const line of out.split(/\r?\n/)) {
      const f = csv(line);
      const song = f.length > 8 ? splitSong(f[f.length - 1]) : null;
      if (song) return song;
    }
    return null;
  }
  if (process.platform === 'darwin') {
    const out = await run('osascript', ['-e', 'tell application "Spotify" to if player state is playing then return (artist of current track) & " - " & (name of current track)']);
    return splitSong(out);
  }
  return null;
}

// custom: [{ exe, name }] the person added by hand ("Adicionar jogo"), checked before the list.
async function scan({ custom = [], games = true, music = true } = {}) {
  const t0 = Date.now();
  const names = await processNames();
  const set = new Set(names);
  let game = null;
  if (games) {
    for (const c of Array.isArray(custom) ? custom.slice(0, 50) : []) {
      const e = typeof c?.exe === 'string' ? base(c.exe) : '';
      if (e && set.has(e)) { game = { id: 'c:' + e.slice(0, 60), name: String(c.name || e).slice(0, 64) }; break; }
    }
    if (!game) for (const n of names) { const g = BY_EXE.get(n); if (g) { game = { id: g.steam ? 's:' + g.steam : 'n:' + slug(g.n), name: g.n }; break; } }
  }
  const song = music && (set.has('spotify')) ? await spotify() : null;
  return { game, music: song, ms: Date.now() - t0 };
}

// Programs with a window right now, for "Adicionar jogo" (on demand only, ~600 ms: PowerShell;
// tasklist /v over every process takes 8 s+, measured 13/10).
async function windows() {
  if (process.platform === 'win32') {
    const out = await run('powershell', ['-NoProfile', '-Command', '[Console]::OutputEncoding=[Text.Encoding]::UTF8; Get-Process | Where-Object { $_.MainWindowTitle } | ForEach-Object { $_.ProcessName + [char]9 + $_.MainWindowTitle }']);
    const seen = new Map();
    for (const line of out.split(/\r?\n/)) {
      const [name, title] = line.split('\t');
      if (!name || !title) continue;
      const exe = base(name.trim());
      if (!seen.has(exe)) seen.set(exe, { exe, title: title.trim().slice(0, 80) });
    }
    return [...seen.values()].filter((w) => !['explorer', 'bando', 'electron', 'textinputhost', 'applicationframehost'].includes(w.exe));
  }
  if (process.platform === 'darwin') {
    const out = await run('osascript', ['-e', 'tell application "System Events" to get name of (processes where background only is false)']);
    return out.split(',').map((s) => s.trim()).filter(Boolean).map((n) => ({ exe: n.toLowerCase(), title: n }));
  }
  return [];
}

// Covers that aren't at Steam's plain address (newer games keep a hashed path): id -> image.
const covers = () => Object.fromEntries(GAMES.filter((g) => g.img && g.steam).map((g) => ['s:' + g.steam, g.img]));

module.exports = { scan, windows, splitSong, covers, csv };
