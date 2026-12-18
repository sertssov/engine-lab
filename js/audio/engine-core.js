// Engine Lab — procedural engine synthesis core (pure JS, no DOM, no WebAudio).
// Runs inside an AudioWorklet (engine-worklet.js), inside a ScriptProcessor fallback (audio.js),
// and in node (tools/render.mjs) for offline WAV rendering / analysis. One code path everywhere.
//
// Model: every cylinder firing launches an exhaust pressure pulse whose shape depends on load.
// Pulses are summed per bank, run through a pipe resonator (comb), muffler low-pass, then mixed with
// intake roar, mechanical noise, diesel clatter, knock ping, turbo/supercharger whine and event voices.

const TAU = Math.PI * 2;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const lerp = (a, b, t) => a + (b - a) * t;
const smooth01 = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
const kOf = (tau, sr) => 1 - Math.exp(-1 / (Math.max(1e-5, tau) * sr));

class Biquad {
  constructor() { this.b0 = 1; this.b1 = 0; this.b2 = 0; this.a1 = 0; this.a2 = 0; this.x1 = 0; this.x2 = 0; this.y1 = 0; this.y2 = 0; }
  set(type, f, q, sr) {
    f = clamp(f, 20, sr * 0.45);
    const w = TAU * f / sr, c = Math.cos(w), s = Math.sin(w), al = s / (2 * q);
    let b0, b1, b2; const a0 = 1 + al, a1 = -2 * c, a2 = 1 - al;
    if (type === 'lp') { b0 = (1 - c) / 2; b1 = 1 - c; b2 = b0; }
    else if (type === 'hp') { b0 = (1 + c) / 2; b1 = -(1 + c); b2 = b0; }
    else { b0 = al; b1 = 0; b2 = -al; } // bp, 0 dB peak
    this.b0 = b0 / a0; this.b1 = b1 / a0; this.b2 = b2 / a0; this.a1 = a1 / a0; this.a2 = a2 / a0;
  }
  process(x) {
    const y = this.b0 * x + this.b1 * this.x1 + this.b2 * this.x2 - this.a1 * this.y1 - this.a2 * this.y2;
    this.x2 = this.x1; this.x1 = x; this.y2 = this.y1; this.y1 = y;
    return y;
  }
}

class Comb {
  constructor(maxSamples) { this.buf = new Float32Array(maxSamples); this.w = 0; this.d = 100; this.lp = 0; this.fb = 0.4; this.damp = 0.5; }
  process(x) {
    const n = this.buf.length;
    let r = this.w - this.d; if (r < 0) r += n;
    this.lp += this.damp * (this.buf[r] - this.lp);
    const y = x + this.fb * this.lp;
    this.buf[this.w] = y; if (++this.w >= n) this.w = 0;
    return y;
  }
}

// ---- layout presets ---------------------------------------------------------------
// W = exhaust pulse width in crank degrees (idle .. full load), cut = tail-pipe low-pass (Hz, idle..WOT)
// combMs = per-bank exhaust pipe resonator length, jitter = cylinder-to-cylinder combustion variation
const PRESETS = {
  I4: { W: [235, 150], cut: [650, 2700], combMs: [2.2, 2.2], fb: 0.42, jitter: 0.012, idleLope: 0.0, buzz: 1.0, boom: 0.0, gain: 1.0, cross: 0.4 },
  V6: { W: [255, 170], cut: [600, 2300], combMs: [2.9, 3.4], fb: 0.36, jitter: 0.012, idleLope: 0.015, buzz: 0.55, boom: 0.15, gain: 1.0, cross: 0.62 },
  V8: { W: [275, 190], cut: [480, 2100], combMs: [3.7, 4.5], fb: 0.46, jitter: 0.015, idleLope: 0.05, buzz: 0.35, boom: 0.35, gain: 1.05, cross: 0.35 },
  V6D: { W: [270, 215], cut: [380, 1450], combMs: [3.0, 3.5], fb: 0.34, jitter: 0.02, idleLope: 0.02, buzz: 0.3, boom: 0.2, gain: 1.0, cross: 0.6 },
  I4D: { W: [265, 215], cut: [380, 1500], combMs: [2.4, 2.4], fb: 0.34, jitter: 0.02, idleLope: 0.015, buzz: 0.4, boom: 0.1, gain: 1.0, cross: 0.4 },
};
const DEFAULT_ORDER = {
  4: [1, 3, 4, 2], 6: [1, 4, 3, 6, 2, 5], 8: [1, 5, 4, 2, 6, 3, 7, 8],
};

// Build a synth config from an EngineDef (engines.js). Tolerates missing fields.
export function configFromDef(def) {
  def = def || {};
  const layout = def.layout || (def.cylinders === 8 ? 'V8' : def.cylinders === 6 ? 'V6' : 'I4');
  const cyl = def.cylinders || (layout === 'V8' ? 8 : layout === 'V6' ? 6 : 4);
  const isDiesel = !!def.isDiesel;
  const preset = isDiesel ? (layout === 'I4' ? 'I4D' : 'V6D') : (PRESETS[layout] ? layout : 'I4');
  let order = Array.isArray(def.firingOrder) && def.firingOrder.length === cyl ? def.firingOrder.slice() : (DEFAULT_ORDER[cyl] || Array.from({ length: cyl }, (_, i) => i + 1));
  let peak = 0; if (Array.isArray(def.torqueCurve)) for (const p of def.torqueCurve) peak = Math.max(peak, p[1]);
  const turbo = def.aspiration === 'turbo' || !!def.turbo;
  return {
    layout, preset, cylinders: cyl, firingOrder: order, isDiesel, id: typeof def.id === 'string' ? def.id : '',
    vee: layout !== 'I4' && (def.bankAngleDeg || 60) > 0,
    aspiration: def.aspiration || 'na',
    turbo, supercharger: def.aspiration === 'supercharger' || !!def.supercharger,
    maxBoost: Math.max(0.3, (def.turbo && def.turbo.maxBoostBar) || def.maxSafeBoostBar || def.stockBoostBar * 1.5 || 1.0),
    idleRpm: def.idleRpm || 800, redlineRpm: def.redlineRpm || 6500, limiterRpm: def.limiterRpm || (def.redlineRpm || 6500) + 200,
    peakTorque: peak || 300,
  };
}

const mulOf = (v, lo, hi) => (typeof v === 'number' && isFinite(v)) ? clamp(v, lo, hi) : 1;

