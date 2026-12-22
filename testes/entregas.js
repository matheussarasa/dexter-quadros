// Entregas (modo local): mover para Feito anota quem e quando; pagina Entregas mostra numeros e graficos.
const { chromium } = require('../_npm/node_modules/playwright-core');
const base = process.argv[2] || 'http://localhost:8780/web/?local';
const ok = (n, v) => console.log((v ? 'OK  ' : 'ERRO') + ' ' + n);
(async () => {
  const b = await chromium.launch({ channel: 'chrome' });
  const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error' && !/404|favicon/.test(m.text())) errs.push(m.text()); });
  await p.goto(base); await p.evaluate(() => localStorage.clear()); await p.reload();
  await p.waitForSelector('.perfil-bt'); await p.click('.perfil-bt:has-text("Lucas")'); await p.waitForSelector('.proj');
  // Lucas leva um cartao dele no Officium para Feito, pelo menu Mover
  await p.goto(base + '#/b/6b12f8bf9bea226f3401404a/quadro'); await p.waitForSelector('.lista');
  ok('lista Feito com selo de concluidos', !!(await p.$('.lista:has-text("Feito") .lista-feito')));
  const card = await p.$('.lista:has-text("Falta para funcionar") .cartao >> nth=0');
  const id = await card.getAttribute('data-id');
  await card.click(); await p.waitForSelector('.modal');
  await p.click('.lateral button:has-text("Mover")'); await p.selectOption('.pop select >> nth=1', { label: 'Feito' }); await p.click('.pop button:has-text("Mover")');
  await p.waitForTimeout(400);
  const c = await p.evaluate(id => JSON.parse(localStorage.getItem('dq-local-db-v1')).cards.find(x => x.id === id), id);
  ok('done_by = lucas e done_at hoje', c.done_by === 'lucas' && c.done_at && c.done_at.slice(0, 10) === new Date().toISOString().slice(0, 10));
  ok('modal mostra "Concluído por Lucas"', /Concluído por Lucas/.test(await p.$eval('.modal', e => e.innerText)));
  await p.screenshot({ path: __dirname + '/saida/entregas-0-cartao.png' });
  await p.keyboard.press('Escape');
  // volta para Em andamento: desfaz
  await p.click(`.cartao[data-id="${id}"]`); await p.waitForSelector('.modal');
  await p.click('.lateral button:has-text("Mover")'); await p.selectOption('.pop select >> nth=1', { label: 'Em andamento' }); await p.click('.pop button:has-text("Mover")');
  await p.waitForTimeout(300);
  const c2 = await p.evaluate(id => JSON.parse(localStorage.getItem('dq-local-db-v1')).cards.find(x => x.id === id), id);
  ok('saiu do Feito: conclusao desfeita', !c2.done_at && !c2.done_by);
  await p.click('.lateral button:has-text("Mover")'); await p.selectOption('.pop select >> nth=1', { label: 'Feito' }); await p.click('.pop button:has-text("Mover")');
  await p.keyboard.press('Escape');
  // pagina Entregas
  await p.goto(base + '#/entregas'); await p.waitForSelector('.en-numeros'); await p.waitForTimeout(500);
  const titulo = await p.$eval('.pag-cab h1', e => e.textContent);
  const n = await p.$eval('.en-num b', e => e.textContent);
  ok('abre no desenvolvedor: ' + titulo + ' / entregas: ' + n, /Lucas/.test(titulo) && Number(n) >= 1);
  await p.hover('.en-g svg rect >> nth=-1'); await p.waitForTimeout(200);
  ok('dica ao passar o mouse', !!(await p.$('.en-tip')));
  await p.screenshot({ path: __dirname + '/saida/entregas-1-lucas.png' });
  await p.click('.en-p:has-text("Todos")'); await p.selectOption('.en-filtros select >> nth=1', '52'); await p.waitForTimeout(400);
  await p.screenshot({ path: __dirname + '/saida/entregas-2-todos.png', fullPage: true });
  ok('todos com 12 meses: ' + (await p.$eval('.en-num b', e => e.textContent)) + ' entregas', Number(await p.$eval('.en-num b', e => e.textContent)) >= 20);
  await p.click('.visoes button:has-text("Na fila")'); await p.waitForTimeout(200);
  await p.screenshot({ path: __dirname + '/saida/entregas-3-fila.png' });
  console.log('erros:', errs.join(' | ') || 'nenhum');
  await b.close();
})().catch(e => { console.error('FALHOU', e.message.split('\n')[0]); process.exit(1); });
