// Engine Lab renderer — procedural PBR textures and part finishes.
import * as THREE from 'three';

function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
// height noise -> tangent-space normal map (cast metal grain, plastic texture)
export function makeNormalNoise(size = 256, octaves = [[4, 1], [16, 0.5], [64, 0.35]], strength = 2.0, pits = 0.0) {
  const H = new Float32Array(size * size);
  for (const [freq, amp] of octaves) {
    const g = new Float32Array((freq + 1) * (freq + 1)).map(() => Math.random());
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const fx = x / size * freq, fy = y / size * freq, ix = fx | 0, iy = fy | 0, tx = fx - ix, ty = fy - iy;
      const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
      const a = g[iy * (freq + 1) + ix], b = g[iy * (freq + 1) + (ix + 1) % (freq + 1)], c = g[((iy + 1) % (freq + 1)) * (freq + 1) + ix], d = g[((iy + 1) % (freq + 1)) * (freq + 1) + (ix + 1) % (freq + 1)];
      H[y * size + x] += amp * ((a * (1 - sx) + b * sx) * (1 - sy) + (c * (1 - sx) + d * sx) * sy);
    }
  }
  for (let i = 0; i < size * size; i++) { H[i] += (Math.random() - 0.5) * 0.25; if (pits && Math.random() < pits) H[i] -= 0.8; }
  const c = canvas(size, size), ctx = c.getContext('2d'), im = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const l = H[y * size + (x - 1 + size) % size], r = H[y * size + (x + 1) % size], u = H[((y - 1 + size) % size) * size + x], d = H[((y + 1) % size) * size + x];
    let nx = (l - r) * strength, ny = (u - d) * strength, nz = 1; const len = Math.hypot(nx, ny, nz); nx /= len; ny /= len; nz /= len;
    const i = (y * size + x) * 4; im.data[i] = (nx * 0.5 + 0.5) * 255; im.data[i + 1] = (ny * 0.5 + 0.5) * 255; im.data[i + 2] = (nz * 0.5 + 0.5) * 255; im.data[i + 3] = 255;
  }
  ctx.putImageData(im, 0, 0);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.NoColorSpace; t.anisotropy = 4; return t;
}
export function makeCarbonTex() {
  const c = canvas(128, 128), g = c.getContext('2d');
  g.fillStyle = '#101113'; g.fillRect(0, 0, 128, 128);
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
    const hor = (x + y) % 2 === 0; const gr = hor ? g.createLinearGradient(x * 16, 0, x * 16 + 16, 0) : g.createLinearGradient(0, y * 16, 0, y * 16 + 16);
    gr.addColorStop(0, '#1b1d21'); gr.addColorStop(0.5, '#3a3e45'); gr.addColorStop(1, '#16181b'); g.fillStyle = gr; g.fillRect(x * 16 + 1, y * 16 + 1, 14, 14);
  }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(6, 6); t.colorSpace = THREE.SRGBColorSpace; return t;
}
export function makeBraidTex() {
  const c = canvas(64, 64), g = c.getContext('2d');
  g.fillStyle = '#6b7076'; g.fillRect(0, 0, 64, 64);
  g.lineWidth = 3;
  for (let i = -64; i < 128; i += 8) { g.strokeStyle = '#c3c8ce'; g.beginPath(); g.moveTo(i, 0); g.lineTo(i + 64, 64); g.stroke(); g.strokeStyle = '#9aa0a6'; g.beginPath(); g.moveTo(i + 64, 0); g.lineTo(i, 64); g.stroke(); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(30, 2); t.colorSpace = THREE.SRGBColorSpace; return t;
}
export function makeFinTex() {
  const c = canvas(64, 64), g = c.getContext('2d');
  g.fillStyle = '#1a1c1f'; g.fillRect(0, 0, 64, 64);
  for (let x = 0; x < 64; x += 4) { g.fillStyle = '#5d636a'; g.fillRect(x, 0, 2, 64); }
  for (let y = 0; y < 64; y += 16) { g.fillStyle = '#2a2d31'; g.fillRect(0, y, 64, 3); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(10, 4); t.colorSpace = THREE.SRGBColorSpace; return t;
}
// subtle wear/grime: mostly light with oil streaks, dark grime in recesses and a few rust specks
export function makeGrimeTex(size = 256) {
  const c = canvas(size, size), g = c.getContext('2d');
  g.fillStyle = '#eceae6'; g.fillRect(0, 0, size, size);
  let seed = 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (let i = 0; i < 90; i++) {
    const x = rnd() * size, y = rnd() * size, r = 6 + rnd() * 40, a = 0.04 + rnd() * 0.12;
    const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, 'rgba(40,32,24,' + a + ')'); gr.addColorStop(1, 'rgba(40,32,24,0)');
    g.fillStyle = gr; g.fillRect(x - r, y - r, 2 * r, 2 * r);
  }
  for (let i = 0; i < 26; i++) { // oil runs
    const x = rnd() * size; g.strokeStyle = 'rgba(30,22,14,' + (0.06 + rnd() * 0.12) + ')'; g.lineWidth = 1 + rnd() * 3;
    g.beginPath(); g.moveTo(x, rnd() * size * 0.6); g.bezierCurveTo(x + 4, size * 0.7, x - 3, size * 0.85, x + 2, size); g.stroke();
  }
  for (let i = 0; i < 400; i++) { g.fillStyle = 'rgba(90,60,30,' + (0.05 + rnd() * 0.1) + ')'; g.fillRect(rnd() * size, rnd() * size, 1 + rnd() * 2, 1 + rnd() * 2); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(2, 2); t.colorSpace = THREE.SRGBColorSpace; return t;
}
// rough patches map (grayscale) for roughnessMap
export function makeRoughVarTex(size = 256) {
  const c = canvas(size, size), g = c.getContext('2d');
  g.fillStyle = '#dcdcdc'; g.fillRect(0, 0, size, size);
  let seed = 11; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (let i = 0; i < 120; i++) { const x = rnd() * size, y = rnd() * size, r = 5 + rnd() * 30; const gr = g.createRadialGradient(x, y, 0, x, y, r); const v = rnd() < 0.5 ? 255 : 170; gr.addColorStop(0, 'rgba(' + v + ',' + v + ',' + v + ',0.35)'); gr.addColorStop(1, 'rgba(' + v + ',' + v + ',' + v + ',0)'); g.fillStyle = gr; g.fillRect(x - r, y - r, 2 * r, 2 * r); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(2, 2); return t;
}
export function createShared() {
  return {
    castN: (() => { const t = makeNormalNoise(256, [[16, 0.35], [64, 0.6], [128, 0.5]], 1.3, 0.004); t.repeat.set(3, 3); return t; })(),
    plasticN: makeNormalNoise(128, [[64, 1]], 1.2),
    carbon: makeCarbonTex(), braid: makeBraidTex(), fins: makeFinTex(), grime: makeGrimeTex(), rough: makeRoughVarTex(),
  };
}
export function disposeShared(sh) { for (const k in sh) sh[k] && sh[k].dispose && sh[k].dispose(); }

// part finish -> material. kind lets cast parts default to cast aluminium etc.
export function finishMat(finish, color, sh, kind = 'alu') {
  const nrm = (m, sc = 0.35) => { m.normalMap = sh.castN; m.normalScale = new THREE.Vector2(sc, sc); return m; };
  const c = color != null ? new THREE.Color(color) : null;
  switch (finish) {
    case 'polished': return new THREE.MeshStandardMaterial({ color: c || 0xb9bec4, metalness: 1, roughness: 0.32 });
    case 'satin': return new THREE.MeshStandardMaterial({ color: c || 0xa9afb5, metalness: 0.95, roughness: 0.42 });
    case 'steel': return new THREE.MeshStandardMaterial({ color: c || 0x8f969e, metalness: 1, roughness: 0.4 });
    case 'black': { const m = new THREE.MeshStandardMaterial({ color: c || 0x16171a, metalness: 0.15, roughness: 0.5 }); m.normalMap = sh.plasticN; m.normalScale = new THREE.Vector2(0.3, 0.3); return m; }
    case 'carbon': return new THREE.MeshPhysicalMaterial({ color: 0xffffff, map: sh.carbon, metalness: 0.2, roughness: 0.35, clearcoat: 1, clearcoatRoughness: 0.08 });
    case 'blue_anodized': return new THREE.MeshStandardMaterial({ color: c || 0x1f5fd6, metalness: 0.9, roughness: 0.28 });
    case 'red': return new THREE.MeshStandardMaterial({ color: c || 0xb3141d, metalness: 0.4, roughness: 0.36 });
    case 'forged': return nrm(new THREE.MeshStandardMaterial({ color: c || 0x9aa1a9, metalness: 1, roughness: 0.32 }), 0.2);
    case 'iron': return nrm(new THREE.MeshStandardMaterial({ color: c || 0x4c5055, metalness: 0.6, roughness: 0.66 }), 0.25);
    case 'rubber': return new THREE.MeshStandardMaterial({ color: c || 0x111214, metalness: 0, roughness: 0.82 });
    case 'braided': return new THREE.MeshStandardMaterial({ map: sh.braid, metalness: 0.9, roughness: 0.35 });
    case 'copper': return new THREE.MeshStandardMaterial({ color: c || 0xb8693a, metalness: 1, roughness: 0.3 });
    case 'cast': default:
      if (kind === 'plastic') { const m = new THREE.MeshStandardMaterial({ color: c || 0x18191c, metalness: 0.05, roughness: 0.52 }); m.normalMap = sh.plasticN; m.normalScale = new THREE.Vector2(0.35, 0.35); return m; }
      if (kind === 'iron') return nrm(new THREE.MeshStandardMaterial({ color: c || 0x4c5055, metalness: 0.6, roughness: 0.66 }), 0.25);
      return nrm(new THREE.MeshStandardMaterial({ color: c || 0xa2a7ad, metalness: 0.8, roughness: 0.5 }), 0.15);
  }
}
