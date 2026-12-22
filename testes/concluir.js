// Modo local: regra "concluído vai para o Feito" e botão "Concluir" levam o cartão para a lista Feito.
const { chromium } = require('../_npm/node_modules/playwright-core');
const base = process.argv[2] || 'http://localhost:8780/web/?local';
const ok = (n, v) => console.log((v ? 'OK  ' : 'ERRO') + ' ' + n);
(async () => {
  const b = await chromium.launch({ channel: 'chrome' });
  const p = await (await b.newContext({ viewport: { width: 1400, height: 860 } })).newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto(base); await p.evaluate(() => localStorage.clear()); await p.reload();
  await p.waitForSelector('.perfil-bt'); await p.click('.perfil-bt:has-text("Lucas")'); await p.waitForSelector('.proj');
  const r = await p.evaluate(async () => {
    const A = await import('./js/actions.js'); const S = await import('./js/store.js');
    const BM = '6b12f8ef80cf4d5660678e83';
    const fl = S.listsOf(BM).find(l => S.isDoneList(l)); const andamento = S.listsOf(BM).find(l => /andamento/i.test(l.name));
    A.ins('automations', { id: A.uid(), board_id: BM, kind: 'rule', name: 'Concluído vai para o Feito', enabled: true, trigger: { type: 'card.due_done' }, actions: [{ type: 'move_to', list_id: fl.id, where: 'top' }], state: {}, pos: 1 });
    const botao = { id: A.uid(), board_id: BM, kind: 'card_button', name: 'Concluir', enabled: true, trigger: {}, actions: [{ type: 'due_done', value: true }, { type: 'move_to', list_id: fl.id, where: 'top' }], state: {}, pos: 2 };
    A.ins('automations', botao);
    const c1 = A.createCard(andamento.id, 'Teste: marcar concluído', { due_at: new Date(Date.now() + 864e5).toISOString() });
    A.updateCard(c1.id, { due_done: true });
    const c2 = A.createCard(andamento.id, 'Teste: botão Concluir');
    const M = await import('./js/automation.js'); await M.runCardButton(botao, c2.id);
    await new Promise(r => setTimeout(r, 300));
    const g = id => S.T.cards.get(id);
    return { c1: [S.T.lists.get(g(c1.id).list_id).name, g(c1.id).done_by], c2: [S.T.lists.get(g(c2.id).list_id).name, g(c2.id).done_by, g(c2.id).due_done], topo: S.cardsOfList(fl.id)[0].title, c2id: c2.id };
  });
  ok('marcar concluído leva ao Feito (quem: ' + r.c1[1] + ')', r.c1[0] === 'Feito' && r.c1[1] === 'lucas');
  ok('botão Concluir leva ao Feito e marca entrega', r.c2[0] === 'Feito' && r.c2[1] === 'lucas' && r.c2[2] === true);
  ok('entra no topo do Feito', /^Teste/.test(r.topo));
  await p.goto(base + '#/c/' + r.c2id); await p.waitForSelector('.modal'); await p.waitForTimeout(400);
  ok('botão "Concluir" aparece na lateral do cartão', !!(await p.$('.lateral button:has-text("Concluir")')));
  await p.screenshot({ path: __dirname + '/saida/concluir-botao.png' });
  console.log('erros:', errs.join(' | ') || 'nenhum');
  await b.close();
})().catch(e => { console.error('FALHOU', e.message.split('\n')[0]); process.exit(1); });
