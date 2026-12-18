// Engine Lab — physics core (helper A). Plain ES module. See CONTRACT.md + PARTS_CONTRACT.md.
import { defaultParts, computeFx, slotsFor, getPart } from './parts.js';
const CLUTCH_J = 1.2e6; // slip energy (J) that wears out a 300 Nm clutch; scales with the clutch's torque rating
// Units: rpm, Nm, kW, PS ("powerHp" is metric hp / л.с.), bar gauge, °C, km/h.

export const FUEL_INFO = {
  '98':    { nameRu: 'АИ-98',     nameEn: '98 RON',   octane: 98,  power: 1.000, stoich: 14.7, density: 0.745, cool: 0,   egt: 0,    lambdaWot: 0.82, lhv: 43.0 },
  '105':   { nameRu: 'Гоночный 105', nameEn: '105 race', octane: 105, power: 1.015, stoich: 14.5, density: 0.750, cool: 0,   egt: -10,  lambdaWot: 0.82, lhv: 43.5 },
  'E85':   { nameRu: 'E85',       nameEn: 'E85',      octane: 108, power: 1.050, stoich: 9.8,  density: 0.785, cool: -25, egt: -50,  lambdaWot: 0.80, lhv: 29.2 },
  'LPG':   { nameRu: 'Газ (LPG)', nameEn: 'LPG',      octane: 108, power: 0.910, stoich: 15.6, density: 0.540, cool: 10,  egt: 35,   lambdaWot: 0.86, lhv: 46.0, separateInjectors: true },
  'METH':  { nameRu: 'Метанол',   nameEn: 'Methanol', octane: 112, power: 1.080, stoich: 6.45, density: 0.792, cool: -45, egt: -110, lambdaWot: 0.75, lhv: 19.9 },
  'DIESEL':{ nameRu: 'Дизель',    nameEn: 'Diesel',   octane: 0,   power: 1.000, stoich: 14.5, density: 0.835, cool: 0,   egt: 0,    lambdaWot: 1.3,  lhv: 42.8 },
};

const G = 9.81, AIR_RHO = 1.2, AMBIENT = 20, DRIVER_KG = 75, SUB_DT = 0.0005, DYNO_MASS = 420; // dyno roller inertia equivalent (kg); tuned so a WOT pull takes ~6-8 s
const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const RPM2W = Math.PI / 30;
const NO_INPUT = Object.freeze({});
const NUM_INPUTS = ['throttle', 'brake', 'clutch', 'boostTarget', 'ignitionOffsetDeg'];
function interp(tab, x) {
  if (x <= tab[0][0]) return tab[0][1] * clamp(x / tab[0][0], 0, 1);
  for (let i = 1; i < tab.length; i++) if (x <= tab[i][0]) {
    const [x0, y0] = tab[i - 1], [x1, y1] = tab[i];
    return y0 + (y1 - y0) * (x - x0) / (x1 - x0);
  }
  const n = tab.length, [x0, y0] = tab[n - 2], [x1, y1] = tab[n - 1];
  return Math.max(0, y1 + (y1 - y0) / (x1 - x0) * (x - x1));
}
const ord = n => n; // cylinder numbers are 1-based in texts

export class Sim {
  constructor(def) { this.setEngine(def); }

  setEngine(def) {
    this.def = def;
    const d = def;
    this.nCyl = d.cylinders;
    this.dispL = d.displacementCc / 1000;
    this.peakNm = Math.max(...d.torqueCurve.map(p => p[1]));
    this.peakKw = Math.max(...d.torqueCurve.map(([r, t]) => t * r * RPM2W / 1000));
    // firing angles: cylinder firingOrder[k] fires at k*720/n
    this.fireAngle = new Array(this.nCyl).fill(0);
    d.firingOrder.forEach((c, k) => { this.fireAngle[c - 1] = k * 720 / this.nCyl; });
    // per-cylinder vulnerability (deterministic per engine + a touch of randomness per session)
    const weak = { cncd: 3, awt: 2, ake: 4, aj34s: 7 }[d.id] ?? this.nCyl - 1;
    this.vuln = Array.from({ length: this.nCyl }, (_, i) => (i === weak ? 1.25 : 1) * (0.85 + 0.3 * Math.random()));
    this.clutchMax = Math.max(1.35 * this.peakNm, 1.0 * this.peakNm + 60);
    this.mbtOffset = 3; // stock map is 3° short of MBT
    // injector capacity (petrol mass g/s) sized from stock peak-power fuel flow
    const pkRpm = d.torqueCurve.reduce((b, [r, t]) => (t * r > b[1] ? [r, t * r] : b), [0, 0])[0];
    this.injCap = this._airGs(pkRpm, 1 + this._stockBoostAt(pkRpm)) / (14.7 * 0.82) / d.stockInjectorDuty;
    this.parts = defaultParts(d.id); this.fx = computeFx(d, this.parts).fx;
    this.reset();
  }

  reset() {
    const d = this.def;
    this.w = d.idleRpm * RPM2W; this.ww = 0; this.v = 0; this.locked = false;
    this.boost = 0; this.idleI = 0.02; this.cut = false; this.retard = 0;
    this.shiftT = 0; this.shiftTo = 0; this.prevThrottle = 0; this.lcDumpT = 0; this.lcWas = false;
    this.accel = 0; this.gbStress = 0; this.mode = 'road'; this.wrongFuelT = 0; this.tinF = 0;
    this.lastFuel = null; this.pullActive = false; this.runT0 = null;
    this.running = true; this.cranking = false; this.crankT = 0; this.startLock = false;
    this.clutchE = 0; this.injDmg = 0; this.pumpDmg = 0; this.battV = 12.6; this.prevParts = null;
    this.cylCause = new Array(this.nCyl).fill('knock');
    this.state = {
      t: 0, rpm: d.idleRpm, crankAngleDeg: 0, throttle: 0, gear: 0, speedKmh: 0,
      torqueNm: 0, powerKw: 0, powerHp: 0, boostBar: 0, afr: 14.7, lambda: 1, injectorDuty: 0, fuelLph: 0,
      ignitionDeg: 0, knockRetardDeg: 0, knock: false, knockLevel: 0, slip: false, slipRatio: 0,
      coolantC: 88, oilC: 92, oilBar: 2.5, egtC: 350, egtGlow: 0, iatC: 30, smoke: 0,
      firingCyl: 0, cylPhaseDeg: new Array(this.nCyl).fill(0),
      damage: { cyl: new Array(this.nCyl).fill(0), bearings: 0, turbo: 0, gearbox: 0, headGasket: 0, pump: 0 },
      dead: false, failure: null, limiter: false, shifting: false, blowoff: false,
      dynoCurve: [], dynoPrevCurve: [], dynoPeak: null, massKg: d.body.massKg + DRIVER_KG,
      launchActive: false, zeroTo100: null, events: [], warnings: [],
      ignitionOn: true, running: true, cranking: false,
      parts: { ...this.parts }, partsFault: null, batteryV: 12.6, boostTargetEff: d.stockBoostBar,
      audio: { exhaustLoud: 1, intakeRoar: 1, turboWhistle: 1, bovLoud: 1 },
    };
    this.state.damage.parts = {}; for (const sl of slotsFor(d.id)) this.state.damage.parts[sl] = 0;
    this.setParts(this.parts, true);
  }

  repair() {
    const s = this.state, d = this.def;
    s.damage = { cyl: new Array(this.nCyl).fill(0), bearings: 0, turbo: 0, gearbox: 0, headGasket: 0, pump: 0 };
    s.dead = false; s.failure = null;
    this.w = d.idleRpm * RPM2W; this.ww = 0; this.v = 0; this.locked = false; this.boost = 0; this.retard = 0;
    this.shiftT = 0; s.gear = 0; s.coolantC = Math.min(s.coolantC, 90); s.oilC = Math.min(s.oilC, 95); s.egtC = 350;
    this.wrongFuelT = 0; this.gbStress = 0;
    this.running = true; this.cranking = false; s.running = true; s.cranking = false; this.startLock = false;
    this.clutchE = 0; this.injDmg = 0; this.pumpDmg = 0; this.battV = Math.max(this.battV, 12.6); s.batteryV = this.battV;
    s.damage.parts = {}; for (const sl of slotsFor(d.id)) s.damage.parts[sl] = 0;
    this.cylCause = new Array(this.nCyl).fill('knock');
  }

