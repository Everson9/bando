// electron-builder afterPack hook: ad-hoc signs the finished universal Bando.app.
// electron-builder 25 does not ad-hoc sign with "identity": "-" (it looks for a keychain identity
// named "-", finds none and skips signing), so the app shipped with only the linker signatures.
// macOS then can't tie a privacy grant to the app: the microphone prompt came back on every
// getUserMedia and Screen Recording never stuck, so the screen picker stayed empty (09/12, Mac users
// on 0.2.56). A real ad-hoc signature makes each grant stick for that build; a new version still asks
// once (the signature changes), until there's an Apple Developer ID.
// Only the universal app: the per-arch temp apps get merged afterwards, and signing them makes their
// _CodeSignature files differ, which @electron/universal refuses.
const { execFileSync } = require('child_process');
const path = require('path');

const UNIVERSAL = 3; // builder-util Arch.universal

exports.default = async function adhocSign(context) {
  if (context.electronPlatformName !== 'darwin' || context.arch !== UNIVERSAL) return;
  // The per-arch apps also arrive with arch universal, in dist/mac-universal-<arch>-temp.
  if (/-temp$/.test(path.basename(context.appOutDir))) return;
  const app = path.join(context.appOutDir, `${context.packager.appInfo.productFilename}.app`);
  execFileSync('codesign', ['--force', '--deep', '--sign', '-', '--timestamp=none', app], { stdio: 'inherit' });
  execFileSync('codesign', ['--verify', '--deep', '--strict', '--verbose=2', app], { stdio: 'inherit' });
  console.log(`  • ad-hoc signed ${app}`);
};
