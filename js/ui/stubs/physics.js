// TEMPORARY STUB (UI helper). Real physics lives in js/sim/physics.js.
function interp(tbl, x) {
  if (!tbl || !tbl.length) return 0;
  if (x <= tbl[0][0]) return tbl[0][1];
  for (let i = 1; i < tbl.length; i++) {
    if (x <= tbl[i][0]) { const a = tbl[i - 1], b = tbl[i]; return a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0]); }
  }
  return tbl[tbl.length - 1][1];
}
const OCT = { '98': 1.0, '105': 1.15, 'E85': 1.35, 'LPG': 1.2, 'METH': 1.5, 'DIESEL': 1.0 };
const STOICH = { '98': 14.7, '105': 14.7, 'E85': 9.8, 'LPG': 15.5, 'METH': 6.4, 'DIESEL': 14.5 };
export class Sim {
  constructor(def) { this.setEngine(def); }
  setEngine(def) { this.def = def; this.reset(); }
  reset() {
    const d = this.def;
    this.v = 0; this.peak = 0;
    this.state = {
      t: 0, rpm: d.idleRpm, crankAngleDeg: 0, throttle: 0, gear: 1, speedKmh: 0, torqueNm: 0, powerKw: 0, powerHp: 0,
      boostBar: 0, afr: 14.7, lambda: 1, injectorDuty: 0, fuelLph: 0, ignitionDeg: 10, knockRetardDeg: 0, knock: false, knockLevel: 0,
      slip: false, slipRatio: 0, coolantC: 88, oilC: 90, oilBar: 1.5, egtC: 350, egtGlow: 0, firingCyl: 0,
      cylPhaseDeg: new Array(d.cylinders).fill(0),
      damage: { cyl: new Array(d.cylinders).fill(0), bearings: 0, turbo: 0, gearbox: 0, headGasket: 0 },
      dead: false, failure: null, limiter: false, shifting: false, blowoff: false, dynoCurve: [], massKg: d.body.massKg, events: []
    };
    this.shiftT = 0;
  }
  repair() { const keepCurve = this.state.dynoCurve; this.reset(); this.state.dynoCurve = keepCurve; }
  fail(code, ru, en, dru, den, cyl) {
    const s = this.state; if (s.dead) return;
    s.dead = true; s.failure = { code, titleRu: ru, titleEn: en, detailRu: dru, detailEn: den, cyl };
    s.events.push('failure');
  }
  step(dt, inp) {
    const d = this.def, s = this.state; inp = inp || {};
    s.t += dt; s.blowoff = false;
    const nG = d.gearbox.ratios.length;
    if (inp.gearUp && s.gear < nG) { s.gear++; this.shiftT = d.gearbox.shiftTimeMs / 1000; s.events.push('shift'); }
    if (inp.gearDown && s.gear > 0) { s.gear--; this.shiftT = d.gearbox.shiftTimeMs / 1000; s.events.push('shift'); }
    this.shiftT = Math.max(0, this.shiftT - dt); s.shifting = this.shiftT > 0;
    let thr = s.dead ? 0 : (inp.throttle || 0);
    if (s.shifting && !inp.noLiftShift) thr = 0;
    s.throttle = thr;
    // boost
    let tgt = 0;
    if (d.turbo) { const spool = Math.min(1, Math.max(0, (s.rpm - d.turbo.spoolRpm * 0.6) / (d.turbo.spoolRpm * 0.8))); tgt = (inp.boostTarget != null ? inp.boostTarget : d.stockBoostBar) * spool * thr - 0.6 * (1 - thr) * (d.isDiesel ? 0 : 1); }
    else if (d.supercharger) tgt = d.stockBoostBar * Math.min(1, s.rpm / d.redlineRpm + 0.2) * thr - 0.5 * (1 - thr);
    else tgt = -0.7 * (1 - thr);
    const prevB = s.boostBar;
    s.boostBar += (tgt - s.boostBar) * Math.min(1, dt * (d.turbo ? 2.2 : 10));
    if (d.turbo && prevB > 0.4 && thr < 0.2 && tgt < 0) { if (!this.bo) { s.blowoff = true; s.events.push('blowoff'); this.bo = true; } } else if (thr > 0.5) this.bo = false;
    // torque
    const fuel = inp.fuel || d.fuels[0];
    const bm = (1 + Math.max(-0.7, s.boostBar)) / (1 + d.stockBoostBar);
    const ignBase = interp(d.ignitionMap || d.injectionTiming, s.rpm);
    const off = inp.ignitionOffsetDeg || 0;
    s.knockLevel = d.isDiesel ? 0 : Math.max(0, Math.min(1, (s.boostBar - d.maxSafeBoostBar * OCT[fuel]) * 1.5 + off * 0.06 * thr + (s.coolantC > 105 ? 0.2 : 0)));
    s.knock = s.knockLevel > 0.25;
    s.knockRetardDeg = s.knock ? Math.min(10, s.knockLevel * 12) : Math.max(0, s.knockRetardDeg - dt * 4);
    s.ignitionDeg = ignBase + off - s.knockRetardDeg;
    const ignMod = 1 + off * 0.012 - s.knockRetardDeg * 0.015;
    let tq = interp(d.torqueCurve, s.rpm) * bm * thr * ignMod;
    s.limiter = s.rpm > d.limiterRpm;
    if (s.limiter) { tq = 0; if (Math.random() < dt * 20) s.events.push('limiter'); }
    const fric = 15 + s.rpm * 0.006;
    const net = tq - fric * (s.rpm > d.idleRpm * 0.9 ? 1 : 0.2);
    // drivetrain
    const ratio = s.gear > 0 ? d.gearbox.ratios[s.gear - 1] * d.gearbox.finalDrive : 0;
    const r = d.tyre.radiusM, m = s.massKg = d.body.massKg;
    const Je = 0.18 + d.cylinders * 0.03;
    if (ratio === 0 || s.shifting) {
      s.rpm += (net / Je) * dt * 60 / (2 * Math.PI);
      if (s.rpm < d.idleRpm && !s.dead) s.rpm += (d.idleRpm - s.rpm) * dt * 5;
      const drag = inp.mode === 'dyno' ? 0 : (0.5 * 1.2 * d.body.cd * d.body.frontalAreaM2 * this.v * this.v + m * 9.81 * 0.012);
      const brakeF = (inp.brake || 0) * m * 9;
      this.v = Math.max(0, this.v - (drag + brakeF) / m * dt);
    } else {
      const meq = (inp.mode === 'dyno' ? m * 0.55 : m) + Je * ratio * ratio / (r * r);
      const F = net * ratio * 0.9 / r;
      const maxF = d.tyre.mu * m * 9.81 * (d.body.drive === 'AWD' ? 1 : 0.55);
      s.slip = inp.mode !== 'dyno' && F > maxF; s.slipRatio = s.slip ? Math.min(1, (F - maxF) / maxF) : 0;
      const Fe = Math.min(F, maxF);
      const drag = inp.mode === 'dyno' ? 0 : (0.5 * 1.2 * d.body.cd * d.body.frontalAreaM2 * this.v * this.v + m * 9.81 * 0.012);
      const brakeF = (inp.brake || 0) * m * 9;
      this.v = Math.max(0, this.v + (Fe - drag - brakeF * (this.v > 0 ? 1 : 0)) / meq * dt);
      let rr = this.v / r * ratio * 60 / (2 * Math.PI);
      if (rr < d.idleRpm * 1.2) { rr = Math.max(rr, d.idleRpm + thr * 1800 * (inp.launchControl && (inp.brake || 0) > 0.3 ? 1.6 : 1)); }
      if (s.slip) rr *= 1 + s.slipRatio * 0.4;
      s.rpm += (rr - s.rpm) * Math.min(1, dt * 30);
      if (inp.autoShift !== false) {
        if (s.rpm > d.redlineRpm - 150 && s.gear < nG && thr > 0.3) { s.gear++; this.shiftT = d.gearbox.shiftTimeMs / 1000; s.events.push('shift'); }
        else if (s.rpm < d.redlineRpm * 0.32 && s.gear > 1 && this.v > 2) { s.gear--; this.shiftT = d.gearbox.shiftTimeMs / 1000; s.events.push('shift'); }
      }
    }
    if (s.dead) s.rpm = Math.max(0, s.rpm - dt * 3000);
    s.rpm = Math.max(0, s.rpm);
    s.speedKmh = this.v * 3.6;
    s.torqueNm = Math.max(0, tq); s.powerKw = s.torqueNm * s.rpm / 9549; s.powerHp = s.powerKw * 1.341;
    s.crankAngleDeg = (s.crankAngleDeg + s.rpm / 60 * 360 * dt) % 720;
    const n = d.cylinders, seg = 720 / n;
    s.firingCyl = (d.firingOrder[Math.floor(s.crankAngleDeg / seg) % n] || 1) - 1;
    for (let k = 0; k < n; k++) s.cylPhaseDeg[d.firingOrder[k] - 1] = (s.crankAngleDeg - k * seg + 720) % 720;
    const st = STOICH[fuel] || 14.7;
    s.lambda = d.isDiesel ? Math.max(1.15, 4 - thr * 2.6) : (thr > 0.7 ? 0.82 : 1.0);
    s.afr = s.lambda * st;
    s.injectorDuty = Math.min(1, thr * (s.rpm / d.redlineRpm) * bm * 0.85 * (fuel === 'E85' ? 1.35 : fuel === 'METH' ? 1.8 : 1));
    s.fuelLph = 0.8 + s.powerKw * 0.27 * (14.7 / st) * (d.isDiesel ? 0.75 : 1);
    const load = thr * s.rpm / d.redlineRpm;
    const egtT = 380 + 620 * load + Math.max(0, s.boostBar) * 120 - off * 8 + (d.isDiesel ? 60 * thr : 0);
    s.egtC += (egtT - s.egtC) * dt * 0.8;
    s.egtGlow = Math.max(0, Math.min(1, (s.egtC - 450) / 500));
    const coolT = 88 + load * 14 + Math.max(0, s.boostBar) * 4;
    s.coolantC += (coolT - s.coolantC) * dt * 0.05;
    const oilT = 92 + load * (inp.oilCooler ? 18 : 40);
    s.oilC += (oilT - s.oilC) * dt * 0.04;
    s.oilBar = s.dead ? 0 : Math.min(5.5, 0.8 + s.rpm / 1500) * (s.oilC > 140 ? 0.6 : 1);
    // damage
    if (!s.dead) {
      if (s.knock) { const c = s.firingCyl; s.damage.cyl[c] = Math.min(1, s.damage.cyl[c] + dt * s.knockLevel * 0.35); if (s.damage.cyl[c] >= 1) this.fail('ringland', 'Цилиндр ' + (c + 1) + ': разрушена перемычка поршня', 'Cylinder ' + (c + 1) + ' cracked ring land', 'Длительная детонация на наддуве ' + s.boostBar.toFixed(2) + ' бар.', 'Sustained knock at ' + s.boostBar.toFixed(2) + ' bar boost.', c + 1); }
      if (s.rpm > d.revLimitHard) { const c = Math.floor(Math.random() * n); this.fail('rod', 'Цилиндр ' + (c + 1) + ': оборван шатун', 'Cylinder ' + (c + 1) + ' connecting rod failure', 'Перекрут до ' + Math.round(s.rpm) + ' об/мин, шатун пробил блок.', 'Over-rev to ' + Math.round(s.rpm) + ' rpm, rod went through the block.', c + 1); }
      if (s.egtC > d.limits.maxEgtC) { s.damage.turbo = Math.min(1, s.damage.turbo + dt * 0.2); if (s.damage.turbo >= 1) this.fail('turbo', 'Турбина разрушена', 'Turbo destroyed', 'EGT ' + Math.round(s.egtC) + ' °C — расплавилось колесо турбины.', 'EGT ' + Math.round(s.egtC) + ' C melted the turbine wheel.'); }
      if (s.torqueNm * (ratio ? 1 : 0) > d.gearbox.maxTorqueNm) { s.damage.gearbox = Math.min(1, s.damage.gearbox + dt * 0.5); if (s.damage.gearbox >= 1) this.fail('gearbox', 'Коробка передач разрушена', 'Gearbox destroyed', 'Момент превысил предел КПП ' + d.gearbox.name + '.', 'Torque exceeded ' + d.gearbox.name + ' limit.'); }
    }
    // dyno curve
    if (inp.mode === 'dyno' && thr > 0.95 && s.gear > 0 && !s.dead) {
      const bin = Math.round(s.rpm / 100) * 100; const dc = s.dynoCurve;
      let p = dc.find(q => q.rpm === bin);
      if (!p) { p = { rpm: bin, hp: 0, nm: 0 }; dc.push(p); dc.sort((a, b) => a.rpm - b.rpm); }
      p.hp = Math.max(p.hp, s.powerHp); p.nm = Math.max(p.nm, s.torqueNm);
    }
  }
}
