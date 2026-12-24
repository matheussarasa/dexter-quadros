// Site no ar, so leitura: a pagina Entregas mostra o que cada um esta fazendo e a conta por projeto. Nao grava nada.
const { chromium } = require('../_npm/node_modules/playwright-core');
const base = process.argv[2] || 'https://matheussarasa.github.io/dexter-quadros/';
const ok = (n, v) => { console.log((v ? 'OK  ' : 'ERRO') + ' ' + n); if (!v) process.exitCode = 1; };
(async () => {
  const b = await chromium.launch({ channel: 'chrome' });
  const p = await (await b.newContext({ viewport: { width: 1440, height: 1700 } })).newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  for (let i = 0; i < 40 && !/localhost/.test(base); i++) {
    if ((await (await p.request.get(base + 'js/views/entregas.js?t=' + Date.now())).text()).includes('en-periodo') && (await (await p.request.get(base + 'css/entregas.css?t=' + Date.now())).text()).includes('en-periodo')) break;
    if (i === 39) { console.log('ERRO versao nova nao chegou'); process.exit(1); }
    await p.waitForTimeout(3000);
  }
  // estilo chegando depois do grafico (conexao lenta): as caixas tem que caber na tela mesmo assim
  await p.route('**/css/entregas.css*', async r => { await new Promise(f => setTimeout(f, 1200)); await r.continue(); });
  const fora = () => p.$$eval('.en .caixa', es => es.filter(e => e.getBoundingClientRect().right > innerWidth).map(e => e.querySelector('h2')?.innerText || 'lista').join(', '));
  await p.goto(base); await p.waitForSelector('.perfil-bt'); await p.click('.perfil-bt:has-text("Matheus")'); await p.waitForSelector('.proj');
  await p.goto(base + '#/entregas'); await p.waitForSelector('.en-mao'); await p.waitForTimeout(3500);
  console.log((await p.$$eval('.en-mao header', es => es.map(e => e.innerText.replace(/\n/g, ': ')))).join(' | '));
  const linhas = await p.$$eval('.en-proj tr', es => es.map(e => [...e.cells].map(c => c.innerText.trim()).join(' | '))); console.log(linhas.join('\n'));
  ok('4 pessoas e a conta por projeto', await p.locator('.en-mao').count() === 4 && linhas.length >= 7);
  let f = await fora(); ok('caixas dentro da tela' + (f && ', FORA: ' + f), !f);
  await p.screenshot({ path: __dirname + '/saida/entregas-online.png' });
  await p.click('.en-faz >> nth=0'); await p.waitForSelector('.modal'); await p.keyboard.press('Escape'); await p.waitForSelector('.modal', { state: 'detached' });
  ok('fechar o cartao volta para Entregas', /#\/entregas$/.test(p.url()));
  await p.setViewportSize({ width: 390, height: 844 }); await p.waitForTimeout(400);
  f = await fora(); ok('celular: caixas dentro da tela' + (f && ', FORA: ' + f), !f);
  await p.screenshot({ path: __dirname + '/saida/entregas-celular.png' });
  console.log('erros:', errs.join(' | ') || 'nenhum');
  await b.close();
})().catch(e => { console.error('FALHOU', e.message.split('\n')[0]); process.exit(1); });
