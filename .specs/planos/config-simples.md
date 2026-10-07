# Bando: simpler settings ("Recomendado + Opções avançadas"): implementation spec

Status: read-only pass. Nothing was run. Line numbers are from the working tree on 2026-10-06.

**Heads-up:** `app/renderer/rtc.js` has an **uncommitted change from another session**. It adds `softCap()` at rtc.js:129, and uses it in `retuneScreen` (rtc.js:712) and `startScreen` (rtc.js:791-796). It holds a live with no GPU encoder (VP8 on the CPU) at 720p30 / 2.5 Mbps / 800 kbps floor. This spec builds on that change and keeps it. Do not revert it. The rtc.js line numbers below already include it.

Global rules for every surface:
- **At most ~3 visible choices per control.** One of them carries the tag `Recomendado`.
- **Everything else goes under one "Opções avançadas" section per surface.** It is closed by default, and the open/closed state is remembered per PC.
- **No new colors and no new components.** Use the existing `field`, `label`, `btn`, `seg`, `preset`, `toggle`, `row`, `kbd` and `.cam-tag` styles, plus `<details class="advanced">`.
- **Text floor:** Barlow Condensed at weight 600 or more, 700 on buttons and titles. Body 16px. Support text 13px, which is the "apoio" step in DESIGN.md. The 11px tag is the "selo" step.
- **Motion:** "Opções avançadas" opens instantly, with no animation. It is a simple, frequent action, and that is allowed by the movement floor.

---

## 0. Shared pieces (do these first)

### 0.1 CSS (`app/renderer/styles.css`)
- At line 470 (`.cam-tag`), extend the selector to `.cam-tag, .rec-tag { …same rule… }`. Add `.rec-tag { margin-left: 8px; vertical-align: 2px; }`.
- At line 471, `.presets` is `repeat(4, 1fr)`. Add `.presets.three { grid-template-columns: repeat(3, 1fr); }`.
- After line 97, add the settings variant of the existing `.advanced`. The login "Servidor" disclosure keeps its 13px summary.
  ```css
  .advanced.opts { border-top: 1px solid var(--line); padding-top: 12px; }
  .advanced.opts > summary { font-size: 15px; font-weight: 700; color: var(--muted); list-style: none; display: flex; align-items: center; gap: 6px; height: 32px; cursor: pointer; }
  .advanced.opts > summary::-webkit-details-marker { display: none; }
  .advanced.opts > summary::before { content: '▸'; }
  .advanced.opts[open] > summary::before { content: '▾'; }
  .advanced.opts > summary:hover { color: var(--text); }
  .advanced.opts > .adv-body { display: flex; flex-direction: column; gap: 16px; margin-top: 12px; }
  ```

### 0.2 Helpers (`app/renderer/app.js`, near the other UI helpers, before `openScreenPicker` at 2840)
```js
const REC = '<span class="rec-tag">Recomendado</span>';
const advanced = (id, inner, summary = 'Opções avançadas') =>
  `<details class="advanced opts" data-adv="${id}" ${LS.get('adv:' + id, false) ? 'open' : ''}><summary>${summary}</summary><div class="adv-body">${inner}</div></details>`;
const wireAdvanced = (root) => $$('details[data-adv]', root).forEach((d) => d.addEventListener('toggle', () => LS.set('adv:' + d.dataset.adv, d.open)));
```
Every tab calls `wireAdvanced(body)` after each `body.innerHTML = …`. The tabs re-render on every change, and this keeps the section open across re-renders.

### 0.3 DESIGN.md amendment (`.specs/DESIGN.md`)
Add a new section "## Configurações (2026-10-06)":
- At most 3 visible choices per control. The default one has the `Recomendado` tag (`.rec-tag`, same look as `.cam-tag`).
- Technical words (Mbps, fps, resolução, GPU, servidor) appear only inside "Opções avançadas" or "Mostrar detalhes da live".
- "Opções avançadas" is `<details class="advanced opts">`. The summary is 15px/700 `--muted`. It is closed by default, opens instantly with no animation, and its state is remembered per PC (`LS adv:<id>`).
- Under "Estados", add the sharer's tile line: "Live lisa", "PC no limite…", "Internet apertou…", "Ninguém assistindo ainda".

---

## 1. Live picker (`openScreenPicker`, app.js:2840-2921)

### 1.1 New model
- The new LS key `liveQuality` holds one of `'auto'`, `'720p60'`, `'720p30'` or `'1080p30'`. Default: `'auto'`.
- The visible buttons map to it like this:
  - **Automática** = `'auto'`
  - **Mais leve** = `'720p30'` (locked)
  - **Mais nítida** = `'1080p30'` (locked)
- `'720p60'` locked can only be picked from advanced.
- New LS key `liveKeep`: `'auto' | 'fps' | 'res'`, default `'auto'`. It replaces `livePriority`.
- New LS key `liveCap`: `{ [presetKey]: mbps }`. It replaces `liveMbps`.
- New LS key `liveDetails`: bool, default `false`.

```js
const QUALITY = [
  ['auto', 'Automática', 'Ajusta sozinha pro seu PC e sua internet'],
  ['720p30', 'Mais leve', 'PC ou internet fracos'],
  ['1080p30', 'Mais nítida', 'Texto, código, slides'],
];
const LIVE_CAP = { '720p60': [1, 9], '720p30': [1, 5], '1080p30': [2, 12] }; // Mbps slider range, step 0.5
```

