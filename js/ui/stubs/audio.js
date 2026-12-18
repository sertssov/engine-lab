// TEMPORARY STUB (UI helper). Real audio lives in js/audio/audio.js.
export function createAudio() {
  let ac = null, osc = null, g = null, f = null, vol = 0.7, def = null;
  return {
    start() {
      if (ac) { ac.resume && ac.resume(); return; }
      const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
      ac = new AC(); osc = ac.createOscillator(); osc.type = 'sawtooth'; f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 600;
      g = ac.createGain(); g.gain.value = 0; osc.connect(f); f.connect(g); g.connect(ac.destination); osc.start();
    },
    update(s, dt) {
      if (!ac || !s) return;
      const n = (def && def.cylinders) || 4;
      osc.frequency.setTargetAtTime(Math.max(20, (s.rpm || 0) / 60 * n / 2), ac.currentTime, 0.02);
      f.frequency.setTargetAtTime(300 + (s.throttle || 0) * 1500, ac.currentTime, 0.05);
      g.gain.setTargetAtTime(s.dead ? 0 : vol * (0.05 + (s.throttle || 0) * 0.08), ac.currentTime, 0.05);
    },
    setVolume(v) { vol = v; },
    setEngine(d) { def = d; },
    event(name, s) {},
    dispose() { if (ac) ac.close(); ac = null; }
  };
}