// Map sim.state -> synth params (shared by audio.js and the offline renderer).
export function paramsFromState(s, cfg) {
  s = s || {}; cfg = cfg || configFromDef(null);
  const thr = clamp(fin(s.throttle, 0), 0, 1);
  const tq = clamp(fin(s.torqueNm, 0) / cfg.peakTorque, 0, 1.3);
  const load = clamp(0.55 * thr + 0.45 * Math.min(1, tq), 0, 1);
  const dmg = s.damage || {};
  let maxCyl = 0; if (Array.isArray(dmg.cyl)) for (const v of dmg.cyl) maxCyl = Math.max(maxCyl, v || 0);
  return {
    rpm: Math.max(0, fin(s.rpm, 0)), throttle: thr, load, launch: !!s.launchActive,
    boost: Math.max(0, fin(s.boostBar, 0)), boostNorm: clamp(fin(s.boostBar, 0) / cfg.maxBoost, 0, 1.2),
    speed: Math.max(0, fin(s.speedKmh, 0)),
    limiter: !!s.limiter, shifting: !!s.shifting,
    knock: clamp(s.knockLevel != null ? s.knockLevel : (s.knock ? 0.6 : 0), 0, 1) * (s.knock || s.knockLevel > 0.05 ? 1 : 0),
    slip: s.slip ? clamp(0.5 + (s.slipRatio || 0.3), 0, 1) : 0,
    coolantC: fin(s.coolantC, 90),
    egtC: fin(s.egtC, 400),
    dead: !!s.dead,
    bearingDmg: clamp(fin(dmg.bearings, 0), 0, 1), cylDmg: clamp(fin(maxCyl, 0), 0, 1), turboDmg: clamp(fin(dmg.turbo, 0), 0, 1),
    // parts sound hints (state.audio): 1-based multipliers, 1 = stock
    exhaustLoud: mulOf(s.audio && s.audio.exhaustLoud, 0.3, 4), intakeRoar: mulOf(s.audio && s.audio.intakeRoar, 0.3, 4),
    turboWhistle: mulOf(s.audio && s.audio.turboWhistle, 0.2, 4), bovLoud: mulOf(s.audio && s.audio.bovLoud, 0.2, 4),
  };
}

// ---- the synth --------------------------------------------------------------------
const cfg0Diesel = (cfg) => !!(cfg && cfg.isDiesel);

// ---- per-engine characters ---------------------------------------------------------
// Same layout preset, but each real engine gets its own voice:
//  pulseAttack = exhaust pulse attack fraction (smaller = sharper crack), halfOrder = half-order (720 deg) amplitude
//  variation from uneven firing intervals inside one bank (cross-plane V8 burble), valve = valvetrain tick level,
//  turboF0/turboSpan = whistle sweep (Hz), turboLvl/turboNoise = whistle & rush level, inj = diesel injector knock.
const CHARACTERS = {
  //  combMul = exhaust pipe resonance length scale, cutMul = tail-pipe brightness, intakeMul/intakeF = intake roar level / formant scale,
  //  rasp = combustion turbulence texture, honk = mid-range exhaust body resonance (Hz, gain)
  cncd:  { pulseAttack: 0.04,  halfOrder: 0.0,  valve: 0.3, turboF0: 1800, turboSpan: 5800, turboLvl: 1.0,  turboNoise: 0.7, mech: 0.9,  combMul: 0.9,  cutMul: 1.2,  intakeMul: 1.0,  intakeF: 1.15, rasp: 1.15, honk: 0 },
  awt:   { pulseAttack: 0.085, halfOrder: 0.0,  valve: 1.0, turboF0: 1150, turboSpan: 4300, turboLvl: 1.45, turboNoise: 1.7, mech: 1.35, combMul: 1.3,  cutMul: 0.82, intakeMul: 1.35, intakeF: 0.8,  rasp: 0.8,  honk: 0.55 },
  ake:   { pulseAttack: 0.05,  halfOrder: 0.0,  valve: 1.2, turboF0: 2400, turboSpan: 5200, turboLvl: 0.9,  turboNoise: 1.2, mech: 1.3,  combMul: 1.0,  cutMul: 1.0,  intakeMul: 1.0,  intakeF: 1.0,  rasp: 1.0,  honk: 0 },
  aj34s: { pulseAttack: 0.07,  halfOrder: 0.5,  valve: 0.5, turboF0: 1500, turboSpan: 5200, turboLvl: 1.0,  turboNoise: 1.0, mech: 0.9,  combMul: 1.08, cutMul: 0.95, intakeMul: 0.8,  intakeF: 1.0,  rasp: 1.0,  honk: 0 },
};
const CHAR_BY_PRESET = { I4: 'cncd', V6: 'cncd', V8: 'aj34s', V6D: 'ake', I4D: 'ake' };
function characterFor(cfg) {
  const id = String(cfg.id || '').toLowerCase();
  if (CHARACTERS[id]) return CHARACTERS[id];
  if (cfg.isDiesel) return CHARACTERS.ake;
  return CHARACTERS[CHAR_BY_PRESET[cfg.preset] || 'cncd'];
}
const fin = (v, d) => (typeof v === 'number' && isFinite(v)) ? v : d;