### 1.2 Visible layout, in order
1. Head. Not live: `<h2>Transmitir</h2><p>Escolhe o que mostrar pra galera.</p>`. Live: keep the current one ("Troque de tela ou mude a qualidade sem derrubar a live.").
2. `.seg` with **Telas | Janelas** (unchanged, `data-k`).
3. `.picker-grid` (unchanged). The pre-selection stays the current source when live, else the first screen.
4. `<span class="label">Qualidade</span>`, then `<div class="presets three">` with the 3 `QUALITY` buttons as `<button class="preset" data-q="auto">`:
   - `<b>Automática${REC}</b><small>Ajusta sozinha pro seu PC e sua internet</small>`
   - `<b>Mais leve</b><small>PC ou internet fracos</small>`
   - `<b>Mais nítida</b><small>Texto, código, slides</small>`
   - When `liveQuality === '720p60'`, none of the three is `.on`. Under the row, show `<small class="muted">Usando 720p · 60fps (Opções avançadas).</small>`
5. **Som do PC**, Windows only. Keep the row and the `audioExcludable` logic. Copy changes:
   - Windows 11: `Leva o som do jogo/vídeo junto. A voz da call e a Rádio ficam de fora.`
   - Windows 10: keep the existing warning text.
6. `advanced('live', …)`, contents below.

Footer: unchanged (Parar transmissão / Cancelar-Fechar / Transmitir-Aplicar).

### 1.3 Inside "Opções avançadas" (live)
1. `field`, label `Qualidade exata`. A `.seg` with `<button data-p="720p60">720p · 60fps</button><button data-p="720p30">720p · 30fps</button><button data-p="1080p30">1080p · 30fps</button>`.
   - **Keep `data-p` exactly**, because test/e2e.js:357 and 389 click `[data-p="720p60"]` and `[data-p="720p30"]`.
   - `.on` = `liveQuality` when it is not `'auto'`.
   - Hint: `<small class="muted">Trava a qualidade e desliga o ajuste automático.</small>`
2. `field`, label `Se o PC ou a internet apertar, segurar`. A `.seg` with `data-keep` and three buttons: `auto` = `Automático${REC}`, `fps` = `Fluidez`, `res` = `Nitidez`. Default `auto`.
3. `field`, only when `liveQuality !== 'auto'`.
   - Label: `Limite de envio: <b data-cap-val>até X Mb</b>`.
   - `<input type="range" data-cap step="0.5" min max>` from `LIVE_CAP[q]`. The value is `liveCap[q] ?? SCREEN_PRESETS[q].bitrate/1e6`.
   - Hint: `Quanto da sua internet a live pode usar. Mais alto = imagem mais firme, mas pode travar pra quem assiste.`
   - Plus `<button class="btn ghost" data-cap-reset>Voltar ao padrão</button>`. It deletes `liveCap[q]`. Show it only when an override exists.
   - **Delete** the old sentence "Com cabo e 250 Mb, 12 a 15 vai liso". It contradicts rtc.js:11-15.
4. `row between`: `<b>Usar a placa de vídeo</b><br><small class="muted">Deixa a live mais leve pro PC. Desliga só se a live ficar preta ou travando.</small>` with `toggle data-gpu`, on when `engine.settings.liveGpu !== false`.
   - On click: set `engine.settings.liveGpu = on ? undefined : false`, then `saveVoiceSettings()`.
   - If already live: `toast('Vale a partir da próxima live')`.
5. `row between`: `<b>Mostrar detalhes da live</b><br><small class="muted">Resolução, fps e se tá usando a placa de vídeo. Bom pra achar problema com um amigo.</small>` with `toggle data-details`, bound to LS `liveDetails`.

### 1.4 State and submit (replaces app.js:2847-2851 and 2903-2915)
```js
let quality = live ? (engine.liveAuto ? 'auto' : engine.screenPreset.key) : LS.get('liveQuality', 'auto');
if (quality !== 'auto' && !SCREEN_PRESETS[quality]) quality = 'auto';
let keep = LS.get('liveKeep', 'auto');
let cap = LS.get('liveCap', {});
const start = { chosen, quality, audio, cap: JSON.stringify(cap), keep };
const prio = () => (keep === 'auto' ? undefined : keep);       // undefined => content rule in applyScreenParams
const mb = () => (quality === 'auto' ? 0 : cap[quality] || 0);
// on Transmitir/Aplicar:
LS.set('liveQuality', quality); LS.set('liveKeep', keep); LS.set('liveCap', cap); LS.set('shareAudio', audio);
if (!engine.screen) await engine.startScreen(quality, chosen, audio, mb(), prio());
else { /* switchScreen logic unchanged */
  if (quality !== start.quality || keep !== start.keep || JSON.stringify(cap) !== start.cap) {
    await engine.retuneScreen(quality, mb(), prio());
    toast('Qualidade: ' + (QUALITY.find(([k]) => k === quality)?.[1] || SCREEN_PRESETS[quality].label));
  }
}
```

### 1.5 Removed from the visible part
- The "Se o PC não der conta, priorizar" seg (2860-2862) moves to advanced as `liveKeep`, default `auto`. **This fixes a real bug.** `'fps'` was always passed, so 1080p30 "Texto" ran maintain-framerate and the content branch at rtc.js:232 never ran.
- The "Banda da live" slider (2863-2866) moves to advanced with the narrower range from 1.3.
- The technical preset labels "720p · 60fps" are gone from the main buttons.

### 1.6 Desempenho tips about the live
The tips at app.js:3315-3318 are replaced in section 5.

