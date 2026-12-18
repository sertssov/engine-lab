// Engine Lab renderer — swappable bolt-on parts. Each slot is built into its own Group named 'part:<slot>'.
import * as THREE from 'three';
import { S, D2R, TAU, clamp, lerp, rnd, merge, cylX, cylY, cylZ, boxG, rbox, alongX, gearShape, tube, varTube, hose, bolt, orient } from './geo.js';
import { finishMat } from './mats.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);

// default stock visuals per engine when no parts map is given
export const STOCK_VISUALS = {
  cncd: { turbo: { kind: 'turbo', size: 1, variant: 'IS20' }, intercooler: { kind: 'intercooler', variant: 'smic' }, intake: { kind: 'airbox' }, throttle: { kind: 'throttle' }, intakeManifold: { kind: 'intakeManifold', finish: 'black' }, downpipe: { kind: 'downpipe' }, exhaust: { kind: 'exhaust', variant: 'cat' }, injectors: { kind: 'injectors' }, fuelPump: { kind: 'hpfp' }, ignition: { kind: 'coils' }, alternator: { kind: 'alternator' }, acCompressor: { kind: 'ac' }, oilCooler: { kind: 'oilCooler' }, radiator: { kind: 'radiator' }, ecu: { kind: 'ecu' }, headGasket: { kind: 'headGasket' }, clutch: { kind: 'clutch' } },
  awt: { turbo: { kind: 'turbo', size: 0.85, variant: 'K03' }, intercooler: { kind: 'intercooler', variant: 'smic' }, intake: { kind: 'airbox' }, throttle: { kind: 'throttle' }, intakeManifold: { kind: 'intakeManifold', finish: 'black' }, exhaustManifold: { kind: 'exhaustManifold', finish: 'iron' }, exhaust: { kind: 'exhaust', variant: 'cat' }, injectors: { kind: 'injectors' }, ignition: { kind: 'coils' }, alternator: { kind: 'alternator' }, acCompressor: { kind: 'ac' }, oilCooler: { kind: 'oilCooler' }, radiator: { kind: 'radiator' }, ecu: { kind: 'ecu' }, headGasket: { kind: 'headGasket' }, clutch: { kind: 'clutch' } },
  ake: { turbo: { kind: 'turbo', size: 1, variant: 'VNT' }, intercooler: { kind: 'intercooler', variant: 'smic' }, intake: { kind: 'airbox' }, throttle: { kind: 'throttle' }, intakeManifold: { kind: 'intakeManifold', finish: 'cast' }, exhaustManifold: { kind: 'exhaustManifold', finish: 'iron' }, exhaust: { kind: 'exhaust', variant: 'cat' }, injectors: { kind: 'injectors' }, fuelPump: { kind: 'vp44' }, alternator: { kind: 'alternator' }, acCompressor: { kind: 'ac' }, oilCooler: { kind: 'oilCooler' }, radiator: { kind: 'radiator' }, ecu: { kind: 'ecu' }, headGasket: { kind: 'headGasket' }, clutch: { kind: 'clutch' } },
  aj34s: { supercharger: { kind: 'supercharger', size: 1, variant: 'M112' }, scPulley: { kind: 'pulley', size: 1 }, intercooler: { kind: 'intercooler', variant: 'twin_brick' }, intake: { kind: 'airbox' }, throttle: { kind: 'throttle' }, intakeManifold: { kind: 'intakeManifold', finish: 'cast' }, exhaustManifold: { kind: 'exhaustManifold', finish: 'iron' }, exhaust: { kind: 'exhaust', variant: 'cat' }, injectors: { kind: 'injectors' }, ignition: { kind: 'coils' }, alternator: { kind: 'alternator' }, acCompressor: { kind: 'ac' }, oilCooler: { kind: 'oilCooler' }, radiator: { kind: 'radiator' }, ecu: { kind: 'ecu' }, headGasket: { kind: 'headGasket' }, clutch: { kind: 'clutch' } },
};
// slots that are internal (tagged meshes in the engine, finish applied to their materials)
export const INTERNAL_SLOTS = ['pistons', 'rods', 'camshafts', 'oilPump'];
// rebuild order and dependencies
export const BUILD_ORDER = ['exhaustManifold', 'turbo', 'supercharger', 'scPulley', 'downpipe', 'exhaust', 'intakeManifold', 'throttle', 'intercooler', 'intake', 'fuelPump', 'injectors', 'ignition', 'alternator', 'acCompressor', 'oilCooler', 'radiator', 'ecu', 'headGasket', 'clutch'];
export const DEPENDENTS = { exhaustManifold: ['turbo', 'downpipe', 'exhaust'], turbo: ['downpipe', 'exhaust', 'intercooler', 'intake'], supercharger: ['intercooler', 'intake', 'throttle'], downpipe: ['exhaust'], fuelPump: ['injectors'], throttle: ['intercooler', 'intake'] };

function M(A, mat) { A.ownMats.push(mat); return mat; }
function add(g, geo, mat, opt = {}) { const m = new THREE.Mesh(geo, mat); m.castShadow = opt.shadow !== false; m.receiveShadow = true; Object.assign(m.userData, opt.ud || {}); g.add(m); return m; }
function glowMat(A, finish) {
  // exhaust materials: darken + glow with EGT (registered so update() can drive them)
  const base = finish === 'polished' ? 0x9a9187 : finish === 'black' ? 0x2a2a2c : finish === 'ceramic' ? 0xc9c6c0 : 0x5a4a40;
  const m = new THREE.MeshStandardMaterial({ color: base, metalness: finish === 'ceramic' ? 0.2 : 0.75, roughness: finish === 'polished' ? 0.22 : 0.5, emissive: 0x000000 });
  if (finish !== 'polished' && finish !== 'ceramic') { m.normalMap = A.sh.castN; m.normalScale = new THREE.Vector2(0.18, 0.18); }
  m.userData.base = new THREE.Color(base); m.userData.glowK = finish === 'ceramic' ? 0.45 : 1;
  A.glowMats.push(m); return M(A, m);
}
function spiral(cx, cy, z, r0, r1, a0, a1, n = 40) { const p = []; for (let i = 0; i <= n; i++) { const a = lerp(a0, a1, i / n), R = lerp(r0, r1, i / n); p.push(V(cx + R * Math.cos(a), cy + R * Math.sin(a), z)); } return p; }

// ---------------- builders ----------------
const B_ = {};

