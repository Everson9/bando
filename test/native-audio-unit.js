// Unit test of the native live-audio ring buffer (app/renderer/native-audio-worklet.js) and the
// main-side gate (app/native-audio.js), in plain Node: node test/native-audio-unit.js
// The worklet runs with a stubbed AudioWorkletProcessor; the capture clock is made faster/slower
// than the context's to check the drift handling, and the main thread stalls to check bursts.
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const results = [];
const check = (ok, label) => { results.push(ok); console.log(`${ok ? 'OK  ' : 'FAIL'} ${label}`); };

// The processor plus `clock`, whose `t` is the worklet's global currentTime.
function loadRing() {
  let Cls = null;
  const ctx = {
    AudioWorkletProcessor: class { constructor() { this.port = { postMessage: () => {}, onmessage: null }; } },
    registerProcessor: (_name, c) => { Cls = c; },
    DataView, Float32Array, Math,
    currentTime: 0,
  };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'app', 'renderer', 'native-audio-worklet.js'), 'utf8'), ctx);
  const ring = new Cls();
  ring.clock = { set t(v) { ctx.currentTime = v; } };
  return ring;
}

// 10 ms chunks of a 1 kHz sine (16-bit stereo), continuous phase.
function chunker(amp = 0.12) {
  let ph = 0;
  return (frames) => {
    const u8 = new Uint8Array(frames * 4), v = new DataView(u8.buffer);
    for (let i = 0; i < frames; i++) {
      const s = Math.round(Math.sin(ph) * amp * 32767); ph += (2 * Math.PI * 1000) / 48000;
      v.setInt16(i * 4, s, true); v.setInt16(i * 4 + 2, s, true);
    }
    return u8;
  };
}

// Simulates `secs` seconds: the capture delivers 480-frame chunks at 48000*ratio frames/s, the
// context pulls 128-frame blocks at 48000/s. stallAt: seconds at which the capture stops for stallMs
// and then delivers everything at once. jitterMs: one chunk in 20 arrives 20..jitterMs late (the
// ones behind it wait, then all come at once). Returns the ring's stats plus fill range and output steps.
function simulate(ratio, secs, { stallAt = -1, stallMs = 0, jitterMs = 0, seed = 1 } = {}) {
  const ring = loadRing();
  const next = chunker();
  const out = [new Float32Array(128), new Float32Array(128)];
  let tCap = 0, tCtx = 0, held = [], lastDue = 0;
  let maxFill = 0, minFillPlaying = Infinity, maxStep = 0, last = null, steps = 0;
  const capDt = 480 / (48000 * ratio), ctxDt = 128 / 48000;
  let rnd = seed; const rand = () => ((rnd = (rnd * 16807) % 2147483647) / 2147483647);
  const queue = []; // [due time, chunk]
  while (tCtx < secs) {
    ring.clock.t = tCtx;
    while (tCap <= tCtx) {
      const c = next(480);
      const stalled = stallAt >= 0 && tCap >= stallAt && tCap < stallAt + stallMs / 1000;
      if (stalled) held.push(c);
      else {
        for (const h of [...held, c]) { const late = jitterMs && rand() < 0.05 ? (20 + rand() * (jitterMs - 20)) / 1000 : 0; lastDue = Math.max(lastDue, tCap + late); queue.push([lastDue, h]); }
        held = [];
      }
      tCap += capDt;
    }
    while (queue.length && queue[0][0] <= tCtx) ring.push(queue.shift()[1]);
    ring.process([], [out]);
    if (ring.playing) { maxFill = Math.max(maxFill, ring.fill); if (tCtx > 1) minFillPlaying = Math.min(minFillPlaying, ring.fill); }
    for (let i = 0; i < 128; i++) {
      if (last !== null && tCtx > 0.1) { const d = Math.abs(out[0][i] - last); if (d > maxStep) maxStep = d; if (d > 0.02) steps++; }
      last = out[0][i];
    }
    tCtx += ctxDt;
  }
  return { ...ring.stats, maxFill, minFillPlaying, maxStep, steps, latencyMs: Math.round((ring.fill / 48000) * 1000), targetMs: Math.round((ring.target / 48000) * 1000) };
}