---

## 2. Automatic live quality (engine, `app/renderer/rtc.js`)

### 2.1 Constants (after `DEFAULT_PRESET`, rtc.js:21)
```js
// Hidden bottom rung for 'auto' only (the picker lists its own keys, never Object.entries).
SCREEN_PRESETS['540p30'] = { label: '540p · 30fps', hint: '', width: 960, height: 540, fps: 30, bitrate: 1_600_000, floor: 500_000, content: 'motion', hidden: true };
export const LIVE_LADDER = ['720p60', '720p30', '540p30'];
const AUTO = { window: 8, badNeeded: 6, badLimitedS: 0.5, cleanForUp: 30, upEveryS: 60, cooldownS: 10, warmupS: 5, yoyoS: 20, yoyoHoldS: 300, floor: 500_000, gpuDeadTicks: 5 };
```
Also update `DEFAULT_PRESET`'s role: it stays `'720p60'` as the fallback key for locked mode.

### 2.2 `makePreset` (rtc.js:698) and `'auto'`
`makePreset` stays static. Add an instance helper next to it:
```js
#autoPreset() {
  const base = SCREEN_PRESETS[LIVE_LADDER[this.liveRung]];
  let pr = { ...base, floor: AUTO.floor, keep: this.liveKeep === 'res' ? 'resolution' : 'framerate', key: 'auto', rung: LIVE_LADDER[this.liveRung] };
  return this.screenCodec === 'VP8' ? softCap(pr) : pr;
}
```

**In `startScreen` (rtc.js:759):**
- If `presetKey === 'auto'`:
  - set `this.liveAuto = true`, `this.liveKeep = priority`, `this.liveRung = 0`
  - capture with `SCREEN_PRESETS['720p60']` dimensions (max 1280x720@60), so stepping up never needs a new capture
- Else set `this.liveAuto = false` and keep today's path.

**After the GPU check (rtc.js:789):**
- If `liveAuto`: `this.liveTop = gpu ? 0 : 1; this.liveRung = this.liveTop; this.screenPreset = this.#autoPreset();`. Then call the existing `applyConstraints` with `this.screenPreset`. On the CPU, rung 0 and rung 1 are identical after `softCap`, so the top is 1.
- Keep the in-progress `if (!gpu) softCap` block for locked mode.

**In `retuneScreen` (rtc.js:709):**
- If `presetKey === 'auto'`:
  - If it was not auto already, set `liveRung = liveTop` and reset the loop state.
  - Set `this.liveAuto = true; this.liveKeep = priority; preset = this.#autoPreset();`
- Else set `this.liveAuto = false` and keep today's path, including the `softCap` for VP8.

### 2.3 Bitrate floor trap (SDP)
The SDP min/max bitrate is fixed at negotiation, and `retuneScreen` does not renegotiate. So in auto mode, negotiate the widest window:
- At rtc.js:1046 (peer munging), and at rtc.js:518 (SFU push), pass `this.#sdpPreset()` instead of `this.screenPreset`.
- `#sdpPreset()` returns `this.liveAuto ? { ...this.screenPreset, bitrate: (this.screenCodec === 'VP8' ? 2_500_000 : SCREEN_PRESETS['720p60'].bitrate), floor: AUTO.floor } : this.screenPreset`.
- The real per-rung ceiling still comes from `applyScreenParams` (`maxBitrate`), which runs on every step.
- The floor is 500 kbps, so congestion control can always back off instead of dropping frames.

### 2.4 Stats sample (extend `outboundStats`, rtc.js:1235)
Keep its output as is, and add `id: s.id`, `framesEncoded: s.framesEncoded`, `limDur: s.qualityLimitationDurations || {}` to `cur`.

Add `async #liveSample()`:
- Call `outboundStats()`.
- Keep `this.lastSample` keyed by `id`.
- If the id changed (a different sender won), store it and return `null`.
- Otherwise return:
  - `{ fps, cpuS: Δ limDur.cpu, netS: Δ limDur.bandwidth, encodedΔ }`

### 2.5 The loop: `#autoLiveTick`
**Lifecycle:**
- Start at the end of `startScreen`, after `this.#emit('change')` at rtc.js:806, with `this.liveTimer = setInterval(() => this.#autoLiveTick(), 1000)`.
- Reset the state: `bad = []`, `clean = 0`, `pauseUntil = now + AUTO.warmupS`, `lastUpAt = 0`, `lastUpInto = -1`, `holdUntil = 0`, `gpuDead = 0`, `camLight = false`.
- In `stopScreen` (rtc.js:809): `clearInterval(this.liveTimer)`. If `camLight` was on, set `this.camLight = false` and re-`#tune` the peers.

**Each tick (1000 ms):**
1. If there is no `this.screen`, return.
2. **If `screenAudience === 0`:** emit `livequality {state:'idle'}` (only on change), clear `bad`, set `clean = 0`, and return. With no viewer the pipe draws ~5 fps, so the stats mean nothing.
3. Take `s = await #liveSample()`. If it is null, return.
4. **GPU dead-man check:**
   - If `this.pipe` (GPU path) and `s.encodedΔ === 0` after the warm-up, then `gpuDead++`. Else `gpuDead = 0`.
   - When `gpuDead >= 5`, emit `'livegpufail'` once and return (the app handles it, see 2.7).
5. Compute `limited = s.cpuS + s.netS`. Then `isBad = limited >= 0.5` and `reason = s.cpuS >= s.netS ? 'cpu' : 'net'`.
   - The fps is **not** used for "bad". A static screen legitimately sends few frames. Chromium reports encoder drops under load as a `cpu` limitation.
