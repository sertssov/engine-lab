// Mobile WebAudio reliability check (headless Chromium, autoplay blocked like a phone browser).
// Usage: node js/audio/tools/mobile-test.cjs
const { chromium, devices } = require('/workspace/car-sim-uitest/node_modules/playwright-core');
const http = require('http'), fs = require('fs'), path = require('path');
const root = '/workspace/car-sim';
const H = require('child_process').execSync('ls -d ~/.cache/ms-playwright/chromium_headless_shell-1259/*/chrome-headless-shell').toString().trim();
const srv = http.createServer((q, s) => { let p = path.join(root, decodeURIComponent(q.url.split('?')[0])); fs.readFile(p, (e, d) => { if (e) { s.writeHead(404); s.end(); } else { s.writeHead(200, { 'content-type': p.endsWith('.js') || p.endsWith('.mjs') ? 'text/javascript' : p.endsWith('.html') ? 'text/html' : 'application/octet-stream' }); s.end(d); } }); }).listen(0, async () => {
  const port = srv.address().port;
  const b = await chromium.launch({ executablePath: H }); // default autoplay policy: AudioContext starts suspended until a gesture
  const out = {};
  for (const [name, dev] of [['android', devices['Pixel 7'] || {}], ['iphone', devices['iPhone 13'] || {}]]) {
    const ctx = await b.newContext(Object.assign({}, dev));
    const pg = await ctx.newPage(); const errs = [];
    pg.on('pageerror', (e) => errs.push(String(e))); pg.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
    await pg.goto('http://localhost:' + port + '/js/audio/demo.html?nosw');
    // create audio before any gesture (like boot), then start it inside a real tap
    await pg.evaluate(async () => { const { createAudio } = await import('./audio.js'); window.__a = createAudio({ volume: 0.8 }); window.__a.setEngine({ id: 'aj34s', layout: 'V8', cylinders: 8, bankAngleDeg: 90, firingOrder: [1,5,4,2,6,3,7,8], aspiration: 'supercharger', idleRpm: 650, redlineRpm: 6250, torqueCurve: [[1000, 500]] }); });
    const before = await pg.evaluate(() => window.__a.context ? window.__a.context.state : 'no-context-yet');
    await pg.evaluate(() => { window.__lvl = async () => { const a = window.__a; if (!a.running) await a.start(); for (let k = 0; k < 20; k++) a.update({ rpm: 3000, throttle: 1, torqueNm: 450, boostBar: 0.7 }, 0.016); }; });
    // real user gesture
    // start() is called synchronously inside the tap handler, as the game does
    await pg.evaluate(() => { window.__inGesture = new Promise((res) => { const h = () => { document.removeEventListener('pointerdown', h, true); window.__a.start(); res(window.__a.context ? window.__a.context.state : 'none'); }; document.addEventListener('pointerdown', h, true); }); });
    await pg.touchscreen.tap(dev.viewport ? dev.viewport.width / 2 : 200, 300).catch(async () => { await pg.mouse.click(200, 300); });
    const gestureState = await pg.evaluate(() => window.__inGesture);
    await pg.waitForTimeout(800);
    await pg.evaluate(() => window.__lvl());
    await pg.waitForTimeout(700);
    const level = async () => pg.evaluate(() => { const an = window.__a.getAnalyser(); const d = new Float32Array(an.fftSize); an.getFloatTimeDomainData(d); let ss = 0, pk = 0, nan = 0, step = 0; for (let i = 0; i < d.length; i++) { const v = d[i]; if (!isFinite(v)) nan++; ss += v * v; pk = Math.max(pk, Math.abs(v)); if (i) step = Math.max(step, Math.abs(v - d[i - 1])); } return { rms: +Math.sqrt(ss / d.length).toFixed(4), pk: +pk.toFixed(3), nan, step: +step.toFixed(3), state: window.__a.context.state, mode: window.__a.mode }; });
    const running = await level();
    // suspend like an interruption, then tap again -> should resume
    await pg.evaluate(() => window.__a.context.suspend());
    await pg.waitForTimeout(200);
    const suspended = await pg.evaluate(() => window.__a.context.state);
    await pg.touchscreen.tap(dev.viewport ? dev.viewport.width / 2 : 200, 300).catch(async () => { await pg.mouse.click(200, 300); });
    await pg.waitForTimeout(500);
    const resumed = await level();
    // volume ramp: 0.8 -> 0.2 -> 0.8, check no big step
    await pg.evaluate(() => window.__a.setVolume(0.2)); await pg.waitForTimeout(250); const low = await level();
    await pg.evaluate(() => window.__a.setVolume(0.8)); await pg.waitForTimeout(250); const back = await level();
    out[name] = { ctxBeforeGesture: before, stateRightAfterGestureStart: gestureState, afterTapStart: running, afterSuspend: suspended, afterSecondTap: resumed, volLow: low, volBack: back, errors: errs };
    await ctx.close();
  }
  // offline render through the full graph (worklet -> master -> compressor -> soft clipper) with extreme loud events
  for (const forceFallback of [false, true]) {
    const pg = await b.newPage();
    await pg.goto('http://localhost:' + port + '/js/audio/demo.html?nosw');
    const res = await pg.evaluate(async (forceFallback) => {
      const { createAudio } = await import('./audio.js');
      const SR = 48000, ctx = new OfflineAudioContext(2, SR * 6, SR);
      const a = createAudio({ context: ctx, forceFallback, volume: 1 });
      a.setEngine({ id: 'cncd', layout: 'I4', cylinders: 4, firingOrder: [1, 3, 4, 2], aspiration: 'turbo', idleRpm: 720, redlineRpm: 6500, limiterRpm: 6700, turbo: { maxBoostBar: 1.6 }, torqueCurve: [[1000, 350]] });
      a.setVolume(1);
      await a.start();
      const drive = (t0, t1, st) => { for (let t = t0; t < t1; t += 1 / 60) a.update(st(t), 1 / 60); };
      // schedule param changes via suspend points
      const seq = [
        [0.0, () => { for (let t = 0; t < 1.5; t += 1 / 60) a.update({ rpm: 720 + t * 3800, throttle: 1, torqueNm: 340, boostBar: 1.4, limiter: t > 1.2, audio: { exhaustLoud: 3, intakeRoar: 3, turboWhistle: 3, bovLoud: 3 } }, 1 / 60); }],
        [1.5, () => { a.event('blowoff', { boostBar: 1.5 }); a.event('backfire', {}); for (let t = 0; t < 1; t += 1 / 60) a.update({ rpm: 6400, throttle: 1, torqueNm: 300, boostBar: 1.4, limiter: true, launchActive: true, audio: { exhaustLoud: 4, intakeRoar: 4, turboWhistle: 4, bovLoud: 4 } }, 1 / 60); }],
        [2.5, () => { a.event('failure', { failure: { code: 'rod_block' }, rpm: 6500, dead: true }); for (let t = 0; t < 2; t += 1 / 60) a.update({ rpm: 0, throttle: 0, dead: true }, 1 / 60); }],
        [4.5, () => { a.event('repair', {}); for (let t = 0; t < 1.5; t += 1 / 60) a.update({ rpm: 750, throttle: 0.02 }, 1 / 60); }],
      ];
      seq[0][1]();
      for (let i = 1; i < seq.length; i++) ctx.suspend(seq[i][0]).then(() => { seq[i][1](); ctx.resume(); });
      const buf = await ctx.startRendering();
      let pk = 0, nan = 0, ss = 0, step = 0; const L = buf.getChannelData(0), R = buf.getChannelData(1);
      for (let i = 0; i < L.length; i++) { for (const v of [L[i], R[i]]) { if (!isFinite(v)) nan++; pk = Math.max(pk, Math.abs(v)); } ss += L[i] * L[i]; if (i) step = Math.max(step, Math.abs(L[i] - L[i - 1])); }
      return { mode: a.mode, peak: +pk.toFixed(3), nan, rmsDb: +(20 * Math.log10(Math.sqrt(ss / L.length))).toFixed(1), maxStep: +step.toFixed(3) };
    }, forceFallback);
    out['offline_graph_' + (forceFallback ? 'fallback' : 'worklet')] = res;
    await pg.close();
  }
  console.log(JSON.stringify(out, null, 1));
  await b.close(); srv.close();
});
