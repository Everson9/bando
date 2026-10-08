(function () {
    'use strict';

    /* @ts-self-types="./df.d.ts" */

    // --- AudioWorklet polyfill ---------------------------------------------------
    // AudioWorkletGlobalScope has no TextDecoder/TextEncoder. wasm-bindgen 0.2.126
    // constructs `new TextDecoder()` at module top-level (unguarded), which throws
    // `ReferenceError: TextDecoder is not defined` inside a worklet and prevents
    // registerProcessor() from running. Provide minimal UTF-8 shims when absent.
    // (Only used for error/diagnostic strings; the audio path passes bytes/floats.)
    if (typeof TextDecoder === 'undefined') {
        globalThis.TextDecoder = class {
            decode(bytes) {
                if (!bytes) return '';
                const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes.buffer || bytes);
                let out = '';
                for (let i = 0; i < u8.length;) {
                    const c = u8[i++];
                    if (c < 0x80) out += String.fromCharCode(c);
                    else if (c < 0xE0) out += String.fromCharCode(((c & 0x1F) << 6) | (u8[i++] & 0x3F));
                    else if (c < 0xF0) out += String.fromCharCode(((c & 0x0F) << 12) | ((u8[i++] & 0x3F) << 6) | (u8[i++] & 0x3F));
                    else {
                        const cp = (((c & 0x07) << 18) | ((u8[i++] & 0x3F) << 12) | ((u8[i++] & 0x3F) << 6) | (u8[i++] & 0x3F)) - 0x10000;
                        out += String.fromCharCode(0xD800 + (cp >> 10), 0xDC00 + (cp & 0x3FF));
                    }
                }
                return out;
            }
        };
    }
    if (typeof TextEncoder === 'undefined') {
        globalThis.TextEncoder = class {
            encode(str) {
                const out = [];
                for (let i = 0; i < str.length; i++) {
                    let c = str.charCodeAt(i);
                    if (c < 0x80) out.push(c);
                    else if (c < 0x800) out.push(0xC0 | (c >> 6), 0x80 | (c & 0x3F));
                    else if (c >= 0xD800 && c < 0xDC00) {
                        const c2 = str.charCodeAt(++i);
                        c = 0x10000 + ((c & 0x3FF) << 10) + (c2 & 0x3FF);
                        out.push(0xF0 | (c >> 18), 0x80 | ((c >> 12) & 0x3F), 0x80 | ((c >> 6) & 0x3F), 0x80 | (c & 0x3F));
                    } else out.push(0xE0 | (c >> 12), 0x80 | ((c >> 6) & 0x3F), 0x80 | (c & 0x3F));
                }
                return new Uint8Array(out);
            }
            encodeInto(str, dst) {
                const enc = this.encode(str);
                dst.set(enc);
                return { read: str.length, written: enc.length };
            }
        };
    }

    /**
     * Create a DeepFilterNet Model
     *
     * Args:
     *     - path: File path to a DeepFilterNet tar.gz onnx model
     *     - atten_lim: Attenuation limit in dB.
     *
     * Returns:
     *     - DF state doing the full processing: stft, DNN noise reduction, istft.
     * @param {Uint8Array} model_bytes
     * @param {number} atten_lim
     * @returns {number}
     */
    function df_create(model_bytes, atten_lim) {
        const ptr0 = passArray8ToWasm0(model_bytes, wasm.__wbindgen_malloc_command_export);
        const len0 = WASM_VECTOR_LEN;
        const ret = wasm.df_create(ptr0, len0, atten_lim);
        return ret >>> 0;
    }

    /**
     * Get DeepFilterNet frame size in samples.
     * @param {number} st
     * @returns {number}
     */
    function df_get_frame_length(st) {
        const ret = wasm.df_get_frame_length(st);
        return ret >>> 0;
    }

    /**
     * Processes a chunk of samples.
     *
     * Args:
     *     - df_state: Created via df_create()
     *     - input: Input buffer of length df_get_frame_length()
     *     - output: Output buffer of length df_get_frame_length()
     *
     * Returns:
     *     - Local SNR of the current frame.
     * @param {number} st
     * @param {Float32Array} input
     * @returns {Float32Array}
     */
    function df_process_frame(st, input) {
        const ptr0 = passArrayF32ToWasm0(input, wasm.__wbindgen_malloc_command_export);
        const len0 = WASM_VECTOR_LEN;
        const ret = wasm.df_process_frame(st, ptr0, len0);
        return ret;
    }

    /**
     * Set DeepFilterNet attenuation limit.
     *
     * Args:
     *     - lim_db: New attenuation limit in dB.
     * @param {number} st
     * @param {number} lim_db
     */
    function df_set_atten_lim(st, lim_db) {
        wasm.df_set_atten_lim(st, lim_db);
    }
    function __wbg_get_imports() {
        const import0 = {
            __proto__: null,
            __wbg___wbindgen_throw_344f42d3211c4765: function(arg0, arg1) {
                throw new Error(getStringFromWasm0(arg0, arg1));
            },
            __wbg_getRandomValues_cc7f052a444bb2ce: function() { return handleError(function (arg0, arg1) {
                globalThis.crypto.getRandomValues(getArrayU8FromWasm0(arg0, arg1));
            }, arguments); },
            __wbg_new_from_slice_ddf8b82c4d6af38e: function(arg0, arg1) {
                const ret = new Float32Array(getArrayF32FromWasm0(arg0, arg1));
                return ret;
            },
            __wbindgen_init_externref_table: function() {
                const table = wasm.__wbindgen_externrefs;
                const offset = table.grow(4);
                table.set(0, undefined);
                table.set(offset + 0, undefined);
                table.set(offset + 1, null);
                table.set(offset + 2, true);
                table.set(offset + 3, false);
            },
        };
        return {
            __proto__: null,
            "./df_bg.js": import0,
        };
    }

    (typeof FinalizationRegistry === 'undefined')
        ? { }
        : new FinalizationRegistry(ptr => wasm.__wbg_dfstate_free(ptr, 1));

    function addToExternrefTable0(obj) {
        const idx = wasm.__externref_table_alloc_command_export();
        wasm.__wbindgen_externrefs.set(idx, obj);
        return idx;
    }

    function getArrayF32FromWasm0(ptr, len) {
        ptr = ptr >>> 0;
        return getFloat32ArrayMemory0().subarray(ptr / 4, ptr / 4 + len);
    }

    function getArrayU8FromWasm0(ptr, len) {
        ptr = ptr >>> 0;
        return getUint8ArrayMemory0().subarray(ptr / 1, ptr / 1 + len);
    }

    let cachedFloat32ArrayMemory0 = null;
    function getFloat32ArrayMemory0() {
        if (cachedFloat32ArrayMemory0 === null || cachedFloat32ArrayMemory0.byteLength === 0) {
            cachedFloat32ArrayMemory0 = new Float32Array(wasm.memory.buffer);
        }
        return cachedFloat32ArrayMemory0;
    }

    function getStringFromWasm0(ptr, len) {
        return decodeText(ptr >>> 0, len);
    }

    let cachedUint8ArrayMemory0 = null;
    function getUint8ArrayMemory0() {
        if (cachedUint8ArrayMemory0 === null || cachedUint8ArrayMemory0.byteLength === 0) {
            cachedUint8ArrayMemory0 = new Uint8Array(wasm.memory.buffer);
        }
        return cachedUint8ArrayMemory0;
    }

    function handleError(f, args) {
        try {
            return f.apply(this, args);
        } catch (e) {
            const idx = addToExternrefTable0(e);
            wasm.__wbindgen_exn_store_command_export(idx);
        }
    }

    function passArray8ToWasm0(arg, malloc) {
        const ptr = malloc(arg.length * 1, 1) >>> 0;
        getUint8ArrayMemory0().set(arg, ptr / 1);
        WASM_VECTOR_LEN = arg.length;
        return ptr;
    }

    function passArrayF32ToWasm0(arg, malloc) {
        const ptr = malloc(arg.length * 4, 4) >>> 0;
        getFloat32ArrayMemory0().set(arg, ptr / 4);
        WASM_VECTOR_LEN = arg.length;
        return ptr;
    }

    let cachedTextDecoder = new TextDecoder('utf-8', { ignoreBOM: true, fatal: true });
    cachedTextDecoder.decode();
    const MAX_SAFARI_DECODE_BYTES = 2146435072;
    let numBytesDecoded = 0;
    function decodeText(ptr, len) {
        numBytesDecoded += len;
        if (numBytesDecoded >= MAX_SAFARI_DECODE_BYTES) {
            cachedTextDecoder = new TextDecoder('utf-8', { ignoreBOM: true, fatal: true });
            cachedTextDecoder.decode();
            numBytesDecoded = len;
        }
        return cachedTextDecoder.decode(getUint8ArrayMemory0().subarray(ptr, ptr + len));
    }

    let WASM_VECTOR_LEN = 0;

    let wasm;
    function __wbg_finalize_init(instance, module) {
        wasm = instance.exports;
        cachedFloat32ArrayMemory0 = null;
        cachedUint8ArrayMemory0 = null;
        wasm.__wbindgen_start();
        return wasm;
    }

    function initSync(module) {
        if (wasm !== undefined) return wasm;


        if (module !== undefined) {
            if (Object.getPrototypeOf(module) === Object.prototype) {
                ({module} = module);
            } else {
                console.warn('using deprecated parameters for `initSync()`; pass a single object instead');
            }
        }

        const imports = __wbg_get_imports();
        if (!(module instanceof WebAssembly.Module)) {
            module = new WebAssembly.Module(module);
        }
        const instance = new WebAssembly.Instance(module, imports);
        return __wbg_finalize_init(instance);
    }

    // ---------------------------------------------------------------------------------------------
    // Bando: everything above is the wasm-bindgen glue of deepfilternet3-noise-filter 1.3.0
    // (DeepFilterNet3 WASM, MIT OR Apache-2.0), unchanged. The processor below replaces the package's:
    //  - posts { type: 'ready', frameLength } or { type: 'error', message } once, so the app can fall
    //    back to RNNoise instead of silently passing the raw mic through (the package did that);
    //  - optional per-block timing (processorOptions.stats): histogram of process() durations in
    //    0.1 ms buckets, posted once per second as { type: 'stats', ... };
    //  - no per-sample modulo in the ring buffers, preallocated everything on the audio path;
    //  - too slow for this PC: every 2 s window (after a 2 s warm-up) is judged on the 10 ms frames'
    //    cost; frames eating more than half of real time, 3+ late frames (8 ms or more: close to a
    //    dropout) or 2+ frames of 20 ms or more make a bad window. Two bad windows within 30 s (not
    //    necessarily in a row: a game spiking the CPU now and then made the voice choppy for minutes
    //    without ever giving two in a row) post { type: 'slow' } once and the app swaps in RNNoise.
    //    (On the PC it was measured on, a frame costs ~1 ms and the worst one 3 ms: test/dfn3-measure.js.)
    // The AudioWorklet scope has no performance.now(): Date.now() (1 ms steps) is what there is.
    const now = (typeof performance !== 'undefined' && performance.now) ? () => performance.now() : () => Date.now();
    const HIST = 200; // 0.1 ms buckets, last one = >= 20 ms
    const WIN_S = 2, SLOW_SHARE = 0.5, SLOW_FRAME_MS = 20, SLOW_FRAMES = 2, LATE_FRAME_MS = 8, LATE_FRAMES = 3, SLOW_WINDOWS = 2, SLOW_SPAN_S = 30;

    class BandoDeepFilter extends AudioWorkletProcessor {
        constructor(options) {
            super();
            const o = options.processorOptions || {};
            this.ok = false;
            this.dead = false;
            this.port.onmessage = (e) => {
                if (e.data === 'destroy') this.dead = true;
                else if (e.data?.type === 'atten' && this.ok) df_set_atten_lim(this.h, Math.max(0, Math.min(100, +e.data.value || 0)));
            };
            this.fault = o.fault || null; // tests only: 'error' | 'hang' | 'slow'
            this.winStart = currentTime + WIN_S; this.winMs = 0; this.winLong = 0; this.winLate = 0; this.badAt = []; this.slowSent = false;
            if (this.fault === 'hang') return; // never says ready: the app's timeout must fire
            try {
                if (this.fault === 'error') throw new Error('test fault');
                initSync({ module: o.wasmModule });
                this.h = df_create(new Uint8Array(o.modelBytes), o.attenLimit ?? 24);
                this.fl = df_get_frame_length(this.h);
                this.size = this.fl * 8;
                this.inBuf = new Float32Array(this.size);
                this.outBuf = new Float32Array(this.size);
                this.frame = new Float32Array(this.fl);
                this.inW = 0; this.inR = 0; this.outW = 0; this.outR = 0; this.outN = 0; this.inN = 0;
                this.ok = true;
                this.port.postMessage({ type: 'ready', frameLength: this.fl, clock: typeof performance !== 'undefined' ? 'performance' : 'date' });
            } catch (err) {
                this.port.postMessage({ type: 'error', message: String(err && err.message || err) });
            }
            this.stats = !!o.stats;
            if (this.stats) {
                this.hist = new Uint32Array(HIST); this.max = 0; this.sum = 0; this.n = 0; this.frames = 0;
                this.frameMax = 0; this.frameSum = 0; this.under = 0; this.lastPost = currentTime;
            }
        }
        process(inputs, outputs) {
            if (this.dead) return false;
            const input = inputs[0] && inputs[0][0];
            const out = outputs[0] && outputs[0][0];
            if (!out) return true;
            if (!this.ok) { if (input) out.set(input); return true; }
            const t0 = this.stats ? now() : 0;
            if (input) {
                const n = input.length, size = this.size;
                let w = this.inW;
                for (let i = 0; i < n; i++) { this.inBuf[w] = input[i]; if (++w === size) w = 0; }
                this.inW = w; this.inN += n;
            }
            const fl = this.fl, size = this.size;
            while (this.inN >= fl) {
                let r = this.inR;
                for (let i = 0; i < fl; i++) { this.frame[i] = this.inBuf[r]; if (++r === size) r = 0; }
                this.inR = r; this.inN -= fl;
                const tf = now();
                const y = df_process_frame(this.h, this.frame);
                const d = now() - tf;
                this.winMs += d; if (d >= SLOW_FRAME_MS) this.winLong++; if (d >= LATE_FRAME_MS) this.winLate++;
                if (this.stats) { this.frames++; this.frameSum += d; if (d > this.frameMax) this.frameMax = d; }
                let w = this.outW;
                for (let i = 0; i < fl; i++) { this.outBuf[w] = y[i]; if (++w === size) w = 0; }
                this.outW = w; this.outN += fl;
                if (this.outN > size) { this.outN = size; this.outR = this.outW; } // never happens: in == out rate
            }
            const m = out.length;
            if (this.outN >= m) {
                let r = this.outR;
                for (let i = 0; i < m; i++) { out[i] = this.outBuf[r]; if (++r === size) r = 0; }
                this.outR = r; this.outN -= m;
            } else if (this.stats && this.frames) this.under++;
            if (currentTime < this.winStart) { this.winMs = 0; this.winLong = 0; this.winLate = 0; } // warm-up (JIT, first frames)
            else if (currentTime >= this.winStart + WIN_S) {
                const slow = this.fault === 'slow' || this.winMs > WIN_S * 1000 * SLOW_SHARE || this.winLong >= SLOW_FRAMES || this.winLate >= LATE_FRAMES;
                if (slow) this.badAt.push(currentTime);
                while (this.badAt.length && this.badAt[0] < currentTime - SLOW_SPAN_S) this.badAt.shift();
                if (this.badAt.length >= SLOW_WINDOWS && !this.slowSent) {
                    this.slowSent = true;
                    this.port.postMessage({ type: 'slow', windowMs: this.winMs, longFrames: this.winLong, lateFrames: this.winLate });
                }
                this.winStart = currentTime; this.winMs = 0; this.winLong = 0; this.winLate = 0;
            }
            if (this.stats) {
                const d = now() - t0;
                this.n++; this.sum += d; if (d > this.max) this.max = d;
                this.hist[Math.min(HIST - 1, Math.floor(d * 10))]++;
                if (currentTime - this.lastPost >= 1) {
                    this.lastPost = currentTime;
                    this.port.postMessage({ type: 'stats', n: this.n, sum: this.sum, max: this.max, hist: Array.from(this.hist),
                        frames: this.frames, frameSum: this.frameSum, frameMax: this.frameMax, under: this.under, t: currentTime });
                    this.hist.fill(0); this.n = 0; this.sum = 0; this.max = 0; this.frames = 0; this.frameSum = 0; this.frameMax = 0; this.under = 0;
                }
            }
            return true;
        }
    }
    registerProcessor('bando-deepfilter', BandoDeepFilter);

})();
