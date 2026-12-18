// Engine Lab — UI controller. Owner: UI helper.
import { t, getLang, setLang, onLangChange, applyI18n, pick, engineName } from './i18n.js';
import { U, getUnits, getPref, onUnitsChange } from './units.js';
import { Dial } from './gauges.js';
import { PowerGraph } from './graph.js';
import { openSetup, openFailure, closeModal, currentModal } from './modals.js';
import { createGarage } from './garage.js';

const $ = function (id) { return document.getElementById(id); };
const num = function (v, d) { return (typeof v === 'number' && isFinite(v)) ? v : (d == null ? 0 : d); };
const clamp = function (v, a, b) { return v < a ? a : v > b ? b : v; };
const en = function () { return getLang() === 'en'; };
const vibrate = function (p) { try { if (navigator.vibrate) navigator.vibrate(p); } catch (e) {} };
const ICON = {
  play: '<svg viewBox="0 0 16 16"><path d="M4 2.5v11l9-5.5z" fill="currentColor"/></svg>',
  pause: '<svg viewBox="0 0 16 16"><rect x="3.5" y="2.5" width="3" height="11" rx="1" fill="currentColor"/><rect x="9.5" y="2.5" width="3" height="11" rx="1" fill="currentColor"/></svg>',
  vol: '<svg viewBox="0 0 16 16"><path d="M2 6h3l4-3v10L5 10H2z" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/><path d="M11 5.5a3.5 3.5 0 0 1 0 5M12.8 3.5a6 6 0 0 1 0 9" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/></svg>',
  mute: '<svg viewBox="0 0 16 16"><path d="M2 6h3l4-3v10L5 10H2z" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/><path d="M11 6l4 4M15 6l-4 4" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg>',
  gear: '<svg viewBox="0 0 24 24"><path d="M12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7z" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M19.4 13.5l1.6 1.2-2 3.4-1.9-.7a7 7 0 0 1-1.7 1l-.3 2h-4l-.3-2a7 7 0 0 1-1.7-1l-1.9.7-2-3.4 1.6-1.2a7 7 0 0 1 0-2L3 10.3l2-3.4 1.9.7a7 7 0 0 1 1.7-1l.3-2h4l.3 2a7 7 0 0 1 1.7 1l1.9-.7 2 3.4-1.6 1.2a7 7 0 0 1 0 2z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/></svg>',
  chart: '<svg viewBox="0 0 16 16"><path d="M2 13h12M3 11l3-4 3 2 4-5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>'
};
const FUEL_INFO = { '98': ['АИ-98', 'RON 98'], '105': ['гоночный', 'race 105'], 'E85': ['этанол', 'ethanol'], 'LPG': ['пропан', 'autogas'], 'METH': ['метанол', 'methanol'], 'DIESEL': ['ДТ', 'diesel'] };
const BANK_COL = ['#5cc8ff', '#e08a4a', '#4fd18b', '#b48cff'];

