// Runs on npm install / npm ci (postinstall): patches electron-builder's NSIS templates so an
// auto-update doesn't refresh every icon in Explorer.
// Stock templates call SHChangeNotify(SHCNE_ASSOCCHANGED) on every install and uninstall. On an update
// the shortcuts are kept (KeepShortcuts), so that refresh only made the whole desktop flash, and the
// uninstaller's one ran while Bando.exe was moved away: the shortcut/taskbar icon went blank.
// First installs and real uninstalls still refresh. The uninstaller that runs during an update is the
// one the PREVIOUS version installed, so its half only takes effect one update later.
// Fails loudly if a newer electron-builder changed the lines, so the fix never silently disappears.
const fs = require('fs');
const path = require('path');

const dir = path.join(__dirname, '..', 'node_modules', 'app-builder-lib', 'templates', 'nsis');
const MARK = '; bando: no icon refresh on update';
const edits = [
  ['include/installer.nsh', "      System::Call 'Shell32::SHChangeNotify(i 0x8000000, i 0, i 0, i 0)'"],
  ['uninstaller.nsh', "  System::Call 'shell32::SHChangeNotify(i, i, i, i) v (0x08000000, 0, 0, 0)'"],
];

if (!fs.existsSync(dir)) return; // production install without electron-builder
for (const [rel, line] of edits) {
  const file = path.join(dir, rel);
  let s = fs.readFileSync(file, 'utf8');
  if (s.includes(MARK)) continue;
  const eol = s.includes('\r\n') ? '\r\n' : '\n';
  const at = s.indexOf(line + eol);
  if (at < 0 || s.indexOf(line + eol, at + 1) >= 0) throw new Error(`patch-nsis: line not found exactly once in ${rel}`);
  const indent = line.match(/^ */)[0];
  const wrapped = [`${indent}${MARK}`, `${indent}\${ifNot} \${isUpdated}`, `  ${line}`, `${indent}\${endIf}`].join(eol);
  s = s.slice(0, at) + wrapped + s.slice(at + line.length);
  fs.writeFileSync(file, s);
  console.log(`patch-nsis: ${rel} patched`);
}