B_.exhaustManifold = (v, A, g) => {
  if (A.STY.iem) return; // CNCD: manifold is cast into the head (built with the engine)
  const fin = v.finish || (v.variant === 'tubular' ? 'polished' : 'iron'); const mat = glowMat(A, fin);
  const tubular = v.variant === 'tubular' || fin === 'polished';
  const ends = []; const em = [];
  for (let b = 0; b < A.nb; b++) {
    const sd = A.exhSide[b]; const bc = A.cyls.filter(c => c.bank === b); const [xa, xb] = A.bankRange[b];
    const yC = A.portY - (tubular ? 0.15 : 0.02), zC = A.zH + (tubular ? 0.5 : 0.38);
    const xExit = A.isV ? xb + 0.05 : xb - 0.05;
    const geos = [];
    for (const cy of bc) {
      const pts = tubular
        ? [[cy.x, A.portY, A.zH - 0.02], [cy.x, A.portY - 0.02, A.zH + 0.25], [cy.x, yC + 0.05, zC - 0.1], [lerp(cy.x, xExit, 0.5), yC - 0.1, zC + 0.02], [xExit, yC - 0.05, zC]]
        : [[cy.x, A.portY, A.zH - 0.02], [cy.x, A.portY + 0.01, A.zH + 0.15], [lerp(cy.x, xExit, 0.12), yC + 0.03, zC - 0.06], [lerp(cy.x, xExit, 0.3), yC, zC]];
      geos.push(tube(pts.map(p => A.toWorld(b, p[0], p[1], p[2] * sd)), (tubular ? 0.09 : 0.115) * A.B, 28, 12));
      geos.push(rbox(0.36 * A.B * 2, 0.32 * A.B * 2, 0.05, cy.x, A.portY, (A.zH + 0.03) * sd, 0.02, 1).applyMatrix4(A.bankMat[b]));
      for (const dx of [-0.3, 0.3]) geos.push(bolt(0.03, cy.x + dx * A.B, 0, 0).rotateX(sd * Math.PI / 2).translate(0, A.portY + 0.2 * A.B, (A.zH + 0.06) * sd).applyMatrix4(A.bankMat[b]));
      em.push({ p: A.toWorld(b, lerp(cy.x, xExit, 0.3), yC, zC * sd), d: A.toWorld(b, 0, -0.3, 0.8 * sd).normalize() });
    }
    if (!tubular) { const c0 = A.toWorld(b, xa + 0.15, yC, zC * sd), c1 = A.toWorld(b, xExit, yC, zC * sd); geos.push(varTube([c0, c0.clone().lerp(c1, 0.5), c1], t => (0.12 + 0.07 * t) * A.B, 24, 14)); }
    const m = add(g, merge(geos), mat, { ud: { ghost: A.isV && b === 1 } });
    ends.push(A.toWorld(b, xExit, yC, zC * sd));
  }
  A.dyn.collectorEnds = ends; A.dyn.emitters.push(...em);
};

B_.turbo = (v, A, g, out) => {
  const s = (v.size || 1) * (A.STY.turboS || 1) * A.B / 0.8;
  const Tc = A.turboBase.clone(); const sd0 = A.isV ? 1 : A.exhSide[0];
  const grow = Math.max(0, (v.size || 1) - 1);
  if (A.isV) Tc.x += grow * 0.45; else Tc.z += sd0 * grow * 0.4;
  // inline engines with the exhaust at the back: shaft parallel to the crank, compressor toward the timing end
  const rot = !A.isV && sd0 < 0 ? -Math.PI / 2 : 0; const Y = V(0, 1, 0);
  const inner = new THREE.Group(); inner.position.copy(Tc); inner.scale.setScalar(s); inner.rotation.y = rot; g.add(inner);
  const fin = v.finish || 'cast';
  const alu = M(A, finishMat(fin === 'cast' ? 'cast' : fin, v.color, A.sh));
  const hot = glowMat(A, 'iron');
  const dark = M(A, finishMat('iron', 0x3a3d41, A.sh));
  // compressor volute (snail): spiral tube that grows, then a tangent discharge
  const cz = 0.26, a1 = 1.85 * Math.PI;
  const spc = spiral(0, 0, cz, 0.3, 0.37, 0, a1);
  const comp = [varTube(spc, t => lerp(0.045, 0.135, t), 64, 16)];
  const tg = V(-Math.sin(a1), Math.cos(a1), 0); const e = spc[spc.length - 1];
  const outEnd = e.clone().addScaledVector(tg, 0.42);
  comp.push(varTube([e, e.clone().addScaledVector(tg, 0.2), outEnd], t => 0.135 - 0.02 * t, 10, 16));
  comp.push(new THREE.CylinderGeometry(0.39, 0.39, 0.12, 40).rotateX(Math.PI / 2).translate(0, 0, cz - 0.02)); // backplate shroud
  const bell = new THREE.LatheGeometry([[0.16, 0], [0.165, 0.12], [0.18, 0.26], [0.21, 0.32], [0.215, 0.36]].map(p => new THREE.Vector2(p[0], p[1])), 36); bell.rotateX(Math.PI / 2); bell.translate(0, 0, cz + 0.04); comp.push(bell);
  for (let i = 0; i < 6; i++) { const a = i / 6 * TAU; comp.push(bolt(0.022, 0, 0, 0).rotateX(Math.PI / 2).translate(0.42 * Math.cos(a), 0.42 * Math.sin(a), cz + 0.04)); }
  add(inner, merge(comp), alu);
  // compressor wheel visible in the inlet
  const blades = [cylZ(0.05, 0.16, 0, 0, 0.02, 14)];
  const cone = new THREE.ConeGeometry(0.06, 0.12, 14); cone.rotateX(Math.PI / 2); cone.translate(0, 0, 0.15); blades.push(cone);
  for (let i = 0; i < 12; i++) { const bl = new THREE.BoxGeometry(0.006, 0.12, 0.14); bl.translate(0, 0.095, 0.02); bl.rotateY(i % 2 ? 0.55 : 0.45); bl.rotateZ(i / 12 * TAU); blades.push(bl); }
  const wheel = add(inner, merge(blades), M(A, finishMat('polished', null, A.sh))); wheel.position.z = cz + 0.1; out.anim.wheel = wheel;
  // centre housing (CHRA) with oil feed boss
  add(inner, merge([cylZ(0.15, 0.3, 0, 0, 0.0, 24), cylZ(0.19, 0.04, 0, 0, -0.12, 24), cylY(0.035, 0.12, 0, 0.14, 0, 8), cylY(0.04, 0.1, 0, -0.24, 0, 8)]), dark);
  // turbine volute (glows)
  const tz = -0.27, ta1 = 1.75 * Math.PI;
  const spt = spiral(0, 0, tz, 0.26, 0.33, Math.PI * 0.5, Math.PI * 0.5 + ta1);
  const turb = [varTube(spt, t => lerp(0.05, 0.14, t), 60, 16), new THREE.CylinderGeometry(0.33, 0.33, 0.14, 36).rotateX(Math.PI / 2).translate(0, 0, tz)];
  const tEnd = spt[spt.length - 1]; const ttg = V(-Math.sin(Math.PI * 0.5 + ta1), Math.cos(Math.PI * 0.5 + ta1), 0);
  const tInlet = tEnd.clone().addScaledVector(ttg, 0.18);
  turb.push(varTube([tEnd, tInlet], () => 0.14, 4, 16), rbox(0.42, 0.06, 0.38, 0, 0, 0).translate(tInlet.x, tInlet.y, tInlet.z));
  turb.push(cylZ(0.16, 0.22, 0, 0, tz - 0.16, 28), cylZ(0.22, 0.04, 0, 0, tz - 0.27, 28)); // outlet + flange
  add(inner, merge(turb), hot);
  // wastegate actuator can + rod (or VNT actuator for diesel)
  add(inner, merge([cylX(0.13, 0.1, 0.35, -0.38, 0.05, 24), new THREE.SphereGeometry(0.13, 16, 8, 0, TAU, 0, Math.PI / 2).rotateZ(-Math.PI / 2).translate(0.4, -0.38, 0.05), cylX(0.012, 0.45, 0.12, -0.38, -0.05, 6), cylY(0.05, 0.12, 0.35, -0.3, 0.05, 8)]), dark);
  const toW = (p) => p.clone().applyAxisAngle(Y, rot).multiplyScalar(s).add(Tc);
  // up-pipe(s) from manifold collector to turbine inlet
  const tInW = toW(tInlet);
  const ends = A.dyn.collectorEnds || [];
  const up = [];
  for (const ce of ends) {
    const mid = A.isV ? V(ce.x + 0.25, lerp(ce.y, tInW.y, 0.6) + 0.25, ce.z * 0.6) : V(lerp(ce.x, tInW.x, 0.5), lerp(ce.y, tInW.y, 0.5) + 0.12, lerp(ce.z, tInW.z, 0.5));
    up.push(tube([ce, mid, tInW.clone().add(V(0, 0.1 * s, 0)), tInW], 0.15 * A.B, 24, 12));
  }
  if (up.length) add(g, merge(up), glowMat(A, 'iron'));
  // braided oil feed to the block
  const oilFrom = toW(V(0, 0.2, 0)); const oilTo = V(oilFrom.x - 0.3, A.D * 0.55, A.isV ? 0.2 : sd0 * (A.zH + 0.02));
  add(g, tube([oilFrom, oilFrom.clone().add(V(0, 0.25, 0)), V(lerp(oilFrom.x, oilTo.x, 0.5), oilFrom.y + 0.2, lerp(oilFrom.z, oilTo.z, 0.5)), oilTo], 0.018, 30, 6), M(A, finishMat('braided', null, A.sh)));
  A.dyn.turbo = { compIn: toW(V(0, 0, cz + 0.42)), inDir: V(0, 0, 1).applyAxisAngle(Y, rot), compOut: toW(outEnd), turbOut: toW(V(0, 0, tz - 0.3)), outDir: V(0, 0, -1).applyAxisAngle(Y, rot), center: Tc.clone(), s };
  A.dyn.emitters.push({ p: toW(V(0.3, -0.2, tz)), d: V(-0.3, 0.7, 0.3 * sd0).normalize(), w: 3 });
  out.smokeAt = Tc.clone();
};