  // ---------- parts (навесное) ----------
  // map: { slotId: partId }. Unknown / non-fitting ids fall back to the stock part. Effects apply immediately.
  setParts(map, silent) {
    const s = this.state, d = this.def;
    const old = this.parts || {};
    const res = computeFx(d, map || {});
    this.parts = res.parts; this.fx = res.fx;
    s.parts = { ...res.parts };
    s.partsFault = res.fx.fault ? { ...res.fx.fault } : null;
    s.audio = { exhaustLoud: res.fx.exhaustLoud, intakeRoar: res.fx.intakeRoar, turboWhistle: res.fx.turboWhistle, bovLoud: res.fx.bovLoud };
    if (!silent) for (const slot of Object.keys(res.parts)) {
      if (old[slot] && old[slot] !== res.parts[slot]) this._partSwapped(slot);
    }
    if (res.fx.noAlt === false && this.battV < 11.8) this.battV = 11.8;
    return res.fallback;
  }
  _partSwapped(slot) { // fresh part → its wear is gone (a dead engine still needs repair())
    const s = this.state, dp = s.damage;
    if (slot === 'turbo' || slot === 'supercharger') dp.turbo = 0;
    if (slot === 'headGasket') dp.headGasket = 0;
    if (slot === 'clutch') this.clutchE = 0;
    if (slot === 'fuelPump') { this.pumpDmg = 0; if (!s.dead) dp.pump = 0; }
    if (slot === 'injectors') this.injDmg = 0;
    if (slot === 'oilPump' && !s.dead) dp.bearings = 0;
    if ((slot === 'pistons' || slot === 'rods') && !s.dead) for (let i = 0; i < this.nCyl; i++) { const rod = this.cylCause[i] === 'rod'; if ((slot === 'rods') === rod) dp.cyl[i] = 0; }
  }

  // ---------- engine helpers ----------
  _airGs(rpm, pr) { return this.dispL / 1000 * rpm / 120 * AIR_RHO * 0.92 * pr * 1000; }
  _boostAvail(rpm, spoolRel = 1, maxRel = 1, flowRel = 1) {
    const d = this.def;
    if (d.turbo) {
      const sp = d.turbo.spoolRpm * spoolRel;
      let a = d.turbo.maxBoostBar * maxRel * 1.3 * smooth(sp * 0.45, sp * 1.02, rpm);
      const hi = Math.max(0, (rpm - 0.75 * flowRel * d.redlineRpm) / (0.35 * d.redlineRpm));
      return a * (1 - 0.22 * hi * hi);
    }
    return 0;
  }
  _scFrac(rpm, fullRel = 1) { const sc = this.def.supercharger; return clamp(0.2 + 0.8 * Math.pow(rpm / (sc.fullBoostRpm * fullRel), 0.9), 0, 1.04); }
  _stockBoostAt(rpm) {
    const d = this.def;
    if (d.turbo) return Math.min(d.stockBoostBar, this._boostAvail(rpm));
    if (d.supercharger) return d.stockBoostBar * this._scFrac(rpm);
    return 0;
  }
  _fmepBar(rpm) {
    const sp = 2 * this.def.strokeMm / 1000 * rpm / 60;
    return 0.55 + 0.09 * sp + 0.0009 * sp * sp + (this.def.isDiesel ? 0.35 : 0);
  }
  _frictionNm(rpm) { return this._fmepBar(rpm) * 1e5 * this.dispL / 1000 / (4 * Math.PI); }
  _airFactor(th) { return 0.03 + 0.97 * (1 - Math.pow(1 - th, 2.2)); }

  // Replace non-finite / non-numeric input values so a bad UI value can never poison the state with NaN.
  _sanitize(inp) {
    let bad = false;
    for (const k of NUM_INPUTS) { const v = inp[k]; if (v != null && (typeof v !== 'number' || !Number.isFinite(v))) { bad = true; break; } }
    if (inp.mode != null && inp.mode !== 'dyno' && inp.mode !== 'road') bad = true;
    if (!bad) return inp;
    const o = { ...inp };
    for (const k of NUM_INPUTS) if (o[k] != null) { const v = Number(o[k]); o[k] = Number.isFinite(v) ? v : (k === 'boostTarget' ? undefined : 0); if (o[k] === undefined) delete o[k]; }
    if (o.mode != null && o.mode !== 'dyno' && o.mode !== 'road') delete o.mode;
    return o;
  }

  // ---------- main step ----------
  step(dt, inp) {
    const s = this.state;
    if (!inp || typeof inp !== 'object') inp = NO_INPUT;
    inp = this._sanitize(inp);
    dt = clamp(Number(dt) || 0, 0, 0.1);
    const n = Math.max(1, Math.ceil(dt / SUB_DT));
    const h = dt / n;
    // edges & mode once per call
    if (inp.mode && inp.mode !== this.mode) { this.mode = inp.mode; this.v = 0; this.ww = 0; this.locked = false; s.gear = 0; this.shiftT = 0; }
    if (inp.gearUp) this._requestShift(s.gear + 1, inp);
    if (inp.gearDown) this._requestShift(s.gear - 1, inp);
    if (inp.fuel !== this.lastFuel) { this.lastFuel = inp.fuel; this.startLock = false; } // refuelled: let the starter try again
    s.blowoff = false;
    for (let i = 0; i < n; i++) this._sub(h, inp);
    this._partsState();
    this._warnings();
    if (s.events.length > 60) s.events.splice(0, s.events.length - 60);
  }

  _requestShift(g, inp) {
    const s = this.state;
    g = clamp(g, 0, this.def.gearbox.ratios.length);
    if (this.shiftT > 0) { // extra press during a shift: skip a gear
      const dir = Math.sign(g - s.gear); if (dir) this.shiftTo = clamp(this.shiftTo + dir, 0, this.def.gearbox.ratios.length); return;
    }
    if (g === s.gear) return;
    this.shiftFrom = s.gear; this.shiftTo = g; this.shiftT = this.def.gearbox.shiftTimeMs / 1000;
    s.shifting = true; this.locked = false;
    s.events.push('shift');
  }

  _ev(name) { this.state.events.push(name); }

