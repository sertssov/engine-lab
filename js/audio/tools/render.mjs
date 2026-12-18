// Offline renderer + analysis (node). Usage: node js/audio/tools/render.mjs [outDir]
// Renders sample WAVs with the exact same synth code the browser uses and prints level/spectrum checks.
import { EngineSynth, configFromDef, paramsFromState } from '../engine-core.js';
import { writeFileSync, mkdirSync } from 'node:fs';

const SR = 44100, FPS = 60;
const outDir = process.argv[2] || '/workspace/car-sim/audio-samples';
if (process.argv[1] && process.argv[1].endsWith('render.mjs')) mkdirSync(outDir, { recursive: true });

// Minimal engine defs (same shape as engines.js; only audio-relevant fields)
const DEFS = {
  i4: { id: 'cncd', layout: 'I4', cylinders: 4, bankAngleDeg: 0, firingOrder: [1, 3, 4, 2], aspiration: 'turbo', isDiesel: false, idleRpm: 850, redlineRpm: 6500, limiterRpm: 6800, stockBoostBar: 0.9, maxSafeBoostBar: 1.4, turbo: { maxBoostBar: 1.6 }, torqueCurve: [[1500, 300], [4000, 350], [6500, 300]] },
  v6d: { id: 'ake', layout: 'V6', cylinders: 6, bankAngleDeg: 90, firingOrder: [1, 4, 3, 6, 2, 5], aspiration: 'turbo', isDiesel: true, idleRpm: 750, redlineRpm: 4500, limiterRpm: 4800, stockBoostBar: 0.8, maxSafeBoostBar: 1.2, turbo: { maxBoostBar: 1.3 }, torqueCurve: [[1500, 300], [2000, 370], [4000, 300]] },
  v8sc: { id: 'rr42', layout: 'V8', cylinders: 8, bankAngleDeg: 90, firingOrder: [1, 5, 4, 2, 6, 3, 7, 8], aspiration: 'supercharger', isDiesel: false, idleRpm: 650, redlineRpm: 6200, limiterRpm: 6400, stockBoostBar: 0.7, maxSafeBoostBar: 1.0, supercharger: {}, torqueCurve: [[1500, 400], [3500, 560], [6000, 480]] },
  v8na: { id: 'v8na', layout: 'V8', cylinders: 8, bankAngleDeg: 90, firingOrder: [1, 8, 4, 3, 6, 5, 7, 2], aspiration: 'na', isDiesel: false, idleRpm: 700, redlineRpm: 6500, limiterRpm: 6700, torqueCurve: [[1500, 380], [4500, 450], [6500, 400]] },
  v6: { id: 'v6', layout: 'V6', cylinders: 6, bankAngleDeg: 60, firingOrder: [1, 4, 2, 5, 3, 6], aspiration: 'na', isDiesel: false, idleRpm: 750, redlineRpm: 7000, limiterRpm: 7200, torqueCurve: [[1500, 250], [4500, 320], [7000, 280]] },
};

export function runScenario(def, seconds, fn, opts = {}) {
  const cfg = configFromDef(def);
  const syn = new EngineSynth(SR); syn.setEngine(cfg);
  const total = Math.floor(seconds * SR);
  const L = new Float32Array(total), R = new Float32Array(total);
  const frame = Math.floor(SR / FPS);
  const evs = [];
  for (let o = 0, f = 0; o < total; o += frame, f++) {
    const t = f / FPS;
    const st = fn(t, cfg, evs);
    syn.setParams(paramsFromState(st, cfg));
    while (evs.length) { const e = evs.shift(); syn.trigger(e.name, e.arg); }
    const n = Math.min(frame, total - o);
    syn.render(L, R, n, o);
    // render() takes the same L/R buffers + offset (see core), so both channels fill progressively
  }
  return { L, R, cfg };
}
// NOTE: render(L,R,n,o) writes at index o, so pass the full arrays.