6. Push `{isBad, reason}` into `bad` and keep the last 8 entries. If `isBad`, set `clean = 0`, else `clean++`.
7. **State to emit, on change only:**
   - if 6 or more of the last 8 entries are bad → `state` = the majority reason (`cpu` or `net`)
   - else, if a down-step happened less than 60 s ago → `state` = the reason of that step
   - otherwise → `'ok'`
   - Emit `livequality {state, rung, auto: this.liveAuto}`.
8. **If `!this.liveAuto`, stop here.** Locked mode only reports, exactly like today.
9. If `now < pauseUntil`, return.
10. **DOWN:** when at least 6 of the last 8 entries are bad:
    - If the majority reason is `cpu`, the camera is on (`this.cam`) and `!camLight`:
      - set `camLight = true`
      - re-`#tune` every peer
      - **do not change the rung**
    - Else, if `liveRung < LIVE_LADDER.length - 1`:
      - If `liveRung === lastUpInto` and less than 20 s have passed since `lastUpAt`, set `holdUntil = now + 300 s` (anti-yoyo).
      - Then `this.liveRung++` and `this.downAt = {at: now, reason}`, and call `#applyRung()`.
    - In every case: `pauseUntil = now + 10 s`, `bad = []`, `clean = 0`.
    - At the bottom rung with nothing left to lighten, do nothing. The state line keeps showing the reason.
11. **UP:** when all of these hold, set `lastUpAt = now`, `lastUpInto = --this.liveRung`, call `#applyRung()`, and set `pauseUntil = now + 10 s` and `clean = 0`:
    - `clean >= 30`
    - `liveRung > liveTop`
    - at least 60 s since `lastUpAt`
    - `now >= holdUntil`

    Camera lighten is never undone mid-live. It resets at `stopScreen`.

**`#applyRung()`:** `this.screenPreset = this.#autoPreset()`, then the same body as `retuneScreen` after the preset is chosen:
- `applyConstraints` on the capture
- `#tune` every peer
- `tuneScreenSender` on the SFU senders
- `#emit('change')`

Factor that body out of `retuneScreen` into `#applyScreenPreset(preset)` and call it from both.

**Camera lighten in `#tune`** (cam branch, rtc.js:~1058-1063). After the existing lines:
```js
if (this.camLight) { enc.maxBitrate = Math.min(enc.maxBitrate, 700_000); enc.scaleResolutionDownBy = Math.max(enc.scaleResolutionDownBy || 1, 2); enc.maxFramerate = 15; }
```

**`degradationPreference`:** in auto, `keep` is `'framerate'` unless the user forced `res` in advanced. The ladder handles resolution. WebRTC's own downscaling only bridges the gap until the loop acts.

### 2.6 When the live uses the SFU (app.js:124-127 and 2155-2160)
Replace the rule:
```js
const P2P_OVERRIDE = LS.get('p2pViewers', null); // tests only, no UI
// in startWatching:
const roomSize = room.length;
const useSfu = engine.sfuAvailable && (P2P_OVERRIDE != null ? p2pViewers >= P2P_OVERRIDE : roomSize > 2);
```
- **2 people in the call** (sharer + me): direct.
- **3 or more:** through the SFU from the 1st viewer, so the sharer encodes and uploads exactly one copy.
- The SFU retry/fallback (2164-2175) and the 15 s idle unpublish stay as they are.
- Update the comment at app.js:124-126.

test/e2e.js runs with 2 users, so it stays on the direct path. `SFU=1` runs should set `LS p2pViewers=0`, or add a 3rd client.

### 2.7 What the sharer sees (app.js)
**Event wiring** (next to app.js:775):
```js
engine.addEventListener('livequality', (e) => { S.liveQ = e.detail; if (e.detail.state === 'cpu' || e.detail.state === 'net') S.liveTrouble = true; });
let gpuFellBack = false;
engine.addEventListener('livegpufail', async () => {
  if (gpuFellBack || !engine.screen) return; gpuFellBack = true;
  engine.settings.liveGpu = false; saveVoiceSettings();
  const audio = engine.screen.getAudioTracks().length > 0;
  try { await engine.startScreen(engine.liveAuto ? 'auto' : engine.screenPreset.key, engine.screenSourceId, audio, 0, LS.get('liveKeep','auto') === 'auto' ? undefined : LS.get('liveKeep')); toast('A live trocou pro modo leve pra não travar.'); }
  catch (err) { console.error(err); }
});
```
`startScreen` already stops the old live silently (rtc.js:787).

**Tile line** (app.js:2343-2348, the `'me'` branch):
- If `LS.get('liveDetails', false)`, keep today's technical text, with `limitado: PC` instead of `CPU`.
- Else, the text by state:

| state | auto | locked |
|---|---|---|
| idle | `Ninguém assistindo ainda` | same |
| ok | `Live lisa` | `Live lisa` |
| cpu | `PC no limite: baixei um pouco pra não travar` | `PC no limite: tenta "Mais leve"` |
| net | `Internet apertou: baixei um pouco pra não travar` | `Internet apertou: tenta "Mais leve"` |

Before the first event, show `Ninguém assistindo ainda`. There are no toasts for steps, and stepping up again needs no message.

**Viewer tiles** (else branch, 2349-2362): if `!LS.get('liveDetails', false)`, set `out.hidden = true; continue;`. This skips `inboundStats` and hides Mbps, codec and "via servidor". Otherwise keep today's code.