  _sub(h, inp) {
    const s = this.state, d = this.def, lim = d.limits, fx = this.fx;
    const maxEgt = lim.maxEgtC + fx.egtAdd;
    const dyno = this.mode === 'dyno';
    const fuelKey = inp.fuel && FUEL_INFO[inp.fuel] ? inp.fuel : (d.isDiesel ? 'DIESEL' : '98');
    this.noStartFuel = !d.isDiesel && fuelKey === 'DIESEL'; // petrol engine will not fire on diesel: the starter just turns it
    const fuel = FUEL_INFO[fuelKey];
    const wrongFuel = d.isDiesel ? fuelKey !== 'DIESEL' : fuelKey === 'DIESEL';
    let throttle = clamp(inp.throttle || 0, 0, 1);
    const brake = clamp(inp.brake || 0, 0, 1);
    const userClutch = clamp(inp.clutch || 0, 0, 1);
    const boostTarget = (inp.boostTarget == null ? d.stockBoostBar : Math.max(0, inp.boostTarget)) + (d.supercharger ? 0 : fx.ecuBoost);
    s.boostTargetEff = boostTarget;
    const ignOff = (inp.ignitionOffsetDeg || 0) + fx.ecuTiming;
    const battOk = this.battV > 9.2;
    const ignOn = !(inp.engineOff === true || inp.ignition === false) && !fx.fault && battOk;
    if (!ignOn) { this.running = false; this.cranking = false; }
    else if (!this.running && !this.cranking && !s.dead && !this.startLock && !this.noStartFuel) { this.cranking = true; this.crankT = 0; this._ev('start'); }
    if (!s.ignitionOn) this.startLock = false; // ignition cycled: the starter may try again
    s.ignitionOn = !(inp.engineOff === true || inp.ignition === false); s.running = this.running; s.cranking = this.cranking;
    // battery: alternator charges while running; without it the battery drains (~4 min) and the engine dies
    if (this.running) { if (fx.noAlt) this.battV -= h / 75; else this.battV += (14.1 - this.battV) * clamp(h / 20, 0, 1); }
    else if (this.cranking) this.battV -= h * 0.35;
    else if (!fx.noAlt && this.battV < 12.6) this.battV += h / 400;
    this.battV = clamp(this.battV, 8, 14.6); s.batteryV = this.battV;
    if (this.running && !battOk) { this.running = false; this.cranking = false; this._ev('stall'); }
    s.t += h;
    let rpm = this.w / RPM2W;
    const r = d.tyre.radiusM;
    const mass = dyno ? (d.dynoInertiaKg || DYNO_MASS) : d.body.massKg + DRIVER_KG;
    s.massKg = d.body.massKg + DRIVER_KG;

    // ---------- auto shift ----------
    if (this.shiftT <= 0 && !s.dead) {
      if (inp.autoShift) {
        if (dyno) {
          if (s.gear === 0 && throttle > 0.05) {
            let best = 1, bd = 9; d.gearbox.ratios.forEach((q, i) => { if (Math.abs(q - 1) < bd) { bd = Math.abs(q - 1); best = i + 1; } });
            this._requestShift(best, inp);
          }
        } else if (s.gear === 0) { if (throttle > 0.05 && !(inp.launchControl && brake > 0.2)) this._requestShift(1, inp); }
        else {
          const R = d.gearbox.ratios;
          const up = d.idleRpm + (d.redlineRpm * (d.isDiesel ? 1.0 : 0.985) - d.idleRpm) * clamp(0.25 + 0.8 * Math.pow(throttle, 1.6), 0.25, 1);
          const wheelRpm = this.ww / RPM2W * R[s.gear - 1] * d.gearbox.finalDrive;
          if (s.gear < this.def.gearbox.ratios.length && wheelRpm > up && this.locked) this._requestShift(s.gear + 1, inp);
          else if (s.gear > 1) {
            const down = Math.max(d.idleRpm * 1.5, up * R[s.gear - 1] / R[s.gear - 2] - 500);
            const newRpm = wheelRpm * R[s.gear - 2] / R[s.gear - 1];
            if (wheelRpm < down && newRpm < d.redlineRpm * 0.92) this._requestShift(s.gear - 1, inp);
          }
        }
      }
    }
    // shift timer
    let shifting = false;
    if (this.shiftT > 0) {
      this.shiftT -= h; shifting = true;
      if (this.shiftT <= 0) {
        s.gear = this.shiftTo; shifting = false; this.locked = false;
        // high-speed downshift into 1st: the gearbox can't survive the forced overrev
        if (s.gear === 1 && this.shiftFrom > 1 && !s.dead) {
          const newRpm = this.ww / RPM2W * d.gearbox.ratios[0] * d.gearbox.finalDrive;
          if (newRpm > d.revLimitHard * 0.97) this._fail('gearbox_destroyed', null, { gear: 1, rpm: newRpm });
        }
      }
    }
    s.shifting = shifting;
    const nls = shifting && inp.noLiftShift && throttle > 0.8;
    if (shifting && !nls) throttle = 0; // lift during shift

    // ---------- launch control ----------
    const speedMs = Math.abs(this.v);
    const lcCond = inp.launchControl && speedMs < 1.0 && throttle > 0.8 && (brake > 0.2 || userClutch > 0.5) && !s.dead;
    if (this.lcWas && !lcCond && throttle > 0.8) { this.lcDumpT = 0.8; }
    this.lcWas = !!lcCond; s.launchActive = !!lcCond;
    if (this.lcDumpT > 0) this.lcDumpT -= h;

    // ---------- turbo / supercharger ----------
    const prevBoost = this.boost;
    let target = 0;
    const thBoost = smooth(0.4, 0.95, throttle);
    if (d.turbo) {
      const avail = this._boostAvail(rpm, fx.turboSpoolRel, fx.turboMaxRel, fx.flowRel);
      const cap = Math.min(boostTarget, d.turbo.maxBoostBar * fx.turboMaxRel * 1.3);
      target = Math.min(cap, avail) * thBoost;
      if (lcCond) target = Math.max(target, Math.min(cap, d.stockBoostBar * 0.75));
      if (nls) target = Math.max(target, this.boost);
      const up = target > this.boost;
      const tau = up ? d.turbo.inertia * fx.turboInertiaRel * Math.pow(2200 / Math.max(rpm, 700), 1.1) / (0.35 + 0.65 * throttle) : (d.isDiesel ? 0.9 : throttle < 0.3 ? 0.12 : 0.35);
      this.boost += (target - this.boost) * clamp(h / tau, 0, 1);
      if (!d.isDiesel && this.prevThrottle > 0.55 && throttle < 0.25 && prevBoost > 0.35 && !nls) { s.blowoff = true; this._ev('blowoff'); }
    } else if (d.supercharger) {
      const pulley = boostTarget / d.stockBoostBar;
      target = (d.stockBoostBar * pulley * fx.scBoostMul + fx.ecuBoost) * this._scFrac(rpm, fx.scFullRel) * thBoost; // ECU stage tunes the bypass valve: a little extra boost // bypass valve open at part throttle
      this.boost += (target - this.boost) * clamp(h / 0.06, 0, 1);
    }
    this.prevThrottle = throttle;
    const boost = Math.max(this.boost, 0);
    s.boostBar = Math.max(this.boost, d.isDiesel ? 0 : -0.7 * (1 - this._airFactor(throttle)));

    // ---------- idle control ----------
    if (!s.dead && this.running) {
      const idleT = d.idleRpm + fx.idleAdd;
      const err = (idleT - rpm) / idleT;
      if (throttle < 0.08) this.idleI = clamp(this.idleI + err * 0.6 * h, 0, 0.15);
      const idleCmd = clamp(this.idleI + err * 1.5, 0, 0.3);
      throttle = Math.max(throttle, idleCmd);
    }

    // ---------- combustion ----------
    const prStock = 1 + this._stockBoostAt(rpm);
    const fric = this._frictionNm(rpm);
    const curveNm = interp(d.torqueCurve, rpm);
    const grossUnit = (curveNm + fric) / prStock; // gross torque per unit pressure ratio
    let gross = 0, lambda = 1, duty = 0, fuelGs = 0, ignDeg = 0, knockLvl = 0, knock = false, smoke = 0, egtT = 350;
    let pumping = 0;
    const loadRpm = rpm / d.redlineRpm;
    const misfireCut = (lcCond && rpm > d.launchRpm) ;
    // rev limiter with hysteresis
    const limRpm = d.isDiesel ? 1e9 : d.limiterRpm + fx.ecuLimiter;
    if (rpm > limRpm) { if (!this.cut) this._ev('limiter'); this.cut = true; }
    else if (rpm < limRpm - 120) this.cut = false;
    s.limiter = this.cut || (d.isDiesel && rpm > d.redlineRpm + 50);
    const pr = (d.isDiesel ? 1 : this._airFactor(throttle)) * (1 + boost);
    const icDrop = fx.iatDrop * clamp(0.3 + boost / 0.8, 0, 1); // intercooler effect only matters when there is boost
    const iat = AMBIENT + 10 + 26 * boost + fuel.cool * clamp(throttle, 0, 1) - icDrop;
    s.iatC += (iat - s.iatC) * clamp(h / 2, 0, 1);
    // volumetric-efficiency multiplier from intake/exhaust/cam/intercooler parts (1.0 for the stock set)
    const xr = clamp(rpm / d.redlineRpm, 0, 1.2);
    const veMul = clamp(1 + fx.ve + fx.veHigh * xr * xr - 0.12 * fx.bp * clamp(pr / (1 + d.stockBoostBar), 0, 1.6) * (0.4 + 0.6 * xr) + 0.002 * icDrop, 0.5, 1.7);
    const air = this._airGs(rpm, pr) * veMul;
    let load = clamp(pr / (1 + d.stockBoostBar), 0, 2);

    if (s.dead) {
      gross = 0; lambda = 1; this.retard = 0; egtT = 120;
    } else if (!d.isDiesel) {
      // ignition
      const map = interp(d.ignitionMap, rpm);
      const partAdv = 12 * (1 - clamp(load, 0, 1));
      // knock: octane need
      let need = d.knockBaseOctane
        + 10 * (pr - prStock)                     // boost above stock map
        + 0.9 * ignOff                            // timing added
        + 0.07 * (s.iatC - (AMBIENT + 10 + 26 * d.stockBoostBar))
        + 0.12 * Math.max(0, s.coolantC - 95) + 0.05 * Math.max(0, s.oilC - 110)
        + 2.5 * (1 - loadRpm) * clamp(load, 0, 1.5);
      // lambda (fuel delivery)
      const lt = lerp(1.0, fuel.lambdaWot + fx.ecuLam, smooth(0.85, 1.6, pr));
      const wantGs = air / (fuel.stoich * lt);
      const injBase = this.injCap * Math.min(fx.injScale, fx.pumpScale * 1.25);
      const injCap = fuel.separateInjectors ? injBase * 14.7 / fuel.stoich * 1.25 : injBase;
      if (wantGs / injCap > 1.02 && load > 0.8) { // out of injector / pump capacity: components run hot and wear (lean mixture is the real danger)
        if (fx.pumpScale * 1.25 < fx.injScale) this.pumpDmg = Math.min(1, this.pumpDmg + 0.008 * h); else this.injDmg = Math.min(1, this.injDmg + 0.006 * h);
      }
      duty = wantGs / injCap;
      fuelGs = Math.min(wantGs, injCap);
      lambda = air / (fuel.stoich * Math.max(fuelGs, 1e-6));
      if (wrongFuel) { lambda = 1.0; }
      need += 12 * Math.max(0, lambda - lt) * clamp(load, 0, 1.5);
      need -= 18 * (1 - smooth(0.5, 0.95, load)); // part load: no knock
      const raw = need - fuel.octane;
      const rt = raw > 0 ? clamp(raw / 0.9 + 1, 0, 12) : 0;
      this.retard += (rt > this.retard ? 25 : -3) * h;
      this.retard = clamp(this.retard, 0, Math.max(rt, this.retard > rt ? 0 : rt));
      if (rt > this.retard - 0.01 && raw > 0) this.retard = Math.min(this.retard, 12);
      const residual = raw - 0.9 * this.retard;
      knock = raw > 0.2; knockLvl = clamp(raw / 6, 0, 1);
      ignDeg = map + partAdv + ignOff - this.retard;
      const dev = (ignOff - this.retard) - this.mbtOffset;
      const fIgn = clamp(1 - 0.0012 * dev * dev, 0.45, 1.02) / (1 - 0.0012 * this.mbtOffset * this.mbtOffset);
      const fLam = clamp(1 - 0.6 * (lambda - 0.88) * (lambda - 0.88), 0.3, 1) / (1 - 0.6 * (lt - 0.88) * (lt - 0.88));
      gross = grossUnit * pr * veMul * fuel.power * fIgn * fLam;
      if (wrongFuel) {
        gross *= 0.08; smoke = 1; this.wrongFuelT += h;
        // diesel in a petrol engine: it coughs, misfires and stalls; it will not restart until petrol is back
        if (this.running && (rpm < d.idleRpm * 0.6 || this.wrongFuelT > 2.5)) { this.running = false; this.cranking = false; this._ev('stall'); }
      } else this.wrongFuelT = 0;
      // knock damage
      if (residual > 0 && load > 0.5) {
        const rate = lim.knockDamageRate * Math.pow(residual, 1.7) * load * (0.5 + loadRpm);
        this._cylDamage(rate * h, residual > 6 * fx.pistonStr ? 'holed' : 'knock');
      }
      // EGT target
      egtT = 330 + 540 * clamp(load, 0, 1.6) * (0.5 + 0.5 * loadRpm) + 14 * this.retard + 10 * Math.max(0, -ignOff)
        + 1600 * Math.max(0, lambda - lt) * clamp(load, 0, 1.5) + fuel.egt * clamp(load, 0, 1) + 120 * fx.bp * clamp(load, 0, 1.4);
      if (misfireCut || nls) egtT += 150; else if (this.cut && throttle > 0.5) egtT += 40;
      // lean → melted piston
      if (lambda > 0.95 && load > 0.8 && pr > 1.4) this._cylDamage(0.5 * Math.pow((lambda - 0.95) * 10, 1.5) * load * h, 'lean');
    } else {
      // ---------- diesel ----------
      const map = interp(d.injectionTimingMap || d.ignitionMap, rpm);
      ignDeg = map + ignOff;
      const fuelScale = 1 + 0.8 * (boostTarget / d.stockBoostBar - 1);
      const airRel = (1 + boost) / prStock * veMul;
      // idle fuelling does not depend on the boost/fuel target: a low target must not stall the engine at idle
      const idleQ = throttle * clamp(d.idleRpm / Math.max(rpm, d.idleRpm * 0.5), 0.6, 1.6);
      let q = throttle * fuelScale;
      if (throttle < 0.3 && fuelScale < 1) q = Math.max(q, idleQ * (throttle / 0.3) + throttle * fuelScale * (1 - throttle / 0.3)); // fuel quantity relative to stock full load
      const smokeLim = airRel * fuelScale * 1.04;
      q = Math.min(q, smokeLim, 1.5 * Math.min(fx.injScale, fx.pumpScale)); // injector nozzles / VP44 limit the fuel quantity
      if (rpm > d.redlineRpm) q *= clamp((d.limiterRpm - rpm) / (d.limiterRpm - d.redlineRpm), 0, 1); // governor
      lambda = 1.3 * airRel / Math.max(q, 0.02) ;
      lambda = Math.min(lambda, 8);
      const fLam = lambda < 1.3 ? 1 - 0.5 * Math.pow(1.3 - lambda, 1.5) : 1;
      const fTim = clamp(1 - 0.002 * (ignOff - 2) * (ignOff - 2), 0.5, 1.02) / (1 - 0.002 * 4);
      gross = (curveNm + fric) * q * fLam * fTim;
      fuelGs = air / (14.5 * lambda);
      duty = q * d.stockInjectorDuty;
      smoke = clamp((1.25 - lambda) / 0.35, 0, 1) * clamp(q, 0, 1);
      load = q;
      // diesel knock = excessive advance / cylinder pressure
      const dk = Math.max(0, ignOff - 3) / 7 + Math.max(0, q - 1.25) * 1.5;
      knockLvl = clamp(dk * clamp(q, 0, 1.5), 0, 1); knock = knockLvl > 0.15;
      if (knockLvl > 0.3 && q > 0.7) this._cylDamage(lim.knockDamageRate * 3 * Math.pow(knockLvl, 2) * q * h, 'dknock');
      egtT = 180 + 470 * q * Math.pow(1.3 / Math.max(lambda, 0.6), 0.9) * (0.75 + 0.25 * loadRpm) - 14 * (ignOff) + 120 * fx.bp * clamp(q, 0, 1.4);
      if (misfireCut) egtT += 100;
      if (wrongFuel) {
        this.wrongFuelT += h; gross *= 0.6; smoke = 0.6;
        s.damage.pump = Math.min(1, s.damage.pump + 0.04 * h * (1 + rpm / 2000));
        if (s.damage.pump >= 1) this._fail('vp44_pump', null);
      }
    }
    // ignition off / cranking
    if (!this.running) {
      if (this.cranking) {
        this.crankT += h;
        const need = d.isDiesel ? 1.1 : 0.55;
        if (this.crankT >= need && rpm > d.idleRpm * 0.6 && !(wrongFuel && !d.isDiesel)) { this.running = true; this.cranking = false; }
        else if (this.crankT > 6) { this.cranking = false; this.startLock = true; } // gave up: no endless starter loop that flattens the battery
      }
      if (!this.running) {
        gross = 0; this.retard = 0; knock = false; knockLvl = 0; fuelGs = 0; duty = 0;
        if (!this.cranking) egtT = Math.min(egtT, 150);
      }
    }
    this.retard = clamp(this.retard, 0, 12);
    if (fx.sparkLimit != null && !d.isDiesel && boost > fx.sparkLimit && this.running) { // weak coils quit at high boost
      gross *= clamp(1 - 1.6 * (boost - fx.sparkLimit), 0.5, 1); if (Math.random() < h * 40) this._ev('backfire');
      knock = true; knockLvl = Math.max(knockLvl, 0.4);
    }
    if (this.cut || misfireCut) {
      gross = 0;
      if (misfireCut && Math.random() < h * 8) this._ev('backfire');
    }
    if (nls) { gross = 0; if (Math.random() < h * 10) this._ev('backfire'); }
    // overrun backfire on lift at high rpm
    if (!d.isDiesel && throttle < 0.1 && rpm > d.redlineRpm * 0.7 && Math.random() < h * 1.5) this._ev('backfire');
    // damage → power loss / misfire
    const dc = s.damage.cyl;
    let fDmg = 1; for (let i = 0; i < this.nCyl; i++) fDmg -= 0.5 * dc[i] * dc[i] / this.nCyl;
    const grossRaw = gross; // rods see the combustion load even when damaged cylinders make less torque
    gross *= fDmg;
    if (!d.isDiesel && !s.dead) pumping = (1 - this._airFactor(throttle)) * 0.8 * 1e5 * this.dispL / 1000 / (4 * Math.PI);
    if (d.isDiesel && throttle < 0.05) pumping = 0.15 * 1e5 * this.dispL / 1000 / (4 * Math.PI);
    let Te = gross - fric - pumping - (this.running ? fx.parasiticKw * 1000 / Math.max(this.w, 150) : 0);
    if (s.dead) Te = -(fric + 15) * 3;
    else if (!this.running) {
      Te = -(fric + pumping + (d.isDiesel ? 25 : 8));
      if (this.cranking && rpm < d.idleRpm * 0.95) Te += d.crankInertia * 90 + fric + 30;
      if (rpm < 1 && !this.locked && !this.cranking) { Te = 0; this.w = 0; }
    }
    if (rpm < 1 && s.dead) Te = 0;

    // dyno: the roller brake is linked to the engine through the current gear; spin the roller up to
    // idle-equivalent speed once a gear is engaged so the clutch locks within a fraction of a second
    if (dyno && s.gear > 0 && !shifting && this.running && !s.dead) {
      const Rg = d.gearbox.ratios[s.gear - 1] * d.gearbox.finalDrive;
      const idleWheel = d.idleRpm * RPM2W * 0.92 / Rg;
      if (this.ww < idleWheel) { this.ww = idleWheel; this.v = Math.max(this.v, idleWheel * r); }
    }

    // ---------- driveline ----------
    const Je = d.crankInertia * fx.inertiaMul;
    const drive = d.body.drive;
    const nDriven = drive === 'AWD' ? 4 : 2;
    const Jw = 1.1 * nDriven + 0.6;
    const mEff = mass + (dyno ? 0 : (4 - nDriven) * 1.1 / (r * r));
    const gear = s.gear;
    const R = gear > 0 ? d.gearbox.ratios[gear - 1] * d.gearbox.finalDrive : 0;
    const eta = drive === 'AWD' ? 0.88 : 0.92;
    // clutch capacity
    // auto clutch / converter: bite point rises with throttle (driver "launch rpm" / TC stall speed)
    const stall = d.launchRpm * (d.gearbox.type === 'TC' ? 0.7 : 0.75);
    const bite = d.idleRpm * 0.9 + clamp(throttle, 0, 1) * (stall - d.idleRpm * 0.9);
    const dRpm = this.ww / RPM2W * R;
    let autoE = clamp((rpm - bite) / 700 + 0.08, 0.03, 1);
    if (dRpm > d.idleRpm * 1.15 && Math.abs(rpm - dRpm) < 400) autoE = 1;
    if (dyno && throttle > 0.3) autoE = 1; // dyno: clutch locks quickly
    if (lcCond) autoE = 0; if (this.lcDumpT > 0) autoE = 1;
    const wearC = clamp(this.clutchE / (CLUTCH_J * ((fx.clutchCap ?? this.clutchMax) / 300)), 0, 1);
    const capMax = (fx.clutchCap ?? this.clutchMax) * (1 - 0.5 * Math.max(0, wearC - 0.5));
    let cap = (gear > 0 && !shifting && !s.dead) ? capMax * (1 - userClutch) * autoE : 0;
    // engine off/cranking with the car (almost) stopped: clutch/converter slips so the crank can stop and the starter can turn it
    if (!this.running && Math.abs(this.ww) < 3) { cap = 0; this.locked = false; }
    // tyre
    const fz = mEff * G * (drive === 'AWD' ? 1 : drive === 'FWD' ? clamp(0.6 - 0.12 * this.accel / G, 0.4, 0.7) : clamp(0.48 + 0.12 * this.accel / G, 0.3, 0.7));
    const slipDen = Math.max(Math.abs(this.v), 3);
    const sr = (this.ww * r - this.v) / slipDen;
    const mu = d.tyre.mu * (dyno ? 1.1 : 1);
    const Ft = fz * mu * Math.sin(1.6 * Math.atan(10 * sr));
    // brakes
    const brakeShare = drive === 'AWD' ? 1 : drive === 'FWD' ? 0.7 : 0.35;
    const brakeF = brake * mEff * G * (dyno ? 0.6 : 1.05);
    const Tbw = brakeF * brakeShare * r;
    const Fbody = brakeF * (1 - brakeShare);
    let Tcl = 0;
    const wD = this.ww * R;
    if (cap <= 0) this.locked = false;
    if (this.locked) {
      const sgnW = Math.sign(this.ww) || 1;
      const Tb = Math.abs(this.ww) > 0.05 ? Tbw * sgnW : clamp(Te * R * eta - Ft * r, -Tbw, Tbw);
      const aw = (Te * R * eta - Ft * r - Tb) / (Jw + Je * R * R);
      Tcl = Te - Je * aw * R;
      if (Math.abs(Tcl) > cap) this.locked = false;
      else {
        this.ww += aw * h; this.w = this.ww * R;
        // a stalled/dead engine's drag cannot spin the crank backwards: the driveline stops instead
        if (this.w < 0) { this.w = 0; this.ww = 0; this.locked = false; if (this.v < 0) this.v = 0; }
      }
    }
    if (!this.locked) {
      const dw = this.w - wD;
      Tcl = cap > 0 ? cap * Math.sign(dw) * Math.min(1, Math.abs(dw) / 0.5) : 0;
      this.w += (Te - Tcl) / Je * h;
      if (cap > 0 && !dyno) this.clutchE += Math.abs(Tcl * dw) * h;
      if (this.w < 0) this.w = 0;
      let Tw = Tcl * R * eta - Ft * r;
      const sgnW = Math.sign(this.ww);
      if (Math.abs(this.ww) > 0.05) Tw -= Tbw * sgnW; else Tw -= clamp(Tw, -Tbw, Tbw);
      this.ww += Tw / Jw * h;
      const dw2 = this.w - this.ww * R;
      if (cap > 0 && (Math.abs(dw2) < 3.0 || Math.sign(dw2) !== Math.sign(dw) && dw !== 0)) {
        const aw = (Te * R * eta - Ft * r) / (Jw + Je * R * R);
        if (Math.abs(Te - Je * aw * R) < cap * 0.98) { this.locked = true; this.w = this.ww * R; }
      }
    }
    // body
    let Fres;
    // dyno: light roller drag during the pull; when the driver lifts off, the brake loads the roller so rpm falls back
    // within ~10 s and the next pull sweeps the full rev range (otherwise back-to-back pulls start near the limiter)
    if (dyno) Fres = 40 + 0.5 * this.v + (clamp(inp.throttle || 0, 0, 1) < 0.05 && this.shiftT <= 0 && !s.dead ? 2600 * clamp(Math.abs(this.v) / 3, 0, 1) : 0);
    else Fres = mEff * G * 0.012 * (1 + this.v / 60) + 0.5 * AIR_RHO * d.body.cd * d.body.frontalAreaM2 * this.v * this.v;
    const sv = Math.sign(this.v);
    let Fnet = Ft;
    if (Math.abs(this.v) > 0.05) Fnet -= (Fres + Fbody) * sv;
    else { const resist = Fres * 0 + Fbody + mEff * G * 0.012; Fnet = Math.abs(Ft) > resist ? Ft - resist * Math.sign(Ft) : 0; }
    const a = Fnet / mEff;
    this.v += a * h; if (this.v < 0 && brake > 0) this.v = Math.max(this.v, 0);
    if (this.v < -2) this.v = -2;
    this.accel += (a - this.accel) * clamp(h / 0.2, 0, 1);
    if (!this.locked && cap <= 0 && Math.abs(this.ww * r - this.v) < 0.02) this.ww = this.v / r;
    if (!this.running && !this.cranking && !this.locked && this.w < 4) this.w = 0;

    rpm = this.w / RPM2W;
    if (wearC >= 1 && !s.dead && gear > 0) this._fail('clutch_burnt', null, { gear });
    // ---------- gearbox stress ----------
    const tin = Math.abs(Tcl);
    this.tinF += (tin - this.tinF) * clamp(h / 0.12, 0, 1);
    if (this.tinF > d.gearbox.maxTorqueNm && !s.dead) {
      s.damage.gearbox += 0.8 * Math.pow((this.tinF / d.gearbox.maxTorqueNm - 1) * 10, 1.5) * h;
      if (s.damage.gearbox >= 1) this._fail('gearbox_overload', null, { gear: Math.max(1, gear) });
    }

    // ---------- mechanical overrev ----------
    if (!s.dead) {
      const hard = d.revLimitHard + fx.revAdd;
      const forced = gear > 0 ? Math.abs(this.ww) / RPM2W * R : 0; // where the driveline is dragging the crank
      if (rpm > hard * 1.18 || rpm > hard && forced > hard * 1.18) this._fail('rod_block', this._worstCyl(), { rpm: Math.max(rpm, forced) });
      else if (rpm > hard) this._fail('valves_bent', this._worstCyl(), { rpm });
      else if (rpm > hard * 0.94) this._cylDamage(4 * (rpm / (hard * 0.94) - 1) * 10 * h, 'float');
      // con-rod overload
      const rodLim = lim.maxRodTorqueNm * fx.rodStr;
      if (grossRaw > rodLim) this._cylDamage(0.6 * Math.pow((grossRaw / rodLim - 1) * 10, 1.5) * h, 'rod');
    }

    // ---------- outputs ----------
    const TeOut = (s.dead || !this.running) ? 0 : Te;
    s.rpm = rpm; s.throttle = clamp(inp.throttle || 0, 0, 1);
    s.torqueNm = TeOut; s.powerKw = TeOut * this.w / 1000; s.powerHp = s.powerKw * 1.35962;
    s.lambda = lambda; s.afr = lambda * fuel.stoich; s.injectorDuty = (s.dead || !this.running) ? 0 : clamp(duty, 0, 1.5);
    s.fuelLph = (s.dead || !this.running) ? 0 : fuelGs / 1000 / fuel.density * 3600;
    s.ignitionDeg = ignDeg; s.knockRetardDeg = d.isDiesel ? 0 : this.retard; s.knock = knock && !s.dead && this.running; s.knockLevel = (s.dead || !this.running) ? 0 : knockLvl;
    s.smoke += (smoke - s.smoke) * clamp(h / 0.3, 0, 1);
    s.slipRatio = sr; s.slip = Math.abs(sr) > 0.15 && (Math.abs(this.v) > 0.3 || Math.abs(this.ww * r) > 1);
    s.speedKmh = Math.abs(this.v) * 3.6;
    // 0-100 timer (road)
    if (!dyno) {
      if (s.speedKmh < 0.5 && throttle < 0.5) this.runT0 = null;
      if (this.runT0 == null && s.speedKmh < 0.5 && inp.throttle > 0.5 && !lcCond) this.runT0 = s.t;
      if (this.runT0 != null && s.speedKmh >= 100) { s.zeroTo100 = s.t - this.runT0; this.runT0 = null; }
    }

    // ---------- thermals ----------
    const grossKw = Math.max(0, gross) * this.w / 1000;
    const peak = this.peakKw;
    const airflow = dyno ? 0.7 : clamp(Math.abs(this.v) / 25, 0.15, 1);
    const kRad = peak / 72 * (0.35 + 0.65 * airflow) * clamp((s.coolantC - 80) / 10, 0.05, 1) * (1 - 0.5 * s.damage.headGasket) * fx.coolRel;
    const heatC = grossKw * (d.isDiesel ? 0.75 : 0.95) * (1 + 0.02 * this.retard) + 3;
    s.coolantC += (heatC - kRad * (s.coolantC - AMBIENT)) / (peak * 0.55) * h;
    const fricKw = (fric + pumping) * this.w / 1000;
    const kOC = 2.1 * peak / 165, kCooler = inp.oilCooler ? 0.25 * peak / 165 * (0.4 + 0.6 * airflow) * fx.oilCoolRel : 0;
    const heatO = 0.12 * grossKw + 0.6 * fricKw + 8 * s.damage.bearings * rpm / 3000;
    s.oilC += (heatO - kOC * (s.oilC - s.coolantC) - kCooler * (s.oilC - AMBIENT)) / (peak * 0.15) * h;
    const visc = clamp(1 - (s.oilC - 100) * 0.011, 0.2, 1.6);
    s.oilBar = s.dead && rpm < 50 ? 0 : (Math.min(lim.oilReliefBar, 0.6 + 1.1 * rpm / 1000) + fx.oilBarAdd * clamp(rpm / 900, 0, 1)) * visc * (1 - 0.6 * s.damage.bearings) * clamp(rpm / 300, 0, 1);
    s.egtC += (egtT - s.egtC) * clamp(h / 1.3, 0, 1);
    s.egtGlow = clamp((s.egtC - 420) / 580, 0, 1);

    if (!s.dead) {
      // oil starvation → bearings
      if (rpm > 2500 && s.oilBar < lim.minOilBarAtHigh) {
        s.damage.bearings += 0.25 * Math.pow((lim.minOilBarAtHigh - s.oilBar) * 3, 1.5) * (rpm / 5000) * h;
        if (s.damage.bearings >= 1) this._fail('bearing_spun', this._worstCyl(), { oilBar: s.oilBar, oilC: s.oilC });
      }
      // coolant overheat / overboost → head gasket
      if (s.coolantC > lim.maxCoolantC) s.damage.headGasket += 0.06 * Math.pow((s.coolantC - lim.maxCoolantC) / 5, 1.5) * h;
      const safeB = d.maxSafeBoostBar + fx.gasketAdd;
      const hgLim = 1 + safeB * 1.12;
      if (!d.isDiesel && pr > hgLim) s.damage.headGasket += 0.25 * Math.pow((pr - hgLim) * 8, 1.5) * h;
      if (d.isDiesel && boost > safeB * 1.12) s.damage.headGasket += 0.25 * Math.pow((boost - safeB * 1.12) * 8, 1.5) * h;
      if (s.damage.headGasket >= 1) this._fail('head_gasket', this._worstCyl(), { coolantC: s.coolantC });
      // turbo / supercharger
      const fi = d.turbo || d.supercharger;
      if (fi) {
        const fiMax = fi.maxBoostBar * (d.turbo ? fx.turboMaxRel : fx.scMaxRel);
        if (boost > fiMax) s.damage.turbo += 0.35 * Math.pow((boost / fiMax - 1) * 10, 2) * h;
        if (d.turbo && s.egtC > maxEgt) s.damage.turbo += 0.12 * Math.pow((s.egtC - maxEgt) / 40, 1.5) * h;
        if (s.damage.turbo >= 1) this._fail(d.turbo ? (boost > fiMax ? 'turbo_overspeed' : 'turbo_egt') : 'sc_fail', null, { boost, egt: s.egtC });
      }
      // EGT → pistons / valves
      if (s.egtC > maxEgt + (d.turbo ? 40 : 0)) this._cylDamage(0.15 * Math.pow((s.egtC - maxEgt) / 40, 1.5) * h, 'egt');
    }

    // ---------- crank & firing ----------
    s.crankAngleDeg = (s.crankAngleDeg + this.w / RPM2W * 6 * h) % 720;
    let best = 0, bp = 1e9;
    for (let i = 0; i < this.nCyl; i++) {
      const p = ((s.crankAngleDeg - this.fireAngle[i]) % 720 + 720) % 720;
      s.cylPhaseDeg[i] = p;
      if (p < bp) { bp = p; best = i; }
    }
    s.firingCyl = best;

    // ---------- dyno recording ----------
    if (dyno && !s.dead) {
      const wot = (inp.throttle || 0) > 0.95;
      if (wot && !this.pullActive && gear > 0) {
        this.pullActive = true;
        if (s.dynoCurve.length > 5) s.dynoPrevCurve = s.dynoCurve;
        s.dynoCurve = []; s.dynoPeak = null;
      }
      if (!wot) this.pullActive = false;
      if (this.pullActive && this.locked && !this.cut && !shifting && rpm > d.idleRpm + 200 && this.accel > -0.5) {
        const bin = Math.round(rpm / 50) * 50;
        const c = s.dynoCurve;
        const pt = { rpm: bin, hp: Math.max(0, s.powerHp), nm: Math.max(0, TeOut) };
        const last = c[c.length - 1];
        if (!last || bin > last.rpm) c.push(pt); else if (bin === last.rpm) c[c.length - 1] = pt;
        if (!s.dynoPeak) s.dynoPeak = { hp: 0, hpRpm: 0, nm: 0, nmRpm: 0 };
        if (pt.hp > s.dynoPeak.hp) { s.dynoPeak.hp = pt.hp; s.dynoPeak.hpRpm = bin; }
        if (pt.nm > s.dynoPeak.nm) { s.dynoPeak.nm = pt.nm; s.dynoPeak.nmRpm = bin; }
      }
    }
  }

