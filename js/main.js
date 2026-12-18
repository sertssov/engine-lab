// Engine Lab — main loop & module wiring (UI owner).
import { createUI } from './ui/ui.js';
import { applyI18n } from './ui/i18n.js';

const SUB_DT = 0.001;            // fixed sim substep (s)
const MAX_SUBSTEPS = 120;        // per frame cap
const warned = {};
function warnOnce(key, e) { if (warned[key]) return; warned[key] = true; console.warn('[EngineLab] ' + key + ':', e && (e.message || e)); }
function safe(key, fn) { try { return fn(); } catch (e) { warnOnce(key, e); } }

async function load(realPath, stubPath, name) {
  try { const m = await import(realPath); if (m && m[name]) return { mod: m, real: true }; warnOnce('missing export ' + name + ' in ' + realPath); }
  catch (e) { console.info('[EngineLab] ' + realPath + ' not ready, using stub (' + (e && e.message) + ')'); }
  const m = await import(stubPath); return { mod: m, real: false };
}
function clone(o) { try { return structuredClone(o); } catch (e) { try { return JSON.parse(JSON.stringify(o)); } catch (e2) { return o; } } }

async function boot() {
  applyI18n(document);
  const [E, S, V, A] = await Promise.all([
    load('./sim/engines.js', './ui/stubs/engines.js', 'ENGINES'),
    load('./sim/physics.js', './ui/stubs/physics.js', 'Sim'),
    load('./render/engine3d.js', './ui/stubs/engine3d.js', 'createEngineView'),
    load('./audio/audio.js', './ui/stubs/audio.js', 'createAudio')
  ]);
  const ENGINES = (Array.isArray(E.mod.ENGINES) && E.mod.ENGINES.length) ? E.mod.ENGINES : (await import('./ui/stubs/engines.js')).ENGINES;
  const modules = { engines: E.real, sim: S.real, render: V.real, audio: A.real };
  window.__engineLab = { modules: modules };
  window.__engineLab.getState = function () { return app.sim && app.sim.state; };
  window.__engineLab.app = null;
  console.info('[EngineLab] modules', JSON.stringify(modules));

  let savedVol = 0.7;
  try { const v = parseFloat(localStorage.getItem('enginelab.vol')); if (isFinite(v)) savedVol = Math.min(1, Math.max(0, v)); } catch (e) {}

  const inputs = { throttle: 0, brake: 0, clutch: 0, gearUp: false, gearDown: false, mode: 'dyno', autoShift: true, fuel: '98',
    boostTarget: 0, oilCooler: true, launchControl: false, noLiftShift: false, ignitionOffsetDeg: 0 };
  const pending = { up: 0, down: 0 };
  let audioStarted = false;

  const view = safe('createEngineView', function () { return V.mod.createEngineView(document.getElementById('view3d')); }) || null;
  const audio = safe('createAudio', function () { return A.mod.createAudio({ volume: savedVol }); }) || null;

  const app = {
    engines: ENGINES, engineSource: null, def: null, sim: null, inputs: inputs, engineView: view,
    running: true, timeScale: 1, view: 'cutaway', volume: savedVol, engineOff: false, modules: modules,
    setEngineIndex: function (i) { setEngine(ENGINES[i] || ENGINES[0]); },
    stockDef: function () { return app.engineSource ? clone(app.engineSource) : null; },
    reset: function () {
      safe('sim.reset', function () { app.sim.reset(); });
      app.engineOff = false; pending.up = pending.down = 0;
      inputs.boostTarget = Number(app.def.stockBoostBar) || 0; inputs.ignitionOffsetDeg = 0;
      if (audio) safe('audio.event', function () { audio.event('reset', app.sim.state); });
      ui.syncTop();
    },
    repair: function () {
      safe('sim.repair', function () { app.sim.repair(); });
      if (app.garage) safe('garage.reapply', function () { app.garage.reapply(); });
      app.engineOff = false;
      if (audio) safe('audio.event', function () { audio.event('repair', app.sim.state); });
    },
    togglePause: function () { app.running = !app.running; if (audio) safe('audio.setVolume', function () { audio.setVolume(app.running ? app.volume : 0); }); },
    setTimeScale: function (s) { app.timeScale = s; },
    setView: function (v) { app.view = v; if (view) safe('view.setView', function () { view.setView(v); }); },
    setVolume: function (v) { app.volume = v; try { localStorage.setItem('enginelab.vol', String(v)); } catch (e) {} if (audio && app.running) safe('audio.setVolume', function () { audio.setVolume(v); }); },
    getVolume: function () { return app.volume; },
    gearUp: function () { pending.up++; }, gearDown: function () { pending.down++; },
    toggleEngine: function () { app.engineOff = !app.engineOff; },
    userGesture: startAudio,
    onMode: function (m) { }
  };

  // short starter-motor whirr for the 'start' event (audio module doesn't voice it yet)
  function starterWhirr() {
    safe('starter', function () {
      const ac = audio && (audio.context || (audio.getContext && audio.getContext()));
      if (!ac || !ac.createOscillator || ac.state !== 'running' || !app.volume) return;
      const now = ac.currentTime, dur = 0.75;
      const o = ac.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(95, now); o.frequency.linearRampToValueAtTime(150, now + dur);
      const f = ac.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 900; f.Q.value = 0.8;
      const g = ac.createGain(); g.gain.setValueAtTime(0, now); g.gain.linearRampToValueAtTime(0.09 * app.volume, now + 0.05); g.gain.setValueAtTime(0.09 * app.volume, now + dur - 0.15); g.gain.linearRampToValueAtTime(0, now + dur);
      const lfo = ac.createOscillator(); lfo.frequency.value = 11; const lg = ac.createGain(); lg.gain.value = 0.04 * app.volume; lfo.connect(lg); lg.connect(g.gain);
      o.connect(f); f.connect(g); g.connect(ac.destination); o.start(now); lfo.start(now); o.stop(now + dur + 0.05); lfo.stop(now + dur + 0.05);
    });
  }

  function startAudio() {
    if (audioStarted || !audio) return;
    audioStarted = true;
    safe('audio.start', function () { const r = audio.start(); if (r && r.catch) r.catch(function (e) { warnOnce('audio.start', e); }); });
    safe('audio.setVolume', function () { audio.setVolume(app.running ? app.volume : 0); });
  }

  function setEngine(src) {
    app.engineSource = src;
    const def = clone(src);
    app.def = def;
    if (!app.sim) app.sim = safe('new Sim', function () { return new S.mod.Sim(def); });
    else safe('sim.setEngine', function () { app.sim.setEngine(def); });
    if (!app.sim) app.sim = { state: {}, step: function () {}, reset: function () {}, repair: function () {}, setEngine: function () {} };
    inputs.boostTarget = Number(def.stockBoostBar) || 0;
    inputs.ignitionOffsetDeg = 0; app.engineOff = false;
    const fuels = Array.isArray(def.fuels) ? def.fuels : [];
    if (fuels.indexOf(inputs.fuel) < 0) inputs.fuel = fuels[0] || '98';
    if (view) safe('view.setEngine', function () { view.setEngine(def); });
    if (audio) safe('audio.setEngine', function () { audio.setEngine(def); });
    if (ui) ui.setEngine(def);
    try { localStorage.setItem('enginelab.engine', src.id || ''); } catch (e) {}
  }

  let ui = null;
  let startIdx = 0;
  try { const id = localStorage.getItem('enginelab.engine'); const k = ENGINES.findIndex(function (e) { return e.id === id; }); if (k >= 0) startIdx = k; } catch (e) {}
  // sim must exist before UI builds
  app.engineSource = ENGINES[startIdx]; app.def = clone(ENGINES[startIdx]);
  ui = createUI(app);
  window.__engineLab.app = app;
  setEngine(ENGINES[startIdx]);
  if (view) safe('view.setView', function () { view.setView('cutaway'); });

  // start overlay — audio.start() must run synchronously inside the gesture
  const ov = document.getElementById('startOverlay');
  const go = function (e) { if (e) e.preventDefault(); startAudio(); ov.classList.add('hide'); setTimeout(function () { ov.style.display = 'none'; ui.showCoach(false); }, 450); };
  ov.addEventListener('pointerdown', go, { once: true });
  window.addEventListener('keydown', function k(e) { if (!ov.classList.contains('hide')) { go(); } window.removeEventListener('keydown', k); });
  document.addEventListener('pointerdown', function () { startAudio(); }, { capture: true });

  window.addEventListener('resize', function () { if (view && view.resize) safe('view.resize', function () { view.resize(); }); });

  let acc = 0, last = performance.now();
  function frame(now) {
    const realDt = Math.min(0.05, Math.max(0, (now - last) / 1000)); last = now;
    const sim = app.sim;
    const st0 = sim.state || {};
    // UI first so pedal smoothing feeds this frame's inputs
    inputs.engineOff = !!app.engineOff; inputs.ignition = !app.engineOff;
    if (app.engineOff) { inputs.throttle = 0; }
    if (app.running) {
      acc += realDt * app.timeScale;
      let n = 0;
      while (acc >= SUB_DT && n < MAX_SUBSTEPS) {
        inputs.gearUp = pending.up > 0; inputs.gearDown = !inputs.gearUp && pending.down > 0;
        if (inputs.gearUp) pending.up--; else if (inputs.gearDown) pending.down--;
        safe('sim.step', function () { sim.step(SUB_DT, inputs); });
        inputs.gearUp = inputs.gearDown = false;
        acc -= SUB_DT; n++;
      }
      if (n >= MAX_SUBSTEPS) acc = 0;
    }
    const st = sim.state || st0;
    if (app.engineOff && st && !st.dead) { /* sim has no ignition input yet: hold throttle shut */ }
    const ev = Array.isArray(st.events) ? st.events : null;
    if (ev && ev.length) {
      if (audio) for (let i = 0; i < ev.length; i++) { const name = ev[i]; if (name === 'start') starterWhirr(); safe('audio.event', function () { audio.event(name, st); }); }
      ev.length = 0;
    }
    const simDt = app.running ? realDt * app.timeScale : 0;
    if (view) safe('view.update', function () { view.update(st, simDt); });
    if (audio) safe('audio.update', function () { audio.update(st, app.running ? realDt : 0); });
    safe('ui.update', function () { ui.update(st, realDt); });
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

if ('serviceWorker' in navigator && location.protocol !== 'file:' && !/[?&]nosw/.test(location.search)) {
  window.addEventListener('load', function () { navigator.serviceWorker.register('sw.js').catch(function (e) { console.info('[EngineLab] SW not registered', e && e.message); }); });
}

boot().catch(function (e) {
  console.warn('[EngineLab] boot failed', e);
  const ov = document.querySelector('.so-hint'); if (ov) ov.textContent = 'Boot error: ' + (e && e.message);
});
