// Engine Lab — setup modals, boost target, units & graphs, failure modal.
import { t, getLang, pick, engineName } from './i18n.js';
import { U, getUnits, setUnits, getPref, setPref } from './units.js';

const num = function (v, d) { return (typeof v === 'number' && isFinite(v)) ? v : (d == null ? 0 : d); };
const clamp = function (v, a, b) { return v < a ? a : v > b ? b : v; };
const esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
const en = function () { return getLang() === 'en'; };
let cur = null; // { id, back, close, raf }

export function currentModal() { return cur ? cur.id : null; }
export function closeModal() {
  if (!cur) return; const c = cur; cur = null;
  if (c.raf) cancelAnimationFrame(c.raf);
  c.back.classList.remove('show');
  setTimeout(function () { c.back.remove(); }, 260);
  if (c.onClose) try { c.onClose(); } catch (e) { console.warn(e); }
}
function open(o) {
  closeModal();
  const root = document.getElementById('modalRoot');
  const back = document.createElement('div'); back.className = 'modal-back ' + (o.backCls || '');
  back.innerHTML = o.raw ? o.raw : '<div class="modal ' + (o.cls || '') + '" role="dialog" aria-modal="true">' +
    '<div class="modal-h"><span class="mh-ico">' + (o.icon || '') + '</span><div style="flex:1;min-width:0"><h3>' + esc(o.title) + '</h3>' + (o.sub ? '<small>' + esc(o.sub) + '</small>' : '') + '</div><button class="modal-x" aria-label="close">×</button></div>' +
    '<div class="modal-b"></div>' + (o.footer ? '<div class="modal-f"></div>' : '') + '</div>';
  root.appendChild(back);
  const c = { id: o.id, back: back, onClose: o.onClose };
  cur = c;
  if (!o.raw) {
    const body = back.querySelector('.modal-b');
    if (typeof o.body === 'string') body.innerHTML = o.body; else if (o.body) body.appendChild(o.body);
    back.querySelector('.modal-x').addEventListener('click', closeModal);
    if (o.footer) { const f = back.querySelector('.modal-f'); o.footer.forEach(function (b) { const el = document.createElement('button'); el.className = 'btn ' + (b.cls || ''); el.textContent = b.label; el.addEventListener('click', b.onClick); f.appendChild(el); }); }
  }
  if (o.dismissable !== false) back.addEventListener('pointerdown', function (e) { if (e.target === back) closeModal(); });
  requestAnimationFrame(function () { back.classList.add('show'); });
  if (o.tick) { const loop = function () { if (cur !== c) return; try { o.tick(back); } catch (e) { console.warn(e); } c.raf = requestAnimationFrame(loop); }; c.raf = requestAnimationFrame(loop); }
  return back;
}
const ICO = {
  engine: '<svg viewBox="0 0 24 24"><path d="M4 9h3l2-2h5l2 2h2v3h2v-2h1v6h-1v-2h-2v3h-3l-2 2H8l-2-2H4z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/></svg>',
  turbo: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="7" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M12 5c2 3 2 4 0 7s-2 4 0 7M5 12c3-2 4-2 7 0s4 2 7 0" fill="none" stroke="currentColor" stroke-width="1.3"/></svg>',
  gear: '<svg viewBox="0 0 24 24"><path d="M6 5v14M12 5v14M18 5v7H6" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>',
  body: '<svg viewBox="0 0 24 24"><path d="M3 15l2-5c.4-1 1-1.5 2-1.5h8c1 0 1.7.6 2.2 1.4L20 13h1v3h-2M5 16H3v-1M8 16h8" fill="none" stroke="currentColor" stroke-width="1.5"/><circle cx="6.5" cy="16.5" r="1.8" fill="none" stroke="currentColor" stroke-width="1.5"/><circle cx="17.5" cy="16.5" r="1.8" fill="none" stroke="currentColor" stroke-width="1.5"/></svg>',
  wheel: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="1.6"/><circle cx="12" cy="12" r="3" fill="none" stroke="currentColor" stroke-width="1.4"/></svg>',
  ecu: '<svg viewBox="0 0 24 24"><rect x="5" y="5" width="14" height="14" rx="2" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M8 15l3-4 2 2 3-5" fill="none" stroke="currentColor" stroke-width="1.5"/></svg>',
  units: '<svg viewBox="0 0 24 24"><path d="M4 18h16M4 18V6M8 18v-3M12 18v-6M16 18v-9" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>'
};

