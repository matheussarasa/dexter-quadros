const { chromium } = require('../_npm/node_modules/playwright-core');
const base = 'http://localhost:8772/testes/vista.html';
(async () => {
  const br = await chromium.launch({ channel: 'chrome' });
  const pg = await br.newPage({ viewport: { width: 1440, height: 900 } });
  const errs = [];
  pg.on('console', m => { if (['error', 'warning'].includes(m.type())) errs.push(m.type() + ': ' + m.text()); });
  pg.on('pageerror', e => errs.push('pageerror: ' + e.message));
  const open = async (b, name, full) => { await pg.goto(`${base}?v=dashboard&b=${b}&css=painel.css`); await pg.waitForSelector('.pn-kpi'); await pg.waitForTimeout(600); await pg.screenshot({ path: `testes/saida/${name}.png`, fullPage: false }); };
  await open('6b12f8bf9bea226f3401404a', 'painel-officium');
  console.log('kpis', await pg.$$eval('.pn-kpi', l => l.map(e => e.innerText.replace(/\n/g, ' '))));
  console.log('svgs', await pg.$$eval('.pn-svg', l => l.length), 'blocos', await pg.$$eval('.pn-bloco', l => l.length));
  // rolar para ver o resto
  await pg.evaluate(() => document.querySelector('.vista').scrollTo(0, 99999)); await pg.waitForTimeout(200);
  await pg.screenshot({ path: 'testes/saida/painel-officium-baixo.png' });
  // clicar numa barra de membro: aplica filtro e navega para o quadro
  await pg.evaluate(() => document.querySelector('.vista').scrollTo(0, 0));
  const hashAntes = await pg.evaluate(() => location.hash);
  const bar = await pg.$('.pn-bloco:nth-child(2) .pn-lin.clic');
  await bar.click(); await pg.waitForTimeout(300);
  console.log('hash apos clicar na barra de membro:', await pg.evaluate(() => location.hash), '(antes:', hashAntes + ')');
  await pg.evaluate(() => location.hash = '');
  // visao geral
  await open('todos', 'painel-todos');
  console.log('kpis geral', await pg.$$eval('.pn-kpi', l => l.map(e => e.innerText.replace(/\n/g, ' '))));
  await pg.evaluate(() => document.querySelector('.vista').scrollTo(0, 99999)); await pg.waitForTimeout(200);
  await pg.screenshot({ path: 'testes/saida/painel-todos-baixo.png' });
  // clicar numa barra de membro na visao geral: so filtra, fica na pagina
  await pg.evaluate(() => document.querySelector('.vista').scrollTo(0, 0));
  await pg.evaluate(() => { location.hash = '#/x'; });
  const h0 = await pg.evaluate(() => location.hash);
  await (await pg.$('.pn-bloco:nth-child(2) .pn-lin.clic')).click(); await pg.waitForTimeout(400);
  console.log('geral: hash antes/depois', h0, await pg.evaluate(() => location.hash), 'filtro banner:', !!(await pg.$('.pn-filtro')));
  console.log('kpis com filtro', await pg.$$eval('.pn-kpi', l => l.map(e => e.innerText.replace(/\n/g, ' '))));
  await pg.screenshot({ path: 'testes/saida/painel-todos-filtro.png' });
  await pg.click('.pn-filtro .bt'); await pg.waitForTimeout(300);
  console.log('apos limpar, banner:', !!(await pg.$('.pn-filtro')));
  // celula da tabela
  await pg.evaluate(() => document.querySelector('.vista').scrollTo(0, 99999));
  const cel = await pg.$('.pn-cel'); console.log('celula', await cel.innerText(), await cel.getAttribute('title'));
  await cel.click(); await pg.waitForTimeout(300); console.log('hash apos celula', await pg.evaluate(() => location.hash));
  console.log('ERROS', errs.filter(e => !/favicon|404/.test(e)).length ? errs : 'nenhum');
  await br.close();
})().catch(e => { console.error(e); process.exit(1); });
