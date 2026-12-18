// Realistic canvas gauges: dark faces, 3D bezels, white ticks, red needles, glowing lamps, spring needle physics.
const TAU = Math.PI * 2;
const clamp = function (v, a, b) { return v < a ? a : v > b ? b : v; };
const MONO = '"JetBrains Mono","SF Mono",ui-monospace,Menlo,Consolas,monospace';
const SANS = '"Inter","SF Pro Display",system-ui,-apple-system,"Segoe UI",Roboto,sans-serif';

function fit(canvas) {
  const dpr = Math.min(2.5, window.devicePixelRatio || 1);
  const w = Math.max(1, canvas.clientWidth), h = Math.max(1, canvas.clientHeight);
  const W = Math.round(w * dpr), H = Math.round(h * dpr);
  let changed = false;
  if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; changed = true; }
  return { w: w, h: h, dpr: dpr, changed: changed };
}
// Round lamp with bloom. color: on colour. on: 0..1 intensity
export function drawLamp(ctx, x, y, r, color, on, label, labelSize) {
  ctx.save();
  if (on > 0.02) {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r * 6);
    g.addColorStop(0, hexA(color, 0.55 * on)); g.addColorStop(0.35, hexA(color, 0.18 * on)); g.addColorStop(1, hexA(color, 0));
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r * 6, 0, TAU); ctx.fill();
  }
  const body = ctx.createRadialGradient(x - r * 0.3, y - r * 0.35, r * 0.1, x, y, r);
  if (on > 0.02) { body.addColorStop(0, '#ffffff'); body.addColorStop(0.35, color); body.addColorStop(1, hexA(color, 0.85)); }
  else { body.addColorStop(0, hexMix(color, 0.32)); body.addColorStop(1, hexMix(color, 0.14)); }
  ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fillStyle = body; ctx.fill();
  ctx.lineWidth = Math.max(1, r * 0.22); ctx.strokeStyle = 'rgba(0,0,0,0.7)'; ctx.stroke();
  if (label) {
    ctx.font = '700 ' + Math.round(labelSize) + 'px ' + SANS; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillStyle = on > 0.02 ? hexMix(color, 1, 0.35) : 'rgba(200,200,200,0.45)';
    ctx.fillText(label, x + r * 1.9, y + 0.5);
  }
  ctx.restore();
}
function hexToRgb(h) { h = h.replace('#', ''); if (h.length === 3) h = h.split('').map(function (c) { return c + c; }).join(''); const n = parseInt(h, 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
function hexA(h, a) { const c = hexToRgb(h); return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + a + ')'; }
function hexMix(h, k, white) { const c = hexToRgb(h); const w = white || 0; return 'rgb(' + c.map(function (v) { return Math.round((v * k) * (1 - w) + 255 * w); }).join(',') + ')'; }

export class Dial {
  constructor(canvas, opts) {
    this.c = canvas; this.ctx = canvas.getContext('2d');
    this.o = Object.assign({ min: 0, max: 8, major: 1, minor: 0.5, label: 1, red: null, redTicks: false, lowRed: null, sweep: 270, kind: 'big',
      title: '', unit: '', tickFmt: function (v) { return String(Math.round(v)); }, stiff: 260, zeta: 0.42 }, opts || {});
    this.x = this.o.min; this.v = 0; this.bg = document.createElement('canvas'); this.dirty = true; this.lamps = {};
    const self = this;
    if (window.ResizeObserver) { this.ro = new ResizeObserver(function () { self.dirty = true; }); this.ro.observe(canvas); }
  }
  configure(o) { Object.assign(this.o, o); this.dirty = true; }
  geom(w, h) {
    if (this.o.kind === 'big') { const R = Math.min(w, h) / 2 * 0.97; return { cx: w / 2, cy: h / 2, R: R }; }
    const R = Math.min(w, h) / 2 * 0.97; return { cx: w / 2, cy: h / 2, R: R };
  }
  ang(v) { const o = this.o; const f = (v - o.min) / ((o.max - o.min) || 1); const sw = o.sweep * Math.PI / 180; return Math.PI / 2 + (TAU - sw) / 2 + f * sw; }
  renderBg(f) {
    const o = this.o, bg = this.bg; bg.width = this.c.width; bg.height = this.c.height;
    const ctx = bg.getContext('2d'); ctx.setTransform(f.dpr, 0, 0, f.dpr, 0, 0);
    const g = this.geom(f.w, f.h), cx = g.cx, cy = g.cy, R = g.R, big = o.kind === 'big';
    // drop shadow
    ctx.save(); ctx.shadowColor = 'rgba(0,0,0,0.65)'; ctx.shadowBlur = R * 0.08; ctx.shadowOffsetY = R * 0.03;
    ctx.beginPath(); ctx.arc(cx, cy, R, 0, TAU); ctx.fillStyle = '#111'; ctx.fill(); ctx.restore();
    // bezel: metallic ring
    const bz = ctx.createLinearGradient(cx, cy - R, cx, cy + R);
    bz.addColorStop(0, '#8a8a8a'); bz.addColorStop(0.18, '#3c3c3c'); bz.addColorStop(0.55, '#151515'); bz.addColorStop(0.85, '#2a2a2a'); bz.addColorStop(1, '#505050');
    ctx.beginPath(); ctx.arc(cx, cy, R, 0, TAU); ctx.fillStyle = bz; ctx.fill();
    const fr = R * (big ? 0.93 : 0.91);
    const inner = ctx.createLinearGradient(cx, cy - fr, cx, cy + fr);
    inner.addColorStop(0, '#0a0a0a'); inner.addColorStop(1, '#3a3a3a');
    ctx.beginPath(); ctx.arc(cx, cy, fr + R * 0.012, 0, TAU); ctx.fillStyle = inner; ctx.fill();
    // face
    const face = ctx.createRadialGradient(cx, cy - fr * 0.35, fr * 0.05, cx, cy, fr);
    face.addColorStop(0, '#1d1d1f'); face.addColorStop(0.6, '#0e0e0f'); face.addColorStop(1, '#050506');
    ctx.beginPath(); ctx.arc(cx, cy, fr, 0, TAU); ctx.fillStyle = face; ctx.fill();
    // glass highlight
    const gl = ctx.createLinearGradient(cx, cy - fr, cx, cy);
    gl.addColorStop(0, 'rgba(255,255,255,0.07)'); gl.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.beginPath(); ctx.ellipse(cx, cy - fr * 0.45, fr * 0.82, fr * 0.5, 0, Math.PI, TAU); ctx.fillStyle = gl; ctx.fill();
    // red zone
    const a1 = this.ang(o.max);
    if (o.red != null && !o.redTicks) {
      ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, fr * 0.9, this.ang(o.red), a1); ctx.lineWidth = fr * (big ? 0.075 : 0.07); ctx.strokeStyle = '#d62a2a';
      ctx.shadowColor = 'rgba(255,30,30,0.55)'; ctx.shadowBlur = fr * 0.05; ctx.stroke(); ctx.restore();
    }
    if (o.lowRed != null) { ctx.beginPath(); ctx.arc(cx, cy, fr * 0.9, this.ang(o.min), this.ang(o.lowRed)); ctx.lineWidth = fr * 0.07; ctx.strokeStyle = '#d62a2a'; ctx.stroke(); }
    // ticks
    const span = o.max - o.min, nMinor = Math.round(span / o.minor);
    for (let i = 0; i <= nMinor; i++) {
      const v = o.min + i * o.minor, a = this.ang(v);
      const isMajor = Math.abs(v / o.major - Math.round(v / o.major)) < 1e-6;
      const inRed = (o.red != null && v >= o.red - 1e-6) || (o.lowRed != null && v <= o.lowRed + 1e-6);
      const r1 = fr * 0.95, r0 = isMajor ? fr * (big ? 0.8 : 0.78) : fr * 0.87;
      ctx.beginPath(); ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0); ctx.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
      ctx.lineWidth = isMajor ? Math.max(1.6, fr * (big ? 0.03 : 0.035)) : Math.max(1, fr * 0.012);
      ctx.strokeStyle = (o.redTicks && inRed) ? '#ff3b3b' : (isMajor ? '#f2f2f2' : '#9a9a9a'); ctx.lineCap = 'butt'; ctx.stroke();
      const isLabel = Math.abs(v / o.label - Math.round(v / o.label)) < 1e-6;
      if (isMajor && isLabel) {
        ctx.fillStyle = (o.redTicks && inRed) ? '#ff6b6b' : '#f4f4f4';
        ctx.font = '600 ' + Math.round(fr * (big ? 0.15 : 0.17)) + 'px ' + SANS; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        const lr = fr * (big ? 0.62 : 0.58);
        ctx.fillText(o.tickFmt(v), cx + Math.cos(a) * lr, cy + Math.sin(a) * lr);
      }
    }
    if (o.title && !big) { ctx.fillStyle = '#bdbdbd'; ctx.font = '600 ' + Math.round(fr * 0.15) + 'px ' + SANS; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(o.title, cx, cy + fr * 0.72); }
    if (o.subTitle) { ctx.fillStyle = '#8a8a8a'; ctx.font = '600 ' + Math.round(fr * 0.07) + 'px ' + SANS; ctx.textAlign = 'center'; ctx.fillText(o.subTitle, cx, cy - fr * 0.3); }
    this.dirty = false;
  }
  // physics step (spring-damper with slight overshoot)
  stepNeedle(target, dt) {
    const o = this.o; if (!isFinite(target)) target = o.min;
    const span = (o.max - o.min) || 1;
    const k = o.stiff, c = 2 * o.zeta * Math.sqrt(k);
    let t = Math.min(0.06, Math.max(0, dt || 0.016)); const n = Math.max(1, Math.ceil(t / 0.004)); const h = t / n;
    for (let i = 0; i < n; i++) {
      const a = k * (target - this.x) / span - c * this.v;
      this.v += a * h; this.x += this.v * span * h;
      if (this.x < o.min - span * 0.01) { this.x = o.min - span * 0.01; this.v = Math.abs(this.v) * 0.25; } // peg bounce
      if (this.x > o.max + span * 0.04) { this.x = o.max + span * 0.04; this.v = 0; }
    }
    return this.x;
  }
  // extra: { text, unit, lamps:[{key,label,color,on}], bottom, tremble }
  draw(value, dt, extra) {
    extra = extra || {};
    const f = fit(this.c); if (f.changed) this.dirty = true;
    if (this.dirty) this.renderBg(f);
    const x = this.stepNeedle(value, dt);
    const o = this.o, ctx = this.ctx, big = o.kind === 'big';
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, this.c.width, this.c.height); ctx.drawImage(this.bg, 0, 0);
    ctx.setTransform(f.dpr, 0, 0, f.dpr, 0, 0);
    const g = this.geom(f.w, f.h), cx = g.cx, cy = g.cy, R = g.R, fr = R * (big ? 0.93 : 0.91);
    // digital readout
    if (extra.text != null) {
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      if (big) {
        ctx.fillStyle = extra.textColor || '#f5f5f5'; ctx.font = '700 ' + Math.round(fr * 0.2) + 'px ' + MONO;
        const tw = ctx.measureText(extra.text).width;
        ctx.fillText(extra.text, cx - (extra.unit ? fr * 0.07 : 0), cy + fr * 0.4);
        if (extra.unit) { ctx.fillStyle = '#b5b5b5'; ctx.font = '600 ' + Math.round(fr * 0.08) + 'px ' + SANS; ctx.textAlign = 'left'; ctx.fillText(extra.unit, cx - fr * 0.07 + tw / 2 + fr * 0.03, cy + fr * 0.43); }
      } else {
        ctx.fillStyle = extra.textColor || '#f5f5f5'; ctx.font = '700 ' + Math.round(fr * 0.18) + 'px ' + MONO;
        ctx.textAlign = 'center'; ctx.fillText(extra.text, cx, cy + fr * 0.36);
        if (extra.unit) { ctx.fillStyle = '#9a9a9a'; ctx.font = '600 ' + Math.round(fr * 0.1) + 'px ' + SANS; ctx.fillText(extra.unit, cx, cy + fr * 0.53); }
      }
    }
    // lamps (with smooth fade)
    const L = extra.lamps || [];
    for (let i = 0; i < L.length; i++) {
      const l = L[i]; const cur = this.lamps[l.key] || 0; const tgt = l.on ? 1 : 0;
      const nv = cur + (tgt - cur) * Math.min(1, (dt || 0.016) * (tgt > cur ? 30 : 6)); this.lamps[l.key] = nv;
      const lx = big ? cx - fr * 0.17 + (i * fr * 0.0) : cx, ly = big ? cy + fr * (0.2 + i * 0.0) : cy + fr * 0.25;
      drawLamp(ctx, lx + (i ? fr * 0.0 : 0), ly + i * fr * 0.11, fr * (big ? 0.042 : 0.05), l.color, nv, l.label, fr * (big ? 0.065 : 0.08));
    }
    if (extra.bottom) { ctx.fillStyle = '#a8a8a8'; ctx.font = '600 ' + Math.round(fr * 0.075) + 'px ' + SANS; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(extra.bottom, cx, cy + fr * 0.71); }
    // needle
    let a = this.ang(x);
    if (extra.tremble) a += (Math.random() - 0.5) * extra.tremble * Math.PI / 180;
    const nx = Math.cos(a), ny = Math.sin(a), px = -ny, py = nx;
    const len = fr * (big ? 0.9 : 0.86), tail = fr * (big ? 0.16 : 0.14), wd = fr * (big ? 0.03 : 0.04);
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.7)'; ctx.shadowBlur = fr * 0.04; ctx.shadowOffsetX = fr * 0.015; ctx.shadowOffsetY = fr * 0.025;
    const ng = ctx.createLinearGradient(cx + px * wd, cy + py * wd, cx - px * wd, cy - py * wd);
    ng.addColorStop(0, '#ff6a5a'); ng.addColorStop(0.5, '#ff2a1f'); ng.addColorStop(1, '#b3120c');
    ctx.beginPath();
    ctx.moveTo(cx + nx * len + px * wd * 0.18, cy + ny * len + py * wd * 0.18);
    ctx.lineTo(cx + px * wd, cy + py * wd);
    ctx.lineTo(cx - nx * tail + px * wd * 0.7, cy - ny * tail + py * wd * 0.7);
    ctx.lineTo(cx - nx * tail - px * wd * 0.7, cy - ny * tail - py * wd * 0.7);
    ctx.lineTo(cx - px * wd, cy - py * wd);
    ctx.lineTo(cx + nx * len - px * wd * 0.18, cy + ny * len - py * wd * 0.18);
    ctx.closePath(); ctx.fillStyle = ng; ctx.fill();
    ctx.restore();
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.strokeStyle = 'rgba(255,60,40,0.18)'; ctx.lineWidth = wd * 2.2; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + nx * len * 0.95, cy + ny * len * 0.95); ctx.stroke(); ctx.restore();
    // hub
    const hr = fr * (big ? 0.07 : 0.085);
    const hg = ctx.createRadialGradient(cx - hr * 0.3, cy - hr * 0.4, hr * 0.1, cx, cy, hr);
    hg.addColorStop(0, '#6a6a6a'); hg.addColorStop(0.6, '#262626'); hg.addColorStop(1, '#0c0c0c');
    ctx.beginPath(); ctx.arc(cx, cy, hr, 0, TAU); ctx.fillStyle = hg; ctx.fill();
    ctx.beginPath(); ctx.arc(cx, cy, hr * 0.38, 0, TAU); ctx.fillStyle = '#c51d14'; ctx.fill();
  }
}