  _warnings() {
    const s = this.state, d = this.def, L = d.limits, w = [];
    if (s.dead) { s.warnings = w; return; }
    const CAUSE = {
      knock: ['трещина перемычки поршневых колец, падает компрессия', 'cracked piston ring land, losing compression'],
      holed: ['поршень прогорает от детонации', 'piston being holed by detonation'],
      lean: ['бедная смесь плавит поршень', 'lean mixture melting the piston'],
      egt: [d.turbo || d.isDiesel ? 'перегрев поршня (EGT)' : 'прогорает выпускной клапан', d.turbo || d.isDiesel ? 'piston overheating (EGT)' : 'exhaust valve burning'],
      float: ['клапаны зависают, задевают поршень', 'valve float, valves kissing the piston'],
      rod: ['шатун перегружен, начинает гнуться', 'con rod overloaded, starting to bend'],
      dknock: ['жёсткое сгорание, трескается перемычка поршня', 'diesel knock cracking the ring land'],
    };
    s.damage.cyl.forEach((x, i) => {
      if (x < 0.3) return;
      const c = CAUSE[this.cylCause[i]] || CAUSE.knock;
      w.push({ id: 'cyl_' + (this.cylCause[i] || 'knock'), code: 'cyl_' + (this.cylCause[i] || 'knock'), level: x > 0.7 ? 'crit' : 'warn', cyl: i, textRu: 'Цилиндр ' + (i + 1) + ' — ' + c[0], textEn: 'Cylinder ' + (i + 1) + ' — ' + c[1] });
    });
    const part = (code, v, ru, en) => { if (v >= 0.3) w.push({ id: code, code, level: v > 0.7 ? 'crit' : 'warn', textRu: ru, textEn: en }); };
    part('dmg_bearings', s.damage.bearings, 'Шатунные вкладыши стучат — масляное голодание', 'Rod bearings knocking: oil starvation');
    part('dmg_turbo', s.damage.turbo, d.turbo ? 'Турбина воет и люфтит — скоро конец' : 'Нагнетатель скрежещет — роторы на пределе', d.turbo ? 'Turbo shaft play: it is about to go' : 'Supercharger grinding: rotors at the limit');
    part('dmg_gearbox', s.damage.gearbox, 'Коробка хрустит — зубья шестерён на пределе', 'Gearbox crunching: gear teeth at the limit');
    part('dmg_head_gasket', s.damage.headGasket, 'Прокладка ГБЦ сифонит — газы в антифризе', 'Head gasket weeping: gas in the coolant');
    part('dmg_clutch', s.damage.parts.clutch || 0, 'Сцепление буксует и горит', 'Clutch slipping and burning');
    if (this.fx.noAlt && s.batteryV < 11.8) w.push({ id: 'battery_low', code: 'battery_low', level: s.batteryV < 10.3 ? 'crit' : 'warn', textRu: 'Аккумулятор садится: ' + s.batteryV.toFixed(1) + ' В (нет генератора)', textEn: 'Battery draining: ' + s.batteryV.toFixed(1) + ' V (no alternator)' });
    if (s.partsFault) w.push({ id: 'parts_fault', code: 'parts_fault', level: 'crit', textRu: s.partsFault.textRu, textEn: s.partsFault.textEn });
    part('dmg_pump', s.damage.pump, 'ТНВД VP44 задирает — не то топливо!', 'VP44 pump scuffing: wrong fuel!');
    if (s.knock && s.knockLevel > 0.35) w.push({ id: 'knock', code: 'knock', level: 'warn', textRu: 'Детонация! ' + (d.isDiesel ? 'Слишком ранний впрыск' : 'ECU убрал ' + s.knockRetardDeg.toFixed(1) + '°'), textEn: 'Knock! ' + (d.isDiesel ? 'Injection too advanced' : 'ECU pulled ' + s.knockRetardDeg.toFixed(1) + '°') });
    const maxEgt = L.maxEgtC + this.fx.egtAdd;
    if (s.egtC > maxEgt - 40) w.push({ id: 'egt_high', code: 'egt_high', level: s.egtC > maxEgt ? 'crit' : 'warn', textRu: 'EGT ' + Math.round(s.egtC) + ' °C — выхлоп на пределе', textEn: 'EGT ' + Math.round(s.egtC) + ' °C: exhaust at the limit' });
    if (s.coolantC > L.maxCoolantC - 6) w.push({ id: 'coolant_hot', code: 'coolant_hot', level: s.coolantC > L.maxCoolantC ? 'crit' : 'warn', textRu: 'Перегрев: антифриз ' + Math.round(s.coolantC) + ' °C', textEn: 'Overheating: coolant ' + Math.round(s.coolantC) + ' °C' });
    if (s.rpm > 2500 && s.oilBar < L.minOilBarAtHigh + 0.4) w.push({ id: 'oil_low', code: 'oil_low', level: s.oilBar < L.minOilBarAtHigh ? 'crit' : 'warn', textRu: 'Низкое давление масла: ' + s.oilBar.toFixed(1) + ' бар', textEn: 'Low oil pressure: ' + s.oilBar.toFixed(1) + ' bar' });
    if (!d.isDiesel && s.injectorDuty > 0.98 && s.throttle > 0.8) w.push({ id: 'injectors_maxed', code: 'injectors_maxed', level: 'crit', textRu: 'Форсунки на 100% — смесь бедная (λ ' + s.lambda.toFixed(2) + ')', textEn: 'Injectors maxed — running lean (λ ' + s.lambda.toFixed(2) + ')' });
    const fi = d.turbo || d.supercharger;
    if (fi && s.boostBar > fi.maxBoostBar * (d.turbo ? this.fx.turboMaxRel : this.fx.scMaxRel)) w.push({ id: 'boost_overspeed', code: 'boost_overspeed', level: 'crit', textRu: (d.turbo ? 'Турбина' : 'Нагнетатель') + ' перекручена: ' + s.boostBar.toFixed(2) + ' бар', textEn: (d.turbo ? 'Turbo' : 'Supercharger') + ' overspeed: ' + s.boostBar.toFixed(2) + ' bar' });
    s.warnings = w;
  }

