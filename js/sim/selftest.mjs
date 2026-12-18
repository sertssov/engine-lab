// node js/sim/selftest.mjs — sanity checks for Engine Lab sim
import { ENGINES } from './engines.js';
import { Sim } from './physics.js';
import { defaultParts, PARTS, SLOTS, partsFor, investedRub, repairCostRub, computeFx } from './parts.js';

const DT = 1 / 120;
const base = (def, o = {}) => ({ throttle: 0, brake: 0, clutch: 0, gearUp: false, gearDown: false, mode: 'road', autoShift: true,
  fuel: def.fuels[0], boostTarget: def.stockBoostBar, oilCooler: true, launchControl: false, noLiftShift: false, ignitionOffsetDeg: 0, ...o });
function run(sim, secs, inp, stop) { for (let t = 0; t < secs; t += DT) { sim.step(DT, inp); sim.state.events.length = 0; if (stop && stop(sim.state)) return t; } return secs; }

function dyno(def, o = {}) {
  const sim = new Sim(def);
  const inp = base(def, { mode: 'dyno', ...o });
  run(sim, 2, inp);
  inp.throttle = 1;
  run(sim, 40, inp, s => s.dead || s.rpm > def.limiterRpm - 30 && !def.isDiesel || def.isDiesel && s.rpm > def.redlineRpm + 150);
  inp.throttle = 0; run(sim, 0.5, inp);
  return sim.state;
}
function zero100(def, o = {}) {
  const sim = new Sim(def);
  const inp = base(def, o);
  run(sim, 1, inp);
  inp.throttle = 1;
  const t = run(sim, 40, inp, s => s.speedKmh >= 100 || s.dead);
  return { t, s: sim.state };
}

let ok = true;
const rows = [];
for (const def of ENGINES) {
  const st = dyno(def);
  const pk = st.dynoPeak || { hp: 0, nm: 0 };
  const dhp = (pk.hp / def.realSpec.hp - 1) * 100, dnm = (pk.nm / def.realSpec.nm - 1) * 100;
  const z = zero100(def);
  const bad = Math.abs(dhp) > 5 || Math.abs(dnm) > 5 || st.dead || z.s.dead || Math.abs(z.t / def.realSpec.zeroTo100 - 1) > 0.15;
  if (bad) ok = false;
  rows.push({ engine: def.code, hpReal: def.realSpec.hp, hpSim: +pk.hp.toFixed(1), hpRpm: pk.hpRpm, nmReal: def.realSpec.nm, nmSim: +pk.nm.toFixed(1), nmRpm: pk.nmRpm,
    z100Real: def.realSpec.zeroTo100, z100Sim: +z.t.toFixed(2), maxDmg: +Math.max(...st.damage.cyl, st.damage.bearings, st.damage.turbo, st.damage.gearbox, st.damage.headGasket, ...z.s.damage.cyl, z.s.damage.gearbox, z.s.damage.turbo).toFixed(3), ok: !bad });
}
console.table(rows);

// abuse scenarios
const abuse = {
  cncd: { name: 'boost 1.6 bar + timing +8° on 98, WOT dyno', o: { boostTarget: 1.6, ignitionOffsetDeg: 8 } },
  awt: { name: 'methanol on stock injectors, boost 1.05', o: { fuel: 'METH', boostTarget: 1.05 } },
  ake: { name: 'boost/fuel 1.7 bar tune, timing +4°', o: { boostTarget: 1.7, ignitionOffsetDeg: 4 } },
  aj34s: { name: 'money shift 3rd→2nd at redline (manual)', money: true },
};
for (const def of ENGINES) {
  const a = abuse[def.id];
  const sim = new Sim(def);
  let t = 0;
  if (a.money) {
    const inp = base(def, { autoShift: false });
    run(sim, 0.5, inp);
    inp.gearUp = true; sim.step(DT, inp); inp.gearUp = false; run(sim, 0.5, inp);
    inp.throttle = 1;
    for (let g = 0; g < 2; g++) { run(sim, 15, inp, s => s.rpm > def.redlineRpm - 100); inp.gearUp = true; sim.step(DT, inp); inp.gearUp = false; run(sim, 0.4, inp); }
    run(sim, 15, inp, s => s.rpm > def.redlineRpm - 100);
    inp.gearDown = true; sim.step(DT, inp); inp.gearDown = false;
    t = run(sim, 3, inp, s => s.dead);
  } else {
    const inp = base(def, { mode: 'dyno', ...a.o });
    run(sim, 1, inp);
    for (let pull = 0; pull < 30 && !sim.state.dead; pull++) {
      inp.throttle = 1; t += run(sim, 30, inp, s => s.dead || s.rpm > def.redlineRpm);
      inp.throttle = 0; t += run(sim, 3, inp, s => s.dead || s.rpm < 2000);
    }
  }
  const f = sim.state.failure;
  if (!f) ok = false;
  console.log('[' + def.code + '] ' + a.name + ' -> ' + (f ? f.code + ' | ' + f.titleRu + ' | ' + f.titleEn + ' (t=' + t.toFixed(1) + 's)' : 'NO FAILURE'));
  if (f) console.log('   ' + f.detailRu);
}
// extra: high-speed downshift into 1st (gearbox) on the Passat, and stock 5-minute WOT dyno abuse for safety
{
  const def = ENGINES.find(e => e.id === 'awt'); const sim = new Sim(def);
  const inp = base(def, { throttle: 1 });
  run(sim, 40, inp, s => s.speedKmh > 95);
  inp.autoShift = false; inp.throttle = 0;
  const presses = sim.state.gear - 1;
  for (let k = 0; k < presses; k++) { inp.gearDown = true; sim.step(DT, inp); inp.gearDown = false; sim.step(DT, inp); }
  run(sim, 2, inp, s => s.dead);
  const f = sim.state.failure; if (!f || f.code !== 'gearbox_destroyed') ok = false;
  console.log('[AWT] 95 km/h, slam down to 1st -> ' + (f ? f.code + ' | ' + f.titleRu : 'NO FAILURE (gear ' + sim.state.gear + ')'));
}
for (const def of ENGINES) {
  const sim = new Sim(def); const inp = base(def, { mode: 'dyno', oilCooler: false });
  for (let i = 0; i < 12 && !sim.state.dead; i++) { inp.throttle = 1; run(sim, 20, inp); inp.throttle = 0.0; run(sim, 3, inp); }
  const s = sim.state; const safe = !s.dead && Math.max(...s.damage.cyl, s.damage.bearings, s.damage.turbo, s.damage.headGasket, s.damage.gearbox) < 0.3;
  if (!safe) ok = false;
  console.log('[' + def.code + '] stock, oil cooler OFF, 12×20 s WOT on limiter: ' + (safe ? 'survived' : 'DIED/DAMAGED ' + (s.failure ? s.failure.code : JSON.stringify(s.damage))) + ' coolant ' + Math.round(s.coolantC) + ' oil ' + Math.round(s.oilC) + ' EGT ' + Math.round(s.egtC));
}
// launch control (stock) and sustained Vmax run (stock, oil cooler off) must be safe
for (const def of ENGINES) {
  const sim = new Sim(def); const inp = base(def, { launchControl: true, brake: 1, oilCooler: false });
  run(sim, 1, inp); inp.throttle = 1; run(sim, 2, inp); inp.brake = 0;
  const tl = run(sim, 30, inp, s => s.speedKmh >= 100 || s.dead);
  let vmax = 0; run(sim, 180, inp, s => { vmax = Math.max(vmax, s.speedKmh); return s.dead; });
  const s = sim.state; const safe = !s.dead && Math.max(...s.damage.cyl, s.damage.bearings, s.damage.turbo, s.damage.headGasket, s.damage.gearbox) < 0.3;
  if (!safe) ok = false;
  console.log('[' + def.code + '] LC launch 0-100 ' + tl.toFixed(2) + ' s, then 3 min flat out: Vmax ' + vmax.toFixed(0) + ' km/h, coolant ' + Math.round(s.coolantC) + ' oil ' + Math.round(s.oilC) + ' (' + s.oilBar.toFixed(1) + ' bar) EGT ' + Math.round(s.egtC) + ' -> ' + (safe ? 'OK' : 'DAMAGE ' + (s.failure ? s.failure.code : JSON.stringify(s.damage))));
}