B_.supercharger = (v, A, g, out) => {
  // Eaton M112/M122 style: rounded rotor case with longitudinal ribs, bearing plate, long snout to the pulley, inlet elbow at the front
  const s = v.size || 1; const B = A.B;
  const len = (A.xMaxC - A.xMinC - 0.45) * (0.85 + 0.15 * s), xm = (A.xMinC + A.xMaxC) / 2 + 0.1, y = A.scY;
  const R = 0.42 * B * (0.9 + 0.1 * s), c = R * 0.78; const H = 2 * R * 0.98, W = 2 * (R + c) * 0.98;
  const fin = v.finish || 'cast'; const alu = M(A, finishMat(fin, v.color, A.sh));
  const cas = [rbox(len, H, W, xm, y, 0, R * 0.42, 4)];
  for (let i = 0; i < 5; i++) cas.push(rbox(len * 0.9, 0.06, 0.035, xm + 0.02, y + H / 2 + 0.02, (i - 2) * W * 0.17, 0.012, 1));
  for (const xe of [xm - len / 2, xm + len / 2]) cas.push(rbox(0.07, H * 1.06, W * 1.05, xe, y, 0, 0.05, 2));
  cas.push(rbox(len + 0.12, 0.06, W + 0.3, xm, y - H / 2 - 0.02, 0, 0.02, 1)); // mounting flange on the tray
  for (let i = 0; i < 8; i++) for (const sd of [-1, 1]) cas.push(bolt(0.025, xm - len / 2 + 0.05 + i * (len - 0.1) / 7, y - H / 2 + 0.03, sd * (W / 2 + 0.11)));
  // outlet "bottom" diffuser bulge at the rear
  cas.push(rbox(len * 0.35, H * 0.4, W * 0.8, xm + len * 0.28, y - H * 0.48, 0, 0.08, 2));
  const xs = xm - len / 2 - 0.04, xp = A.xBelt + 0.1;
  const snout = new THREE.LatheGeometry([[R * 0.8, 0], [R * 0.6, 0.1], [R * 0.36, (xs - xp) * 0.45], [R * 0.3, (xs - xp) * 0.85], [R * 0.36, xs - xp - 0.04], [R * 0.36, xs - xp]].map(p => new THREE.Vector2(p[0], p[1])), 28);
  snout.rotateZ(Math.PI / 2); snout.translate(xs, y, 0); cas.push(snout);
  // inlet elbow: rises from the front bearing plate, faces forward for the throttle body
  const iy = y + H / 2 + R * 0.35;
  cas.push(tube([V(xm - len / 2 + 0.3, y + H / 2 - 0.05, 0), V(xm - len / 2 + 0.25, iy, 0), V(xs - 0.05, iy, 0)], R * 0.55, 16, 24));
  cas.push(cylX(R * 0.68, 0.05, xs - 0.07, iy, 0, 28));
  add(g, merge(cas), alu, { ud: { clip: true } });
  const rotorShape = new THREE.Shape();
  for (let i = 0; i <= 72; i++) { const a = i / 72 * TAU; const rad = R * (0.62 + 0.33 * Math.pow(Math.abs(Math.cos(1.5 * a)), 0.8)); i ? rotorShape.lineTo(rad * Math.cos(a), rad * Math.sin(a)) : rotorShape.moveTo(rad * Math.cos(a), rad * Math.sin(a)); }
  const rg = alongX(rotorShape, len - 0.1, xm, 0, 2);
  { const p = rg.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), yy = p.getY(i), z = p.getZ(i); const a = (x - xm) / len * 1.1; p.setXYZ(i, x, yy * Math.cos(a) - z * Math.sin(a), yy * Math.sin(a) + z * Math.cos(a)); } rg.computeVertexNormals(); }
  const steel = M(A, finishMat('forged', null, A.sh));
  const ra = add(g, rg, steel); ra.position.set(0, y, -c * 0.92); const rb = add(g, rg.clone(), steel); rb.position.set(0, y, c * 0.92);
  out.anim.rotors = [ra, rb];
  A.dyn.sc = { inlet: V(xs - 0.1, iy, 0), R, len, xm, c, H, W };
  A.throttlePos = V(xs - 0.2, iy, 0);
};

B_.scPulley = (v, A, g, out) => {
  const r = 0.3 * A.B * (v.size || 1);
  const m = add(g, A.pulleyGeo(r, A.xBelt, 0.16), M(A, finishMat(v.finish || 'forged', v.color, A.sh)));
  m.position.set(0, A.scY, 0); out.anim.pulleys = [{ mesh: m, r }]; out.beltCircle = { y: A.scY, z: 0, r };
};

