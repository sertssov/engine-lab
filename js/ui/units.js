// Metric / imperial conversions + display prefs (power unit, pressure unit, graph X axis).
import { t } from './i18n.js';
const P = { system: 'metric', power: 'hp', press: 'bar', graphX: 'rpm' };
try { const s = JSON.parse(localStorage.getItem('enginelab.units2') || 'null'); if (s && typeof s === 'object') Object.keys(P).forEach(function (k) { if (typeof s[k] === 'string') P[k] = s[k]; }); } catch (e) {}
const subs = [];
function save() { try { localStorage.setItem('enginelab.units2', JSON.stringify(P)); } catch (e) {} subs.forEach(function (f) { try { f(P.system); } catch (e) { console.warn(e); } }); }
export function getUnits() { return P.system; }
export function setUnits(s) { P.system = s === 'imperial' ? 'imperial' : 'metric'; P.press = P.system === 'imperial' ? 'psi' : 'bar'; save(); }
export function getPref(k) { return P[k]; }
export function setPref(k, v) { P[k] = v; save(); }
export function onUnitsChange(f) { subs.push(f); }
const imp = function () { return P.system === 'imperial'; };
const psi = function () { return P.press === 'psi'; };
export const U = {
  speed: function (kmh) { return imp() ? kmh * 0.621371 : kmh; },
  speedUnit: function () { return t(imp() ? 'u_mph' : 'u_kmh'); },
  temp: function (c) { return imp() ? c * 9 / 5 + 32 : c; },
  tempUnit: function () { return t(imp() ? 'u_f' : 'u_c'); },
  press: function (bar) { return psi() ? bar * 14.5038 : bar; },
  pressUnit: function () { return t(psi() ? 'u_psi' : 'u_bar'); },
  pressDigits: function () { return psi() ? 1 : 2; },
  isPsi: psi,
  torque: function (nm) { return imp() ? nm * 0.737562 : nm; },
  torqueUnit: function () { return t(imp() ? 'u_lbft' : 'u_nm'); },
  mass: function (kg) { return imp() ? kg * 2.20462 : kg; },
  massUnit: function () { return t(imp() ? 'u_lb' : 'u_kg'); },
  fuel: function (lph) { return imp() ? lph * 0.264172 : lph; },
  fuelUnit: function () { return t(imp() ? 'u_gph' : 'u_lph'); },
  power: function (hp) { return P.power === 'kw' ? hp / 1.3596 : hp; },
  powerUnit: function () { return P.power === 'kw' ? t('u_kw') : t('u_hp'); },
  len: function (mm) { return imp() ? mm / 25.4 : mm; }
};
