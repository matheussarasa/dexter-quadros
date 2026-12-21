// Confere o site publicado (GitHub Pages + banco): carrega, conecta em tempo real, mostra os projetos. Nao grava nada.
const { chromium } = require('../_npm/node_modules/playwright-core');
const base = process.argv[2] || 'https://matheussarasa.github.io/dexter-quadros/';
(async () => {
  const b = await chromium.launch({ channel: 'chrome' });
  const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  await p.goto(base + '?v=' + Date.now()); await p.waitForSelector('.perfil-bt', { timeout: 20000 });
  await p.click('.perfil-bt >> nth=0'); await p.waitForSelector('.estado.online', { timeout: 20000 });
  await p.waitForTimeout(800); await p.screenshot({ path: __dirname + '/saida/online-inicio.png' });
  const projs = await p.$$eval('.side-rol a[href^="#/b/"] .nome', e => e.map(x => x.textContent));
  await p.click('.side-rol a[href^="#/b/"] >> nth=0'); await p.waitForSelector('.lista'); await p.waitForTimeout(700);
  await p.screenshot({ path: __dirname + '/saida/online-officium.png' });
  console.log('projetos:', projs.join(' | '));
  console.log('cartoes no Officium:', (await p.$$('.cartao')).length, '| erros:', errs.join(' | ') || 'nenhum');
  await b.close();
})().catch(e => { console.error('FALHOU', e.message.split('\n')[0]); process.exit(1); });
