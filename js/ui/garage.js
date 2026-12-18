// Engine Lab — Garage: swappable bolt-on parts (UI helper). Degrades gracefully until js/sim/parts.js
// and the renderer's setParts/onPartPick/highlightPart land.
import { getLang, onLangChange } from './i18n.js';
import { openModal, closeModal, currentModal } from './modals.js';

const num = function (v, d) { return (typeof v === 'number' && isFinite(v)) ? v : (d == null ? 0 : d); };
const clamp = function (v, a, b) { return v < a ? a : v > b ? b : v; };
const esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
const en = function () { return getLang() === 'en'; };
const L = function (ru, enTxt) { return en() ? enTxt : ru; };
const rub = function (v) { return Math.round(num(v)).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '\u2009') + ' ₽'; };
function safe(label, f, fb) { try { return f(); } catch (e) { console.warn('[Garage] ' + label + ':', e && e.message ? e.message : e); return fb; } }

// slot names used before parts.js lands (contract order)
const FALLBACK_SLOTS = [
  ['turbo', 'Турбина', 'Turbo'], ['intercooler', 'Интеркулер', 'Intercooler'], ['intake', 'Впуск / фильтр', 'Intake / filter'], ['throttle', 'Дроссель', 'Throttle body'],
  ['intakeManifold', 'Впускной коллектор', 'Intake manifold'], ['exhaustManifold', 'Выпускной коллектор', 'Exhaust manifold'], ['exhaust', 'Выхлоп', 'Exhaust'],
  ['injectors', 'Форсунки', 'Injectors'], ['fuelPump', 'Топливный насос', 'Fuel pump'], ['ignition', 'Зажигание', 'Ignition'], ['camshafts', 'Распредвалы', 'Camshafts'],
  ['pistons', 'Поршни', 'Pistons'], ['rods', 'Шатуны', 'Rods'], ['headGasket', 'Прокладка ГБЦ', 'Head gasket'], ['clutch', 'Сцепление', 'Clutch'],
  ['oilCooler', 'Масляный радиатор', 'Oil cooler'], ['radiator', 'Радиатор', 'Radiator'], ['oilPump', 'Масляный насос', 'Oil pump'], ['alternator', 'Генератор', 'Alternator'],
  ['acCompressor', 'Компрессор кондиционера', 'A/C compressor'], ['ecu', 'ЭБУ / прошивка', 'ECU / tune']
].map(function (a) { return { id: a[0], nameRu: a[1], nameEn: a[2] }; });

// how to show effect deltas: [direction (+1 higher is better), unit ru, unit en, label ru, label en, kind]
const EFF = {
  hpAdd: [1, 'л.с.', 'hp', '', '', 'n0'], estHp: [1, 'л.с.', 'hp', '', '', 'n0'], hpGain: [1, 'л.с.', 'hp', '', '', 'n0'],
  maxBoostBar: [1, 'бар', 'bar', 'наддув', 'boost', 'n2'], ecuBoostBar: [1, 'бар', 'bar', 'наддув ЭБУ', 'ECU boost', 'n2'],
  spoolRpm: [-1, 'об/мин', 'rpm', 'подхват', 'spool', 'n0'], turboInertia: [-1, '', '', 'лаг', 'lag', 'pct'],
  flowCfm: [1, 'cfm', 'cfm', 'поток', 'flow', 'n0'], iatDropC: [1, '°C', '°C', 'охл. воздуха', 'IAT drop', 'n0'],
  injectorCcMin: [1, 'cc', 'cc', 'форсунки', 'injectors', 'n0'], maxSafeEgtC: [1, '°C', '°C', 'предел EGT', 'EGT limit', 'n0'],
  pistonStrength: [1, '', '', 'поршни', 'pistons', 'pct'], rodStrength: [1, '', '', 'шатуны', 'rods', 'pct'],
  clutchTorqueNm: [1, 'Нм', 'Nm', 'сцепление', 'clutch', 'n0'], parasiticKw: [-1, 'кВт', 'kW', 'потери', 'losses', 'n1'],
  backpressure: [-1, '', '', 'противодавл.', 'backpressure', 'pct'], coolingFactor: [1, '', '', 'охлаждение', 'cooling', 'pct'],
  oilBarAdd: [1, 'бар', 'bar', 'давл. масла', 'oil press.', 'n1'], ecuTimingAdd: [1, '°', '°', 'УОЗ', 'timing', 'n1'],
  fuelFlowLh: [1, 'л/ч', 'L/h', 'насос', 'pump', 'n0'], weightKg: [-1, 'кг', 'kg', 'масса', 'weight', 'n1'],
  revLimitAdd: [1, 'об/мин', 'rpm', 'отсечка', 'limiter', 'n0'], camLiftMm: [1, 'мм', 'mm', 'подъём', 'lift', 'n1']
};
const SLOT_BASE_PRICE = { turbo: 90000, intercooler: 30000, intake: 12000, throttle: 15000, intakeManifold: 25000, exhaustManifold: 30000, exhaust: 40000, injectors: 35000, fuelPump: 40000, ignition: 12000, camshafts: 60000, pistons: 80000, rods: 60000, headGasket: 25000, clutch: 45000, oilCooler: 15000, radiator: 18000, oilPump: 20000, alternator: 15000, acCompressor: 25000, ecu: 30000 };


