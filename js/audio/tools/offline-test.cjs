const { chromium } = require('/workspace/car-sim-uitest/node_modules/playwright-core');
const http = require('http'), fs = require('fs'), path = require('path');
const root = '/workspace/car-sim';
const H = require('child_process').execSync('ls -d ~/.cache/ms-playwright/chromium_headless_shell-1259/*/chrome-headless-shell').toString().trim();
const srv = http.createServer((q, s) => { let p = path.join(root, decodeURIComponent(q.url.split('?')[0])); fs.readFile(p, (e, d) => { if (e) { s.writeHead(404); s.end(); } else { s.writeHead(200, { 'content-type': p.endsWith('.js') ? 'text/javascript' : 'text/html' }); s.end(d); } }); }).listen(0, async () => {
  const b = await chromium.launch({ executablePath: H });
  const pg = await b.newPage(); const errs = []; pg.on('pageerror', (e) => errs.push(String(e))); pg.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  await pg.goto('http://localhost:' + srv.address().port + '/js/audio/demo.html');
  for (const forceFallback of [false, true]) {
    const res = await pg.evaluate(async (forceFallback) => {
      const { createAudio } = await import('./audio.js');
      const SR = 44100, ctx = new OfflineAudioContext(2, SR * 2, SR);
      const a = createAudio({ context: ctx, forceFallback });
      a.setEngine({ layout: 'V8', cylinders: 8, firingOrder: [1,5,4,2,6,3,7,8], aspiration: 'supercharger', idleRpm: 650, redlineRpm: 6200, torqueCurve: [[1000, 500]] });
      await a.start();
      a.update({ rpm: 3000, throttle: 1, torqueNm: 500, boostBar: 0.7, egtC: 600 }, 0.016);
      await new Promise((r) => setTimeout(r, 300));
      a.update({ rpm: 3000, throttle: 1, torqueNm: 500, boostBar: 0.7, egtC: 600 }, 0.016);
      await new Promise((r) => setTimeout(r, 100));
      const buf = await ctx.startRendering(); const d = buf.getChannelData(0);
      let ss = 0, pk = 0, nan = 0; for (let i = SR; i < d.length; i++) { const v = d[i]; if (!isFinite(v)) nan++; ss += v * v; pk = Math.max(pk, Math.abs(v)); }
      // fundamental via DFT at expected firing freq vs neighbours
      const f = 3000 / 60 * 4; const mag = (hz) => { let re = 0, im = 0; for (let i = SR; i < SR + 32768; i++) { const ph = 2 * Math.PI * hz * i / SR; re += d[i] * Math.cos(ph); im += d[i] * Math.sin(ph); } return Math.hypot(re, im); };
      return { mode: a.mode, rmsDb: 20 * Math.log10(Math.sqrt(ss / (d.length - SR))), pk, nan, f, atF: mag(f).toFixed(1), at0_8F: mag(f * 0.8).toFixed(1), at1_2F: mag(f * 1.2).toFixed(1) };
    }, forceFallback);
    console.log(JSON.stringify(res));
  }
  console.log('errors', JSON.stringify(errs)); await b.close(); srv.close();
});