// ---- small builders ----
function el(html) { const d = document.createElement('div'); d.innerHTML = html; return d; }
function field(label, value, unit, opts) {
  opts = opts || {};
  return '<div class="field"><label>' + esc(label) + (opts.hint ? '<small>' + esc(opts.hint) + '</small>' : '') + '</label><div class="inp">' +
    (opts.ro ? '<span class="ro-val">' + esc(value) + '</span>' : '<input type="number" inputmode="decimal" step="' + (opts.step || 'any') + '" data-k="' + opts.key + '" value="' + esc(value) + '">') +
    '<span class="u">' + esc(unit || '') + '</span></div></div>';
}
function radios(name, items, val) {
  return '<div class="radio-list">' + items.map(function (it) {
    return '<label class="radio"><input type="radio" name="' + name + '" value="' + esc(it.v) + '"' + (it.v === val ? ' checked' : '') + '><span class="rd"></span><span class="rl"><b>' + esc(it.l) + '</b>' + (it.s ? '<small>' + esc(it.s) + '</small>' : '') + '</span></label>';
  }).join('') + '</div>';
}
function peakOf(def) {
  let pn = 0, pnr = 0, pk = 0, pkr = 0;
  (Array.isArray(def.torqueCurve) ? def.torqueCurve : []).forEach(function (p) { const kw = p[1] * p[0] / 9549; if (p[1] > pn) { pn = p[1]; pnr = p[0]; } if (kw > pk) { pk = kw; pkr = p[0]; } });
  return { nm: pn, nmRpm: pnr, kw: pk, kwRpm: pkr, ps: pk * 1.3596 };
}
function bindInputs(root, map) {
  root.querySelectorAll('input[data-k]').forEach(function (inp) {
    inp.addEventListener('input', function () { const v = parseFloat(inp.value); if (!isFinite(v)) return; const fn = map[inp.dataset.k]; if (fn) fn(v, inp); });
  });
}
function stockBtn(ctx, after) {
  return { label: t('stock_btn'), cls: 'ghost', onClick: function () { const sd = ctx.app.stockDef && ctx.app.stockDef(); if (sd) after(sd); ctx.refresh(); closeModal(); } };
}

// ---- public: setup modal by kind ----
export function openSetup(kind, ctx) {
  const def = ctx.def; if (!def) return;
  const f = SETUPS[kind]; if (f) f(def, ctx);
}