function downpipeGeo(A, start, s = 1) {
  const od = (A.dyn.turbo && A.dyn.turbo.outDir) || V(0, 0, 1); const zs = Math.sign(start.z || 1);
  const end = V(Math.max(start.x + 0.5, A.xMaxC + 0.2), A.groundY + 0.32, start.z + zs * 0.2);
  const p1 = start.clone().addScaledVector(od, 0.22);
  return { geo: tube([start, p1, p1.clone().add(V(0.05, -0.35, 0)), end.clone().add(V(-0.25, 0.3, 0)), end], 0.19 * A.B * Math.min(s, 1.25), 36, 14), end };
}
B_.downpipe = (v, A, g) => {
  const t = A.dyn.turbo; if (!t) return;
  const { geo, end } = downpipeGeo(A, t.turbOut, v.size || 1);
  const fl = cylY(0.24 * A.B, 0.04, 0, 0, 0, 24); orient(fl, t.outDir || V(0, 0, 1), t.turbOut);
  add(g, merge([geo, fl]), glowMat(A, v.finish || 'iron'));
  A.dyn.dpEnds = [end]; A.dyn.emitters.push({ p: end, d: V(0.6, -0.2, 0.6).normalize(), w: 3 });
};
B_.exhaust = (v, A, g, out, has) => {
  const mat = glowMat(A, v.finish || 'iron'); const geos = [];
  let starts = A.dyn.dpEnds;
  if (!has.downpipe) {
    starts = [];
    if (A.dyn.turbo) { const d = downpipeGeo(A, A.dyn.turbo.turbOut, 1); geos.push(d.geo); starts.push(d.end); }
    else for (const ce of A.dyn.collectorEnds || []) { const e = V(ce.x + 0.6, A.groundY + 0.3, ce.z * 1.15); geos.push(tube([ce, V(ce.x + 0.25, ce.y - 0.3, ce.z * 1.05), e], 0.17 * A.B, 20, 12)); starts.push(e); }
  }
  const cool = M(A, finishMat(v.finish === 'black' ? 'black' : v.finish === 'polished' ? 'polished' : 'steel', null, A.sh)); const coolG = [];
  for (const st of starts || []) {
    const catX = st.x + 0.5, catL = v.variant === 'decat' ? 0 : 0.7;
    if (catL) {
      const prof = [[0.001, 0], [0.12, 0], [0.24, 0.12], [0.26, 0.2], [0.26, catL - 0.2], [0.24, catL - 0.12], [0.12, catL], [0.001, catL]].map(p => new THREE.Vector2(p[0] * A.B / 0.8, p[1]));
      const cat = new THREE.LatheGeometry(prof, 28); cat.rotateZ(-Math.PI / 2); cat.translate(catX, st.y, st.z); geos.push(cat, cylX(0.14 * A.B, 0.5, st.x + 0.25, st.y, st.z, 16));
      coolG.push(cylX(0.13 * A.B, 2.2, catX + catL + 1.1, st.y, st.z, 16));
    } else coolG.push(cylX(0.15 * A.B, 2.9, st.x + 1.45, st.y, st.z, 16));
    A.dyn.emitters.push({ p: V(catX + catL + 2.2, st.y, st.z), d: V(1, 0, 0), w: 1, tail: true });
  }
  if (geos.length) add(g, merge(geos), mat);
  if (coolG.length) add(g, merge(coolG), cool);
};

B_.intakeManifold = (v, A, g) => {
  const fin = v.finish || (A.STY.intake === 'plastic' ? 'black' : 'cast');
  const mat = M(A, finishMat(fin, v.color, A.sh, fin === 'black' ? 'plastic' : 'alu'));
  const geos = []; const B = A.B;
  if (!A.isV) {
    const iz = -A.exhSide[0];
    const pz = iz * (A.zH + 0.38), py = A.portY + 0.05;
    // runners sweep out and down from the ports into a plenum low along the block (EA888 / 1.8T style)
    for (const cy of A.cyls) geos.push(tube([V(cy.x, A.portY, iz * (A.zH - 0.02)), V(cy.x, A.portY + 0.03, iz * (A.zH + 0.2)), V(cy.x, A.portY - 0.05, iz * (A.zH + 0.42)), V(cy.x, py - 0.32, iz * (A.zH + 0.48))], 0.15 * B, 28, 14));
    const plY = py - 0.42, plZ = iz * (A.zH + 0.5);
    geos.push(rbox(A.xMaxC - A.xMinC - 0.2, 0.4 * B * 2, 0.42 * B * 2, (A.xMinC + A.xMaxC) / 2, plY, plZ, 0.15, 3));
    for (let i = 0; i < 9; i++) geos.push(rbox(0.025, 0.4 * B * 2 + 0.03, 0.42 * B * 2 + 0.03, A.xMinC + 0.2 + i * (A.xMaxC - A.xMinC - 0.4) / 8, plY, plZ, 0.01, 1)); // moulding ribs
    geos.push(rbox(A.xMaxC - A.xMinC, 0.5 * B, 0.06, (A.xMinC + A.xMaxC) / 2, A.portY, iz * (A.zH + 0.03), 0.02, 1)); // head flange
    for (const cy of A.cyls) for (const dx of [-0.32, 0.32]) geos.push(bolt(0.028, 0, 0, 0).rotateX(iz * Math.PI / 2).translate(cy.x + dx * B, A.portY + 0.22 * B, iz * (A.zH + 0.07)));
    // neck to the throttle at the timing end
    geos.push(tube([V(A.xMinC + 0.15, plY, plZ), V(A.xMinC - 0.05, plY + 0.05, plZ), V(A.xMinC - 0.18, plY + 0.1, plZ)], 0.2 * B, 10, 16));
    A.throttlePos = V(A.xMinC - 0.22, plY + 0.1, plZ);
  } else {
    const pyV = (A.D + A.headH * 0.45) * Math.cos(A.half * D2R) + 0.12;
    for (const cy of A.cyls) {
      const port = A.toWorld(cy.bank, cy.x, A.portY, -A.exhSide[cy.bank] * (A.zH - 0.02));
      const port2 = A.toWorld(cy.bank, cy.x, A.portY + 0.12, -A.exhSide[cy.bank] * (A.zH - 0.25));
      geos.push(tube([port, port2, V(cy.x, pyV - 0.08, port.z * 0.25), V(cy.x, pyV, 0)], 0.13 * B, 20, 12));
    }
    if (A.sc && A.dyn.sc) { const sc = A.dyn.sc; geos.push(rbox(sc.len + 0.3, 0.22, sc.W + 1.35, sc.xm, A.scY - sc.H / 2 - 0.14, 0, 0.07, 2)); for (let i = 0; i < 7; i++) geos.push(rbox(0.04, 0.05, sc.W + 1.3, sc.xm - sc.len / 2 + i * sc.len / 6, A.scY - sc.H / 2 - 0.02, 0, 0.015, 1)); }
    if (!A.sc) {
      geos.push(rbox(A.xMaxC - A.xMinC - 0.15, 0.45 * B * 2, 0.55 * B * 2, (A.xMinC + A.xMaxC) / 2, pyV + 0.05, 0, 0.15, 3));
      A.throttlePos = V(A.xMinC - 0.05, pyV + 0.05, 0);
    }
  }
  add(g, merge(geos), mat, { ud: { ghost: !A.isV && A.exhSide[0] < 0 } });
};