---

## 3. Configurações → Voz e vídeo (`tabVoice`, app.js:3053-3139)

The engine defaults at rtc.js:254 are already right (`noise:'ai', gate:true, gateDb:-50`, system devices, voice mode). No engine default changes.

`const sys = darwin ? 'Igual ao sistema' : 'Igual ao Windows'`

### 3.1 Visible layout, in order
1. **Microfone** (`field`, label `Microfone`):
   - `<select data-in>`. The first option is `${sys} (recomendado)${defName ? ' · ' + name : ''}`.
   - Below it, `<small class="muted">Troca sozinho se você trocar no ${darwin ? 'sistema' : 'Windows'}.</small>`
   - Then `<div class="row"><button class="btn" data-test>Testar</button><div class="meter" style="flex:1"><i></i></div></div>`. This merges the old "Teste do microfone" row (3067).
2. **Onde você ouve** (`field`, label `Onde você ouve`): `<select data-out>`, first option `${sys} (recomendado)…`.
3. **Quando seu microfone abre** (`field`): one `.seg data-mic` with 3 options. It merges the gate toggle (3078) and "Modo do microfone" (3088-3094).

   | button | writes | hint |
   |---|---|---|
   | `falo`: `Quando eu falo${REC}` | `gate=true`, `inputMode='voice'` | `Abre sozinho na sua voz. Respiração e barulho baixo não saem.` |
   | `aberto`: `Sempre aberto` | `gate=false`, `inputMode='voice'` | `Tudo que o microfone pega sai.` |
   | `ptt`: `Apertar pra falar` | `inputMode='ptt'` (gate untouched) | with a key: `Segura <b>${label}</b> pra falar.` Without one: `Escolhe a tecla aqui embaixo. Até lá, o microfone abre na sua voz.` |

   - Derive the selected button from the saved settings: `inputMode==='ptt'` → `ptt`; else `gate===false` → `aberto`; else `falo`.
   - Handler order: set `s.gate`, then `saveVoiceSettings()`, then `if (engine.roomId) await engine.reloadMic()` (the gate node lives in the chain), then `engine.setInputMode(...)`, then `render()`.
   - When `ptt` is selected, show a `row between` under the seg:
     - `<b>Tecla pra falar</b>` + `kbd` (`Sem tecla` / label / `Aperte a tecla… (Esc cancela)`) + `<button class="btn" data-ptt-rec>Escolher tecla</button>`
     - It uses `recordShortcut()` and the shared `saveHotkey('ptt', got)` from 4.1.
     - With no key yet, start recording automatically the first time the user picks `ptt`.
4. **Cortar barulho de fundo** (`row between` + `toggle data-noise-on`):
   - `<b>Cortar barulho de fundo</b><br><small class="muted">Some ventilador, teclado, cachorro e rua. Roda no seu PC.</small>`
   - The toggle is on when `noise` is not `'off'` or `false`.
   - Turning it off sets `noise='off'`. Turning it on sets `noise = LS.get('noiseKind','ai')`.
5. **Câmera** (`field`, label `Câmera`):
   - Show the chosen camera's name, or `Escolhe na primeira vez que ligar a câmera.`
   - With no `videoinput` at all: `Nenhuma câmera ligada no PC.`
   - The button is `Trocar` (or `Escolher` with none chosen) and calls `openCameraPicker(false)`.
   - Keep the picker on first use (toggleCamera, 1066). It shows the preview before going on camera, which is better than auto-picking.
6. **Sons do app**: keep the slider (60%). Hint: `Entrar, sair, mutar, mensagem. Em 0 fica mudo.`
7. `advanced('voz', …)`, contents below.

### 3.2 Inside "Opções avançadas" (Voz)
1. **Sensibilidade da voz** (only in `falo` mode): the existing range, -70..-25 step 1.
   - Label: `Sensibilidade da voz: <b data-gate-val>Normal</b> <small class="muted">(-50 dB)</small>`
   - The word comes from the value: -70..-58 → `Pega tudo`, -57..-43 → `Normal`, -42..-25 → `Corta muito`.
   - Hint: `Esquerda pega voz baixa, direita corta mais barulho. Usa o Testar lá em cima.`
2. **Tipo de corte** (only when noise is on): `.seg` with `ai` = `IA${REC}` and `browser` = `Leve`.
   - Writes `s.noise` and `LS noiseKind`.
   - Hint for Leve: `Gasta menos o PC, corta menos.`
3. **Abrir lives sozinho**: moved here from 3083, same LS key, default off.
   - Copy: `<b>Abrir a live dos amigos sozinho</b><br><small class="muted">Ligado, a live abre assim que alguém começa a transmitir. Gasta mais internet e PC.</small>`
4. **Voltar tudo pro padrão**:
   - `<button class="btn ghost" data-reset>Voltar tudo pro padrão</button>`
   - On click: `confirmDialog('Voltar pro padrão?', 'Microfone, saída, corte de barulho e sensibilidade voltam pro recomendado.', 'Voltar')`
   - Then set `inputId=''`, `outputId=''`, `noise='ai'`, `gate=true`, `gateDb=-50`, `delete s.liveGpu`, `LS.del('noiseKind')`, `sfxVolume 60`
   - Call `engine.setInput('')` and `engine.setOutput('')`, then `engine.setInputMode('voice')`, `saveVoiceSettings()`, `if (engine.roomId) await engine.reloadMic()`, and `render()`.

