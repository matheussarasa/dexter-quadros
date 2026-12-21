// Dois navegadores no banco de verdade: cria projeto temporario, cartao, comentario, anexo; confere que o outro ve; apaga tudo.
// Uso: node testes/tempo-real.js [base]
const { chromium } = require('../_npm/node_modules/playwright-core');
const base = process.argv[2] || 'http://localhost:8780/web/';
const ok = (n, v) => console.log((v ? 'OK  ' : 'ERRO') + ' ' + n);
(async () => {
  const br = await chromium.launch({ channel: 'chrome' });
  const mk = async (perfil) => {
    const p = await (await br.newContext({ viewport: { width: 1400, height: 860 } })).newPage();
    p.errs = []; p.on('pageerror', e => p.errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') p.errs.push(m.text()); });
    await p.goto(base); await p.waitForSelector('.perfil-bt', { timeout: 20000 });
    await p.click(`.perfil-bt:has-text("${perfil}")`); await p.waitForSelector('.proj', { timeout: 20000 });
    return p;
  };
  const A = await mk('Matheus'), B = await mk('Lucas');
  await A.waitForSelector('.estado.online', { timeout: 20000 }); await B.waitForSelector('.estado.online', { timeout: 20000 });
  ok('os dois conectados em tempo real', true);
  ok('projetos carregados do banco', (await A.$$('.side-rol a[href^="#/b/"]')).length >= 5);
  await A.click('.side-rol button:has-text("Novo projeto")'); await A.fill('.pop input.in', 'Teste tempo real (apagar)'); await A.click('.pop button:has-text("Criar projeto")');
  await A.waitForSelector('.lista');
  const t0 = Date.now();
  await B.waitForSelector('.side-rol a:has-text("Teste tempo real")', { timeout: 10000 });
  ok(`B viu o projeto novo em ${Date.now() - t0} ms`, true);
  const bid = A.url().split('#/b/')[1].split('/')[0];
  await B.goto(base + '#/b/' + bid); await B.waitForSelector('.lista');
  await A.click('.lista >> nth=0 >> .add-cartao'); await A.waitForTimeout(250); await A.keyboard.type('Cartao em tempo real'); await A.keyboard.press('Enter'); await A.keyboard.press('Escape');
  const t1 = Date.now();
  await B.waitForSelector('.cartao:has-text("Cartao em tempo real")', { timeout: 10000 });
  ok(`B viu o cartao em ${Date.now() - t1} ms`, true);
  await B.click('.cartao:has-text("Cartao em tempo real")'); await B.waitForSelector('.modal');
  await B.click('.modal .in:has-text("Escreva um comentário")'); await B.waitForTimeout(250);
  await B.keyboard.type('Pode olhar, @Mat'); await B.keyboard.press('Enter'); await B.keyboard.type('?'); await B.keyboard.press('Control+Enter');
  await B.click('.lateral button:has-text("Anexo")');
  await B.setInputFiles('.pop input[type=file]', { name: 'teste-anexo.txt', mimeType: 'text/plain', buffer: Buffer.from('anexo de teste do Dexter Quadros') });
  await B.waitForSelector('.anexo .nome:has-text("teste-anexo.txt")', { timeout: 15000 });
  const url = await B.$eval('.anexo .nome', a => a.href);
  ok('anexo gravado no storage do Supabase', /supabase\.co\/storage\/v1\/object\/public\/anexos\//.test(url));
  const t2 = Date.now();
  try { await A.waitForSelector('.cartao:has-text("Cartao em tempo real") .bdg[title="Comentários"]', { timeout: 10000 }); } catch (e) { console.log('diag A:', await A.evaluate(async () => { const m = await import('/web/js/store.js'); return JSON.stringify({ com: m.T.comments.size, url: location.hash, estado: document.querySelector('.estado')?.textContent, html: document.querySelector('.cartao')?.outerHTML.slice(0, 400) }); })); throw e; }
  ok(`A viu o comentario em ${Date.now() - t2} ms`, true);
  await A.waitForTimeout(800);
  const sino = await A.$eval('.sino', e => e.textContent.trim());
  ok('A recebeu notificacao (sino: ' + sino + ')', /\d/.test(sino));
  await B.click('.lateral button:has-text("Mover")'); await B.selectOption('.pop select >> nth=1', { label: 'Feito' }); await B.click('.pop button:has-text("Mover")');
  await A.waitForFunction(() => { const c = [...document.querySelectorAll('.cartao')].find(e => e.textContent.includes('Cartao em tempo real')); return c && c.closest('.lista').querySelector('.lh .nome').textContent.includes('Feito'); }, null, { timeout: 10000 });
  ok('A viu o cartao mudar para Feito', true);
  await A.screenshot({ path: __dirname + '/saida/tempo-real-A.png' }); await B.screenshot({ path: __dirname + '/saida/tempo-real-B.png' });
  await A.reload(); await A.waitForSelector('.cartao:has-text("Cartao em tempo real")', { timeout: 15000 }); ok('persistiu no banco depois de recarregar', true);
  await B.keyboard.press('Escape'); await B.keyboard.press('Escape');
  await A.click('button[title="Menu do projeto"]'); await A.click('.gaveta button:has-text("Excluir projeto")'); await A.click('.dlg button:has-text("Excluir de vez")');
  await B.waitForSelector('.side-rol a:has-text("Teste tempo real")', { state: 'detached', timeout: 10000 });
  ok('projeto de teste apagado e sumiu no B', true);
  await A.waitForTimeout(1500);
  console.log('erros A:', A.errs.join(' | ') || 'nenhum'); console.log('erros B:', B.errs.join(' | ') || 'nenhum');
  await br.close();
})().catch(e => { console.error('FALHOU', e.message.split('\n')[0]); process.exit(1); });