const sineStep = 0.12 * (2 * Math.PI * 1000) / 48000; // largest sample step of the clean tone
const same = simulate(1, 30);
console.log('same clock:', JSON.stringify(same));
check(same.underruns === 0 && same.faster === 0 && same.slower === 0 && same.cut === 0, 'same clock: no underrun, no speed correction');
check(same.maxStep <= sineStep * 1.01, `same clock: output is the continuous sine (max step ${same.maxStep.toFixed(4)} vs ${sineStep.toFixed(4)})`);

const fast = simulate(1.005, 60); // capture clock 0.5% fast (way more than real drift)
console.log('capture 0.5% fast:', JSON.stringify(fast));
check(fast.faster > 0 && fast.underruns === 0, 'fast capture: played slightly faster, no underrun');
check(fast.maxFill < 48000 * 0.08, `fast capture: latency stays bounded (max fill ${(fast.maxFill / 48).toFixed(0)} ms)`);
check(fast.maxStep <= sineStep * 1.02, `fast capture: no click where it is corrected (max step ${fast.maxStep.toFixed(4)})`);

const slow = simulate(0.995, 60);
console.log('capture 0.5% slow:', JSON.stringify(slow));
check(slow.slower > 0, 'slow capture: played slightly slower');
check(slow.maxStep <= sineStep * 1.02, `slow capture: no click where it is corrected (max step ${slow.maxStep.toFixed(4)})`);
check(slow.underruns <= 1, `slow capture: no repeated underruns (${slow.underruns})`);

const stall = simulate(1, 20, { stallAt: 5, stallMs: 250 }); // main thread busy for 250 ms
console.log('250 ms stall:', JSON.stringify(stall));
check(stall.cut === 1, 'stall: the burst after it is cut back at once');
check(stall.latencyMs < 80, `stall: latency back to normal afterwards (${stall.latencyMs} ms)`);

const shortStall = simulate(1, 30, { stallAt: 5, stallMs: 60 });
console.log('60 ms stall:', JSON.stringify(shortStall));
check(shortStall.latencyMs < 80, `short stall: latency back to normal within the run (${shortStall.latencyMs} ms)`);

// Late, bursty delivery (busy main thread, slow VM): the target grows until underruns stop.
const jit = simulate(1, 60, { jitterMs: 70 });
console.log('70 ms jitter:', JSON.stringify(jit));
check(jit.late > 0 && jit.targetMs > 40 && jit.targetMs <= 100, `jitter: the prebuffer target grew (${jit.targetMs} ms after ${jit.late} late underruns)`);
const jitLate = simulate(1, 60, { jitterMs: 70, seed: 7 });
console.log('70 ms jitter (seed 7):', JSON.stringify(jitLate));
check(jitLate.underruns <= 10 && jitLate.underruns < jit.chunks / 100, `jitter: underruns stop once the target fits (${jitLate.underruns} in 60 s, ~${Math.round(60 / 0.01 * 0.05)} late chunks)`);
// After jitter stops, 20 s per 10 ms step back toward 40 ms.
{
  const ring = loadRing();
  ring.target = 4800; ring.playing = true; ring.fill = 0;
  const next = chunker(); const out = [new Float32Array(128), new Float32Array(128)];
  let t = 0, cap = 0;
  while (t < 70) { ring.clock.t = t; while (cap <= t) { ring.push(next(480)); cap += 0.01; } ring.process([], [out]); t += 128 / 48000; }
  check(Math.round((ring.target / 48000) * 1000) <= 70, `calm: the target shrinks back (${Math.round((ring.target / 48000) * 1000)} ms after 70 s)`);
}

// Silence is not sent by the capture: every pause is an underrun, then playback waits for the prebuffer.
{
  const ring = loadRing();
  const next = chunker();
  const out = [new Float32Array(128), new Float32Array(128)];
  for (let i = 0; i < 3; i++) ring.push(next(480));
  ring.process([], [out]);
  check(!ring.playing && out[0].every((x) => x === 0), 'below the prebuffer: silence, not playing yet');
  ring.push(next(480)); ring.process([], [out]);
  check(ring.playing && out[0].some((x) => x !== 0), 'prebuffer reached: plays');
  for (let i = 0; i < 20; i++) ring.process([], [out]);
  check(!ring.playing && ring.stats.underruns === 1 && out[0].every((x) => x === 0), 'source pauses: one underrun, silence out');
  ring.port.onmessage({ data: { stop: true } });
  check(ring.process([], [out]) === false, 'stop: the processor ends');
}