Not added anywhere: `p2pViewers`, echo cancel and auto gain. They stay internal.

### 3.3 Engine: RNNoise failure → browser suppression (rtc.js:379-382)
In the `catch` of `#getMic`:
- If `s.noise === 'ai'`: call `release()`, then return `Object.assign(await navigator.mediaDevices.getUserMedia(constraints(s.inputId)` with `noiseSuppression: true`, then `{ release: … })`.
- If that throws, fall back to the plain constraints.
- Keep the `console.warn`. No toast.

---

## 4. Atalhos, Notificações, Sobreposição

### 4.1 Atalhos (`tabKeys`, app.js:3253-3301)
**Extract shared helpers** (near HOTKEY_ACTIONS, app.js:683):
```js
const sameKey = (x, got) => x && (x.m ? x.m === got.m : x.k === got.k && !!x.ctrl === !!got.ctrl && !!x.shift === !!got.shift && !!x.alt === !!got.alt && !!x.meta === !!got.meta);
function saveHotkey(id, got) { // returns an error message or null
  if (got?.error) return got.error === 'permission' ? 'Falta a permissão de Acessibilidade' : 'Não deu pra gravar neste PC';
  if (!got) return null;
  const clash = HOTKEY_ACTIONS.find((a) => a.id !== id && sameKey(hotkeyMap()[a.id], got));
  if (clash) return `${got.label} já é o atalho de "${clash.name}"`;
  LS.set('hotkeys', { ...LS.get('hotkeys', {}), [id]: got }); syncGlobalKeys(); return null;
}
```

**Visible:**
- The intro: `Funcionam até com o jogo na frente. A tecla continua indo pro jogo também.`
- Then the existing `keys-warn` block (unchanged).
- Then `.keys` with only:
  - **Mutar / desmutar microfone**: when the key equals `DEFAULT_HOTKEYS.mute`, put `<span class="rec-tag">Padrão</span>` after the name
  - **Ensurdecer / voltar a ouvir**: same rule
  - **Apertar pra falar**: only when `engine.settings.inputMode === 'ptt'`
    - Not in PTT mode, its row moves into this tab's Opções avançadas instead, so the key can be set ahead of time (test/e2e.js also clicks `[data-rec=ptt]` here without switching modes).
- When not in PTT mode, add `<small class="muted">Quer falar só segurando uma tecla? <button class="btn ghost" data-goto-voz>Muda em Voz e vídeo</button></small>`. It calls `body.closest('.settings').querySelector('[data-tab="voz"]').click()`.
- Rename the record button from `Gravar` to `Trocar`. Keep the ✕ "Tirar atalho".

**`advanced('atalhos', …)`:**
- the rows for **Sair da call** and **Mostrar / esconder sobreposição**
- the **Atalhos dentro do jogo** toggle (default on, same LS `globalKeys`)
- the admin note (`Jogo aberto como administrador…`)

**Mac:** if `st.permission` and the user clicks Trocar, call `window.bando.hotkeys.permission()` first (same flow as `data-perm`).

### 4.2 Notificações (`tabNotif`, app.js:3196-3216)
**Presets** (they write the same `notif` object, so `NOTIF_DEFAULT` and the sound gates at 218-224 stay unchanged):
```js
const NOTIF_PRESETS = {
  tudo:    { desktop: true,  msgSound: true,  flash: true,  calls: true,  callSounds: true },
  som:     { desktop: false, msgSound: true,  flash: false, calls: true,  callSounds: true },
  silencio:{ desktop: false, msgSound: false, flash: false, calls: false, callSounds: false },
};
const notifPreset = () => Object.keys(NOTIF_PRESETS).find((k) => Object.keys(NOTIF_DEFAULT).every((f) => notif()[f] === NOTIF_PRESETS[k][f])) || 'custom';
```

**Visible:**
1. `field`, label `Como você quer ser avisado`. A `.seg` with `tudo` = `Tudo${REC}`, `som` = `Só som`, `silencio` = `Silêncio`. When `notifPreset() === 'custom'`, add a 4th, disabled-looking button `Personalizado` with the `.on` class.
   - Hint by preset:
     - tudo: `Aviso na tela, som e o ícone piscando.`
     - som: `Só o som. Nada pisca nem aparece na tela.`
     - silencio: `Nada toca nem pisca. Fica só a marquinha de não lido. A janela pra atender ligação ainda aparece.`
   - Click: `LS.set('notif', NOTIF_PRESETS[k])`, then `render()`.
2. **Bandos silenciados**: keep the block as is. Copy: `Bandos silenciados: ${list || 'Nenhum'}. Clique direito num bando ou canal pra silenciar.`, plus the existing Silenciar/Reativar button.
3. `advanced('notif', …)`: the 5 existing `ROWS` toggles, unchanged (same `data-n` handlers).

### 4.3 Sobreposição (`tabOverlay`, app.js:3141-3194)
**Presets** (they write the existing LS keys):
```js
const OVL_PRESETS = {
  todos:   { overlayNames: true,  overlayOnlySpeaking: false, overlayScale: 100, overlayBg: 72, overlayBright: 100 },
  falando: { overlayNames: true,  overlayOnlySpeaking: true,  overlayScale: 100, overlayBg: 72, overlayBright: 100 },
  discreto:{ overlayNames: false, overlayOnlySpeaking: false, overlayScale: 85,  overlayBg: 40, overlayBright: 80 },
};
```
The current values are read with today's defaults (`names true`, `onlySpeaking false`, `100/72/100`). An exact match picks that chip. Anything else shows `Personalizado`.