B_.throttle = (v, A, g, out) => {
  const p = A.throttlePos; if (!p) return; const s = v.size || 1; const r = (A.sc ? 0.32 : 0.2) * A.B * s;
  const body = M(A, finishMat(v.finish || 'cast', v.color, A.sh));
  add(g, merge([cylX(r * 1.15, 0.22, p.x, p.y, p.z, 28, true), cylX(r * 1.35, 0.04, p.x + 0.1, p.y, p.z, 28), rbox(0.14, 0.18, 0.12, p.x, p.y - r * 1.3, p.z + r * 0.9, 0.03, 2), cylX(0.03, 0.26, p.x, p.y, p.z, 8)]), body);
  const plate = add(g, cylX(r * 1.1, 0.008, 0, 0, 0, 24), M(A, finishMat('polished', 0xc9a25a, A.sh))); plate.position.copy(p);
  out.anim.throttle = plate;
  A.dyn.throttleIn = V(p.x - 0.12, p.y, p.z);
};

B_.intercooler = (v, A, g, out) => {
  const s = v.size || 1; const B = A.B;
  const coreMat = M(A, new THREE.MeshStandardMaterial({ map: A.sh.fins, metalness: 0.7, roughness: 0.5 }));
  const tankMat = M(A, finishMat(v.finish || 'cast', v.color, A.sh));
  const variant = v.variant || (A.sc ? 'twin_brick' : 'smic');
  if (variant === 'twin_brick') {
    // AJ34S: two water-to-air bricks under ribbed cast covers either side of the blower, joined by coolant hoses at the front
    const sc = A.dyn.sc; if (!sc) return;
    const cg = [], hs = [];
    for (const sd of [-1, 1]) {
      const z = sd * (sc.W / 2 + 0.3 * s), yb = A.scY - sc.H * 0.22;
      cg.push(rbox(sc.len * 0.98, 0.3 * s, 0.52 * s, sc.xm, yb, z, 0.09, 3));
      for (let i = 0; i < 3; i++) cg.push(rbox(sc.len * 0.9, 0.04, 0.03, sc.xm, yb + 0.15 * s + 0.01, z + (i - 1) * 0.15 * s, 0.01, 1));
      for (let i = 0; i < 6; i++) cg.push(bolt(0.022, sc.xm - sc.len * 0.45 + i * sc.len * 0.18, yb + 0.15 * s, z + sd * 0.22 * s));
      cg.push(cylX(0.05, 0.22, sc.xm - sc.len / 2 - 0.1, yb, z, 12));
      hs.push(V(sc.xm - sc.len / 2 - 0.2, yb, z));
    }
    add(g, merge(cg), tankMat);
    const h = hose([hs[0], V(hs[0].x - 0.25, hs[0].y - 0.1, hs[0].z * 0.5), V(hs[1].x - 0.25, hs[1].y - 0.1, hs[1].z * 0.5), hs[1]], 0.045);
    add(g, h.hose, M(A, finishMat('rubber', null, A.sh))); add(g, h.clamps, M(A, finishMat('steel', null, A.sh)));
    return;
  }
  const t = A.dyn.turbo; const from = t ? t.compOut : null, to = A.dyn.throttleIn; if (!from || !to) return;
  const zt = Math.sign(from.z) || 1, zi = Math.sign(to.z) || -zt; const yLow = A.groundY + 0.5;
  const pipeMat = M(A, finishMat(variant === 'fmic' ? 'satin' : 'black', null, A.sh, 'plastic'));
  const coup = M(A, finishMat(variant === 'fmic' ? 'black' : 'rubber', variant === 'fmic' ? 0x1b2a44 : null, A.sh, 'plastic'));
  const r = 0.11 * B * Math.sqrt(s); let p1, p2;
  const side = Math.max(A.wide + 0.55, Math.abs(from.z) + 0.15);
  if (variant === 'fmic') {
    const w = 2.1 * s, h = 0.7 * s, x = A.xBelt - 2.05, y = A.groundY + 0.3 + h / 2;
    add(g, boxG(0.14, h, w, x, y, 0), coreMat, { ud: { ghost: true } });
    add(g, merge([rbox(0.2, h * 1.1, 0.22, x, y, w / 2 + 0.09, 0.06, 2), rbox(0.2, h * 1.1, 0.22, x, y, -w / 2 - 0.09, 0.06, 2)]), tankMat, { ud: { ghost: true } });
    const inP = V(x + 0.05, y, zt * (w / 2 + 0.2)), outP = V(x + 0.05, y, -zt * (w / 2 + 0.2));
    p1 = [from, from.clone().add(V(0, -0.15, zt * 0.25)), V(from.x, yLow, zt * side), V(A.xBelt - 0.3, yLow, zt * side), V(inP.x + 0.35, inP.y, inP.z), inP];
    p2 = [outP, V(outP.x + 0.35, outP.y, outP.z), V(A.xBelt - 0.3, yLow + 0.1, -zt * side), V(to.x - 0.35, to.y - 0.25, zi * Math.max(Math.abs(to.z), A.wide + 0.4)), V(to.x - 0.3, to.y, to.z), to];
  } else {
    // side-mount: small core standing in the front corner on the turbo side
    const w = 0.75 * s, h = 0.6 * s, x = A.xBelt - 1.05, y = A.groundY + 0.3 + h / 2, z = zt * (side + 0.25);
    add(g, boxG(0.12, h, w, x, y, z), coreMat, { ud: { ghost: true } });
    add(g, merge([rbox(0.16, 0.16, w + 0.04, x, y + h / 2 + 0.06, z, 0.05, 2), rbox(0.16, 0.16, w + 0.04, x, y - h / 2 - 0.06, z, 0.05, 2)]), tankMat, { ud: { ghost: true } });
    const inP = V(x + 0.1, y + h / 2 + 0.06, z), outP = V(x + 0.1, y - h / 2 - 0.06, z);
    p1 = [from, from.clone().add(V(0, -0.15, zt * 0.25)), V(from.x, yLow + 0.3, zt * side), V(A.xBelt - 0.2, y + h / 2 + 0.1, zt * side), inP];
    p2 = [outP, V(x + 0.45, yLow - 0.15, z * 0.8), V(A.xBelt - 0.5, yLow - 0.15, 0), V(A.xBelt - 0.35, yLow, zi * (A.wide + 0.4)), V(to.x - 0.35, to.y - 0.25, zi * Math.max(Math.abs(to.z), A.wide + 0.4)), V(to.x - 0.3, to.y, to.z), to];
  }
  const h1 = hose(p1, r), h2 = hose(p2, r);
  add(g, merge([h1.hose, h2.hose]), pipeMat); add(g, merge([h1.clamps, h2.clamps]), coup);
};

