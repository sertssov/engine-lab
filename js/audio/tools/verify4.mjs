// CS-8 verification: all 4 engines, spectral character, NaN/clip checks, event FX, fuzz, preview MP3s.
// Usage: node js/audio/tools/verify4.mjs [outDir]
import { EngineSynth, configFromDef, paramsFromState } from '../engine-core.js';
import { fftMag } from './render.mjs';
import { ENGINES } from '../../sim/engines.js';
import { computeFx, defaultParts } from '../../sim/parts.js';
import { writeFileSync, mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const SR = 44100, FPS = 60;
const OUT = process.argv[2] || '/workspace/car-sim/audio-samples';
mkdirSync(OUT, { recursive: true });
const DEF = Object.fromEntries(ENGINES.map((e) => [e.id, e]));
const db = (x) => 20 * Math.log10(x + 1e-12);
const ramp = (t, a, b, x0, x1) => (t <= a ? x0 : t >= b ? x1 : x0 + (x1 - x0) * (t - a) / (b - a));

function render(def, seconds, fn) {
  const cfg = configFromDef(def);
  const syn = new EngineSynth(SR); syn.setEngine(cfg);
  const total = Math.floor(seconds * SR);
  const L = new Float32Array(total), R = new Float32Array(total);
  const frame = Math.floor(SR / FPS), evs = [];
  for (let o = 0, f = 0; o < total; o += frame, f++) {
    const st = fn(f / FPS, cfg, evs);
    syn.setParams(paramsFromState(st, cfg));
    while (evs.length) { const e = evs.shift(); syn.trigger(e.name, e.arg); }
    syn.render(L, R, Math.min(frame, total - o), o);
  }
  return { L, R, syn };
}
function wav(path, L, R) {
  const n = L.length, buf = Buffer.alloc(44 + n * 4);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + n * 4, 4); buf.write('WAVE', 8); buf.write('fmt ', 12); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(2, 22);
  buf.writeUInt32LE(SR, 24); buf.writeUInt32LE(SR * 4, 28); buf.writeUInt16LE(4, 32); buf.writeUInt16LE(16, 34); buf.write('data', 36); buf.writeUInt32LE(n * 4, 40);
  for (let i = 0; i < n; i++) { buf.writeInt16LE(Math.round(Math.max(-1, Math.min(1, L[i])) * 32767), 44 + i * 4); buf.writeInt16LE(Math.round(Math.max(-1, Math.min(1, R[i])) * 32767), 46 + i * 4); }
  writeFileSync(path, buf);
}
const mp3 = (L, R, name) => { wav('/tmp/' + name + '.wav', L, R); execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', '/tmp/' + name + '.wav', '-codec:a', 'libmp3lame', '-q:a', '2', OUT + '/' + name + '.mp3']); return OUT + '/' + name + '.mp3'; };
function stats(L, R) {
  let pk = 0, ss = 0, nan = 0, maxd = 0;
  for (let i = 0; i < L.length; i++) { for (const v of [L[i], R ? R[i] : L[i]]) { if (!isFinite(v)) nan++; if (Math.abs(v) > pk) pk = Math.abs(v); } ss += L[i] * L[i]; if (i && Math.abs(L[i] - L[i - 1]) > maxd) maxd = Math.abs(L[i] - L[i - 1]); }
  return { peak: +pk.toFixed(3), rmsDb: +db(Math.sqrt(ss / L.length)).toFixed(1), nan, maxStep: +maxd.toFixed(3) };
}
// average power spectrum over [a,b] seconds
function spec(L, a, b) {
  const N = 16384, acc = new Float64Array(N / 2); let k = 0;
  for (let o = Math.floor(a * SR); o + N <= Math.floor(b * SR); o += N / 2) { const m = fftMag(L, o, N); for (let i = 0; i < N / 2; i++) acc[i] += m[i] * m[i]; k++; }
  for (let i = 0; i < N / 2; i++) acc[i] /= Math.max(1, k);
  return { p: acc, bin: SR / N };
}
const bandE = (S, f0, f1) => { let s = 0; for (let i = Math.floor(f0 / S.bin); i <= Math.ceil(f1 / S.bin); i++) s += S.p[i]; return s; };
function centroid(S, f0 = 30, f1 = 10000) { let n = 0, d = 0; for (let i = Math.floor(f0 / S.bin); i <= Math.ceil(f1 / S.bin); i++) { n += i * S.bin * S.p[i]; d += S.p[i]; } return n / (d + 1e-20); }
// level (dB) of the strongest bin near hz relative to the firing-frequency fundamental
function relLevel(S, hz, fFund) {
  const at = (f) => { let b = 0; for (let i = Math.floor(f * 0.96 / S.bin); i <= Math.ceil(f * 1.04 / S.bin); i++) b = Math.max(b, S.p[i]); return b; };
  return 10 * Math.log10(at(hz) / (at(fFund) + 1e-20) + 1e-20);
}
function cosine(A, B, f0 = 30, f1 = 10000) { // spectral shape similarity on log-power, mean removed
  const a = [], b = [];
  for (let i = Math.floor(f0 / A.bin); i <= Math.ceil(f1 / A.bin); i++) { a.push(10 * Math.log10(A.p[i] + 1e-14)); b.push(10 * Math.log10(B.p[i] + 1e-14)); }
  const ma = a.reduce((x, y) => x + y) / a.length, mb = b.reduce((x, y) => x + y) / b.length;
  let n = 0, da = 0, dbb = 0; for (let i = 0; i < a.length; i++) { n += (a[i] - ma) * (b[i] - mb); da += (a[i] - ma) ** 2; dbb += (b[i] - mb) ** 2; }
  return n / Math.sqrt(da * dbb);
}
const base = (o) => Object.assign({ rpm: 800, throttle: 0, torqueNm: 0, boostBar: 0, speedKmh: 0, limiter: false, shifting: false, knock: false, knockLevel: 0, coolantC: 90, egtC: 500, dead: false, damage: { cyl: [] } }, o);

const report = { engines: {}, similarity: {}, events: {}, fuzz: {}, files: [] };
const idleSpec = {}, pullSpec = {};

// ---------- per-engine scenarios ----------
for (const id of ['cncd', 'awt', 'ake', 'aj34s']) {
  const d = DEF[id], red = d.limiterRpm, idle = d.idleRpm, pk = Math.max(...d.torqueCurve.map((q) => q[1]));
  const sb = d.stockBoostBar;
  const boostAt = (t, t0, t1) => sb * Math.min(1, Math.max(0, (t - t0) / (d.aspiration === 'supercharger' ? 0.8 : 1.8)));
  // idle 2.5 s
  const idleR = render(d, 2.5, () => base({ rpm: idle, throttle: 0.02, torqueNm: 0 }));
  // pull: idle 1 s, WOT to limiter at 6.5 s, limiter 6.5-7.3, lift + blowoff, overrun to 10.5
  const pull = (audio, extra = {}) => render(d, 10.5, (t, cfg, ev) => {
    let rpm = t < 1 ? idle : t < 6.5 ? ramp(t, 1, 6.5, idle, red) : t < 7.3 ? red : ramp(t, 7.3, 10.2, red, idle * 1.3);
    const lim = t >= 6.5 && t < 7.3; if (lim) rpm = red + 60 * Math.sin(t * 80);
    const thr = t < 1 ? 0.02 : t < 7.3 ? 1 : 0;
    if (!d.isDiesel && Math.abs(t - 7.3) < 1 / 120) ev.push({ name: 'blowoff', arg: { boost: sb } });
    const boost = t < 1 ? 0 : t < 7.3 ? boostAt(t, 1) : Math.max(0, sb - (t - 7.3) * 3);
    return base(Object.assign({ rpm, throttle: thr, torqueNm: thr * pk, boostBar: boost, limiter: lim, egtC: t > 7.3 ? 780 : 650, audio }, extra));
  });
  const P = pull(undefined);
  idleSpec[id] = spec(idleR.L, 0.5, 2.5); pullSpec[id] = spec(P.L, 2.5, 6.3);
  const Si = idleSpec[id], Sp = pullSpec[id];
  const fIdle = idle / 60 * d.cylinders / 2;
  const e = {
    idle: stats(idleR.L, idleR.R), pull: stats(P.L, P.R),
    idleCentroidHz: Math.round(centroid(Si)), pullCentroidHz: Math.round(centroid(Sp)),
    idle_hf_2k_8k_rel_db: +(10 * Math.log10(bandE(Si, 2000, 8000) / bandE(Si, 30, 2000))).toFixed(1),
    pull_hf_2k_8k_rel_db: +(10 * Math.log10(bandE(Sp, 2000, 8000) / bandE(Sp, 30, 2000))).toFixed(1),
    idle_halfOrder_rel_db: +relLevel(Si, fIdle / 2, fIdle).toFixed(1),
    overrun_pops_40_300Hz_db: +db(Math.sqrt(bandE(spec(P.L, 7.5, 9.8), 40, 300))).toFixed(1),
  };
  // steady points for forced induction level
  const steady = (rpm, boost, audio) => render(d, 2.0, () => base({ rpm, throttle: 1, torqueNm: pk, boostBar: boost, audio }));
  if (d.aspiration === 'supercharger') {
    const s1 = steady(3000, sb), s2 = steady(3000, sb * 1.2), s3 = steady(5000, sb);
    const f1 = (rpm, b) => rpm / 60 * 22 * (1 + 0.22 * Math.min(1.2, b / configFromDef(d).maxBoost));
    const lvl = (r, rpm, b) => { const S = spec(r.L, 0.6, 2.0); return +db(Math.sqrt(bandE(S, f1(rpm, b) * 0.95, f1(rpm, b) * 1.05) + bandE(S, f1(rpm, b) * 1.9, f1(rpm, b) * 2.1))).toFixed(1); };
    const lowBand = (r) => +db(Math.sqrt(bandE(spec(r.L, 0.6, 2.0), 30, 1200))).toFixed(1);
    e.sc = { whine_3000_stockBoost_db: lvl(s1, 3000, sb), whine_3000_smallPulleyBoost_db: lvl(s2, 3000, sb * 1.2), whine_5000_db: lvl(s3, 5000, sb), whineHz_3000: Math.round(f1(3000, sb)), whineHz_5000: Math.round(f1(5000, sb)), exhaust_low_3000_db: lowBand(s1) };
  } else {
    const s1 = steady(3500, sb * 0.9);
    const S = spec(s1.L, 0.6, 2.0);
    e.turbo_whistle_band_3k_9k_rel_db = +(10 * Math.log10(bandE(S, 3000, 9000) / bandE(S, 30, 1500))).toFixed(1);
  }
  report.engines[id] = e;
}
// similarity matrix (pull spectra), lower cosine = more distinct
for (const a of Object.keys(pullSpec)) { report.similarity[a] = {}; for (const b of Object.keys(pullSpec)) report.similarity[a][b] = +cosine(pullSpec[a], pullSpec[b]).toFixed(3); }

// ---------- CNCD stage 2 multipliers ----------
{
  const d = DEF.cncd;
  const d0 = defaultParts('cncd');
  const s2 = Object.assign({}, d0, { turbo: 'cncd_turbo_is38', ecu: 'cncd_ecu_s2', downpipe: 'cncd_dp_hf', intercooler: 'cncd_ic_wagner', injectors: 'cncd_inj_up', fuelPump: 'cncd_hpfp_up', ignition: 'cncd_ign_r8', intake: 'cncd_intake_carbon' });
  const pick = (fx) => ({ exhaustLoud: fx.exhaustLoud, intakeRoar: fx.intakeRoar, turboWhistle: fx.turboWhistle, bovLoud: fx.bovLoud });
  report.cncd_stage2_audio = pick(computeFx({ id: 'cncd' }, s2).fx);
}

// ---------- diesel: no pops even if asked ----------
{
  const d = DEF.ake;
  const r = render(d, 4, (t, cfg, ev) => { if (Math.abs(t - 1) < 0.009) ev.push({ name: 'backfire' }); if (Math.abs(t - 2.5) < 0.009) ev.push({ name: 'blowoff', arg: { boost: 1 } }); return base({ rpm: t < 2 ? 3800 : ramp(t, 2, 4, 3800, 1500), throttle: t < 2 ? 1 : 0, torqueNm: t < 2 ? 350 : 0, boostBar: t < 2 ? 1 : 0, egtC: 700, limiter: t > 1.5 && t < 2 }); });
  const ref = render(d, 4, (t) => base({ rpm: t < 2 ? 3800 : ramp(t, 2, 4, 3800, 1500), throttle: t < 2 ? 1 : 0, torqueNm: t < 2 ? 350 : 0, boostBar: t < 2 ? 1 : 0, egtC: 700, limiter: t > 1.5 && t < 2 }));
  let md = 0; for (let i = 0; i < r.L.length; i++) md = Math.max(md, Math.abs(r.L[i] - ref.L[i]));
  report.events.diesel_backfire_blowoff_maxDiff_vs_none = md;
  report.events.diesel = stats(r.L, r.R);
}

// ---------- event FX ----------
const evCase = (name, def, secs, fn) => { const r = render(def, secs, fn); report.events[name] = stats(r.L, r.R); return r; };
evCase('failure_engine_rod', DEF.cncd, 7, (t, c, ev) => { if (Math.abs(t - 1) < 0.009) ev.push({ name: 'failure', arg: { code: 'rod_block', rpm: 6000 } }); return base({ rpm: t < 1 ? 6000 : 0, throttle: 1, torqueNm: 300, dead: t >= 1 }); });
evCase('failure_gearbox', DEF.awt, 7, (t, c, ev) => { if (Math.abs(t - 1) < 0.009) ev.push({ name: 'failure', arg: { code: 'gearbox_destroyed', rpm: 5000 } }); return base({ rpm: t < 1 ? 5000 : 0, throttle: 1, torqueNm: 200, dead: t >= 1 }); });
evCase('knock_ping', DEF.awt, 3, (t) => base({ rpm: 3800, throttle: 1, torqueNm: 210, boostBar: 0.9, knock: true, knockLevel: 0.8 }));
evCase('rev_limiter', DEF.cncd, 3, (t) => base({ rpm: 6700 + 60 * Math.sin(t * 80), throttle: 1, torqueNm: 230, boostBar: 1, limiter: true }));
evCase('launch_control', DEF.cncd, 3, (t) => base({ rpm: 3800 + 80 * Math.sin(t * 100), throttle: 1, torqueNm: 350, boostBar: 0.6, launchActive: true }));
evCase('repair_clicks', DEF.cncd, 2.5, (t, c, ev) => { if (Math.abs(t - 1.2) < 0.009) ev.push({ name: 'repair' }); return base({ rpm: 0, dead: t < 1.2 }); });
evCase('bov_cncd', DEF.cncd, 3, (t, c, ev) => { if (Math.abs(t - 1) < 0.009) ev.push({ name: 'blowoff', arg: { boost: 1.3 } }); return base({ rpm: t < 1 ? 5000 : ramp(t, 1, 3, 5000, 1500), throttle: t < 1 ? 1 : 0, torqueNm: t < 1 ? 300 : 0, boostBar: t < 1 ? 1.3 : 0 }); });
// failure vs gearbox spectral difference
{
  const a = render(DEF.cncd, 5, (t, c, ev) => { if (Math.abs(t - 0.5) < 0.009) ev.push({ name: 'failure', arg: { code: 'rod_block', rpm: 6000 } }); return base({ rpm: t < 0.5 ? 6000 : 0, dead: t >= 0.5 }); });
  const b = render(DEF.awt, 5, (t, c, ev) => { if (Math.abs(t - 0.5) < 0.009) ev.push({ name: 'failure', arg: { code: 'gearbox_destroyed', rpm: 5000 } }); return base({ rpm: t < 0.5 ? 5000 : 0, dead: t >= 0.5 }); });
  report.events.failure_vs_gearbox_similarity = +cosine(spec(a.L, 0.5, 3.5), spec(b.L, 0.5, 3.5)).toFixed(3);
}

// ---------- fuzz: random params incl. NaN/Infinity, all engines ----------
{
  let seed = 12345; const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
  const bad = [NaN, Infinity, -Infinity, undefined, null, 'x'];
  for (const id of Object.keys(DEF)) {
    const d = DEF[id]; const cfg = configFromDef(d); const syn = new EngineSynth(SR); syn.setEngine(cfg);
    const L = new Float32Array(SR * 6), R = new Float32Array(SR * 6);
    for (let f = 0; f < 360; f++) {
      const pick = (v) => (rnd() < 0.08 ? bad[Math.floor(rnd() * bad.length)] : v);
      const st = { rpm: pick(rnd() * 9000), throttle: pick(rnd()), torqueNm: pick(rnd() * 800 - 100), boostBar: pick(rnd() * 3), speedKmh: pick(rnd() * 300), limiter: rnd() < 0.2, launchActive: rnd() < 0.2, shifting: rnd() < 0.1, knock: rnd() < 0.2, knockLevel: pick(rnd()), dead: rnd() < 0.05, coolantC: pick(rnd() * 130), egtC: pick(rnd() * 1100), damage: { cyl: [pick(rnd())], bearings: pick(rnd()), turbo: pick(rnd()) }, audio: { exhaustLoud: pick(rnd() * 5), intakeRoar: pick(rnd() * 5), turboWhistle: pick(rnd() * 5), bovLoud: pick(rnd() * 5) } };
      syn.setParams(paramsFromState(st, cfg));
      if (rnd() < 0.1) syn.trigger(['blowoff', 'backfire', 'shift', 'limiter', 'failure', 'repair'][Math.floor(rnd() * 6)], { boost: pick(1), code: 'rod' });
      syn.render(L, R, Math.floor(SR / FPS), f * Math.floor(SR / FPS));
    }
    report.fuzz[id] = Object.assign(stats(L, R), { recoveredBadSamples: syn.badSamples });
  }
}

// ---------- preview MP3s ----------
{
  const d = DEF.ake, pk = 370;
  const r = render(d, 11, (t) => {
    const idle = 750;
    let rpm = t < 3 ? idle + 12 * Math.sin(t * 6) : t < 8 ? ramp(t, 3, 8, idle, 4400) : ramp(t, 8, 10.5, 4400, idle);
    const thr = t < 3 ? 0.03 : t < 8 ? 1 : 0;
    const boost = t < 3 ? 0 : t < 8 ? 1.15 * Math.min(1, (t - 3) / 1.6) : 0;
    return base({ rpm, throttle: thr, torqueNm: thr * pk, boostBar: boost, coolantC: t < 3 ? 60 : 90 });
  });
  report.files.push(mp3(r.L, r.R, 'ake_diesel_preview'));
  report.previews = { ake: stats(r.L, r.R) };
}
{
  const d = DEF.aj34s, pk = 550;
  const r = render(d, 12, (t, c, ev) => {
    const idle = 650;
    let rpm = t < 2.5 ? idle : t < 7.5 ? ramp(t, 2.5, 7.5, idle, 6200) : t < 8 ? 3600 : t < 10 ? ramp(t, 8, 10, 3600, 5600) : ramp(t, 10, 11.5, 5600, idle);
    const sh = (t > 7.5 && t < 7.62);
    if (Math.abs(t - 7.5) < 0.009) ev.push({ name: 'shift' });
    const thr = t < 2.5 ? 0.03 : sh ? 0 : t < 10 ? 1 : 0;
    const boost = thr * 0.8 * Math.min(1, rpm / 3200);
    return base({ rpm, throttle: thr, torqueNm: thr * pk, boostBar: boost, shifting: sh, egtC: 650 });
  });
  report.files.push(mp3(r.L, r.R, 'aj34s_v8sc_preview'));
  report.previews.aj34s = stats(r.L, r.R);
}
{
  // all four engines in one file for A/B listening: idle 1.5 s + pull + lift, separated by 0.6 s gaps
  const parts = [];
  for (const id of ['cncd', 'awt', 'ake', 'aj34s']) {
    const d = DEF[id], pk = Math.max(...d.torqueCurve.map((q) => q[1]));
    const r = render(d, 7.5, (t, c, ev) => {
      let rpm = t < 1.5 ? d.idleRpm : t < 5.5 ? ramp(t, 1.5, 5.5, d.idleRpm, d.limiterRpm) : ramp(t, 5.5, 7.3, d.limiterRpm, d.idleRpm);
      const thr = t < 1.5 ? 0.02 : t < 5.5 ? 1 : 0;
      if (!d.isDiesel && Math.abs(t - 5.5) < 0.009) ev.push({ name: 'blowoff', arg: { boost: d.stockBoostBar } });
      return base({ rpm, throttle: thr, torqueNm: thr * pk, boostBar: thr * d.stockBoostBar * Math.min(1, rpm / 3000), egtC: 700 });
    });
    parts.push(r, { L: new Float32Array(Math.floor(0.6 * SR)), R: new Float32Array(Math.floor(0.6 * SR)) });
  }
  const n = parts.reduce((s, p) => s + p.L.length, 0), L = new Float32Array(n), R = new Float32Array(n); let o = 0;
  for (const p of parts) { L.set(p.L, o); R.set(p.R, o); o += p.L.length; }
  report.files.push(mp3(L, R, 'all4_engines_preview'));
}
{
  // event FX reel: limiter, launch control, knock, BOV, shift/backfire, engine failure, gearbox failure, repair
  const segs = [];
  const add = (r) => segs.push(r, { L: new Float32Array(Math.floor(0.4 * SR)), R: new Float32Array(Math.floor(0.4 * SR)) });
  add(render(DEF.cncd, 2.5, (t) => base({ rpm: t < 0.8 ? ramp(t, 0, 0.8, 4000, 6700) : 6700 + 60 * Math.sin(t * 80), throttle: 1, torqueNm: 240, boostBar: 1, limiter: t >= 0.8 })));
  add(render(DEF.cncd, 2.5, (t) => base({ rpm: 3800 + 80 * Math.sin(t * 100), throttle: 1, torqueNm: 350, boostBar: 0.6, launchActive: true })));
  add(render(DEF.awt, 2, (t) => base({ rpm: 3600, throttle: 1, torqueNm: 210, boostBar: 0.9, knock: t > 0.4, knockLevel: 0.8 })));
  add(render(DEF.awt, 2.5, (t, c, ev) => { if (Math.abs(t - 1) < 0.009) ev.push({ name: 'blowoff', arg: { boost: 1.0 } }); return base({ rpm: t < 1 ? 5200 : ramp(t, 1, 2.5, 5200, 1600), throttle: t < 1 ? 1 : 0, torqueNm: 200, boostBar: t < 1 ? 1 : 0 }); }));
  add(render(DEF.aj34s, 3, (t, c, ev) => { if (Math.abs(t - 1) < 0.009) ev.push({ name: 'shift' }); if (Math.abs(t - 2) < 0.009) ev.push({ name: 'backfire' }); return base({ rpm: t < 1 ? 4800 : 3800, throttle: t > 0.95 && t < 1.15 ? 0 : t > 1.9 ? 0 : 1, torqueNm: 450, boostBar: 0.6, shifting: t > 1 && t < 1.15, egtC: 800 }); }));
  add(render(DEF.cncd, 5, (t, c, ev) => { if (Math.abs(t - 0.5) < 0.009) ev.push({ name: 'failure', arg: { code: 'rod_block', rpm: 6200 } }); return base({ rpm: t < 0.5 ? 6200 : 0, throttle: 1, torqueNm: 250, dead: t >= 0.5 }); }));
  add(render(DEF.awt, 5, (t, c, ev) => { if (Math.abs(t - 0.5) < 0.009) ev.push({ name: 'failure', arg: { code: 'gearbox_destroyed', rpm: 5200 } }); return base({ rpm: t < 0.5 ? 5200 : 0, throttle: 1, torqueNm: 200, dead: t >= 0.5 }); }));
  add(render(DEF.cncd, 2, (t, c, ev) => { if (Math.abs(t - 0.3) < 0.009) ev.push({ name: 'repair' }); return base({ rpm: t < 0.3 ? 0 : 750, dead: t < 0.3 }); }));
  const n = segs.reduce((s, p) => s + p.L.length, 0), L = new Float32Array(n), R = new Float32Array(n); let o = 0;
  for (const p of segs) { L.set(p.L, o); R.set(p.R, o); o += p.L.length; }
  report.files.push(mp3(L, R, 'event_fx_preview'));
  report.previews.events = stats(L, R);
}
console.log(JSON.stringify(report, null, 1));