export class EngineSynth {
  constructor(sampleRate) {
    const sr = this.sr = sampleRate || 48000;
    this.rng = 0x9e3779b9 >>> 0;
    this.cfg = configFromDef(null);
    // targets and current smoothed params
    this.T = { rpm: 0, load: 0, throttle: 0, boostNorm: 0, boost: 0, speed: 0, knock: 0, slip: 0, bearingDmg: 0, cylDmg: 0, turboDmg: 0, engineOn: 1, coolant: 90, egtC: 400, exhaustLoud: 1, intakeRoar: 1, turboWhistle: 1, bovLoud: 1 };
    this.C = Object.assign({}, this.T, { engineOn: 0 });
    this.flags = { limiter: false, shifting: false, dead: false };
    this.k = {
      rpm: kOf(0.02, sr), loadUp: kOf(0.035, sr), loadDn: kOf(0.07, sr), thr: kOf(0.03, sr),
      spoolUp: kOf(0.22, sr), spoolDn: kOf(0.55, sr), spoolDnFast: kOf(0.18, sr), slow: kOf(0.08, sr), on: kOf(0.12, sr), onFast: kOf(0.02, sr), onSlow: kOf(0.3, sr),
    };
    this.phase = 0; this.lastSlot = -1;
    this.maxCyl = 12;
    this.start = new Float64Array(this.maxCyl); this.amp = new Float64Array(this.maxCyl); this.act = new Uint8Array(this.maxCyl);
    this.bias = new Float64Array(this.maxCyl); this.angOff = new Float64Array(this.maxCyl); this.lope = new Float64Array(this.maxCyl);
    for (let i = 0; i < this.maxCyl; i++) { this.bias[i] = 1 + 0.012 * this.rnd(); this.angOff[i] = 0.5 * this.rnd(); }
    this.combs = [new Comb(Math.ceil(sr * 0.012)), new Comb(Math.ceil(sr * 0.012))];
    this.tail = [new Biquad(), new Biquad()]; this.tail2 = [new Biquad(), new Biquad()];
    this.dcX = [0, 0]; this.dcY = [0, 0]; this.dcR = 1 - TAU * 18 / sr;
    this.boomLp = [0, 0];
    this.intakeBp = new Biquad(); this.intakeBp2 = new Biquad(); this.mechBp = new Biquad(); this.clatterBp = new Biquad(); this.clatterHp = new Biquad();
    this.windLp = 0; this.roadLp = 0; this.squealBp = new Biquad(); this.squealPh = 0;
    this.coef = 0; // block counter for filter updates
    // voices
    this.clatter = 0; this.knockEnv = 0; this.knockPh1 = 0; this.knockPh2 = 0;
    this.turboPh = 0; this.turboPh2 = 0; this.turboNoiseBp = new Biquad(); this.spool = 0; this.spoolHold = 0;
    this.scPh = new Float64Array(5);
    this.bo = { env: 0, t: 99, amp: 0, bp: new Biquad(), bp2: new Biquad(), lp: 0, flutterPh: 0, flutter: 1 };
    this.ch = CHARACTERS.cncd;
    this.ho = [1, 1]; this.hoIdx = [0, 0]; this.slotIdx = 0;
    this.valveEnv = 0; this.valvePh = 0; this.valveBp = new Biquad();
    this.injEnv = 0; this.injPh = 0; this.injBp = new Biquad(); this.vpPh = 0;
    this.scBp = new Biquad(); this.scMesh = 0; this.honkBp = new Biquad();
    this.limPh = 0; this.limCut = false; this.lcPh = 0; this.lcCut = false;
    this.rep = { t: 99, n: 0, env: 0, ph: 0 };
    this.crackLp = new Biquad(); this.crackLp.set('lp', 6500, 0.7, sr); this.crackHp = new Biquad(); this.crackHp.set('hp', 900, 0.7, sr);
    this.badSamples = 0;
    this.pop = { env: 0, ph: 0, lp: 0, amp: 0 }; this.popQueue = []; this.sec = 0;
    this.thump = { env: 0, ph: 0, f: 90 }; this.rodEnv = 0; this.rodPh = 0;
    this.clunk = { env: 0, ph: 0, bp: new Biquad() };
    this.fail = { active: false, t: 0, rpm0: 0, variant: 'generic', voices: [], grindPh: 0, grindBp: new Biquad(), grindBp2: new Biquad(), hissBp: new Biquad(), nextEv: 0, bangPh: 0, bangF: 140, lp: 0, gearPh: 0, tinks: [] };
    this.shiftTimer = 0; this.limHold = 0; this.limGate = 0; this.overrunCool = 0;
    this.setEngine(this.cfg);
  }
  rnd() { let x = this.rng; x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; this.rng = x; return x / 2147483648 - 1; }
  rnd01() { return this.rnd() * 0.5 + 0.5; }

  setEngine(cfg) {
    if (cfg && cfg.preset === undefined) cfg = configFromDef(cfg);
    this.cfg = cfg;
    this.ch = characterFor(cfg);
    const p = this.p = Object.assign({}, PRESETS[cfg.preset]); // per-instance copy so character tweaks never leak
    const sr = this.sr;
    this.slotDeg = 720 / cfg.cylinders;
    this.nBank = cfg.vee ? 2 : 1;
    this.bank = new Uint8Array(this.maxCyl);
    for (let c = 0; c < cfg.cylinders; c++) this.bank[c] = this.nBank === 1 ? 0 : (c < cfg.cylinders / 2 ? 0 : 1);
    for (let b = 0; b < 2; b++) {
      const cm = this.combs[b]; cm.d = Math.round(sr * p.combMs[b] * this.ch.combMul / 1000); cm.fb = p.fb; cm.damp = 0.55; cm.buf.fill(0); cm.lp = 0;
    }
    for (let i = 0; i < this.maxCyl; i++) { this.act[i] = 0; this.amp[i] = 0; }
    this.lastSlot = -1;
    // half-order pattern: alternate amplitude of successive firings within each bank (uneven spacing)
    this.hoIdx = [0, 0]; this.slotIdx = 0;
    this.valveBp.set('bp', 3600, 2.5, sr); this.injBp.set('bp', 3100, 3.0, sr); this.scBp.set('bp', 5200, 2.0, sr);
  }

  setParams(p) {
    const T = this.T;
    T.rpm = p.rpm; T.load = p.load; T.throttle = p.throttle; T.boostNorm = p.boostNorm; T.boost = p.boost; T.speed = p.speed;
    T.knock = p.knock; T.slip = p.slip; T.bearingDmg = p.bearingDmg; T.cylDmg = p.cylDmg; T.turboDmg = p.turboDmg;
    T.coolant = p.coolantC; T.egtC = p.egtC;
    T.exhaustLoud = mulOf(p.exhaustLoud, 0.3, 4); T.intakeRoar = mulOf(p.intakeRoar, 0.3, 4); T.turboWhistle = mulOf(p.turboWhistle, 0.2, 4); T.bovLoud = mulOf(p.bovLoud, 0.2, 4);
    // lift-off crackle on loud exhausts: throttle dropped sharply from open -> closed
    const thrNow = p.throttle || 0;
    if (this.thrPeak == null) this.thrPeak = thrNow;
    if (thrNow > this.thrPeak) this.thrPeak = thrNow;
    if (thrNow < 0.12 && this.thrPeak > 0.55 && p.rpm > 2200 && !p.dead) {
      const xl = T.exhaustLoud - 1;
      if (xl > 0.05 && !cfg0Diesel(this.cfg)) { const n = Math.min(7, 1 + Math.round(xl * 2.5)); for (let i = 0; i < n; i++) this.queuePop(this.sec + 0.04 + i * (0.05 + this.rnd01() * 0.09), (0.3 + 0.45 * this.rnd01()) * Math.min(1.6, 0.6 + xl)); }
      this.thrPeak = thrNow;
    }
    if (thrNow < 0.12) this.thrPeak = Math.min(this.thrPeak, 0.5);
    this.lastThr = thrNow;
    this.flags.limiter = !!p.limiter;
    this.flags.launch = !!p.launch;
    if (p.shifting && !this.flags.shifting) this.shiftTimer = Math.max(this.shiftTimer, 0.06);
    this.flags.shifting = !!p.shifting;
    if (!p.dead && p.rpm > 300) this.lastLiveRpm = p.rpm;
    if (p.dead && !this.flags.dead && !this.fail.active && this.failShown !== true) { this.triggerFailure({ rpm: this.lastLiveRpm || p.rpm }); }
    if (p.dead) this.sawDead = true;
    else if (this.sawDead) { this.sawDead = false; this.fail.active = false; this.failShown = false; } // repaired / reset
    this.flags.dead = !!p.dead;
  }

