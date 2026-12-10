// electron-builder afterPack hook: ad-hoc signs the finished universal Bando.app.
// electron-builder 25 does not ad-hoc sign with "identity": "-" (it looks for a keychain identity
// named "-", finds none and skips signing), so the app shipped with only the linker signatures.
// macOS then can't tie a privacy grant to the app: the microphone prompt came back on every
// getUserMedia and Screen Recording never stuck, so the screen picker stayed empty (09/12, Mac users
// on 0.2.56). A real ad-hoc signature makes each grant stick for that build; a new version still asks
// once (the signature changes), until there's an Apple Developer ID.
// Every final Mac app (universal for releases, arm64 in test/mac-update), never the per-arch temp
// apps of a universal build: they get merged afterwards, and signing them makes their _CodeSignature
// files differ, which @electron/universal refuses.
const { execFileSync } = require('child_process');
const path = require('path');

exports.default = async function adhocSign(context) {
  // BANDO_NO_SIGN: test/mac-update builds the OLD app like 0.2.56 shipped (unsigned).
  if (context.electronPlatformName !== 'darwin' || process.env.BANDO_NO_SIGN) return;
  // The per-arch apps of a universal build arrive in dist/mac-universal-<arch>-temp.
  if (/-temp$/.test(path.basename(context.appOutDir))) return;
  const app = path.join(context.appOutDir, `${context.packager.appInfo.productFilename}.app`);
  execFileSync('codesign', ['--force', '--deep', '--sign', '-', '--timestamp=none', app], { stdio: 'inherit' });
  execFileSync('codesign', ['--verify', '--deep', '--strict', '--verbose=2', app], { stdio: 'inherit' });
  console.log(`  • ad-hoc signed ${app}`);
};