B_.intake = (v, A, g) => {
  // filter sits on the inlet: a cone directly on a short coupler, or an airbox on a bracket next to the inlet
  const t = A.dyn.turbo; const target = t ? t.compIn : (A.dyn.throttleIn || (A.dyn.sc && A.dyn.sc.inlet)); if (!target) return;
  const dir = (t ? t.inDir : V(-1, 0, 0)).clone().normalize();
  const cone = v.variant === 'cone' || v.kind === 'cone';
  const mat = M(A, finishMat(v.finish || (cone ? 'red' : 'black'), v.color, A.sh, 'plastic'));
  const rub = M(A, finishMat('rubber', null, A.sh)); const clampM = M(A, finishMat('steel', null, A.sh));
  const rr = 0.13 * A.B / 0.8;
  if (cone) {
    const sz = v.size || 1; const base = target.clone().addScaledVector(dir, 0.22);
    const c = new THREE.LatheGeometry([[0.001, 0], [0.16, 0], [0.17, 0.04], [0.27, 0.1], [0.27, 0.16], [0.21, 0.5], [0.2, 0.55], [0.001, 0.56]].map(p => new THREE.Vector2(p[0] * sz, p[1] * sz)), 32);
    orient(c, dir, base); add(g, c, mat);
    const cap = new THREE.CylinderGeometry(0.2 * sz, 0.2 * sz, 0.02, 24).translate(0, 0.56 * sz, 0); orient(cap, dir, base); add(g, cap, clampM);
    const h = hose([target, target.clone().addScaledVector(dir, 0.12), base], rr); add(g, h.hose, rub); add(g, h.clamps, clampM);
    return;
  }
  const L = A.isV ? 0.85 : 0.95;
  let box = target.clone().addScaledVector(dir, L); box.y = Math.max(box.y - 0.15, A.groundY + 0.6);
  const along = Math.abs(dir.x) > 0.5;
  const bw = along ? 0.95 : 0.6, bd = along ? 0.6 : 0.95;
  add(g, merge([rbox(bw, 0.45, bd, box.x, box.y, box.z, 0.1, 3), rbox(bw + 0.02, 0.06, bd + 0.02, box.x, box.y + 0.05, box.z, 0.03, 1)]), mat);
  const outP = box.clone().addScaledVector(dir, -(along ? bw : bd) / 2 - 0.02);
  const snorkel = box.clone().addScaledVector(dir, (along ? bw : bd) / 2 + 0.15); snorkel.y -= 0.05;
  add(g, merge([tube([box.clone().addScaledVector(dir, (along ? bw : bd) / 2 - 0.05), snorkel], 0.1, 6, 14)]), mat);
  // bracket down to the block so it doesn't float
  const foot = V(box.x, Math.min(box.y - 0.3, A.D * 0.6), Math.sign(box.z || 1) * Math.min(Math.abs(box.z), A.isV ? A.zCC : A.zH + 0.05));
  add(g, merge([tube([box.clone().add(V(0, -0.22, 0)), V(box.x, box.y - 0.35, lerp(box.z, foot.z, 0.5)), foot], 0.025, 12, 6), cylY(0.05, 0.04, foot.x, foot.y, foot.z, 8)]), M(A, finishMat('black', 0x222326, A.sh)));
  const h = hose([outP, outP.clone().addScaledVector(dir, -0.12), target.clone().addScaledVector(dir, 0.12), target], rr);
  add(g, h.hose, rub); add(g, h.clamps, clampM);
};

B_.fuelPump = (v, A, g, out) => {
  const mat = M(A, finishMat(v.finish || 'cast', v.color, A.sh));
  if (v.kind === 'vp44' || A.diesel) {
    // Bosch VP44 radial-piston distributor pump: aluminium body, drive flange, black pump control unit on top, outlet fittings at the rear
    const y = A.D * 0.95, px = A.xBelt + 0.5; const sz = v.size || 1;
    const body = [rbox(0.62 * sz, 0.42 * sz, 0.4 * sz, px, y, 0, 0.07, 2), cylX(0.2 * sz, 0.26, px - 0.42 * sz, y, 0, 28), cylX(0.25 * sz, 0.05, px - 0.52 * sz, y, 0, 28),
      cylX(0.12, 0.2, A.xBelt + 0.1, y, 0, 16), cylY(0.07, 0.12, px - 0.1, y + 0.24 * sz, 0.1, 12), cylY(0.07, 0.12, px - 0.1, y + 0.24 * sz, -0.1, 12)];
    for (let i = 0; i < 6; i++) body.push(bolt(0.025, 0, 0, 0).rotateZ(-Math.PI / 2).translate(px + 0.3 * sz, y + 0.12 * Math.cos(i / 6 * TAU), 0.12 * Math.sin(i / 6 * TAU)));
    add(g, merge(body), M(A, finishMat(v.finish && v.finish !== 'cast' ? v.finish : 'satin', v.color, A.sh)));
    add(g, merge([rbox(0.5 * sz, 0.12, 0.36 * sz, px + 0.02, y + 0.26 * sz, 0, 0.03, 2), rbox(0.14, 0.08, 0.1, px - 0.2, y + 0.3 * sz, 0.2 * sz, 0.02, 1)]), M(A, finishMat('black', null, A.sh, 'plastic')));
    const outs = []; for (let i = 0; i < 6; i++) outs.push(cylX(0.025, 0.08, px + 0.34 * sz, y + 0.1 - (i % 2) * 0.12, (i - 2.5) * 0.055, 8));
    add(g, merge(outs), M(A, finishMat('steel', null, A.sh)));
    // low/high pressure fuel hoses with clamps into the pump
    const fh = hose([V(px - 0.05, y - 0.1, 0.22 * sz), V(px - 0.1, y - 0.35, 0.5), V(px + 0.3, y - 0.5, 0.8), V(A.xMinC + 0.2, A.D * 0.3, A.zCC + 0.4)], 0.022);
    add(g, fh.hose, M(A, finishMat('rubber', null, A.sh))); add(g, fh.clamps, M(A, finishMat('steel', null, A.sh)));
    A.dyn.pumpOuts = Array.from({ length: 6 }, (_, i) => V(px + 0.38 * sz, y + 0.1 - (i % 2) * 0.12, (i - 2.5) * 0.055));
    A.dyn.pump = V(px + 0.36 * sz, y + 0.05, 0); return;
  }
  if (v.kind === 'hpfp' || A.STY.iem) { // cam-driven DI pump on the cam cover end
    const p = A.toWorld(0, A.xMaxC - 0.2, A.topY + 0.05, -0.25 * A.B * A.exhSide[0]);
    add(g, merge([cylY(0.11, 0.28, p.x, p.y, p.z, 20), cylY(0.14, 0.04, p.x, p.y, p.z, 20), cylY(0.05, 0.08, p.x, p.y + 0.28, p.z, 10)]), mat);
    A.dyn.pump = V(p.x, p.y + 0.34, p.z); return;
  }
  g.visible = true; // in-tank pump: nothing on the engine
};