  trigger(name, arg) {
    arg = arg || {};
    switch (name) {
      case 'blowoff': {
        if (cfg0Diesel(this.cfg)) break; // diesel: no blow-off valve
        const b = this.bo; b.t = 0; b.bov = this.T.bovLoud || 1; b.amp = clamp(0.35 + 0.65 * clamp(fin(arg.boost, this.T.boost), 0, 2) / 1.2, 0.3, 1.2);
        this.spoolHold = 0.5; break;
      }
      case 'backfire': {
        if (cfg0Diesel(this.cfg)) break; // diesel: no petrol pops
        this.pop.env = 1; this.pop.amp = 1.0;
        const n = 2 + Math.floor(this.rnd01() * 4); let t = this.sec;
        for (let i = 0; i < n; i++) { t += 0.035 + this.rnd01() * 0.11; this.popQueue.push({ t, a: 0.35 + this.rnd01() * 0.5 }); }
        break;
      }
      case 'shift': {
        this.shiftTimer = Math.max(this.shiftTimer, 0.16);
        this.clunk.env = 1; this.clunk.ph = 0; break;
      }
      case 'limiter': { this.limHold = 0.25; break; }
      case 'failure': { this.triggerFailure(arg); break; }
      case 'reset': case 'repair': {
        this.fail.active = false; this.failShown = false; this.flags.dead = false;
        // ratchet / socket clicks of the repair
        this.rep.t = 0; this.rep.n = 0; this.rep.count = name === 'repair' ? 5 : 3;
        break;
      }
    }
  }

  triggerFailure(arg) {
    if (this.fail.active) return;
    const f = this.fail; f.active = true; f.t = 0; this.failShown = true;
    f.rpm0 = Math.max(this.lastLiveRpm || arg.rpm || this.C.rpm || 3000, 600);
    const code = String(arg.code || '').toLowerCase();
    // NB: 'rod_block' is a rod failure (rod through the block), so mechanical codes are checked before 'block'
    f.variant = /gear|trans|clutch|diff/.test(code) ? 'gearbox'
      : /turbo|compressor|(^|_)sc_/.test(code) ? 'turbo'
      : /rod|valve|piston|ring|bearing|crank|cyl/.test(code) ? 'rod'
      : /head|gasket|coolant|block|breach|water/.test(code) ? 'coolant' : 'generic';
    f.code = code;
    f.voices.length = 0; f.nextEv = 0.01; f.tinks.length = 0;
    f.bangF = f.variant === 'gearbox' ? 110 : 150; f.bangPh = 0; f.gearPh = 0;
    const nt = 3 + Math.floor(this.rnd01() * 3);
    for (let i = 0; i < nt; i++) f.tinks.push({ t: 1.6 + this.rnd01() * 1.6, f: 1800 + this.rnd01() * 3500, env: 0, ph: 0, fired: false });
    this.thump.env = 1; this.thump.f = f.bangF; this.thump.ph = 0;
  }

  // ---- fire one cylinder
  fire(slot, nowSec) {
    const cfg = this.cfg, c = cfg.firingOrder[slot] - 1, C = this.C, p = this.p;
    if (c < 0 || c >= this.maxCyl) return;
    const rpmN = clamp(C.rpm / Math.max(1, cfg.redlineRpm), 0, 1.3);
    // idle lope: slow random walk of per-cylinder strength, strongest at idle
    const idleness = clamp(1 - (C.rpm - cfg.idleRpm) / 1500, 0, 1) * (1 - C.load * 0.6);
    this.lope[c] += 0.35 * (this.rnd() * p.idleLope - this.lope[c]);
    let a = this.bias[c] * (1 + p.jitter * this.rnd() + this.lope[c] * idleness * 2.2);
    let cut = false;
    // rev limiter: rhythmic bounce (groups of cuts) instead of pure noise
    if (this.flags.limiter || this.limHold > 0) { if (this.limCut || this.rnd01() < 0.25) cut = true; }
    // launch control: hard stutter at the launch rpm
    if (this.flags.launch && this.lcCut) cut = true;
    // damaged cylinders misfire
    if (C.cylDmg > 0.45 && this.rnd01() < (C.cylDmg - 0.45) * 0.9) cut = true;
    // dying engine
    if (this.fail.active) { const ft = this.fail.t; if (ft > 0.05 && this.rnd01() < clamp((ft - 0.05) * 2.2, 0, 0.97)) cut = true; }
    if (cut) {
      a *= 0.0;
      if (!cfg.isDiesel && this.rnd01() < (this.flags.launch ? 0.45 : 0.22) && C.rpm > cfg.idleRpm * 1.5) this.queuePop(nowSec, (0.4 + 0.4 * this.rnd01()) * (this.flags.launch ? 1.15 : 1));
    }
    // half-order burble: alternate strength of consecutive pulses in the same bank
    if (this.ch.halfOrder > 0) {
      const b = this.bank[c]; const k = this.hoIdx[b]++;
      a *= (k & 1) ? (1 - this.ch.halfOrder) : (1 + this.ch.halfOrder * 0.5);
    }
    this.amp[c] = a; this.act[c] = 1; this.start[c] = slot * this.slotDeg - Math.abs(this.angOff[c]);
    // valvetrain tick (mechanical), louder on 20V / diesel heads
    if (!cut && this.ch.valve > 0) this.valveEnv = Math.max(this.valveEnv, this.ch.valve * (0.7 + 0.3 * this.rnd01()));
    // diesel clatter
    if (cfg.isDiesel && !cut) {
      const cold = clamp((95 - C.coolant) / 60, 0, 1);
      const idleB = clamp(1 - C.rpm / 3200, 0.25, 1);
      this.clatter = Math.max(this.clatter, (0.35 + 0.45 * idleB + 0.35 * cold + 0.15 * C.load) * (0.7 + 0.3 * this.rnd01()));
      // VP44 / injector knock: sharp metallic tick per injection, strongest at idle & low load
      this.injEnv = Math.max(this.injEnv, (0.55 + 0.45 * idleB) * (0.75 + 0.35 * C.load) * (1 + 0.5 * cold) * (0.8 + 0.2 * this.rnd01()));
    }
    // knock ping
    if (C.knock > 0.02 && this.rnd01() < 0.25 + C.knock * 0.7) {
      this.knockEnv = Math.max(this.knockEnv, (0.35 + 0.65 * C.knock) * (0.6 + 0.4 * this.rnd01()));
    }
    // overrun burble: V8 / turbo engines on a hot exhaust with throttle closed
    if (C.throttle < 0.04 && C.rpm > cfg.idleRpm * 2.2 && !cfg.isDiesel && C.egtC > 450 && this.overrunCool <= 0) {
      const pr = (cfg.layout === 'V8' ? 0.022 : cfg.turbo ? 0.012 : 0.003) * clamp((C.egtC - 450) / 400, 0, 1.5) * C.exhaustLoud * C.exhaustLoud;
      if (this.rnd01() < pr) { this.queuePop(nowSec, 0.25 + 0.35 * this.rnd01()); this.overrunCool = 0.05; }
    }
    // rod knock
    if (C.bearingDmg > 0.35 && (slot % 2 === 0)) this.rodEnv = Math.max(this.rodEnv, (C.bearingDmg - 0.3) * 1.2 * (0.6 + 0.4 * this.rnd01()));
  }
  queuePop(t, a) { this.popQueue.push({ t, a }); }

