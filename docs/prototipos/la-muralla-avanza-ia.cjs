const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader','--enable-unsafe-swiftshader'] });
  const p = await b.newPage({ viewport: { width: 960, height: 540 } });
  p.on('pageerror', e => console.log('pageerror', e.message));
  await p.goto('file://' + process.argv[2]);
  await p.waitForFunction(() => window.juego, null, { timeout: 30000 });
  await p.waitForTimeout(1500);
  await p.evaluate(() => {
    window.requestAnimationFrame = () => 0;           // paramos el bucle: avanzamos a mano
    const J = window.juego; J.reset(0);
    const cen = [0, 0];
    window.ia = (dt) => {
      const S = J.S, segs = J.segs, bots = J.bots, bugs = J.bugs.filter(b => !b.dead && !b.fly);
      const open = segs.filter(s => !s.lock).sort((a, c) => a.h - c.h);
      bots.forEach((b, i) => {
        if (b.down) return;
        // cada autómata a un tramo abierto distinto, por dentro
        const s = open.length ? open[(i + (b.k == 3 ? 0 : 1)) % open.length] : null;
        if (s) { const dx = cen[0] - s.mx, dz = cen[1] - s.mz, q = Math.hypot(dx, dz) || 1; b.tx = s.mx + dx / q * 1.3; b.tz = s.mz + dz / q * 1.3; }
        // ayudar a un compañero averiado
        const caido = bots.find(o => o.down);
        if (caido && b.k == 2) { b.tx = caido.x + 1; b.tz = caido.z; }
        if (b.c > 0 || b.stun > 0) return;
        let near = null, d = 1e9; for (const e of bugs) { const n = Math.hypot(e.x - b.x, e.z - b.z); if (n < d) { d = n; near = e; } }
        const fire = (x, z) => { J.mouse.set(x, 0, z); J.pick(b.k); J.power(b); };
        if (b.k == 0 && near && d < 15) fire(near.x, near.z);
        if (b.k == 1 && near && d < 11) fire(near.x, near.z);
        if (b.k == 2 && near && d < 7 && !caido) fire(near.x, near.z);
        if (b.k == 3) { const dd = Math.min(...open.map(s => Math.hypot(s.mx - b.x, s.mz - b.z))); if (dd < 4) fire(b.x, b.z); }
      });
    };
  });
  const STEP = 1 / 60, PER = 4;   // 60 pasos por segundo de juego; un fotograma cada 4 → vídeo a x2 si se monta a 30 fps
  let f = 0;
  for (let i = 0; i < 60 * 150; i++) {
    const st = await p.evaluate((dt) => { window.ia(dt); window.juego.tick(dt); if (window.__n === undefined) window.__n = 0; return { end: window.juego.S.end, won: window.juego.S.won, t: window.juego.S.t, prog: window.juego.prog() }; }, STEP);
    if (i % PER == 0) {
      await p.evaluate(() => window.juego.draw(1 / 15));
      await p.screenshot({ path: 'frames/f' + String(f++).padStart(5, '0') + '.jpg', type: 'jpeg', quality: 85 });
    }
    if (i % 600 == 0) console.log('t', st.t.toFixed(0), 'muro', (st.prog * 100).toFixed(0) + '%');
    if (st.end > 4.5) { console.log('fin', st.won ? 'ganada' : 'perdida', 't', st.t.toFixed(1)); break; }
  }
  console.log('frames', f);
  await b.close();
})();