**Visible:**
1. h2 `Sobreposição no jogo`. Shorter intro: `Mostra num canto, em cima do jogo, quem tá na call e quem tá falando. Funciona com o jogo em janela ou "tela cheia sem bordas".`
2. The toggle `Mostrar sobreposição${REC}`, with hint `Desligado: nada aparece em cima dos outros apps.` Same LS `overlay`, default on.
3. When on, show:
   - `field` `Onde aparece`: a `.seg` with 4 short buttons, `↖ Em cima, esq.`, `↗ Em cima, dir.`, `↙ Embaixo, esq.`, `↘ Embaixo, dir.` (same `data-corner`). `tl` gets `.on` by default. With `custom`, none is `.on` and the line `<small class="muted">Usando a posição que você arrastou.</small>` shows below.
   - `field` `O que mostrar`: a `.seg` with `todos` = `Todo mundo${REC}`, `falando` = `Só quem tá falando`, `discreto` = `Discreto` (plus `Personalizado` when nothing matches). Click: write the preset keys, then `pushOverlay()`, then `window.bando.overlayPreview?.()`, then `render()`.
   - `<button class="btn primary" data-preview>Ver na tela por 5 segundos</button>`
4. `advanced('overlay', …)`:
   - `Posicionar arrastando` (button + current hint)
   - Tamanho (70-180)
   - `Fundo atrás dos nomes` (0-100)
   - `Quanto aparece` (renamed from "Brilho", 30-100)
   - the toggles `Mostrar nomes` and `Só quem está falando`
   - `<small class="muted">Atalho pra mostrar/esconder: Configurações → Atalhos → Opções avançadas.</small>`

**Removed:** the overlay hotkey recorder at 3162-3163 and 3176-3189. The `hotkeys.overlay` LS key is untouched and still edited in Atalhos.

---

## 5. Desempenho e versão, Minha conta, Configurações do bando

### 5.1 `tabPerf` (app.js:3303-3337)
- In the nav (2931), rename the tab label to `Versão e desempenho`. Keep `data-tab="desempenho"`.
- **Visible:**
  1. h2 `Versão e desempenho`
  2. `<div data-update-panel>` (unchanged logic)
  3. Toggle `<b>Ver minha própria live</b><br><small class="muted">Desligar deixa o PC mais leve enquanto você transmite.</small>`, same `data-prev` handler and LS `selfPreview`, default on
  4. Only when `S.liveTrouble`: `<p class="muted" style="margin:0"><b>Live travando?</b> Na hora de transmitir, escolhe "Mais leve".</p>`
- **`advanced('perf', …)`:**
  - `<small class="muted">Quanto o app tá usando do seu PC.</small>` + the `.perf-grid` cards
  - `.tips` with only two items:
    - `Selo "PC no limite" na sua live? Escolhe "Mais leve" ou fecha algo pesado.`
    - `Selo "Internet apertou"? Escolhe "Mais leve".`
  - The metrics `tick` / `setInterval(1500)` **runs only while the `<details data-adv="perf">` is open**. Start it on `toggle` when open (and right away if already open), stop it when closed and in the returned cleanup.
- **Removed tips** (3315, 3317, 3318): "720p60 é o padrão…", "Do 2º amigo… servidor", "Sem React…".

### 5.2 `tabAccount` (app.js:2953-2976)
- **Visible, unchanged:** avatar, Nome de exibição, Status, Cor, Remover foto / Salvar.
- Replace the two `<hr>` blocks with `advanced('conta', inner, 'Senha e dados')`, containing in order:
  1. `Trocar senha` (label + row + hint, unchanged)
  2. the privacy paragraph with `Ler a Política de Privacidade`
  3. a row: `Baixar meus dados` · `Sair dos outros PCs`
  4. a separate row with `margin-top:8px`: `<button class="btn danger" data-delacc>Excluir minha conta</button>`
- All `data-*` handlers stay the same. Bind them after render, and guard with `?.` where needed.

### 5.3 `openGuildSettings` (app.js:2800-2815)
- **Convite:** `<div class="invite-code"><code>…</code><button type="button" class="btn" data-copy>Copiar</button></div><small class="muted">Manda pros amigos entrarem.</small>`. The button sits inside `.invite-code`, like the invite card at app.js:2826, so it takes the existing 50px `.invite-code .btn` height. The `data-copy` handler uses the existing `copyText(g.invite)`.
- **Banidos do bando** and **Banidos das calls:** render each whole `field` only when its list is non-empty. Drop the "Ninguém banido." texts. Unban handlers unchanged.
- Footer unchanged.

---

## 6. Migration (old localStorage → new defaults)