  // ---- render n samples into L,R (Float32Array/Array), writing starting at index o
  render(L, R, n, o) {
    o = o || 0;
    const sr = this.sr, dt = 1 / sr, C = this.C, T = this.T, K = this.k, cfg = this.cfg, p = this.p, ch = this.ch;
    const N = cfg.cylinders, nb = this.nBank;
    const redN = Math.max(1, cfg.redlineRpm);
    for (let i = 0; i < n; i++) {
      this.sec += dt;
      // ---- parameter smoothing
      C.rpm += (T.rpm - C.rpm) * K.rpm;
      C.load += (T.load - C.load) * (T.load > C.load ? K.loadUp : K.loadDn);
      C.throttle += (T.throttle - C.throttle) * K.thr;
      C.speed += (T.speed - C.speed) * K.slow;
      C.knock += (T.knock - C.knock) * K.slow;
      C.slip += (T.slip - C.slip) * K.slow;
      C.boost += (T.boost - C.boost) * K.slow; C.boostNorm += (T.boostNorm - C.boostNorm) * K.slow; // (were never smoothed in: stayed 0)
      C.coolant += (T.coolant - C.coolant) * 0.0001; C.egtC += (T.egtC - C.egtC) * 0.0005;
      C.bearingDmg += (T.bearingDmg - C.bearingDmg) * 0.0005; C.cylDmg += (T.cylDmg - C.cylDmg) * 0.0005; C.turboDmg += (T.turboDmg - C.turboDmg) * 0.0005;
      C.exhaustLoud += (T.exhaustLoud - C.exhaustLoud) * 0.0005; C.intakeRoar += (T.intakeRoar - C.intakeRoar) * 0.0005; C.turboWhistle += (T.turboWhistle - C.turboWhistle) * 0.0005; C.bovLoud += (T.bovLoud - C.bovLoud) * 0.0005;
      // spool (turbo speed): fast up, slow down; lingering after lift
      const spT = T.boostNorm;
      if (this.spoolHold > 0) this.spoolHold -= dt;
      this.spool += (spT - this.spool) * (spT > this.spool ? K.spoolUp : (this.spoolHold > 0 ? K.spoolDnFast : K.spoolDn));
      if (this.shiftTimer > 0) this.shiftTimer -= dt;
      if (this.limHold > 0) this.limHold -= dt;
      if (this.overrunCool > 0) this.overrunCool -= dt;
      const shiftCut = this.shiftTimer > 0 || this.flags.shifting;
      // limiter bounce: ~11 Hz on/off groups; launch control: faster ~17 Hz stutter
      this.limPh += dt * 11; if (this.limPh >= 1) this.limPh -= 1;
      this.limCut = this.limPh < 0.5;
      this.lcPh += dt * 17; if (this.lcPh >= 1) this.lcPh -= 1;
      this.lcCut = this.lcPh < 0.55;
      // engine on/off (stalled / dead)
      const onT = (this.flags.dead || (this.fail.active && this.fail.t > 0.5) || T.rpm < 40) ? 0 : 1;
      C.engineOn += (onT - C.engineOn) * (onT ? K.on : (this.fail.active ? K.onFast : K.onSlow * 3));
      // shift cut gate (smooth)
      this.limGate += ((this.flags.limiter ? 1 : 0) - this.limGate) * K.thr;
      const effLoad = C.load * (shiftCut ? 0.05 : 1) * (1 - 0.15 * this.limGate);
      const loadS = effLoad;
      const rpm = Math.max(C.rpm, 1);
      const rpmN = rpm / redN;

      // ---- crank phase
      this.phase += rpm * 6 * dt; // deg per sample
      let wrapped = false;
      if (this.phase >= 720) { this.phase -= 720; wrapped = true; }
      const slot = Math.floor(this.phase / this.slotDeg);
      if (slot !== this.lastSlot) { this.lastSlot = slot; if (C.engineOn > 0.01 && rpm > 30) this.fire(slot, this.sec); }

      // ---- pulses
      const W = lerp(p.W[0], p.W[1], smooth01(loadS * 1.1));
      const kPow = lerp(1.6, 3.8, loadS) + (cfg.isDiesel ? -0.2 : 0);
      let b0 = 0, b1 = 0;
      const ampLoad = 0.24 + 0.76 * Math.pow(loadS, 0.8);
      for (let c = 0; c < N; c++) {
        if (!this.act[c]) continue;
        let d = this.phase - this.start[c]; if (d < 0) d += 720;
        const x = d / W;
        if (x >= 1) { this.act[c] = 0; continue; }
        const att = x < ch.pulseAttack ? smooth01(x / ch.pulseAttack) : 1;
        const v = this.amp[c] * att * Math.pow(1 - x, kPow);
        if (this.bank[c]) b1 += v; else b0 += v;
      }
      b0 *= ampLoad; b1 *= ampLoad;
      // turbulence texture riding on pulses (more with load / revs)
      const rasp = (0.04 + 0.22 * loadS) * (0.3 + rpmN) * (1 + 0.6 * Math.max(0, C.exhaustLoud - 1)) * ch.rasp;
      const nz = this.rnd();
      b0 += b0 * nz * rasp * p.buzz * 2.2; b1 += b1 * this.rnd() * rasp * p.buzz * 2.2;
      if (nb === 1) b1 = b0;
      // exhaust pipe resonators
      const e0 = this.combs[0].process(b0) * 0.7;
      const e1 = nb === 2 ? this.combs[1].process(b1) * 0.7 : e0;
      // tail low-pass (opens with load and rpm)
      if ((this.coef++ & 15) === 0) {
        const fc = lerp(p.cut[0], p.cut[1], clamp(loadS * 0.8 + rpmN * 0.35, 0, 1)) * ch.cutMul;
        for (let b = 0; b < 2; b++) { this.tail[b].set('lp', fc, 0.75, sr); this.tail2[b].set('lp', fc * 1.7, 0.6, sr); }
        const rmod = 0.5 + 0.5 * rpmN;
        this.intakeBp.set('bp', (220 + rpm * 0.22) * ch.intakeF, 0.9, sr);
        this.intakeBp2.set('bp', (900 + rpm * 0.45) * ch.intakeF, 1.1, sr);
        if (ch.honk > 0) this.honkBp.set('bp', 330 + 90 * rpmN, 2.2, sr);
        this.mechBp.set('bp', 1800 + rpm * 0.35, 1.6, sr);
        if (cfg.isDiesel) { this.clatterBp.set('bp', 2300 + 400 * rmod, 1.1, sr); this.clatterHp.set('hp', 700, 0.7, sr); }
        this.squealBp.set('bp', 1050 + 280 * Math.sin(this.sec * 3.1), 7, sr);
      }
      let x0 = this.tail2[0].process(this.tail[0].process(e0));
      let x1 = nb === 2 ? this.tail2[1].process(this.tail[1].process(e1)) : x0;
      // DC block
      let y0 = x0 - this.dcX[0] + this.dcR * this.dcY[0]; this.dcX[0] = x0; this.dcY[0] = y0;
      let y1 = x1 - this.dcX[1] + this.dcR * this.dcY[1]; this.dcX[1] = x1; this.dcY[1] = y1;
      // low "boom" body resonance (V engines)
      this.boomLp[0] += 0.02 * (y0 - this.boomLp[0]); this.boomLp[1] += 0.02 * (y1 - this.boomLp[1]);
      y0 += this.boomLp[0] * p.boom * 1.2; y1 += this.boomLp[1] * p.boom * 1.2;
      const exh = 0.78 * p.gain * Math.pow(C.exhaustLoud, 0.85);
      let sL = nb === 2 ? (y0 * 0.72 + y1 * p.cross) * exh : y0 * exh;
      let sR = nb === 2 ? (y1 * 0.72 + y0 * p.cross) * exh : y1 * exh;
      const pm = clamp(Math.abs(y0 + y1) * 0.5, 0, 1.5); // pulse envelope proxy for modulation

      // ---- intake roar & mechanical noise
      const nI = this.rnd();
      const iGain = Math.pow(C.throttle, 1.3) * Math.pow(rpmN, 0.9) * 0.4 * (1 + 0.5 * C.boost) * (cfg.isDiesel ? 0.5 : 1);
      let intake = (this.intakeBp.process(nI) * 0.8 + this.intakeBp2.process(nI) * 0.45) * iGain * (0.55 + 0.45 * Math.min(1, pm * 2)) * C.intakeRoar;
      const mech = this.mechBp.process(nI) * (0.01 + 0.02 * rpmN) * (cfg.isDiesel ? 1.6 : 1) * ch.mech;
      intake *= ch.intakeMul;
      let mono = intake + mech;
      // AWT: throaty mid honk of the older cast manifold / 1.8T exhaust
      if (ch.honk > 0) { const hk = this.honkBp.process((y0 + y1) * 0.5); sL += hk * ch.honk; sR += hk * ch.honk; }
      // valvetrain tick: short metallic click per valve event
      if (this.valveEnv > 1e-4) {
        this.valvePh += TAU * 3700 * dt;
        mono += (this.valveBp.process(this.rnd()) * 1.2 + Math.sin(this.valvePh) * 0.25) * this.valveEnv * 0.035 * (0.6 + 0.4 * rpmN);
        this.valveEnv *= 1 - dt / 0.0016;
      }
      // diesel injector knock + VP44 pump whine-ish mechanical buzz
      if (this.injEnv > 1e-4) {
        this.injPh += TAU * 2600 * dt;
        mono += (this.injBp.process(this.rnd()) * 1.6 + Math.sin(this.injPh) * 0.5) * this.injEnv * 0.11;
        this.injEnv *= 1 - dt / 0.0022;
      }
      if (cfg.isDiesel && C.engineOn > 0.01) {
        this.vpPh += TAU * (rpm / 60 * 3) * dt; // VP44 rotor: 3 plungers per crank rev? pump runs at crank speed
        mono += Math.sin(this.vpPh * 4) * 0.006 * (0.5 + rpmN) * C.engineOn;
      }

      // ---- diesel clatter
      if (this.clatter > 1e-4) {
        const cl = this.clatterHp.process(this.clatterBp.process(this.rnd())) * this.clatter * 1.6;
        mono += cl; this.clatter *= 1 - dt / 0.0045;
      }
      // ---- knock ping (two bore-resonance modes ~6kHz)
      if (this.knockEnv > 1e-4) {
        this.knockPh1 += TAU * 5800 * dt; this.knockPh2 += TAU * 6900 * dt;
        mono += (Math.sin(this.knockPh1) * 0.7 + Math.sin(this.knockPh2) * 0.4) * this.knockEnv * 0.2;
        this.knockEnv *= 1 - dt / 0.007;
      }
      // ---- rod knock (bearings)
      if (this.rodEnv > 1e-4) {
        this.rodPh += TAU * 120 * dt; mono += Math.sin(this.rodPh) * this.rodEnv * 0.5 + this.rnd() * this.rodEnv * 0.1; this.rodEnv *= 1 - dt / 0.012;
      }

      // ---- forced induction
      if (cfg.turbo) {
        const sp = this.spool;
        if (sp > 0.01) {
          const fT = ch.turboF0 + ch.turboSpan * Math.pow(sp, 0.85) + (C.turboDmg > 0.3 ? 120 * Math.sin(this.sec * 31) * C.turboDmg : 0);
          this.turboPh += TAU * fT * dt; this.turboPh2 += TAU * fT * 1.5 * dt;
          const a = Math.pow(sp, 1.5) * (0.3 + 0.7 * C.throttle + 0.2) * 0.075 * ch.turboLvl * (1 + C.turboDmg * (0.3 * this.rnd()));
          mono += (Math.sin(this.turboPh) + 0.3 * Math.sin(this.turboPh2)) * a * C.turboWhistle;
          if ((this.coef & 15) === 1) this.turboNoiseBp.set('bp', fT * 0.7, 1.4, sr);
          mono += this.turboNoiseBp.process(this.rnd()) * sp * sp * 0.05 * ch.turboNoise * (0.4 + 0.6 * C.throttle) * C.turboWhistle;
        }
      }
      if (cfg.supercharger) {
        // Eaton M112: rotor speed = crank * pulley ratio * internal step-up; boost is a proxy for pulley ratio
        const bN = clamp(C.boostNorm, 0, 1.2);
        const f1 = rpm / 60 * 22 * (1 + 0.22 * bN);
        const tw = Math.pow(C.turboWhistle, 0.8);
        const lvl = (0.05 + 0.20 * clamp(rpmN, 0, 1.1)) * (0.25 + 0.75 * Math.max(C.throttle, 0.1)) * (0.35 + 1.1 * bN) * (C.engineOn) * tw;
        let w = 0;
        for (let h = 0; h < 5; h++) { this.scPh[h] += TAU * f1 * (h + 1) * dt; w += Math.sin(this.scPh[h]) * (h === 0 ? 1 : (h < 4 ? 0.55 / h : 0.12)); }
        // 3-lobe pulsation of the rotors
        const lobe = 0.8 + 0.2 * Math.sin(this.scPh[0] * 0.5);
        mono += w * lvl * 0.34 * lobe;
        // gear-mesh hiss around the high harmonics, loads up with boost
        if ((this.coef & 15) === 5) this.scBp.set('bp', clamp(f1 * 3, 1500, 9000), 3.0, sr);
        mono += this.scBp.process(this.rnd()) * lvl * 0.25 * bN;
      }

      // ---- road: wind, tyre rumble, slip squeal
      if (C.speed > 1) {
        const sp = C.speed;
        this.windLp += 0.12 * (this.rnd() - this.windLp);
        const wind = this.windLp * Math.pow(sp / 200, 2) * 0.9;
        this.roadLp += 0.02 * (this.rnd() - this.roadLp);
        const road = this.roadLp * clamp(sp / 120, 0, 1) * 0.5;
        mono += wind + road;
      }
      if (C.slip > 0.02) {
        this.squealPh += TAU * (14 + 5 * Math.sin(this.sec * 2.3)) * dt;
        mono += this.squealBp.process(this.rnd()) * C.slip * 0.35 * (0.7 + 0.3 * Math.sin(this.squealPh)) * clamp(C.speed / 20 + 0.3, 0, 1);
      }

      // ---- event voices
      // blow-off: broadband hiss that sweeps down
      const bo = this.bo;
      if (bo.t < 0.9) {
        bo.t += dt;
        const e = (bo.t < 0.006 ? bo.t / 0.006 : 1) * Math.exp(-bo.t / 0.16) * bo.amp;
        if ((this.coef & 15) === 2) { const f = 5200 * Math.exp(-bo.t * 1.3) + 1800; bo.bp.set('bp', f, 0.6, sr); bo.bp2.set('bp', f * 0.35, 0.8, sr); }
        const nb2 = this.rnd();
        const bv = bo.bov != null ? bo.bov : 1;
        // compressor-surge flutter: amplitude chopped at ~24 -> 12 Hz, stronger on aftermarket valves
        bo.flutterPh += TAU * (26 - 30 * Math.min(bo.t, 0.45)) * dt;
        const flDepth = bo.t < 0.4 ? clamp(0.35 + 0.3 * (bv - 1), 0.2, 0.85) * (1 - bo.t / 0.4) : 0;
        const flut = 1 - flDepth * (0.5 + 0.5 * Math.sin(bo.flutterPh));
        if (!cfg.isDiesel) {
          mono += (bo.bp.process(nb2) * 0.55 + bo.bp2.process(nb2) * 0.35) * e * 0.8 * Math.pow(bv, 0.8) * flut;
          // aftermarket BOV: extra bright "pssh" tail
          if (bv > 1.02) { const e2 = Math.exp(-bo.t / 0.3) * bo.amp * (bv - 1); mono += bo.bp.process(this.rnd()) * 0.5 * e2 * flut; }
        }
      }
      // pops (backfire / overrun / limiter)
      if (this.popQueue.length) {
        for (let q = this.popQueue.length - 1; q >= 0; q--) if (this.sec >= this.popQueue[q].t) { const pq = this.popQueue[q]; this.pop.env = Math.max(this.pop.env, pq.a); this.pop.amp = pq.a; this.pop.ph = 0; this.popQueue.splice(q, 1); }
      }
      if (this.pop.env > 1e-4) {
        const pp = this.pop; pp.ph += TAU * (70 + 60 * pp.env) * dt;
        pp.lp += 0.22 * (this.rnd() - pp.lp);
        mono += (Math.sin(pp.ph) * 0.8 + pp.lp * 1.8 + this.rnd() * 0.25 * pp.env) * pp.env * 0.7 * Math.pow(C.exhaustLoud, 0.6);
        pp.env *= 1 - dt / 0.028;
      }
      // gear clunk
      if (this.clunk.env > 1e-4) {
        const cl = this.clunk; cl.ph += TAU * 85 * dt;
        mono += (Math.sin(cl.ph) * 0.35 + this.rnd() * 0.12) * cl.env; cl.env *= 1 - dt / 0.03;
      }

      // repair / reset clicks: ratchet ticks
      const rp = this.rep; let repOut = 0;
      if (rp.t < 1.0) {
        rp.t += dt;
        const gap = 0.075;
        if (rp.n < rp.count && rp.t >= rp.n * gap) { rp.n++; rp.env = 1; rp.f = 2400 + 900 * this.rnd01(); rp.ph = 0; }
        if (rp.env > 1e-4) {
          rp.ph += TAU * rp.f * dt;
          repOut += (Math.sin(rp.ph) * 0.5 + this.rnd() * 0.5) * rp.env * 0.32;
          rp.env *= 1 - dt / 0.006;
        }
      }

      // ---- failure sequence
      let failOut = 0;
      const F = this.fail;
      if (F.active) failOut = this.renderFailure(dt);

      // ---- final mix
      const engGain = C.engineOn;
      let outL = (sL + mono * 0.9) * engGain, outR = (sR + mono * 0.9) * engGain;
      // event/fail voices ignore engine gating partially
      outL += failOut + repOut; outR += failOut + repOut; // clicks audible even with the engine stopped
      // non-engine voices that must survive engine-off (pops/blowoff already in mono)
      outL = Math.tanh(outL * 1.25) * 0.85; outR = Math.tanh(outR * 1.25) * 0.85;
      if (!isFinite(outL) || !isFinite(outR)) { outL = 0; outR = 0; this.badSamples++; this.recover(); }
      L[o + i] = outL; if (R) R[o + i] = outR;
    }
  }

