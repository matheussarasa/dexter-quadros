// Importar um quadro de outro organizador pela tela (modo local): pessoa ligada pelo nome completo, e nenhum nome de terceiro no menu.
const { chromium } = require('../_npm/node_modules/playwright-core');
const base = process.argv[2] || 'http://localhost:8780/web/?local';
const ok = (n, v) => { console.log((v ? 'OK  ' : 'ERRO') + ' ' + n); if (!v) process.exitCode = 1; };
const id = n => '6b27d872' + String(n).padStart(16, '0');
(async () => {
  const b = await chromium.launch({ channel: 'chrome' });
  const p = await (await b.newContext({ viewport: { width: 1300, height: 900 } })).newPage();
  p.setDefaultTimeout(8000); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto(base); await p.evaluate(() => localStorage.clear()); await p.reload();
  await p.waitForSelector('.perfil-bt'); await p.click('.perfil-bt:has-text("Matheus")'); await p.waitForSelector('.proj');
  const pessoa = await p.evaluate(async () => (await import('./js/store.js')).profile('lucas').full_name);
  const quadro = { id: id(1), name: 'Quadro de fora', prefs: { background: 'green' }, lists: [{ id: id(2), name: 'A fazer', pos: 1 }], labels: [], members: [{ id: 'm9', fullName: pessoa }],
    cards: [{ id: id(3), idList: id(2), name: 'Veio de fora', idMembers: ['m9'], idLabels: [], pos: 1, idShort: 1 }], checklists: [], customFields: [],
    actions: [{ id: id(4), type: 'commentCard', date: '2026-12-01T12:00:00.000Z', idMemberCreator: 'm9', memberCreator: { id: 'm9', fullName: pessoa }, data: { text: 'oi', card: { id: id(3), name: 'Veio de fora' } } }] };
  await p.click('button:has-text("Criar")'); const menu1 = await p.$eval('.pop', e => e.innerText);
  await p.click('.pop b:text-is("Projeto")'); await p.waitForSelector('.pop input[type=file]', { state: 'attached' });
  const menu2 = await p.$eval('.pop', e => e.innerText);
  ok('menu fala em outro organizador, sem marca', /outro organizador/.test(menu1) && /outro organizador/i.test(menu2) && !/trel/i.test(menu1 + menu2));
  await p.screenshot({ path: __dirname + '/saida/importar.png' });
  await p.setInputFiles('.pop input[type=file]', { name: 'q.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(quadro)) });
  await p.waitForFunction(i => (JSON.parse(localStorage.getItem('dq-local-db-v1') || '{}').boards || []).some(x => x.id === i), id(1));
  const r = await p.evaluate(i => { const d = JSON.parse(localStorage.getItem('dq-local-db-v1')); return { m: d.cards.find(c => c.id === i[2])?.members, c: d.comments.find(c => c.card_id === i[2]) }; }, [0, 0, id(3)]);
  ok('cartao com o responsavel certo', String(r.m) === 'lucas'); ok('comentario de quem escreveu: ' + JSON.stringify(r.c && (r.c.author || r.c.profile_id || r.c.actor)), !!r.c && JSON.stringify(r.c).includes('"lucas"'));
  console.log('erros:', errs.join(' | ') || 'nenhum'); await b.close();
})().catch(e => { console.error('FALHOU', e.message.split('\n')[0]); process.exit(1); });
