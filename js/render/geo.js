// Engine Lab renderer — shared procedural geometry helpers.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const S = 0.01, D2R = Math.PI / 180, TAU = Math.PI * 2;
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const rnd = (a = -1, b = 1) => a + Math.random() * (b - a);
export const mod = (a, m) => ((a % m) + m) % m;

// ---------- geometry helpers ----------
export function norm(g) {
  if (g.index) g = g.toNonIndexed();
  for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') g.deleteAttribute(k);
  if (!g.attributes.normal) g.computeVertexNormals();
  if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
  g.morphAttributes = {};
  return g;
}
export function merge(list) { const m = mergeGeometries(list.map(norm), false); return m; }
export function cylX(r, len, x = 0, y = 0, z = 0, seg = 24, open = false) {
  const g = new THREE.CylinderGeometry(r, r, len, seg, 1, open); g.rotateZ(Math.PI / 2); g.translate(x, y, z); return g;
}
export function cylY(r, len, x, y0, z, seg = 20, rTop) {
  const g = new THREE.CylinderGeometry(rTop ?? r, r, len, seg); g.translate(x, y0 + len / 2, z); return g;
}
export function cylZ(r, len, x, y, z, seg = 24, open = false) {
  const g = new THREE.CylinderGeometry(r, r, len, seg, 1, open); g.rotateX(Math.PI / 2); g.translate(x, y, z); return g;
}
export function boxG(sx, sy, sz, x, y, z) { const g = new THREE.BoxGeometry(sx, sy, sz); g.translate(x, y, z); return g; }
export function rbox(sx, sy, sz, x, y, z, rad = 0.05, seg = 2) {
  const g = new RoundedBoxGeometry(sx, sy, sz, seg, Math.min(rad, sx / 2.01, sy / 2.01, sz / 2.01)); g.translate(x, y, z); return g;
}
// shape (u,v) -> world (y=v, z=-u), extruded along X
export function alongX(shape, depth, x = 0, rotX = 0, curveSegments = 10) {
  const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments });
  g.translate(0, 0, -depth / 2); g.rotateY(Math.PI / 2); if (rotX) g.rotateX(rotX); g.translate(x, 0, 0); return g;
}
export function toothR(an, da, r, rr) {
  const f = mod(an / da, 1);
  return f < 0.18 ? lerp(rr, r, f / 0.18) : f < 0.47 ? r : f < 0.65 ? lerp(r, rr, (f - 0.47) / 0.18) : rr;
}
export function gearShape(r, teeth, depth, holeR = 0) {
  const s = new THREE.Shape(); const rr = r - depth, da = TAU / teeth;
  for (let i = 0; i < teeth; i++) {
    const a = i * da;
    const p = [[rr, a], [r, a + da * 0.18], [r, a + da * 0.47], [rr, a + da * 0.65]];
    p.forEach(([rad, an], j) => { const X = rad * Math.cos(an), Y = rad * Math.sin(an); (i === 0 && j === 0) ? s.moveTo(X, Y) : s.lineTo(X, Y); });
  }
  s.closePath();
  if (holeR > 0) { const h = new THREE.Path(); h.absarc(0, 0, holeR, 0, TAU, true); s.holes.push(h); }
  return s;
}
export function gearSectorShape(r, teeth, depth, a0, a1, rh) {
  const s = new THREE.Shape(); const rr = r - depth, da = TAU / teeth;
  const steps = Math.max(6, Math.round((a1 - a0) / da * 4));
  for (let i = 0; i <= 6; i++) { const a = lerp(a0, a1, i / 6); const X = rh * Math.cos(a), Y = rh * Math.sin(a); i ? s.lineTo(X, Y) : s.moveTo(X, Y); }
  for (let i = steps; i >= 0; i--) { const a = lerp(a0, a1, i / steps); const R = toothR(a, da, r, rr) * (1 + rnd(-0.03, 0.03)); s.lineTo(R * Math.cos(a), R * Math.sin(a)); }
  s.closePath(); return s;
}
export function hull(points) {
  const p = points.slice().sort((A, B) => A[0] - B[0] || A[1] - B[1]);
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo = [], up = [];
  for (const q of p) { while (lo.length >= 2 && cross(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); }
  for (let i = p.length - 1; i >= 0; i--) { const q = p[i]; while (up.length >= 2 && cross(up[up.length - 2], up[up.length - 1], q) <= 0) up.pop(); up.push(q); }
  up.pop(); lo.pop(); return lo.concat(up);
}
// closed convex loop around circles in the (y,z) plane — used for chains and belts
export function loopPath(circles) {
  const pts = [];
  for (const c of circles) for (let i = 0; i < 64; i++) { const a = i / 64 * TAU; pts.push([c.y + c.r * Math.cos(a), c.z + c.r * Math.sin(a)]); }
  const h = hull(pts); const seg = []; let L = 0;
  for (let i = 0; i < h.length; i++) { const a = h[i], b = h[(i + 1) % h.length]; const l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l < 1e-6) continue; seg.push({ a, b, l, s: L }); L += l; }
  return {
    L,
    at(s) {
      s = mod(s, L); let lo = 0, hi = seg.length - 1;
      while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (seg[mid].s <= s) lo = mid; else hi = mid - 1; }
      const g = seg[lo]; const t = (s - g.s) / g.l;
      return [g.a[0] + (g.b[0] - g.a[0]) * t, g.a[1] + (g.b[1] - g.a[1]) * t, (g.b[0] - g.a[0]) / g.l, (g.b[1] - g.a[1]) / g.l];
    },
  };
}
export function tube(points, r, seg = 32, radial = 10) {
  const c = new THREE.CatmullRomCurve3(points, false, 'centripetal');
  return new THREE.TubeGeometry(c, seg, r, radial, false);
}
export class Helix extends THREE.Curve {
  constructor(R, len, turns) { super(); this.R = R; this.len = len; this.turns = turns; }
  getPoint(t, o = new THREE.Vector3()) { const a = t * this.turns * TAU; return o.set(this.R * Math.cos(a), t * this.len, this.R * Math.sin(a)); }
}


