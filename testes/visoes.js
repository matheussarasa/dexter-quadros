// Prints de cada visao dentro do app (modo local). Uso: node testes/visoes.js [base] [prefixo]
const { chromium } = require('../_npm/node_modules/playwright-core');
const base = process.argv[2] || 'http://localhost:8780/web/?local';
const pre = process.argv[3] || 'vis';
(async () => {
  const b = await chromium.launch({ channel: 'chrome' });
  const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  const errs = [];
  p.on('pageerror', e => errs.push('pageerror: ' + e.message));
  p.on('console', m => { if (['error', 'warning'].includes(m.type()) && !/favicon/.test(m.text())) errs.push(m.type() + ': ' + m.text()); });
  await p.goto(base); await p.waitForSelector('.perfil-bt'); await p.click('.perfil-bt >> nth=0'); await p.waitForSelector('.proj');
  const mk = '6b27d87203416e29afd58460', of = '6b12f8bf9bea226f3401404a';
  const shots = [['/b/' + of + '/tabela', 'tabela'], ['/b/' + mk + '/agenda', 'agenda'], ['/b/' + mk + '/linha', 'linha'], ['/b/' + of + '/painel', 'painel'], ['/agenda', 'agenda-geral'], ['/tabela', 'tabela-geral'], ['/b/' + mk + '/quadro', 'quadro-mkt'], ['/equipe', 'equipe'], ['/', 'inicio']];
  for (const [h, n] of shots) { await p.goto(base + '#' + h); await p.waitForTimeout(900); await p.screenshot({ path: __dirname + '/saida/' + pre + '-' + n + '.png' }); }
  console.log('erros:', errs.length ? '\n  ' + [...new Set(errs)].join('\n  ') : 'nenhum');
  await b.close();
})().catch(e => { console.error('FALHOU', e); process.exit(1); });