Run once at boot, in app.js right after `Object.assign(engine.settings, LS.get('voice', {}))` (line 117), guarded by `LS cfgV`:
```js
if (LS.get('cfgV', 1) < 2) {
  // Old 'preset' was rewritten on every Transmitir: 720p60 (or anything unknown) was the default, not a choice.
  const old = LS.get('preset', null);
  LS.set('liveQuality', old === '720p30' || old === '1080p30' ? old : 'auto');
  LS.del('preset');
  // Old 'livePriority' was always written as the default 'fps': not a choice.
  LS.del('livePriority');
  // Old per-preset Mbps (3-25 slider): keep only values inside the new range, drop the rest (12-15 => the 10 fps bug).
  const oldCap = LS.get('liveMbps', {}), cap = {};
  for (const [k, v] of Object.entries(oldCap || {})) if (LIVE_CAP[k] && v >= LIVE_CAP[k][0] && v <= LIVE_CAP[k][1]) cap[k] = v;
  LS.set('liveCap', cap); LS.del('liveMbps');
  LS.set('cfgV', 2);
}
```
**Also, at read time (defensive, survives a manual LS edit):**
- **Picker:** an unknown `liveQuality` becomes `'auto'`. An unknown `liveKeep` becomes `'auto'`. `liveCap[q]` outside `LIVE_CAP[q]` is ignored.
- **Engine:** `startScreen`/`retuneScreen` with an unknown key fall back to `DEFAULT_PRESET` (already true in `makePreset`). `'540p30'` is never passed from UI.
- **Voice:**
  - `noise: true/false` maps to `'ai'/'off'` (already done in `#getMic`).
  - `gate:false` + voice is shown as `Sempre aberto`.
  - `noise:'browser'` is shown as toggle on + advanced `Leve`. Set `LS noiseKind='browser'` the first time this is seen.
- **`liveGpu`:** stays in `LS voice`. `false` means CPU, either set by the user or by the auto-fallback. `undefined` means auto.
- **No changes:** `notif`, the overlay keys, `hotkeys` (incl. `overlay`) and `autoWatch`. `p2pViewers` is honored only if present (tests).

---

## 7. Test plan (in the app, when the owner's PC is free)

1. **Fresh profile:**
   - Every tab shows at most 3 choices per control, each with a `Recomendado`/`Padrão` tag on the default. All "Opções avançadas" sections start closed.
   - Open one, switch tabs and come back: it is still open. Restart: still open.
2. **Upgrade profile:**
   - Seed LS with `preset='720p60'`, `livePriority='fps'`, `liveMbps={'720p60':14,'720p30':3}`.
   - After boot: `liveQuality='auto'`, `liveCap={'720p30':3}`, and the old keys are gone.
   - Seed `preset='1080p30'`: the picker opens on "Mais nítida".
3. **Live, 2 people:**
   - Automática goes direct (no SFU).
   - The sharer's tile shows `Ninguém assistindo ainda` until B watches, then `Live lisa`.
   - B's tile shows no stats line. With `Mostrar detalhes da live` on, both show the old badge.
4. **Live on a CPU PC** (`liveGpu=false`) **with a game running and 3+ viewers through the SFU:**
   - It starts at 720p30 (softCap).
   - Under load the line turns `PC no limite…`. If the camera is on, it gets lighter first. The live then drops to 540p30 within about 10-15 s and holds at 25 fps or more.
   - It steps back up only after 30 clean seconds, and at most once per 60 s.
5. **Live on a GPU PC:** it starts at 720p60, and `engine.liveRung === 0`. Throttle the upload (e.g. a 3 Mbps cap). The line turns `Internet apertou…` and the rung drops. No frozen frames at the 1.5 Mbps old floor: check `x-google-min-bitrate=500` in the SDP.
6. **Locked quality:**
   - Advanced `720p · 60fps`: the visible row shows none selected plus the "Usando 720p · 60fps" line. The loop does not change the rung, and the line says `tenta "Mais leve"`.
   - The `Limite de envio` slider shows only when locked, and "Voltar ao padrão" clears it.
   - `Nítida` + `liveKeep auto` uses `degradationPreference === 'maintain-resolution'`.
7. **While live:** reopen the picker and switch Automática ↔ Mais leve, then Aplicar. The live doesn't end, the toast says `Qualidade: Mais leve`, and swapping the screen still works.
8. **GPU dead-man** (force the pipe to stall in devtools): after about 5 s with a viewer, the live restarts on the CPU, the toast `A live trocou pro modo leve pra não travar.` shows, and the advanced "Usar a placa de vídeo" toggle is now off.
9. **Voz e vídeo:**
   - The 3-way mic control writes `gate`/`inputMode` correctly, and the reload works mid-call.
   - PTT with no key starts recording right away.
   - "Cortar barulho" off/on keeps `Leve` if it was chosen.
   - Delete the RNNoise wasm: the mic still works with browser suppression.
   - "Voltar tudo pro padrão" resets everything.
10. **Atalhos:**
    - Only Mutar and Ensurdecer show (plus PTT in PTT mode).
    - The overlay key exists only in advanced and still works.
    - A clash toast still shows.
11. **Notificações:** each preset writes the object, and the sounds and flash obey it. Toggling one advanced switch shows `Personalizado`.
12. **Sobreposição:** the presets change the overlay live, and "Ver na tela" previews it. Dragging sets custom, and no corner is selected.
13. **Desempenho:** no metrics polling until advanced is open (check `window.bando.metrics` calls). The tip shows only after a `cpu`/`net` state in the session.
14. **Conta / bando:** "Senha e dados" is collapsed, and every action works. "Copiar" copies the invite. Empty ban lists are hidden.
15. **Run test/e2e.js** (`data-p` selectors still present inside the closed `<details>`), live-bench.js and smoke-app.mjs.

## Out of scope
- Auto-hiding the self preview on a `cpu` state.
- Suggesting "Mais nítida" from the window name.
- Auto-calibrating the gate from room noise.
- Merging Fundo and Quanto aparece into one slider.
- The `enc: gpu|cpu` field in voice state (needs the server whitelist at web/src/worker.js:1190).

The thresholds in `AUTO` (6/8 s down, 30 s up, 60 s between ups, 20 s / 5 min anti-yoyo) are starting values. Tune them with `test/live-bench.js`.
