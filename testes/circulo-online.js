// Site no ar, so leitura: em cada projeto, o primeiro cartao fora do Feito mostra o circulo ao passar o mouse,
// e o cartao aberto tem o circulo grande. Nao clica em nada que grave.
const { chromium } = require('../_npm/node_modules/playwright-core');
const base = 'https://matheussarasa.github.io/dexter-quadros/';
const ok = (n, v) => { console.log((v ? 'OK  ' : 'ERRO') + ' ' + n); if (!v) process.exitCode = 1; };
(async () => {
  const b = await chromium.launch({ channel: 'chrome' });
  const p = await (await b.newContext({ viewport: { width: 1400, height: 860 } })).newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  // espera o GitHub Pages servir a versao nova
  for (let i = 0; i < 40; i++) {
    const t = await (await p.request.get(base + 'js/actions.js?t=' + Date.now())).text();
    if (t.includes('toggleConcluido')) break;
    if (i === 39) { console.log('ERRO versao nova nao chegou'); process.exit(1); }
    await p.waitForTimeout(6000);
  }
  await p.goto(base); await p.evaluate(() => localStorage.clear()); await p.reload();
  await p.waitForSelector('.perfil-bt'); await p.click('.perfil-bt:has-text("Matheus")'); await p.waitForSelector('.proj');
  const bs = await p.evaluate(async () => { const S = await import('./js/store.js');
    return S.boardsOpen().map(b => ({ id: b.id, nome: b.name, card: S.listsOf(b.id).filter(l => !S.isDoneList(l)).flatMap(l => S.cardsOfList(l.id)).find(c => !c.due_at && !c.closed)?.id })); });
  for (const x of bs) {
    if (!x.card) { console.log('--   ' + x.nome + ': sem cartao sem data para testar'); continue; }
    await p.goto(base + '#/b/' + x.id); await p.waitForSelector(`.cartao[data-id="${x.card}"]`);
    const cart = p.locator(`.cartao[data-id="${x.card}"]`); await cart.scrollIntoViewIfNeeded(); await cart.hover(); await p.waitForTimeout(250);
    ok(x.nome + ': circulo no cartao sem data', ((await cart.locator('.conc').boundingBox()) || { width: 0 }).width >= 14);
  }
  const x = bs.find(b => /Relator/.test(b.nome) && b.card) || bs.find(b => b.card);
  await p.goto(base + '#/b/' + x.id); await p.locator(`.cartao[data-id="${x.card}"]`).hover(); await p.waitForTimeout(250);
  await p.screenshot({ path: __dirname + '/saida/circulo-online.png' });
  await p.goto(base + '#/c/' + x.card); await p.waitForSelector('.modal');
  ok('cartao aberto tem o circulo (' + x.nome + ')', await p.locator('.modal-cab .conc-g').count() === 1);
  console.log('erros:', errs.join(' | ') || 'nenhum');
  await b.close();
})().catch(e => { console.error('FALHOU', e.message.split('\n')[0]); process.exit(1); });
