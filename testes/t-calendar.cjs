const { chromium } = require('../_npm/node_modules/playwright-core');
const path = require('path');
const OUT = path.join(__dirname, 'saida');
const URL = 'http://localhost:8771/testes/vista.html';
(async () => {
  const br = await chromium.launch({ channel: 'chrome' });
  const errs = [];
  const log = (...a) => console.log(...a);
  async function open(q) {
    const ctx = await br.newContext({ viewport: { width: 1440, height: 900 }, locale: 'pt-BR' });
    const pg = await ctx.newPage();
    pg.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') errs.push(`[${q}] ${m.type()}: ${m.text()} ${m.location().url || ''}`); });
    pg.on('pageerror', e => errs.push(`[${q}] pageerror: ${e.message}`));
    await pg.goto(`${URL}?${q}`);
    await pg.waitForSelector('.ag-raiz');
    await pg.waitForTimeout(300);
    return pg;
  }
  const due = (pg, id) => pg.evaluate(id => window.__T.cards.get(id).due_at, id);
  const idOf = (pg, loc) => loc.evaluate(el => { const t = el.getAttribute('title').split(' · ')[0]; return [...window.__T.cards.values()].find(c => c.title === t).id; });

  const pg = await open('v=calendar&b=6b27d87203416e29afd58460&css=agenda.css');
  log('titulo:', await pg.textContent('.ag-titulo'));
  log('hoje:', await pg.$eval('.ag-num.hoje', e => e.textContent + ' bg=' + getComputedStyle(e).backgroundColor));
  log('celulas:', await pg.locator('.ag-dia').count());
  await pg.screenshot({ path: path.join(OUT, 'agenda-projeto-dez.png') });
  await pg.click('button[title="Próximo mês"]');
  log('titulo:', await pg.textContent('.ag-titulo'));
  await pg.waitForTimeout(150);
  await pg.screenshot({ path: path.join(OUT, 'agenda-projeto-jan.png') });
  log('dia 22/jan: cartoes', await pg.locator('[data-dia="2027-01-22"] .ag-card').count(), '| mais:', await pg.textContent('[data-dia="2027-01-22"] .ag-mais'));
  await pg.click('[data-dia="2027-01-22"] .ag-mais');
  await pg.waitForSelector('.pop .ag-card');
  log('popover +N cartoes:', await pg.locator('.pop .ag-card').count());
  await pg.screenshot({ path: path.join(OUT, 'agenda-pop-mais.png') });
  await pg.keyboard.press('Escape');

  // arrastar cartao do dia 8 para o dia 12
  const chip = pg.locator('[data-dia="2027-01-08"] .ag-card').first();
  const id = await idOf(pg, chip);
  const antes = await due(pg, id);
  await chip.dragTo(pg.locator('[data-dia="2027-01-12"]'));
  await pg.waitForTimeout(250);
  const dep = await due(pg, id);
  log('arrastar:', antes, '->', dep, new Date(dep).toString().slice(0, 33), '| no dia 12 agora:', await pg.locator('[data-dia="2027-01-12"] .ag-card').count());

  // arrastar da lateral Sem data para o dia 14
  const sd = pg.locator('.ag-sd').first();
  const sid = await idOf(pg, sd);
  const semAntes = await pg.locator('.ag-sd').count();
  log('sem data antes:', semAntes, 'due', await due(pg, sid));
  await sd.dragTo(pg.locator('[data-dia="2027-01-14"]'));
  await pg.waitForTimeout(250);
  const d2 = await due(pg, sid);
  log('lateral -> dia 14:', d2, new Date(d2).toString().slice(0, 33), '| sem data depois:', await pg.locator('.ag-sd').count());

  // criar cartao clicando no dia vazio (dia 20 de janeiro)
  const n0 = await pg.evaluate(() => window.__T.cards.size);
  await pg.click('[data-dia="2027-01-20"]', { position: { x: 60, y: 90 } });
  await pg.waitForSelector('.pop .ag-novo');
  await pg.screenshot({ path: path.join(OUT, 'agenda-pop-novo.png') });
  await pg.fill('.pop .ag-novo input', 'Cartão criado pela agenda');
  await pg.press('.pop .ag-novo input', 'Enter');
  await pg.waitForTimeout(250);
  const novo = await pg.evaluate(() => [...window.__T.cards.values()].find(c => c.title === 'Cartão criado pela agenda'));
  log('criar no dia:', n0, '->', await pg.evaluate(() => window.__T.cards.size), novo && novo.due_at, novo && new Date(novo.due_at).toString().slice(0, 33), '| aparece na celula:', await pg.locator('[data-dia="2027-01-20"] .ag-card').count());

  // semana
  await pg.click('.ag-seg >> text=Semana');
  await pg.waitForTimeout(150);
  log('semana titulo (dez):', await pg.textContent('.ag-titulo'));
  await pg.click('button:has-text("Hoje")');
  await pg.click('button[title="Próxima semana"]'); // 28 dez a 3 jan
  log('semana titulo:', await pg.textContent('.ag-titulo'));
  await pg.click('button[title="Próxima semana"]');
  await pg.click('button[title="Próxima semana"]');
  await pg.click('button[title="Próxima semana"]'); // 18 a 24 jan
  log('semana titulo:', await pg.textContent('.ag-titulo'));
  await pg.waitForTimeout(150);
  await pg.screenshot({ path: path.join(OUT, 'agenda-semana.png') });
  // recolher lateral
  await pg.click('.ag-lat-h .ib');
  log('lateral recolhida:', await pg.locator('.ag-lat').count() === 0);
  await pg.screenshot({ path: path.join(OUT, 'agenda-semana-sem-lateral.png') });
  await pg.close();

  // marcar concluido e atrasado para ver o visual (cartoes do Officium: dezembro/2026)
  const pt = await open('v=calendar&b=todos&css=agenda.css');
  await pt.evaluate(async () => {
    const A = await import('../web/js/actions.js');
    const cs = [...window.__T.cards.values()].filter(c => !c.closed);
    const mk = (i, iso, extra = {}) => A.updateCard(cs[i].id, { due_at: iso, ...extra });
    mk(0, '2026-12-18T12:00:00Z'); // atrasado
    mk(1, '2026-12-19T15:00:00Z', { due_done: true });
    mk(2, '2026-12-23T12:00:00Z', { start_at: '2026-12-20T12:00:00Z' });
    for (let i = 3; i < 9; i++) mk(i, '2026-12-24T1' + (i % 6) + ':00:00Z');
  });
  await pt.waitForTimeout(400);
  log('GERAL titulo:', await pt.textContent('.ag-titulo'), '| sem data:', await pt.textContent('.ag-lat-h .ag-sdn'));
  await pt.screenshot({ path: path.join(OUT, 'agenda-geral-dez.png') });
  log('classes feito/atrasado:', await pt.locator('.ag-card.feito').count(), await pt.locator('.ag-card.atrasado').count(), '| desde:', await pt.locator('.ag-desde').allTextContents());
  await pt.click('[data-dia="2026-12-27"]', { position: { x: 60, y: 90 } });
  await pt.waitForSelector('.pop .ag-novo');
  await pt.screenshot({ path: path.join(OUT, 'agenda-geral-novo.png') });
  log('selects do popover geral:', await pt.locator('.pop .ag-novo select').count());
  await pt.selectOption('.pop .ag-novo select >> nth=0', { index: 2 });
  log('listas do projeto escolhido:', await pt.$$eval('.pop .ag-novo select >> nth=1', s => [...s[0].options].map(o => o.textContent)));
  await pt.keyboard.press('Escape');
  await pt.click('[data-dia="2026-12-24"] .ag-mais');
  await pt.waitForSelector('.pop .ag-card');
  await pt.screenshot({ path: path.join(OUT, 'agenda-geral-pop-mais.png') });
  await pt.close();

  log('\nERROS DE CONSOLE:', errs.length ? '\n' + errs.join('\n') : 'nenhum');
  await br.close();
})().catch(e => { console.error('FALHA', e); process.exit(1); });
