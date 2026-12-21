// Teste do painel com datas sinteticas (atrasados, semana) e cliques nos graficos.
const { chromium } = require('../_npm/node_modules/playwright-core');
const base = 'http://localhost:8772/testes/vista.html';
(async () => {
  const br = await chromium.launch({ channel: 'chrome' });
  const pg = await br.newPage({ viewport: { width: 1440, height: 900 } });
  const errs = [];
  pg.on('console', m => { if (['error', 'warning'].includes(m.type())) errs.push(m.type() + ': ' + m.text()); });
  pg.on('pageerror', e => errs.push('pageerror: ' + e.message));
  await pg.goto(`${base}?v=dashboard&b=6b12f8bf9bea226f3401404a&css=painel.css`);
  await pg.waitForSelector('.pn-kpi');
  await pg.evaluate(async () => {
    const m = await import('/web/js/store.js');
    const cs = [...window.__T.cards.values()].filter(c => c.board_id === '6b12f8bf9bea226f3401404a' && !c.due_done && !c.closed);
    const d = n => new Date(Date.now() + n * 864e5).toISOString();
    cs.slice(0, 3).forEach(c => c.due_at = d(-3));
    cs.slice(3, 8).forEach(c => c.due_at = d(3));
    cs.slice(8, 14).forEach(c => c.due_at = d(20));
    m.bump();
  });
  await pg.waitForTimeout(500);
  await pg.screenshot({ path: 'testes/saida/painel-officium-datas.png' });
  console.log('kpis', await pg.$$eval('.pn-kpi', l => l.map(e => e.innerText.replace(/\n/g, ' '))));
  console.log('legenda', await pg.$$eval('.pn-leg li', l => l.map(e => e.innerText.replace(/\n/g, ' '))));
  // clicar em "Atrasados" (kpi) => filtro overdue + quadro
  await pg.click('button.pn-kpi >> nth=0'); await pg.waitForTimeout(300);
  const st = await pg.evaluate(async () => { const f = await import('/web/js/filters.js'); return { hash: location.hash, f: f.getFilter('6b12f8bf9bea226f3401404a') }; });
  console.log('apos kpi atrasados', JSON.stringify(st));
  // clicar numa fatia da rosca (semana)
  await pg.evaluate(() => { location.hash = ''; });
  await pg.waitForTimeout(200);
  await pg.click('.pn-leg li.clic >> nth=2'); await pg.waitForTimeout(300);
  const st2 = await pg.evaluate(async () => { const f = await import('/web/js/filters.js'); return { hash: location.hash, f: f.getFilter('6b12f8bf9bea226f3401404a') }; });
  console.log('apos legenda semana', JSON.stringify(st2));
  // clicar numa barra de etiqueta
  await pg.evaluate(() => { location.hash = ''; });
  await pg.click('.pn-bloco:nth-child(3) .pn-lin.clic >> nth=0'); await pg.waitForTimeout(300);
  const st3 = await pg.evaluate(async () => { const f = await import('/web/js/filters.js'); return { hash: location.hash, f: f.getFilter('6b12f8bf9bea226f3401404a') }; });
  console.log('apos barra etiqueta', JSON.stringify(st3));
  // viewport estreito
  await pg.setViewportSize({ width: 820, height: 900 }); await pg.waitForTimeout(500);
  await pg.screenshot({ path: 'testes/saida/painel-estreito.png' });
  console.log('ERROS', errs.length ? errs : 'nenhum');
  await br.close();
})().catch(e => { console.error(e); process.exit(1); });
