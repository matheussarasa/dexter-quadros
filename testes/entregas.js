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
  ok('abre na equipe toda: ' + titulo + ' / entregas: ' + n, /equipe/.test(titulo) && Number(n) >= 1);
  await p.setViewportSize({ width: 1440, height: 1900 });
  // conta refeita por fora, direto do banco local
  const conta = await p.evaluate(() => { const d = JSON.parse(localStorage.getItem('dq-local-db-v1'));
    const ls = Object.fromEntries(d.lists.map(l => [l.id, l])), bs = d.boards.filter(b => !b.closed && !b.is_template);
    const feito = c => c.due_done || /^(feito|conclu)/i.test(ls[c.list_id].name), info = c => /^Situa/.test(ls[c.list_id].name);
    const ab = d.cards.filter(c => bs.some(b => b.id === c.board_id) && !c.closed && !c.is_template && !ls[c.list_id].closed && !feito(c) && !info(c));
    const faz = ab.filter(c => ls[c.list_id].name === 'Em andamento');
    return { fazendo: faz.length, aFazer: ab.length - faz.length, semDono: faz.filter(c => !(c.members || []).length).length,
      pessoas: Object.fromEntries(d.profiles.map(p => [p.id, faz.filter(c => (c.members || []).includes(p.id)).length])),
      projetos: Object.fromEntries(bs.map(b => [b.id, [faz.filter(c => c.board_id === b.id).length, ab.filter(c => c.board_id === b.id).length - faz.filter(c => c.board_id === b.id).length]])) }; });
  const maos = await p.$$eval('.en-mao', es => Object.fromEntries(es.map(e => [e.dataset.p, [e.querySelectorAll('.en-faz').length, Number((e.querySelector('header .leg').innerText.match(/\d+/) || [0])[0])]])));
  ok('nas maos de cada um: ' + JSON.stringify(maos), Object.keys(conta.pessoas).every(k => maos[k][1] === conta.pessoas[k] && maos[k][0] === Math.min(4, conta.pessoas[k])));
  ok('sem responsavel em andamento: ' + conta.semDono, await p.locator('.en-semdono .en-faz').count() === conta.semDono);
  const proj = await p.$$eval('.en-proj tbody tr', es => Object.fromEntries(es.map(e => [e.dataset.b, [Number(e.cells[1].innerText), Number(e.cells[2].innerText)]])));
  ok('conta por projeto bate: ' + JSON.stringify(Object.values(proj)), Object.keys(conta.projetos).every(k => String(proj[k]) === String(conta.projetos[k])));
  const tot = await p.$$eval('.en-proj tfoot td', es => es.map(e => e.innerText));
  ok('total: ' + tot.join(' | '), Number(tot[1]) === conta.fazendo && Number(tot[2]) === conta.aFazer);
  await p.screenshot({ path: __dirname + '/saida/entregas-1-equipe.png' });
  // clicar no projeto filtra a pagina; clicar de novo volta
  await p.click('.en-proj tbody tr >> nth=0'); await p.waitForTimeout(200);
  const k0 = Object.keys(proj)[0];
  ok('clicar no projeto filtra', (await p.$eval('.visoes button:has-text("Fazendo")', e => e.innerText)) === `Fazendo (${conta.projetos[k0][0]})` && await p.locator('.en-proj tbody tr').count() === Object.keys(proj).length);
  await p.click('.en-proj tbody tr >> nth=0');
  // cartao da coluna abre
  await p.click('.en-p:has-text("Matheus")'); await p.click('.en-faz >> nth=0'); await p.waitForSelector('.modal'); await p.screenshot({ path: __dirname + '/saida/entregas-1b-cartao.png' });
  await p.keyboard.press('Escape'); await p.waitForSelector('.modal', { state: 'detached' });
  ok('fechou o cartao: volta para Entregas com o filtro', /Entregas de Matheus/.test(await p.$eval('.pag-cab h1', e => e.textContent)) && /#\/entregas$/.test(p.url()));
  await p.click('.en-p:has-text("Todos")');
  // "mais N a fazer" leva para a lista da pessoa
  const alvo = await p.$eval('.en-fila', e => [e.closest('.en-mao').dataset.p, e.innerText.match(/\d+/)[0]]);
  await p.click('.en-fila >> nth=0'); await p.waitForTimeout(700);
  ok('mais N a fazer: ' + alvo, (await p.$eval('.visoes button.on', e => e.innerText)) === `A fazer (${alvo[1]})` && await p.locator('.en-tab >> nth=-1').locator('tbody tr').count() === Number(alvo[1]));
  await p.click('.en-p:has-text("Lucas")'); await p.click('.visoes button:has-text("Concluídos")'); await p.waitForTimeout(300);
  ok('so o Lucas', await p.locator('.en-mao').count() === 1 && await p.locator('.en-mao .en-faz').count() === conta.pessoas.lucas);
  await p.hover('.en-g svg rect >> nth=-1'); await p.waitForTimeout(200);
  ok('dica ao passar o mouse', !!(await p.$('.en-tip')));
  await p.screenshot({ path: __dirname + '/saida/entregas-1-lucas.png' });
  await p.click('.en-p:has-text("Todos")'); await p.selectOption('.en-filtros select >> nth=1', '52'); await p.waitForTimeout(400);
  await p.screenshot({ path: __dirname + '/saida/entregas-2-todos.png', fullPage: true });
  ok('todos com 12 meses: ' + (await p.$eval('.en-num b', e => e.textContent)) + ' entregas', Number(await p.$eval('.en-num b', e => e.textContent)) >= 20);
  await p.click('.visoes button:has-text("A fazer")'); await p.waitForTimeout(200);
  await p.screenshot({ path: __dirname + '/saida/entregas-3-fila.png' });
  console.log('erros:', errs.join(' | ') || 'nenhum');
  await b.close();
})().catch(e => { console.error('FALHOU', e.message.split('\n')[0]); process.exit(1); });