const SETUPS = {
  menu: function (def, ctx) {
    const items = [['engine', 'setup_engine', ICO.engine], [def.supercharger ? 'turbo' : 'turbo', def.supercharger ? 'setup_sc' : 'setup_turbo', ICO.turbo], ['gearbox', 'setup_gearbox', ICO.gear], ['body', 'setup_body', ICO.body], ['wheels', 'setup_wheels', ICO.wheel], ['ecu', 'setup_ecu', ICO.ecu], ['units', 'units_graphs', ICO.units]];
    const body = el('<div class="radio-list">' + items.map(function (it) { const dis = it[0] === 'turbo' && !(def.turbo || def.supercharger); return '<button class="radio menu-item" data-k="' + it[0] + '"' + (dis ? ' disabled style="opacity:.4"' : '') + '><span class="mh-ico">' + it[2] + '</span><span class="rl"><b>' + esc(t(it[1])) + '</b></span><span style="margin-left:auto;color:#777">›</span></button>'; }).join('') + '</div>');
    body.querySelectorAll('.menu-item').forEach(function (b) { b.addEventListener('click', function () { if (b.disabled) return; closeModal(); setTimeout(function () { openSetup(b.dataset.k, ctx); }, 10); }); });
    open({ id: 'menu', title: t('menu'), sub: engineName(def), icon: ICO.units, body: body, footer: [{ label: t('close'), cls: 'cyan', onClick: closeModal }] });
  },
  engine: function (def, ctx) {
    const pk = peakOf(def);
    const list = (ctx.app.engines || []).map(function (e, i) { return { v: String(i), l: engineName(e), s: (en() ? (e.carEn || e.car) : e.car) || '' }; });
    const curIdx = String(Math.max(0, (ctx.app.engines || []).indexOf(ctx.app.engineSource)));
    const asp = def.aspiration ? t('asp_' + def.aspiration) : '—';
    const fs = def.fuelSystem ? t('fs_' + def.fuelSystem) : '—';
    const rows = [
      [t('car'), (en() ? (def.carEn || def.car) : def.car) || '—'],
      [t('layout'), (def.layout || '') + (def.bankAngleDeg ? ' ' + def.bankAngleDeg + '°' : '') + ' · ' + num(def.cylinders) + ' ' + t('cyl').toLowerCase()],
      [t('bore_stroke'), getUnits() === 'imperial' ? U.len(num(def.boreMm)).toFixed(2) + ' × ' + U.len(num(def.strokeMm)).toFixed(2) + ' ' + t('u_in') : num(def.boreMm) + ' × ' + num(def.strokeMm) + ' ' + t('u_mm')],
      [t('displacement'), num(def.displacementCc) + ' ' + t('u_cc')],
      [t('compression'), num(def.compression).toFixed(1) + ' : 1'],
      [t('firing_order'), (def.firingOrder || []).join('-')],
      [t('valves'), String(num(def.valvesPerCyl, 4)) + ' (' + num(def.valvesPerCyl, 4) * num(def.cylinders) + ')'],
      [t('fuel_system'), fs], [t('aspiration'), asp],
      [t('idle'), num(def.idleRpm) + ' ' + t('u_rpm')], [t('redline'), num(def.redlineRpm) + ' ' + t('u_rpm')],
      [t('limiter'), num(def.limiterRpm) + ' ' + t('u_rpm')], [t('hard_limit'), num(def.revLimitHard) + ' ' + t('u_rpm')]
    ];
    const body = el('<div class="sect">' + t('engine') + '</div>' + radios('eng', list, curIdx) +
      '<div class="sect">' + (en() ? 'Specs' : 'Характеристики') + '</div>' +
      '<div class="spec-hero"><div><b>' + Math.round(U.power(pk.kw * 1.341)) + '</b><small>' + U.powerUnit() + ' @ ' + pk.kwRpm + '</small></div><div><b>' + Math.round(U.torque(pk.nm)) + '</b><small>' + U.torqueUnit() + ' @ ' + pk.nmRpm + '</small></div><div><b>' + (num(def.displacementCc) / 1000).toFixed(1) + '</b><small>' + (en() ? 'litres' : 'литра') + '</small></div></div>' +
      '<div class="spec">' + rows.map(function (r) { return '<div>' + esc(r[0]) + '</div><div>' + esc(r[1]) + '</div>'; }).join('') + '</div>' +
      (def.notes || def.noteRu ? '<p class="note">' + esc(en() ? (def.notesEn || def.notes || '') : (def.noteRu || def.notes || '')) + '</p>' : ''));
    body.querySelectorAll('input[name=eng]').forEach(function (r) { r.addEventListener('change', function () { ctx.app.setEngineIndex(parseInt(r.value, 10) || 0); closeModal(); }); });
    open({ id: 'engine', title: t('setup_engine'), sub: engineName(def), icon: ICO.engine, body: body, footer: [{ label: t('close'), cls: 'cyan', onClick: closeModal }] });
  },
  turbo: function (def, ctx) {
    const sc = !def.turbo && (def.supercharger || def.aspiration === 'supercharger');
    const ch = def.turbo || def.supercharger || {};
    const P = function (b) { return U.press(num(b)).toFixed(U.pressDigits()); };
    let h = '<div class="sect">' + t(sc ? 'supercharger' : 'turbo') + (ch.name || ch.type ? ' · ' + esc(ch.name || ch.type) : '') + '</div>';
    h += field(t('boost_target'), P(ctx.inputs.boostTarget), U.pressUnit(), { key: 'target', step: U.isPsi() ? 0.5 : 0.05 });
    h += field(t('max_boost'), P(ch.maxBoostBar), U.pressUnit(), { key: 'max', step: U.isPsi() ? 0.5 : 0.05, hint: en() ? 'what the charger can physically make' : 'сколько нагнетатель может выдать' });
    h += field(t('stock_boost'), P(def.stockBoostBar), U.pressUnit(), { ro: true });
    h += field(t('safe_boost'), P(def.maxSafeBoostBar), U.pressUnit(), { ro: true, hint: en() ? 'above this the engine is living on borrowed time' : 'выше — двигатель живёт в долг' });
    if (ch.spoolRpm) h += field(t('spool'), ch.spoolRpm, t('u_rpm'), { ro: true });
    if (ch.fullBoostRpm) h += field(en() ? 'Full boost from' : 'Полный наддув с', ch.fullBoostRpm, t('u_rpm'), { ro: true });
    h += '<p class="note">' + (en() ? 'Boost multiplies torque — and cylinder pressure. Watch KNOCK, EGT and injector duty.' : 'Наддув умножает момент — и давление в цилиндре. Следи за KNOCK, EGT и загрузкой форсунок.') + '</p>';
    const body = el(h);
    const fromU = function (v) { return U.isPsi() ? v / 14.5038 : v; };
    bindInputs(body, {
      target: function (v) { ctx.inputs.boostTarget = Math.round(clamp(fromU(v), 0, 4) * 100) / 100; ctx.refresh(); },
      max: function (v) { if (def.turbo) def.turbo.maxBoostBar = clamp(fromU(v), 0.1, 4); else if (def.supercharger) def.supercharger.maxBoostBar = clamp(fromU(v), 0.1, 4); ctx.refresh(); }
    });
    open({ id: 'turbo', title: t(sc ? 'setup_sc' : 'setup_turbo'), sub: engineName(def), icon: ICO.turbo, body: body,
      footer: [stockBtn(ctx, function (sd) { ctx.inputs.boostTarget = num(sd.stockBoostBar); if (def.turbo && sd.turbo) def.turbo.maxBoostBar = sd.turbo.maxBoostBar; if (def.supercharger && sd.supercharger) def.supercharger.maxBoostBar = sd.supercharger.maxBoostBar; }), { label: t('close'), cls: 'cyan', onClick: closeModal }] });
  },
  boost: function (def, ctx) {
    const ch = def.turbo || def.supercharger || {};
    const max = num(ch.maxBoostBar, num(def.maxSafeBoostBar, 1)) * 1.3;
    const raw = '<div class="modal boost-modal" role="dialog"><div class="modal-h"><span class="mh-ico">' + ICO.turbo + '</span><div style="flex:1"><h3>' + t('boost_target') + '</h3><small>' + esc(engineName(def)) + '</small></div><button class="modal-x">×</button></div>' +
      '<div class="modal-b"><div class="bt-big"><button class="bt-pm" data-d="-1">−</button><div class="bt-val"><b id="btV">—</b><small id="btU"></small></div><button class="bt-pm" data-d="1">+</button></div>' +
      '<div class="bt-scale"><div class="bt-zone"></div><div class="bt-mark stock"></div><div class="bt-mark safe"></div><div class="bt-cur"></div></div>' +
      '<div class="bt-legend"><span><i class="z ok"></i>' + t('stock') + ' <b id="btS"></b></span><span><i class="z warn"></i>' + (en() ? 'safe' : 'безоп.') + ' <b id="btSafe"></b></span><span><i class="z crit"></i>max <b id="btM"></b></span></div>' +
      '<div class="bt-live">' + (en() ? 'Actual boost now' : 'Фактический наддув') + ': <b id="btLive">—</b></div></div>' +
      '<div class="modal-f"><button class="btn ghost" id="btStock">' + t('stock_btn') + '</button><button class="btn cyan" id="btOk">OK</button></div></div>';
    const back = open({ id: 'boost', raw: raw, tick: function (b) { const s = ctx.state() || {}; b.querySelector('#btLive').textContent = U.press(num(s.boostBar)).toFixed(U.pressDigits()) + ' ' + U.pressUnit(); } });
    const P = function (v) { return U.press(v).toFixed(U.pressDigits()); };
    const pos = function (v) { return clamp(v / max, 0, 1) * 100 + '%'; };
    back.querySelector('.bt-mark.stock').style.left = pos(num(def.stockBoostBar));
    back.querySelector('.bt-mark.safe').style.left = pos(num(def.maxSafeBoostBar, max));
    back.querySelector('.bt-zone').style.background = 'linear-gradient(90deg, #1f7a52 0%, #1f7a52 ' + pos(num(def.stockBoostBar)) + ', #b07a10 ' + pos(num(def.maxSafeBoostBar, max)) + ', #b02020 100%)';
    back.querySelector('#btS').textContent = P(num(def.stockBoostBar)); back.querySelector('#btSafe').textContent = P(num(def.maxSafeBoostBar, max)); back.querySelector('#btM').textContent = P(max);
    const sync = function () {
      const v = num(ctx.inputs.boostTarget);
      back.querySelector('#btV').textContent = P(v); back.querySelector('#btU').textContent = U.pressUnit();
      back.querySelector('.bt-cur').style.left = pos(v);
      back.querySelector('#btV').style.color = v > num(def.maxSafeBoostBar, max) ? '#ff4d4d' : v > num(def.stockBoostBar) + 0.04 ? '#ffb020' : '#39d0ff';
      ctx.refresh();
    };
    back.querySelectorAll('.bt-pm').forEach(function (b) {
      let timer = null;
      const stepIt = function () { ctx.inputs.boostTarget = Math.round(clamp(num(ctx.inputs.boostTarget) + parseInt(b.dataset.d, 10) * 0.05, 0, max) * 100) / 100; sync(); };
      b.addEventListener('pointerdown', function (e) { e.preventDefault(); stepIt(); timer = setInterval(stepIt, 140); });
      const stop = function () { if (timer) clearInterval(timer); timer = null; };
      b.addEventListener('pointerup', stop); b.addEventListener('pointerleave', stop); b.addEventListener('pointercancel', stop);
    });
    const scale = back.querySelector('.bt-scale');
    const drag = function (e) { const r = scale.getBoundingClientRect(); const f = clamp((e.clientX - r.left) / r.width, 0, 1); ctx.inputs.boostTarget = Math.round(f * max * 20) / 20; sync(); };
    scale.addEventListener('pointerdown', function (e) { drag(e); try { scale.setPointerCapture(e.pointerId); } catch (_) {} scale.onpointermove = drag; });
    scale.addEventListener('pointerup', function () { scale.onpointermove = null; });
    back.querySelector('.modal-x').addEventListener('click', closeModal);
    back.querySelector('#btOk').addEventListener('click', closeModal);
    back.querySelector('#btStock').addEventListener('click', function () { ctx.inputs.boostTarget = num(def.stockBoostBar); sync(); });
    sync();
  },
  gearbox: function (def, ctx) {
    const gb = def.gearbox || {}; const ratios = Array.isArray(gb.ratios) ? gb.ratios : [];
    const r = num(def.tyre && def.tyre.radiusM, 0.32);
    const vmax = function (ratio) { return num(def.redlineRpm, 6000) / (ratio * num(gb.finalDrive, 4)) / 60 * 2 * Math.PI * r * 3.6; };
    let h = '<div class="sect">' + esc(gb.name || t('gearbox')) + '</div><div class="sect" style="margin-top:6px">' + t('ratios') + ' <span style="float:right;text-transform:none;letter-spacing:0">' + t('vmax_gear') + '</span></div>';
    ratios.forEach(function (q, i) { h += '<div class="ratio-row"><b>' + (i + 1) + '</b><input type="number" inputmode="decimal" step="0.01" data-k="r' + i + '" value="' + q + '"><span data-v="' + i + '"></span></div>'; });
    h += '<div class="gear-count"><button class="btn" id="gDel">' + t('del_gear') + '</button><button class="btn" id="gAdd">' + t('add_gear') + '</button></div>';
    h += field(t('final_drive'), num(gb.finalDrive), '', { key: 'fd', step: 0.01 });
    h += field(t('shift_time'), num(gb.shiftTimeMs), t('ms'), { key: 'st', step: 10 });
    h += field(t('max_torque'), Math.round(U.torque(num(gb.maxTorqueNm))), U.torqueUnit(), { ro: true, hint: en() ? 'exceed it and the box will tell you' : 'превысишь — коробка даст знать' });
    const body = el(h);
    const syncV = function () { ratios.forEach(function (q, i) { const s = body.querySelector('[data-v="' + i + '"]'); if (s) s.textContent = Math.round(U.speed(vmax(q))) + ' ' + U.speedUnit(); }); };
    const map = { fd: function (v) { gb.finalDrive = clamp(v, 1.5, 7); syncV(); }, st: function (v) { gb.shiftTimeMs = clamp(v, 20, 2000); } };
    ratios.forEach(function (_, i) { map['r' + i] = function (v) { ratios[i] = clamp(v, 0.3, 7); syncV(); }; });
    bindInputs(body, map); syncV();
    body.querySelector('#gAdd').addEventListener('click', function () { if (ratios.length >= 10) return; const last = ratios[ratios.length - 1] || 1; const prev = ratios[ratios.length - 2] || last * 1.3; ratios.push(Math.round(Math.max(0.35, last * last / prev) * 100) / 100); SETUPS.gearbox(def, ctx); });
    body.querySelector('#gDel').addEventListener('click', function () { if (ratios.length <= 1) return; ratios.pop(); if (ctx.state && ctx.app.gearDown) { const s = ctx.state(); if (s && s.gear > ratios.length) ctx.app.gearDown(); } SETUPS.gearbox(def, ctx); });
    open({ id: 'gearbox', title: t('setup_gearbox'), sub: gb.name || '', icon: ICO.gear, body: body,
      footer: [stockBtn(ctx, function (sd) { if (sd.gearbox) { gb.finalDrive = sd.gearbox.finalDrive; gb.shiftTimeMs = sd.gearbox.shiftTimeMs; ratios.length = 0; (sd.gearbox.ratios || []).forEach(function (q) { ratios.push(q); }); } }), { label: t('close'), cls: 'cyan', onClick: closeModal }] });
  },
  body: function (def, ctx) {
    const b = def.body || (def.body = {});
    let h = '<div class="sect">' + esc(b.name || t('setup_body')) + '</div>';
    h += field(t('body_mass'), Math.round(U.mass(num(b.massKg))), U.massUnit(), { key: 'm', step: 10, hint: en() ? 'kerb weight, driver added by the sim' : 'снаряжённая, водителя добавит симулятор' });
    h += field(t('cd'), num(b.cd), '', { key: 'cd', step: 0.01 });
    h += field(t('frontal'), num(b.frontalAreaM2), t('u_m2'), { key: 'a', step: 0.05 });
    h += field(t('drive'), b.drive || '—', '', { ro: true });
    const body = el(h);
    bindInputs(body, {
      m: function (v) { b.massKg = clamp(getUnits() === 'imperial' ? v / 2.20462 : v, 300, 6000); ctx.refresh(); },
      cd: function (v) { b.cd = clamp(v, 0.1, 1.5); }, a: function (v) { b.frontalAreaM2 = clamp(v, 0.8, 6); }
    });
    open({ id: 'body', title: t('setup_body'), sub: (en() ? (def.carEn || def.car) : def.car) || '', icon: ICO.body, body: body,
      footer: [stockBtn(ctx, function (sd) { if (sd.body) { b.massKg = sd.body.massKg; b.cd = sd.body.cd; b.frontalAreaM2 = sd.body.frontalAreaM2; } }), { label: t('close'), cls: 'cyan', onClick: closeModal }] });
  },
  wheels: function (def, ctx) {
    const ty = def.tyre || (def.tyre = {});
    let h = '<div class="sect">' + t('setup_wheels') + '</div>';
    h += field(t('tyre_size'), ty.size || '—', '', { ro: true });
    h += field(t('radius'), num(ty.radiusM), t('u_m'), { key: 'r', step: 0.001 });
    h += field(t('grip'), num(ty.mu, 1), '', { key: 'mu', step: 0.05, hint: en() ? 'street ≈ 0.9–1.0 · semi-slick ≈ 1.2' : 'дорожные ≈ 0.9–1.0 · полуслик ≈ 1.2' });
    const body = el(h);
    bindInputs(body, { r: function (v) { ty.radiusM = clamp(v, 0.2, 0.6); }, mu: function (v) { ty.mu = clamp(v, 0.3, 2); } });
    open({ id: 'wheels', title: t('setup_wheels'), sub: ty.size || '', icon: ICO.wheel, body: body,
      footer: [stockBtn(ctx, function (sd) { if (sd.tyre) { ty.radiusM = sd.tyre.radiusM; ty.mu = sd.tyre.mu; } }), { label: t('close'), cls: 'cyan', onClick: closeModal }] });
  },
  ecu: function (def, ctx) {
    const dsl = !!def.isDiesel;
    const map = (dsl ? (def.injectionTimingMap || def.injectionTiming || def.ignitionMap) : def.ignitionMap) || [];
    const body = el('<div class="sect">' + t(dsl ? 'inj_map' : 'ign_map') + '</div><div class="ecu-chart"><canvas></canvas></div>' +
      '<div class="stepper" id="ecuSt"><div class="st-l"><b>' + t(dsl ? 'inj_offset' : 'ign_offset') + '</b><small>' + (en() ? 'applies across the whole map' : 'сдвигает всю карту') + '</small></div><button class="st-b" data-d="-1">−</button><div class="st-v" id="ecuV"></div><button class="st-b" data-d="1">+</button></div>' +
      '<p class="note">' + (dsl ? (en() ? 'Diesel: no spark. Earlier start of injection = more power and EGT spikes, more clatter.' : 'Дизель: искры нет. Ранний впрыск — больше мощности, выше EGT и громче «стук».') : (en() ? 'More advance = more torque until knock. Knock control pulls timing back (retard) — sustained knock cracks ring lands.' : 'Больше опережение — больше момента, пока не пойдёт детонация. ЭБУ откатывает УОЗ; долгая детонация ломает перемычки поршня.')) + '</p>');
    const cv = body.querySelector('canvas');
    const syncV = function () { const o = num(ctx.inputs.ignitionOffsetDeg); const v = body.querySelector('#ecuV'); v.textContent = (o > 0 ? '+' : '') + o + '°'; v.className = 'st-v' + (o >= 6 ? ' crit' : o > 0 ? ' warn' : ''); };
    body.querySelectorAll('.st-b').forEach(function (b) { b.addEventListener('click', function () { ctx.inputs.ignitionOffsetDeg = clamp(num(ctx.inputs.ignitionOffsetDeg) + parseInt(b.dataset.d, 10), -12, 12); syncV(); ctx.refresh(); }); });
    syncV();
    const draw = function () {
      const dpr = Math.min(2.5, window.devicePixelRatio || 1), w = cv.clientWidth, h = cv.clientHeight; if (!w || !h) return;
      if (cv.width !== Math.round(w * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
      const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h);
      const L = 34, R = 12, T = 12, B = 22, pw = w - L - R, ph = h - T - B;
      const xMax = Math.ceil(num(def.limiterRpm, 7000) / 1000) * 1000;
      const off = num(ctx.inputs.ignitionOffsetDeg);
      const ys = map.map(function (p) { return p[1]; }).concat([0, 30]); const yMax = Math.ceil((Math.max.apply(null, ys) + Math.max(0, off) + 4) / 5) * 5, yMin = Math.min(0, Math.floor((Math.min.apply(null, ys) + Math.min(0, off)) / 5) * 5);
      const X = function (r) { return L + r / xMax * pw; }, Y = function (d) { return T + ph - (d - yMin) / (yMax - yMin) * ph; };
      g.font = '500 9px ui-monospace,Menlo,monospace'; g.textBaseline = 'middle';
      for (let r = 0; r <= xMax; r += 1000) { g.strokeStyle = 'rgba(255,255,255,0.05)'; g.beginPath(); g.moveTo(X(r) + 0.5, T); g.lineTo(X(r) + 0.5, T + ph); g.stroke(); g.fillStyle = '#4f5d69'; g.textAlign = 'center'; g.fillText(String(r / 1000), X(r), T + ph + 11); }
      for (let d = yMin; d <= yMax; d += 5) { g.strokeStyle = 'rgba(255,255,255,0.05)'; g.beginPath(); g.moveTo(L, Y(d) + 0.5); g.lineTo(L + pw, Y(d) + 0.5); g.stroke(); g.fillStyle = '#4f5d69'; g.textAlign = 'right'; g.fillText(d + '°', L - 5, Y(d)); }
      const line = function (o, col, wd, dash) { if (map.length < 2) return; g.save(); g.setLineDash(dash || []); g.strokeStyle = col; g.lineWidth = wd; g.beginPath(); map.forEach(function (p, i) { if (i) g.lineTo(X(p[0]), Y(p[1] + o)); else g.moveTo(X(p[0]), Y(p[1] + o)); }); g.stroke(); g.restore(); };
      line(0, 'rgba(160,175,190,0.5)', 1.2, [4, 4]);
      g.save(); g.shadowColor = '#39d0ff'; g.shadowBlur = 8; line(off, '#39d0ff', 2.2); g.restore();
      map.forEach(function (p) { g.fillStyle = '#39d0ff'; g.beginPath(); g.arc(X(p[0]), Y(p[1] + off), 2.5, 0, 6.3); g.fill(); });
      const s = ctx.state() || {};
      if (isFinite(s.rpm)) {
        const x = X(clamp(s.rpm, 0, xMax)), y = Y(num(s.ignitionDeg));
        g.strokeStyle = 'rgba(255,122,42,0.5)'; g.setLineDash([2, 3]); g.beginPath(); g.moveTo(x, T); g.lineTo(x, T + ph); g.stroke(); g.setLineDash([]);
        g.save(); g.shadowColor = '#ff7a2a'; g.shadowBlur = 10; g.fillStyle = s.knock ? '#ff3b3b' : '#ff7a2a'; g.beginPath(); g.arc(x, y, 4.5, 0, 6.3); g.fill(); g.restore();
        g.fillStyle = '#ffb48a'; g.textAlign = x > w - 90 ? 'right' : 'left'; g.fillText(t('now') + ' ' + num(s.ignitionDeg).toFixed(1) + '°' + (num(s.knockRetardDeg) > 0.2 ? ' (−' + num(s.knockRetardDeg).toFixed(1) + ')' : ''), x + (x > w - 90 ? -8 : 8), T + 8);
      }
      g.fillStyle = '#3d4a55'; g.textAlign = 'right'; g.fillText(t('tach'), L + pw, T + ph - 8);
    };
    open({ id: 'ecu', title: t('setup_ecu'), sub: t(dsl ? 'inj_map' : 'ign_map'), icon: ICO.ecu, body: body, tick: draw,
      footer: [{ label: t('stock_btn'), cls: 'ghost', onClick: function () { ctx.inputs.ignitionOffsetDeg = 0; syncV(); ctx.refresh(); } }, { label: t('close'), cls: 'cyan', onClick: closeModal }] });
  },
  units: function (def, ctx) {
    const body = el('<div class="sect">' + t('units') + '</div>' + radios('sys', [{ v: 'metric', l: en() ? 'Metric' : 'Метрические', s: 'km/h · °C · Nm · kg' }, { v: 'imperial', l: en() ? 'Imperial' : 'Имперские', s: 'mph · °F · lb·ft · lb' }], getUnits()) +
      '<div class="sect">' + t('power') + '</div>' + radios('pw', [{ v: 'hp', l: t('u_hp'), s: en() ? 'horsepower' : 'лошадиные силы' }, { v: 'kw', l: t('u_kw'), s: en() ? 'kilowatts' : 'киловатты' }], getPref('power')) +
      '<div class="sect">' + t('boost') + '</div>' + radios('pr', [{ v: 'bar', l: t('u_bar'), s: '1 bar = 14.5 psi' }, { v: 'psi', l: 'psi', s: 'pound/inch²' }], getPref('press')) +
      '<div class="sect">' + t('graph') + '</div>' + radios('gx', [{ v: 'rpm', l: en() ? 'vs RPM (dyno sheet)' : 'по оборотам (как на стенде)' }, { v: 'speed', l: en() ? 'vs speed' : 'по скорости' }], getPref('graphX')));
    body.querySelectorAll('input[type=radio]').forEach(function (r) {
      r.addEventListener('change', function () {
        if (r.name === 'sys') { setUnits(r.value); const p = body.querySelector('input[name=pr][value=' + getPref('press') + ']'); if (p) p.checked = true; }
        if (r.name === 'pw') setPref('power', r.value);
        if (r.name === 'pr') setPref('press', r.value);
        if (r.name === 'gx') setPref('graphX', r.value);
        ctx.refresh();
      });
    });
    open({ id: 'units', title: t('units_graphs'), icon: ICO.units, body: body, footer: [{ label: t('close'), cls: 'cyan', onClick: closeModal }] });
  }
};

// ---- failure ----
const JOKES = {
  ru: ['С тебя 150 000 ₽ за капиталку.', 'Шатун ушёл погулять. Через блок.', 'Вот теперь это точно «атмосферник» — дырка прямо в атмосферу.', 'Поршень выбрал свободу.', 'Разборка звонила — ждут к обеду.', 'Мастер посмотрел и молча закурил.', 'Зато на отсечке звучало красиво.', 'Гарантия на «смотри, как могу» не распространяется.', 'Масло теперь снаружи. Так даже удобнее проверять уровень.'],
  en: ['That will be one full rebuild. Cash only.', 'The rod went for a walk. Through the block.', 'Naturally aspirated now: there is a hole straight to the atmosphere.', 'The piston has chosen freedom.', 'The scrapyard called. They are thrilled.', 'The mechanic looked at it and quietly lit a cigarette.', 'At least it sounded great on the limiter.', 'Warranty does not cover "hold my beer".', 'The oil is outside now. Easier to check the level.']
};
export function openFailure(s, info) {
  const f = s.failure || {};
  const code = String(f.code || '').toLowerCase();
  const head = /gear|trans|clutch/.test(code) ? t('fail_gearbox') : /turbo|charger|sc_fail/.test(code) ? t('fail_turbo') : t('fail_engine');
  const title = pick(f, 'title') || (en() ? 'Catastrophic failure' : 'Катастрофическая поломка');
  const detail = pick(f, 'detail');
  const jokes = JOKES[getLang()] || JOKES.ru;
  const joke = jokes[1 + Math.floor(Math.random() * (jokes.length - 1))]; // the bill line is always shown separately
  const cylTxt = typeof f.cyl === 'number' ? (en() ? 'Cylinder ' : 'Цилиндр ') + (f.cyl + 1) + ' · ' : '';
  const raw = '<div class="fail-card" role="alertdialog"><button class="fail-x" id="failX" aria-label="close">×</button><div class="fail-body">' +
    '<div class="fail-title"><span class="fire">🔥</span>' + esc(head.charAt(0) + head.slice(1).toLowerCase()) + '</div>' +
    '<div class="fail-sub">' + esc((title.indexOf(en() ? 'Cylinder' : 'Цилиндр') === 0 ? '' : cylTxt) + title) + '</div>' + (detail ? '<div class="fail-detail">' + esc(detail) + '</div>' : '') +
    '<div class="fail-sep"></div><div class="fail-bill">' + esc(jokes[0]) + '</div><div class="fail-joke">' + esc(joke) + '</div>' +
    '<div class="fail-meta"><div><b>' + Math.round(num(info.peakRpm)) + '</b><small>' + t('peak_rpm') + '</small></div><div><b>' + Math.round(U.power(num(info.peakHp))) + '</b><small>' + t('peak_power') + ', ' + U.powerUnit() + '</small></div><div><b>' + esc(info.time || '') + '</b><small>' + t('run_time') + '</small></div></div>' +
    '<div class="fail-actions"><button class="btn danger" id="failRepair">' + t('repair') + '</button><button class="btn ghost" id="failInspect">' + t('inspect') + '</button></div></div></div>';
  const back = open({ id: 'failure', raw: raw, backCls: 'fail', dismissable: false });
  back.querySelector('#failRepair').addEventListener('click', function () { closeModal(); if (info.onRepair) info.onRepair(); });
  back.querySelector('#failInspect').addEventListener('click', closeModal);
  back.querySelector('#failX').addEventListener('click', closeModal);
}

export { open as openModal };