export function createUI(app) {
  const inputs = app.inputs;
  let def = null, lastState = {}, uiMode = 'dyno', roTimer = 0, peakRpm = 0, peakHp = 0, wasDead = false, peakBoost = 0, fuelUsedL = 0;
  const held = { gas: false, brake: false, kGas: false, kBrake: false, hold: 0 };

  // ---------- gauges ----------
  const tach = new Dial($('gTach'), { kind: 'big', tickFmt: function (v) { return String(Math.round(v / 1000)); }, stiff: 300, zeta: 0.38 });
  const speedo = new Dial($('gSpeed'), { kind: 'big', stiff: 140, zeta: 0.6 });
  const gBoost = new Dial($('gBoost'), { kind: 'small', redTicks: true, stiff: 200, zeta: 0.45 });
  const gOilP = new Dial($('gOilP'), { kind: 'small', redTicks: true, stiff: 160, zeta: 0.5 });
  const gOilT = new Dial($('gOilT'), { kind: 'small', redTicks: true, stiff: 80, zeta: 0.7 });
  const gEgt = new Dial($('gEgt'), { kind: 'small', redTicks: true, stiff: 120, zeta: 0.6 });
  const graph = new PowerGraph($('graph'));

  function configureGauges() {
    if (!def) return;
    const imp = getUnits() === 'imperial';
    const hard = num(def.revLimitHard, num(def.limiterRpm, 7000) + 800);
    const tmax = Math.ceil((Math.max(hard, num(def.limiterRpm, 7000)) + 200) / 1000) * 1000;
    tach.configure({ min: 0, max: tmax, major: 1000, minor: 500, label: 1000, red: num(def.redlineRpm, tmax - 1000) });
    const vmax = imp ? 200 : 320;
    speedo.configure({ min: 0, max: vmax, major: imp ? 20 : 20, minor: imp ? 10 : 10, label: imp ? 40 : 80, red: null });
    const ch = def.turbo || def.supercharger;
    const maxB = Math.max(1, num(ch && ch.maxBoostBar, num(def.maxSafeBoostBar, 1)) * 1.3);
    const safe = num(def.maxSafeBoostBar, maxB * 0.8);
    if (U.isPsi()) {
      const top = Math.ceil(U.press(maxB) / 10) * 10;
      gBoost.configure({ min: -15, max: top, major: 5, minor: 5, label: top > 30 ? 10 : 5, red: U.press(safe), title: t('boost'), tickFmt: function (v) { return String(Math.round(v)); } });
    } else {
      const top = Math.max(2, Math.ceil(maxB));
      gBoost.configure({ min: -1, max: top, major: 1, minor: 0.5, label: 1, red: safe, title: t('boost'), tickFmt: function (v) { return String(Math.round(v)); } });
    }
    if (U.isPsi()) gOilP.configure({ min: 0, max: 150, major: 25, minor: 12.5, label: 50, lowRed: 15, red: null, title: t('oil_p'), tickFmt: function (v) { return String(Math.round(v)); } });
    else gOilP.configure({ min: 0, max: 10, major: 2, minor: 1, label: 2, lowRed: 1, red: null, title: t('oil_p'), tickFmt: function (v) { return String(Math.round(v)); } });
    const T = function (c) { return U.temp(c); };
    if (imp) gOilT.configure({ min: 100, max: 320, major: 40, minor: 20, label: 40, red: T(140), title: t('oil_t'), tickFmt: function (v) { return String(Math.round(v)); } });
    else gOilT.configure({ min: 40, max: 160, major: 20, minor: 10, label: 20, red: 140, title: t('oil_t'), tickFmt: function (v) { return String(Math.round(v)); } });
    const maxEgt = num(def.limits && def.limits.maxEgtC, def.isDiesel ? 800 : 980);
    // EGT shown ×100 like a real pyrometer gauge
    gEgt.configure({ min: imp ? 4 : 2, max: imp ? 22 : 12, major: 2, minor: 1, label: 2, red: T(maxEgt) / 100, title: t('egt'), subTitle: '×100', tickFmt: function (v) { return String(Math.round(v)); } });
  }

  // ---------- top bar ----------
  const sel = $('engineSelect');
  function fillEngineSelect() {
    sel.innerHTML = '';
    (app.engines || []).forEach(function (e, i) { const o = document.createElement('option'); o.value = String(i); o.textContent = engineName(e); sel.appendChild(o); });
  }
  sel.addEventListener('change', function () { app.setEngineIndex(parseInt(sel.value, 10) || 0); });
  $('btnEngine').addEventListener('click', function () { openSetup('engine', ctx()); });
  $('btnSetup').innerHTML = ICON.gear;
  $('btnSetup').addEventListener('click', function () { openSetup('menu', ctx()); });
  $('graphMode').innerHTML = ICON.chart;
  $('graphMode').addEventListener('click', function () { openSetup('units', ctx()); });
  $('btnPlay').addEventListener('click', function () { app.togglePause(); syncTop(); });
  const SPEEDS = [1, 0.5, 0.25, 0.1];
  $('btnSlow').addEventListener('click', function () { const i = SPEEDS.indexOf(app.timeScale); app.setTimeScale(SPEEDS[(i + 1) % SPEEDS.length]); syncTop(); });
  $('btnReset').addEventListener('click', function () { app.reset(); afterReset(); });
  const VIEWS = ['cutaway', 'full', 'xray'];
  $('btnView').addEventListener('click', function () { const i = VIEWS.indexOf(app.view); app.setView(VIEWS[(i + 1) % VIEWS.length]); syncTop(); });
  document.querySelectorAll('#langSeg button').forEach(function (b) { b.addEventListener('click', function () { setLang(b.dataset.lang); }); });
  const vol = $('volume');
  let lastVol = 0.7;
  function syncVol() { const v = app.getVolume(); vol.value = String(Math.round(v * 100)); vol.style.setProperty('--p', Math.round(v * 100) + '%'); $('btnMute').innerHTML = v > 0.001 ? ICON.vol : ICON.mute; }
  vol.addEventListener('input', function () { const v = (parseInt(vol.value, 10) || 0) / 100; app.setVolume(v); if (v > 0) lastVol = v; syncVol(); });
  $('btnMute').addEventListener('click', function () { const v = app.getVolume(); if (v > 0.001) { lastVol = v; app.setVolume(0); } else app.setVolume(lastVol || 0.7); syncVol(); });
  function syncTop() {
    $('btnPlay').innerHTML = app.running ? ICON.pause : ICON.play;
    const sl = $('btnSlow'); sl.textContent = (app.timeScale === 1 ? '1' : String(app.timeScale).replace('0.', '.')) + '×'; sl.classList.toggle('on', app.timeScale !== 1);
    document.querySelectorAll('#langSeg button').forEach(function (b) { b.classList.toggle('on', b.dataset.lang === getLang()); });
    $('viewLbl').textContent = t('view_' + (app.view || 'cutaway'));
    document.body.classList.toggle('is-paused', !app.running);
    syncStop();
  }

  // ---------- gauge +/- ----------
  $('limMinus').addEventListener('click', function () { if (!def) return; def.limiterRpm = clamp(num(def.limiterRpm) - 100, num(def.redlineRpm, 5000) - 500, num(def.revLimitHard, 9000) + 1500); });
  $('limPlus').addEventListener('click', function () { if (!def) return; def.limiterRpm = clamp(num(def.limiterRpm) + 100, num(def.redlineRpm, 5000) - 500, num(def.revLimitHard, 9000) + 1500); });
  const massStep = function (d) { if (!def || !def.body) return; const step = getUnits() === 'imperial' ? 50 / 2.20462 : 25; def.body.massKg = Math.round(clamp(num(def.body.massKg, 1500) + d * step, 400, 6000)); };
  $('massMinus').addEventListener('click', function () { massStep(-1); });
  $('massPlus').addEventListener('click', function () { massStep(1); });

  // ---------- readout grid ----------
  const RG = ['torque', 'power', 'fuel_use', 'afr', 'coolant_r', 'inj_r', 'timing', 'knock_adj'];
  const rg = {};
  RG.forEach(function (k) {
    const el = document.createElement('div'); el.className = 'rg';
    el.innerHTML = '<small></small><b><span class="fl"></span><span class="n">—</span><i></i></b>';
    $('readgrid').appendChild(el);
    rg[k] = { el: el, l: el.querySelector('small'), n: el.querySelector('.n'), u: el.querySelector('i'), f: el.querySelector('.fl'), c: {} };
  });
  function setRg(k, label, val, unit, level, flag) {
    const r = rg[k]; if (!r) return; const c = r.c;
    if (c.l !== label) { r.l.textContent = label; c.l = label; }
    if (c.n !== val) { r.n.textContent = val; c.n = val; }
    if (c.u !== unit) { r.u.textContent = unit; c.u = unit; }
    const fh = flag ? '<span class="flag">' + flag + '</span>' : '';
    if (c.f !== fh) { r.f.innerHTML = fh; c.f = fh; }
    if (c.lv !== level) { r.el.classList.toggle('warn', level === 1); r.el.classList.toggle('crit', level === 2); c.lv = level; }
  }

  // ---------- firing order ----------
  let cylEls = [], glow = [], lastFiring = -1;
  function buildFiring() {
    const root = $('firing'); root.innerHTML = ''; cylEls = []; glow = [];
    const n = num(def && def.cylinders, 4);
    const fo = (def && Array.isArray(def.firingOrder) && def.firingOrder.length) ? def.firingOrder : Array.from({ length: n }, function (_, i) { return i + 1; });
    const bank = (def && Array.isArray(def.cylBank)) ? def.cylBank : null;
    fo.forEach(function (c) {
      const el = document.createElement('div'); el.className = 'cylbox';
      el.innerHTML = '<b>' + c + '</b>';
      const b = bank ? num(bank[c - 1]) : (def && def.layout !== 'I4' ? ((c - 1) < n / 2 ? 0 : 1) : 0);
      el.style.setProperty('--uc', BANK_COL[(b + (c % 2 && !bank && def && def.layout === 'I4' ? 0 : 0)) % BANK_COL.length]);
      root.appendChild(el); cylEls[c - 1] = el; glow[c - 1] = 0;
    });
  }

  // ---------- tune panel ----------
  const fuelMenu = $('fuelMenu');
  function buildFuel() {
    const fuels = (def && Array.isArray(def.fuels) && def.fuels.length) ? def.fuels : ['98'];
    if (fuels.indexOf(inputs.fuel) < 0) inputs.fuel = fuels[0];
    fuelMenu.innerHTML = '';
    fuels.forEach(function (f) {
      const b = document.createElement('button'); b.className = f === inputs.fuel ? 'on' : '';
      const info = FUEL_INFO[f] || [f, f];
      b.innerHTML = '<span>' + (f === 'METH' ? 'Methanol' : f) + '</span><small>' + (en() ? info[1] : info[0]) + '</small>';
      b.addEventListener('click', function (e) { e.stopPropagation(); inputs.fuel = f; fuelMenu.classList.remove('show'); buildFuel(); });
      fuelMenu.appendChild(b);
    });
    $('fuelVal').textContent = inputs.fuel === 'METH' ? 'METH' : inputs.fuel;
  }
  $('fuelPill').addEventListener('click', function (e) { e.stopPropagation(); fuelMenu.classList.toggle('show'); });
  document.addEventListener('pointerdown', function (e) { if (!fuelMenu.contains(e.target) && e.target !== $('fuelPill') && !$('fuelPill').contains(e.target)) fuelMenu.classList.remove('show'); });
  const bindTgl = function (id, key) { const el = $(id); el.checked = !!inputs[key]; el.addEventListener('change', function () { inputs[key] = el.checked; }); return el; };
  const tOil = bindTgl('tOil', 'oilCooler'); bindTgl('tLaunch', 'launchControl'); bindTgl('tNls', 'noLiftShift');
  function boostCaps() {
    const has = !!(def && (def.turbo || def.supercharger));
    const ch = def && (def.turbo || def.supercharger);
    return { has: has, max: num(ch && ch.maxBoostBar, num(def && def.maxSafeBoostBar, 1)) * 1.3 };
  }
  function stepBoost(d) { const bc = boostCaps(); if (!bc.has) return; inputs.boostTarget = Math.round(clamp(num(inputs.boostTarget) + d * 0.05, 0, bc.max) * 100) / 100; syncTuning(); }
  document.querySelectorAll('#boostCtl .bc-b').forEach(function (b) {
    let timer = null, delay = null;
    const stop = function () { clearInterval(timer); clearTimeout(delay); timer = delay = null; };
    b.addEventListener('pointerdown', function (e) { e.preventDefault(); stepBoost(parseInt(b.dataset.d, 10)); delay = setTimeout(function () { timer = setInterval(function () { stepBoost(parseInt(b.dataset.d, 10)); }, 90); }, 380); });
    b.addEventListener('pointerup', stop); b.addEventListener('pointerleave', stop); b.addEventListener('pointercancel', stop);
  });
  $('boostStd').addEventListener('click', function () { if (def) { inputs.boostTarget = num(def.stockBoostBar); syncTuning(); } });
  $('boostLcd').addEventListener('click', function () { if (boostCaps().has) openSetup('boost', ctx()); });
  function syncTuning() {
    const bc = boostCaps();
    $('boostCtl').classList.toggle('disabled', !bc.has);
    const bReq = num(inputs.boostTarget, num(def && def.stockBoostBar));
    const eff = lastState && isFinite(lastState.boostTargetEff) ? num(lastState.boostTargetEff) : bReq;
    const b = eff;
    const lv = $('lcdTarget');
    if (!bc.has) { lv.textContent = '-.--'; lv.className = 'lcd-v'; }
    else {
      lv.textContent = U.press(b).toFixed(U.pressDigits());
      const safe = num(def.maxSafeBoostBar, bc.max);
      lv.className = 'lcd-v' + (b > safe ? ' crit' : b > num(def.stockBoostBar) + 0.04 ? ' warn' : '');
      $('lcdBar').style.setProperty('--b', Math.round(clamp(b / bc.max, 0, 1) * 100) + '%');
    }
    $('lcdUnit').textContent = U.pressUnit();
    $('ledStd').classList.toggle('on', bc.has && Math.abs(b - num(def.stockBoostBar)) < 0.01);
    const off = num(inputs.ignitionOffsetDeg);
    const iv = $('ignVal'); iv.textContent = (off > 0 ? '+' : '') + off + '°';
    iv.className = 'st-v' + (off >= 6 ? ' crit' : off > 0 ? ' warn' : '');
    const dsl = !!(def && (def.isDiesel || def.timingKind === 'injection'));
    $('ignLabel').textContent = t(dsl ? 'inj_offset' : 'ign_offset');
    $('ignHint').textContent = dsl ? (en() ? 'earlier = more power, hotter, louder' : 'раньше — мощнее, горячее, громче') : (en() ? 'more advance = power, risk of knock' : 'раньше — мощнее, но риск детонации');
  }
  $('stIgn').querySelectorAll('.st-b').forEach(function (b) {
    b.addEventListener('click', function () { inputs.ignitionOffsetDeg = clamp(num(inputs.ignitionOffsetDeg) + parseInt(b.dataset.d, 10), -12, 12); syncTuning(); });
  });
  $('setupGrid').querySelectorAll('button').forEach(function (b) {
    b.addEventListener('click', function () { if (b.dataset.setup === 'help') showCoach(true); else openSetup(b.dataset.setup, ctx()); });
  });

  // ---------- throttle hold slider (on the 3D view) ----------
  const thrBar = $('thrBar');
  const thrTrack = thrBar.querySelector('.ptrack');
  const dragThr = function (e) { const r = thrTrack.getBoundingClientRect(); held.hold = clamp(1 - (e.clientY - r.top) / r.height, 0, 1); if (held.hold < 0.03) held.hold = 0; };
  thrBar.addEventListener('pointerdown', function (e) { e.preventDefault(); e.stopPropagation(); try { thrBar.setPointerCapture(e.pointerId); } catch (_) {} dragThr(e); thrBar.onpointermove = dragThr; app.userGesture(); });
  thrBar.addEventListener('pointerup', function () { thrBar.onpointermove = null; });
  thrBar.addEventListener('dblclick', function () { held.hold = 0; });

  // ---------- health ----------
  function buildHealth() {
    const root = $('health'); const n = num(def && def.cylinders, 4);
    let h = '<div class="hrow"><span>' + t('cylinders') + '</span><span class="hcyl">';
    for (let i = 0; i < n; i++) h += '<i title="' + t('cyl') + ' ' + (i + 1) + '"></i>';
    h += '</span><span class="hv" data-h="cylmax">100%</span></div>';
    const rows = [['bearings', 'bearings'], ['headGasket', 'head_gasket']];
    if (def && def.turbo) rows.push(['turbo', 'turbo']); else if (def && def.supercharger) rows.push(['turbo', 'supercharger']);
    if (def && def.isDiesel) rows.push(['pump', en() ? 'Injection pump' : 'ТНВД']);
    rows.push(['gearbox', 'gearbox']);
    rows.forEach(function (r) { h += '<div class="hrow"><span>' + (t(r[1])) + '</span><span class="hb"><i data-h="' + r[0] + '"></i></span><span class="hv" data-hv="' + r[0] + '">100%</span></div>'; });
    root.innerHTML = h;
  }
  const hColor = function (d) { return d >= 1 ? '#ff4040' : d > 0.6 ? '#ff7a3b' : d > 0.25 ? '#ffbf2e' : '#4fd18b'; };
  function updateHealth(s) {
    const dmg = s.damage || {}; const root = $('health');
    const cyl = Array.isArray(dmg.cyl) ? dmg.cyl : [];
    let worst = 0;
    root.querySelectorAll('.hcyl i').forEach(function (el, i) { const d = clamp(num(cyl[i]), 0, 1); worst = Math.max(worst, d); el.style.background = hColor(d); });
    const cm = root.querySelector('[data-h="cylmax"]'); if (cm) cm.textContent = Math.round((1 - worst) * 100) + '%';
    let total = worst;
    ['bearings', 'headGasket', 'turbo', 'gearbox', 'pump'].forEach(function (k) {
      const bar = root.querySelector('[data-h="' + k + '"]'); if (!bar) return;
      const d = clamp(num(dmg[k]), 0, 1); total = Math.max(total, d);
      bar.style.width = Math.round((1 - d) * 100) + '%'; bar.style.background = hColor(d);
      root.querySelector('[data-hv="' + k + '"]').textContent = Math.round((1 - d) * 100) + '%';
    });
    $('healthNote').textContent = s.dead ? (en() ? 'DEAD' : 'МЁРТВ') : total < 0.01 ? t('all_ok') : t('worn') + ' ' + Math.round(total * 100) + '%';
    $('healthNote').style.color = s.dead ? '#ff4040' : total > 0.25 ? '#ffbf2e' : '';
  }
  $('btnRepairAll').addEventListener('click', doRepair);
  $('deadBanner').addEventListener('click', doRepair);
  function doRepair() { app.repair(); hideFailState(); peakRpm = 0; clearWarnings(); syncStop(); }
  function afterReset() { if (app.garage) app.garage.reapply(); peakRpm = 0; peakHp = 0; peakBoost = 0; fuelUsedL = 0; graph.clearTrail(); hideFailState(); clearWarnings(); accel.reset(); syncTuning(); syncStop(); }
  function hideFailState() { wasDead = false; drama.cancel(); document.body.classList.remove('is-dead'); if (currentModal() === 'failure') closeModal(); }

  // ---------- bottom bar ----------
  function setMode(m) {
    uiMode = m; if (m !== 'repair') inputs.mode = m;
    document.querySelectorAll('#modeSeg button').forEach(function (b) { b.classList.toggle('on', b.dataset.mode === inputs.mode); });
    $('btnRepairMode').classList.toggle('on', m === 'repair');
    $('modeBadge').textContent = t('mode_' + (m === 'repair' ? 'repair' : inputs.mode));
    $('healthCard').classList.toggle('focus', m === 'repair');
    if (m === 'repair') { const hc = $('healthCard'); if (hc.scrollIntoView) hc.scrollIntoView({ behavior: 'smooth', block: 'center' }); }
  }
  document.querySelectorAll('#modeSeg button').forEach(function (b) { b.addEventListener('click', function () { setMode(b.dataset.mode); }); });
  // 'Ремонт' bottom button is now the Garage (parts + repairs)
  const garage = createGarage(app, { toast: function (txt, lv, id) { toast(txt, lv, id); }, repair: function () { doRepair(); }, onTune: function () { syncTuning(); } });
  app.garage = garage;
  $('btnRepairMode').addEventListener('click', function () { garage.open(null); });
  if ($('btnGarage')) $('btnGarage').addEventListener('click', function () { garage.open(null); });
  function syncAM() { document.querySelectorAll('#amSeg button').forEach(function (b) { b.classList.toggle('on', (b.dataset.am === 'a') === (inputs.autoShift !== false)); }); }
  document.querySelectorAll('#amSeg button').forEach(function (b) { b.addEventListener('click', function () { inputs.autoShift = b.dataset.am === 'a'; syncAM(); }); });
  function syncStop() {
    const b = $('btnStop'), dead = !!lastState.dead;
    b.classList.toggle('rebuild', dead); b.classList.toggle('off', !dead && !!app.engineOff);
    $('stopLbl').textContent = dead ? t('rebuild') : t(app.engineOff ? 'start_eng' : 'stop');
  }
  $('btnStop').addEventListener('click', function () { if (lastState.dead) { doRepair(); return; } app.toggleEngine(); syncStop(); });
  const gearUp = function () { app.gearUp(); if (inputs.autoShift !== false) { inputs.autoShift = false; syncAM(); } };
  const gearDown = function () { app.gearDown(); if (inputs.autoShift !== false) { inputs.autoShift = false; syncAM(); } };
  $('btnGearUp').addEventListener('click', gearUp);
  $('btnGearDown').addEventListener('click', gearDown);
  function bindPedal(el, key) {
    // track every finger/pointer holding this pedal, so multi-touch (gas + brake, second finger) never sticks or releases early
    const ids = new Set();
    const sync = function () { held[key] = ids.size > 0; el.classList.toggle('down', ids.size > 0); };
    const down = function (e) {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      e.preventDefault(); ids.add(e.pointerId); sync();
      try { el.setPointerCapture(e.pointerId); } catch (_) {}
      app.userGesture(); if (key === 'gas' && ids.size === 1) vibrate(8);
    };
    const up = function (e) { if (e && e.pointerId != null) ids.delete(e.pointerId); else ids.clear(); sync(); };
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
    // lostpointercapture fires right after pointerup too; only treat it as a release when capture was really lost mid-hold
    el.addEventListener('lostpointercapture', function (e) { if (ids.has(e.pointerId) && !(el.hasPointerCapture && el.hasPointerCapture(e.pointerId))) up(e); });
    el.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    el.addEventListener('dragstart', function (e) { e.preventDefault(); });
    el._releaseAll = function () { ids.clear(); sync(); };
  }
  bindPedal($('btnGas'), 'gas'); bindPedal($('btnBrake'), 'brake');
  const releasePedals = function () { held.gas = held.brake = held.kGas = held.kBrake = false; $('btnGas')._releaseAll(); $('btnBrake')._releaseAll(); };
  document.addEventListener('visibilitychange', function () { if (document.hidden) releasePedals(); });
  window.addEventListener('pagehide', releasePedals);
  const isTyping = function (e) { const tg = e.target; return tg && (tg.tagName === 'INPUT' && tg.type !== 'checkbox' && tg.type !== 'radio' || tg.tagName === 'SELECT' || tg.tagName === 'TEXTAREA'); };
  const GAS = ['w', 'W', 'ArrowUp', 'ц', 'Ц'], BRK = ['s', 'S', 'ArrowDown', ' ', 'ы', 'Ы'];
  window.addEventListener('keydown', function (e) {
    if (isTyping(e)) return;
    const k = e.key;
    if (GAS.indexOf(k) >= 0) { held.kGas = true; e.preventDefault(); return; }
    if (BRK.indexOf(k) >= 0) { held.kBrake = true; e.preventDefault(); return; }
    if (e.repeat) return;
    if (k === 'e' || k === 'E' || k === 'Shift' || k === 'у' || k === 'У') gearUp();
    else if (k === 'q' || k === 'Q' || k === 'Control' || k === 'й' || k === 'Й') gearDown();
    else if (k === 'p' || k === 'P' || k === 'з' || k === 'З') { app.togglePause(); syncTop(); }
    else if (k === 'r' || k === 'R' || k === 'к' || k === 'К') { if (lastState.dead) doRepair(); }
    else if (k === 'Escape') { closeModal(); hideCoach(); }
    else if (k === 'a' || k === 'A' || k === 'ф' || k === 'Ф') { inputs.autoShift = inputs.autoShift === false; syncAM(); }
    else if (k === '+' || k === '=') stepBoost(1);
    else if (k === '-') stepBoost(-1);
  });
  window.addEventListener('keyup', function (e) { if (GAS.indexOf(e.key) >= 0) held.kGas = false; if (BRK.indexOf(e.key) >= 0) held.kBrake = false; });
  window.addEventListener('blur', releasePedals);

  // ---------- toasts (dedupe by warning id) ----------
  const seenWarn = new Map(); // id -> { level, lastSeen }
  let lastFault = null;
  let warnClock = 0;
  function toast(text, level, id) {
    const root = $('toasts'); if (!root || !text) return;
    const lv = level === 'crit' || level === 2 ? 'crit' : level === 'info' || level === 0 ? 'info' : 'warn';
    let el = id ? root.querySelector('[data-id="' + CSS.escape(id) + '"]') : null;
    if (!el) {
      el = document.createElement('div'); if (id) el.dataset.id = id;
      el.innerHTML = '<span class="tw-ico"></span><span class="tw-txt"></span><button class="tw-x" aria-label="close">×</button>';
      el.querySelector('.tw-x').addEventListener('click', function () { el.classList.remove('show'); setTimeout(function () { el.remove(); }, 250); });
      root.appendChild(el); requestAnimationFrame(function () { el.classList.add('show'); });
    }
    el.className = 'toast ' + lv + ' show';
    el.querySelector('.tw-txt').textContent = text;
    clearTimeout(el._t); el._t = setTimeout(function () { el.classList.remove('show'); setTimeout(function () { el.remove(); }, 260); }, lv === 'crit' ? 6500 : 4500);
    while (root.children.length > 3) root.removeChild(root.firstChild);
    if (lv === 'crit') vibrate([20, 40, 20]);
  }
  function handleWarnings(s, dt) {
    warnClock += dt;
    const w = Array.isArray(s.warnings) ? s.warnings : [];
    for (let i = 0; i < w.length; i++) {
      const x = w[i]; if (!x) continue;
      const txt = typeof x === 'string' ? x : pick(x, 'text');
      const id = String(x.id || x.code || txt);
      const prev = seenWarn.get(id);
      if (!prev || (prev.level !== x.level && x.level === 'crit') || warnClock - prev.lastSeen > 3) toast(txt, x.level, id);
      seenWarn.set(id, { level: x.level, lastSeen: warnClock });
    }
  }
  function clearWarnings() { seenWarn.clear(); const r = $('toasts'); if (r) r.innerHTML = ''; }
  function placeToasts() { const tb = $('topbar'); if (tb) document.documentElement.style.setProperty('--tbh', tb.getBoundingClientRect().height + 'px'); }
  window.addEventListener('resize', placeToasts); setTimeout(placeToasts, 0);

  // ---------- coach (first-run hint) ----------
  function showCoach(force) {
    let seen = false; try { seen = localStorage.getItem('enginelab.coach') === '1'; } catch (e) {}
    if (seen && !force) return;
    const c = $('coach');
    c.innerHTML = '<div class="coach-card"><h4>' + t('coach_t') + '</h4><ol><li>' + t('coach_1') + '</li><li>' + t('coach_2') + '</li><li>' + t('coach_3') + '</li><li>' + t('coach_4') + '</li></ol><div class="cc-f"><small>' + t('coach_hint') + '</small><button class="btn primary" id="coachOk">' + t('coach_ok') + '</button></div></div>';
    c.classList.add('show');
    $('coachOk').addEventListener('click', hideCoach);
  }
  function hideCoach() { $('coach').classList.remove('show'); try { localStorage.setItem('enginelab.coach', '1'); } catch (e) {} }

  // ---------- dyno pulls / result card ----------
  const pulls = { active: false, t0: 0, list: [], base: null };
  function stockTune() { return def && Math.abs(num(inputs.boostTarget) - num(def.stockBoostBar)) < 0.01 && num(inputs.ignitionOffsetDeg) === 0; }
  function peakFrom(s) {
    if (s.dynoPeak && isFinite(s.dynoPeak.hp) && s.dynoPeak.hp > 0) return { hp: s.dynoPeak.hp, hpRpm: num(s.dynoPeak.hpRpm), nm: num(s.dynoPeak.nm), nmRpm: num(s.dynoPeak.nmRpm) };
    const dc = Array.isArray(s.dynoCurve) ? s.dynoCurve : []; let r = null;
    dc.forEach(function (p) { if (!r) r = { hp: 0, hpRpm: 0, nm: 0, nmRpm: 0 }; if (p.hp > r.hp) { r.hp = p.hp; r.hpRpm = p.rpm; } if (p.nm > r.nm) { r.nm = p.nm; r.nmRpm = p.rpm; } });
    return r && r.hp > 0 ? r : null;
  }
  function trackPull(s) {
    // pedal (user input), not effective throttle: the sim cuts throttle during shifts
    const ped = Math.max(num(inputs.throttle), num(inputs.throttleHold));
    const now = performance.now() / 1000;
    const on = inputs.mode === 'dyno' && ped > 0.9 && !s.dead;
    if (on && !pulls.active) { pulls.active = true; pulls.t0 = now; pulls.rpm0 = num(s.rpm); pulls.rpmMax = 0; }
    if (pulls.active) pulls.rpmMax = Math.max(pulls.rpmMax, num(s.rpm));
    if (pulls.active && (ped < 0.3 || inputs.mode !== 'dyno' || s.dead)) {
      pulls.active = false;
      const lim = num(def && def.limiterRpm) || num(def && def.redlineRpm) || 6000;
      if (now - pulls.t0 > 1.5 && pulls.rpmMax > lim * 0.8) {
        const pk = peakFrom(s);
        if (pk) {
          const tune = { boost: isFinite(s.boostTargetEff) ? num(s.boostTargetEff) : num(inputs.boostTarget), ign: num(inputs.ignitionOffsetDeg), fuel: inputs.fuel, stock: stockTune() };
          const prev = pulls.list[pulls.list.length - 1] || null;
          const rec = Object.assign({}, pk, { tune: tune, t: num(s.t) });
          pulls.list.push(rec); if (pulls.list.length > 20) pulls.list.shift();
          if (!pulls.base && tune.stock) pulls.base = rec;
          renderResult(rec, prev); showPullCard(rec, prev);
        }
      }
    }
  }
  const delta = function (a, b) { if (!b) return '<span class="same">—</span>'; const d = a - b; const p = b ? d / b * 100 : 0; const c = Math.abs(p) < 0.5 ? 'same' : d > 0 ? 'up' : 'down'; return '<span class="' + c + '">' + (d >= 0 ? '+' : '−') + Math.abs(Math.round(d)) + ' (' + (p >= 0 ? '+' : '−') + Math.abs(p).toFixed(1) + '%)</span>'; };
  function renderResult(rec, prev) {
    const c = $('resultCard');
    if (!rec) { c.innerHTML = '<div class="card-h"><span>' + t('dyno_result') + '</span></div><div class="rc-empty">' + t('no_pull') + '</div>'; return; }
    const base = pulls.base && pulls.base !== rec ? pulls.base : null;
    const pu = U.powerUnit(), tu = U.torqueUnit();
    const tuneTxt = U.press(rec.tune.boost).toFixed(U.pressDigits()) + ' ' + U.pressUnit() + ' · ' + (rec.tune.ign > 0 ? '+' : '') + rec.tune.ign + '° · ' + rec.tune.fuel;
    c.innerHTML = '<div class="card-h"><span>' + t('dyno_result') + '</span><span class="card-note">#' + pulls.list.length + ' · ' + tuneTxt + '</span></div>' +
      '<div class="rc-grid"><div class="rc-cell"><small>' + t('power') + '</small><b>' + Math.round(U.power(rec.hp)) + '<i>' + pu + '</i></b><span>@ ' + Math.round(rec.hpRpm) + ' ' + t('u_rpm') + '</span></div>' +
      '<div class="rc-cell"><small>' + t('torque') + '</small><b>' + Math.round(U.torque(rec.nm)) + '<i>' + tu + '</i></b><span>@ ' + Math.round(rec.nmRpm) + ' ' + t('u_rpm') + '</span></div></div>' +
      '<div class="rc-cmp"><span class="h"></span><span class="h">' + t('power') + '</span><span class="h">' + t('torque') + '</span>' +
      '<span>' + t('vs_prev') + '</span>' + delta(U.power(rec.hp), prev && U.power(prev.hp)) + delta(U.torque(rec.nm), prev && U.torque(prev.nm)) +
      '<span>' + t('vs_base') + '</span>' + delta(U.power(rec.hp), base && U.power(base.hp)) + delta(U.torque(rec.nm), base && U.torque(base.nm)) + '</div>';
  }
  let pullTimer = null;
  function showPullCard(rec, prev) {
    const c = $('pullCard');
    c.innerHTML = '<h4>' + t('pull_done') + '</h4><div class="pc-nums"><div><b>' + Math.round(U.power(rec.hp)) + '</b><small>' + U.powerUnit() + ' @ ' + Math.round(rec.hpRpm) + '</small></div><div><b>' + Math.round(U.torque(rec.nm)) + '</b><small>' + U.torqueUnit() + ' @ ' + Math.round(rec.nmRpm) + '</small></div></div>' +
      (prev ? '<div class="pc-d">' + t('vs_prev') + ': ' + delta(U.power(rec.hp), U.power(prev.hp)) + '</div>' : '');
    c.classList.add('show'); clearTimeout(pullTimer); pullTimer = setTimeout(function () { c.classList.remove('show'); }, 4200);
  }

  // ---------- acceleration timer (0-100, 100-200, 1/4 mile) ----------
  const accel = {
    armed: false, running: false, t0: 0, dist: 0, t100: null, t200: null, tq: null, best: { a: null, b: null, q: null }, last: null,
    reset: function () { this.armed = this.running = false; this.t100 = this.t200 = this.tq = null; this.dist = 0; renderAccel(); },
    step: function (s, dt) {
      const v = num(s.speedKmh);
      if (inputs.mode !== 'road' || s.dead) { this.running = false; this.armed = false; return; }
      if (!this.running && v < 0.8) this.armed = true;
      if (this.armed && !this.running && v >= 0.8 && num(s.throttle) > 0.5) { this.running = true; this.armed = false; this.t0 = num(s.t); this.dist = 0; this.t100 = this.t200 = this.tq = null; }
      if (!this.running) return;
      const el = num(s.t) - this.t0; this.dist += v / 3.6 * dt;
      if (this.t100 == null && v >= 100) { this.t100 = typeof s.zeroTo100 === 'number' && s.zeroTo100 > 0 ? s.zeroTo100 : el; if (!this.best.a || this.t100 < this.best.a) this.best.a = this.t100; }
      if (this.t200 == null && v >= 200 && this.t100 != null) { this.t200 = el - this.t100; if (!this.best.b || this.t200 < this.best.b) this.best.b = this.t200; }
      if (this.tq == null && this.dist >= 402.336) { this.tq = el; if (!this.best.q || this.tq < this.best.q) this.best.q = this.tq; }
      if (num(s.throttle) < 0.2 && v < 1) this.running = false;
      if (this.tq != null && (this.t200 != null || el > 40)) this.running = false;
    }
  };
  function fmtS(x) { return x == null ? '—' : x.toFixed(2) + ' s'; }
  function renderAccel(s) {
    const live = accel.running ? num(s && s.t) - accel.t0 : null;
    const a = accel.t100 != null ? accel.t100 : (live != null && num(s.speedKmh) < 100 ? live : null);
    $('t0100').textContent = a == null ? '—' : a.toFixed(2) + ' s';
    $('t100200').textContent = fmtS(accel.t200);
    $('tQuarter').textContent = fmtS(accel.tq);
    const c = $('accelCard');
    const cell = function (lbl, val, best, liveOn) { return '<div class="ac-cell"><small>' + lbl + '</small><b class="' + (liveOn ? 'live' : '') + '">' + (val == null ? '—' : val.toFixed(2)) + '</b><span>' + (best ? t('best') + ' ' + best.toFixed(2) : '&nbsp;') + '</span></div>'; };
    c.innerHTML = '<div class="card-h"><span>' + t('accel') + '</span><span class="card-note">' + (accel.running ? t('live_run') : (inputs.mode === 'road' ? '' : '')) + '</span></div>' +
      (accel.best.a || accel.running || accel.t100 ? '<div class="ac-grid">' + cell('0–100 ' + t('u_kmh'), a, accel.best.a, accel.running && accel.t100 == null) + cell('100–200', accel.t200, accel.best.b, false) + cell('¼ mi', accel.tq, accel.best.q, false) + '</div>' : '<div class="rc-empty">' + t('no_run') + '</div>');
  }

  // ---------- failure drama ----------
  const drama = {
    timer: null, prevScale: 1, active: false,
    start: function (s) {
      if (this.active) return; this.active = true;
      document.body.classList.add('is-dead');
      this.prevScale = app.timeScale; app.setTimeScale(0.12);
      $('vignette').classList.add('on'); $('viewPanel').classList.add('micro-shake');
      vibrate([60, 30, 120, 30, 220]);
      held.gas = held.kGas = false; held.hold = 0;
      const self = this;
      this.timer = setTimeout(function () {
        app.setTimeScale(self.prevScale || 1); syncTop();
        $('viewPanel').classList.remove('micro-shake'); $('vignette').classList.remove('on');
        const appEl = $('app'); appEl.classList.remove('shake'); void appEl.offsetWidth; appEl.classList.add('shake');
        const fx = $('failFx'); fx.classList.remove('go'); void fx.offsetWidth; fx.classList.add('go');
        setTimeout(function () { appEl.classList.remove('shake'); }, 850);
        openFailure(s, { time: fmtTime(s.t), peakRpm: peakRpm, peakHp: peakHp, onRepair: doRepair, def: def });
        self.active = false; self.timer = null;
      }, 1150);
      syncTop();
    },
    cancel: function () { if (this.timer) { clearTimeout(this.timer); this.timer = null; app.setTimeScale(this.prevScale || 1); } this.active = false; $('vignette').classList.remove('on'); $('viewPanel').classList.remove('micro-shake'); }
  };

  // ---------- context for modals ----------
  function ctx() { return { def: def, app: app, inputs: inputs, state: function () { return lastState; }, refresh: function () { configureGauges(); graph.setEngine(def); syncTuning(); fillHud(); buildHealth(); } }; }
  function fillHud() {
    if (!def) return;
    $('engCode').textContent = def.code || String(def.id || '').toUpperCase();
    $('hudName').textContent = engineName(def);
    $('hudCar').textContent = (en() ? (def.carEn || def.car) : def.car) || '';
    $('turboBtnLbl').textContent = t(def.supercharger ? 'setup_sc' : 'setup_turbo');
    const tb = document.querySelector('[data-setup="turbo"]'); if (tb) tb.disabled = !(def.turbo || def.supercharger);
  }
  function relabel() {
    applyI18n(document); fillEngineSelect(); configureGauges(); buildFuel(); buildHealth(); syncTuning(); syncTop(); syncAM(); fillHud(); syncVol();
    setMode(uiMode); renderResult(pulls.list[pulls.list.length - 1] || null, pulls.list[pulls.list.length - 2] || null); renderAccel(lastState);
    document.title = 'Engine Lab — ' + t('brand_sub');
  }
  onLangChange(relabel); onUnitsChange(function () { configureGauges(); syncTuning(); graph.clearTrail(); renderResult(pulls.list[pulls.list.length - 1] || null, pulls.list[pulls.list.length - 2] || null); });

  // ---------- per-frame ----------
  function fmtTime(sec) { sec = Math.max(0, num(sec)); const m = Math.floor(sec / 60), s = Math.floor(sec - m * 60); return (m < 10 ? '0' : '') + m + ':' + (s < 10 ? '0' : '') + s; }
  let wasKnock = false, lastKnockVib = 0, lastGear = null, bovT = 0;
  function update(s, dt) {
    s = s || {}; lastState = s;
    const simDt = app.running ? dt * app.timeScale : 0;
    const off = !!app.engineOff;
    const gasT = (held.gas || held.kGas) ? 1 : held.hold;
    const gasEff = (!s.dead && !off) ? gasT : 0;
    inputs.throttle += (gasEff - inputs.throttle) * Math.min(1, dt * (gasEff > inputs.throttle ? 14 : 18));
    const brT = (held.brake || held.kBrake) ? 1 : 0;
    inputs.brake += (brT - inputs.brake) * Math.min(1, dt * 16);
    if (inputs.throttle < 0.002) inputs.throttle = 0; if (inputs.brake < 0.002) inputs.brake = 0;
    $('btnGas').style.setProperty('--v', inputs.throttle.toFixed(3)); $('btnBrake').style.setProperty('--v', inputs.brake.toFixed(3));
    const thrShown = num(s.throttle, inputs.throttle);
    $('pbThr').style.height = Math.round(thrShown * 100) + '%'; $('pkThr').style.bottom = 'calc(' + Math.round(thrShown * 100) + '% - 9px)';
    $('pbBrake').style.height = Math.round(inputs.brake * 100) + '%'; $('pkBrake').style.bottom = 'calc(' + Math.round(inputs.brake * 100) + '% - 9px)';

    const rpm = num(s.rpm), hp = num(s.powerHp, num(s.powerKw) * 1.36), nm = num(s.torqueNm);
    if (rpm > peakRpm) peakRpm = rpm; if (hp > peakHp) peakHp = hp;
    const gear = num(s.gear, 0), gtxt = gear <= 0 ? 'N' : String(gear);
    const lim = num(def && def.limiterRpm, 7000);
    const nearLim = !s.dead && (s.limiter || rpm > lim - 120);
    tach.draw(rpm, dt, { text: String(Math.round(rpm / 10) * 10), tremble: nearLim ? 1.6 : (s.knock ? 0.6 : 0), textColor: s.limiter ? '#ff5a4a' : null,
      lamps: [{ key: 'knock', label: 'KNOCK', color: '#ff2a1f', on: !!s.knock }] });
    const spd = U.speed(num(s.speedKmh));
    speedo.draw(spd, dt, { text: String(Math.round(spd)), unit: U.speedUnit(), lamps: [{ key: 'slip', label: 'SLIP', color: '#ffc21a', on: !!s.slip }] });
    const b = num(s.boostBar); if (b > peakBoost) peakBoost = b;
    gBoost.draw(U.press(b), dt, { text: U.press(b).toFixed(U.isPsi() ? 1 : 2), unit: U.pressUnit() });
    const op = num(s.oilBar);
    gOilP.draw(U.press(op), dt, { text: U.press(op).toFixed(U.isPsi() ? 0 : 1), unit: U.pressUnit() });
    const ot = U.temp(num(s.oilC, 90)); gOilT.draw(ot, dt, { text: String(Math.round(ot)), unit: U.tempUnit() });
    const eg = U.temp(num(s.egtC, 300)); gEgt.draw(eg / 100, dt, { text: String(Math.round(eg)), unit: U.tempUnit(), textColor: num(s.egtC) > num(def && def.limits && def.limits.maxEgtC, 980) ? '#ff5a4a' : null });

    graph.push(simDt, s); graph.draw(s);
    fuelUsedL += num(s.fuelLph) / 3600 * simDt;

    // knock haptic
    if (s.knock && !wasKnock && performance.now() - lastKnockVib > 400) { vibrate(14); lastKnockVib = performance.now(); }
    wasKnock = !!s.knock;
    // firing order glow
    const fc = typeof s.firingCyl === 'number' ? s.firingCyl : -1;
    if (fc !== lastFiring && fc >= 0) { glow[fc] = 1; lastFiring = fc; }
    const decay = Math.exp(-dt * (rpm > 3000 ? 14 : 9));
    const dmgC = (s.damage && Array.isArray(s.damage.cyl)) ? s.damage.cyl : [];
    const spinning = rpm > 60 && s.running !== false;
    for (let i = 0; i < cylEls.length; i++) {
      const el = cylEls[i]; if (!el) continue;
      if (fc === i && !s.dead && spinning) glow[i] = 1; else glow[i] *= decay;
      el.style.setProperty('--g', (s.dead || !spinning ? 0 : glow[i]).toFixed(2));
      const d = clamp(num(dmgC[i]), 0, 1);
      el.classList.toggle('dmg', d > 0.3 && d < 1);
      el.classList.toggle('dead', d >= 1 || !!(s.dead && s.failure && s.failure.cyl === i));
    }
    // gear pop
    if (lastGear !== gear) { const gd = $('gearDisp'); gd.classList.remove('shift'); void gd.offsetWidth; gd.classList.add('shift'); lastGear = gear; }
    if ((s.events || []).indexOf('blowoff') >= 0 || s.blowoff) bovT = 0.4;
    bovT -= dt;
    trackPull(s); accel.step(s, simDt);

    roTimer -= dt;
    if (roTimer <= 0) {
      roTimer = 1 / 12;
      syncTuning();
      $('ledBov').classList.toggle('on', bovT > 0);
      $('simTimerTxt').textContent = fmtTime(s.t);
      $('fuelUsed').textContent = fuelUsedL.toFixed(2) + ' ' + (getUnits() === 'imperial' ? 'gal' : 'L');
      const st = s.dead ? 'dead' : !app.running ? 'paused' : s.cranking ? 'cranking' : (s.running === false || off) ? 'off' : 'on';
      $('runDot').className = 'run-dot' + (st === 'dead' ? ' dead' : st === 'paused' ? ' paused' : st === 'off' ? ' off' : '');
      $('runLbl').textContent = t({ dead: 'dead_s', paused: 'paused_s', cranking: 'cranking', off: 'stopped', on: 'running' }[st]);
      const ignOn = s.ignitionOn !== false && !off;
      let volts = s.cranking ? 10.2 + Math.random() * 0.4 : (s.running !== false && !off && !s.dead) ? 14.1 + Math.sin(num(s.t) * 0.7) * 0.08 : ignOn ? 12.3 : 12.6;
      if (isFinite(s.batteryV)) volts = num(s.batteryV);
      $('battV').textContent = volts.toFixed(1) + ' V';
      $('indBatt').className = 'ind ' + (volts < 11.0 ? 'alert' : volts < 12.0 || ((s.running === false || s.dead || off) && ignOn) ? 'warn' : 'ok');
      // critical missing part (no injectors / pump / ECU...)
      const fault = s.partsFault || null;
      if (fault !== lastFault) { lastFault = fault; if (fault && !seenWarn.has('parts_fault')) toast(en() ? (fault.textEn || fault.textRu) : (fault.textRu || fault.textEn), 'crit', 'parts_fault'); }
      if ($('faultChip')) { const fc = $('faultChip'); fc.hidden = !fault; if (fault) fc.textContent = en() ? (fault.textEn || fault.textRu) : (fault.textRu || fault.textEn); }
      const minOil = num(def && def.limits && def.limits.minOilBarAtHigh, 1.5);
      const oilAlert = (rpm > 2000 && op < minOil) || (ignOn && (s.running === false || s.dead) && op < 0.3);
      $('indOil').className = 'ind ' + (oilAlert ? 'alert' : op < minOil + 0.5 && rpm > 2000 ? 'warn' : 'ok');
      $('gearVal').textContent = gtxt;
      const nG = (def && def.gearbox && def.gearbox.ratios) ? def.gearbox.ratios.length : 6;
      $('gearNext').textContent = gear < nG ? '→ ' + (gear + 1) : '';
      const lt = $('limTxt'); lt.textContent = 'LIM ' + Math.round(lim); lt.classList.toggle('hot', !!s.limiter);
      $('massTxt').textContent = Math.round(U.mass(num(s.massKg, num(def && def.body && def.body.massKg)))) + ' ' + U.massUnit();
      $('lcdNow').textContent = U.press(b).toFixed(U.pressDigits()); $('lcdPeak').textContent = U.press(peakBoost).toFixed(U.pressDigits());
      $('foAng').textContent = Math.round(num(s.crankAngleDeg)) + '°';
      const pk = s.dynoPeak && isFinite(s.dynoPeak.hp) && s.dynoPeak.hp > 0 ? s.dynoPeak : null;
      $('lgHp').textContent = Math.round(U.power(pk ? pk.hp : hp)) + ' ' + (getPref('power') === 'kw' ? 'kW' : 'PS');
      $('lgNm').textContent = Math.round(U.torque(pk ? pk.nm : nm)) + ' ' + U.torqueUnit();
      const dsl = !!(def && (def.isDiesel || def.timingKind === 'injection'));
      setRg('torque', t('torque'), String(Math.round(U.torque(nm))), U.torqueUnit(), 0);
      setRg('power', t('power'), String(Math.round(U.power(hp))), U.powerUnit(), 0);
      const fl = U.fuel(num(s.fuelLph)); setRg('fuel_use', t('fuel_use'), fl.toFixed(1), U.fuelUnit(), 0);
      const lam = num(s.lambda, num(s.afr, 14.7) / 14.7), duty = num(s.injectorDuty);
      const leanLv = dsl ? (lam < 1.15 ? 2 : lam < 1.3 ? 1 : 0) : (lam > 1.02 && num(s.throttle) > 0.7 ? 2 : 0);
      setRg('afr', 'AFR', s.running === false && rpm < 100 ? '—' : num(s.afr).toFixed(1), '', duty >= 0.98 ? 2 : leanLv, duty >= 0.98 ? 'INJ MAX' : '');
      const cool = U.temp(num(s.coolantC, 85)); const maxC = num(def && def.limits && def.limits.maxCoolantC, 118);
      setRg('coolant_r', t('coolant_r'), String(Math.round(cool)), U.tempUnit(), num(s.coolantC) > maxC ? 2 : num(s.coolantC) > maxC - 8 ? 1 : 0);
      setRg('inj_r', t('inj_r'), String(Math.round(duty * 100)), '%', duty > 0.95 ? 2 : duty > 0.85 ? 1 : 0);
      setRg('timing', t(dsl ? 'inj_timing' : 'timing'), num(s.ignitionDeg).toFixed(1), '°', 0);
      const kr = num(s.knockRetardDeg); setRg('knock_adj', t('knock_adj'), (kr > 0.05 ? '−' : '') + kr.toFixed(1), '°', s.knock ? 2 : kr > 0.5 ? 1 : 0);
      $('chipLaunch').classList.toggle('show', !!s.launchActive);
      $('ecuNote').textContent = (num(inputs.ignitionOffsetDeg) ? (num(inputs.ignitionOffsetDeg) > 0 ? '+' : '') + inputs.ignitionOffsetDeg + '° · ' : '') + num(s.ignitionDeg).toFixed(1) + '°';
      updateHealth(s); renderAccel(s); syncStop();
    }
    handleWarnings(s, dt);
    if (s.dead && !wasDead) { wasDead = true; drama.start(s); }
    if (!s.dead && wasDead) hideFailState();
  }

  function setEngine(d) {
    def = d || {}; peakRpm = 0; peakHp = 0; peakBoost = 0; lastFiring = -1; pulls.list = []; pulls.base = null; pulls.active = false;
    hideFailState(); clearWarnings(); accel.best = { a: null, b: null, q: null }; accel.reset();
    const idx = (app.engines || []).indexOf(app.engineSource); if (idx >= 0) sel.value = String(idx);
    tOil.checked = !!inputs.oilCooler;
    graph.setEngine(def); buildFiring(); buildFuel(); buildHealth(); configureGauges(); syncTuning(); fillHud();
    renderResult(null); renderAccel(lastState);
    if (app.garage) app.garage.setEngine(def);
  }

  relabel(); setMode('dyno');
  return { setEngine: setEngine, update: update, syncTop: syncTop, setMode: setMode, showCoach: showCoach, afterReset: afterReset, get mode() { return uiMode; } };
}