// variable-radius tube along a curve (for turbo volutes, bellmouths, tapered pipes)
export function varTube(points, radiusFn, segs = 48, radial = 14, closed = false) {
  const curve = points.isCurve ? points : new THREE.CatmullRomCurve3(points, closed, 'centripetal');
  const fr = curve.computeFrenetFrames(segs, closed);
  const pos = [], nor = [], uv = [], idx = [];
  const P = new THREE.Vector3(), N = new THREE.Vector3();
  for (let i = 0; i <= segs; i++) {
    const t = i / segs; curve.getPointAt(t, P); const R = radiusFn(t);
    const n = fr.normals[Math.min(i, segs)], bn = fr.binormals[Math.min(i, segs)];
    for (let j = 0; j <= radial; j++) {
      const v = j / radial * TAU; const c = -Math.cos(v), sn = Math.sin(v);
      N.set(c * n.x + sn * bn.x, c * n.y + sn * bn.y, c * n.z + sn * bn.z).normalize();
      pos.push(P.x + R * N.x, P.y + R * N.y, P.z + R * N.z); nor.push(N.x, N.y, N.z); uv.push(t * 4, j / radial);
    }
  }
  for (let i = 0; i < segs; i++) for (let j = 0; j < radial; j++) {
    const a = i * (radial + 1) + j, b = (i + 1) * (radial + 1) + j, c = b + 1, d = a + 1;
    idx.push(a, b, d, b, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
  return g;
}
// hose with clamps at both ends: returns { hose, clamps }
export function hose(points, r, clampAt = [0.04, 0.96]) {
  const c = new THREE.CatmullRomCurve3(points, false, 'centripetal');
  const h = new THREE.TubeGeometry(c, Math.max(16, points.length * 10), r, 12, false);
  const cl = clampAt.map(t => {
    const p = c.getPointAt(t), tg = c.getTangentAt(t);
    const g = new THREE.TorusGeometry(r * 1.08, r * 0.16, 6, 18);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), tg)); g.translate(p.x, p.y, p.z);
    const screw = new THREE.BoxGeometry(r * 0.35, r * 0.35, r * 0.6); const side = new THREE.Vector3(0, 1, 0).cross(tg).normalize(); if (side.lengthSq() < 0.1) side.set(1, 0, 0);
    screw.translate(p.x + side.x * r * 1.2, p.y + side.y * r * 1.2, p.z + side.z * r * 1.2);
    return merge([g, screw]);
  });
  return { hose: h, clamps: merge(cl) };
}
// hex bolt head pointing along +Y at (x,y,z)
export function bolt(r, x, y, z) { const g = new THREE.CylinderGeometry(r, r, r * 0.7, 6); g.translate(x, y + r * 0.35, z); return g; }
// rotate/translate a geometry so its +Y axis points along dir, then place at p
export function orient(g, dir, p) { g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize())); g.translate(p.x, p.y, p.z); return g; }