B_.injectors = (v, A, g) => {
  const s = v.size || 1; const steel = M(A, finishMat('polished', null, A.sh)); const body = M(A, finishMat('black', null, A.sh, 'plastic'));
  const geos = [], bodies = [], lines = [];
  if (A.diesel) {
    for (const cy of A.cyls) { const t = A.toWorld(cy.bank, cy.x, A.topY - 0.25 * A.B, 0); const dir = A.toWorld(cy.bank, 0, 1, 0); geos.push(orient(cylY(0.07 * A.B * s, 0.5 * A.B, 0, 0, 0, 12), dir, t), orient(cylY(0.1 * A.B, 0.08 * A.B, 0, 0.45 * A.B, 0, 6), dir, t)); }
    const pump = A.dyn.pump || V(A.xBelt + 0.65, A.D * 0.8 + 0.2, 0);
    // high-pressure steel lines: leave the pump outlets, run back along the valley and over each bank to its injectors
    const outs = A.dyn.pumpOuts;
    A.cyls.forEach((cy, i) => {
      const tip = A.toWorld(cy.bank, cy.x, A.topY + 0.2 * A.B, 0);
      const o = outs ? outs[i % outs.length] : pump;
      const side = Math.sign(tip.z || (cy.bank ? 1 : -1));
      lines.push(tube([o, o.clone().add(V(0.18, 0.05, side * 0.05)), V(o.x + 0.45, A.D + A.headH * 0.9, side * 0.25), V(lerp(o.x + 0.5, cy.x, 0.6), tip.y + 0.22, side * Math.abs(tip.z) * 0.55), V(cy.x, tip.y + 0.18, tip.z), tip], 0.017, 40, 6));
      lines.push(cylY(0.035, 0.05, tip.x, tip.y + 0.02, tip.z, 6).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), A.toWorld(cy.bank, 0, 1, 0).normalize())));
    });
    add(g, merge(geos), steel); add(g, merge(lines), M(A, finishMat('steel', 0xb8bec5, A.sh))); return;
  }
  for (let b = 0; b < A.nb; b++) {
    const sd = A.exhSide[b]; const bc = A.cyls.filter(c => c.bank === b); const [xa, xb] = A.bankRange[b];
    const ry = A.portY + 0.42 * A.B, rz = -sd * (A.zH + 0.12);
    geos.push(cylX(0.05 * s, xb - xa - 0.1, (xa + xb) / 2, ry, rz, 14).applyMatrix4(A.bankMat[b]));
    for (const cy of bc) { bodies.push(cylY(0.05 * A.B * s, 0.22 * A.B, cy.x, ry - 0.2 * A.B, rz, 12).applyMatrix4(A.bankMat[b])); geos.push(boxG(0.08, 0.04, 0.07, cy.x, ry - 0.05, rz).applyMatrix4(A.bankMat[b])); }
    const feedFrom = A.dyn.pump || A.toWorld(b, xa - 0.3, ry, rz - sd * 0.3);
    lines.push(tube([A.toWorld(b, xa + 0.05, ry, rz), A.toWorld(b, xa - 0.1, ry + 0.15, rz), feedFrom], 0.016, 24, 6));
  }
  add(g, merge(geos), steel); add(g, merge(bodies), body); add(g, merge(lines), M(A, finishMat('braided', null, A.sh)));
};

B_.ignition = (v, A, g) => {
  if (A.diesel) return;
  const coilMat = M(A, finishMat('black', v.color, A.sh, 'plastic'));
  const capMat = M(A, finishMat(v.variant === 'r8' ? 'red' : 'black', v.variant === 'r8' ? 0xc0141c : 0x2a2c30, A.sh, 'plastic'));
  const plugMat = M(A, finishMat('black', 0x5a3a20, A.sh, 'plastic'));
  const coils = [], caps = [], conn = [], loom = [];
  for (let b = 0; b < A.nb; b++) {
    const bc = A.cyls.filter(c => c.bank === b);
    for (const cy of bc) {
      const t = A.topY;
      coils.push(cylY(0.12 * A.B, 0.28 * A.B, cy.x, t - 0.06, 0, 16).applyMatrix4(A.bankMat[b]));
      caps.push(rbox(0.3 * A.B, 0.12 * A.B, 0.3 * A.B, cy.x, t + 0.2 * A.B, 0.03, 0.03, 2).applyMatrix4(A.bankMat[b]));
      conn.push(rbox(0.12 * A.B, 0.1 * A.B, 0.14 * A.B, cy.x, t + 0.23 * A.B, 0.2 * A.B, 0.015, 1).applyMatrix4(A.bankMat[b]));
    }
    const bx = bc.map(c => c.x);
    const pts = bx.map(x => V(x, A.topY + 0.27 * A.B, 0.3 * A.B)); pts.unshift(V(Math.min(...bx) - 0.45, A.topY + 0.15 * A.B, 0.35 * A.B)); pts.push(V(Math.max(...bx) + 0.3, A.topY + 0.2 * A.B, 0.35 * A.B));
    loom.push(tube(pts, 0.025, 50, 8).applyMatrix4(A.bankMat[b]));
  }
  add(g, merge(coils), coilMat); add(g, merge(caps), capMat); add(g, merge(conn), plugMat); add(g, merge(loom), M(A, finishMat('rubber', 0x18191b, A.sh)));
};

function accBody(A, g, a, kind, v, out) {
  const mat = M(A, finishMat(v.finish || 'cast', v.color, A.sh)); const r = a.r;
  const pulley = add(g, A.pulleyGeo(r, A.xBelt, 0.16), M(A, finishMat('forged', 0x5c636b, A.sh))); pulley.position.set(0, a.y, a.z);
  const geos = [];
  if (kind === 'alternator') {
    const R = r * 2.1 * (v.size || 1);
    geos.push(cylX(R, 0.5, A.xBelt + 0.38, a.y, a.z, 32));
    for (let i = 0; i < 7; i++) geos.push(cylX(R * 1.04, 0.022, A.xBelt + 0.17 + i * 0.07, a.y, a.z, 32));
    for (let i = 0; i < 10; i++) { const an = i / 10 * TAU; geos.push(boxG(0.4, 0.02, 0.06, A.xBelt + 0.38, a.y + R * 0.98 * Math.cos(an), a.z + R * 0.98 * Math.sin(an)).rotateX(0)); }
    geos.push(cylX(R * 0.5, 0.08, A.xBelt + 0.66, a.y, a.z, 20), boxG(0.1, 0.1, 0.12, A.xBelt + 0.6, a.y + R * 0.8, a.z));
    // fan behind the pulley
    const fan = [cylX(R * 0.85, 0.02, A.xBelt + 0.11, 0, 0, 24)]; for (let i = 0; i < 12; i++) { const an = i / 12 * TAU; fan.push(boxG(0.05, R * 0.5, 0.01, A.xBelt + 0.13, R * 0.55 * Math.cos(an), R * 0.55 * Math.sin(an)).rotateX(0)); }
    const f = add(g, merge(fan), M(A, finishMat('iron', 0x2b2e32, A.sh))); f.position.set(0, a.y, a.z); out.anim.pulleys.push({ mesh: f, r });
  } else {
    const R = r * 1.9;
    geos.push(cylX(R, 0.6, A.xBelt + 0.42, a.y, a.z, 32), cylX(R * 1.05, 0.05, A.xBelt + 0.15, a.y, a.z, 32), cylX(R * 1.05, 0.05, A.xBelt + 0.7, a.y, a.z, 32));
    for (const dz of [-1, 1]) geos.push(boxG(0.12, 0.12, 0.1, A.xBelt + 0.55, a.y + R * 0.8, a.z + dz * R * 0.4));
    const ln = tube([V(A.xBelt + 0.55, a.y + R * 0.9, a.z), V(A.xBelt + 0.6, a.y + R + 0.3, a.z * 1.1), V(A.xBelt + 1.0, a.y + R + 0.5, a.z * 1.2)], 0.035, 20, 8);
    add(g, ln, M(A, finishMat('rubber', null, A.sh)));
  }
  add(g, merge(geos), mat);
  out.anim.pulleys.push({ mesh: pulley, r }); out.beltCircle = { y: a.y, z: a.z, r };
}
B_.alternator = (v, A, g, out) => accBody(A, g, A.accs.alt, 'alternator', v, out);
B_.acCompressor = (v, A, g, out) => accBody(A, g, A.accs.ac, 'ac', v, out);