function st(over) {
  return Object.assign({ rpm: 850, throttle: 0, torqueNm: 0, boostBar: 0, speedKmh: 0, limiter: false, shifting: false, knock: false, knockLevel: 0, slip: false, coolantC: 90, egtC: 500, dead: false, damage: { cyl: [], bearings: 0, turbo: 0 } }, over);
}
const ramp = (t, a, b, x0, x1) => (t <= a ? x0 : t >= b ? x1 : x0 + (x1 - x0) * (t - a) / (b - a));

export const scenarios = {
  i4_rev: () => runScenario(DEFS.i4, 11, (t, cfg, ev) => {
    // idle 1.5s, WOT pull to limiter, hold on limiter, lift, blowoff
    let rpm = t < 1.5 ? 850 : t < 7 ? ramp(t, 1.5, 7, 850, 6800) : t < 8 ? 6800 : ramp(t, 8, 10, 6800, 1500);
    const thr = t < 1.5 ? 0.02 : t < 8 ? 1 : 0;
    const lim = t >= 7 && t < 8; if (lim) rpm = 6800 + 100 * Math.sin(t * 90);
    if (Math.abs(t - 8) < 1 / FPS / 2) ev.push({ name: 'blowoff', arg: { boost: 1.2 } });
    const boost = t < 1.5 ? 0 : t < 8 ? 1.4 * Math.min(1, (t - 1.5) / 2.2) * (rpm > 2500 ? 1 : 0.4) : Math.max(0, 1.4 - (t - 8) * 3);
    return st({ rpm, throttle: thr, torqueNm: thr * 330, boostBar: boost, limiter: lim && Math.sin(t * 80) > 0, speedKmh: 0 });
  }),
  v8_rev: () => runScenario(DEFS.v8sc, 10, (t) => {
    const rpm = t < 2 ? 650 : t < 7 ? ramp(t, 2, 7, 650, 6100) : ramp(t, 7, 9.5, 6100, 1400);
    const thr = t < 2 ? 0.03 : t < 7 ? 1 : 0;
    return st({ rpm, throttle: thr, torqueNm: thr * 500, boostBar: thr * 0.8 * Math.min(1, rpm / 3500), egtC: t > 7 ? 750 : 600 });
  }),
  v8na_rev: () => runScenario(DEFS.v8na, 8, (t) => {
    const rpm = t < 2 ? 700 : t < 6 ? ramp(t, 2, 6, 700, 6400) : ramp(t, 6, 7.8, 6400, 1500);
    const thr = t < 2 ? 0.03 : t < 6 ? 1 : 0;
    return st({ rpm, throttle: thr, torqueNm: thr * 430, egtC: t > 6 ? 750 : 600 });
  }),
  v6_rev: () => runScenario(DEFS.v6, 6, (t) => {
    const rpm = t < 1 ? 750 : t < 5 ? ramp(t, 1, 5, 750, 6800) : 3000;
    return st({ rpm, throttle: t < 1 ? 0.02 : t < 5 ? 1 : 0.2, torqueNm: 280 });
  }),
  diesel_idle: () => runScenario(DEFS.v6d, 6, (t) => {
    const rpm = t < 4 ? 750 + 15 * Math.sin(t * 7) : ramp(t, 4, 6, 750, 1700);
    const thr = t < 4 ? 0.04 : 0.35;
    return st({ rpm, throttle: thr, torqueNm: thr * 330, boostBar: t < 4 ? 0 : 0.5, coolantC: 70 });
  }),
  knock_test: () => runScenario(DEFS.i4, 3, (t) => st({ rpm: 4200, throttle: 1, torqueNm: 330, boostBar: 1.2, knock: true, knockLevel: 0.8 })),
  backfire_shift: () => runScenario(DEFS.v8sc, 5, (t, cfg, ev) => {
    const sh = t > 1.5 && t < 1.7;
    if (Math.abs(t - 1.5) < 0.009) ev.push({ name: 'shift' });
    if (Math.abs(t - 3) < 0.009) ev.push({ name: 'backfire' });
    return st({ rpm: t < 1.5 ? 4500 : t < 1.7 ? 3600 : 3600 + (t - 1.7) * 400, throttle: sh ? 0 : t > 2.8 ? 0 : 1, torqueNm: 400, boostBar: 0.6, shifting: sh, egtC: 800 });
  }),
  failure: () => runScenario(DEFS.v8sc, 8, (t, cfg, ev) => {
    const dead = t >= 3.0;
    if (Math.abs(t - 3) < 0.009) ev.push({ name: 'failure', arg: { code: 'rod_bearing', rpm: 6400 } });
    return st({ rpm: dead ? Math.max(0, 6500 - (t - 3) * 9000) : ramp(t, 0, 3, 1500, 6500), throttle: 1, torqueNm: dead ? 0 : 480, boostBar: dead ? 0 : 0.8, dead, damage: { cyl: [0, 0, 0.9], bearings: t > 2 ? 0.7 : 0.1, turbo: 0 } });
  }),
};