  // per-slot health (0 ok → 1 dead) for the Garage screen
  _partsState() {
    const s = this.state, d = this.def, dp = s.damage, P = dp.parts, fx = this.fx;
    let pist = 0, rod = 0, valve = 0;
    for (let i = 0; i < this.nCyl; i++) { const x = dp.cyl[i], c = this.cylCause[i]; if (c === 'rod') rod = Math.max(rod, x); else if (c === 'float') valve = Math.max(valve, x); else pist = Math.max(pist, x); }
    const set = (k, v) => { if (k in P) P[k] = v; };
    set('pistons', pist); set('rods', rod); set('camshafts', valve); set('turbo', dp.turbo); set('supercharger', dp.turbo); set('headGasket', dp.headGasket);
    set('clutch', clamp(this.clutchE / (CLUTCH_J * ((fx.clutchCap ?? this.clutchMax) / 300)), 0, 1)); set('oilPump', dp.bearings); set('injectors', this.injDmg);
    set('fuelPump', d.isDiesel ? dp.pump : this.pumpDmg);
    if (s.dead && s.failure && s.failure.code === 'clutch_burnt') P.clutch = 1;
  }

  _worstCyl() {
    const dc = this.state.damage.cyl; let b = 0;
    for (let i = 1; i < dc.length; i++) if (dc[i] * this.vuln[i] > dc[b] * this.vuln[b]) b = i;
    if (dc[b] === 0) { b = this.vuln.indexOf(Math.max(...this.vuln)); }
    return b;
  }

