# js/audio — Engine Lab sound

- audio.js — createAudio(opts?) per CONTRACT (start/update/setVolume/setEngine/event/dispose). Extras: .mode, .running, .context, getAnalyser(), getVolume(). opts: {volume, context, forceFallback}.
- engine-core.js — all DSP (pure JS). Used by engine-worklet.js (AudioWorklet), a ScriptProcessor fallback, and node tools.
- demo.html — standalone tester (serve repo root: python3 -m http.server 8080 → /js/audio/demo.html).
- tools/render.mjs [outDir] — offline WAV rendering; analyze.mjs — fundamental/harmonic check; fuzz.mjs — NaN/clip fuzz; browser-test.cjs / offline-test.cjs — headless Chromium checks.

Events understood by audio.event(name, state): shift, blowoff, backfire, limiter, failure (variant from state.failure.code: gear/trans, head/gasket/block/coolant, turbo, valve/rod/piston/ring/bearing/over), repair|reset.
Also auto: state.dead=true triggers the failure sequence if no 'failure' event came; dead→false re-arms.

## Final polish (18 Dec 2026)
- Per-engine characters (by def.id): cncd (crisp DI I4, bright tail, sharp pulse attack), awt (throatier 1.8T: longer pipe, mid honk ~330 Hz, 20V valvetrain ticks, louder lower spool/rush),
  ake (diesel: clatter + injector/VP44 knock ticks, diesel turbo whistle), aj34s (cross-plane half-order burble, Eaton M112 whine).
- Fixed: boost / boostNorm were never smoothed into the running state (stayed 0), so boost never affected intake roar or SC whine.
  SC whine pitch/level now follow boost (small pulley) and turboWhistle.
- Diesel ignores backfire/blowoff events and limiter pops. BOV has compressor flutter. Limiter = rhythmic bounce; launch control (state.launchActive) = fast stutter with pops.
- Failure variants: rod_block classified as mechanical (was coolant); turbo failures get a winding-down compressor scream.
- repair/reset play ratchet clicks, audible even with the engine stopped.
- Inputs sanitised (NaN/Infinity/strings -> defaults); output guard resets synth state if a sample is ever non-finite.
- audio.js: soft-clipper (WaveShaper) after the compressor, extra unlock events (touchstart/mousedown/click, pageshow/focus, iOS 'interrupted'), fade on hide/show.
- Tools: tools/verify4.mjs (all 4 engines, events, fuzz, previews), tools/mobile-test.cjs (gesture unlock / resume / graph peak), tools/graph-dump.cjs.
