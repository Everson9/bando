// Runs on npm install / npm ci (postinstall): patches electron-builder's NSIS templates so an
// auto-update doesn't refresh every icon in Explorer.
// Stock templates call SHChangeNotify(SHCNE_ASSOCCHANGED) on every install and uninstall: the whole
// desktop flashes. On an update the shortcuts are kept (KeepShortcuts), so:
// - uninstaller: no refresh on update. Its stock refresh ran while Bando.exe was moved away and cached
//   a blank icon.
// - installer: on update, refresh only Bando's own items (SHCNE_UPDATEITEM on the exe and its
//   shortcuts), once the new files are in. 0.2.31 dropped this refresh entirely and the blank icon
//   cached by the old uninstaller stayed.
// First installs and real uninstalls keep the stock refresh. The uninstaller that runs during an update
// is the one the PREVIOUS version installed, so its half only takes effect one update later.
// Fails loudly if a newer electron-builder changed the lines, so the fix never silently disappears.
const fs = require('fs');
const path = require('path');

const dir = path.join(__dirname, '..', 'node_modules', 'app-builder-lib', 'templates', 'nsis');
const MARK = '; bando: targeted icon refresh on update (v2)';
// SHCNE_UPDATEITEM (0x2000), SHCNF_PATHW | SHCNF_FLUSH (0x1005).
const item = (p) => `System::Call 'Shell32::SHChangeNotify(i 0x2000, i 0x1005, w "${p}", i 0)'`;
const edits = [
  ['include/installer.nsh', "      System::Call 'Shell32::SHChangeNotify(i 0x8000000, i 0, i 0, i 0)'", [
    item('$appExe'), item('$newDesktopLink'), item('$newStartMenuLink'),
    item('$APPDATA\\Microsoft\\Internet Explorer\\Quick Launch\\User Pinned\\TaskBar\\Bando.lnk'),
  ]],
  ['uninstaller.nsh', "  System::Call 'shell32::SHChangeNotify(i, i, i, i) v (0x08000000, 0, 0, 0)'", []],
];

if (!fs.existsSync(dir)) return; // production install without electron-builder
for (const [rel, line, onUpdate] of edits) {
  const file = path.join(dir, rel);
  let s = fs.readFileSync(file, 'utf8');
  if (s.includes(MARK)) continue;
  const eol = s.includes('\r\n') ? '\r\n' : '\n';
  const indent = line.match(/^ */)[0];
  // A node_modules patched by the first version of this script: put the stock line back first.
  const v1 = [`${indent}; bando: no icon refresh on update`, `${indent}\${ifNot} \${isUpdated}`, `  ${line}`, `${indent}\${endIf}`].join(eol);
  if (s.includes(v1)) s = s.replace(v1, line);
  const at = s.indexOf(line + eol);
  if (at < 0 || s.indexOf(line + eol, at + 1) >= 0) throw new Error(`patch-nsis: line not found exactly once in ${rel}`);
  const out = [`${indent}${MARK}`, `${indent}\${ifNot} \${isUpdated}`, `  ${line}`];
  if (onUpdate.length) out.push(`${indent}\${else}`, ...onUpdate.map((c) => `${indent}  ${c}`));
  out.push(`${indent}\${endIf}`);
  s = s.slice(0, at) + out.join(eol) + s.slice(at + line.length);
  fs.writeFileSync(file, s);
  console.log(`patch-nsis: ${rel} patched`);
}