  _cylDamage(amount, cause) {
    const s = this.state; if (s.dead || amount <= 0) return;
    if (cause !== 'rod' && cause !== 'float') amount /= this.fx.pistonStr; // forged pistons shrug off knock / heat
    const dc = s.damage.cyl;
    for (let i = 0; i < this.nCyl; i++) {
      const add = amount * this.vuln[i] * (0.7 + 0.6 * Math.random());
      dc[i] = Math.min(1, dc[i] + add);
      if (add > amount * 0.3) this.cylCause[i] = cause;
      if (dc[i] >= 1) {
        const map = { knock: 'ring_land', holed: 'piston_holed', lean: 'piston_melt', egt: this.def.isDiesel ? 'piston_melt' : (this.def.turbo ? 'piston_melt' : 'exh_valve_burn'),
          float: 'valves_bent', rod: (s.rpm > this.def.redlineRpm * 0.75 ? 'rod_block' : 'rod_bent'), dknock: 'ring_land' };
        this._fail(map[cause] || 'ring_land', i, {});
        return;
      }
    }
  }

  _fail(code, cyl, info = {}) {
    const s = this.state; if (s.dead) return;
    const d = this.def;
    const n = cyl == null ? null : cyl + 1;
    if (cyl != null) s.damage.cyl[cyl] = 1;
    const T = FAILURE_TEXT[code] || FAILURE_TEXT.ring_land;
    const ctx = { n, n2: n == null ? null : (n < this.nCyl && d.cylBank[n] === d.cylBank[n - 1] ? n + 1 : n - 1), gear: info.gear,
      rpm: Math.round(info.rpm || s.rpm), egt: Math.round(s.egtC), boost: (info.boost ?? s.boostBar).toFixed(2), oilBar: s.oilBar.toFixed(1), oilC: Math.round(s.oilC), coolantC: Math.round(s.coolantC),
      lambda: s.lambda.toFixed(2), engine: d.code };
    s.failure = { code, cyl: cyl == null ? undefined : cyl, titleRu: T.ru(ctx), titleEn: T.en(ctx), detailRu: T.dru(ctx), detailEn: T.den(ctx) };
    if (code.startsWith('gearbox')) s.damage.gearbox = 1;
    if (code === 'bearing_spun') s.damage.bearings = 1;
    if (code === 'head_gasket') s.damage.headGasket = 1;
    if (code.startsWith('turbo') || code === 'sc_fail') s.damage.turbo = 1;
    if (code === 'vp44_pump') s.damage.pump = 1;
    s.dead = true; this.locked = false;
    if (code === 'gearbox_overload') { /* engine survives but car is undrivable */ }
    s.events.push('failure');
  }
}