// Restart in the worklet: { restart } on the node port goes to main as 'restart'; main's
// { restarted } empties the ring and is forwarded; { restartFailed } is forwarded.
{
  const ring = loadRing();
  const toNode = [], toMain = [];
  ring.port.postMessage = (m) => toNode.push(m);
  const src = { postMessage: (m) => toMain.push(m), close: () => {}, onmessage: null };
  ring.port.onmessage({ data: { port: src } });
  const next = chunker(); const out = [new Float32Array(128), new Float32Array(128)];
  for (let i = 0; i < 6; i++) src.onmessage({ data: next(480) });
  ring.process([], [out]);
  ring.port.onmessage({ data: { restart: true } });
  check(toMain.length === 1 && toMain[0] === 'restart', 'worklet: a restart request goes to main on the capture port');
  src.onmessage({ data: { restarted: true } });
  check(ring.fill === 0 && !ring.playing && ring.target === 1920 && ring.stats.restarts === 1, 'worklet: restarted -> jitter buffer reset (empty, 40 ms target)');
  check(toNode.some((m) => m.restarted), 'worklet: restarted forwarded to the page');
  src.onmessage({ data: { restartFailed: 'boom' } });
  check(toNode.some((m) => m.restartFailed === 'boom'), 'worklet: restartFailed forwarded to the page');
  for (let i = 0; i < 4; i++) src.onmessage({ data: next(480) });
  ring.process([], [out]);
  check(ring.playing && out[0].some((x) => x !== 0), 'worklet: chunks after the restart play again');
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  // Renderer: devicechange -> one debounced restart while the live's audio is native.
  const liveSrc = fs.readFileSync(path.join(__dirname, '..', 'app', 'renderer', 'live-audio.js'), 'utf8');
  const { watchNativeDevices } = await import('data:text/javascript;base64,' + Buffer.from(liveSrc).toString('base64'));
  const md = new EventTarget();
  const fire = () => md.dispatchEvent(new Event('devicechange'));
  let native = true, restarts = 0, failNext = false;
  const fails = [];
  const restart = async () => { restarts++; await sleep(5); if (failNext) throw new Error('restart refused'); };
  const unwatch = watchNativeDevices({ mediaDevices: md, isNative: () => native, restart, onFail: (e) => fails.push(e), debounceMs: 60 });
  fire(); await sleep(20); fire(); await sleep(20); fire();
  await sleep(30);
  check(restarts === 0, 'devicechange: nothing before the debounce settles');
  await sleep(80);
  check(restarts === 1 && fails.length === 0, `devicechange burst: one restart (${restarts})`);
  native = false; fire(); await sleep(120);
  check(restarts === 1, 'devicechange while the live audio is not native: no restart');
  native = true; failNext = true; fire(); await sleep(120);
  check(restarts === 2 && fails.length === 1 && /refused/.test(fails[0].message), 'restart failure: the fallback signal fires once');
  unwatch(); failNext = false; fire(); await sleep(120);
  check(restarts === 2, 'after the live stops watching: no restart');
  check(watchNativeDevices({ mediaDevices: null, isNative: () => true, restart, onFail: () => {} })() === undefined, 'no mediaDevices: harmless no-op');

  // Main: the capture module with a fake addon and a fake MessageChannelMain.
  const os = require('os');
  const Module = require('module');
  const { EventEmitter } = require('events');
  class FakePort extends EventEmitter {
    constructor() { super(); this.sent = []; this.closed = false; }
    postMessage(m) { if (!this.closed) this.sent.push(m); }
    start() {}
    close() { if (this.closed) return; this.closed = true; this.emit('close'); }
  }
  const channels = [];
  class FakeChannel { constructor() { this.port1 = new FakePort(); this.port2 = new FakePort(); channels.push(this); } }
  const origLoad = Module._load;
  Module._load = function (req, ...rest) { return req === 'electron' ? { MessageChannelMain: FakeChannel } : origLoad.call(this, req, ...rest); };
  const na = require('../app/native-audio');
  Module._load = origLoad;
  check(na.nativeAudioSupported('win32', '10.0.19045', 'x64') === (process.platform === 'win32' && process.arch === 'x64'), 'gate: Windows 10 22H2 x64 supported (where the addon loads)');
  check(na.nativeAudioSupported('win32', '10.0.18363', 'x64') === false, 'gate: Windows 10 1909 not supported');
  check(na.nativeAudioSupported('win32', '10.0.26100', 'arm64') === false, 'gate: arm64 not supported (no prebuilt)');
  check(na.nativeAudioSupported('darwin', '24.0.0', 'arm64') === false, 'gate: macOS untouched');

  const caps = [];
  const lib = { fail: false, LoopbackCapture: class {
    constructor() { this.stopped = 0; caps.push(this); }
    start(pid, include, cb) { if (lib.fail) throw new Error('activation failed'); this.pid = pid; this.include = include; this.cb = cb; }
    stop() { this.stopped++; }
  } };
  const chunk = (c) => c.cb(new Uint8Array(1920));
  const h = na.startNativeAudio({ pid: 4242, lib });
  const port1 = channels[channels.length - 1].port1;
  check(caps.length === 1 && caps[0].pid === 4242 && caps[0].include === false && na.activeNativeAudio() === 1, 'main: capture starts excluding the given process tree');
  chunk(caps[0]);
  check(port1.sent.length === 1, 'main: chunks reach the port');
  port1.emit('message', { data: 'restart' });
  port1.emit('message', { data: 'restart' }); // a second request during the first: runs once more after it
  await sleep(450);
  check(caps.length === 2 && caps[0].stopped === 1 && caps[1].pid === 4242 && caps[1].include === false, 'main: restart = old capture stopped, new one on the same excluded tree');
  await sleep(400);
  // caps[1] never sent a chunk: its stop waits for READY_MS (a stop while 'Starting' would leak it).
  check(caps.length === 3 && caps[1].stopped === 0, 'main: a restart asked during one runs once after it (not dropped, not doubled)');
  await sleep(4800);
  check(caps[1].stopped === 1, 'main: a capture that never sent a chunk is stopped only after READY_MS (no stop while Starting)');
  check(port1.sent.filter((m) => m && m.restarted).length === 2, 'main: { restarted } sent after each restart');
  const before = port1.sent.length;
  chunk(caps[0]); chunk(caps[1]);
  check(port1.sent.length === before, 'main: chunks from the old captures are ignored');
  chunk(caps[2]);
  check(port1.sent.length === before + 1, 'main: chunks from the new capture flow on the same port');
  lib.fail = true;
  const ok = await h.restart();
  check(ok === false && port1.sent.some((m) => m && m.restartFailed === 'activation failed') && caps[2].stopped === 1, 'main: restart failure -> { restartFailed } on the port (renderer falls back)');
  lib.fail = false;

  // Sleep/wake: powerMonitor 'resume' restarts the active capture; nothing when none is active.
  const pm = new EventEmitter();
  const unwatchPm = na.watchPowerResume(pm);
  const n0 = caps.length;
  pm.emit('resume');
  await sleep(450);
  check(caps.length === n0 + 1 && h.stats.restarts === 3, `resume: the active native capture is restarted (${h.stats.restarts} restarts)`);
  h.stop();
  await sleep(350);
  check(na.activeNativeAudio() === 0 && port1.closed, 'stop: port closed, none active right away');
  await sleep(4900);
  check(caps[caps.length - 1].stopped === 1, 'stop: capture halted once it is past Starting (READY_MS for a silent one)');
  pm.emit('resume');
  await sleep(450);
  check(caps.length === n0 + 1, 'resume with no live: nothing restarted');
  unwatchPm();
  lib.fail = true;
  let threw = false; try { na.startNativeAudio({ lib }); } catch { threw = true; }
  check(threw && na.activeNativeAudio() === 0, 'start failure still throws (renderer tries the next mode)');
  console.log(`os ${os.release()}`);

  const bad = results.filter((r) => !r).length;
  console.log(`\n${results.length - bad}/${results.length} ok`);
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.log('FAIL exception', e); process.exit(1); });
