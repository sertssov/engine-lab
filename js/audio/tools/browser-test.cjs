const { chromium } = require('/workspace/car-sim-uitest/node_modules/playwright-core');
const http = require('http'), fs = require('fs'), path = require('path');
const root = '/workspace/car-sim';
const srv = http.createServer((q, s) => { let p = path.join(root, decodeURIComponent(q.url.split('?')[0])); fs.readFile(p, (e, d) => { if (e) { s.writeHead(404); s.end(); } else { s.writeHead(200, { 'content-type': p.endsWith('.js') ? 'text/javascript' : p.endsWith('.html') ? 'text/html' : 'application/octet-stream' }); s.end(d); } }); }).listen(0, async () => {
  const port = srv.address().port;
  const b = await chromium.launch({ executablePath: '/home/box/.cache/ms-playwright/chromium_headless_shell-1259/chrome-headless-shell-linux64/chrome-headless-shell', args: ['--autoplay-policy=no-user-gesture-required'] });
  const pg = await b.newPage();
  const errs = []; pg.on('response', (r) => console.log('resp', r.status(), r.url().slice(-40))); pg.on('requestfailed', (r) => console.log('reqfail', r.url(), r.failure().errorText)); pg.on('pageerror', (e) => errs.push(String(e))); pg.on('console', (m) => { if (['error', 'warning'].includes(m.type())) errs.push(m.type() + ': ' + m.text()); });
  await pg.goto('http://localhost:' + port + '/js/audio/demo.html');
  await pg.waitForTimeout(1500); await pg.click('#start'); await pg.waitForTimeout(500); console.log('errs0', JSON.stringify(errs), await pg.evaluate(() => [typeof window.__audio, document.getElementById('start').textContent, document.scripts.length, document.getElementById('info').textContent]));
  async function level() { return pg.evaluate(() => { const an = window.__audio.getAnalyser(); const d = new Float32Array(an.fftSize); an.getFloatTimeDomainData(d); let ss = 0, pk = 0, nan = 0; for (const v of d) { if (!isFinite(v)) nan++; ss += v * v; pk = Math.max(pk, Math.abs(v)); } return { rms: Math.sqrt(ss / d.length), pk, nan, mode: window.__audio.mode, state: window.__audio.context.state }; }); }
  await pg.waitForTimeout(1500); console.log('idle', JSON.stringify(await level()));
  await pg.fill('#rpm', '4000'); await pg.evaluate(() => { document.getElementById('rpm').dispatchEvent(new Event('input')); document.getElementById('thr').value = 1; });
  await pg.waitForTimeout(1500); console.log('4000 wot', JSON.stringify(await level()));
  await pg.click('#fail'); await pg.waitForTimeout(400); console.log('fail+0.4s', JSON.stringify(await level()));
  await pg.waitForTimeout(6000); console.log('fail+6.4s', JSON.stringify(await level()));
  await pg.click('#repair'); await pg.waitForTimeout(1200); console.log('repaired', JSON.stringify(await level()));
  console.log('errors', JSON.stringify(errs));
  await b.close(); srv.close();
});