const FAILURE_TEXT = {
  ring_land: { ru: c => 'Цилиндр ' + c.n + ': треснула межкольцевая перемычка', en: c => 'Cylinder ' + c.n + ' cracked ring land',
    dru: c => 'Затяжная детонация разрушила перемычку между кольцами поршня ' + c.n + '-го цилиндра. Компрессия ушла, картерные газы валят. Наддув был ' + c.boost + ' бар — топливу не хватило октана, ECU не успевал убирать угол.',
    den: c => 'Sustained detonation cracked the ring land on piston #' + c.n + '. Compression is gone and blow-by is pouring out. Boost was ' + c.boost + ' bar: not enough octane, and the ECU ran out of timing retard.' },
  piston_holed: { ru: c => 'Цилиндр ' + c.n + ': прогорел поршень (дыра)', en: c => 'Cylinder ' + c.n + ' holed piston',
    dru: c => 'Жёсткая детонация пробила дно поршня ' + c.n + '-го цилиндра. Масло в интеркулере, мотор на выброс.', den: c => 'Heavy detonation punched a hole through piston #' + c.n + '. Oil everywhere, engine is scrap.' },
  piston_melt: { ru: c => 'Цилиндр ' + c.n + ': оплавился поршень', en: c => 'Cylinder ' + c.n + ' melted piston',
    dru: c => 'Бедная смесь (λ ' + c.lambda + ') и EGT ' + c.egt + ' °C расплавили поршень ' + c.n + '-го цилиндра. Форсункам не хватило производительности или топливо слишком горячее.',
    den: c => 'Lean mixture (λ ' + c.lambda + ') and ' + c.egt + ' °C EGT melted piston #' + c.n + '. The injectors ran out of flow or the burn was too hot.' },
  exh_valve_burn: { ru: c => 'Цилиндр ' + c.n + ': прогорел выпускной клапан', en: c => 'Cylinder ' + c.n + ' burnt exhaust valve',
    dru: c => 'EGT ' + c.egt + ' °C держалась слишком долго — выпускной клапан ' + c.n + '-го цилиндра прогорел.', den: c => 'EGT of ' + c.egt + ' °C for too long burnt the exhaust valve on cylinder #' + c.n + '.' },
  valves_bent: { ru: c => 'Цилиндр ' + c.n + ': клапаны встретились с поршнем', en: c => 'Cylinder ' + c.n + ' bent valves',
    dru: c => 'Перекрут до ' + c.rpm + ' об/мин: клапаны зависли (valve float) и поршень ' + c.n + '-го цилиндра их погнул.', den: c => 'Over-rev to ' + c.rpm + ' rpm: valve float, and piston #' + c.n + ' bent the valves.' },
  rod_block: { ru: c => 'Блок пробит! Шатун ' + c.n + '-го цилиндра вылетел наружу', en: c => 'Block breached: cylinder ' + c.n + ' rod through the block',
    dru: c => 'На ' + c.rpm + ' об/мин шатун ' + c.n + '-го цилиндра оборвался и пробил стенку блока. Это кулак дружбы.', den: c => 'At ' + c.rpm + ' rpm the cylinder #' + c.n + ' con rod let go and punched through the block. Window in the block.' },
  rod_bent: { ru: c => 'Цилиндр ' + c.n + ': погнут шатун', en: c => 'Cylinder ' + c.n + ' bent con rod',
    dru: c => 'Крутящий момент выше предела стоковых шатунов. Шатун ' + c.n + '-го цилиндра сложился.', den: c => 'Torque beyond the stock rods\' limit. The cylinder #' + c.n + ' rod folded.' },
  bearing_spun: { ru: c => 'Провернуло вкладыш шатуна ' + c.n + '-го цилиндра', en: c => 'Cylinder ' + c.n + ' spun rod bearing',
    dru: c => 'Масло ' + c.oilC + ' °C, давление упало до ' + c.oilBar + ' бар на высоких оборотах. Вкладыш ' + c.n + '-го цилиндра провернуло, мотор заклинил.', den: c => 'Oil at ' + c.oilC + ' °C, pressure fell to ' + c.oilBar + ' bar at high rpm. The cylinder #' + c.n + ' rod bearing spun and the engine seized.' },
  head_gasket: { ru: c => 'Пробило прокладку ГБЦ между ' + c.n + '-м и ' + c.n2 + '-м цилиндрами', en: c => 'Head gasket blown between cylinders ' + c.n + ' and ' + c.n2,
    dru: c => 'Перегрев (антифриз ' + c.coolantC + ' °C) или избыточное давление в цилиндрах. Газы пошли в систему охлаждения.', den: c => 'Overheating (coolant ' + c.coolantC + ' °C) or excessive cylinder pressure. Combustion gas is in the cooling system.' },
  turbo_overspeed: { ru: c => 'Турбина разнесена: раскрутка выше предела', en: c => 'Turbo destroyed: compressor overspeed',
    dru: c => 'Наддув ' + c.boost + ' бар — выше возможностей турбины. Крыльчатку компрессора разорвало.', den: c => c.boost + ' bar of boost is past the turbo\'s limit. The compressor wheel exploded.' },
  turbo_egt: { ru: c => 'Турбина сгорела (EGT ' + c.egt + ' °C)', en: c => 'Turbo failed from EGT (' + c.egt + ' °C)',
    dru: c => 'Слишком горячие выхлопные газы: треснул корпус турбины и закоксовались подшипники вала.', den: c => 'Exhaust gas too hot: the turbine housing cracked and the shaft bearings coked.' },
  sc_fail: { ru: c => 'Нагнетатель Eaton: роторы задели корпус', en: c => 'Supercharger failed: rotors hit the case',
    dru: c => 'Слишком маленький шкив: нагнетатель крутился выше нормы, роторы задели корпус, ремень порван.', den: c => 'Pulley too small: the blower overspun, the rotors hit the case and the belt shredded.' },
  clutch_burnt: { ru: c => 'Сцепление сгорело — привод потерян', en: c => 'Clutch burnt out — drive lost',
    dru: c => 'Диски выгорели от буксования: момент мотора выше, чем держит сцепление. На ' + c.gear + '-й передаче машина больше не едет.', den: c => 'The friction discs burned off: engine torque exceeds what the clutch holds. The car will not pull in gear ' + c.gear + ' any more.' },
  gearbox_overload: { ru: c => 'Коробка разбита: срезаны зубья ' + c.gear + '-й передачи', en: c => 'Gearbox destroyed: gear ' + c.gear + ' teeth sheared',
    dru: c => 'Момент на входе выше допустимого для коробки. Шестерни ' + c.gear + '-й передачи не выдержали.', den: c => 'Input torque exceeded the gearbox rating. Gear ' + c.gear + ' gave up.' },
  gearbox_destroyed: { ru: c => 'Коробка уничтожена — привод потерян на всех передачах', en: c => 'Gearbox destroyed — drive lost in all gears',
    dru: c => 'Сброс в 1-ю на скорости: коробку провернуло до ' + c.rpm + ' об/мин мотора. Синхроны и шестерни в крошку.', den: c => 'Downshift into 1st at speed forced ' + c.rpm + ' engine rpm through the box. Synchros and gears are gravel.' },
  vp44_pump: { ru: c => 'ТНВД VP44 заклинил (не то топливо)', en: c => 'VP44 injection pump seized (wrong fuel)',
    dru: c => 'Бензин в дизеле: нет смазки, плунжеры VP44 задрало. Классика 2.5 TDI.', den: c => 'Petrol in a diesel: no lubrication, the VP44 plungers seized. A 2.5 TDI classic.' },
};