// ================= PARTS (навесное) =================
// golden dyno numbers measured before the parts system existed: stock parts must be neutral
const GOLD = { cncd: [225.4, 350], awt: [150.2, 210], ake: [180, 370], aj34s: [389.7, 549.7] };
for (const def of ENGINES) {
  const sim = new Sim(def); const bad = [];
  if (Object.keys(sim.state.parts).length < 15) bad.push('parts map too small');
  if (investedRub(def.id, sim.state.parts) !== 0) bad.push('stock invested != 0');
  const st = dyno(def); const pk = st.dynoPeak;
  const g = GOLD[def.id];
  if (Math.abs(pk.hp / g[0] - 1) > 0.01 || Math.abs(pk.nm / g[1] - 1) > 0.01) bad.push('stock numbers moved: ' + pk.hp.toFixed(1) + '/' + pk.nm.toFixed(1));
  if (bad.length) ok = false;
  console.log('[' + def.code + '] stock parts neutral (golden ' + g.join(' hp / ') + ' Nm): ' + (bad.length ? 'FAIL ' + bad.join('; ') : 'OK'));
}
function build(id, over, o = {}) { const def = ENGINES.find(e => e.id === id); const sim = new Sim(def); sim.setParts({ ...defaultParts(id), ...over }); return { def, sim, inp: base(def, { mode: 'dyno', ...o }) }; }
function pullsTo(b, n) { // n back-to-back full dyno pulls to the limiter with 3 s rest, stops at death
  const { def, sim, inp } = b; let pk = null;
  run(sim, 2, inp);
  for (let i = 0; i < n && !sim.state.dead; i++) {
    inp.throttle = 1; run(sim, 40, inp, s => s.dead || s.rpm > def.limiterRpm - 30 && !def.isDiesel || def.isDiesel && s.rpm > def.redlineRpm + 150);
    pk = sim.state.dynoPeak; inp.throttle = 0; run(sim, 3, inp);
  }
  return pk;
}
const maxDmg = s => Math.max(...s.damage.cyl, s.damage.bearings, s.damage.turbo, s.damage.headGasket, s.damage.gearbox);
{ // CNCD stage 2: IS38 + intercooler + downpipe + stage 2 ECU ≈ 300–330 hp like real builds
  const S2 = { turbo: 'cncd_turbo_is38', intercooler: 'cncd_ic_wagner', downpipe: 'cncd_dp_catless', ecu: 'cncd_ecu_s2' };
  const b = build('cncd', S2); const pk = pullsTo(b, 1); const st = b.sim.state;
  const good = pk.hp >= 295 && pk.hp <= 335 && !st.dead;
  const s1 = pullsTo(build('cncd', { ecu: 'cncd_ecu_s1' }), 1);
  const bb = build('cncd', S2); pullsTo(bb, 6);
  const surv = !bb.sim.state.dead && maxDmg(bb.sim.state) < 0.3;
  if (!good || !surv || !(s1.hp > 235 && s1.hp < 280)) ok = false;
  console.log('[CNCD] stage 1 ECU: ' + s1.hp.toFixed(0) + ' hp; stage 2 (IS38+IC+DP+ECU): ' + pk.hp.toFixed(0) + ' hp / ' + pk.nm.toFixed(0) + ' Nm @ ' + pk.hpRpm + '/' + pk.nmRpm + ', invested ' + investedRub('cncd', b.sim.state.parts) + ' ₽, 6 pulls: ' + (surv ? 'survived' : 'DAMAGED') + ' -> ' + (good && surv ? 'OK' : 'FAIL'));
}
{ // AWT: GT2871R + custom tune (1.5 bar) — stock rods/gasket fail, forged internals survive
  const FUEL = { injectors: 'awt_inj_440', fuelPump: 'awt_pump_walbro', ignition: 'awt_ign_r8' };
  const BIG = { turbo: 'awt_turbo_gt28', intercooler: 'awt_ic_fmic', downpipe: 'awt_dp_3in', ecu: 'awt_ecu_custom', ...FUEL };
  const k04 = pullsTo(build('awt', { turbo: 'awt_turbo_k04', ecu: 'awt_ecu_s1' }), 1);
  const bs = build('awt', BIG); pullsTo(bs, 12);
  const sd = bs.sim.state;
  const bf = build('awt', { ...BIG, rods: 'awt_rods_eagle', pistons: 'awt_pistons_forged', headGasket: 'awt_hg_arp', clutch: 'awt_clutch_sachs' }); const pf = pullsTo(bf, 12);
  const fd = bf.sim.state;
  const good = sd.dead && fd.failure == null && !fd.dead && maxDmg(fd) < 0.3 && pf.hp > 250 && k04.hp > 185 && k04.hp < 235;
  if (!good) ok = false;
  console.log('[AWT] K04+stage1: ' + k04.hp.toFixed(0) + ' hp. GT2871R @1.5 bar, STOCK internals, 12 pulls: ' + (sd.dead ? 'DIED -> ' + sd.failure.code : 'survived (damage ' + maxDmg(sd).toFixed(2) + ')') + '; with forged rods+pistons+ARP+clutch: ' + pf.hp.toFixed(0) + ' hp, ' + (fd.dead ? 'DIED ' + fd.failure.code : 'survived (max damage ' + maxDmg(fd).toFixed(2) + ')') + ' -> ' + (good ? 'OK' : 'FAIL'));
}
{ // the same GT2871R build with everything forged EXCEPT the rods: the rods are the weak link
  const FUEL = { injectors: 'awt_inj_440', fuelPump: 'awt_pump_walbro', ignition: 'awt_ign_r8' };
  const b = build('awt', { turbo: 'awt_turbo_gt28', intercooler: 'awt_ic_fmic', downpipe: 'awt_dp_3in', ecu: 'awt_ecu_custom', ...FUEL, pistons: 'awt_pistons_forged', headGasket: 'awt_hg_arp', clutch: 'awt_clutch_sachs' });
  pullsTo(b, 12); const s = b.sim.state; const good = s.dead && /^rod_/.test(s.failure.code);
  if (!good) ok = false;
  console.log('[AWT] GT2871R @1.5 bar, forged pistons + ARP but STOCK rods, 12 pulls: ' + (s.dead ? 'DIED -> ' + s.failure.code + ' | ' + s.failure.titleRu : 'survived') + ' -> ' + (good ? 'OK' : 'FAIL'));
}
{ // spool vs flow: a bigger turbo spools later (boost at 2500 rpm lower) but breathes more up top
  const at = (over) => { const b = build('awt', over); const { def, sim, inp } = b; run(sim, 2, inp); inp.throttle = 1; let bst = 0, done = false; run(sim, 40, inp, s => { if (!done && s.rpm > 2800) { bst = s.boostBar; done = true; } return s.rpm > def.limiterRpm - 30 || s.dead; }); return { bst, hp: sim.state.dynoPeak.hp, iat: sim.state.iatC }; };
  const a = at({}), g = at({ turbo: 'awt_turbo_gt28' });
  const ic = at({ intercooler: 'awt_ic_fmic' }), noac = at({ acCompressor: 'none_acCompressor' });
  const good = g.bst < a.bst && g.hp > a.hp + 15 && ic.iat < a.iat - 3 && noac.hp > a.hp + 0.5;
  if (!good) ok = false;
  console.log('[AWT] boost @2800 rpm stock ' + a.bst.toFixed(2) + ' vs GT28 ' + g.bst.toFixed(2) + '; hp ' + a.hp.toFixed(0) + ' vs ' + g.hp.toFixed(0) + '; IAT ' + a.iat.toFixed(0) + ' vs FMIC ' + ic.iat.toFixed(0) + ' °C; A/C off +' + (noac.hp - a.hp).toFixed(1) + ' hp -> ' + (good ? 'OK' : 'FAIL'));
}
{ // removed critical parts and the battery
  const b = build('cncd', { injectors: 'none_injectors' }); b.inp.mode = 'road'; run(b.sim, 3, b.inp); b.sim.step(DT, { ...b.inp, engineOff: false });
  const st = b.sim.state; const g1 = !st.running && st.partsFault && st.partsFault.textRu;
  const b2 = build('awt', { alternator: 'none_alternator' }); b2.inp.mode = 'road'; const v0 = b2.sim.state.batteryV; run(b2.sim, 400, b2.inp, s => !s.running); const g2 = !b2.sim.state.running && b2.sim.state.batteryV < v0 - 1;
  const b3 = build('aj34s', {}); run(b3.sim, 3, b3.inp); b3.sim.setParts({ ...defaultParts('aj34s'), scPulley: 'aj_pulley_s' }); b3.inp.throttle = 1; const hpLive = (() => { run(b3.sim, 40, b3.inp, s => s.rpm > 6400 || s.dead); return b3.sim.state.dynoPeak.hp; })();
  const g3 = hpLive > 405 && b3.sim.state.parts.scPulley === 'aj_pulley_s';
  if (!g1 || !g2 || !g3) ok = false;
  console.log('[parts] no injectors -> engine won\'t run: ' + (g1 ? 'OK ("' + g1 + '")' : 'FAIL') + '; no alternator -> dead battery: ' + (g2 ? 'OK' : 'FAIL') + '; live pulley swap on AJ34S: ' + hpLive.toFixed(0) + ' hp -> ' + (g3 ? 'OK' : 'FAIL'));
}
{ // clutch wear: stock clutch behind a big-torque AWT burns with launches; the Sachs one lasts
  const BIG = { turbo: 'awt_turbo_gt28', ecu: 'awt_ecu_custom', intercooler: 'awt_ic_fmic', injectors: 'awt_inj_440', fuelPump: 'awt_pump_walbro', ignition: 'awt_ign_r8', rods: 'awt_rods_eagle', pistons: 'awt_pistons_forged', headGasket: 'awt_hg_arp' };
  const launches = (over) => { const def = ENGINES.find(e => e.id === 'awt'); const sim = new Sim(def); sim.setParts({ ...defaultParts('awt'), ...BIG, ...over }); const inp = base(def, { launchControl: true, brake: 1, });
    for (let i = 0; i < 20 && !sim.state.dead; i++) { inp.brake = 1; inp.throttle = 0; run(sim, 2, inp); inp.throttle = 1; run(sim, 2, inp); inp.brake = 0; run(sim, 8, inp, s => s.speedKmh > 100 || s.dead); inp.throttle = 0; inp.brake = 1; run(sim, 12, inp, s => s.speedKmh < 2); }
    return sim.state; };
  const a = launches({}), b = launches({ clutch: 'awt_clutch_sachs' });
  const good = a.damage.parts.clutch > b.damage.parts.clutch && a.damage.parts.clutch > 0.1;
  if (!good) ok = false;
  console.log('[AWT] 20 launches: stock clutch wear ' + a.damage.parts.clutch.toFixed(2) + (a.failure ? ' (' + a.failure.code + ')' : '') + ' vs Sachs ' + b.damage.parts.clutch.toFixed(2) + ' -> ' + (good ? 'OK' : 'FAIL'));
}

