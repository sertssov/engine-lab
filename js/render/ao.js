// GTAO with per-material clipping planes respected (so cut-away halves don't cast AO into the cutaway)
import { MeshNormalMaterial, NoBlending } from 'three';
import { GTAOPass } from './GTAOPass.js';
export class ClipGTAOPass extends GTAOPass {
  constructor(...args) { super(...args); this._nm = new WeakMap(); }
  renderOverride(renderer, overrideMaterial, renderTarget, clearColor, clearAlpha) {
    if (overrideMaterial !== this.normalMaterial) return super.renderOverride(renderer, overrideMaterial, renderTarget, clearColor, clearAlpha);
    const hidden = [], swapped = [];
    this.scene.traverseVisible(o => {
      if (o.isPoints || o.isLine || o.isSprite) { hidden.push(o); return; }
      if (!o.isMesh) return; const m = o.material; if (!m || Array.isArray(m)) return;
      if (m.transparent || m.isShadowMaterial || m.isMeshBasicMaterial || m.isShaderMaterial || m.visible === false) { hidden.push(o); return; }
      let nm = this._nm.get(m); if (!nm) { nm = new MeshNormalMaterial(); nm.blending = NoBlending; this._nm.set(m, nm); }
      nm.side = m.side; nm.clippingPlanes = m.clippingPlanes; nm.clipShadows = false; swapped.push([o, m]); o.material = nm;
    });
    for (const o of hidden) o.visible = false;
    renderer.getClearColor(this.originalClearColor); const a0 = renderer.getClearAlpha(); const ac = renderer.autoClear;
    renderer.setRenderTarget(renderTarget); renderer.autoClear = false;
    renderer.setClearColor(clearColor); renderer.setClearAlpha(clearAlpha || 0); renderer.clear();
    const bg = this.scene.background; this.scene.background = null;
    renderer.render(this.scene, this.camera);
    this.scene.background = bg;
    renderer.autoClear = ac; renderer.setClearColor(this.originalClearColor); renderer.setClearAlpha(a0);
    for (const o of hidden) o.visible = true; for (const [o, m] of swapped) o.material = m;
  }
}
// screen-space heat haze above hot exhaust spots
export const HazeShader = {
  uniforms: { tDiffuse: { value: null }, time: { value: 0 }, aspect: { value: 1 }, pts: { value: [0, 0, 0, 0].map(() => ({ x: 0, y: 0, z: 0 })) } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: 'uniform sampler2D tDiffuse; uniform float time; uniform float aspect; uniform vec3 pts[4]; varying vec2 vUv;' +
    'void main(){ vec2 uv = vUv; vec2 off = vec2(0.0);' +
    ' for(int i=0;i<4;i++){ vec3 p = pts[i]; if(p.z <= 0.0) continue; vec2 d = uv - p.xy; d.x *= aspect;' +
    '  float w = exp(-(d.x*d.x*60.0 + (d.y-0.07)*(d.y-0.07)*28.0)) * step(-0.02, d.y) * p.z;' +
    '  off += w * vec2(sin(uv.y*140.0 - time*9.0 + float(i)*1.7), cos(uv.x*90.0 + time*6.0)) * 0.0035; }' +
    ' gl_FragColor = texture2D(tDiffuse, uv + off); }',
};
