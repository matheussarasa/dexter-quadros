// Modo local: circulo de concluir em cartao sem data, em projeto com e sem a regra "concluido vai para o Feito".
const { chromium } = require('../_npm/node_modules/playwright-core');
const base = process.argv[2] || 'http://localhost:8780/web/?local';
const ok = (n, v) => { console.log((v ? 'OK  ' : 'ERRO') + ' ' + n); if (!v) process.exitCode = 1; };
(async () => {
  const b = await chromium.launch({ channel: 'chrome' });
  const p = await (await b.newContext({ viewport: { width: 1400, height: 860 } })).newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto(base); await p.evaluate(() => localStorage.clear()); await p.reload();
  await p.waitForSelector('.perfil-bt'); await p.click('.perfil-bt:has-text("Lucas")'); await p.waitForSelector('.proj');

  // dois projetos: o primeiro sem regra, o segundo com a regra; um cartao sem data em cada
  const ids = await p.evaluate(async () => {
    const A = await import('./js/actions.js'); const S = await import('./js/store.js');
    const bs = S.boardsOpen().filter(b => S.listsOf(b.id).some(l => S.isDoneList(l)) && S.listsOf(b.id).some(l => !S.isDoneList(l)));
    const [semRegra, comRegra] = bs;
    for (const a of S.automationsOf(semRegra.id)) A.del('automations', a.id);
    const feitoC = S.listsOf(comRegra.id).find(l => S.isDoneList(l));
    A.ins('automations', { id: A.uid(), board_id: comRegra.id, kind: 'rule', name: 'Concluído vai para o Feito', enabled: true, trigger: { type: 'card.due_done' }, actions: [{ type: 'move_to', list_id: feitoC.id, where: 'top' }], state: {}, pos: 1 });
    const aberta = id => S.listsOf(id).find(l => !S.isDoneList(l));
    const c1 = A.createCard(aberta(semRegra.id).id, 'Teste circulo sem regra', {}, { top: true });
    const c2 = A.createCard(aberta(comRegra.id).id, 'Teste circulo com regra', {}, { top: true });
    const c3 = A.createCard(aberta(semRegra.id).id, 'Teste circulo no cartao aberto', {}, { top: true });
    return { semRegra: semRegra.id, comRegra: comRegra.id, c1: c1.id, c2: c2.id, c3: c3.id };
  });
  const estado = id => p.evaluate(async id => { const S = await import('./js/store.js'); const c = S.T.cards.get(id); const l = S.T.lists.get(c.list_id);
    return { lista: l.name, feito: S.isDoneList(l), topo: S.cardsOfList(l.id)[0]?.id === id, done_by: c.done_by, due_done: !!c.due_done, due_at: c.due_at || null,
      moves: [...S.T.activity.values()].filter(a => a.card_id === id && a.type === 'card.move').length }; }, id);

  // 1) frente do cartao, projeto sem regra
  await p.goto(base + '#/b/' + ids.semRegra); await p.waitForSelector(`.cartao[data-id="${ids.c1}"]`);
  const cart = p.locator(`.cartao[data-id="${ids.c1}"]`), circ = cart.locator('.conc');
  ok('cartao sem data nao tem selo de data', (await cart.locator('.bdg-data').count()) === 0);
  ok('circulo escondido sem o mouse', (await circ.boundingBox()).width < 2);
  await cart.hover(); await p.waitForTimeout(250);
  ok('circulo aparece ao passar o mouse', (await circ.boundingBox()).width >= 14);
  await p.screenshot({ path: __dirname + '/saida/circulo-hover.png' });
  await circ.click(); await p.waitForTimeout(400);
  let e1 = await estado(ids.c1);
  ok('sem regra: foi para o topo do Feito (' + e1.lista + ')', e1.feito && e1.topo);
  ok('marcou concluido por lucas, sem criar data', e1.due_done && e1.done_by === 'lucas' && !e1.due_at);
  ok('cartao abriu? nao (clique so conclui)', !(await p.$('.modal')));
  ok('circulo verde no Feito', await p.locator(`.cartao[data-id="${ids.c1}"] .conc.on`).count() === 1);
  await p.locator(`.cartao[data-id="${ids.c1}"] .conc`).click(); await p.waitForTimeout(300);
  ok('no Feito, clicar de novo avisa e nao mexe', /Já está no Feito/.test(await p.locator('body').innerText()) && (await estado(ids.c1)).feito);

  // 2) projeto com a regra: move uma vez so
  await p.goto(base + '#/b/' + ids.comRegra); await p.waitForSelector(`.cartao[data-id="${ids.c2}"]`);
  await p.locator(`.cartao[data-id="${ids.c2}"]`).hover(); await p.waitForTimeout(250);
  await p.locator(`.cartao[data-id="${ids.c2}"] .conc`).click(); await p.waitForTimeout(500);
  const e2 = await estado(ids.c2);
  ok('com regra: foi para o topo do Feito', e2.feito && e2.topo);
  ok('com regra: uma mudanca de lista so (' + e2.moves + ')', e2.moves === 1);

  // 3) cartao aberto: circulo grande
  await p.goto(base + '#/c/' + ids.c3); await p.waitForSelector('.modal');
  ok('cartao aberto tem o circulo', await p.locator('.modal-cab .conc-g').count() === 1);
  await p.screenshot({ path: __dirname + '/saida/circulo-modal.png' });
  await p.locator('.modal-cab .conc-g').click(); await p.waitForTimeout(400);
  const e3 = await estado(ids.c3);
  ok('cartao aberto: concluiu e foi para o Feito', e3.feito && e3.due_done);
  ok('cartao aberto: circulo verde e "Concluído por"', await p.locator('.modal-cab .conc-g.on').count() === 1 && /Concluído por/.test(await p.locator('.modal-cab').innerText()));

  // 4) reabrir: tirado do Feito com a entrega marcada, o circulo desmarca
  await p.evaluate(async id => { const A = await import('./js/actions.js'); const S = await import('./js/store.js'); const c = S.T.cards.get(id);
    A.moveCard(id, S.listsOf(c.board_id).find(l => !S.isDoneList(l)).id, 0); }, ids.c3);
  await p.waitForTimeout(200);
  ok('fora do Feito continua verde (entrega marcada)', await p.locator('.modal-cab .conc-g.on').count() === 1);
  await p.locator('.modal-cab .conc-g').click(); await p.waitForTimeout(300);
  const e4 = await estado(ids.c3);
  ok('clicar reabre', !e4.due_done && !e4.done_by && await p.locator('.modal-cab .conc-g.on').count() === 0);
  await p.screenshot({ path: __dirname + '/saida/circulo-reaberto.png' });

  console.log('erros:', errs.join(' | ') || 'nenhum');
  if (errs.length) process.exitCode = 1;
  await b.close();
})().catch(e => { console.error('FALHOU', e.message.split('\n')[0]); process.exit(1); });
