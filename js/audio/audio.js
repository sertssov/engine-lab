// Engine Lab — audio module (contract: createAudio() -> { start, update, setVolume, setEngine, event, dispose }).
// Pure procedural WebAudio. The DSP lives in engine-core.js and runs in an AudioWorklet (engine-worklet.js);
// where AudioWorklet is unavailable it falls back to a ScriptProcessorNode running the very same code.
import { EngineSynth, configFromDef, paramsFromState } from './engine-core.js';

export function createAudio(opts) {
  opts = opts || {};
  let ctx = null, master = null, comp = null, shaper = null, analyser = null, node = null, synth = null; // synth = main-thread fallback
  let started = false, starting = null, disposed = false, mode = 'none';
  let volume = opts.volume != null ? opts.volume : 0.8;
  let cfg = configFromDef(null);
  let lastDef = null;
  let pendingEvents = [];
  let lastParams = null, lastPost = 0;
  let wasHidden = false;
  const listeners = [];
  const on = (t, ev, fn, o) => { t.addEventListener(ev, fn, o); listeners.push(() => t.removeEventListener(ev, fn, o)); };

  function post(msg) {
    if (node && node.port) node.port.postMessage(msg);
    else if (synth) {
      if (msg.type === 'params') synth.setParams(msg.p);
      else if (msg.type === 'engine') synth.setEngine(msg.cfg);
      else if (msg.type === 'event') synth.trigger(msg.name, msg.arg);
    }
  }

  function buildGraph(source) {
    master = ctx.createGain();
    master.gain.value = 0;
    comp = ctx.createDynamicsCompressor(); // safety limiter, keeps peaks sane on loud events
    comp.threshold.value = -9; comp.knee.value = 8; comp.ratio.value = 6; comp.attack.value = 0.003; comp.release.value = 0.12;
    // final brick-wall-ish soft clipper: the compressor applies automatic make-up gain, so loud events
    // (failure bang, pops) could otherwise overshoot 0 dBFS on phone speakers. Transparent below ~0.7.
    shaper = ctx.createWaveShaper();
    { const N = 2048, curve = new Float32Array(N), knee = 0.7, ceil = 0.97;
      for (let i = 0; i < N; i++) { const x = (i / (N - 1)) * 2 - 1, a = Math.abs(x);
        const y = a <= knee ? a : knee + (ceil - knee) * Math.tanh((a - knee) / (ceil - knee));
        curve[i] = x < 0 ? -y : y; }
      shaper.curve = curve; shaper.oversample = '2x'; }
    analyser = ctx.createAnalyser(); analyser.fftSize = 1024; analyser.smoothingTimeConstant = 0.6;
    source.connect(master); master.connect(comp); comp.connect(shaper); shaper.connect(analyser); shaper.connect(ctx.destination);
    const t = ctx.currentTime;
    master.gain.setValueAtTime(0, t);
    master.gain.linearRampToValueAtTime(volume, t + 0.15); // fade in, no click
  }

  async function doStart() {
    if (disposed) return;
    if (!ctx) {
      if (opts.context) ctx = opts.context;
      else {
        const AC = (typeof window !== 'undefined') && (window.AudioContext || window.webkitAudioContext);
        if (!AC) { mode = 'unsupported'; return; }
        try { ctx = new AC({ latencyHint: 'interactive' }); } catch (e) { ctx = new AC(); }
      }
    }
    // resume synchronously inside the user gesture (iOS/Safari requirement) ...
    let resumeP = null;
    if (ctx.resume && ctx.state !== 'running' && !(typeof OfflineAudioContext !== 'undefined' && ctx instanceof OfflineAudioContext)) resumeP = ctx.resume();
    // ... and unlock with a silent one-sample buffer
    try { const b = ctx.createBuffer(1, 1, 22050), s = ctx.createBufferSource(); s.buffer = b; s.connect(ctx.destination); s.start(0); } catch (e) {}
    let ok = false;
    if (ctx.audioWorklet && typeof AudioWorkletNode !== 'undefined' && !opts.forceFallback) {
      try {
        await ctx.audioWorklet.addModule(new URL('./engine-worklet.js', import.meta.url).href);
        node = new AudioWorkletNode(ctx, 'engine-lab-synth', { numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [2] });
        mode = 'worklet'; ok = true;
      } catch (e) { node = null; if (typeof console !== 'undefined') console.warn('[audio] AudioWorklet unavailable, using fallback:', e && e.message); }
    }
    if (!ok) {
      synth = new EngineSynth(ctx.sampleRate);
      const sp = ctx.createScriptProcessor(2048, 0, 2);
      sp.onaudioprocess = (e) => { const o = e.outputBuffer; synth.render(o.getChannelData(0), o.getChannelData(1), o.length, 0); };
      node = null; mode = 'scriptprocessor';
      buildGraph(sp); sp._keep = true; fallbackNode = sp;
    } else buildGraph(node);
    post({ type: 'engine', cfg });
    for (const e of pendingEvents) post({ type: 'event', name: e.name, arg: e.arg });
    pendingEvents = [];
    if (lastParams) post({ type: 'params', p: lastParams });
    started = true;
    if (resumeP) { try { await resumeP; } catch (e) {} }
    if (ctx.state === 'suspended' && ctx.resume) { try { await ctx.resume(); } catch (e) {} }
  }
  let fallbackNode = null;

  function start() {
    if (disposed) return Promise.resolve();
    if (started) { if (ctx && ctx.state !== 'running' && ctx.resume) ctx.resume().catch(() => {}); return Promise.resolve(); }
    if (!starting) starting = doStart().catch((e) => { starting = null; if (typeof console !== 'undefined') console.warn('[audio] start failed', e); });
    // re-unlock on later gestures (iOS may suspend/interrupt the context)
    installUnlock();
    return starting;
  }

  function installUnlock() {
    if (typeof document !== 'undefined' && listeners.length === 0) {
      const wake = () => { if (ctx && ctx.state !== 'running' && ctx.state !== 'closed' && ctx.resume) ctx.resume().catch(() => {}); };
      for (const ev of ['pointerdown', 'touchstart', 'touchend', 'mousedown', 'keydown', 'click']) on(document, ev, wake, { passive: true });
      if (typeof window !== 'undefined') { on(window, 'pageshow', wake); on(window, 'focus', wake); }
      // iOS fires 'interrupted' (calls, Siri, lock screen): resume when it ends if the page is visible
      try { if (ctx && ctx.addEventListener) on(ctx, 'statechange', () => { if (ctx.state === 'interrupted' && typeof document !== 'undefined' && !document.hidden) setTimeout(wake, 50); }); } catch (e) {}
      on(document, 'visibilitychange', () => {
        if (!ctx || ctx.state === 'closed') return;
        if (document.hidden) { wasHidden = true; if (master) { try { const t = ctx.currentTime; master.gain.cancelScheduledValues(t); master.gain.setTargetAtTime(0, t, 0.02); } catch (e) {} } ctx.suspend && ctx.suspend().catch(() => {}); }
        else if (wasHidden) { wasHidden = false; if (ctx.resume) ctx.resume().then(() => { if (master) { try { master.gain.setTargetAtTime(volume, ctx.currentTime, 0.08); } catch (e) {} } }).catch(() => {}); }
      });
    }
  }

  function update(state, dt) {
    if (disposed || !state) return;
    lastParams = paramsFromState(state, cfg);
    if (!started) return;
    // ~60 Hz is plenty; the synth smooths between frames
    const now = (typeof performance !== 'undefined' ? performance.now() : Date.now());
    if (now - lastPost < 8) return;
    lastPost = now;
    post({ type: 'params', p: lastParams });
  }

  function setVolume(v) {
    volume = Math.max(0, Math.min(1, +v || 0));
    if (master && ctx) { const t = ctx.currentTime; master.gain.cancelScheduledValues(t); master.gain.setTargetAtTime(volume, t, 0.04); }
  }

  function setEngine(def) {
    lastDef = def; cfg = configFromDef(def);
    if (started) post({ type: 'engine', cfg });
  }

  function event(name, state) {
    if (disposed) return;
    const arg = {};
    if (state) {
      arg.boost = state.boostBar; arg.rpm = state.rpm;
      if (state.failure && state.failure.code) arg.code = state.failure.code;
      if (state.dead || name === 'failure') arg.rpm = (lastParams && lastParams.rpm > 300 ? lastParams.rpm : state.rpm);
    }
    if (!started) { if (pendingEvents.length < 16) pendingEvents.push({ name, arg }); return; }
    post({ type: 'event', name, arg });
  }

  function dispose() {
    disposed = true; started = false;
    for (const off of listeners) off(); listeners.length = 0;
    try { if (master) master.gain.setTargetAtTime(0, ctx.currentTime, 0.02); } catch (e) {}
    const c = ctx;
    setTimeout(() => {
      try { if (node) { node.port.onmessage = null; node.disconnect(); } if (fallbackNode) { fallbackNode.onaudioprocess = null; fallbackNode.disconnect(); } if (master) master.disconnect(); if (comp) comp.disconnect(); if (shaper) shaper.disconnect(); if (analyser) analyser.disconnect(); } catch (e) {}
      try { if (c && !opts.context && c.close) c.close(); } catch (e) {}
    }, 120);
  }

  return {
    start, update, setVolume, setEngine, event, dispose,
    // optional extras (not required by the contract)
    get mode() { return mode; },
    get running() { return !!ctx && ctx.state === 'running'; },
    get context() { return ctx; },
    getAnalyser() { return analyser; },
    getVolume() { return volume; },
  };
}
export default createAudio;