// ---- 1-tap preset builds (real part ids from js/sim/parts.js; unlisted slots = stock) ----
const PRESETS = {
  cncd: [
    { id: 'stock', ru: 'Сток', en: 'Stock', parts: {} },
    { id: 's1', ru: 'Stage 1', en: 'Stage 1', parts: { ecu: 'cncd_ecu_s1', intake: 'cncd_intake_carbon', downpipe: 'cncd_dp_hf' } },
    { id: 's2', ru: 'Stage 2', en: 'Stage 2', parts: { turbo: 'cncd_turbo_is38', ecu: 'cncd_ecu_s2', downpipe: 'cncd_dp_catless', exhaust: 'cncd_exh_catback', intercooler: 'cncd_ic_wagner', intake: 'cncd_intake_carbon', injectors: 'cncd_inj_up', fuelPump: 'cncd_hpfp_up', ignition: 'cncd_ign_r8' } },
    { id: 'danger', ru: 'Опасно', en: 'Danger', risk: true, note: ['G25 + Stage 3 без кованых поршней и усиленных форсунок', 'G25 + Stage 3 on stock pistons and stock injectors'], parts: { turbo: 'cncd_turbo_g25', ecu: 'cncd_ecu_s3', downpipe: 'cncd_dp_catless', exhaust: 'none_exhaust', intercooler: 'cncd_ic_wagner', intake: 'cncd_intake_carbon' } },
    { id: 'max', ru: 'Максимум', en: 'Max', parts: { turbo: 'cncd_turbo_g25', ecu: 'cncd_ecu_s3', downpipe: 'cncd_dp_catless', exhaust: 'cncd_exh_catback', intercooler: 'cncd_ic_wagner', intake: 'cncd_intake_carbon', throttle: 'throttle_ported', intakeManifold: 'cncd_im_ie', injectors: 'cncd_inj_up', fuelPump: 'cncd_hpfp_up', ignition: 'cncd_ign_r8', pistons: 'cncd_pistons_forged', rods: 'cncd_rods_forged', headGasket: 'cncd_hg_studs', clutch: 'cncd_clutch_dct', oilCooler: 'oilcooler_mocal', radiator: 'radiator_alu' } }
  ],
  awt: [
    { id: 'stock', ru: 'Сток', en: 'Stock', parts: {} },
    { id: 's1', ru: 'Stage 1', en: 'Stage 1', parts: { ecu: 'awt_ecu_s1', intake: 'intake_cone', exhaust: 'awt_exh_3in' } },
    { id: 's2', ru: 'Stage 2', en: 'Stage 2', parts: { turbo: 'awt_turbo_k04', ecu: 'awt_ecu_s2', intercooler: 'awt_ic_fmic', intake: 'intake_cone', downpipe: 'awt_dp_3in', exhaust: 'awt_exh_3in', exhaustManifold: 'awt_manifold_tube', injectors: 'awt_inj_440', fuelPump: 'awt_pump_walbro', ignition: 'awt_ign_r8', clutch: 'awt_clutch_sachs' } },
    { id: 'danger', ru: 'Опасно', en: 'Danger', risk: true, note: ['GT2871R + своя прошивка на стоковых поршнях и шатунах', 'GT2871R + custom tune on stock pistons and rods'], parts: { turbo: 'awt_turbo_gt28', ecu: 'awt_ecu_custom', intercooler: 'awt_ic_fmic', downpipe: 'awt_dp_3in', exhaust: 'awt_exh_3in', injectors: 'awt_inj_440', fuelPump: 'awt_pump_walbro', ignition: 'awt_ign_r8' } },
    { id: 'max', ru: 'Максимум', en: 'Max', parts: { turbo: 'awt_turbo_gtx30', ecu: 'awt_ecu_custom', intercooler: 'awt_ic_fmic', intake: 'intake_cone', throttle: 'throttle_ported', intakeManifold: 'awt_im_alu', downpipe: 'awt_dp_3in', exhaust: 'awt_exh_3in', exhaustManifold: 'awt_manifold_tube', injectors: 'awt_inj_630', fuelPump: 'awt_pump_walbro', ignition: 'awt_ign_r8', camshafts: 'awt_cam_264', pistons: 'awt_pistons_forged', rods: 'awt_rods_eagle', headGasket: 'awt_hg_arp', clutch: 'awt_clutch_fw', oilCooler: 'oilcooler_mocal', radiator: 'radiator_alu', oilPump: 'oilpump_hv' } }
  ],
  ake: [
    { id: 'stock', ru: 'Сток', en: 'Stock', parts: {} },
    { id: 's1', ru: 'Stage 1', en: 'Stage 1', parts: { ecu: 'ake_ecu_s1', intake: 'intake_cone' } },
    { id: 's2', ru: 'Stage 2', en: 'Stage 2', parts: { turbo: 'ake_turbo_gt2056', ecu: 'ake_ecu_s2', intercooler: 'ake_ic_big', intake: 'intake_cone', downpipe: 'ake_dp_free', exhaust: 'ake_exh_cb', injectors: 'ake_inj_up', fuelPump: 'ake_pump_tuned', clutch: 'ake_clutch_up' } },
    { id: 'danger', ru: 'Опасно', en: 'Danger', risk: true, boost: 2.5, note: ['Гибридная турбина + Stage 2, цель наддува поднята до 2.5 бар — стоковые шатуны не выдержат', 'Hybrid turbo + Stage 2, boost target raised to 2.5 bar: stock rods will not survive'], parts: { turbo: 'ake_turbo_hybrid', ecu: 'ake_ecu_s2', intercooler: 'ake_ic_big', downpipe: 'ake_dp_free', exhaust: 'none_exhaust' } },
    { id: 'max', ru: 'Максимум', en: 'Max', parts: { turbo: 'ake_turbo_hybrid', ecu: 'ake_ecu_s2', intercooler: 'ake_ic_big', intake: 'intake_cone', downpipe: 'ake_dp_free', exhaust: 'ake_exh_cb', injectors: 'ake_inj_up', fuelPump: 'ake_pump_tuned', pistons: 'ake_pistons_forged', rods: 'ake_rods_forged', headGasket: 'ake_hg_studs', clutch: 'ake_clutch_up', oilCooler: 'oilcooler_mocal', radiator: 'radiator_alu' } }
  ],
  aj34s: [
    { id: 'stock', ru: 'Сток', en: 'Stock', parts: {} },
    { id: 's1', ru: 'Stage 1', en: 'Stage 1', parts: { scPulley: 'aj_pulley_s', ecu: 'aj_ecu_s1', intake: 'intake_cone' } },
    { id: 's2', ru: 'Stage 2', en: 'Stage 2', parts: { scPulley: 'aj_pulley_xs', ecu: 'aj_ecu_s2', intercooler: 'aj_ic_up', intake: 'intake_cone', exhaustManifold: 'aj_manifold_hdr', exhaust: 'aj_exh_cb', ignition: 'aj_ign_up', injectors: 'aj_inj_up' } },
    { id: 'danger', ru: 'Опасно', en: 'Danger', risk: true, note: ['M122 + самый маленький шкив + Stage 2 на стоковых поршнях', 'M122 + smallest pulley + Stage 2 on stock pistons'], parts: { supercharger: 'aj_sc_m122', scPulley: 'aj_pulley_xs', ecu: 'aj_ecu_s2', exhaust: 'aj_exh_cb' } },
    { id: 'max', ru: 'Максимум', en: 'Max', parts: { supercharger: 'aj_sc_m122', scPulley: 'aj_pulley_xs', ecu: 'aj_ecu_s2', intercooler: 'aj_ic_up', intake: 'intake_cone', throttle: 'throttle_ported', exhaustManifold: 'aj_manifold_hdr', exhaust: 'aj_exh_cb', injectors: 'aj_inj_up', fuelPump: 'aj_pump_up', ignition: 'aj_ign_up', pistons: 'aj_pistons_forged', rods: 'aj_rods_forged', headGasket: 'aj_hg_studs', clutch: 'aj_conv_stall', oilCooler: 'oilcooler_mocal', radiator: 'radiator_alu' } }
  ]
};
export function createGarage(app, hooks) {
  hooks = hooks || {};
  let P = null;           // parts module (SLOTS, PARTS, defaultParts) or null
  let loading = null, loadFailed = false;
  let def = null, engineId = '';
  let map = {};           // slot -> partId
  let book = { spent: 0, repairs: 0, owned: [] };
  let openSlot = null;    // slot detail open
  let scrollToSlot = null, pendingPick = null;
  let lastRender = 0, lastSig = '', backEl = null;
  const view = function () { return app.engineView || null; };

  function load() {
    if (P || loading) return loading;
    loading = import('../sim/parts.js').then(function (m) {
      if (m && Array.isArray(m.PARTS) && Array.isArray(m.SLOTS)) { P = m; onLoaded(); }
      else loadFailed = true;
    }).catch(function () { loadFailed = true; }).finally(function () { loading = null; });
    return loading;
  }
  function onLoaded() { if (def) setEngine(def); if (pendingPick) { openSlot = pendingPick; scrollToSlot = pendingPick; pendingPick = null; } if (currentModal() === 'garage') render(true); }

  // ---- data helpers ----
  function slots() {
    if (!P) return FALLBACK_SLOTS;
    if (P.slotInfo) return safe('slotInfo', function () { return P.slotInfo(engineId) || []; }, P.SLOTS);
    if (P.slotsFor) { const ids = P.slotsFor(engineId) || []; return ids.map(function (id) { return P.SLOTS.find(function (s) { return s.id === id; }) || { id: id, nameRu: id, nameEn: id }; }); }
    return P.SLOTS.filter(function (sl) { return partsFor(sl.id).length > 0; });
  }
  function fits(p) { return p.fits === '*' || (Array.isArray(p.fits) && (p.fits.indexOf(engineId) >= 0 || p.fits.indexOf('*') >= 0)) || p.fits == null; }
  function partsFor(slot) { if (!P) return []; if (P.partsFor) return safe('partsFor', function () { return P.partsFor(engineId, slot) || []; }, []); return P.PARTS.filter(function (p) { return p.slot === slot && fits(p); }); }
  function part(id) { if (!P || !id) return null; if (P.getPart) return safe('getPart', function () { return P.getPart(id) || null; }, null); return P.PARTS.find(function (p) { return p.id === id; }) || null; }
  function isNone(p) { return !!p && String(p.id).indexOf('none_') === 0; }
  function nm(o) { return o ? (en() ? (o.nameEn || o.nameRu || o.name || o.id) : (o.nameRu || o.name || o.nameEn || o.id)) : '—'; }
  function slotObj(id) { return slots().find(function (s) { return s.id === id; }) || FALLBACK_SLOTS.find(function (s) { return s.id === id; }) || { id: id, nameRu: id, nameEn: id }; }
  function defaults() { return P && P.defaultParts ? safe('defaultParts', function () { return P.defaultParts(engineId) || {}; }, {}) : {}; }
  function stockPart(slot) { if (P && P.stockPart) { const s = safe('stockPart', function () { return P.stockPart(engineId, slot); }, null); if (s) return s; } return part(defaults()[slot]) || partsFor(slot).find(function (p) { return p.stock; }) || null; }
  function dmgParts() { const s = app.sim && app.sim.state; return (s && s.damage && s.damage.parts) || {}; }
  function dmgOf(slot) {
    const d = dmgParts(); if (d[slot] != null) return clamp(num(d[slot]), 0, 1);
    const s = app.sim && app.sim.state, dm = (s && s.damage) || {};
    if (slot === 'turbo') return clamp(num(dm.turbo), 0, 1);
    if (slot === 'headGasket') return clamp(num(dm.headGasket), 0, 1);
    if (slot === 'clutch') return clamp(num(dm.clutch != null ? dm.clutch : dm.gearbox), 0, 1);
    if (slot === 'fuelPump') return clamp(num(dm.pump), 0, 1);
    if (slot === 'pistons' && Array.isArray(dm.cyl)) return clamp(Math.max.apply(null, dm.cyl.concat([0])), 0, 1);
    if (slot === 'rods') return clamp(num(dm.bearings), 0, 1);
    return 0;
  }
  function priceOf(p, slot) { if (p && !isNone(p) && num(p.priceRub) > 0) return num(p.priceRub); const sp = stockPart(slot); return sp && num(sp.priceRub) > 0 ? num(sp.priceRub) : (SLOT_BASE_PRICE[slot] || 20000); }
  function repairBySlot() {
    if (!P || !P.repairCostRub) return null;
    const dp = dmgParts(), m = currentMap();
    return safe('repairCostRub', function () { return P.repairCostRub(engineId, m, dp) || null; }, null);
  }
  function currentMap() { const s = app.sim && app.sim.state; return (s && s.parts) || map; }
  function repairCost(slot) {
    const r = repairBySlot(); if (r && r.bySlot) return num(r.bySlot[slot]);
    const d = dmgOf(slot); if (d < 0.01) return 0; const p = part(map[slot]); if (isNone(p)) return 0;
    const pr = priceOf(p, slot);
    return d >= 0.98 ? Math.round(pr * 1.1 / 100) * 100 : Math.round(pr * (0.12 + 0.75 * d) / 100) * 100; // destroyed = new part + labour
  }
  function totalRepair() { const s = app.sim && app.sim.state; const r = repairBySlot(); if (r) { const tt = num(r.total); return (s && s.dead && tt === 0) ? 150000 : tt; } let sum = 0; slots().forEach(function (sl) { sum += repairCost(sl.id); }); if (s && s.dead && sum === 0) sum = 150000; return sum; }

  // ---- persistence ----
  function key() { return 'enginelab.garage.' + engineId; }
  function save() { try { localStorage.setItem(key(), JSON.stringify({ map: map, book: book })); } catch (e) {} }
  function restore() {
    let saved = null; try { saved = JSON.parse(localStorage.getItem(key()) || 'null'); } catch (e) {}
    const dflt = defaults();
    map = Object.assign({}, dflt); fallbackSlots = [];
    book = { spent: 0, repairs: 0, owned: [] };
    if (saved && saved.map) Object.keys(saved.map).forEach(function (k) { const p = part(saved.map[k]); if (saved.map[k] != null) map[k] = saved.map[k]; }); // unfitting ids are passed on: sim.setParts falls back to stock and reports them
    if (saved && saved.book) book = { spent: num(saved.book.spent), repairs: num(saved.book.repairs), owned: Array.isArray(saved.book.owned) ? saved.book.owned : [] };
  }

  let fallbackSlots = [], lastFault = null;
  function apply() {
    if (!P) return;
    const m = Object.assign({}, map);
    if (app.sim && typeof app.sim.setParts === 'function') {
      const fb = safe('sim.setParts', function () { return app.sim.setParts(m); }, null);
      const arr = Array.isArray(fb) ? fb : [];
      if (arr.length && arr.join() !== fallbackSlots.join() && hooks.toast) hooks.toast(L('Не подходит к этому мотору, поставлен сток: ', 'Does not fit this engine, stock fitted: ') + arr.map(function (sl) { return nm(slotObj(sl)); }).join(', '), 'warn', 'parts-fallback');
      fallbackSlots = arr;
      const sp = app.sim.state && app.sim.state.parts; if (sp) Object.keys(sp).forEach(function (k) { if (map[k] !== sp[k]) map[k] = sp[k]; });
    }
    const v = view(); if (v && typeof v.setParts === 'function') { const vm = Object.assign({}, m, (app.sim && app.sim.state && app.sim.state.parts) || {}); safe('view.setParts', function () { v.setParts(vm, P.PARTS); }); }
  }
  function setEngine(d) {
    def = d || {}; engineId = String(def.id || '').toLowerCase();
    if (!P) { load(); return; }
    restore(); apply();
    if (currentModal() === 'garage') render(true);
  }
  function reapply() { apply(); }

  // ---- 3D picking ----
  let pickBound = false;
  function bindPick() {
    const v = view(); if (pickBound || !v || typeof v.onPartPick !== 'function') return;
    pickBound = true;
    safe('view.onPartPick', function () { v.onPartPick(function (slot) { if (!slot) return; slot = String(slot).replace(/^part:/, ''); if (hooks.beforePick) { try { hooks.beforePick(); } catch (e) {} } open(slot, true); }); });
  }
  function highlight(slot) { const v = view(); if (v && typeof v.highlightPart === 'function') safe('view.highlightPart', function () { v.highlightPart(slot || null); }); }

  // ---- actions ----
  function install(slot, id) {
    const p = part(id); if (!p || p.slot !== slot) return;
    if (map[slot] === id) return;
    const owned = book.owned.indexOf(id) >= 0;
    if (!p.stock && !isNone(p) && !owned) { book.spent += num(p.priceRub); book.owned.push(id); }
    map[slot] = id; presetNote = ''; save(); apply();
    if (hooks.toast) hooks.toast(isNone(p) ? L('Снято: ', 'Removed: ') + nm(slotObj(slot)) : L('Установлено: ', 'Installed: ') + nm(p) + L('. Сделай замер на стенде — посмотрим прирост.', '. Do a dyno pull to see the gain.'), 'info', 'garage-install');
    if (hooks.onInstall) hooks.onInstall(slot, p);
    render(true);
  }
  function removePart(slot) { const n = partsFor(slot).find(isNone); if (n) install(slot, n.id); }
  function stock(slot) { const sp = stockPart(slot); if (sp) install(slot, sp.id); }
  function repairSlot(slot) {
    const cost = repairCost(slot); if (!cost) return;
    const sim = app.sim;
    if (sim && typeof sim.repairPart === 'function') { safe('sim.repairPart', function () { sim.repairPart(slot); }); book.repairs += cost; save(); render(true); return; }
    repairAll();
  }
  function repairAll() {
    const cost = totalRepair(); book.repairs += cost; save();
    if (hooks.repair) hooks.repair(); else if (app.repair) app.repair();
    apply(); render(true);
  }
  function resetBook() { book = { spent: 0, repairs: 0, owned: [] }; map = Object.assign({}, defaults()); save(); apply(); render(true); }

  // ---- effects chips ----
  function chips(p, cur) {
    if (!p) return '';
    if (P && P.partChips) {
      const ch = safe('partChips', function () { return P.partChips(p, engineId) || []; }, []);
      if (ch.length) return ch.slice(0, 7).map(function (c) { return '<span class="gchip ' + (c.good ? 'good' : 'bad') + '">' + esc(en() ? (c.textEn || c.textRu) : (c.textRu || c.textEn)) + '</span>'; }).join('');
      return isNone(p) ? '<span class="gchip bad">' + L('снято', 'removed') + '</span>' : (p.stock ? '' : '<span class="gchip">' + L('как сток', 'same as stock') + '</span>');
    }
    if (isNone(p)) return '<span class="gchip bad">' + L('снято', 'removed') + '</span>';
    const a = p.effects || {}, b = (cur && cur.effects) || {};
    const keys = Object.keys(a).concat(Object.keys(b)).filter(function (k, i, arr) { return arr.indexOf(k) === i; });
    const out = [];
    keys.forEach(function (k) {
      const va = a[k], vb = b[k];
      if (typeof va !== 'number' && typeof vb !== 'number') return;
      const e = EFF[k] || [1, '', '', k, k, 'n1'];
      let txt, d;
      if (e[5] === 'pct') { const x = num(va, 1), y = num(vb, 1); if (Math.abs(x - y) < 1e-6) return; d = x - y; txt = (y ? (d >= 0 ? '+' : '−') + Math.abs(Math.round((x / y - 1) * 100)) + '%' : (d >= 0 ? '+' : '−') + Math.abs(d).toFixed(2)); }
      else { d = num(va) - num(vb); if (Math.abs(d) < 1e-6) return; const dg = e[5] === 'n2' ? 2 : e[5] === 'n1' ? 1 : 0; txt = (d >= 0 ? '+' : '−') + Math.abs(d).toFixed(dg) + (L(e[1], e[2]) ? ' ' + L(e[1], e[2]) : ''); }
      const good = d * e[0] > 0;
      out.push('<span class="gchip ' + (good ? 'good' : 'bad') + '">' + esc(txt) + (L(e[3], e[4]) ? ' <i>' + esc(L(e[3], e[4])) + '</i>' : '') + '</span>');
    });
    if (!out.length) return cur && cur.id === p.id ? '' : '<span class="gchip">' + L('без изменений', 'no change') + '</span>';
    return out.slice(0, 6).join('');
  }


  // ---- presets ----
  let lastPreset = null, presetNote = '';
  function presetList() { return PRESETS[engineId] || []; }
  function presetMap(pr) {
    const m = Object.assign({}, defaults());
    Object.keys(pr.parts || {}).forEach(function (sl) {
      const p = part(pr.parts[sl]);
      if (p && p.slot === sl && partsFor(sl).some(function (q) { return q.id === p.id; })) m[sl] = p.id;
    });
    return m;
  }
  function presetActive(pr) {
    const pm = presetMap(pr), cur = currentMap();
    return slots().every(function (sl) { return (cur[sl.id] || pm[sl.id]) === pm[sl.id]; });
  }
  function presetCost(pr) {
    const pm = presetMap(pr); let c = 0;
    Object.keys(pm).forEach(function (sl) { const p = part(pm[sl]); if (p && !p.stock && !isNone(p) && book.owned.indexOf(p.id) < 0 && map[sl] !== p.id) c += num(p.priceRub); });
    return c;
  }
  function applyPreset(id) {
    const pr = presetList().find(function (x) { return x.id === id; }); if (!pr || !P) return;
    const pm = presetMap(pr); let added = 0;
    Object.keys(pm).forEach(function (sl) {
      const p = part(pm[sl]);
      if (p && !p.stock && !isNone(p) && book.owned.indexOf(p.id) < 0) { book.spent += num(p.priceRub); book.owned.push(p.id); added += num(p.priceRub); }
    });
    map = pm; lastPreset = id; save(); apply();
    // presets also reset the boost target (stock), except risky diesel builds that crank it up
    if (app.inputs) { const sb = num(def && def.stockBoostBar); app.inputs.boostTarget = pr.boost != null ? pr.boost : sb; if (hooks.onTune) { try { hooks.onTune(); } catch (e) {} } }
    presetNote = L('Сборка «', 'Build “') + L(pr.ru, pr.en) + L('» установлена', '” installed') + (added ? L(', новых деталей на ', ', new parts for ') + rub(added) : '') +
      (pr.note ? '. ⚠ ' + L(pr.note[0], pr.note[1]) : '') + L('. Сделай замер на стенде.', '. Do a dyno pull.');
    if (hooks.toast) hooks.toast(presetNote, pr.risk ? 'warn' : 'info', 'garage-preset');
    render(true);
  }
  function presetsHtml() {
    const list = presetList(); if (!P || !list.length) return '';
    return '<div class="g-grp">' + L('Готовые сборки', 'Preset builds') + '</div><div class="g-presets" role="group">' + list.map(function (pr) {
      const on = presetActive(pr), c = presetCost(pr);
      return '<button class="g-preset' + (on ? ' on' : '') + (pr.risk ? ' risk' : '') + '" data-act="preset" data-id="' + esc(pr.id) + '" aria-pressed="' + on + '">' +
        '<b>' + (pr.risk ? '⚠ ' : '') + esc(L(pr.ru, pr.en)) + '</b><small>' + (on ? '✓ ' + L('стоит', 'active') : c ? '+' + rub(c) : L('бесплатно', 'free')) + '</small></button>';
    }).join('') + '</div>' + (presetNote ? '<div class="g-note preset">' + esc(presetNote) + '</div>' : '');
  }

  // ---- render ----
  function hbar(d) { const c = d > 0.66 ? '#ff4a3d' : d > 0.33 ? '#ffbf2e' : '#3ccf7a'; return '<span class="g-hb"><i style="width:' + Math.round((1 - d) * 100) + '%;background:' + c + '"></i></span>'; }
  function faultHtml() {
    const s = app.sim && app.sim.state, f = s && s.partsFault; let h = '';
    if (fallbackSlots.length) h += '<div class="g-note warn">⚠ ' + esc(L('Не подошло к этому мотору, стоит сток: ', 'Did not fit this engine, stock fitted: ') + fallbackSlots.map(function (sl) { return nm(slotObj(sl)); }).join(', ')) + '</div>';
    if (f) h += '<div class="g-note crit">⛔ ' + esc(en() ? (f.textEn || f.textRu) : (f.textRu || f.textEn)) + '</div>';
    return h;
  }
  function invested() { if (P && P.investedRub) return safe('investedRub', function () { return num(P.investedRub(engineId, currentMap())); }, book.spent); return book.spent; }
  function headHtml() {
    const s = app.sim && app.sim.state, rep = totalRepair();
    return '<div class="g-sum" title="' + esc(L('Вложено в тюнинг', 'Spent on tuning')) + '"><div><small>' + L('В тюнинг', 'Tuning') + '</small><b>' + rub(invested()) + '</b></div>' +
      '<div><small>' + L('Ремонты', 'Repairs') + '</small><b>' + rub(book.repairs) + '</b></div>' +
      '<div class="' + (rep ? 'hot' : '') + '"><small>' + L('К ремонту', 'To repair') + '</small><b>' + (rep ? rub(rep) : '—') + '</b></div></div>' +
      (rep ? '<button class="btn danger wide g-repall" data-act="repall">' + (s && s.dead ? L('Капиталка', 'Full rebuild') : L('Отремонтировать всё', 'Repair everything')) + ' · ' + rub(rep) + '</button>' : '');
  }
  function listHtml() {
    if (!P) return '<div class="g-note">' + (loadFailed ? L('Каталог деталей ещё не подключён — скоро тут можно будет менять турбины, интеркулеры, прошивки и железо. Пока доступен ремонт.', 'The parts catalog is not connected yet. Soon you can swap turbos, intercoolers, tunes and internals here. Repair works already.') : L('Загружаю каталог…', 'Loading catalog…')) + '</div>' +
      '<div class="g-list">' + FALLBACK_SLOTS.map(function (sl) { const d = dmgOf(sl.id); return '<div class="g-row dis"><span class="g-sl">' + esc(nm(sl)) + '</span><span class="g-tag">' + L('сток', 'stock') + '</span>' + hbar(d) + '</div>'; }).join('') + '</div>';
    const GROUPS = { air: ['Впуск и наддув', 'Intake & boost'], exhaust: ['Выпуск', 'Exhaust'], fuel: ['Топливо и зажигание', 'Fuel & ignition'], internals: ['Внутрянка', 'Internals'], drive: ['Трансмиссия', 'Drivetrain'], cooling: ['Охлаждение и смазка', 'Cooling & lubrication'], accessories: ['Электрика и навесное', 'Electrical & accessories'], ecu: ['ЭБУ', 'ECU'] };
    let lastG = null, rows = '';
    slots().forEach(function (sl) {
      const gr = sl.group || '';
      if (gr !== lastG) { lastG = gr; const gn = GROUPS[gr]; if (gn) rows += '<div class="g-grp">' + esc(L(gn[0], gn[1])) + '</div>'; }
      const p = part(map[sl.id]), d = dmgOf(sl.id), rc = repairCost(sl.id), none = isNone(p);
      const tag = !p ? '—' : none ? L('снято', 'removed') : p.stock ? L('сток', 'stock') : rub(p.priceRub);
      rows += '<button class="g-row' + (none ? ' none' : '') + (p && !p.stock && !none ? ' tuned' : '') + (d > 0.01 ? ' dmg' : '') + '" data-slot="' + esc(sl.id) + '">' +
        '<span class="g-sl">' + esc(nm(sl)) + '</span>' +
        '<span class="g-pn">' + esc(none ? '—' : nm(p)) + (p && p.brand && !none ? ' <i>' + esc(p.brand) + '</i>' : '') + '</span>' +
        '<span class="g-tag">' + esc(tag) + '</span>' + hbar(d) +
        (rc ? '<span class="g-rc">' + L('ремонт ', 'repair ') + rub(rc) + '</span>' : '') + '<span class="g-chev">›</span></button>';
    });
    return presetsHtml() + faultHtml() + '<div class="g-list">' + rows + '</div>' +
    '<div class="g-foot"><button class="btn ghost" data-act="allstock">' + L('Всё в сток', 'All stock') + '</button></div>';
  }
  function slotHtml(slot) {
    const cur = part(map[slot]), d = dmgOf(slot), rc = repairCost(slot), sp = stockPart(slot);
    const list = partsFor(slot).slice().sort(function (a, b) { return (isNone(a) - isNone(b)) || ((b.stock ? 1 : 0) - (a.stock ? 1 : 0)) || num(a.priceRub) - num(b.priceRub); });
    let h = '<div class="g-cur"><small>' + L('Сейчас стоит', 'Installed') + '</small><b>' + esc(isNone(cur) ? L('ничего (снято)', 'nothing (removed)') : nm(cur)) + '</b>' + hbar(d) +
      '<span class="g-hp">' + L('состояние ', 'health ') + Math.round((1 - d) * 100) + '%</span>' +
      (rc ? '<button class="btn danger" data-act="rep" data-slot="' + esc(slot) + '">' + L('Починить', 'Repair') + ' · ' + rub(rc) + '</button>' : '') + '</div>';
    h += '<div class="g-alts">' + list.map(function (p) {
      const on = cur && cur.id === p.id, owned = book.owned.indexOf(p.id) >= 0;
      const price = isNone(p) ? L('бесплатно', 'free') : p.stock ? L('сток', 'stock') : owned ? L('куплено', 'owned') : rub(p.priceRub);
      return '<div class="g-alt' + (on ? ' on' : '') + (isNone(p) ? ' none' : '') + '">' +
        '<div class="g-at"><b>' + esc(isNone(p) ? L('Снять', 'Remove') : nm(p)) + '</b>' + (p.brand ? '<i>' + esc(p.brand) + '</i>' : '') + '<span class="g-price">' + esc(price) + '</span></div>' +
        ((p.noteRu || p.noteEn || p.descRu || p.descEn) ? '<div class="g-desc">' + esc(en() ? (p.noteEn || p.noteRu || p.descEn || p.descRu) : (p.noteRu || p.noteEn || p.descRu || p.descEn)) + '</div>' : '') +
        '<div class="g-chips">' + chips(p, cur) + '</div>' +
        (on ? '<div class="g-inst">✓ ' + L('установлено', 'installed') + '</div>' : '<button class="btn ' + (isNone(p) ? 'ghost' : 'primary') + '" data-act="inst" data-id="' + esc(p.id) + '">' + (isNone(p) ? L('Снять деталь', 'Remove part') : L('Установить', 'Install')) + '</button>') +
        '</div>';
    }).join('') + '</div>';
    const hasNone = list.some(isNone);
    h += '<div class="g-foot">' + (sp && (!cur || cur.id !== sp.id) ? '<button class="btn ghost" data-act="stock">' + L('Вернуть сток', 'Back to stock') + '</button>' : '') + (hasNone && !isNone(cur) ? '<button class="btn ghost" data-act="remove">' + L('Снять', 'Remove') + '</button>' : '') + '</div>';
    return h;
  }
  function render(force) {
    const back = backEl; if (!back || currentModal() !== 'garage') return;
    const now = performance.now(); if (!force && now - lastRender < 300) return; lastRender = now;
    const s = app.sim && app.sim.state; const sig = [openSlot, JSON.stringify(map), book.spent, book.repairs, !!(s && s.dead), slots().map(function (sl) { return Math.round(dmgOf(sl.id) * 50); }).join(','), getLang(), JSON.stringify(s && s.partsFault || null), fallbackSlots.join(','), s && s.parts ? JSON.stringify(s.parts) : ''].join('|');
    if (!force && sig === lastSig) return; lastSig = sig;
    const b = back.querySelector('.modal-b'), title = back.querySelector('.g-title'), sub = back.querySelector('.g-subt'), bk = back.querySelector('.g-back');
    const scroll = b.scrollTop;
    title.textContent = openSlot ? nm(slotObj(openSlot)) : L('Гараж', 'Garage');
    sub.textContent = openSlot ? L('Эффекты указаны относительно стока', 'Effects shown relative to stock') : ((def && (def.code || def.id)) || '') + ' · ' + L('навесное и железо', 'bolt-ons & internals');
    bk.style.visibility = openSlot ? 'visible' : 'hidden';
    b.innerHTML = headHtml() + (openSlot && P ? slotHtml(openSlot) : listHtml());
    if (!force) b.scrollTop = scroll;
    if (scrollToSlot) {
      const row = b.querySelector('.g-row[data-slot="' + CSS.escape(scrollToSlot) + '"]');
      scrollToSlot = null;
      if (row) { row.classList.add('picked'); row.scrollIntoView({ block: 'center', behavior: 'smooth' }); }
      else if (openSlot) { const cur = b.querySelector('.g-cur'); if (cur) cur.scrollIntoView({ block: 'start' }); }
    }
  }
  function open(slot, fromPick) {
    if (!P && !loadFailed) load();
    openSlot = slot && P ? slot : null;
    if (fromPick && !P) pendingPick = slot;
    scrollToSlot = fromPick ? slot : null;
    if (currentModal() !== 'garage') {
      const raw = '<div class="modal garage" role="dialog" aria-modal="true"><div class="modal-h"><button class="modal-x g-back" aria-label="back">‹</button><div style="flex:1;min-width:0"><h3 class="g-title"></h3><small class="g-subt"></small></div><button class="modal-x g-close" aria-label="close">×</button></div><div class="modal-b"></div></div>';
      const back = openModal({ id: 'garage', raw: raw, backCls: 'garage-back', onClose: function () { openSlot = null; highlight(null); document.body.classList.remove('garage-open'); }, tick: function () { render(false); } });
      backEl = back; document.body.classList.add('garage-open');
      back.classList.add('see-through');
      back.querySelector('.g-close').addEventListener('click', closeModal);
      back.querySelector('.g-back').addEventListener('click', function () { openSlot = null; highlight(null); render(true); });
      back.querySelector('.modal-b').addEventListener('click', onClick);
      const mb = back.querySelector('.modal-b');
      const rowSlot = function (e) { const r = e.target.closest && e.target.closest('.g-row[data-slot]'); return r ? r.dataset.slot : null; };
      mb.addEventListener('pointerover', function (e) { const s = rowSlot(e); if (s && !openSlot) highlight(s); });
      mb.addEventListener('pointerout', function (e) { const s = rowSlot(e); if (s && !openSlot) { const to = e.relatedTarget && e.relatedTarget.closest && e.relatedTarget.closest('.g-row[data-slot]'); if (!to) highlight(null); } });
      mb.addEventListener('focusin', function (e) { const s = rowSlot(e); if (s && !openSlot) highlight(s); });
      mb.addEventListener('focusout', function (e) { if (!openSlot) highlight(null); });
    }
    highlight(openSlot); render(true);
  }
  function onClick(e) {
    const el = e.target.closest('[data-act],[data-slot]'); if (!el) return;
    const act = el.dataset.act;
    if (!act && el.dataset.slot) { if (!P) return; openSlot = el.dataset.slot; highlight(openSlot); render(true); const b = el.closest('.modal-b'); if (b) b.scrollTop = 0; return; }
    if (act === 'inst') install(openSlot, el.dataset.id);
    else if (act === 'stock') stock(openSlot);
    else if (act === 'remove') removePart(openSlot);
    else if (act === 'rep') repairSlot(el.dataset.slot);
    else if (act === 'repall') repairAll();
    else if (act === 'allstock') { map = Object.assign({}, defaults()); presetNote = ''; save(); apply(); render(true); }
    else if (act === 'preset') applyPreset(el.dataset.id);
  }

  onLangChange(function () { if (currentModal() === 'garage') render(true); });
  load(); bindPick();
  // renderer may be created/replaced later: retry binding a few times
  let tries = 0; const iv = setInterval(function () { bindPick(); if (pickBound || ++tries > 20) clearInterval(iv); }, 1500);

  return {
    open: open, setEngine: setEngine, reapply: reapply, resetBook: resetBook,
    get spent() { return book.spent; }, presets: function () { return presetList().map(function (pr) { return { id: pr.id, map: presetMap(pr), active: presetActive(pr) }; }); }, applyPreset: applyPreset, get map() { return Object.assign({}, map); }, get ready() { return !!P; },
    repairCost: totalRepair
  };
}
