// TEMPORARY STUB (UI helper). Real 3D lives in js/render/engine3d.js.
export function createEngineView(container) {
  const c = document.createElement('canvas');
  c.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block';
  container.appendChild(c);
  const ctx = c.getContext('2d');
  let def = null, st = {}, mode = 'cutaway', flash = [];
  function resize() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    c.width = Math.max(1, container.clientWidth * dpr); c.height = Math.max(1, container.clientHeight * dpr);
  }
  function draw() {
    const w = c.width, h = c.height; ctx.clearRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(57,208,255,0.06)'; ctx.lineWidth = 1;
    const g = Math.max(16, h / 14);
    for (let x = (w / 2) % g; x < w; x += g) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke(); }
    for (let y = (h / 2) % g; y < h; y += g) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke(); }
    if (!def) return;
    const n = def.cylinders || 4, isV = def.layout !== 'I4';
    const perRow = isV ? n / 2 : n;
    const cw = Math.min(w * 0.7 / perRow, h * 0.22);
    const x0 = w / 2 - cw * perRow / 2;
    const dead = !!st.dead;
    for (let i = 0; i < n; i++) {
      const row = isV ? i % 2 : 0, col = isV ? Math.floor(i / 2) : i;
      const ph = (st.cylPhaseDeg && st.cylPhaseDeg[i]) || 0;
      const th = ph * Math.PI / 180;
      const pos = (1 - Math.cos(th)) / 2;
      const cx = x0 + col * cw + cw / 2 + (isV ? (row ? cw * 0.15 : -cw * 0.15) : 0);
      const top = h * 0.2 + (isV ? row * h * 0.05 : 0);
      if (st.firingCyl === i) flash[i] = 1; flash[i] = (flash[i] || 0) * 0.85;
      const dmg = (st.damage && st.damage.cyl && st.damage.cyl[i]) || 0;
      ctx.fillStyle = 'rgba(20,28,36,0.9)'; ctx.fillRect(cx - cw * 0.38, top, cw * 0.76, h * 0.42);
      ctx.strokeStyle = dmg > 0.5 ? '#ff3b3b' : '#3a4a58'; ctx.lineWidth = 2; ctx.strokeRect(cx - cw * 0.38, top, cw * 0.76, h * 0.42);
      const f = flash[i];
      if (f > 0.05 && !dead) { ctx.fillStyle = 'rgba(255,150,40,' + (f * 0.8) + ')'; ctx.fillRect(cx - cw * 0.36, top + 2, cw * 0.72, h * 0.06 + pos * h * 0.18); }
      const py = top + h * 0.06 + pos * h * 0.2;
      ctx.fillStyle = '#9aa6b2'; ctx.fillRect(cx - cw * 0.34, py, cw * 0.68, h * 0.08);
      const crankY = h * 0.78, cr = h * 0.05;
      const pinX = cx + Math.sin(th) * cr, pinY = crankY - Math.cos(th) * cr;
      ctx.strokeStyle = '#c0c8d0'; ctx.lineWidth = Math.max(2, cw * 0.08); ctx.beginPath(); ctx.moveTo(cx, py + h * 0.06); ctx.lineTo(pinX, pinY); ctx.stroke();
    }
    ctx.fillStyle = 'rgba(120,140,160,0.5)'; ctx.font = (12 * (c.width / container.clientWidth || 1)) + 'px monospace'; ctx.textAlign = 'center';
    ctx.fillText('3D placeholder (stub) · ' + (def.layout || '') + ' · ' + mode, w / 2, h - 10);
    const eg = st.egtGlow || 0;
    if (eg > 0.02) { ctx.fillStyle = 'rgba(255,60,20,' + eg * 0.35 + ')'; ctx.fillRect(x0 - 10, h * 0.12, cw * perRow + 20, 8); }
  }
  const ro = new ResizeObserver(resize); ro.observe(container); resize();
  return {
    setEngine(d) { def = d; flash = []; },
    update(s, dt) { st = s || {}; draw(); },
    resize, setView(v) { mode = v; },
    dispose() { ro.disconnect(); c.remove(); }
  };
}
