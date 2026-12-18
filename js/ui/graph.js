// Power & torque vs RPM chart: live trail, recorded dyno curve, stock reference.
import { t } from './i18n.js';
import { U, getPref } from './units.js';
const FONT = '"JetBrains Mono","SF Mono",ui-monospace,Menlo,Consolas,monospace';
const HP = '#e08a4a', NM = '#b48cff';
function nice(v) { if (!(v > 0)) return 100; const p = Math.pow(10, Math.floor(Math.log10(v))); const m = v / p; return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 2.5 ? 2.5 : m <= 5 ? 5 : 10) * p; }
export class PowerGraph {
  constructor(canvas) { this.c = canvas; this.ctx = canvas.getContext('2d'); this.trail = []; this.stock = []; this.xMax = 7000; this.yHp = 300; this.yNm = 400; this.time = 0; }
  setEngine(def) {
    this.def = def || {}; this.trail = [];
    const tc = Array.isArray(this.def.torqueCurve) ? this.def.torqueCurve : [];
    this.stock = tc.filter(function (p) { return Array.isArray(p) && isFinite(p[0]) && isFinite(p[1]); }).map(function (p) { return { rpm: p[0], nm: p[1], hp: p[1] * p[0] / 7121 }; });
    const lim = this.def.limiterRpm || this.def.redlineRpm || 7000;
    this.xMax = Math.ceil((lim + 300) / 1000) * 1000;
    const mh = Math.max.apply(null, [100].concat(this.stock.map(function (p) { return p.hp; })));
    const mn = Math.max.apply(null, [100].concat(this.stock.map(function (p) { return p.nm; })));
    this.baseHp = nice(mh * 1.5); this.baseNm = nice(mn * 1.5); this.yHp = this.baseHp; this.yNm = this.baseNm;
  }
  clearTrail() { this.trail = []; }
  push(dt, s) {
    this.time += dt;
    if (!s || !isFinite(s.rpm)) return;
    this.trail.push({ t: this.time, rpm: s.rpm, spd: Math.max(0, s.speedKmh || 0), hp: Math.max(0, s.powerHp || 0), nm: Math.max(0, s.torqueNm || 0) });
    const cut = this.time - (getPref('graphX') === 'speed' ? 25 : 3.5); while (this.trail.length && this.trail[0].t < cut) this.trail.shift();
    if (this.trail.length > 3000) this.trail.splice(0, this.trail.length - 3000);
    const p = this.trail[this.trail.length - 1];
    if (p.hp > this.yHp * 0.92) this.yHp = nice(p.hp * 1.25);
    if (p.nm > this.yNm * 0.92) this.yNm = nice(p.nm * 1.25);
  }
  draw(s) {
    const c = this.c, ctx = this.ctx;
    const dpr = Math.min(2.5, window.devicePixelRatio || 1), w = Math.max(1, c.clientWidth), h = Math.max(1, c.clientHeight);
    if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, w, h);
    const L = 30, R = 32, T = 6, B = 16, pw = w - L - R, ph = h - T - B;
    if (pw < 20 || ph < 20) return;
    const self = this;
    const bySpeed = getPref('graphX') === 'speed';
    const xMax = bySpeed ? 300 : this.xMax, xStep = bySpeed ? 50 : 1000;
    const X = function (rpm) { return L + rpm / xMax * pw; };
    const XP = function (p) { return X(bySpeed ? U.speed(p.spd) : p.rpm); };
    const YH = function (hp) { return T + ph - hp / self.yHp * ph; };
    const YN = function (nm) { return T + ph - nm / self.yNm * ph; };
    ctx.font = '500 9px ' + FONT; ctx.textBaseline = 'middle';
    // grid
    ctx.lineWidth = 1;
    for (let r = 0; r <= xMax; r += xStep) {
      const x = Math.round(X(r)) + 0.5; ctx.strokeStyle = 'rgba(255,255,255,0.05)'; ctx.beginPath(); ctx.moveTo(x, T); ctx.lineTo(x, T + ph); ctx.stroke();
      ctx.fillStyle = '#4f5d69'; ctx.textAlign = 'center'; ctx.fillText(bySpeed ? String(r) : String(r / 1000), x, T + ph + 10);
    }
    for (let i = 0; i <= 4; i++) {
      const y = Math.round(T + ph * i / 4) + 0.5; ctx.strokeStyle = 'rgba(255,255,255,0.05)'; ctx.beginPath(); ctx.moveTo(L, y); ctx.lineTo(L + pw, y); ctx.stroke();
      const hpv = U.power(this.yHp * (1 - i / 4)), nmv = U.torque(this.yNm * (1 - i / 4));
      ctx.fillStyle = 'rgba(224,138,74,0.75)'; ctx.textAlign = 'right'; ctx.fillText(String(Math.round(hpv)), L - 5, y);
      ctx.fillStyle = 'rgba(180,140,255,0.75)'; ctx.textAlign = 'left'; ctx.fillText(String(Math.round(nmv)), L + pw + 5, y);
    }
    const def = this.def || {};
    if (def.redlineRpm && !bySpeed) { ctx.fillStyle = 'rgba(255,47,58,0.07)'; ctx.fillRect(X(def.redlineRpm), T, L + pw - X(def.redlineRpm), ph); }
    // stock curves (dashed)
    const line = function (pts, Y, key, color, width, dash) {
      if (!pts || pts.length < 2) return;
      ctx.save(); ctx.setLineDash(dash || []); ctx.strokeStyle = color; ctx.lineWidth = width; ctx.lineJoin = 'round';
      ctx.beginPath(); pts.forEach(function (p, i) { const x = X(p.rpm), y = Y(p[key]); if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); }); ctx.stroke(); ctx.restore();
    };
    if (!bySpeed) { line(this.stock, YH, 'hp', 'rgba(224,138,74,0.35)', 1.2, [4, 4]); line(this.stock, YN, 'nm', 'rgba(180,140,255,0.35)', 1.2, [4, 4]); }
    const prev = (s && Array.isArray(s.dynoPrevCurve)) ? s.dynoPrevCurve.filter(function (p) { return p && isFinite(p.rpm) && isFinite(p.hp) && isFinite(p.nm); }) : [];
    if (!bySpeed && prev.length > 1) { line(prev, YH, 'hp', 'rgba(224,138,74,0.3)', 1.4); line(prev, YN, 'nm', 'rgba(180,140,255,0.3)', 1.4); }
    // dyno curve
    const dc = (s && Array.isArray(s.dynoCurve)) ? s.dynoCurve.filter(function (p) { return p && isFinite(p.rpm) && isFinite(p.hp) && isFinite(p.nm); }) : [];
    if (dc.length > 1 && !bySpeed) {
      ctx.save(); ctx.shadowBlur = 6;
      ctx.shadowColor = HP; line(dc, YH, 'hp', HP, 2.2);
      ctx.shadowColor = NM; line(dc, YN, 'nm', NM, 2.2);
      ctx.restore();
    }
    // live trail
    const n = this.trail.length, now = this.time;
    for (let i = 0; i < n; i++) {
      const p = this.trail[i]; const a = bySpeed ? Math.max(0.15, 1 - (now - p.t) / 25) : Math.max(0, 1 - (now - p.t) / 3.5);
      if (i % 2) continue;
      ctx.fillStyle = 'rgba(224,138,74,' + (a * 0.6) + ')'; ctx.fillRect(XP(p) - 1, YH(p.hp) - 1, 2, 2);
      ctx.fillStyle = 'rgba(180,140,255,' + (a * 0.6) + ')'; ctx.fillRect(XP(p) - 1, YN(p.nm) - 1, 2, 2);
    }
    if (n) {
      const p = this.trail[n - 1], x = Math.min(XP(p), L + pw);
      ctx.strokeStyle = 'rgba(255,255,255,0.18)'; ctx.setLineDash([2, 3]); ctx.beginPath(); ctx.moveTo(x, T); ctx.lineTo(x, T + ph); ctx.stroke(); ctx.setLineDash([]);
      const dot = function (y, col) { ctx.save(); ctx.shadowColor = col; ctx.shadowBlur = 10; ctx.fillStyle = col; ctx.beginPath(); ctx.arc(x, y, 3.5, 0, Math.PI * 2); ctx.fill(); ctx.restore(); };
      dot(YH(p.hp), HP); dot(YN(p.nm), NM);
    }
    ctx.fillStyle = '#3d4a55'; ctx.textAlign = 'right'; ctx.fillText(bySpeed ? t('speed') + ', ' + U.speedUnit() : t('tach'), L + pw, T + 6);
  }
  peak(s) {
    const dc = (s && Array.isArray(s.dynoCurve)) ? s.dynoCurve : [];
    let ph = null, pn = null;
    dc.forEach(function (p) { if (!p) return; if (!ph || p.hp > ph.hp) ph = p; if (!pn || p.nm > pn.nm) pn = p; });
    return { hp: ph, nm: pn };
  }
}
