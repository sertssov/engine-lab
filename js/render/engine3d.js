// Engine Lab — procedural 3D cutaway engine renderer (helper B). Original code, three.js r170.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RoomEnvironment } from './RoomEnvironment.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { createShared, disposeShared, finishMat } from './mats.js';
import { STOCK_VISUALS, INTERNAL_SLOTS, BUILD_ORDER, DEPENDENTS, buildPart } from './parts3d.js';
import { ClipGTAOPass, HazeShader } from './ao.js';
import { S, clamp, lerp, rnd, mod, norm, merge, cylX, cylY, cylZ, boxG, rbox, alongX, toothR, gearShape, gearSectorShape, hull, loopPath, tube, Helix, D2R, TAU, varTube, hose, bolt, orient } from './geo.js';

// ---------- textures ----------
function canvasTex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function makeDotTex() {
  return canvasTex(64, 64, (g) => {
    const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.35, 'rgba(255,255,255,0.6)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  });
}
function makeHatchTex() {
  const t = canvasTex(128, 128, (g) => {
    g.fillStyle = '#5c1f18'; g.fillRect(0, 0, 128, 128);
    g.strokeStyle = 'rgba(255,150,120,0.22)'; g.lineWidth = 5;
    for (let i = -128; i < 256; i += 22) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i + 128, 128); g.stroke(); }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1, 1); return t;
}
function makeNoiseTex() {
  const t = canvasTex(256, 256, (g) => {
    const im = g.createImageData(256, 256);
    for (let i = 0; i < 256 * 256; i++) { const v = 110 + Math.random() * 60 + (Math.random() < 0.02 ? 50 : 0); im.data[i * 4] = im.data[i * 4 + 1] = im.data[i * 4 + 2] = v; im.data[i * 4 + 3] = 255; }
    g.putImageData(im, 0, 0);
  });
  t.colorSpace = THREE.NoColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(3, 3); return t;
}
function makeTextTex(text, redFrom = 0) {
  return canvasTex(1024, 256, (g) => {
    g.font = 'bold 150px Arial, Helvetica, sans-serif'; g.textAlign = 'left'; g.textBaseline = 'middle';
    let wTot = g.measureText(text).width; if (wTot > 940) { g.font = 'bold ' + Math.floor(150 * 940 / wTot) + 'px Arial, Helvetica, sans-serif'; wTot = g.measureText(text).width; } let x = 512 - wTot / 2;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i]; g.fillStyle = (redFrom && i >= redFrom) ? '#d0141e' : '#c9ced4';
      g.shadowColor = 'rgba(0,0,0,0.6)'; g.shadowBlur = 6; g.fillText(ch, x, 128); x += g.measureText(ch).width;
    }
  });
}
function makeBgTex() {
  return canvasTex(512, 512, (g) => {
    const gr = g.createRadialGradient(256, 230, 20, 256, 256, 380);
    gr.addColorStop(0, '#1a232c'); gr.addColorStop(0.55, '#0e141a'); gr.addColorStop(1, '#06090c');
    g.fillStyle = gr; g.fillRect(0, 0, 512, 512);
  });
}
function makeFloorTex() {
  return canvasTex(512, 512, (g) => {
    const gr = g.createRadialGradient(256, 256, 0, 256, 256, 256);
    gr.addColorStop(0, 'rgba(60,170,200,0.20)'); gr.addColorStop(0.5, 'rgba(40,110,140,0.08)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 512, 512);
    g.strokeStyle = 'rgba(90,200,230,0.18)'; g.lineWidth = 2;
    for (const rr of [120, 180, 240]) { g.beginPath(); g.arc(256, 256, rr, 0, TAU); g.stroke(); }
  });
}

// ---------- particles (smoke & sparks) ----------
const PVS = 'attribute vec3 pcolor; attribute float palpha; attribute float psize; uniform float scale; varying vec3 vC; varying float vA;' +
  'void main(){ vC=pcolor; vA=palpha; vec4 mv=modelViewMatrix*vec4(position,1.0); gl_PointSize=psize*scale/max(0.05,-mv.z); gl_Position=projectionMatrix*mv; }';
const PFS = 'uniform sampler2D map; varying vec3 vC; varying float vA; void main(){ vec4 t=texture2D(map,gl_PointCoord); gl_FragColor=vec4(vC*t.rgb, t.a*vA); }';
class Particles {
  constructor(max, additive, tex) {
    this.max = max; this.n = 0;
    this.p = new Float32Array(max * 3); this.v = new Float32Array(max * 3); this.c = new Float32Array(max * 3);
    this.a = new Float32Array(max); this.s = new Float32Array(max); this.life = new Float32Array(max); this.age = new Float32Array(max);
    this.grow = new Float32Array(max); this.grav = new Float32Array(max); this.a0 = new Float32Array(max); this.drag = new Float32Array(max);
    const g = new THREE.BufferGeometry();
    this.attrs = {
      position: new THREE.BufferAttribute(this.p, 3), pcolor: new THREE.BufferAttribute(this.c, 3),
      palpha: new THREE.BufferAttribute(this.a, 1), psize: new THREE.BufferAttribute(this.s, 1),
    };
    for (const k in this.attrs) { this.attrs[k].setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, this.attrs[k]); }
    g.setDrawRange(0, 0);
    this.mat = new THREE.ShaderMaterial({
      uniforms: { map: { value: tex }, scale: { value: 400 } }, vertexShader: PVS, fragmentShader: PFS,
      transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    this.points = new THREE.Points(g, this.mat); this.points.frustumCulled = false; this.points.renderOrder = 5;
  }
  spawn(pos, vel, col, size, life, grow = 0, grav = 0, alpha = 1, drag = 0.5) {
    if (this.n >= this.max) return; const i = this.n++;
    this.p.set([pos.x, pos.y, pos.z], i * 3); this.v.set([vel.x, vel.y, vel.z], i * 3); this.c.set(col, i * 3);
    this.s[i] = size; this.life[i] = life; this.age[i] = 0; this.grow[i] = grow; this.grav[i] = grav; this.a0[i] = alpha; this.a[i] = alpha; this.drag[i] = drag;
  }
  clear() { this.n = 0; this.points.geometry.setDrawRange(0, 0); }
  step(dt, groundY) {
    let i = 0;
    while (i < this.n) {
      this.age[i] += dt;
      if (this.age[i] >= this.life[i]) {
        const j = --this.n;
        if (i !== j) {
          for (const arr of [this.p, this.v, this.c]) { arr[i * 3] = arr[j * 3]; arr[i * 3 + 1] = arr[j * 3 + 1]; arr[i * 3 + 2] = arr[j * 3 + 2]; }
          for (const arr of [this.a, this.s, this.life, this.age, this.grow, this.grav, this.a0, this.drag]) arr[i] = arr[j];
        }
        continue;
      }
      const k = i * 3, dr = Math.exp(-this.drag[i] * dt);
      this.v[k] *= dr; this.v[k + 1] = this.v[k + 1] * dr - this.grav[i] * dt; this.v[k + 2] *= dr;
      this.p[k] += this.v[k] * dt; this.p[k + 1] += this.v[k + 1] * dt; this.p[k + 2] += this.v[k + 2] * dt;
      if (this.p[k + 1] < groundY && this.grav[i] > 0) { this.p[k + 1] = groundY; this.v[k + 1] *= -0.35; this.v[k] *= 0.6; this.v[k + 2] *= 0.6; }
      const t = this.age[i] / this.life[i];
      this.s[i] += this.grow[i] * dt;
      this.a[i] = this.a0[i] * (t < 0.15 ? t / 0.15 : 1 - (t - 0.15) / 0.85);
      i++;
    }
    for (const k in this.attrs) this.attrs[k].needsUpdate = true;
    this.points.geometry.setDrawRange(0, this.n);
  }
}

// ---------- the engine model ----------
function buildEngine(def, shared) {
  const root = new THREE.Group(); root.name = 'engine';
  const n = def.cylinders || 4;
  const layout = def.layout || (n === 4 ? 'I4' : n === 6 ? 'V6' : 'V8');
  const isV = layout[0] === 'V';
  const diesel = !!def.isDiesel || def.fuelSystem === 'diesel';
  const eid = String(def.id || '').toLowerCase();
  const STY = ({
    cncd: { block: 'iron', cover: 'plastic', coverText: 'TFSI', intake: 'plastic', iem: true, exZ: -1, turboS: 0.85, dualMass: true },
    awt: { block: 'iron', cover: 'plastic', coverText: '20V', intake: 'plastic', exZ: -1, turboS: 0.72, camChain: 'rear' },
    ake: { block: 'iron', cover: 'plastic', coverText: 'V6 TDI', intake: 'alu', bigCover: true, turboS: 0.95, vp44: true },
    aj34s: { block: 'alu', cover: 'crinkle', coverText: 'SUPERCHARGED', intake: 'plastic', camChain: 'front' },
  })[eid] || { block: 'alu', cover: 'plastic', intake: 'red' };
  const bankAngle = isV ? (def.bankAngleDeg || 90) : 0;
  const B = (def.boreMm || 82.5) * S, St = (def.strokeMm || 90) * S, r = St / 2;
  const L = (def.rodMm || (def.strokeMm || 90) * 1.6) * S;
  const nb = isV ? 2 : 1;
  const cylBank = (def.cylBank && def.cylBank.length === n) ? def.cylBank : Array.from({ length: n }, (_, c) => (isV ? (c < n / 2 ? 0 : 1) : 0));
  const w = 0.24 * B, webT = 0.15 * B, pr = 0.27 * B, mr = 0.31 * B;
  const ch = 0.4 * B, D = r + L + ch + 0.012, headH = 0.95 * B, coverH = 0.3 * B, zH = 0.72 * B;
  const cw = Math.min(r + 0.32 * B, L - r - 0.36 * B);
  const linerBottom = L - r - 0.12 * B, lin = D - linerBottom;
  const pitch = isV ? B + 0.14 : B + 0.09;
  const fo = (def.firingOrder && def.firingOrder.length === n) ? def.firingOrder : Array.from({ length: n }, (_, i) => i + 1);
  const psi = new Array(n).fill(0); fo.forEach((c, j) => { psi[c - 1] = j * 720 / n; });
  const half = bankAngle / 2;
  const bankBeta = isV ? [-half * D2R, half * D2R] : [0];
  const exZ = isV ? 1 : (STY.exZ || 1);
  const exhSide = isV ? [-1, 1] : [exZ];
  const bankMat = bankBeta.map(b => new THREE.Matrix4().makeRotationX(b));
  const bankIdx = [0, 0]; const cyls = [];
  for (let c = 0; c < n; c++) {
    const b = cylBank[c]; const k = bankIdx[b]++;
    cyls.push({ c, bank: b, k, beta: bankBeta[b], psi: psi[c] });
  }
  const perBank = n / nb;
  for (const cy of cyls) {
    const xp = (cy.k - (perBank - 1) / 2) * pitch;
    cy.x = isV ? xp + (cy.bank === 0 ? -w / 2 : w / 2) : xp;
    cy.pin = cy.beta - cy.psi * D2R;
  }
  const xs = cyls.map(c => c.x);
  const xMinC = Math.min(...xs) - B / 2 - 0.1, xMaxC = Math.max(...xs) + B / 2 + 0.1;
  const bankRange = [0, 1].slice(0, nb).map(b => { const bx = cyls.filter(c => c.bank === b).map(c => c.x); return [Math.min(...bx) - B / 2 - 0.1, Math.max(...bx) + B / 2 + 0.1]; });
  const toWorld = (b, x, y, z) => new THREE.Vector3(x, y, z).applyMatrix4(bankMat[b]);

  // ----- materials -----
  const own = [];
  const NS = new THREE.Vector2(0.12, 0.12);
  const M = (p) => { const m = new THREE.MeshStandardMaterial(p); own.push(m); return m; };
  const mats = {
    block: STY.block === 'iron' ? M({ color: 0x575c62, metalness: 0.55, roughness: 0.66, normalMap: shared.p.castN, normalScale: NS }) : M({ color: 0xa4a9af, metalness: 0.8, roughness: 0.5, normalMap: shared.p.castN, normalScale: NS }),
    head: M({ color: 0xaeb3b9, metalness: 0.8, roughness: 0.48, normalMap: shared.p.castN, normalScale: NS }),
    cover: STY.cover === 'crinkle' ? M({ color: 0x2b2d31, metalness: 0.3, roughness: 0.85, normalMap: shared.p.castN, normalScale: NS }) : M({ color: 0x141517, metalness: 0.05, roughness: 0.5, normalMap: shared.p.plasticN, normalScale: new THREE.Vector2(0.35, 0.35) }),
    pan: M({ color: 0x80868c, metalness: 0.8, roughness: 0.55, normalMap: shared.p.castN, normalScale: NS }),
    steel: M({ color: 0xa7afb8, metalness: 1, roughness: 0.25 }),
    rod: M({ color: 0xa7afb8, metalness: 1, roughness: 0.25 }),
    cam: M({ color: 0xa7afb8, metalness: 1, roughness: 0.25 }),
    darkSteel: M({ color: 0x5c636b, metalness: 1, roughness: 0.35 }),
    piston: M({ color: 0xd9dde2, metalness: 0.9, roughness: 0.3, side: THREE.DoubleSide }),
    ring: M({ color: 0x33373c, metalness: 1, roughness: 0.4 }),
    liner: M({ color: 0x9aa1a9, metalness: 1, roughness: 0.18, side: THREE.DoubleSide }),
    intake: STY.intake === 'plastic' ? M({ color: 0x18191c, metalness: 0.05, roughness: 0.5 }) : STY.intake === 'alu' ? M({ color: 0xb4b9bf, metalness: 0.85, roughness: 0.42, normalMap: shared.p.castN, normalScale: NS }) : M({ color: 0xb3141d, metalness: 0.45, roughness: 0.38 }),
    decal: STY.coverText ? M({ map: shared.text(STY.coverText, eid === 'cncd' ? 2 : 0), transparent: true, metalness: 0.6, roughness: 0.35 }) : null,
    rubber: M({ color: 0x111214, metalness: 0.1, roughness: 0.75 }),
    chain: M({ color: 0x6d747c, metalness: 1, roughness: 0.3 }),
    alu: M({ color: 0xbfc4ca, metalness: 0.9, roughness: 0.3 }),
    coil: M({ color: 0x17191c, metalness: 0.3, roughness: 0.45 }),
    coilCap: M({ color: 0xa3121a, metalness: 0.3, roughness: 0.4 }),
    gb: M({ color: 0x8d939a, metalness: 0.8, roughness: 0.45, normalMap: shared.p.castN, normalScale: NS }),
    gear: M({ color: 0xb9c0c8, metalness: 1, roughness: 0.22 }),
    exhaust: M({ color: (def.colors && def.colors.manifold) || 0x6b4a3a, metalness: 0.75, roughness: 0.42, emissive: 0x000000 }),
    brass: M({ color: 0xc9a25a, metalness: 1, roughness: 0.3 }),
    cap: M({ map: shared.hatch, metalness: 0.2, roughness: 0.7, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }),
    hole: new THREE.MeshBasicMaterial({ color: 0x050505 }),
    crackGlow: new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 0.7, 0.15), toneMapped: false }),
  };
  own.push(mats.hole, mats.crackGlow);
  for (const k of ['block', 'head', 'pan', 'cover', 'gb']) if (mats[k]) { mats[k].map = shared.p.grime; mats[k].roughnessMap = shared.p.rough; }
  const xrayMat = new THREE.MeshStandardMaterial({ color: 0x3aa8ff, metalness: 0, roughness: 0.4, transparent: true, opacity: 0.07, depthWrite: false, side: THREE.DoubleSide, emissive: 0x0c3a55, emissiveIntensity: 0.8 });
  const edgeMat = new THREE.LineBasicMaterial({ color: 0x5fd4ff, transparent: true, opacity: 0.32, depthWrite: false });
  own.push(xrayMat, edgeMat);

  // clip planes: keep side n·p + c >= 0
  // V engines: one slanted plane through the crank axis strips the near bank and sections the far one
  const vPlane = new THREE.Plane(new THREE.Vector3(0, -0.36, -0.93).normalize(), 0);
  const planes = isV ? [vPlane, vPlane] : bankBeta.map(b => new THREE.Plane(new THREE.Vector3(0, Math.sin(b), -Math.cos(b)), 0));
  const gPlane = new THREE.Plane(new THREE.Vector3(0, 0, -1), 0);
  const allPlanes = [...new Set([...planes, gPlane])];
  const cutCache = new Map();
  function cutMat(base, plane, opt = {}) {
    const key = base.uuid + plane.normal.toArray().join(',') + (opt.glass ? 'g' : '') + (opt.noTint ? 'n' : '');
    if (cutCache.has(key)) return cutCache.get(key);
    const m = base.clone(); m.side = THREE.DoubleSide; m.clippingPlanes = [plane]; m.clipShadows = true;
    if (opt.glass) { m.transparent = true; m.opacity = 0.22; m.depthWrite = false; }
    if (!opt.noTint) {
      m.onBeforeCompile = (sh) => {
        sh.fragmentShader = sh.fragmentShader
          .replace('#include <color_fragment>', '#include <color_fragment>\n if(!gl_FrontFacing){ diffuseColor.rgb = vec3(0.30,0.075,0.05); }')
          .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n if(!gl_FrontFacing){ metalnessFactor = 0.2; }')
          .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n if(!gl_FrontFacing){ roughnessFactor = 0.75; }');
      };
      m.customProgramCacheKey = () => 'cutTint';
    }
    own.push(m); cutCache.set(key, m); return m;
  }
  const housings = []; const caps = [];
  function housing(geo, base, plane, parent, opt = {}) {
    const mesh = new THREE.Mesh(geo, base); mesh.castShadow = true; mesh.receiveShadow = true;
    const rec = { mesh, full: opt.fullMat || base, cut: cutMat(base, plane, opt), xray: xrayMat };
    if (opt.cutMat) rec.cut = opt.cutMat;
    const edges = new THREE.LineSegments(new THREE.EdgesGeometry(geo, 32), edgeMat); edges.visible = false; mesh.add(edges); rec.edges = edges;
    parent.add(mesh); housings.push(rec); return rec;
  }
  function part(geo, mat, parent = root, shadow = true) {
    const m = new THREE.Mesh(geo, mat); m.castShadow = shadow; m.receiveShadow = true; parent.add(m); return m;
  }

  // ----- bank groups -----
  const banks = bankBeta.map((b) => { const g = new THREE.Group(); g.rotation.x = b; root.add(g); return g; });

  // ----- block, heads, covers, caps -----
  const yBot = -0.45 * B;
  const yLoB = isV ? L - r - 0.3 * B : yBot;
  let zCC = zH;
  for (let b = 0; b < nb; b++) {
    const [xa, xb] = bankRange[b]; const len = xb - xa, xm = (xa + xb) / 2; const g = banks[b];
    housing(rbox(len, D - yLoB, 2 * zH, xm, (D + yLoB) / 2, 0, 0.05, 2), mats.block, planes[b], g);
    // water-jacket ribs on the outside for detail
    const ribs = [];
    for (const zz of [-zH - 0.012, zH + 0.012]) { ribs.push(boxG(len - 0.1, 0.035, 0.03, xm, D - 0.18, zz)); ribs.push(boxG(len - 0.1, 0.035, 0.03, xm, D - lin * 0.75, zz)); }
    housing(merge(ribs), mats.block, planes[b], g);
    {
      // cylinder head: deck flange, main casting, stepped cam carrier, port bosses and side ribs
      const hg = [rbox(len, 0.1 * B, 2 * zH * 1.05, xm, D + 0.05 * B, 0, 0.02, 1)];
      hg.push(rbox(len - 0.02, headH * 0.72, 2 * zH * 0.97, xm, D + headH * 0.36, 0, 0.05, 2));
      hg.push(rbox(len - 0.08, headH * 0.32, 2 * zH * 0.86, xm, D + headH * 0.84, 0, 0.07, 3));
      hg.push(rbox(len - 0.04, 0.06 * B, 2 * zH * 0.92, xm, D + headH - 0.03 * B, 0, 0.02, 1));
      for (const cy of cyls.filter(c => c.bank === b)) for (const sd of [-1, 1]) {
        hg.push(rbox(0.62 * B, 0.42 * B, 0.08, cy.x, D + headH * 0.4, sd * (zH * 0.97 + 0.03), 0.06, 2));
        hg.push(rbox(0.07, headH * 0.6, 0.05, cy.x + pitch / 2, D + headH * 0.38, sd * zH * 0.97, 0.02, 1));
        hg.push(cylZ(0.14 * B, 0.06, cy.x, D + headH * 0.84, sd * zH * 0.86, 16));
      }
      for (const xe of [xa + 0.02, xb - 0.02]) hg.push(rbox(0.05, headH * 0.5, 2 * zH * 0.8, xe, D + headH * 0.45, 0, 0.02, 1));
      housing(merge(hg), mats.head, planes[b], g);
    }
    {
      const cg = [rbox(len - 0.05, coverH, 2 * zH * 0.92, xm, D + headH + coverH / 2, 0, 0.09, 3)];
      const nBolt = Math.max(3, Math.round(len / 0.32));
      for (let i = 0; i < nBolt; i++) for (const zz of [-zH * 0.86, zH * 0.86]) cg.push(cylY(0.028, 0.05, xa + 0.12 + i * (len - 0.24) / (nBolt - 1), D + headH + 0.02, zz, 6));
      if (STY.cover === 'crinkle') for (let i = 0; i < 9; i++) cg.push(rbox(0.03, 0.05, 2 * zH * 0.7, xa + 0.2 + i * (len - 0.4) / 8, D + headH + coverH + 0.01, 0, 0.012, 1));
      housing(merge(cg), mats.cover, planes[b], g);
      if (mats.decal) {
        const dg = new THREE.PlaneGeometry(Math.min(len * 0.5, 1.6), Math.min(len * 0.5, 1.6) / 4); dg.rotateX(-Math.PI / 2); dg.translate(xm, D + headH + coverH + 0.004, isV ? 0 : 0.32 * zH * -exZ);
        housing(dg, mats.decal, planes[b], g);
      }
    }
    // cut-face caps (hatched section) in bank-local z=0
    const bc = cyls.filter(c => c.bank === b).sort((p, q) => q.x - p.x);
    const yc = linerBottom - 0.08;
    const s = new THREE.Shape(); s.moveTo(xa, isV ? yLoB : yc); s.lineTo(xb, isV ? yLoB : yc); s.lineTo(xb, D);
    for (const cy of bc) { s.lineTo(cy.x + B / 2 + 0.006, D); s.lineTo(cy.x + B / 2 + 0.006, linerBottom); s.lineTo(cy.x - B / 2 - 0.006, linerBottom); s.lineTo(cy.x - B / 2 - 0.006, D); }
    s.lineTo(xa, D); s.closePath();
    const capGeos = [new THREE.ShapeGeometry(s)];
    const hs = (x0, y0, x1, y1) => { const q = new THREE.Shape(); q.moveTo(x0, y0); q.lineTo(x1, y0); q.lineTo(x1, y1); q.lineTo(x0, y1); q.closePath(); return new THREE.ShapeGeometry(q); };
    capGeos.push(hs(xa, D, xb, D + 0.09 * B), hs(xa, D + headH - 0.1 * B, xb, D + headH), hs(xa, D, xa + 0.1 * B, D + headH), hs(xb - 0.1 * B, D, xb, D + headH));
    if (!isV) {
      const mains = [xa + 0.16 * B]; for (let i = 0; i < bc.length - 1; i++) mains.push((bc[i].x + bc[i + 1].x) / 2); mains.push(xb - 0.16 * B);
      for (const xm2 of mains) { const q = new THREE.Shape(); q.moveTo(xm2 - 0.16 * B, yBot); q.lineTo(xm2 + 0.16 * B, yBot); q.lineTo(xm2 + 0.16 * B, yc); q.lineTo(xm2 - 0.16 * B, yc); q.closePath(); const h = new THREE.Path(); h.absarc(xm2, 0, mr + 0.012, 0, TAU, true); q.holes.push(h); capGeos.push(new THREE.ShapeGeometry(q, 16)); }
    }
    const capG = merge(capGeos); capG.translate(0, 0, 0.0015);
    if (!isV) { const capMesh = new THREE.Mesh(capG, mats.cap); capMesh.receiveShadow = true; g.add(capMesh); caps.push(capMesh); }
  }
  if (isV) {
    const yTop = (yLoB + 0.25) * Math.cos(half * D2R);
    zCC = Math.abs((yLoB + 0.1) * Math.sin(half * D2R)) + zH * Math.cos(half * D2R);
    housing(rbox(xMaxC - xMinC, yTop - yBot, 2 * zCC, (xMinC + xMaxC) / 2, (yTop + yBot) / 2, 0, 0.06, 2), mats.block, gPlane, root);
  }
  const panTop = yBot + 0.03, panBot = -(cw + 0.24);
  housing(rbox(xMaxC - xMinC - 0.06, panTop - panBot, 2 * zCC * 0.94, (xMinC + xMaxC) / 2, (panTop + panBot) / 2, 0, 0.07, 2), mats.pan, gPlane, root);
  const groundY = panBot - 0.03;

  // ----- crankshaft -----
  const crankGroup = new THREE.Group(); root.add(crankGroup);
  const xChain = xMinC - 0.12, xBelt = xMinC - 0.42;
  const crankGeos = []; const throws = [];
  function webGeo(pa, x, t) {
    const sh = new THREE.Shape(); const pr2 = pr * 1.3; const a0 = 200 * D2R, a1 = 340 * D2R;
    sh.moveTo(pr2, r); sh.absarc(0, r, pr2, 0, Math.PI, false);
    sh.lineTo(cw * Math.cos(a0), cw * Math.sin(a0)); sh.absarc(0, 0, cw, a0, a1, false); sh.lineTo(pr2, r);
    return alongX(sh, t, x, pa, 14);
  }
  const groupsX = isV ? Array.from({ length: perBank }, (_, k) => cyls.filter(c => c.k === k)) : cyls.map(c => [c]);
  for (const grp of groupsX) {
    grp.sort((p, q) => p.x - q.x);
    const lo = grp[0], hi = grp[grp.length - 1];
    for (const cy of grp) crankGeos.push(cylX(pr, w + 0.004, cy.x, r * Math.cos(cy.pin), r * Math.sin(cy.pin), 20));
    crankGeos.push(webGeo(lo.pin, lo.x - w / 2 - webT / 2, webT), webGeo(hi.pin, hi.x + w / 2 + webT / 2, webT));
    if (grp.length > 1 && Math.abs(mod(lo.pin - hi.pin + Math.PI, TAU) - Math.PI) > 0.02) {
      const pts = [];
      for (const cy of grp) for (let i = 0; i < 24; i++) { const a = i / 24 * TAU; const yy = r * Math.cos(cy.pin) + pr * 1.15 * Math.cos(a), zz = r * Math.sin(cy.pin) + pr * 1.15 * Math.sin(a); pts.push([-zz, yy]); }
      const hpt = hull(pts); const sh = new THREE.Shape(hpt.map(p => new THREE.Vector2(p[0], p[1])));
      crankGeos.push(alongX(sh, 0.035, (lo.x + hi.x) / 2, 0));
    }
    throws.push([lo.x - w / 2 - webT, hi.x + w / 2 + webT]);
  }
  throws.sort((a, b) => a[0] - b[0]);
  let px = xChain - 0.05;
  for (const [a, b] of throws) { if (a - px > 0.005) crankGeos.push(cylX(mr, a - px, (a + px) / 2, 0, 0, 24)); px = b; }
  const xFW = xMaxC + 0.12;
  crankGeos.push(cylX(mr, xFW - px, (xFW + px) / 2, 0, 0, 24));
  crankGeos.push(cylX(mr * 0.75, xChain - xBelt + 0.1, (xChain + xBelt) / 2, 0, 0, 16));
  const crank = part(merge(crankGeos), mats.steel, crankGroup);
  // crank sprocket + damper pulley + flywheel
  const rcs = 0.34 * B;
  part(alongX(gearShape(rcs, 18, 0.035), 0.08, xChain), mats.darkSteel, crankGroup);
  const rp0 = 0.78 * B;
  const pulleyGeo = (rp, x, wd = 0.16) => merge([cylX(rp, wd, x, 0, 0, 40), cylX(rp * 1.06, 0.02, x - wd / 2, 0, 0, 40), cylX(rp * 1.06, 0.02, x + wd / 2, 0, 0, 40), cylX(rp * 0.35, wd + 0.06, x, 0, 0, 20), ...[0, 1, 2, 3, 4].map(i => { const a = i / 5 * TAU; return cylX(rp * 0.12, wd + 0.03, x, Math.cos(a) * rp * 0.62, Math.sin(a) * rp * 0.62, 10); })]);
  part(pulleyGeo(rp0, xBelt, 0.18), mats.darkSteel, crankGroup);
  const fwR = 1.55 * B;
  part(merge([alongX(gearShape(fwR, 96, 0.03), 0.06, xFW + 0.02), cylX(fwR * 0.93, 0.08, xFW + 0.02, 0, 0, 48)]), mats.steel, crankGroup);

  // ----- cylinders: liner, piston, rod, combustion flash -----
  const Rp = B / 2 - 0.004;
  const pPts = diesel
    ? [[0.001, ch - 0.11 * B], [0.17 * B, ch - 0.12 * B], [0.28 * B, ch - 0.06 * B], [0.33 * B, ch - 0.004], [Rp - 0.012, ch], [Rp, ch - 0.012], [Rp, -0.3 * B], [Rp - 0.012, -0.32 * B], [Rp - 0.05, -0.32 * B]]
    : [[0.001, ch - 0.014], [Rp * 0.45, ch - 0.004], [Rp * 0.75, ch + 0.004], [Rp - 0.012, ch], [Rp, ch - 0.012], [Rp, -0.3 * B], [Rp - 0.012, -0.32 * B], [Rp - 0.05, -0.32 * B]];
  const pistonGeo = new THREE.LatheGeometry(pPts.map(p => new THREE.Vector2(p[0], p[1])), 36);
  const ringGeo = merge([ch - 0.07 * B, ch - 0.13 * B, ch - 0.19 * B].map(y => { const t = new THREE.TorusGeometry(Rp + 0.001, 0.0055, 5, 40); t.rotateX(Math.PI / 2); t.translate(0, y, 0); return t; }));
  const wristGeo = cylX(0.11 * B, 2 * Rp * 0.9, 0, 0, 0, 16);
  const rodGeo = merge([
    cylX(pr * 1.42, w * 0.9, 0, 0, 0, 24), boxG(w * 0.5, L - pr * 1.1 - 0.14 * B, 0.21 * B, 0, L / 2 - 0.02 * B, 0),
    boxG(w * 0.9, 0.05 * B, 0.3 * B, 0, pr * 1.2, 0), cylX(0.17 * B, w * 0.7, 0, L, 0, 18),
    cylY(0.035 * B, pr * 2.4, 0, -pr * 1.3, pr * 1.2, 8), cylY(0.035 * B, pr * 2.4, 0, -pr * 1.3, -pr * 1.2, 8),
  ]);
  const flashGeo = new THREE.SphereGeometry(0.34 * B, 14, 8); flashGeo.scale(1, 0.45, 1);
  const puffGeo = new THREE.ConeGeometry(0.2 * B, 0.3 * B, 14, 1, true);
  const sparkGeo = new THREE.OctahedronGeometry(0.05 * B, 0);
  const crackGeoFor = (cx) => {
    const pts = []; let x = cx + B / 2 + 0.03, y = D - 0.02;
    for (let i = 0; i < 9; i++) { pts.push(new THREE.Vector3(x, y, 0.003)); x += rnd(-0.06, 0.06); y -= lin / 9 * rnd(0.6, 1.3); }
    const a = tube(pts, 0.008, 40, 4);
    const pts2 = []; x = cx - B / 2 - 0.02; y = D - 0.05;
    for (let i = 0; i < 6; i++) { pts2.push(new THREE.Vector3(x, y, 0.003)); x += rnd(-0.07, 0.03); y -= lin / 8 * rnd(0.5, 1.2); }
    return merge([a, tube(pts2, 0.006, 30, 4)]);
  };
  const holeGeo = (() => {
    const s = new THREE.Shape(); const R = 0.32 * B;
    for (let i = 0; i <= 18; i++) { const a = i / 18 * TAU; const rr = R * (0.65 + Math.random() * 0.5); const X = rr * Math.cos(a), Y = rr * Math.sin(a) * 1.2; i ? s.lineTo(X, Y) : s.moveTo(X, Y); }
    return new THREE.ShapeGeometry(s);
  })();
  for (const cy of cyls) {
    const g = new THREE.Group(); g.position.x = cy.x; g.rotation.x = cy.beta; root.add(g); cy.group = g;
    const linerFull = mats.liner.clone(); const linerCut = linerFull.clone(); linerCut.clippingPlanes = [planes[cy.bank]]; linerCut.clipShadows = true; own.push(linerFull, linerCut);
    const lg = new THREE.CylinderGeometry(B / 2 + 0.006, B / 2 + 0.006, lin, 36, 1, true); lg.translate(0, linerBottom + lin / 2, 0);
    cy.liner = housing(lg, linerFull, planes[cy.bank], g, { cutMat: linerCut });
    cy.liner.mats = [linerFull, linerCut];
    cy.pistonMat = mats.piston.clone(); own.push(cy.pistonMat);
    cy.piston = part(pistonGeo, cy.pistonMat, g);
    part(ringGeo, mats.ring, cy.piston, false); part(wristGeo, mats.steel, cy.piston, false);
    cy.rod = part(rodGeo, mats.rod, g); cy.rod.userData.slot = 'rods';
    cy.piston.userData.slot = 'pistons'; cy.piston.traverse(o => { o.userData.slot = 'pistons'; });
    const fm = new THREE.MeshBasicMaterial({ color: diesel ? new THREE.Color(3.2, 1.3, 0.35) : new THREE.Color(3.5, 2.0, 0.7), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    own.push(fm); cy.flashMat = fm;
    cy.flash = new THREE.Mesh(flashGeo, fm); cy.flash.position.y = D + 0.035; cy.flash.visible = false; g.add(cy.flash);
    if (diesel) {
      const pm = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.9, 1.1, 1.4), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide });
      own.push(pm); cy.puffMat = pm; cy.puff = new THREE.Mesh(puffGeo, pm); cy.puff.position.y = D + 0.05; cy.puff.visible = false; g.add(cy.puff);
    } else {
      const sm = new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 5, 8), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
      own.push(sm); cy.sparkMat = sm; cy.spark = new THREE.Mesh(sparkGeo, sm); cy.spark.position.y = D + 0.07; cy.spark.visible = false; g.add(cy.spark);
    }
    cy.crack = new THREE.Mesh(crackGeoFor(0), mats.crackGlow); cy.crack.visible = false; g.add(cy.crack);
    const hm = new THREE.Mesh(holeGeo, mats.hole); hm.position.set(0, linerBottom + lin * 0.25, zH + 0.004); hm.visible = false; g.add(hm); cy.hole = hm;
    const rim = new THREE.Mesh(new THREE.RingGeometry(0.2 * B, 0.36 * B, 16, 1), mats.crackGlow); rim.position.z = 0.001; rim.scale.y = 1.2; hm.add(rim);
    cy.flashV = 0; cy.chamberLocal = new THREE.Vector3(0, D + 0.04, 0);
  }

  // ----- camshafts, valves, springs -----
  const camY = D + headH * 0.72, rb = 0.13 * B, bucketH = 0.12 * B, bR = 0.15 * B;
  const vpc = def.valvesPerCyl || 4;
  const nI = vpc === 5 ? 3 : Math.max(1, Math.ceil(vpc / 2)), nE = Math.max(1, vpc - nI);
  const offs = (k) => k === 1 ? [0] : k === 2 ? [-0.22 * B, 0.22 * B] : [-0.28 * B, 0, 0.28 * B];
  const liftMax = 0.11 * B;
  const VAL = { intake: { open: 340, dur: 250 }, exhaust: { open: 125, dur: 250 } };
  const valves = [];
  const seatY = D + 0.02, Ltop = camY - rb - bucketH - seatY;
  const ys0 = seatY + Ltop * 0.42, len0 = seatY + Ltop - ys0;
  const cams = [];
  for (let b = 0; b < nb; b++) {
    const [xa] = bankRange[b];
    for (const kind of ['intake', 'exhaust']) {
      const z = (kind === 'exhaust' ? 1 : -1) * exhSide[b] * 0.3 * B;
      const v = VAL[kind]; const center = v.open + v.dur / 2;
      const geos = [cylX(rb * 0.72, xa - xChain + 0.05 + (bankRange[b][1] - xa) - 0.1, (xChain + bankRange[b][1] - 0.1) / 2, 0, 0, 16)];
      const lobe = new THREE.Shape(); const half = v.dur / 4;
      for (let i = 0; i <= 48; i++) {
        const ph = i / 48 * 360 - 180; let rad = rb;
        if (Math.abs(ph) < half) rad += liftMax * (0.5 + 0.5 * Math.cos(Math.PI * ph / half));
        const a = ph * D2R + Math.PI / 2; const X = rad * Math.cos(a), Y = rad * Math.sin(a); i ? lobe.lineTo(X, Y) : lobe.moveTo(X, Y);
      }
      for (const cy of cyls.filter(c => c.bank === b)) {
        const k = kind === 'intake' ? nI : nE; const vr = (kind === 'intake' ? 0.19 : 0.16) * B * Math.sqrt(2 / Math.max(2, k));
        for (const dx of offs(k)) {
          const zz = z + (k === 3 && dx === 0 ? -exhSide[b] * 0.06 * B : 0);
          valves.push({ cy, bank: b, x: cy.x + dx, z: zz, kind, vr, open: v.open, dur: v.dur });
          geos.push(alongX(lobe, 0.1 * B, cy.x + dx, Math.PI - (cy.psi + center) * D2R / 2, 20));
        }
      }
      geos.push(alongX(gearShape(rcs * 2, 36, 0.035), 0.07, xChain));
      const m = part(merge(geos), mats.cam, banks[b]); m.position.set(0, camY, z); m.userData.slot = 'camshafts'; cams.push(m);
    }
  }
  const mkValve = (vr) => merge([cylY(vr, 0.025, 0, 0, 0, 20), cylY(vr * 0.5, 0.07, 0, 0.025, 0, 12, 0.025 * B), cylY(0.025 * B, Ltop, 0, 0, 0, 8), cylY(bR, bucketH, 0, Ltop, 0, 16)]);
  const vInst = {};
  for (const kind of ['intake', 'exhaust']) {
    const list = valves.filter(v => v.kind === kind); if (!list.length) continue;
    const im = new THREE.InstancedMesh(mkValve(list[0].vr), mats.steel, list.length); im.castShadow = true; im.frustumCulled = false; root.add(im); vInst[kind] = { im, list };
  }
  const springGeo = new THREE.TubeGeometry(new Helix(bR * 0.82, len0, 5.5), 60, 0.014 * B, 5, false);
  const springs = new THREE.InstancedMesh(springGeo, mats.darkSteel, valves.length); springs.frustumCulled = false; root.add(springs);

  const topY = D + headH + coverH;

  // ----- timing chain / belt -----
  const camAxes = []; for (let b = 0; b < nb; b++) for (const zz of [-0.3 * B, 0.3 * B]) { const p = toWorld(b, 0, camY, zz); camAxes.push({ y: p.y, z: p.z, r: rcs * 2 + 0.02 }); }
  const chainCircles = [{ y: 0, z: 0, r: rcs + 0.02 }, ...camAxes];
  const isBelt = diesel || (def.id === 'awt') || /belt/i.test(def.timingDrive || '');
  const chainPath = loopPath(chainCircles);
  const lp = isBelt ? 0.045 : 0.06; const chainCount = Math.floor(chainPath.L / lp);
  const linkGeo = isBelt ? new THREE.BoxGeometry(0.2 * B, lp * 0.8, 0.022) : merge([boxG(0.03, lp * 1.05, 0.04, -0.035, 0, 0), boxG(0.03, lp * 1.05, 0.04, 0.035, 0, 0), cylX(0.012, 0.1, 0, lp / 2, 0, 6)]);
  const chain = new THREE.InstancedMesh(linkGeo, isBelt ? mats.rubber : mats.chain, chainCount); chain.frustumCulled = false; root.add(chain);
  // timing cover (clipped in cutaway so the chain shows)
  {
    const pts = []; for (const c of chainCircles) for (let i = 0; i < 32; i++) { const a = i / 32 * TAU; pts.push([-(c.z + (c.r + 0.09) * Math.sin(a)), c.y + (c.r + 0.09) * Math.cos(a)]); }
    const h = hull(pts); const sh = new THREE.Shape(h.map(p => new THREE.Vector2(p[0], p[1])));
    housing(alongX(sh, 0.05, xChain - 0.07), mats.block, gPlane, root);
  }
  // accessory drive: fixed water pump, PS pump, idler and tensioner; alternator/AC/SC pulley come from part slots
  const wide = isV ? zCC + 0.12 : zH + 0.05;
  const sc = def.aspiration === 'supercharger';
  const scY = isV ? (D + headH * 0.6) * Math.cos(half * D2R) + 0.25 : D + headH;
  const fixedAcc = [
    { name: 'wp', y: STY.vp44 ? D * 0.8 : D * 0.62, z: isV ? 0 : 0.15, r: 0.42 * B },
    { name: 'ps', y: D * 0.18, z: wide + 0.32, r: 0.38 * B },
    { name: 'idl', y: D * 0.85, z: isV ? -0.5 : -0.35, r: 0.22 * B },
    { name: 'tens', y: D * 0.62, z: -(wide * 0.7), r: 0.24 * B },
  ];
  const partAcc = { alt: { y: D * 0.42, z: -(wide + 0.3), r: 0.32 * B }, ac: { y: -0.05 * D, z: -(wide + 0.32), r: 0.36 * B } };
  const fixedPulleys = [];
  for (const a of fixedAcc) {
    const m = part(pulleyGeo(a.r, xBelt, a.name === 'idl' || a.name === 'tens' ? 0.14 : 0.16), a.name === 'idl' || a.name === 'tens' ? mats.steel : mats.darkSteel);
    m.position.set(0, a.y, a.z); fixedPulleys.push({ mesh: m, ratio: rp0 / a.r });
  }
  { // tensioner arm + spring can, PS pump body with reservoir, water pump housing, thermostat
    const t = fixedAcc[3], p = fixedAcc[1], wpA = fixedAcc[0];
    part(merge([rbox(0.08, 0.5, 0.12, xBelt + 0.12, t.y - 0.2, t.z + 0.05, 0.03, 2), cylX(0.07, 0.2, xBelt + 0.2, t.y - 0.42, t.z + 0.1, 16)]), mats.alu);
    part(merge([cylX(p.r * 1.7, 0.45, xBelt + 0.36, p.y, p.z, 28), cylX(p.r * 1.8, 0.04, xBelt + 0.15, p.y, p.z, 28), cylY(0.17, 0.32, xBelt + 0.5, p.y + p.r * 1.6, p.z, 24), cylY(0.19, 0.05, xBelt + 0.5, p.y + p.r * 1.6 + 0.32, p.z, 24)]), mats.alu);
    part(merge([cylX(wpA.r * 1.5, 0.22, xBelt + 0.22, wpA.y, wpA.z, 28), cylX(wpA.r * 0.6, 0.3, xBelt + 0.38, wpA.y, wpA.z, 16)]), mats.alu);
  }
  const beltState = { inst: null, path: null, count: 0 };
  function rebuildBelt(circles) {
    if (beltState.inst) { root.remove(beltState.inst); beltState.inst.geometry.dispose(); }
    const path = loopPath([{ y: 0, z: 0, r: rp0 + 0.012 }, ...fixedAcc.map(a => ({ y: a.y, z: a.z, r: a.r + 0.012 })), ...circles.map(c => ({ y: c.y, z: c.z, r: c.r + 0.012 }))]);
    const bp = 0.035, count = Math.floor(path.L / bp);
    const ribbed = merge([boxG(0.16, bp * 0.92, 0.018, 0, 0, 0), ...[-0.05, 0, 0.05].map(dx => boxG(0.02, bp * 0.92, 0.012, dx, 0, -0.012))]);
    const inst = new THREE.InstancedMesh(ribbed, mats.rubber, count); inst.frustumCulled = false; inst.castShadow = true; root.add(inst);
    Object.assign(beltState, { inst, path, count });
  }

  // ----- engine-specific extras -----
  const extraLoops = [];
  if (STY.camChain) {
    for (let b = 0; b < nb; b++) {
      const xCC = STY.camChain === 'rear' ? bankRange[b][1] - 0.16 : xChain + 0.15;
      const circ = [-0.3 * B, 0.3 * B].map(zz => { const p = toWorld(b, 0, camY, zz); return { y: p.y, z: p.z, r: rcs * 1.1 + 0.015 }; });
      const path = loopPath(circ); const cnt = Math.floor(path.L / 0.05);
      const inst = new THREE.InstancedMesh(merge([boxG(0.025, 0.052, 0.03, -0.025, 0, 0), boxG(0.025, 0.052, 0.03, 0.025, 0, 0)]), mats.chain, cnt); inst.frustumCulled = false; root.add(inst);
      extraLoops.push({ inst, path, count: cnt, x: xCC, k: 0.5 * (rcs * 1.1) });
      for (const cm of cams.filter(c => c.parent === banks[b])) { const sg = alongX(gearShape(rcs * 1.1, 22, 0.03), 0.045, xCC); const sm = new THREE.Mesh(sg, mats.darkSteel); cm.add(sm); }
    }
  }
  if (STY.dualMass) part(cylX(fwR * 0.86, 0.06, xFW + 0.1, 0, 0, 40), mats.darkSteel, crankGroup);

  const portY = D + headH * 0.4;
  if (STY.iem && !isV) {
    // integrated exhaust manifold cast into the head flank (glows)
    const [xa, xb] = bankRange[0]; const xm = (xa + xb) / 2; const ig = [rbox((xb - xa) * 0.72, 0.62 * B, 0.2, xm, portY, exZ * (zH + 0.06), 0.08, 3)];
    for (const cy of cyls) ig.push(rbox(0.5 * B, 0.42 * B, 0.12, lerp(cy.x, xm, 0.25), portY, exZ * (zH + 0.2), 0.05, 2));
    ig.push(rbox(0.55 * B, 0.55 * B, 0.1, xm + 0.2, portY, exZ * (zH + 0.27), 0.03, 1));
    const iemG = merge(ig);
    housing(iemG, mats.head, planes[0], banks[0]);
  }
  const turboBase = isV ? new THREE.Vector3(xMaxC + 0.35, (D + headH) * Math.cos(half * D2R) + 0.15, 0)
    : STY.iem ? new THREE.Vector3((xMinC + xMaxC) / 2 + 0.45, portY - 0.1, exZ * (zH + 0.6)) : new THREE.Vector3(xMaxC + 0.42, portY - 0.05, exZ * (zH + 0.75));
  const iemEnd = STY.iem && !isV ? [new THREE.Vector3((xMinC + xMaxC) / 2 + 0.2, portY, exZ * (zH + 0.3))] : null;
  const iemEmit = [];

  // ----- fixed engine-bay details: bolts, freeze plugs, sump flange + drain plug, oil filter, starter, dipstick, hoses -----
  {
    for (let b = 0; b < nb; b++) {
      const [xa, xb] = bankRange[b]; const len = xb - xa; const det = [];
      const nb2 = Math.max(4, Math.round(len / 0.22));
      for (let i = 0; i < nb2; i++) { const x = xa + 0.08 + i * (len - 0.16) / (nb2 - 1); for (const sd of [-1, 1]) { det.push(bolt(0.03, 0, 0, 0).rotateX(sd * Math.PI / 2).translate(x, D + 0.08 * B, sd * (zH * 1.02 + 0.005))); } }
      for (const cy of cyls.filter(c => c.bank === b)) for (const sd of [-1, 1]) {
        det.push(cylZ(0.1 * B, 0.02, cy.x + (isV ? 0 : 0.5 * pitch * (cy.k % 2 ? 1 : 0)), D - lin * 0.45, sd * (zH + 0.008), 20));
        det.push(rbox(0.1 * B, lin * 0.8, 0.03, cy.x + B / 2 + 0.045, D - lin * 0.5, sd * (zH + 0.01), 0.01, 1)); // casting rib between bores
      }
      housing(merge(det), mats.block, planes[b], banks[b]);
    }
    const sum = []; const xL = xMinC + 0.03, xR = xMaxC - 0.03, zS = zCC * 0.97;
    sum.push(rbox(xMaxC - xMinC + 0.02, 0.05, 2 * zCC * 0.99, (xMinC + xMaxC) / 2, yBot + 0.03, 0, 0.02, 1));
    for (let i = 0; i < 9; i++) for (const sd of [-1, 1]) sum.push(bolt(0.025, 0, 0, 0).rotateZ(Math.PI).translate(lerp(xL, xR, i / 8), yBot - 0.02, sd * zS));
    for (let i = 0; i < 5; i++) sum.push(boxG(xMaxC - xMinC - 0.3, 0.03, 0.025, (xMinC + xMaxC) / 2, -(cw + 0.22), (i - 2) * zCC * 0.35));
    sum.push(cylY(0.06, 0.05, xMaxC - 0.35, -(cw + 0.3), zCC * 0.3, 6));
    housing(merge(sum), mats.pan, gPlane, root);
    // oil filter housing + canister on the intake side, dipstick, starter motor
    const ofz = -(isV ? zCC : zH) - 0.02, ofx = xMinC + 0.5, ofy = yBot + 0.15;
    part(merge([rbox(0.35, 0.3, 0.14, ofx, ofy + 0.2, ofz - 0.05, 0.05, 2), cylY(0.17, 0.42, ofx, ofy - 0.4, ofz - 0.22, 24), cylY(0.18, 0.03, ofx, ofy + 0.0, ofz - 0.22, 24)]), mats.darkSteel);
    const dipTop = D + headH * 0.25;
    const dip = tube([new THREE.Vector3(xMinC + 0.9, yBot + 0.1, ofz - 0.02), new THREE.Vector3(xMinC + 0.92, D * 0.5, ofz - 0.14), new THREE.Vector3(xMinC + 0.95, dipTop, ofz - 0.2)], 0.018, 24, 6);
    part(cylY(0.03, 0.14, xMinC + 0.95, dipTop - 0.02, ofz - 0.2, 10), mats.darkSteel);
    part(dip, mats.steel);
    part(merge([new THREE.TorusGeometry(0.06, 0.018, 6, 14).translate(xMinC + 0.95, dipTop + 0.17, ofz - 0.2)]), mats.coilCap);
    const stY = -0.55 * B, stZ = -(zCC + 0.18);
    part(merge([cylX(0.2 * B / 0.8 * 0.8, 0.5, xFW + 0.12, stY, stZ, 24), cylX(0.12, 0.35, xFW + 0.1, stY + 0.25, stZ - 0.05, 18), cylX(0.22, 0.05, xFW - 0.12, stY, stZ, 24)]), mats.alu);
    // coolant hoses with clamps and a main wiring loom with connectors
    const hz = isV ? 0.0 : zH * 0.4;
    const h1 = hose([new THREE.Vector3(xBelt + 0.3, D * 0.62, isV ? 0 : 0.15), new THREE.Vector3(xMinC - 0.05, D * 0.95, hz), new THREE.Vector3(xMinC + 0.12, D + headH * 0.55, hz)], 0.06);
    part(h1.hose, mats.rubber); part(h1.clamps, mats.steel);
    const loomPts = [new THREE.Vector3(xMaxC + 0.4, D + headH + 0.1, -(isV ? zCC + 0.5 : zH + 0.9)), new THREE.Vector3(xMaxC - 0.2, D + headH * 0.9, -(isV ? zCC + 0.2 : zH + 0.45)), new THREE.Vector3((xMinC + xMaxC) / 2, D + headH * 0.75, -(isV ? zCC : zH + 0.35)), new THREE.Vector3(xMinC + 0.2, D * 0.8, -(isV ? zCC + 0.1 : zH + 0.3)), new THREE.Vector3(xMinC + 0.1, D * 0.45, -(isV ? zCC + 0.25 : zH + 0.4))];
    part(tube(loomPts, 0.035, 60, 8), mats.rubber);
    const conn = []; for (let i = 1; i < 5; i++) { const p = new THREE.CatmullRomCurve3(loomPts).getPointAt(i / 5); conn.push(rbox(0.1, 0.07, 0.08, p.x, p.y - 0.06, p.z, 0.015, 1)); }
    part(merge(conn), mats.coil);
  }

  // ----- bay density: coolant hard pipes, heater hoses, vacuum lines, injector harness, brackets, clips -----
  {
    const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
    const iz = isV ? -1 : -exhSide[0];           // intake side sign (inline)
    const zIn = isV ? -(zCC + 0.15) : iz * (zH + 0.12);
    const rub = mats.rubber; const steel = mats.steel;
    const pipes = [], rubs = [], vac = [], brk = [], clamps = [];
    // coolant hard pipe along the block (aluminium) from the thermostat/water pump toward the flywheel end
    const cpY = D * 0.55, cpZ = isV ? zCC + 0.08 : -exhSide[0] * (zH + 0.1);
    pipes.push(tube([V3(xBelt + 0.4, D * 0.62, isV ? 0 : 0.15), V3(xMinC - 0.02, cpY + 0.1, cpZ), V3(xMinC + 0.4, cpY, cpZ), V3(xMaxC - 0.3, cpY, cpZ), V3(xMaxC + 0.05, cpY + 0.15, cpZ * 0.8)], 0.045, 40, 10));
    for (const x of [xMinC + 0.9, (xMinC + xMaxC) / 2 + 0.4]) brk.push(rbox(0.06, 0.16, 0.12, x, cpY - 0.08, cpZ * 0.96, 0.015, 1));
    // heater hoses: two parallel rubber hoses running back along the intake side, clipped to the block
    for (const dy of [0, 0.13]) {
      const h = hose([V3(xMaxC + 0.35, D * 0.9 + dy, zIn * 0.9), V3(xMaxC - 0.2, D * 0.75 + dy, zIn), V3((xMinC + xMaxC) / 2, D * 0.7 + dy, zIn), V3(xMinC + 0.1, D * 0.72 + dy, zIn), V3(xMinC - 0.15, D * 0.6 + dy, zIn * 0.8)], 0.04);
      rubs.push(h.hose); clamps.push(h.clamps);
    }
    for (let i = 0; i < 3; i++) { const x = xMinC + 0.5 + i * (xMaxC - xMinC - 1) / 2; brk.push(rbox(0.05, 0.24, 0.08, x, D * 0.76, zIn * 1.02, 0.012, 1)); }
    // vacuum / breather lines on top: thin rubber tubes between cover, intake and a small valve
    vac.push(tube([V3(xMinC + 0.3, topY + 0.02, 0.1), V3(xMinC + 0.6, topY + 0.1, iz * 0.3), V3((xMinC + xMaxC) / 2 - 0.2, topY + 0.12, iz * 0.45), V3((xMinC + xMaxC) / 2 + 0.5, topY + 0.06, iz * 0.35)], 0.014, 30, 6));
    vac.push(tube([V3(xMaxC - 0.4, topY + 0.02, iz * 0.2), V3(xMaxC - 0.1, topY + 0.05, iz * 0.5), V3(xMaxC + 0.2, topY - 0.15, iz * 0.7), V3(xMaxC + 0.25, D + headH * 0.4, iz * (zH + 0.2))], 0.012, 24, 6));
    brk.push(cylY(0.06, 0.1, (xMinC + xMaxC) / 2 + 0.5, topY + 0.02, iz * 0.35, 12));
    // injector / sensor harness branch with connectors, running along the head on the intake side
    const hp = []; for (let i = 0; i <= 4; i++) hp.push(V3(lerp(xMinC + 0.2, xMaxC - 0.2, i / 4), D + headH * 0.75, iz * (zH + 0.06)));
    rubs.push(tube(hp, 0.022, 30, 6));
    for (const cy of cyls.filter(c => !isV || c.bank === 1)) { const p = V3(cy.x, D + headH * 0.75, iz * (zH + 0.06)); rubs.push(tube([p, V3(cy.x, D + headH * 0.55, iz * (zH + 0.12)), V3(cy.x, D + headH * 0.45, iz * (zH + 0.1))], 0.011, 10, 5)); brk.push(rbox(0.07, 0.05, 0.06, cy.x, D + headH * 0.42, iz * (zH + 0.1), 0.01, 1)); }
    // engine lift bracket at the flywheel end + earth strap
    brk.push(rbox(0.05, 0.45, 0.12, xMaxC + 0.03, D + headH * 0.6, -iz * zH * 0.6, 0.015, 1));
    brk.push(new THREE.TorusGeometry(0.06, 0.018, 6, 12).translate(xMaxC + 0.03, D + headH + 0.05, -iz * zH * 0.6));
    rubs.push(tube([V3(xMaxC + 0.03, D + headH * 0.3, -iz * zH * 0.6), V3(xMaxC + 0.2, D + headH * 0.1, -iz * (zH + 0.3)), V3(xMaxC + 0.45, D * 0.7, -iz * (zH + 0.5))], 0.02, 16, 6));
    if (pipes.length) part(merge(pipes), mats.alu);
    if (rubs.length) part(merge(rubs), rub);
    if (vac.length) part(merge(vac), rub);
    if (brk.length) part(merge(brk), mats.darkSteel);
    if (clamps.length) part(merge(clamps), steel);
  }

  const fullOnly = [];
  if (STY.bigCover && isV) {
    const ca = Math.cos(half * D2R), sa = Math.sin(half * D2R);
    const yT = (D + headH + coverH) * ca + zH * 0.5 * sa, zW = (D + headH + coverH) * sa + zH * 0.9 * ca;
    const len = xMaxC - xMinC + 0.1, xm = (xMinC + xMaxC) / 2;
    const silver = M({ color: 0xb8bcc1, metalness: 0.45, roughness: 0.42, normalMap: shared.p.plasticN, normalScale: new THREE.Vector2(0.15, 0.15) });
    const cg = [rbox(len, 0.42, 2 * zW, xm, yT - 0.05, 0, 0.18, 4), rbox(len - 0.3, 0.12, 2 * zW - 0.5, xm, yT + 0.18, 0, 0.06, 3)];
    for (const sd of [-1, 1]) cg.push(rbox(len - 0.2, 0.06, 0.12, xm, yT + 0.17, sd * (zW - 0.3), 0.03, 1));
    const cm = part(merge(cg), silver); fullOnly.push(cm);
    const plate = part(rbox(len * 0.42, 0.06, zW * 0.9, xm, yT + 0.25, 0, 0.03, 2), M({ color: 0x1a1b1e, metalness: 0.1, roughness: 0.55, normalMap: shared.p.plasticN, normalScale: new THREE.Vector2(0.3, 0.3) })); fullOnly.push(plate);
    const dg = new THREE.PlaneGeometry(len * 0.36, len * 0.09); dg.rotateX(-Math.PI / 2); dg.translate(xm, yT + 0.285, 0);
    const dm = part(dg, M({ map: shared.text('V6 TDI', 0), transparent: true, metalness: 0.6, roughness: 0.35 }), root, false); fullOnly.push(dm);
    for (const m of fullOnly) m.userData.cover = true;
  }

  if (eid === 'awt') {
    // 1.8T 20V "5V Turbo" plastic engine cover: black textured cover with ribs, silver rings + lettering, oil cap. Full view only.
    const len = xMaxC - xMinC + 0.1, xm = (xMinC + xMaxC) / 2 + 0.05, yB = topY + 0.01, W = 2 * zH * 1.25;
    const pl = M({ color: 0x141517, metalness: 0.05, roughness: 0.6, map: shared.p.grime, normalMap: shared.p.plasticN, normalScale: new THREE.Vector2(0.3, 0.3) });
    const cg = [rbox(len, 0.34, W, xm, yB + 0.17, 0, 0.12, 4), rbox(len * 0.62, 0.06, W * 0.62, xm + len * 0.1, yB + 0.35, -W * 0.04, 0.03, 2)];
    for (let i = 0; i < 16; i++) cg.push(boxG(len * 0.3, 0.018, 0.014, xm - len * 0.3, yB + 0.345, -W * 0.44 + i * W * 0.058));
    for (const x of [xm - len * 0.44, xm + len * 0.44]) for (const z of [-W * 0.42, W * 0.42]) cg.push(cylY(0.035, 0.02, x, yB + 0.34, z, 12));
    fullOnly.push(part(merge(cg), pl));
    const cv = document.createElement('canvas'); cv.width = 512; cv.height = 340; const g2 = cv.getContext('2d');
    g2.clearRect(0, 0, 512, 340);
    g2.strokeStyle = '#e6e9ed'; g2.lineWidth = 12; for (let i = 0; i < 4; i++) { g2.beginPath(); g2.ellipse(157 + i * 66, 90, 43, 43, 0, 0, Math.PI * 2); g2.stroke(); }
    g2.fillStyle = '#e6e9ed'; g2.textAlign = 'center'; g2.font = 'italic 900 130px Arial, sans-serif'; g2.fillText('5V', 256, 238);
    g2.font = 'italic 800 56px Arial, sans-serif'; g2.fillText('TURBO', 256, 312);
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4; own.push(tex);
    const lw = len * 0.5; const dg = new THREE.PlaneGeometry(lw, lw * 340 / 512); dg.rotateX(-Math.PI / 2); dg.translate(xm + len * 0.1, yB + 0.383, -W * 0.04);
    fullOnly.push(part(dg, M({ map: tex, transparent: true, metalness: 0.2, roughness: 0.5, polygonOffset: true, polygonOffsetFactor: -2 }), root, false));
    fullOnly.push(part(merge([cylY(0.14, 0.07, xm - len * 0.3, yB + 0.33, W * 0.22, 24), cylY(0.1, 0.02, xm - len * 0.3, yB + 0.4, W * 0.22, 24)]), M({ color: 0x0e0f11, metalness: 0.1, roughness: 0.5 })));
    for (const o of fullOnly) o.userData.cover = true;
  }

  // anchors handed to the swappable-part builders (js/render/parts3d.js)
  const A = {
    B, D, headH, coverH, zH, isV, half, nb, xMinC, xMaxC, bankRange, bankMat, exhSide, cyls, portY, topY, camY, xBelt, xChain, xFW, fwR, rp0,
    groundY, wide, zCC, yBot, toWorld, diesel, eid, STY, sc, scY, pulleyGeo, sh: shared.p, turboBase, throttlePos: null,
    exZ, accs: partAcc, glowMats: [], ownMats: [], dyn: { emitters: [] }, iemEnd, iemEmit,
  };

  // ----- gearbox: bell housing + glassy cutaway case + meshing gears -----
  const gbx0 = xFW + 0.1;
  const gd = 0.95 * B, gt = 0.13 * B, gp = gt * 1.55;
  const ratios = ((def.gearbox && def.gearbox.ratios) || [3.6, 2.1, 1.4, 1.0, 0.8, 0.65]).slice(0, 8);
  const gbStart = gbx0 + 0.75, gbLen = (ratios.length + 1) * gp + 0.35;
  const gbEnd = gbStart + gbLen;
  {
    const prof = [[fwR * 1.12, 0], [fwR * 1.12, 0.05], [fwR * 1.02, 0.25], [gd + 0.25, 0.75]].map(p => new THREE.Vector2(p[0], p[1]));
    const bell = new THREE.LatheGeometry(prof, 48); bell.rotateZ(-Math.PI / 2); bell.translate(gbx0, 0, 0);
    const caseG = rbox(gbLen, gd + 0.9 * B + 0.5 * B * 2, 2 * (gd * 0.75 + 0.12), gbStart + gbLen / 2, -gd / 2 + 0.05, 0, 0.12, 3);
    const tail = new THREE.LatheGeometry([[0.36 * B, 0], [0.22 * B, 0.45]].map(p => new THREE.Vector2(p[0], p[1])), 24); tail.rotateZ(-Math.PI / 2); tail.translate(gbEnd, 0, 0);
    const gbGlassCut = cutMat(mats.gb, gPlane, { glass: true, noTint: true });
    const fullGlass = mats.gb;
    for (const g of [bell, caseG, tail]) housing(g, mats.gb, gPlane, root, { cutMat: gbGlassCut, fullMat: fullGlass });
  }
  const gears = []; const gbParts = [];
  const rIn = gd * 0.42, rCsH = gd - rIn, csMul = -rIn / rCsH;
  const mkGear = (rad, x, y, mul, idx, kind) => {
    const teeth = Math.max(12, Math.round(TAU * rad / 0.055));
    const m = part(alongX(gearShape(rad, teeth, 0.035, 0), gt, 0, 0, 2), mats.gear.clone()); own.push(m.material);
    m.position.set(x, y, 0); gears.push({ mesh: m, mul, idx, kind, rad, teeth }); return m;
  };
  let gx = gbStart + 0.18;
  mkGear(rIn, gx, 0, 1, -1, 'in'); mkGear(rCsH, gx, -gd, csMul, -1, 'cs');
  ratios.forEach((R, i) => {
    gx += gp; const Rk = clamp(R * rIn / rCsH, 0.3, 3.2); const rm = gd * Rk / (1 + Rk), rc = gd - rm;
    mkGear(rm, gx, 0, csMul * (-rc / rm), i + 1, 'main'); mkGear(rc, gx, -gd, csMul, i + 1, 'cs');
  });
  const inShaft = part(cylX(0.06 * B * 1.6, gbStart + 0.18 - xFW, (gbStart + 0.18 + xFW) / 2, 0, 0, 12), mats.steel);
  const outShaft = part(merge([cylX(0.1 * B, gbEnd - gbStart + 0.3, (gbEnd + gbStart) / 2 + 0.1, 0, 0, 12), alongX(gearShape(0.3 * B, 6, 0.06), 0.06, gbEnd + 0.4)]), mats.steel);
  const csShaft = part(cylX(0.1 * B, gbLen - 0.2, gbStart + gbLen / 2, 0, 0, 12), mats.steel); csShaft.position.y = -gd;

  // ----- debris assets -----
  const chunkGeo = new THREE.DodecahedronGeometry(0.06, 0);
  const center = new THREE.Box3().setFromObject(root).getCenter(new THREE.Vector3());

  return {
    root, def, n, isV, diesel, B, r, L, D, ch, lin, linerBottom, zH, cyls, banks, bankMat, planes: allPlanes,
    housings, caps, crankGroup, cams, valves, vInst, springs, seatY, ys0, len0, liftMax,
    chain, chainPath, chainCount, rcs, rp0, xChain, xBelt,
    fullOnly, mats, rodMat: mats.rod, camMat: mats.cam, exBase: mats.exhaust.color.clone(), A, gPlane, fixedPulleys, rebuildBelt, beltState, sparkEmitters: iemEmit, gears, inShaft, outShaft, csShaft, csMul,
    gb: { x0: gbStart, x1: gbEnd, y: -gd / 2, gd }, groundY, extraLoops, chunkGeo, own, center, sc,
  };
}

