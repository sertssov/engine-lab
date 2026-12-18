// Dump the full browser graph output (worklet vs fallback) for inspection. node js/audio/tools/graph-dump.cjs outPrefix
const { chromium } = require('/workspace/car-sim-uitest/node_modules/playwright-core');
const http = require('http'), fs = require('fs'), path = require('path');
const root = '/workspace/car-sim'; const pre = process.argv[2] || '/tmp/graph';
const H = require('child_process').execSync('ls -d ~/.cache/ms-playwright/chromium_headless_shell-1259/*/chrome-headless-shell').toString().trim();
const srv = http.createServer((q, s) => { let p = path.join(root, decodeURIComponent(q.url.split('?')[0])); fs.readFile(p, (e, d) => { if (e) { s.writeHead(404); s.end(); } else { s.writeHead(200, { 'content-type': 'text/javascript' }); s.end(d); } }); }).listen(0, async () => {
  const b = await chromium.launch({ executablePath: H });
  for (const forceFallback of [false, true]) {
    const pg = await b.newPage(); await pg.goto('http://localhost:' + srv.address().port + '/js/audio/demo.html?nosw');
    const arr = await pg.evaluate(async (forceFallback) => {
      const { createAudio } = await import('./audio.js');
      const SR = 48000, ctx = new OfflineAudioContext(2, SR * 6, SR);
      const a = createAudio({ context: ctx, forceFallback, volume: 1 });
      a.setEngine({ id: 'cncd', layout: 'I4', cylinders: 4, firingOrder: [1, 3, 4, 2], aspiration: 'turbo', idleRpm: 720, redlineRpm: 6500, limiterRpm: 6700, turbo: { maxBoostBar: 1.6 }, torqueCurve: [[1000, 350]] });
      await a.start();
      const seq = [
        [0.0, () => { for (let t = 0; t < 1.5; t += 1 / 60) a.update({ rpm: 720 + t * 3800, throttle: 1, torqueNm: 340, boostBar: 1.4, limiter: t > 1.2, audio: { exhaustLoud: 3, intakeRoar: 3, turboWhistle: 3, bovLoud: 3 } }, 1 / 60); }],
        [1.5, () => { a.event('blowoff', { boostBar: 1.5 }); a.event('backfire', {}); for (let t = 0; t < 1; t += 1 / 60) a.update({ rpm: 6400, throttle: 1, torqueNm: 300, boostBar: 1.4, limiter: true, launchActive: true, audio: { exhaustLoud: 4, intakeRoar: 4, turboWhistle: 4, bovLoud: 4 } }, 1 / 60); }],
        [2.5, () => { a.event('failure', { failure: { code: 'rod_block' }, rpm: 6500, dead: true }); for (let t = 0; t < 2; t += 1 / 60) a.update({ rpm: 0, throttle: 0, dead: true }, 1 / 60); }],
        [4.5, () => { a.event('repair', {}); for (let t = 0; t < 1.5; t += 1 / 60) a.update({ rpm: 750, throttle: 0.02 }, 1 / 60); }],
      ];
      seq[0][1]();
      for (let i = 1; i < seq.length; i++) ctx.suspend(seq[i][0]).then(() => { seq[i][1](); ctx.resume(); });
      const buf = await ctx.startRendering(); return Array.from(buf.getChannelData(0));
    }, forceFallback);
    const L = Float32Array.from(arr); const SR = 48000;
    let mi = 0, mx = 0; for (let i = 1; i < L.length; i++) { const d = Math.abs(L[i] - L[i - 1]); if (d > mx) { mx = d; mi = i; } }
    // top 5 steps with times
    const steps = []; for (let i = 1; i < L.length; i++) steps.push([Math.abs(L[i] - L[i - 1]), i]); steps.sort((a, b) => b[0] - a[0]);
    const top = []; for (const s of steps) { if (top.every((t) => Math.abs(t[1] - s[1]) > 480)) top.push(s); if (top.length >= 6) break; }
    console.log(forceFallback ? 'fallback' : 'worklet', 'maxStep', mx.toFixed(3), 'at', (mi / SR).toFixed(3), '| top:', top.map((s) => s[0].toFixed(2) + '@' + (s[1] / SR).toFixed(3)).join(' '));
    console.log('  around:', Array.from(L.slice(mi - 4, mi + 4)).map((v) => v.toFixed(3)).join(' '));
    fs.writeFileSync(pre + (forceFallback ? '_fallback' : '_worklet') + '.f32', Buffer.from(L.buffer));
    await pg.close();
  }
  await b.close(); srv.close();
});