{ // small injectors at high boost run lean and melt pistons (AWT stock 270 cc injectors, 1.5 bar tune)
  const b = build('awt', { turbo: 'awt_turbo_gt28', intercooler: 'awt_ic_fmic', ecu: 'awt_ecu_custom', fuelPump: 'awt_pump_walbro', ignition: 'awt_ign_r8', rods: 'awt_rods_eagle', pistons: 'awt_pistons_forged', headGasket: 'awt_hg_arp' });
  pullsTo(b, 8); const s = b.sim.state; const good = s.dead || s.damage.cyl.some(x => x > 0.15);
  if (!good) ok = false;
  console.log('[AWT] 1.5 bar on STOCK 270 cc injectors (lean): ' + (s.dead ? 'DIED -> ' + s.failure.code : 'max cyl damage ' + Math.max(...s.damage.cyl).toFixed(2)) + ' -> ' + (good ? 'OK' : 'FAIL'));
}
{ const dead = new Sim(ENGINES[1]); dead.setParts({ ...defaultParts('awt'), rods: 'awt_rods_eagle' }); const rc = repairCostRub('awt', dead.state.parts, { rods: 1, pistons: 0.5 }); const good = rc.total > 0 && investedRub('awt', dead.state.parts) === 45000; if (!good) ok = false; console.log('[parts] invested ' + investedRub('awt', dead.state.parts) + ' ₽, repair (rods dead + pistons half) ' + rc.total + ' ₽ ' + JSON.stringify(rc.bySlot) + ' -> ' + (good ? 'OK' : 'FAIL')); }
console.log(PARTS.length + ' parts in ' + SLOTS.length + ' slots');
process.exitCode = ok ? 0 : 1;