// ---------- the view ----------
export function createEngineView(container, opts = {}) {
  const adaptive = opts.adaptive !== false;
  const renderer = new THREE.WebGLRenderer({ antialias: false, alpha: !!opts.transparent, powerPreference: 'high-performance', preserveDrawingBuffer: !!opts.preserveDrawingBuffer });
  let quality = 0; let pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
  renderer.setPixelRatio(pixelRatio);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.localClippingEnabled = true;
  const canvas = renderer.domElement;
  canvas.style.cssText = 'display:block;width:100%;height:100%;touch-action:none;outline:none;';
  container.appendChild(canvas);

  const scene = new THREE.Scene();
  const textCache = new Map();
  const shared = { p: createShared(), hatch: makeHatchTex(), dot: makeDotTex(), noise: makeNoiseTex(), text: (t, red) => { const k = t + red; if (!textCache.has(k)) textCache.set(k, makeTextTex(t, red)); return textCache.get(k); } };
  const bgTex = opts.transparent ? null : makeBgTex();
  if (bgTex) scene.background = bgTex;
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = envTex; scene.environmentIntensity = 0.78;

  const camera = new THREE.PerspectiveCamera(34, 1, 0.05, 200);
  const key = new THREE.DirectionalLight(0xfff3e6, 2.6); key.position.set(-4, 9, 7); key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024); key.shadow.bias = -0.0004; key.shadow.normalBias = 0.02; key.shadow.radius = 4;
  scene.add(key, key.target);
  const rim = new THREE.DirectionalLight(0x7fc8ff, 1.6); rim.position.set(6, 4, -7); scene.add(rim);
  const fill = new THREE.HemisphereLight(0x9fb8cc, 0x1a1208, 0.35); scene.add(fill);
  const fireLight = new THREE.PointLight(0xff9a40, 0, 3.5, 2); scene.add(fireLight);
  const exLight = new THREE.PointLight(0xff5a1a, 0, 4, 2); scene.add(exLight);

  const floor = new THREE.Group(); scene.add(floor);
  const shadowPlane = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.ShadowMaterial({ opacity: 0.5 }));
  shadowPlane.rotation.x = -Math.PI / 2; shadowPlane.receiveShadow = true; floor.add(shadowPlane);
  const glowDisc = new THREE.Mesh(new THREE.PlaneGeometry(14, 14), new THREE.MeshBasicMaterial({ map: makeFloorTex(), transparent: true, depthWrite: false }));
  glowDisc.rotation.x = -Math.PI / 2; glowDisc.position.y = 0.002; floor.add(glowDisc);
  const grid = new THREE.GridHelper(30, 60, 0x1e3a46, 0x15242c); grid.material.transparent = true; grid.material.opacity = 0.45; grid.position.y = 0.001; floor.add(grid);

  const smoke = new Particles(220, false, shared.dot); scene.add(smoke.points);
  const sparks = new Particles(420, true, shared.dot); scene.add(sparks.points);

  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true; controls.dampingFactor = 0.08; controls.enablePan = true;
  controls.minDistance = 2; controls.maxDistance = 40; controls.maxPolarAngle = Math.PI * 0.62;
  controls.autoRotate = opts.autoRotate !== false; controls.autoRotateSpeed = 0.55;
  let lastInteract = -1e9;
  controls.addEventListener('start', () => { controls.autoRotate = false; lastInteract = performance.now(); });
  controls.addEventListener('end', () => { lastInteract = performance.now(); });

  // post: MSAA render target + bloom for hot metal / flashes
  const rt = new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType, samples: 4 });
  const composer = new EffectComposer(renderer, rt);
  composer.addPass(new RenderPass(scene, camera));
  const aoPass = new ClipGTAOPass(scene, camera, 2, 2);
  aoPass.blendIntensity = 0.85;
  aoPass.updateGtaoMaterial({ radius: 0.3, distanceExponent: 1.5, thickness: 1.2, scale: 1, samples: 12, distanceFallOff: 1 });
  aoPass.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 12 });
  composer.addPass(aoPass);
  const haze = new ShaderPass(HazeShader); haze.uniforms.pts.value = [0, 1, 2, 3].map(() => new THREE.Vector3()); haze.enabled = false;
  composer.addPass(haze);
  const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.42, 0.35, 0.95);
  composer.addPass(bloom); composer.addPass(new OutputPass());

  let E = null, view = 'cutaway', disposed = false;
  let theta = null, lastSimT = null, wheelAng = 0, glow = 0, shakeKick = 0, wasDead = false, broken = null;
  let lastState = null; const debris = []; let fitDist = 10;
  const tmpM = new THREE.Matrix4(), tmpQ = new THREE.Quaternion(), tmpV = new THREE.Vector3(), tmpS = new THREE.Vector3(1, 1, 1), tmpE = new THREE.Euler();

  function applyView() {
    if (!E) return;
    for (const h of E.housings) {
      h.mesh.material = view === 'cutaway' ? h.cut : view === 'xray' ? h.xray : h.full;
      h.mesh.castShadow = view !== 'xray';
      h.edges.visible = view === 'xray';
    }
    for (const c of E.caps) c.visible = view === 'cutaway';
    for (const m of E.fullOnly) m.visible = view === 'full';
    for (const cy of E.cyls) cy.hole.visible = !!(broken && broken.hole === cy.c) && view === 'full';
    for (const slot in E.partRecs) applyPartView(E.partRecs[slot]);
  }
  const ghostMat = new THREE.MeshStandardMaterial({ color: 0x9fb4c8, metalness: 0.2, roughness: 0.5, transparent: true, opacity: 0.1, depthWrite: false });
  function applyPartView(rec) {
    rec.group.traverse(o => {
      if (!o.isMesh || o.userData.rim) return;
      if (o.userData.mat0 === undefined) o.userData.mat0 = o.material;
      const m0 = o.userData.mat0;
      if (o.userData.ghost) { o.material = view === 'cutaway' ? ghostMat : m0; o.castShadow = view !== 'cutaway'; return; }
      const pl = o.userData.clipBank !== undefined ? E.planes[o.userData.clipBank] || E.planes[0] : o.userData.clip ? E.gPlane : null;
      if (pl) { m0.clippingPlanes = view === 'cutaway' ? [pl] : null; m0.side = view === 'cutaway' ? THREE.DoubleSide : THREE.FrontSide; m0.needsUpdate = true; }
    });
  }

  // ---- swappable parts (PARTS_CONTRACT.md, renderer section) ----
  let partsMap = null, partsList = null, pickCb = null, hiSlot = null;
  const partVisKey = v => JSON.stringify(v || null);
  // catalog visuals (js/sim/parts.js) carry {kind: <slot>, size, finish, variant?, hidden?}; the renderer keeps
  // the engine-specific stock look (variant/kind) and layers size/finish/variant of upgrades on top
  function inferVariant(slot, p, base) {
    const nm = ((p.nameEn || '') + ' ' + p.id).toLowerCase(); const v = p.visual || {};
    if (slot === 'intercooler') return E.A.sc ? 'twin_brick' : (/front|fmic|wagner/.test(nm) || (v.size || 1) >= 1.45) && !E.A.isV ? 'fmic' : base.variant;
    if (slot === 'exhaustManifold') return /tub|header|4-into/.test(nm) ? 'tubular' : base.variant;
    if (slot === 'exhaust' || slot === 'downpipe') return /catless|straight|decat|no cat/.test(nm) ? 'decat' : base.variant;
    if (slot === 'ignition') return /r8/.test(nm) ? 'r8' : base.variant;
    if (slot === 'turbo' && v.variant) return String(v.variant).toUpperCase();
    return v.variant || base.variant;
  }
  function visualOf(slot, p, stockV) {
    if (/^none_/.test(p.id) || (p.visual && p.visual.hidden)) return { none: true };
    const base = Object.assign({ kind: slot }, stockV || {});
    if (p.stock) return Object.assign(base, { size: (p.visual && p.visual.size) || base.size || 1 });
    const v = p.visual || {}; const out = Object.assign({}, base, { size: v.size || 1 });
    if (v.finish) out.finish = v.finish; if (v.color != null) out.color = v.color;
    if (v.kind && v.kind !== slot && v.kind !== p.slot) out.kind = v.kind;
    if (slot === 'intake' && (/cone/.test((p.nameEn || '') + p.id) || v.kind === 'cone')) out.kind = 'cone';
    const vr = inferVariant(slot, p, base); if (vr) out.variant = vr;
    return out;
  }
  function slotVisuals() {
    const stock = STOCK_VISUALS[E.A.eid] || STOCK_VISUALS[E.diesel ? 'ake' : E.A.sc ? 'aj34s' : 'awt'] || {};
    const out = {};
    for (const k in stock) out[k] = stock[k];
    if (partsMap) {
      for (const slot in partsMap) {
        const id = partsMap[slot]; if (id == null || id === '') continue;
        const p = Array.isArray(partsList) ? partsList.find(q => q && q.id === id) : partsList && partsList[id];
        if (!p) { if (/^none_/.test(id)) out[slot] = { none: true }; continue; }
        out[slot] = visualOf(slot, p, stock[slot]);
      }
    }
    return out;
  }
  function destroyRec(rec) {
    if (!rec) return;
    rec.group.parent && rec.group.parent.remove(rec.group);
    rec.group.traverse(o => { if (o.geometry && !o.userData.rim) o.geometry.dispose(); });
    for (const m of rec.own) m.dispose();
  }
  function buildSlot(slot, vis, visMap) {
    const A = E.A; destroyRec(E.partRecs[slot]); delete E.partRecs[slot];
    if (slot === 'turbo') A.dyn.turbo = null;
    if (slot === 'supercharger') { A.dyn.sc = null; }
    if (slot === 'exhaustManifold') A.dyn.collectorEnds = A.iemEnd || null;
    if (slot === 'downpipe') A.dyn.dpEnds = null;
    if (slot === 'throttle') A.dyn.throttleIn = null;
    A.ownMats = []; A.glowMats = []; A.dyn.emitters = [];
    const has = {}; for (const k in visMap) has[k] = !visMap[k].none;
    let rec;
    if (vis.none) { const g = new THREE.Group(); g.name = 'part:' + slot; g.visible = false; rec = { group: g, anim: { pulleys: [] }, beltCircle: null, smokeAt: null }; }
    else rec = buildPart(slot, vis, A, has);
    rec.own = A.ownMats; rec.glow = A.glowMats; rec.emitters = A.dyn.emitters; rec.key = partVisKey(vis); rec.slot = slot;
    rec.group.userData.slot = slot;
    (rec.group.userData.parent === 'crank' ? E.crankGroup : E.root).add(rec.group);
    rec.group.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    const bb = new THREE.Box3().setFromObject(rec.group); rec.center = bb.isEmpty() ? null : E.root.worldToLocal(bb.getCenter(new THREE.Vector3()));
    E.partRecs[slot] = rec; applyPartView(rec);
  }
  function setInternalFinish(slot, vis) {
    const f = vis && !vis.none ? vis.finish : null;
    if (slot === 'pistons') for (const cy of E.cyls) {
      const m = cy.pistonMat; if (!m.userData.c0) m.userData.c0 = m.color.clone();
      if (f === 'forged' || f === 'polished') { m.color.setHex(0xe8ebee); m.roughness = 0.18; } else if (f === 'black' || vis?.variant === 'coated') { m.color.setHex(0x3a3d42); m.roughness = 0.5; } else { m.color.copy(m.userData.c0); m.roughness = 0.3; }
    }
    if (slot === 'rods') { const m = E.rodMat; if (f === 'forged' || f === 'polished') { m.color.setHex(0xd7dde4); m.roughness = 0.12; } else if (f === 'blue_anodized') m.color.setHex(0x3b6fd6); else { m.color.setHex(0xa7afb8); m.roughness = 0.25; } }
    if (slot === 'camshafts') { const m = E.camMat; if (f === 'polished' || f === 'forged') { m.color.setHex(0xe0e4e8); m.roughness = 0.12; } else if (f === 'black') m.color.setHex(0x2a2c30); else { m.color.setHex(0xa7afb8); m.roughness = 0.25; } }
  }
  function afterParts() {
    const circles = [];
    for (const slot in E.partRecs) { const r = E.partRecs[slot]; if (r.beltCircle && r.group.visible) circles.push(r.beltCircle); }
    E.rebuildBelt(circles);
    E.glowList = [...(E.A.STY.iem ? [E.mats.exhaust] : [E.mats.exhaust])];
    E.mats.exhaust.userData.base = E.exBase;
    E.emitList = [...E.sparkEmitters];
    for (const slot in E.partRecs) { const r = E.partRecs[slot]; E.glowList.push(...r.glow); if (r.group.visible) E.emitList.push(...r.emitters); }
    for (const m of E.glowList) if (!m.userData.base) m.userData.base = m.color.clone();
    E.tailEmit = (E.partRecs.exhaust && E.partRecs.exhaust.group.visible && E.partRecs.exhaust.emitters.find(e => e.tail)) || E.emitList[E.emitList.length - 1] || null;
    E.sparkList = E.emitList.filter(e => !e.tail);
    if (hiSlot) highlightPart(hiSlot);
    poseAll(theta || 0, 0, lastState || {});
  }
  function rebuildParts(force) {
    if (!E) return;
    const visMap = slotVisuals();
    const changed = new Set();
    for (const slot of BUILD_ORDER) {
      const v = visMap[slot]; const old = E.partRecs[slot];
      if (!v) { if (old) { destroyRec(old); delete E.partRecs[slot]; } continue; }
      if (force || !old || old.key !== partVisKey(v)) changed.add(slot);
    }
    let grow = true; while (grow) { grow = false; for (const s0 of [...changed]) for (const d of DEPENDENTS[s0] || []) if (visMap[d] && !changed.has(d)) { changed.add(d); grow = true; } }
    // builders read anchors left by earlier slots, so rebuild in BUILD_ORDER; unchanged upstream slots keep their dyn anchors
    for (const slot of BUILD_ORDER) if (changed.has(slot)) buildSlot(slot, visMap[slot], visMap);
    for (const slot of INTERNAL_SLOTS) setInternalFinish(slot, visMap[slot]);
    afterParts();
    return [...changed];
  }
  function setParts(map, PARTS) { partsMap = map ? { ...map } : null; if (PARTS) partsList = PARTS; return rebuildParts(false); }
  function rimMat() {
    return new THREE.ShaderMaterial({
      uniforms: { col: { value: new THREE.Color(0.3, 1.6, 2.4) }, t: { value: 0 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, clipping: true,
      vertexShader: '#include <common>\n#include <clipping_planes_pars_vertex>\nvarying vec3 vN; varying vec3 vV;\nvoid main(){\n vec3 transformed = position;\n vec4 mvPosition = vec4(transformed, 1.0);\n#ifdef USE_INSTANCING\n mvPosition = instanceMatrix * mvPosition;\n#endif\n mvPosition = modelViewMatrix * mvPosition;\n vN = normalize(normalMatrix * normal); vV = normalize(-mvPosition.xyz);\n gl_Position = projectionMatrix * mvPosition;\n#include <clipping_planes_vertex>\n}',
      fragmentShader: '#include <common>\n#include <clipping_planes_pars_fragment>\nuniform vec3 col; uniform float t; varying vec3 vN; varying vec3 vV;\nvoid main(){\n#include <clipping_planes_fragment>\n float f = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.2);\n gl_FragColor = vec4(col * (0.25 + f * 1.6) * (0.8 + 0.2 * sin(t * 6.0)), 0.35 + f * 0.6);\n}',
    });
  }
  let rims = []; const rimM = rimMat();
  function clearRims() { for (const r of rims) { r.parent && r.parent.remove(r); if (r.material.userData.tmp) r.material.dispose(); } rims = []; }
  function slotMeshes(slot) {
    const out = [];
    if (!E) return out;
    const roots = E.partRecs[slot] ? [E.partRecs[slot].group] : [E.root];
    for (const r of roots) r.traverse(o => { if (o.isMesh && !o.userData.rim && o.userData.slot === slot) out.push(o); });
    return out;
  }
  function highlightPart(slot) {
    clearRims(); hiSlot = slot || null; if (!hiSlot) return;
    for (const m of slotMeshes(hiSlot)) {
      let rm = rimM; if (m.material && m.material.clippingPlanes && m.material.clippingPlanes.length) { rm = rimM.clone(); rm.uniforms = rimM.uniforms; rm.clippingPlanes = m.material.clippingPlanes; rm.userData.tmp = true; }
      const r = m.isInstancedMesh ? new THREE.InstancedMesh(m.geometry, rm, m.count) : new THREE.Mesh(m.geometry, rm);
      if (m.isInstancedMesh) { r.instanceMatrix = m.instanceMatrix; r.frustumCulled = false; }
      r.userData.rim = true; r.renderOrder = 5; r.scale.setScalar(1.002); m.add(r); rims.push(r);
    }
  }
  // tap / click picking
  const ray = new THREE.Raycaster(); const ndc = new THREE.Vector2(); let downAt = null;
  function visibleChain(o) { for (let p = o; p; p = p.parent) if (!p.visible) return false; return true; }
  function pickAt(cx, cy) {
    if (!E) return null;
    const rc = canvas.getBoundingClientRect(); ndc.set((cx - rc.left) / rc.width * 2 - 1, -(cy - rc.top) / rc.height * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const hits = ray.intersectObject(E.root, true);
    for (const h of hits) {
      const o = h.object; if (o.userData.rim || !visibleChain(o) || o.isLine || o.isPoints) continue;
      const m = o.material; if (m === ghostMat || (m && m.opacity < 0.15 && m.transparent)) continue;
      if (m && m.clippingPlanes && m.clippingPlanes.some(pl => pl.distanceToPoint(h.point) < 0)) continue;
      for (let p = o; p && p !== E.root; p = p.parent) if (p.userData.slot) return p.userData.slot;
      return null;
    }
    return null;
  }
  canvas.addEventListener('pointerdown', e => { downAt = [e.clientX, e.clientY, performance.now()]; });
  canvas.addEventListener('pointerup', e => {
    if (!downAt || !pickCb) return; const [x, y, t] = downAt; downAt = null;
    if (Math.hypot(e.clientX - x, e.clientY - y) > 8 || performance.now() - t > 600) return;
    const slot = pickAt(e.clientX, e.clientY); if (slot) pickCb(slot);
  });
  function fit() {
    if (!E) return;
    const box = new THREE.Box3().setFromObject(E.root);
    const ctr = box.getCenter(new THREE.Vector3()); const rad = box.getSize(new THREE.Vector3()).length() / 2;
    const vf = camera.fov * D2R; const hf = 2 * Math.atan(Math.tan(vf / 2) * camera.aspect);
    fitDist = rad / Math.sin(Math.min(vf, hf) / 2) * (camera.aspect > 1.4 ? 0.8 : 0.82);
    controls.target.copy(ctr);
    const camDir = E.A.sc ? (view === 'cutaway' ? new THREE.Vector3(-0.85, 1.05, 0.85) : new THREE.Vector3(-0.75, 1.25, 0.8)) : new THREE.Vector3(-0.5, E.isV ? 0.72 : 0.36, 1);
    camera.position.copy(ctr).add(camDir.normalize().multiplyScalar(fitDist * (E.A.sc ? 0.95 : 1)));
    camera.near = fitDist / 50; camera.far = fitDist * 10; camera.updateProjectionMatrix();
    floor.position.y = E.groundY;
    const sc = rad * 1.3; key.position.copy(ctr).add(new THREE.Vector3(-4, 9, 7).normalize().multiplyScalar(rad * 3)); key.target.position.copy(ctr);
    Object.assign(key.shadow.camera, { left: -sc, right: sc, top: sc, bottom: -sc, near: 0.1, far: rad * 7 }); key.shadow.camera.updateProjectionMatrix();
    controls.update();
  }
  function disposeEngine() {
    if (!E) return;
    scene.remove(E.root);
    clearRims();
    for (const slot in E.partRecs) destroyRec(E.partRecs[slot]);
    E.root.traverse(o => { if (o.geometry && !o.userData.rim) o.geometry.dispose(); });
    for (const m of E.own) m.dispose();
    for (const d of debris) { scene.remove(d.mesh); d.mesh.geometry !== E.chunkGeo && d.mesh.geometry.dispose(); }
    debris.length = 0; E = null;
  }
  function setEngine(def) {
    disposeEngine();
    E = buildEngine(def || {}, shared); scene.add(E.root);
    E.partRecs = {}; rebuildParts(true);
    theta = null; lastSimT = null; broken = null; wasDead = false; shakeKick = 0; smoke.clear(); sparks.clear();
    applyView(); fit(); poseAll(0, 0, {});
  }

  // ---- animation helpers ----
  function liftAt(cyc, open, dur) { const t = (cyc - open) / dur; return t > 0 && t < 1 ? 0.5 - 0.5 * Math.cos(TAU * t) : 0; }
  function poseAll(th, dtSim, state) {
    const thDeg = th / D2R;
    E.crankGroup.rotation.x = th;
    for (const cy of E.cyls) {
      if (broken && broken.cyl === cy.c) continue;
      const a = th - cy.psi * D2R;
      const sa = Math.sin(a), ca = Math.cos(a);
      const s = E.r * ca + Math.sqrt(E.L * E.L - E.r * E.r * sa * sa);
      cy.piston.position.set(0, s, 0); cy.piston.rotation.set(0, 0, 0);
      const py = E.r * ca, pz = E.r * sa;
      cy.rod.position.set(0, py, pz); cy.rod.rotation.set(Math.atan2(-pz, s - py), 0, 0);
    }
    for (const m of E.cams) m.rotation.x = th / 2;
    let si = 0;
    for (const kind in E.vInst) {
      const { im, list } = E.vInst[kind];
      list.forEach((v, i) => {
        const cyc = mod(thDeg - v.cy.psi, 720);
        let lift = liftAt(cyc, v.open, v.dur) * E.liftMax;
        if (broken && broken.cyl === v.cy.c && broken.bentValves) lift = E.liftMax * 0.35;
        tmpM.makeTranslation(v.x, E.seatY - lift, v.z).premultiply(E.bankMat[v.bank]); im.setMatrixAt(i, tmpM);
        tmpS.set(1, (E.len0 - lift) / E.len0, 1); tmpM.compose(tmpV.set(v.x, E.ys0, v.z), tmpQ.identity(), tmpS).premultiply(E.bankMat[v.bank]);
        E.springs.setMatrixAt(si++, tmpM);
      });
      im.instanceMatrix.needsUpdate = true;
    }
    E.springs.instanceMatrix.needsUpdate = true;
    // chain / belt / pulleys
    const placeLoop = (inst, path, count, x, travel) => {
      for (let i = 0; i < count; i++) {
        const [y, z, ty, tz] = path.at(i * path.L / count + travel);
        tmpQ.setFromEuler(tmpE.set(Math.atan2(tz, ty), 0, 0)); tmpM.compose(tmpV.set(x, y, z), tmpQ, tmpS.set(1, 1, 1)); inst.setMatrixAt(i, tmpM);
      }
      inst.instanceMatrix.needsUpdate = true;
    };
    placeLoop(E.chain, E.chainPath, E.chainCount, E.xChain, th * E.rcs);
    if (E.beltState.inst) placeLoop(E.beltState.inst, E.beltState.path, E.beltState.count, E.xBelt, th * E.rp0);
    for (const l of E.extraLoops) placeLoop(l.inst, l.path, l.count, l.x, th * l.k);
    for (const p of E.fixedPulleys) p.mesh.rotation.x = th * p.ratio;
    for (const slot in E.partRecs) {
      const an = E.partRecs[slot].anim;
      for (const p of an.pulleys) p.mesh.rotation.x = th * (p.ratio || E.rp0 / p.r);
      if (an.rotors) { an.rotors[0].rotation.x = th * 2; an.rotors[1].rotation.x = -th * 2 + Math.PI / 3; }
    }
    // gearbox
    const gear = state.gear | 0;
    if (!(broken && broken.gearbox)) {
      E.inShaft.rotation.x = th; E.csShaft.rotation.x = th * E.csMul;
      let outMul = 0;
      for (const g of E.gears) {
        g.mesh.rotation.x = th * g.mul;
        const on = g.idx === gear && gear > 0;
        g.mesh.material.emissive.setHex(on ? 0x0b6f7a : 0x000000); g.mesh.material.emissiveIntensity = on ? 1.2 : 0;
        if (on && g.kind === 'main') outMul = g.mul;
      }
      E.outShaft.rotation.x = th * outMul;
    }
  }

  // ---- failures / debris ----
  function worldOf(obj, local) { obj.updateWorldMatrix(true, false); return local.clone().applyMatrix4(obj.matrixWorld); }
  function burstSparks(p, n, dir) {
    for (let i = 0; i < n; i++) {
      const v = new THREE.Vector3(rnd(), rnd(0, 1.2), rnd()).normalize().multiplyScalar(rnd(2, 6)); if (dir) v.addScaledVector(dir, 3);
      sparks.spawn(p, v, [rnd(3, 5), rnd(1.2, 2.2), 0.4], rnd(0.03, 0.06), rnd(0.4, 1.1), 0, 14, 1, 0.4);
    }
  }
  function addDebris(geo, mat, pos, quat, vel, spin) {
    const m = new THREE.Mesh(geo, mat); m.castShadow = true; m.position.copy(pos); if (quat) m.quaternion.copy(quat); scene.add(m);
    debris.push({ mesh: m, v: vel, w: spin || new THREE.Vector3(rnd(-12, 12), rnd(-12, 12), rnd(-12, 12)) });
  }
  function shatterGears() {
    const gbC = new THREE.Vector3((E.gb.x0 + E.gb.x1) / 2, E.gb.y, 0);
    for (const g of E.gears) {
      g.mesh.updateWorldMatrix(true, false);
      const pos = new THREE.Vector3(), q = new THREE.Quaternion(), sc = new THREE.Vector3(); g.mesh.matrixWorld.decompose(pos, q, sc);
      const k = 4 + (Math.random() * 3 | 0); const a0 = rnd(0, TAU);
      for (let i = 0; i < k; i++) {
        const sa = a0 + (i + (i ? rnd(-0.2, 0.2) : 0)) * TAU / k, ea = a0 + (i + 1 + (i < k - 1 ? rnd(-0.2, 0.2) : 0)) * TAU / k;
        const geo = alongX(gearSectorShape(g.rad, g.teeth, 0.035, sa, ea, g.rad * rnd(0.15, 0.4)), 0.13 * E.B, 0, 0, 2);
        const mid = (sa + ea) / 2; const dir = new THREE.Vector3(0, Math.sin(mid), -Math.cos(mid)).applyQuaternion(q);
        const vel = dir.multiplyScalar(rnd(2.5, 6)).add(new THREE.Vector3(rnd(-1.5, 1.5), rnd(2, 5), rnd(0, 3)));
        addDebris(geo, g.mesh.material, pos, q, vel);
      }
      g.mesh.visible = false;
    }
    for (let i = 0; i < 14; i++) addDebris(E.chunkGeo, E.mats.gear, gbC.clone().add(new THREE.Vector3(rnd(-0.3, 0.3), rnd(-0.2, 0.2), 0.2)), null, new THREE.Vector3(rnd(-3, 3), rnd(2, 6), rnd(1, 5)));
    burstSparks(gbC, 160, new THREE.Vector3(0, 0.3, 1));
  }
  function onFailure(state) {
    const f = state.failure || {}; const code = String(f.code || '').toLowerCase(); shakeKick = 1;
    if (code.includes('gear')) { broken = { gearbox: true }; shatterGears(); return; }
    if (code.startsWith('turbo') || code === 'sc_fail') {
      broken = { turbo: true };
      const tr = E.partRecs.turbo || E.partRecs.supercharger; const p = tr && tr.smokeAt ? tr.smokeAt.clone() : E.center.clone().add(new THREE.Vector3(0, E.D, 0));
      burstSparks(p, 90); for (let i = 0; i < 6; i++) addDebris(E.chunkGeo, E.mats.alu, p, null, new THREE.Vector3(rnd(-2, 2), rnd(2, 5), rnd(0, 3)));
      return;
    }
    if (code === 'vp44_pump') { broken = { pump: true }; return; }
    if (code === 'bearing_spun') { broken = { bearing: true }; burstSparks(new THREE.Vector3(0, -E.r - 0.2, 0.3), 60); return; }
    if (code === 'head_gasket') { broken = { gasket: true }; return; }
    let ci = Number.isInteger(f.cyl) ? f.cyl : -1;
    if (ci < 0 || ci >= E.n) { const dc = (state.damage && state.damage.cyl) || []; ci = 0; dc.forEach((v, i) => { if (v > (dc[ci] || 0)) ci = i; }); }
    const cy = E.cyls[ci];
    const rodOut = code === 'rod_block' || code === '' || code.includes('block');
    broken = { cyl: ci, rodOut, bentValves: code.includes('valve'), hole: rodOut ? ci : -1 };
    const a = theta - cy.psi * D2R; const py = E.r * Math.cos(a), pz = E.r * Math.sin(a);
    if (rodOut) {
      const ang = 1.2; cy.rod.position.set(0, py, pz); cy.rod.rotation.set(ang, 0.25, 0);
      cy.piston.position.set(0, E.L - E.r * 0.2, 0.05); cy.piston.rotation.set(0.5, 0, 0.25);
      const t = (E.zH - pz) / (E.L * Math.sin(ang)); cy.hole.position.set(0, py + t * E.L * Math.cos(ang), E.zH + 0.004);
    } else if (code === 'rod_bent') {
      cy.rod.position.set(0, py, pz); cy.rod.rotation.set(0.35, 0.15, 0); cy.piston.position.set(0, E.L * 0.93, 0); cy.piston.rotation.set(0.12, 0, 0);
    } else {
      cy.piston.rotation.set(0.18, 0, 0.1); cy.piston.position.y -= 0.03;
    }
    const breach = worldOf(cy.group, new THREE.Vector3(0, rodOut ? cy.hole.position.y : E.D - E.lin * 0.3, E.zH));
    const outward = worldOf(cy.group, new THREE.Vector3(0, 0, 1)).sub(worldOf(cy.group, new THREE.Vector3())).normalize();
    burstSparks(breach, 200, outward);
    for (let i = 0; i < 12; i++) addDebris(E.chunkGeo, i % 3 ? E.mats.block : E.mats.piston, breach, null, outward.clone().multiplyScalar(rnd(2, 5)).add(new THREE.Vector3(rnd(-1.5, 1.5), rnd(1, 4), rnd(-1, 1))));
    applyView();
  }
  function repairAll() {
    broken = null; for (const d of debris) { scene.remove(d.mesh); if (d.mesh.geometry !== E.chunkGeo) d.mesh.geometry.dispose(); } debris.length = 0;
    for (const g of E.gears) g.mesh.visible = true; applyView();
  }

  // ---- per-frame state ----
  const exCol = new THREE.Color(), cA = new THREE.Color(0.45, 0.03, 0.0), cB = new THREE.Color(1.0, 0.28, 0.03), cC = new THREE.Color(1.0, 0.45, 0.04);
  const hot = new THREE.Color();
  let simTime = 0, sparkAcc = 0, smokeAcc = 0, knockKick = 0;
  function update(state, dt = 1 / 60) {
    if (!E || !state) return;
    lastState = state; simTime += dt;
    const rpm = Math.max(0, state.rpm || 0);
    let dSim = dt;
    if (typeof state.t === 'number') { dSim = lastSimT == null ? 0 : clamp(state.t - lastSimT, 0, 0.1); lastSimT = state.t; }
    const prev = theta;
    if (opts.realtimeCrank) theta = (state.crankAngleDeg || 0) * D2R;
    else {
      if (theta == null) theta = (state.crankAngleDeg || 0) * D2R;
      const visRpm = Math.min(rpm, 120 + rpm * 0.12);
      theta += visRpm / 60 * TAU * dSim;
    }
    const prevDeg = (prev ?? theta) / D2R, thDeg = theta / D2R;
    poseAll(theta, dSim, state);

    const dead = !!state.dead;
    if (dead && !wasDead) onFailure(state);
    if (!dead && wasDead) repairAll();
    wasDead = dead;

    // combustion
    const firing = !dead && rpm > 50 && !(broken && broken.pump);
    let maxF = 0, maxCy = null;
    for (const cy of E.cyls) {
      if (firing && prev != null && Math.floor((prevDeg - cy.psi) / 720) !== Math.floor((thDeg - cy.psi) / 720)) {
        cy.flashV = (broken && broken.cyl === cy.c) ? 0 : 1;
        if (state.knock) cy.flashMat.color.setRGB(3.2, 2.4, 4.2); else cy.flashMat.color.copy(E.diesel ? new THREE.Color(3.2, 1.3, 0.35) : new THREE.Color(3.5, 2.0, 0.7));
      }
      cy.flashV *= Math.exp(-dt * 12);
      const v = cy.flashV; cy.flash.visible = v > 0.02; cy.flashMat.opacity = v; cy.flash.scale.setScalar(0.6 + (1 - v) * 0.6);
      if (cy.spark) { cy.spark.visible = v > 0.6; cy.sparkMat.opacity = v; cy.spark.rotation.y += 1; }
      if (cy.puff) { cy.puff.visible = v > 0.3; cy.puffMat.opacity = Math.sqrt(v) * 0.7; cy.puff.scale.set(0.6 + (1 - v) * 1.4, 0.6 + (1 - v), 0.6 + (1 - v) * 1.4); }
      if (v > maxF) { maxF = v; maxCy = cy; }
      // damage glow
      const dmg = (state.damage && state.damage.cyl && state.damage.cyl[cy.c]) || 0;
      const isBroken = broken && broken.cyl === cy.c;
      const h = isBroken ? 1 : dmg > 0.35 ? (dmg - 0.35) / 0.65 : 0;
      const pulse = h * (0.55 + 0.45 * Math.sin(simTime * 7));
      hot.setRGB(1.4 * pulse, 0.12 * pulse, 0.05 * pulse);
      for (const m of cy.liner.mats) m.emissive.copy(hot);
      cy.pistonMat.emissive.setRGB(1.6 * pulse, 0.25 * pulse, 0.05 * pulse);
      cy.crack.visible = (dmg > 0.55 || isBroken) && view !== 'xray';
      cy.hole.visible = !!(broken && broken.hole === cy.c) && view === 'full';
      if ((dmg > 0.5 || isBroken) && Math.random() < dt * (isBroken ? 14 : 4 * dmg)) {
        const p = worldOf(cy.group, new THREE.Vector3(rnd(-0.1, 0.1), E.D + 0.3, isBroken && broken.rodOut ? E.zH : 0));
        smoke.spawn(p, new THREE.Vector3(rnd(-0.2, 0.2), rnd(0.5, 0.9), rnd(-0.1, 0.4)), isBroken ? [0.12, 0.12, 0.13] : [0.42, 0.46, 0.55], 0.25, rnd(2, 3.2), 0.7, -0.15, isBroken ? 0.75 : 0.4, 0.6);
      }
    }
    if (maxCy) { fireLight.position.copy(worldOf(maxCy.group, maxCy.chamberLocal)); fireLight.intensity = maxF * 4; } else fireLight.intensity = 0;

    // exhaust glow dark -> orange -> yellow
    glow += ((clamp(state.egtGlow || 0, 0, 1)) - glow) * clamp(dt * 2.5, 0, 1);
    if (glow < 0.5) exCol.copy(cA).lerp(cB, glow * 2); else exCol.copy(cB).lerp(cC, (glow - 0.5) * 2);
    const gI = Math.pow(glow, 1.7) * 0.85;
    for (const m of E.glowList) { m.emissive.copy(exCol); m.emissiveIntensity = gI * (m.userData.glowK || 1); m.color.copy(m.userData.base).multiplyScalar(1 - glow * 0.7); }
    exLight.intensity = Math.pow(glow, 2) * 2.5; exLight.color.copy(exCol);
    if (E.sparkList[0]) exLight.position.copy(E.sparkList[0].p);
    haze.enabled = quality < 2 && glow > 0.3 && view !== 'xray';
    if (haze.enabled) {
      const hs = clamp((glow - 0.3) / 0.7, 0, 1); const pts = haze.uniforms.pts.value; const src = E.sparkList.length ? E.sparkList : [];
      for (let i = 0; i < 4; i++) {
        const em = src[Math.floor(i * src.length / 4)];
        if (!em) { pts[i].z = 0; continue; }
        tmpV.copy(em.p).applyMatrix4(E.root.matrixWorld).project(camera);
        pts[i].set(tmpV.x * 0.5 + 0.5, tmpV.y * 0.5 + 0.5, tmpV.z < 1 ? hs : 0);
      }
      haze.uniforms.time.value = simTime; haze.uniforms.aspect.value = camera.aspect;
    }

    // turbo / throttle
    const boost = Math.max(0, state.boostBar || 0);
    const trec = E.partRecs.turbo; const thrRec = E.partRecs.throttle;
    if (trec && trec.anim.wheel) {
      const tDmg = (state.damage && state.damage.turbo) || 0;
      if (!(broken && broken.turbo)) wheelAng += dt * (5 + boost * 60) * (rpm > 0 ? 1 : 0.2);
      trec.anim.wheel.rotation.z = wheelAng; trec.anim.wheel.rotation.x = tDmg > 0.5 ? Math.sin(simTime * 40) * 0.05 * tDmg : 0;
      if ((tDmg > 0.6 || (broken && broken.turbo)) && trec.smokeAt && Math.random() < dt * 10) smoke.spawn(trec.smokeAt, new THREE.Vector3(rnd(-0.2, 0.2), rnd(0.5, 1), rnd(0, 0.3)), [0.2, 0.2, 0.22], 0.3, 3, 0.8, -0.15, 0.7, 0.6);
    }
    if (thrRec && thrRec.anim.throttle) thrRec.anim.throttle.rotation.z = clamp(state.throttle || 0, 0, 1) * Math.PI * 0.45;

    // smoke from tailpipe (state.smoke), gearbox, gasket
    const tail = E.tailEmit;
    // damaged swappable parts: red pulse + smoke (state.damage.parts = {slot: 0..1})
    const dp = (state.damage && state.damage.parts) || {};
    for (const slot in E.partRecs) {
      const rec = E.partRecs[slot]; const d = clamp(dp[slot] || 0, 0, 1); const was = rec.dmg || 0;
      if (d > 0.3 || was > 0.3) {
        const pl = d > 0.3 ? (d - 0.3) / 0.7 * (0.6 + 0.4 * Math.sin(simTime * 6)) : 0;
        for (const m of rec.own) if (m.emissive && !rec.glow.includes(m)) { m.emissive.setRGB(1.2 * pl, 0.08 * pl, 0.03 * pl); m.emissiveIntensity = 1; }
      }
      rec.dmg = d;
      if (d > 0.6 && rec.center && rec.group.visible && Math.random() < dt * 8 * d) smoke.spawn(rec.center.clone().applyMatrix4(E.root.matrixWorld), new THREE.Vector3(rnd(-0.2, 0.2), rnd(0.5, 1), rnd(-0.1, 0.3)), [0.16, 0.16, 0.17], 0.25, 2.6, 0.8, -0.15, 0.6, 0.6);
    }
    for (const r of rims) { r.material.uniforms.t.value = simTime; break; }
    const sm = clamp(state.smoke || 0, 0, 1);
    if (sm > 0.02 && tail && Math.random() < dt * 30 * sm) {
      const c = E.diesel ? [0.06, 0.06, 0.06] : [0.5, 0.52, 0.58];
      smoke.spawn(tail.p, tail.d.clone().multiplyScalar(rnd(0.8, 1.6)).add(new THREE.Vector3(0, 0.4, 0)), c, 0.22, rnd(1.8, 3), 0.9, -0.2, 0.35 + 0.45 * sm, 0.9);
    }
    if (broken && broken.gearbox && Math.random() < dt * 10) smoke.spawn(new THREE.Vector3((E.gb.x0 + E.gb.x1) / 2, E.gb.y + 0.3, 0.2), new THREE.Vector3(rnd(-0.2, 0.2), rnd(0.5, 1), rnd(0, 0.3)), [0.15, 0.15, 0.16], 0.3, 3, 0.8, -0.15, 0.7, 0.6);
    const gasket = (state.damage && state.damage.headGasket) || 0;
    if ((gasket > 0.5 || (broken && broken.gasket)) && Math.random() < dt * 12) {
      const cy = E.cyls[(Math.random() * E.n) | 0]; const p = worldOf(cy.group, new THREE.Vector3(0, E.D + 0.05, E.zH));
      smoke.spawn(p, new THREE.Vector3(rnd(-0.2, 0.2), rnd(0.6, 1.1), rnd(0, 0.3)), [0.9, 0.92, 0.95], 0.2, 2.2, 0.8, -0.2, 0.45, 0.6);
    }

    // sparks from glowing exhaust / wastegate under heavy load, and on backfire
    const redl = (E.def.redlineRpm || 6500);
    const load = clamp(state.throttle || 0, 0, 1) * clamp(rpm / redl, 0, 1.2);
    const rate = !dead ? Math.max(0, (glow - 0.55) / 0.45) * load * 220 : 0;
    sparkAcc += rate * dt;
    const evs = state.events || [];
    if (evs.includes('backfire')) sparkAcc += 45;
    if (evs.includes('limiter')) sparkAcc += 6;
    while (sparkAcc >= 1 && E.sparkList.length) {
      sparkAcc -= 1; const em = E.sparkList[(Math.random() * E.sparkList.length) | 0];
      const v = em.d.clone().multiplyScalar(rnd(1.5, 4.5)).add(new THREE.Vector3(rnd(-1, 1), rnd(0, 1.8), rnd(-1, 1)));
      sparks.spawn(em.p.clone().add(new THREE.Vector3(rnd(-0.05, 0.05), rnd(-0.05, 0.05), rnd(-0.05, 0.05))), v, [rnd(3, 5), rnd(1.2, 2.4), 0.35], rnd(0.025, 0.05), rnd(0.3, 0.8), 0, 12, 1, 0.5);
    }
    if (sparkAcc > 60) sparkAcc = 60;

    // shake: load, failure kick, bearing knock
    shakeKick *= Math.exp(-dt * 0.8);
    let amp = (rpm > 50 ? 0.003 + 0.012 * load : 0) + shakeKick * 0.11;
    if (broken && broken.bearing && rpm > 50) amp += 0.02;
    const bd = (state.damage && state.damage.bearings) || 0; if (bd > 0.4 && rpm > 50) amp += 0.01 * bd;
    if (state.knock && rpm > 50) knockKick = 1;
    knockKick *= Math.exp(-dt * 6); amp += knockKick * 0.012 * (0.5 + 0.5 * Math.sin(simTime * 90));
    E.root.position.set(rnd() * amp, rnd() * amp * 0.7, rnd() * amp);
    E.root.rotation.set(0, 0, rnd() * amp * 0.15);
    for (const p of E.planes) p.constant = -p.normal.dot(E.root.position);
  }

  // ---- render loop ----
  let lastF = performance.now(), ftAcc = 0, ftN = 0, lastQualityCheck = performance.now();
  function setQuality(q) {
    quality = q;
    pixelRatio = Math.min(window.devicePixelRatio || 1, [2, 1.5, 1.25, 1][q]);
    bloom.enabled = q < 2; aoPass.enabled = q < 1; renderer.shadowMap.enabled = q < 3; rt.samples = q < 2 ? 4 : 0;
    resize();
  }
  function frame() {
    if (disposed) return;
    requestAnimationFrame(frame);
    const now = performance.now(); const dt = Math.min(0.1, (now - lastF) / 1000); lastF = now;
    if (!controls.autoRotate && opts.autoRotate !== false && now - lastInteract > 7000) controls.autoRotate = true;
    controls.update(dt);
    const gy = E ? E.groundY : 0;
    for (const d of debris) {
      d.v.y -= 30 * dt; d.mesh.position.addScaledVector(d.v, dt);
      d.mesh.rotation.x += d.w.x * dt; d.mesh.rotation.y += d.w.y * dt; d.mesh.rotation.z += d.w.z * dt;
      if (d.mesh.position.y < gy + 0.04) { d.mesh.position.y = gy + 0.04; d.v.y *= -0.32; d.v.x *= 0.6; d.v.z *= 0.6; d.w.multiplyScalar(0.6); }
    }
    smoke.step(dt, gy); sparks.step(dt, gy);
    composer.render(dt);
    if (adaptive) {
      ftAcc += dt; ftN++;
      if (now - lastQualityCheck > 2500) {
        const avg = ftAcc / ftN; ftAcc = 0; ftN = 0; lastQualityCheck = now;
        if (avg > 1 / 38 && quality < 3) setQuality(quality + 1);
      }
    }
  }
  function resize() {
    const w = Math.max(1, container.clientWidth), h = Math.max(1, container.clientHeight);
    renderer.setPixelRatio(pixelRatio); renderer.setSize(w, h, false);
    composer.setPixelRatio(pixelRatio); composer.setSize(w, h);
    camera.aspect = w / h; camera.updateProjectionMatrix();
    const sc = h * pixelRatio / (2 * Math.tan(camera.fov * D2R / 2));
    smoke.mat.uniforms.scale.value = sc; sparks.mat.uniforms.scale.value = sc;
  }
  const ro = new ResizeObserver(() => resize()); ro.observe(container);
  resize();
  requestAnimationFrame(frame);

  return {
    setEngine, update, resize,
    setView(v) { if (['cutaway', 'full', 'xray'].includes(v)) { view = v; applyView(); } },
    getView: () => view,
    resetCamera: fit,
    setQuality,
    setParts,
    onPartPick(cb) { pickCb = typeof cb === 'function' ? cb : null; },
    highlightPart,
    pickAt,
    dispose() {
      disposed = true; ro.disconnect(); disposeEngine(); controls.dispose(); composer.dispose(); rt.dispose(); envTex.dispose(); pmrem.dispose();
      shared.hatch.dispose(); shared.dot.dispose(); shared.noise.dispose(); disposeShared(shared.p); rimM.dispose(); ghostMat.dispose(); textCache.forEach(t => t.dispose()); bgTex && bgTex.dispose(); renderer.dispose(); canvas.remove();
    },
    get renderer() { return renderer; },
  };
}
