// Dev-only unit check of app/hotkeys.js matching + push-to-talk fail-safe (plain node, fake IPC).
const { createHotkeys } = require('../app/hotkeys');
const on = {}, sent = [];
const hk = createHotkeys({
  ipcMain: { on: (ch, fn) => (on[ch] = fn), handle: () => {} },
  globalShortcut: { isRegistered: () => false, unregister() {}, register() {}, unregisterAll() {} },
  systemPreferences: null, platform: 'win32', send: (ev) => sent.push(ev.action + (ev.down ? '+' : '-')),
  loadHook: () => ({ uIOhook: { on() {}, start() {}, stop() {} }, UiohookKey: {} }),
});
on['hotkeys:set']({}, { active: true, bindings: { ptt: { k: 67 }, mute: { k: 3640 } } });
hk.inject('key', { keycode: 67, down: true });          // PTT pressed, keyup "lost"
setTimeout(() => {
  hk.inject('key', { keycode: 3640, ctrlKey: true, altKey: true, down: true }); // AltGr alone
  hk.inject('key', { keycode: 3640, down: false });
  console.log('sent:', sent.join(' '), '| want: ptt+ ptt- (fail-safe) mute+ mute-');
  process.exit(sent.join(' ') === 'ptt+ ptt- mute+ mute-' ? 0 : 1);
}, 1800);
