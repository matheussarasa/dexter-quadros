// Teste de fumaca: abre o site (modo local), escolhe perfil, abre quadro, cartao, arrasta, cria, comenta.
// Uso: node testes/smoke.js [url-base] [prefixo]
const { chromium } = require('../_npm/node_modules/playwright-core');
const base = process.argv[2] || 'http://localhost:8780/web/?local';
const pre = process.argv[3] || 'smoke';
const out = __dirname + '/saida/';
(async () => {
  const b = await chromium.launch({ channel: 'chrome' });
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
  const p = await ctx.newPage();
  const errs = [];
  p.on('pageerror', e => errs.push('pageerror: ' + e.message));
  p.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') errs.push(m.type() + ': ' + m.text()); });
  await p.goto(base);
  await p.waitForSelector('.perfil-bt', { timeout: 15000 });
  await p.screenshot({ path: out + pre + '-1-entrada.png' });
  await p.click('.perfil-bt >> nth=0');
  await p.waitForSelector('.proj');
  await p.waitForTimeout(400);
  await p.screenshot({ path: out + pre + '-2-inicio.png' });
  // abre o primeiro projeto pelo menu lateral
  await p.click('.side-rol a[href^="#/b/"] >> nth=0');
  await p.waitForSelector('.lista');
  await p.waitForTimeout(500);
  await p.screenshot({ path: out + pre + '-3-quadro.png' });
  const listas = await p.$$eval('.lista .lh .nome', els => els.map(e => e.textContent.trim()));
  console.log('listas:', listas.join(' | '));
  // arrasta o primeiro cartao da lista 2 para a lista 3
  const src = await p.$('.lista >> nth=1 >> .cartao >> nth=0');
  const dst = await p.$('.lista >> nth=2 >> .cartoes');
  const id = await src.getAttribute('data-id');
  const sb = await src.boundingBox(), db = await dst.boundingBox();
  await p.mouse.move(sb.x + 40, sb.y + 15); await p.mouse.down();
  for (let i = 1; i <= 12; i++) { await p.mouse.move(sb.x + 40 + (db.x - sb.x) * i / 12, sb.y + 15 + (db.y + 20 - sb.y) * i / 12); await p.waitForTimeout(25); }
  await p.mouse.up(); await p.waitForTimeout(600);
  const moved = await p.evaluate(id => { const e = document.querySelector(`.cartao[data-id="${id}"]`); return e && e.closest('.lista').querySelector('.lh .nome').textContent.trim(); }, id);
  console.log('arrastou cartao para:', moved);
  // cria cartao na primeira lista
  await p.click('.lista >> nth=0 >> .add-cartao'); await p.waitForTimeout(250);
  await p.keyboard.type('Cartao de teste automatico');
  await p.keyboard.press('Enter'); await p.keyboard.press('Escape');
  await p.waitForTimeout(300);
  const criado = await p.$('.cartao:has-text("Cartao de teste automatico")');
  console.log('criou cartao:', !!criado);
  await criado.click();
  await p.waitForSelector('.modal');
  await p.waitForTimeout(300);
  // checklist
  await p.click('.lateral button:has-text("Checklist")');
  await p.click('.pop button:has-text("Adicionar")');
  await p.click('.modal button:has-text("Adicionar um item")'); await p.waitForTimeout(250);
  await p.keyboard.type('Primeiro item'); await p.keyboard.press('Enter');
  await p.keyboard.type('Segundo item'); await p.keyboard.press('Enter'); await p.keyboard.press('Escape');
  await p.click('.item input[type=checkbox] >> nth=0');
  // etiqueta e membro
  await p.click('.lateral button:has-text("Etiquetas")');
  await p.click('.pop .etq-op input >> nth=0'); await p.keyboard.press('Escape');
  await p.click('.lateral button:has-text("Membros")');
  await p.click('.pop .menu button >> nth=3'); await p.keyboard.press('Escape');
  // comentario com mencao
  await p.click('.modal .in:has-text("Escreva um comentário")'); await p.waitForTimeout(250);
  await p.keyboard.type('Oi @Luc'); await p.keyboard.press('Enter');
  await p.keyboard.type('confere isso'); await p.keyboard.press('Control+Enter');
  // datas
  await p.click('.lateral button:has-text("Datas")');
  await p.click('.pop button:has-text("Salvar")');
  await p.waitForTimeout(400);
  await p.screenshot({ path: out + pre + '-4-cartao.png' });
  const txt = await p.$eval('.modal', e => e.innerText);
  console.log('mencao ok:', /@Lucas/.test(txt), '| checklist 50%:', /50%/.test(txt));
  await p.keyboard.press('Escape'); await p.waitForTimeout(300);
  await p.screenshot({ path: out + pre + '-5-quadro-depois.png' });
  // filtro
  await p.keyboard.press('f'); await p.waitForTimeout(200);
  await p.screenshot({ path: out + pre + '-6-filtro.png' });
  await p.keyboard.press('Escape');
  // paginas gerais
  for (const [h, n] of [['#/meus', '7-meus'], ['#/equipe', '8-equipe']]) { await p.goto(base + h); await p.waitForTimeout(600); await p.screenshot({ path: out + pre + '-' + n + '.png' }); }
  // persistencia: recarrega e confere o cartao criado
  await p.goto(base + '#/'); await p.reload(); await p.waitForSelector('.proj');
  const persist = await p.evaluate(() => JSON.parse(localStorage.getItem('dq-local-db-v1')).cards.some(c => c.title === 'Cartao de teste automatico'));
  console.log('persistiu:', persist);
  console.log('erros:', errs.length ? '\n  ' + errs.join('\n  ') : 'nenhum');
  await b.close();
})().catch(e => { console.error('FALHOU', e); process.exit(1); });