// ---- WAV + analysis
function wavBytes(L, R) {
  const n = L.length, buf = Buffer.alloc(44 + n * 4);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + n * 4, 4); buf.write('WAVEfmt ', 8); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(2, 22);
  buf.writeUInt32LE(SR, 24); buf.writeUInt32LE(SR * 4, 28); buf.writeUInt16LE(4, 32); buf.writeUInt16LE(16, 34); buf.write('data', 36); buf.writeUInt32LE(n * 4, 40);
  for (let i = 0; i < n; i++) { buf.writeInt16LE(Math.round(clamp16(L[i]) * 32767), 44 + i * 4); buf.writeInt16LE(Math.round(clamp16(R[i]) * 32767), 46 + i * 4); }
  return buf;
}
const clamp16 = (x) => (x > 1 ? 1 : x < -1 ? -1 : x);
export function stats(L, R) {
  let peak = 0, sum = 0, ss = 0, nan = 0; const n = L.length;
  for (let i = 0; i < n; i++) { const v = (L[i] + R[i]) / 2; if (!Number.isFinite(v)) nan++; const a = Math.abs(L[i]); if (a > peak) peak = a; const b = Math.abs(R[i]); if (b > peak) peak = b; sum += v; ss += v * v; }
  return { peak, rmsDb: 20 * Math.log10(Math.sqrt(ss / n) + 1e-12), dc: sum / n, nan };
}
export function fftMag(x, start, size) {
  const re = new Float64Array(size), im = new Float64Array(size);
  for (let i = 0; i < size; i++) re[i] = (x[start + i] || 0) * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / size));
  for (let i = 1, j = 0; i < size; i++) { let bit = size >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; } }
  for (let len = 2; len <= size; len <<= 1) {
    const ang = -2 * Math.PI / len, wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < size; i += len) { let cr = 1, ci = 0; for (let k = 0; k < len / 2; k++) {
      const a = i + k, b = a + len / 2, tr = re[b] * cr - im[b] * ci, ti = re[b] * ci + im[b] * cr;
      re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti; const ncr = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = ncr; } }
  }
  const mag = new Float64Array(size / 2); for (let i = 0; i < size / 2; i++) mag[i] = Math.hypot(re[i], im[i]); return mag;
}
// strongest spectral peak within [lo,hi] Hz (cepstrum-free: simple peak pick on 16k FFT)
export function peakIn(x, startSec, lo, hi, size = 32768) {
  const m = fftMag(x, Math.floor(startSec * SR), size), bin = SR / size; let best = 0, bi = 0;
  for (let i = Math.floor(lo / bin); i <= Math.ceil(hi / bin); i++) if (m[i] > best) { best = m[i]; bi = i; }
  return { hz: bi * bin, mag: best };
}

if (process.argv[1] && process.argv[1].endsWith('render.mjs')) {
  const only = process.argv[3] ? process.argv[3].split(',') : Object.keys(scenarios);
  for (const name of only) {
    const { L, R } = scenarios[name]();
    const s = stats(L, R);
    writeFileSync(outDir + '/' + name + '.wav', wavBytes(L, R));
    console.log(name.padEnd(16), 'peak', s.peak.toFixed(3), 'rms', s.rmsDb.toFixed(1) + 'dB', 'dc', s.dc.toExponential(1), 'nan', s.nan);
  }
}
