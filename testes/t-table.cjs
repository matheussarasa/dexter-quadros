const { chromium } = require('../_npm/node_modules/playwright-core');
const path = require('path');
const OUT = path.join(__dirname, 'saida');
const URL = 'http://localhost:8771/testes/vista.html';
(async () => {
  const br = await chromium.launch({ channel: 'chrome' });
  const errs = [];
  async function open(q, vp = { width: 1440, height: 900 }) {
    const ctx = await br.newContext({ viewport: vp, locale: 'pt-BR' });
    const pg = await ctx.newPage();
    pg.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') errs.push(`[${q}] ${m.type()}: ${m.text()}`); });
    pg.on('pageerror', e => errs.push(`[${q}] pageerror: ${e.message}`));
    await pg.goto(`${URL}?${q}`);
    await pg.waitForSelector('.tb-raiz');
    await pg.waitForTimeout(300);
    return pg;
  }
  const log = (...a) => console.log(...a);

  // ---- projeto Officium ----
  const pg = await open('v=table&b=6b12f8bf9bea226f3401404a&css=tabela.css');
  log('linhas', await pg.locator('.tb-lin').count());
  await pg.screenshot({ path: path.join(OUT, 'tabela-projeto.png') });

  // ordenar por Cartão asc / desc
  const titulos = () => pg.$$eval('.tb-lin .tb-tit', els => els.map(e => e.textContent));
  await pg.click('.tb-h-card .tb-th');
  const asc = await titulos();
  const okAsc = asc.every((t, i) => !i || asc[i - 1].toLowerCase().normalize('NFD').localeCompare(t.toLowerCase().normalize('NFD'), 'pt-BR', { numeric: true }) <= 0);
  log('ordem asc ok?', okAsc, asc.slice(0, 3));
  await pg.click('.tb-h-card .tb-th');
  const desc = await titulos();
  log('ordem desc: primeiro', desc[0], '| ultimo', desc[desc.length - 1], '| aria', await pg.getAttribute('.tb-h-card', 'aria-sort'));
  await pg.click('.tb-h-due .tb-th');
  const dues = await pg.$$eval('.tb-lin td.tb-c-due', els => els.map(e => e.textContent.trim()));
  log('ordem entrega (5 primeiros)', dues.slice(0, 5));
  await pg.screenshot({ path: path.join(OUT, 'tabela-ordenada.png') });

  // mudar lista pelo select
  const first = await pg.$eval('.tb-lin', tr => ({ tit: tr.querySelector('.tb-tit').textContent }));
  const info = await pg.evaluate(() => {
    const tr = document.querySelector('.tb-lin'); const sel = tr.querySelector('select');
    const title = tr.querySelector('.tb-tit').textContent;
    const card = [...window.__T.cards.values()].find(c => c.title === title);
    return { id: card.id, from: card.list_id, opts: [...sel.options].map(o => [o.value, o.textContent]) };
  });
  const dest = info.opts.find(o => o[0] !== info.from);
  await pg.locator('.tb-lin').first().locator('select').selectOption(dest[0]);
  await pg.waitForTimeout(200);
  const after = await pg.evaluate(id => window.__T.cards.get(id).list_id, info.id);
  log('mover lista:', first.tit, info.from.slice(-4), '->', after.slice(-4), after === dest[0] ? 'OK' : 'FALHOU', '(' + dest[1] + ')');

  // popover de etiquetas
  await pg.click('.tb-h-card .tb-th'); // volta ordem natural (3o clique limpa? cicla)
  await pg.locator('.tb-lin').first().locator('td.tb-c-labels .tb-cel').click();
  await pg.waitForSelector('.pop .etq-op');
  const antes = await pg.evaluate(id => [...window.__T.cards.get(id).labels], info.id);
  log('popover etiquetas aberto, itens:', await pg.locator('.pop .etq-op').count());
  await pg.screenshot({ path: path.join(OUT, 'tabela-pop-etiquetas.png') });
  await pg.keyboard.press('Escape');

  // agrupar por lista
  await pg.selectOption('.tb-agr select', 'list');
  await pg.waitForTimeout(200);
  log('grupos por lista:', await pg.$$eval('.tb-grp .tb-grp-in', els => els.map(e => e.textContent.trim())));
  await pg.screenshot({ path: path.join(OUT, 'tabela-agrupada-lista.png') });
  await pg.selectOption('.tb-agr select', 'member');
  log('grupos por membro:', await pg.$$eval('.tb-grp .tb-grp-in', els => els.map(e => e.textContent.trim())));
  await pg.selectOption('.tb-agr select', 'label');
  log('grupos por etiqueta:', await pg.$$eval('.tb-grp .tb-grp-in', els => els.map(e => e.textContent.trim())));
  await pg.selectOption('.tb-agr select', 'due');
  log('grupos por entrega:', await pg.$$eval('.tb-grp .tb-grp-in', els => els.map(e => e.textContent.trim())));
  await pg.selectOption('.tb-agr select', 'none');

  // etiquetas: marcar pelo popover
  await pg.locator('.tb-lin').nth(1).locator('td.tb-c-labels .tb-cel').click();
  await pg.waitForSelector('.pop .etq-op');
  const id2 = await pg.evaluate(() => { const t = document.querySelectorAll('.tb-lin')[1].querySelector('.tb-tit').textContent; return [...window.__T.cards.values()].find(c => c.title === t).id; });
  const l0 = await pg.evaluate(id => window.__T.cards.get(id).labels.length, id2);
  await pg.locator('.pop .etq-op input').first().click();
  await pg.waitForTimeout(200);
  const l1 = await pg.evaluate(id => window.__T.cards.get(id).labels.length, id2);
  log('etiquetas antes/depois:', l0, l1, l0 !== l1 ? 'OK' : 'FALHOU');
  await pg.keyboard.press('Escape');

  // membros
  await pg.locator('.tb-lin').nth(1).locator('td.tb-c-members .tb-cel').click();
  await pg.waitForSelector('.pop .op');
  const m0 = await pg.evaluate(id => window.__T.cards.get(id).members.length, id2);
  await pg.locator('.pop .op input').nth(3).click();
  await pg.waitForTimeout(200);
  const m1 = await pg.evaluate(id => window.__T.cards.get(id).members.length, id2);
  log('membros antes/depois:', m0, m1, m0 !== m1 ? 'OK' : 'FALHOU');
  await pg.screenshot({ path: path.join(OUT, 'tabela-pop-membros.png') });
  await pg.keyboard.press('Escape');

  // entrega
  await pg.locator('.tb-lin').nth(1).locator('td.tb-c-due .tb-cel').click();
  await pg.waitForSelector('.pop input[type=datetime-local]');
  await pg.fill('.pop input[type=datetime-local]', '2026-12-30T14:30');
  await pg.click('.pop .bt-pri');
  await pg.waitForTimeout(200);
  const due = await pg.evaluate(id => window.__T.cards.get(id).due_at, id2);
  log('entrega gravada:', due, new Date(due).toString().slice(0, 33));
  await pg.locator('.tb-lin').nth(1).locator('td.tb-c-due .tb-cel').click();
  await pg.waitForSelector('.pop input[type=checkbox]');
  await pg.locator('.pop input[type=checkbox]').click();
  await pg.waitForTimeout(200);
  log('concluido:', await pg.evaluate(id => window.__T.cards.get(id).due_done, id2));
  await pg.screenshot({ path: path.join(OUT, 'tabela-pop-entrega.png') });
  await pg.keyboard.press('Escape');

  // adicionar cartao
  const n0 = await pg.locator('.tb-lin').count();
  await pg.click('.tb-add-bt');
  await pg.fill('.tb-novo', 'Cartão de teste da tabela');
  await pg.press('.tb-novo', 'Enter');
  await pg.waitForTimeout(250);
  log('linhas antes/depois de adicionar:', n0, await pg.locator('.tb-lin').count());
  await pg.keyboard.press('Escape');

  // CSV
  const [dl] = await Promise.all([pg.waitForEvent('download'), pg.click('text=Exportar CSV')]);
  const fs = require('fs'); const p = path.join(OUT, 'export-teste.csv'); await dl.saveAs(p);
  const csvTxt = fs.readFileSync(p, 'utf8');
  log('csv:', dl.suggestedFilename(), 'linhas', csvTxt.trim().split('\r\n').length, '|', csvTxt.split('\r\n')[0]);
  await pg.close();

  // ---- campos personalizados (cria campos no projeto Marketing em memoria) ----
  const pf = await open('v=table&b=6b27d87203416e29afd58460&css=tabela.css');
  await pf.evaluate(async () => {
    const A = await import('../web/js/actions.js');
    const bid = '6b27d87203416e29afd58460';
    A.createField(bid, { name: 'Prioridade', type: 'list', options: [{ id: 'o1', text: 'Alta', color: 'red' }, { id: 'o2', text: 'Média', color: 'yellow' }, { id: 'o3', text: 'Baixa', color: 'green' }] });
    A.createField(bid, { name: 'Observação', type: 'text' });
    A.createField(bid, { name: 'Horas', type: 'number' });
    A.createField(bid, { name: 'Prazo interno', type: 'date' });
    A.createField(bid, { name: 'Aprovado', type: 'checkbox' });
  });
  await pf.waitForTimeout(400);
  log('colunas Marketing:', await pf.$$eval('.tb-tab th', els => els.map(e => e.textContent.trim())));
  const cid = await pf.evaluate(() => { const t = document.querySelector('.tb-lin .tb-tit').textContent; return [...window.__T.cards.values()].find(c => c.title === t).id; });
  const row = pf.locator('.tb-lin').first();
  await row.locator('td.tb-c-campo').nth(0).locator('select').selectOption('o1');
  await row.locator('td.tb-c-campo').nth(1).locator('input').fill('anotação x'); await row.locator('td.tb-c-campo').nth(1).locator('input').press('Enter');
  await row.locator('td.tb-c-campo').nth(2).locator('input').fill('7.5'); await row.locator('td.tb-c-campo').nth(2).locator('input').press('Enter');
  await row.locator('td.tb-c-campo').nth(3).locator('input').fill('2027-01-10');
  await row.locator('td.tb-c-campo').nth(4).locator('input').check();
  await pf.waitForTimeout(300);
  log('campos gravados:', JSON.stringify(await pf.evaluate(id => window.__T.cards.get(id).fields, cid)));
  await pf.screenshot({ path: path.join(OUT, 'tabela-campos.png') });
  await pf.close();

  // ---- visao geral ----
  const pt = await open('v=table&b=todos&css=tabela.css');
  log('geral linhas', await pt.locator('.tb-lin').count(), 'colunas', await pt.$$eval('.tb-tab th', els => els.map(e => e.textContent.trim())));
  await pt.screenshot({ path: path.join(OUT, 'tabela-geral.png') });
  await pt.selectOption('.tb-agr select', 'list');
  await pt.waitForTimeout(200);
  await pt.screenshot({ path: path.join(OUT, 'tabela-geral-agrupada.png') });
  log('geral sem botao adicionar:', await pt.locator('.tb-add').count() === 0);
  await pt.close();

  log('\nERROS DE CONSOLE:', errs.length ? '\n' + errs.join('\n') : 'nenhum');
  await br.close();
})().catch(e => { console.error('FALHA', e); process.exit(1); });
