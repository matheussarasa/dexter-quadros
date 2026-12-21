// Linha do tempo com datas sinteticas: barras longas, atrasado, concluido, varios projetos.
const { chromium } = require('../_npm/node_modules/playwright-core');
const base = 'http://localhost:8772/testes/vista.html';
(async () => {
  const br = await chromium.launch({ channel: 'chrome' });
  const pg = await br.newPage({ viewport: { width: 1440, height: 900 } });
  const errs = [];
  pg.on('console', m => { if (['error', 'warning'].includes(m.type())) errs.push(m.type() + ': ' + m.text()); });
  pg.on('pageerror', e => errs.push('pageerror: ' + e.message));
  await pg.goto(`${base}?v=timeline&b=todos&css=linha.css`);
  await pg.waitForSelector('.lt-lane');
  await pg.evaluate(async () => {
    const m = await import('/web/js/store.js');
    const d = (n, h = 9) => { const x = new Date(); x.setDate(x.getDate() + n); x.setHours(h, 0, 0, 0); return x.toISOString(); };
    const live = [...window.__T.cards.values()].filter(c => !c.closed && !c.due_done && c.board_id !== '6b27d87203416e29afd58460');
    live.slice(0, 4).forEach((c, i) => { c.start_at = d(-10 + i * 2); c.due_at = d(-2 + i); });
    live.slice(4, 10).forEach((c, i) => { c.start_at = d(i * 3); c.due_at = d(8 + i * 4); });
    live.slice(10, 14).forEach((c, i) => { c.due_at = d(-5 + i * 6); });
    live.slice(14, 16).forEach((c, i) => { c.start_at = d(2 + i); });
    m.bump();
  });
  await pg.waitForTimeout(500);
  await pg.screenshot({ path: 'testes/saida/linha-sintetico-projeto.png' });
  await pg.selectOption('.lt-ag select', 'membro'); await pg.waitForTimeout(300);
  await pg.screenshot({ path: 'testes/saida/linha-sintetico-membro.png' });
  await pg.selectOption('.lt-ag select', 'projeto'); await pg.click('.visoes button:nth-child(1)'); await pg.waitForTimeout(400);
  await pg.screenshot({ path: 'testes/saida/linha-sintetico-dia.png' });
  // arrastar uma barra longa (mantem duracao) em zoom dia
  const it = await pg.$('.lt-item:has(.lt-txt)');
  const b = await it.boundingBox(); const tt = (await it.getAttribute('title')).split('\n')[0];
  const before = await pg.evaluate(t => { const c = [...window.__T.cards.values()].find(c => c.title === t); return { s: c.start_at, d: c.due_at, id: c.id }; }, tt);
  await pg.mouse.move(b.x + b.width / 2, b.y + 12); await pg.mouse.down();
  await pg.mouse.move(b.x + b.width / 2 + 80, b.y + 12, { steps: 6 }); // +2 dias (40px/dia)
  await pg.screenshot({ path: 'testes/saida/linha-sintetico-arrasto.png' });
  await pg.mouse.up(); await pg.waitForTimeout(300);
  const after = await pg.evaluate(id => { const c = window.__T.cards.get(id); return { s: c.start_at, d: c.due_at }; }, before.id);
  console.log('duracao antes', (new Date(before.d) - new Date(before.s)) / 864e5, 'depois', (new Date(after.d) - new Date(after.s)) / 864e5, 'deslocou', (new Date(after.s) - new Date(before.s)) / 864e5, 'dias');
  console.log('ERROS', errs.filter(e => !/404/.test(e)).length ? errs : 'nenhum');
  await br.close();
})().catch(e => { console.error(e); process.exit(1); });