B_.oilCooler = (v, A, g) => {
  const mat = M(A, finishMat(v.finish || 'cast', v.color, A.sh)); const fx = A.xMinC + 0.5 + (A.isV ? 0.3 : 0), fy = A.yBot + 0.25, fz = -(A.isV ? A.zCC : A.zH) - 0.12;
  add(g, merge([rbox(0.35, 0.32, 0.14, fx, fy, fz, 0.05, 2), cylZ(0.14, 0.1, fx, fy - 0.05, fz - 0.12, 20)]), mat);
  if (v.variant === 'external') {
    add(g, boxG(0.5, 0.35, 0.06, A.xBelt - 0.6, A.groundY + 0.5, -0.9), M(A, new THREE.MeshStandardMaterial({ map: A.sh.fins, metalness: 0.7, roughness: 0.4 })), { ud: { ghost: true } });
    const br = M(A, finishMat('braided', null, A.sh));
    add(g, merge([tube([V(fx, fy, fz - 0.1), V(fx - 0.6, fy - 0.1, fz - 0.3), V(A.xBelt - 0.6, A.groundY + 0.6, -0.9)], 0.02, 24, 6), tube([V(fx + 0.1, fy - 0.1, fz - 0.1), V(fx - 0.5, fy - 0.2, fz - 0.4), V(A.xBelt - 0.6, A.groundY + 0.4, -0.9)], 0.02, 24, 6)]), br);
  }
};
function headHSafe(A) { return A.D + A.headH; }
B_.radiator = (v, A, g) => {
  const s = v.size || 1; const x = A.xBelt - 1.7; const h = (A.D + A.headH) * 0.95 * s, w = (A.isV ? 2.6 : 2.2) * s, y = A.groundY + 0.25 + h / 2;
  add(g, boxG(0.12, h, w, x, y, 0), M(A, new THREE.MeshStandardMaterial({ map: A.sh.fins, metalness: 0.6, roughness: 0.5 })), { ud: { ghost: true } });
  add(g, merge([rbox(0.16, 0.14, w + 0.1, x, y + h / 2 + 0.05, 0, 0.05, 2), rbox(0.16, 0.14, w + 0.1, x, y - h / 2 - 0.05, 0, 0.05, 2)]), M(A, finishMat(v.finish || 'black', v.color, A.sh, 'plastic')), { ud: { ghost: true } });
  const rub = M(A, finishMat('rubber', null, A.sh));
  // coolant hoses: upper hose from the radiator top tank back along the side to the thermostat housing on the head,
  // lower hose from the bottom tank to the water pump at the front. Routed low and close, no loops.
  const zs = A.isV ? 1 : -A.exhSide[0]; const zSide = (A.isV ? A.zCC : A.zH) + 0.3;
  const yTop = y + h / 2 - 0.12, yBotR = y - h / 2 + 0.12;
  const th = V(A.xMinC + 0.1, A.D + A.headH * 0.55, zs * (A.isV ? A.zCC * 0.55 : A.zH * 0.7));
  const h1 = hose([V(x + 0.08, yTop, zs * w * 0.3), V(x + 0.5, yTop - 0.05, zs * zSide), V(lerp(x + 0.5, A.xMinC, 0.55), lerp(yTop, th.y, 0.5), zs * zSide), V(A.xMinC - 0.05, th.y + 0.05, zs * (zSide - 0.05)), th], 0.065);
  const wp = V(A.xBelt + 0.35, A.D * 0.55, -zs * 0.2);
  const h2 = hose([V(x + 0.08, yBotR, -zs * w * 0.3), V(x + 0.55, yBotR - 0.05, -zs * (zSide - 0.2)), V(A.xBelt - 0.35, lerp(yBotR, wp.y, 0.6), -zs * (zSide - 0.35)), wp], 0.065);
  add(g, merge([h1.hose, h2.hose]), rub, { ud: { ghost: true } }); add(g, merge([h1.clamps, h2.clamps]), M(A, finishMat('polished', null, A.sh)), { ud: { ghost: true } });
};
B_.ecu = (v, A, g) => {
  const x = A.xMaxC + 0.5, y = A.D + A.headH + 0.2, z = -(A.isV ? A.zCC + 0.9 : A.zH + 1.1);
  add(g, merge([rbox(0.55, 0.1, 0.4, x, y, z, 0.03, 2), ...Array.from({ length: 8 }, (_, i) => boxG(0.5, 0.03, 0.012, x, y + 0.06, z - 0.16 + i * 0.045))]), M(A, finishMat(v.finish || 'cast', v.color, A.sh)));
  add(g, rbox(0.2, 0.08, 0.12, x - 0.25, y, z + 0.12, 0.02, 1), M(A, finishMat('black', null, A.sh, 'plastic')));
  add(g, tube([V(x - 0.35, y, z + 0.12), V(x - 0.7, y - 0.1, z + 0.4), V(A.xMaxC - 0.3, A.topY + 0.1, A.isV ? -0.3 : -A.zH * 0.5)], 0.03, 30, 8), M(A, finishMat('rubber', 0x17181a, A.sh)));
};
B_.headGasket = (v, A, g) => {
  const mat = M(A, finishMat(v.finish === 'mls' || v.variant === 'mls' ? 'forged' : 'copper', v.variant === 'mls' ? 0x8a9097 : 0x7a5a3a, A.sh));
  for (let b = 0; b < A.nb; b++) { const [xa, xb] = A.bankRange[b]; add(g, boxG(xb - xa, 0.012, 2 * A.zH * 1.01, (xa + xb) / 2, A.D + 0.006, 0).applyMatrix4(A.bankMat[b]), mat, { ud: { clipBank: b } }); }
};
B_.clutch = (v, A, g) => {
  g.userData.parent = 'crank';
  const pp = M(A, finishMat(v.finish || 'forged', v.color, A.sh)); const disc = M(A, finishMat(v.variant === 'ceramic' ? 'copper' : 'iron', v.variant === 'ceramic' ? 0xa0703a : 0x3b3a38, A.sh));
  add(g, cylX(A.fwR * 0.82, 0.05, A.xFW + 0.1, 0, 0, 40), disc);
  const pg = [cylX(A.fwR * 0.6, 0.08, A.xFW + 0.18, 0, 0, 32)]; for (let i = 0; i < 6; i++) { const a = i / 6 * TAU; pg.push(cylX(0.04, 0.06, A.xFW + 0.24, Math.cos(a) * A.fwR * 0.5, Math.sin(a) * A.fwR * 0.5, 6)); }
  if (v.variant === 'twin') pg.push(cylX(A.fwR * 0.8, 0.05, A.xFW + 0.3, 0, 0, 40));
  add(g, merge(pg), pp);
};

export function buildPart(slot, visual, A, has) {
  const g = new THREE.Group(); g.name = 'part:' + slot; g.userData.slot = slot;
  const out = { group: g, anim: { pulleys: [] }, beltCircle: null, smokeAt: null };
  const v = visual || {};
  const fn = B_[slot] || B_[v.kind];
  if (fn) fn(v, A, g, out, has || {});
  g.traverse(o => { if (o.isMesh) o.userData.slot = slot; });
  return out;
}