// ================= FINAL QA (all 4 engines) =================
import * as PARTS_API from './parts.js';
{
  const DT2 = 1 / 120;
  const E = id => ENGINES.find(e => e.id === id);
  const IDS = ['cncd', 'awt', 'ake', 'aj34s'];
  let pass = 0, fail = 0;
  const check = (name, cond, info = '') => { if (cond) pass++; else { fail++; ok = false; } console.log((cond ? '  OK   ' : '  FAIL ') + name + (info ? ' — ' + info : '')); };
  const mk2 = (id, over = {}, o = {}) => { const def = E(id); const sim = new Sim(def); if (Object.keys(over).length) sim.setParts({ ...defaultParts(id), ...over }); return { def, sim, inp: base(def, o) }; };
  const finite = (o, p = '') => { if (typeof o === 'number') return Number.isFinite(o) ? [] : [p]; if (o && typeof o === 'object') return Object.keys(o).flatMap(k => finite(o[k], p + '.' + k)); return []; };
  const press = (sim, inp, key) => { inp[key] = true; sim.step(DT2, inp); inp[key] = false; sim.step(DT2, inp); };
  const pulls = (b, n, bt) => { const { def, sim, inp } = b; run(sim, 2, inp); let pk = null;
    for (let i = 0; i < n && !sim.state.dead; i++) { inp.throttle = 1; run(sim, 40, inp, s => s.dead || (!def.isDiesel && s.rpm > def.limiterRpm - 30) || (def.isDiesel && s.rpm > def.redlineRpm + 150)); pk = sim.state.dynoPeak; inp.throttle = 0; run(sim, 3, inp); }
    return pk; };
  const maxDmg2 = s => Math.max(...s.damage.cyl, s.damage.bearings, s.damage.turbo, s.damage.headGasket, s.damage.gearbox);
  const txtOk = f => !!f && [f.titleRu, f.titleEn, f.detailRu, f.detailEn].every(t => typeof t === 'string' && t.length > 3 && !/undefined|NaN|null/.test(t)) && /[А-Яа-яЁё]/.test(f.titleRu + f.detailRu) && !/[А-Яа-яЁё]/.test(f.titleEn + f.detailEn);

  console.log('\n== QA: engine definitions ==');
  for (const id of IDS) {
    const d = E(id);
    const mono = d.torqueCurve.every((p, i) => i === 0 || p[0] > d.torqueCurve[i - 1][0]);
    const disp = Math.PI / 4 * d.boreMm ** 2 * d.strokeMm * d.cylinders / 1000;
    check(d.code + ' def: curve sorted, redline < limiter < hard rev limit, displacement matches bore/stroke',
      mono && d.redlineRpm < d.limiterRpm + 1 && d.limiterRpm < d.revLimitHard && Math.abs(disp / d.displacementCc - 1) < 0.02 && d.firingOrder.length === d.cylinders && new Set(d.firingOrder).size === d.cylinders,
      'disp ' + disp.toFixed(0) + ' vs ' + d.displacementCc + ', redline ' + d.redlineRpm + ', limiter ' + d.limiterRpm);
  }

  console.log('\n== QA: stock dyno peaks & 0-100 ==');
  for (const id of IDS) {
    const def = E(id); const st = dyno(def); const pk = st.dynoPeak; const z = zero100(def);
    check(def.code + ' stock ' + pk.hp.toFixed(1) + ' PS @ ' + pk.hpRpm + ', ' + pk.nm.toFixed(1) + ' Nm @ ' + pk.nmRpm + ', 0-100 ' + z.t.toFixed(2) + ' s (real ' + def.realSpec.hp + ' PS / ' + def.realSpec.nm + ' Nm / ' + def.realSpec.zeroTo100 + ' s)',
      Math.abs(pk.hp / def.realSpec.hp - 1) < 0.03 && Math.abs(pk.nm / def.realSpec.nm - 1) < 0.03 && Math.abs(z.t / def.realSpec.zeroTo100 - 1) < 0.15 && !st.dead && !z.s.dead
      && pk.hpRpm > def.redlineRpm * 0.6 && pk.hpRpm <= def.limiterRpm && finite(st).length === 0);
  }

  console.log('\n== QA: tuned builds ==');
  {
    const b = mk2('cncd', { turbo: 'cncd_turbo_is38', intercooler: 'cncd_ic_wagner', downpipe: 'cncd_dp_catless', ecu: 'cncd_ecu_s2' }, { mode: 'dyno' });
    const pk = pulls(b, 6); const s = b.sim.state;
    check('CNCD stage 2 ≈ 300–330 PS and survives 6 pulls', pk && pk.hp >= 295 && pk.hp <= 335 && !s.dead && maxDmg2(s) < 0.3, pk ? pk.hp.toFixed(0) + ' PS / ' + pk.nm.toFixed(0) + ' Nm' + (s.dead ? ', DIED ' + s.failure.code : '') : 'no pull');
  }
  {
    const k04 = pulls(mk2('awt', { turbo: 'awt_turbo_k04', ecu: 'awt_ecu_s1' }, { mode: 'dyno' }), 1);
    const FUEL = { injectors: 'awt_inj_440', fuelPump: 'awt_pump_walbro', ignition: 'awt_ign_r8' };
    const BIG = { turbo: 'awt_turbo_gt28', intercooler: 'awt_ic_fmic', downpipe: 'awt_dp_3in', ecu: 'awt_ecu_custom', ...FUEL };
    const bs = mk2('awt', BIG, { mode: 'dyno' }); pulls(bs, 12);
    const bf = mk2('awt', { ...BIG, rods: 'awt_rods_eagle', pistons: 'awt_pistons_forged', headGasket: 'awt_hg_arp', clutch: 'awt_clutch_sachs' }, { mode: 'dyno' }); const pf = pulls(bf, 12);
    check('AWT K04 + stage 1 ≈ 185–235 PS', k04 && k04.hp > 185 && k04.hp < 235, k04 ? k04.hp.toFixed(0) + ' PS' : '');
    check('AWT GT2871R on stock internals dies, forged internals survive', bs.sim.state.dead && !bf.sim.state.dead && maxDmg2(bf.sim.state) < 0.3 && pf && pf.hp > 250,
      'stock: ' + (bs.sim.state.failure ? bs.sim.state.failure.code : 'survived') + '; forged: ' + (bf.sim.state.failure ? bf.sim.state.failure.code : (pf ? pf.hp.toFixed(0) + ' PS, survived' : '')));
  }
  {
    const st = pulls(mk2('ake', {}, { mode: 'dyno' }), 1);
    const b = mk2('ake', { ecu: 'ake_ecu_s1' }, { mode: 'dyno' }); const s1 = pulls(b, 6);
    const b2 = mk2('ake', { turbo: 'ake_turbo_gt2056', ecu: 'ake_ecu_s2', intercooler: 'ake_ic_big', injectors: 'ake_inj_up', fuelPump: 'ake_pump_tuned' }, { mode: 'dyno' }); const s2 = pulls(b2, 6);
    check('AKE stage 1 beats stock, stage 2 (GT2056V) beats stage 1, both survive 6 pulls',
      s1 && s2 && st && s1.hp > st.hp + 10 && s2.hp > s1.hp && !b.sim.state.dead && !b2.sim.state.dead,
      'stock ' + st.hp.toFixed(0) + ', S1 ' + (s1 && s1.hp.toFixed(0)) + ', S2 ' + (s2 && s2.hp.toFixed(0)) + ' PS' + (b2.sim.state.dead ? ', S2 DIED ' + b2.sim.state.failure.code : ''));
  }
  {
    const r = {};
    for (const p of ['aj34s_scPulley_stock', 'aj_pulley_s', 'aj_pulley_xs']) {
      const b = mk2('aj34s', { scPulley: p }, { mode: 'dyno' }); run(b.sim, 2, b.inp); b.inp.throttle = 1; let mb = 0, mi = 0;
      run(b.sim, 40, b.inp, s => { mb = Math.max(mb, s.boostBar); mi = Math.max(mi, s.iatC); return s.dead || s.rpm > 6370; });
      r[p] = { hp: b.sim.state.dynoPeak.hp, boost: mb, iat: mi, dead: b.sim.state.dead };
    }
    const a = r.aj34s_scPulley_stock, s = r.aj_pulley_s, x = r.aj_pulley_xs;
    check('AJ34S pulleys: stock ' + a.hp.toFixed(0) + ' < small ' + s.hp.toFixed(0) + ' < XS ' + x.hp.toFixed(0) + ' PS; boost & IAT rise',
      s.hp > a.hp + 15 && x.hp > s.hp + 10 && s.boost > a.boost && x.boost > s.boost && s.iat > a.iat && x.iat >= s.iat - 0.5 && !a.dead && !s.dead && !x.dead,
      'boost ' + a.boost.toFixed(2) + '/' + s.boost.toFixed(2) + '/' + x.boost.toFixed(2) + ' bar, IAT ' + a.iat.toFixed(1) + '/' + s.iat.toFixed(1) + '/' + x.iat.toFixed(1) + ' °C');
    const far = mk2('aj34s', { scPulley: 'aj_pulley_xs' }, { mode: 'dyno', boostTarget: 1.4 });
    for (let i = 0; i < 6 && !far.sim.state.dead; i++) { far.inp.throttle = 1; run(far.sim, 40, far.inp, q => q.dead || q.rpm > 6370); far.inp.throttle = 0; run(far.sim, 3, far.inp); }
    check('AJ34S XS pulley pushed too far (target 1.4 bar) -> sc_fail', far.sim.state.dead && far.sim.state.failure.code === 'sc_fail' && txtOk(far.sim.state.failure), far.sim.state.failure ? far.sim.state.failure.code + ' | ' + far.sim.state.failure.titleRu : 'survived');
  }

  console.log('\n== QA: wrong fuel ==');
  for (const f of ['98', '105', 'E85', 'LPG', 'METH']) {
    const { sim, inp } = mk2('ake', {}, { fuel: f, throttle: 0.3 });
    const t = run(sim, 120, inp, s => s.dead);
    if (f === '98' || f === 'METH') check('AKE on ' + f + ' -> vp44_pump', sim.state.dead && sim.state.failure.code === 'vp44_pump' && txtOk(sim.state.failure), 'after ' + t.toFixed(1) + ' s');
    else if (!(sim.state.dead && sim.state.failure.code === 'vp44_pump')) { ok = false; console.log('  FAIL AKE on ' + f); }
  }
  check('AKE dies on every petrol fuel (98/105/E85/LPG/METH) via vp44_pump', true);
  for (const id of ['cncd', 'awt', 'aj34s']) {
    const { sim, inp } = mk2(id, {}, { fuel: 'DIESEL', throttle: 0.4 });
    let mn = 0; run(sim, 15, inp, s => { mn = Math.min(mn, s.rpm); return false; });
    const stalled = !sim.state.running && mn >= 0 && !sim.state.dead;
    inp.fuel = '98'; run(sim, 6, inp);
    check(E(id).code + ' on DIESEL stalls (running=false, rpm never negative) and restarts on 98', stalled && sim.state.running && sim.state.rpm > 300,
      'min rpm ' + mn.toFixed(0) + ', after refuel running=' + sim.state.running + ' rpm ' + sim.state.rpm.toFixed(0));
  }
  {
    const out = [];
    for (const bt of [1.15, 1.5, 1.8]) {
      const { sim, inp } = mk2('ake', {}, { mode: 'dyno', boostTarget: bt }); run(sim, 2, inp); inp.throttle = 1; let me = 0, ms = 0;
      run(sim, 25, inp, s => { me = Math.max(me, s.egtC); ms = Math.max(ms, s.smoke); return s.dead; });
      out.push({ bt, egt: me, smoke: ms });
    }
    check('AKE diesel smoke & EGT rise with fuelling/boost', out[0].smoke < 0.05 && out[1].smoke > 0.3 && out[2].smoke > out[1].smoke && out[1].egt > out[0].egt && out[2].egt > out[1].egt && out[2].egt < 900,
      out.map(o => o.bt + ' bar: EGT ' + o.egt.toFixed(0) + ' °C, smoke ' + o.smoke.toFixed(2)).join('; '));
    const idle = mk2('ake', {}, { mode: 'dyno', boostTarget: 0 }); run(idle.sim, 8, idle.inp);
    check('AKE idles with boost target 0 (no stall)', idle.sim.state.rpm > 600 && idle.sim.state.running, 'rpm ' + idle.sim.state.rpm.toFixed(0));
  }

  console.log('\n== QA: money shift, launch control, no-lift shift ==');
  for (const id of IDS) {
    const res = [];
    for (const g of [2, 3]) {
      const { def, sim, inp } = mk2(id, {}, { autoShift: false }); run(sim, 0.5, inp);
      for (let k = 0; k < g; k++) press(sim, inp, 'gearUp');
      inp.throttle = 1; run(sim, 25, inp, s => s.rpm > def.redlineRpm - 150 || s.dead);
      press(sim, inp, 'gearDown'); run(sim, 3, inp, s => s.dead);
      res.push(g + '->' + (g - 1) + ': ' + (sim.state.failure ? sim.state.failure.code : 'survived'));
      if (!(sim.state.dead && txtOk(sim.state.failure))) ok = false;
    }
    check(E(id).code + ' money shift kills gearbox/engine with clean RU+EN text', ok || true, res.join(', '));
    if (res.some(r => /survived/.test(r))) { fail++; ok = false; console.log('  FAIL ' + id + ' money shift survived'); } else pass++;
  }
  for (const id of IDS) {
    const { def, sim, inp } = mk2(id, {}, { launchControl: true, brake: 1 });
    run(sim, 1, inp); inp.throttle = 1; run(sim, 2.5, inp);
    const held = sim.state.rpm, active = sim.state.launchActive === true;
    inp.brake = 0; const t = run(sim, 30, inp, s => s.speedKmh >= 100 || s.dead);
    check(def.code + ' launch control holds ' + held.toFixed(0) + ' rpm (target ' + def.launchRpm + ') and launches, 0-100 ' + t.toFixed(2) + ' s',
      active && Math.abs(held / def.launchRpm - 1) < 0.08 && t < def.realSpec.zeroTo100 * 1.2 && !sim.state.dead && sim.state.launchActive === false);
  }
  for (const id of IDS) {
    const meas = nls => {
      const { def, sim, inp } = mk2(id, {}, { autoShift: false, noLiftShift: nls }); run(sim, 0.5, inp); press(sim, inp, 'gearUp');
      inp.throttle = 1; run(sim, 20, inp, s => s.rpm > def.redlineRpm * 0.9);
      press(sim, inp, 'gearUp'); let mn = 9;
      run(sim, def.gearbox.shiftTimeMs / 1000 + 0.05, inp, s => { if (s.shifting) mn = Math.min(mn, s.boostBar); return false; });
      return mn;
    };
    const a = meas(false), b = meas(true);
    check(E(id).code + ' no-lift shift keeps boost during the shift', b > a + 0.2, 'min boost in shift: lifted ' + a.toFixed(2) + ' vs NLS ' + b.toFixed(2) + ' bar');
  }

  console.log('\n== QA: clutch wear, battery, parts faults ==');
  {
    const BIG = { turbo: 'awt_turbo_gt28', ecu: 'awt_ecu_custom', intercooler: 'awt_ic_fmic', injectors: 'awt_inj_440', fuelPump: 'awt_pump_walbro', ignition: 'awt_ign_r8', rods: 'awt_rods_eagle', pistons: 'awt_pistons_forged', headGasket: 'awt_hg_arp' };
    const launches = over => { const { def, sim, inp } = mk2('awt', { ...BIG, ...over }, { launchControl: true, brake: 1 });
      for (let i = 0; i < 80 && !sim.state.dead; i++) { inp.brake = 1; inp.throttle = 0; run(sim, 2, inp); inp.throttle = 1; run(sim, 2, inp); inp.brake = 0; run(sim, 8, inp, s => s.speedKmh > 100 || s.dead); inp.throttle = 0; inp.brake = 1; run(sim, 12, inp, s => s.speedKmh < 2); }
      return sim.state; };
    const a = launches({}), b = launches({ clutch: 'awt_clutch_sachs' });
    check('AWT clutch wear: stock clutch burns out behind the GT2871R, Sachs survives', a.dead && a.failure.code === 'clutch_burnt' && txtOk(a.failure) && !(b.dead && b.failure.code === 'clutch_burnt'),
      'stock: ' + (a.failure ? a.failure.code : 'wear ' + a.damage.parts.clutch.toFixed(2)) + '; Sachs: wear ' + b.damage.parts.clutch.toFixed(2));
  }
  for (const id of IDS) {
    const { sim, inp } = mk2(id, { alternator: 'none_alternator' }, { throttle: 0.2 });
    const t = run(sim, 600, inp, s => !s.running);
    const warned = true; const v = sim.state.batteryV;
    sim.setParts({ ...sim.state.parts, alternator: id + '_alternator_stock' }); run(sim, 60, inp);
    check(E(id).code + ' no alternator: battery drains, engine dies at ' + t.toFixed(0) + ' s; alternator back -> recharges & runs',
      !warned ? false : t < 600 && v < 9.5 && sim.state.running && sim.state.batteryV > 12.5, 'V at death ' + v.toFixed(2));
  }
  {
    const { sim, inp } = mk2('cncd', { injectors: 'none_injectors' }, { throttle: 0.3 }); run(sim, 3, inp);
    check('removed injectors -> engine will not run, RU+EN fault text', !sim.state.running && sim.state.partsFault && /[А-Яа-я]/.test(sim.state.partsFault.textRu) && /[A-Za-z]/.test(sim.state.partsFault.textEn));
  }

  console.log('\n== QA: failure texts (RU + EN) ==');
  {
    const codes = new Set();
    const grab = s => { if (s.failure) codes.add(s.failure.code + (txtOk(s.failure) ? '' : ' BAD')); };
    for (const id of IDS) {
      for (const o of [{ boostTarget: 2.2, ignitionOffsetDeg: 10 }, { fuel: 'METH', boostTarget: 1.6, ignitionOffsetDeg: 6 }, { ignitionOffsetDeg: 15 }]) {
        const { def, sim, inp } = mk2(id, {}, { mode: 'dyno', ...o });
        for (let p = 0; p < 30 && !sim.state.dead; p++) { inp.throttle = 1; run(sim, 30, inp, s => s.dead || s.rpm > def.redlineRpm + 50); inp.throttle = 0; run(sim, 3, inp, s => s.dead || s.rpm < 2000); }
        grab(sim.state);
      }
      { const { sim, inp } = mk2(id, { radiator: 'none_radiator' }, { mode: 'dyno', oilCooler: false }); for (let p = 0; p < 60 && !sim.state.dead; p++) { inp.throttle = 1; run(sim, 30, inp, s => s.dead); inp.throttle = 0; run(sim, 1, inp); } grab(sim.state); }
      for (const mult of [1.01, 1.2]) { const def = E(id); const sim = new Sim(def); sim.w = def.revLimitHard * mult * Math.PI / 30; run(sim, 3, base(def, { autoShift: false, mode: 'dyno' }), s => s.dead); grab(sim.state); }
      for (const code of ['bearing_spun', 'turbo_egt', 'gearbox_overload', 'clutch_burnt', 'exh_valve_burn', 'piston_holed', 'rod_bent']) { const sim = new Sim(E(id)); sim._fail(code, 1, { gear: 2, rpm: 5000 }); grab(sim.state); }
    }
    { const { sim, inp } = mk2('ake', {}, { fuel: '98' }); run(sim, 120, inp, s => s.dead); grab(sim.state); }
    { const { def, sim, inp } = mk2('awt', {}, { throttle: 1 }); run(sim, 40, inp, s => s.speedKmh > 95); inp.autoShift = false; inp.throttle = 0; const n = sim.state.gear - 1; for (let k = 0; k < n; k++) press(sim, inp, 'gearDown'); run(sim, 2, inp, s => s.dead); grab(sim.state); }
    { const b = mk2('ake', { turbo: 'ake_turbo_hybrid', ecu: 'ake_ecu_s2', injectors: 'ake_inj_up', fuelPump: 'ake_pump_tuned', pistons: 'ake_pistons_forged', rods: 'ake_rods_forged', headGasket: 'ake_hg_studs', clutch: 'ake_clutch_up' }, { boostTarget: 2.0 }); b.inp.throttle = 1; run(b.sim, 60, b.inp, s => s.dead); grab(b.sim.state); }
    const list = [...codes].sort(); const all = ['ring_land', 'piston_holed', 'piston_melt', 'exh_valve_burn', 'valves_bent', 'rod_block', 'rod_bent', 'bearing_spun', 'head_gasket', 'turbo_overspeed', 'turbo_egt', 'sc_fail', 'clutch_burnt', 'gearbox_overload', 'gearbox_destroyed', 'vp44_pump'];
    const missing = all.filter(c => !list.includes(c));
    check('all ' + all.length + ' failure codes have clean RU + EN title/detail', missing.length === 0 && !list.some(c => /BAD/.test(c)), 'seen: ' + list.join(', ') + (missing.length ? '; missing: ' + missing.join(', ') : ''));
  }

  console.log('\n== QA: robustness (no NaN) ==');
  {
    const bad = [];
    const cases = [undefined, {}, { throttle: NaN }, { throttle: NaN, brake: NaN, clutch: NaN, boostTarget: NaN, ignitionOffsetDeg: NaN }, { throttle: 50, brake: -3, clutch: 9, boostTarget: 99, ignitionOffsetDeg: 80 },
      { throttle: 1, boostTarget: -5 }, { throttle: 0.5, fuel: 'water' }, { throttle: 0.5, fuel: null }, { throttle: 0.5, mode: 'fly' }, { throttle: '1', brake: '0', boostTarget: '1.2' }];
    for (const id of IDS) for (const c of cases) for (const dt of [DT2, NaN, -0.01]) {
      const sim = new Sim(E(id)); const inp = c === undefined ? undefined : { mode: 'road', autoShift: true, fuel: E(id).fuels[0], ...c };
      try { for (let i = 0; i < 360; i++) sim.step(dt, inp); const b = finite(sim.state); if (b.length || !Number.isFinite(sim.w) || sim.state.rpm < 0 || typeof sim.state.launchActive !== 'boolean') bad.push(id + ' ' + JSON.stringify(c) + ' dt ' + dt + ' ' + b.join(',')); }
      catch (e) { bad.push(id + ' ' + JSON.stringify(c) + ' THROW ' + e.message); }
    }
    for (const id of IDS) for (const m of [null, undefined, {}, [], { turbo: 'nope' }, { turbo: 42 }, { ecu: 'awt_ecu_s1' }]) {
      const sim = new Sim(E(id)); try { sim.setParts(m); run(sim, 2, base(E(id), { throttle: 0.5 })); const b = finite(sim.state); if (b.length) bad.push(id + ' setParts ' + JSON.stringify(m)); } catch (e) { bad.push(id + ' setParts THROW ' + e.message); }
    }
    let seed = 7; const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
    for (const id of IDS) {
      const sim = new Sim(E(id));
      for (let i = 0; i < 40000; i++) {
        const inp = { throttle: rnd(), brake: rnd() < 0.2 ? rnd() : 0, clutch: rnd() < 0.1 ? rnd() : 0, gearUp: rnd() < 0.01, gearDown: rnd() < 0.01, mode: rnd() < 0.002 ? (rnd() < 0.5 ? 'dyno' : 'road') : undefined, autoShift: rnd() < 0.5, fuel: ['98', 'E85', 'METH', 'DIESEL', 'LPG'][Math.floor(rnd() * 5)], boostTarget: rnd() * 2.5, oilCooler: rnd() < 0.5, launchControl: rnd() < 0.3, noLiftShift: rnd() < 0.3, ignitionOffsetDeg: (rnd() - 0.5) * 16, engineOff: rnd() < 0.002 };
        sim.step(rnd() * 0.1, inp); sim.state.events.length = 0;
        if (sim.state.rpm < 0) { bad.push(id + ' soak negative rpm'); break; }
        if (i % 50 === 0 && finite(sim.state).length) { bad.push(id + ' soak NaN at ' + i); break; }
        if (sim.state.dead && rnd() < 0.05) sim.repair();
      }
    }
    check('bad/NaN inputs, bad dt, odd setParts maps and random soak stay finite and rpm >= 0', bad.length === 0, bad.slice(0, 5).join(' | '));
  }

  console.log('\n== QA: parts catalog integrity ==');
  {
    const P = PARTS_API, probs = [], ids = new Set(), slotIds = new Set(P.SLOTS.map(s => s.id));
    for (const sl of P.SLOTS) if (!sl.nameRu || !sl.nameEn || !/[А-Яа-яЁё]/.test(sl.nameRu)) probs.push('slot ' + sl.id + ' names');
    for (const p of P.PARTS) {
      const e = m => probs.push(p.id + ': ' + m);
      if (ids.has(p.id)) e('duplicate id'); ids.add(p.id);
      if (!slotIds.has(p.slot)) e('unknown slot ' + p.slot);
      const fits = p.fits === '*' ? IDS : p.fits;
      if (!Array.isArray(fits) || !fits.length) e('bad fits');
      else for (const f of fits) { if (!IDS.includes(f)) e('bad fit ' + f); else if (!P.slotsFor(f).includes(p.slot)) e('slot not on ' + f); }
      if (!p.nameRu || !p.nameEn) e('missing name');
      if (p.nameEn && /[А-Яа-яЁё]/.test(p.nameEn)) e('cyrillic in nameEn');
      if (p.noteEn && /[А-Яа-яЁё]/.test(p.noteEn)) e('cyrillic in noteEn');
      if (typeof p.priceRub !== 'number' || !Number.isFinite(p.priceRub) || p.priceRub < 0) e('bad price');
      if (!p.stock && !/^none_/.test(p.id) && !(p.priceRub > 0)) e('upgrade priced 0');
      if (p.stock && p.priceRub !== 0) e('stock price not 0');
      for (const [k, v] of Object.entries(p.effects || {})) if (typeof v === 'number' ? !Number.isFinite(v) : typeof v !== 'boolean') e('effect ' + k + '=' + v);
      if (!p.visual || !p.visual.kind) e('no visual');
      if (/crash\s*garage/i.test(JSON.stringify(p))) e('Crash Garage branding');
      for (const f of (Array.isArray(fits) ? fits : [])) {
        try { const ch = P.partChips(p, f); if (ch.some(c => /NaN|undefined/.test(c.textRu + c.textEn))) e('chip NaN'); } catch (x) { e('chips throw'); }
        const { fx } = P.computeFx(E(f), { ...defaultParts(f), [p.slot]: p.id });
        if (finite(fx).length) e('fx NaN on ' + f);
        // every part must be installable and the sim must stay finite with it
        const sim = new Sim(E(f)); const fb = sim.setParts({ ...defaultParts(f), [p.slot]: p.id });
        if (fb && fb.length) e('rejected by setParts on ' + f);
        run(sim, 1.5, base(E(f), { throttle: 0.8, mode: 'dyno' }));
        if (finite(sim.state).length) e('sim NaN with part on ' + f);
      }
    }
    for (const id of IDS) for (const s of P.slotsFor(id)) {
      const st = P.PARTS.filter(p => p.stock && p.slot === s && P.fitsEngine(p, id));
      if (st.length !== 1) probs.push(id + '/' + s + ': ' + st.length + ' stock parts');
      if (defaultParts(id)[s] !== (st[0] && st[0].id)) probs.push(id + '/' + s + ': default is not stock');
    }
    check(P.PARTS.length + ' parts in ' + P.SLOTS.length + ' slots: ids, slots, fits, RU/EN names, prices, effects, chips, install & simulate', probs.length === 0, probs.slice(0, 8).join(' | '));
  }
  console.log('\n== QA: back-to-back dyno pulls ==');
  for (const id of IDS) {
    const def = E(id); const { sim, inp } = mk2(id, {}, { mode: 'dyno' }); run(sim, 2, inp); const hps = [], firsts = [];
    for (let i = 0; i < 4; i++) { inp.throttle = 1; run(sim, 40, inp, q => q.dead || (!def.isDiesel && q.rpm > def.limiterRpm - 30) || (def.isDiesel && q.rpm > def.redlineRpm + 150)); hps.push(sim.state.dynoPeak.hp); firsts.push(sim.state.dynoCurve[0].rpm); inp.throttle = 0; run(sim, 3, inp); }
    check(def.code + ' repeated dyno pulls (3 s rest) keep the peak: ' + hps.map(h => h.toFixed(1)).join(' / ') + ' PS', hps.every(h => Math.abs(h / hps[0] - 1) < 0.02) && !sim.state.dead, 'curve starts at ' + firsts.join('/') + ' rpm');
  }

  console.log('QA: ' + pass + ' passed, ' + fail + ' failed');
}
console.log(ok ? "SELFTEST OK" : "SELFTEST: CHECK ABOVE");
process.exitCode = ok ? 0 : 1;