  // reset filter/oscillator state if anything ever went non-finite
  recover() {
    const C = this.C, T = this.T;
    for (const k in C) if (!isFinite(C[k])) C[k] = isFinite(T[k]) ? T[k] : 0;
    if (!isFinite(this.phase)) this.phase = 0;
    if (!isFinite(this.spool)) this.spool = 0;
    for (const bq of [this.intakeBp, this.intakeBp2, this.mechBp, this.clatterBp, this.clatterHp, this.squealBp, this.turboNoiseBp, this.valveBp, this.injBp, this.scBp, this.honkBp, this.crackLp, this.crackHp, this.bo.bp, this.bo.bp2, this.clunk.bp, ...this.tail, ...this.tail2]) { bq.x1 = bq.x2 = bq.y1 = bq.y2 = 0; }
    for (const cb of this.combs) { cb.buf.fill(0); cb.lp = 0; }
    this.dcX = [0, 0]; this.dcY = [0, 0]; this.boomLp = [0, 0];
  }

  renderFailure(dt) {
    const F = this.fail, sr = this.sr; F.t += dt; const t = F.t;
    let o = 0;
    // 1) the bang: low thump sweeping down + noise crack
    if (t < 0.5) {
      F.bangF = 38 + (F.bangF - 38) * Math.exp(-dt / 0.08);
      F.bangPh += TAU * F.bangF * dt;
      const e = Math.exp(-t / 0.11);
      o += Math.sin(F.bangPh) * e * 1.1;
      o += this.crackHp.process(this.crackLp.process(this.rnd())) * Math.exp(-t / 0.014) * 2.2;
      F.lp += 0.18 * (this.rnd() - F.lp); o += F.lp * Math.exp(-t / 0.07) * 2.0;
    }
    // 2) crunch: Poisson metal clatter, dense at first
    if (t < 2.0 && t >= F.nextEv) {
      const rate = 70 * Math.exp(-t / 0.35) + 7;
      F.nextEv = t - Math.log(1 - this.rnd01() * 0.999) / rate;
      if (F.voices.length < 14) F.voices.push({ f1: 700 + this.rnd01() * 4200, f2: 1100 + this.rnd01() * 6000, p1: 0, p2: 0, env: 0.4 + 0.6 * this.rnd01(), dec: 0.008 + this.rnd01() * 0.035, a: (F.variant === 'rod' ? 1 : 0.75) });
    }
    for (let v = F.voices.length - 1; v >= 0; v--) {
      const vo = F.voices[v];
      vo.p1 += TAU * vo.f1 * dt; vo.p2 += TAU * vo.f2 * dt;
      o += (Math.sin(vo.p1) * 0.5 + Math.sin(vo.p2) * 0.3 + this.rnd() * 0.35) * vo.env * vo.a * 0.55;
      vo.env *= 1 - dt / vo.dec;
      if (vo.env < 0.002) F.voices.splice(v, 1);
    }
    // 3) grinding: winding-down flywheel; noise rectified by rotation, resonant
    if (t < 3.2) {
      const rpmF = F.rpm0 * Math.exp(-t / (F.variant === 'gearbox' ? 1.3 : 0.75));
      const hz = rpmF / 60;
      F.grindPh += TAU * hz * 4 * dt;
      const gEnv = (t < 0.04 ? t / 0.04 : 1) * Math.exp(-t / 0.95) * smooth01((3.2 - t) / 0.8);
      if ((this.coef & 31) === 3) { F.grindBp.set('bp', 350 + 1400 * clamp(rpmF / F.rpm0, 0, 1), 2.2, sr); F.grindBp2.set('bp', 2200 + 1600 * clamp(rpmF / F.rpm0, 0, 1), 3.0, sr); }
      const ph = F.grindPh; const saw = ((ph / TAU) % 1) * 2 - 1;
      const rough = 0.45 + 0.55 * Math.abs(Math.sin(F.grindPh * 0.5 + 1.3 * Math.sin(F.grindPh * 0.13)));
      const nn = this.rnd();
      let g = F.grindBp.process(nn) * 1.0 * rough + F.grindBp2.process(nn) * 0.35 * rough + saw * 0.22 * rough;
      if (F.variant === 'gearbox') {
        F.gearPh += TAU * (rpmF / 60 * 17) * dt;
        g += (Math.sin(F.gearPh) + 0.5 * Math.sin(F.gearPh * 2) + 0.25 * Math.sin(F.gearPh * 3.01)) * 0.3 * (0.5 + 0.5 * rough);
      }
      o += g * gEnv * 0.9;
    }
    // 3b) turbo failure: compressor scream winding down + surge bark
    if (F.variant === 'turbo' && t < 2.6) {
      const fS = 1800 + 5200 * Math.exp(-t / 0.7);
      F.scrPh = (F.scrPh || 0) + TAU * fS * dt;
      const surge = 0.6 + 0.4 * Math.sin(TAU * (14 - 4 * t) * t);
      o += (Math.sin(F.scrPh) * 0.35 + Math.sin(F.scrPh * 2.01) * 0.12) * Math.exp(-t / 0.9) * surge * smooth01(t / 0.02);
    }
    // 4) hiss of coolant/oil steam
    if (F.variant === 'coolant' && t < 3.2) {
      if ((this.coef & 31) === 4) F.hissBp.set('bp', 6500, 0.5, sr);
      o += F.hissBp.process(this.rnd()) * 0.35 * Math.exp(-t / 1.4) * smooth01(t / 0.05);
    }
    // 5) last metallic tinks, then silence
    for (const tk of F.tinks) {
      if (!tk.fired && t >= tk.t) { tk.fired = true; tk.env = 0.5; }
      if (tk.env > 1e-4) { tk.ph += TAU * tk.f * dt; o += Math.sin(tk.ph) * tk.env * 0.18; tk.env *= 1 - dt / 0.04; }
    }
    if (t > 6) F.t = 6; // keep active but silent; reset via repair / dead->false
    return o;
  }
}
