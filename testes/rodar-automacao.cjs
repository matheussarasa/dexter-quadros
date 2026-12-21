// Roda testes/automacao.html no Chrome, confere o resultado, mexe no painel e tira os prints em testes/saida/.
// Uso (servidor na raiz do projeto: python -m http.server 8773):  node testes/rodar-automacao.cjs
const path = require('path');
const { chromium } = require(path.join(__dirname, '..', '_npm', 'node_modules', 'playwright-core'));
const URL = 'http://localhost:8773/testes/automacao.html';
const OUT = path.join(__dirname, 'saida');
require('fs').mkdirSync(OUT, { recursive: true });

(async () => {
  const browser = await chromium.launch({ channel: 'chrome' });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const erros = [];
  page.on('console', m => { const t = m.text(); if (m.type() === 'error' || m.type() === 'warning') erros.push(`[${m.type()}] ${t}`); else if (t.startsWith('[teste]')) console.log(t); });
  page.on('pageerror', e => erros.push('[pageerror] ' + e.message));
  page.on('response', r => { if (r.status() >= 400) erros.push(`[http ${r.status()}] ${r.url()}`); });
  await page.goto(URL);
  await page.waitForFunction(() => window.__FIM === true, null, { timeout: 30000 });
  await page.waitForSelector('.au-painel');
  const res = await page.evaluate(() => window.__RES);
  const falhas = res.filter(r => !r.ok);
  console.log(`\nTESTES DO MOTOR: ${res.length - falhas.length}/${res.length} ok`);
  falhas.forEach(f => console.log('  FALHOU:', f.nome, '|', f.det));

  const semAvisos = () => page.waitForFunction(() => !document.querySelector('.toast'), null, { timeout: 10000 });
  // ---------- interface ----------
  const ui = [];
  const uiCheck = (n, ok, d = '') => { ui.push(ok); console.log(`[ui] ${ok ? 'OK  ' : 'FALHOU'} ${n}${d ? ' | ' + d : ''}`); };
  const itens = () => page.locator('.au-painel .au-item').count();
  const auto = id => page.evaluate(i => JSON.parse(JSON.stringify(window.__T.automations.get(i) || null)), id);
  const doBoard = k => page.evaluate(([b, k]) => [...window.__T.automations.values()].filter(a => a.board_id === b && a.kind === k).length, ['6b12f8bf9bea226f3401404a', k]);

  await semAvisos(); await page.screenshot({ path: path.join(OUT, 'automacao-painel.png') });
  const nRegras = await itens();
  uiCheck('aba Regras lista as regras', nRegras >= 7, `itens=${nRegras}`);
  const abas = await page.locator('.au-aba').allInnerTexts();
  uiCheck('5 abas', abas.length === 5, abas.join(' | ').replace(/\n/g, ' '));

  // sugestões
  await page.click('text=Sugestões');
  await page.waitForSelector('.au-sug');
  await page.screenshot({ path: path.join(OUT, 'automacao-sugestoes.png') });
  const habil = page.locator('.au-sug button:not([disabled])');
  const nh = await habil.count();
  const textoSug = await habil.first().innerText();
  await habil.first().click();
  await page.waitForFunction(n => document.querySelectorAll('.au-painel .au-item').length === n + 1, nRegras);
  uiCheck('sugestão cria a regra com um clique', (await itens()) === nRegras + 1, `habilitadas=${nh} | ${textoSug.split('\n')[0]}`);
  await page.click('text=Sugestões');
  await page.waitForSelector('.au-sug');
  const desab = await page.locator('.au-sug button[disabled]').count();
  uiCheck('sugestão criada e a que já existia aparecem como "Já existe"', desab === 2, `desabilitadas=${desab}`);
  await page.keyboard.press('Escape');

  // interruptor
  const primeiro = page.locator('.au-painel .au-item').first();
  const nome1 = await primeiro.locator('.au-nome').innerText();
  const id1 = await page.evaluate(n => [...window.__T.automations.values()].find(a => a.name === n).id, nome1);
  const antes = (await auto(id1)).enabled;
  await primeiro.locator('.au-sw').click();
  await page.waitForTimeout(150);
  uiCheck('interruptor desliga e liga', (await auto(id1)).enabled === !antes);
  await primeiro.locator('.au-sw').click();
  await page.waitForTimeout(150);
  uiCheck('interruptor volta', (await auto(id1)).enabled === antes);

  // excluir (com confirmação)
  const ultimo = page.locator('.au-painel .au-item').last();
  await ultimo.locator('button[title="Excluir"]').click();
  await page.waitForSelector('.dlg');
  await page.screenshot({ path: path.join(OUT, 'automacao-excluir.png') });
  await page.click('.dlg .bt-perigo');
  await page.waitForFunction(n => document.querySelectorAll('.au-painel .au-item').length === n - 1, nRegras + 1);
  uiCheck('excluir pede confirmação e remove', (await itens()) === nRegras);

  // nova regra pelo editor
  await page.click('.au-intro >> text=Nova regra');
  await page.waitForSelector('.au-tit');
  await page.locator('.au-sec').nth(0).locator('input').fill('Lucas entrou: avisar');
  await page.locator('.au-sec').nth(1).locator('select').first().selectOption('card.member_add');
  await page.locator('.au-sec').nth(1).locator('select').nth(1).selectOption('lucas');
  // ação 1 padrão = mover para uma lista; troca para comentar
  await page.locator('.au-acao select').first().selectOption('comment');
  await page.locator('.au-acao textarea').fill('Bem-vindo ao cartão');
  // segunda ação: adicionar etiqueta
  await page.click('text=Adicionar ação');
  await page.waitForSelector('.pop .menu');
  await page.click('.pop .menu >> text=Adicionar etiqueta');
  await semAvisos(); await page.screenshot({ path: path.join(OUT, 'automacao-editor.png') });
  const resumo = await page.locator('.au-resumo').innerText();
  uiCheck('resumo do editor em português', /Quando Lucas for adicionado a um cartão: comentar "Bem-vindo ao cartão" e adicionar a etiqueta/.test(resumo), resumo.replace(/\n/g, ' '));
  await page.click('.au-rodape >> text=Salvar');
  await page.waitForSelector('.au-lista');
  const criada = await page.evaluate(() => [...window.__T.automations.values()].find(a => a.name === 'Lucas entrou: avisar'));
  uiCheck('salvar grava a automação no banco local', !!criada && criada.kind === 'rule' && criada.trigger.member === 'lucas' && criada.actions.length === 2 && criada.enabled === true, criada ? JSON.stringify(criada.trigger) : '');

  // validação: salvar sem ação
  await page.click('.au-intro >> text=Nova regra');
  await page.waitForSelector('.au-tit');
  await page.locator('.au-acao-h button.ib').click();
  await page.click('.au-rodape >> text=Salvar');
  await page.waitForSelector('.toast-erro');
  uiCheck('salvar sem ação mostra erro', (await page.locator('.toast-erro').innerText()).includes('ao menos uma ação'));
  await page.click('.au-voltar');

  // editar existente
  await page.locator('.au-painel .au-item').filter({ hasText: 'Lucas entrou: avisar' }).locator('button[title="Editar"]').click();
  await page.waitForSelector('.au-tit');
  uiCheck('editar abre com os dados', (await page.locator('.au-sec').nth(0).locator('input').inputValue()) === 'Lucas entrou: avisar');
  await page.locator('.au-sec').nth(0).locator('input').fill('Lucas entrou: avisar (editado)');
  await page.click('.au-rodape >> text=Salvar');
  await page.waitForSelector('.au-lista');
  uiCheck('editar grava a mudança', !!(await page.evaluate(() => [...window.__T.automations.values()].find(a => a.name === 'Lucas entrou: avisar (editado)'))));

  // outras abas
  const abasEl = page.locator('.au-aba');
  await abasEl.nth(1).click(); await page.waitForTimeout(100);
  uiCheck('aba Botões do cartão lista os botões', (await itens()) === (await doBoard('card_button')), `itens=${await itens()}`);
  await semAvisos(); await page.screenshot({ path: path.join(OUT, 'automacao-botoes-cartao.png') });
  await abasEl.nth(2).click(); await page.waitForTimeout(100);
  const rodar = page.locator('.au-painel .au-item').first().locator('text=Rodar agora');
  uiCheck('botões do projeto têm "Rodar agora"', await rodar.count() === 1);
  await abasEl.nth(3).click(); await page.waitForTimeout(100);
  const antesCards = await page.evaluate(() => window.__T.cards.size);
  await page.locator('.au-painel .au-item').filter({ hasText: 'Revisão semanal' }).locator('text=Rodar agora').click();
  await page.waitForTimeout(200);
  const depoisCards = await page.evaluate(() => window.__T.cards.size);
  uiCheck('"Rodar agora" no agendado cria o cartão', depoisCards === antesCards + 1, `cartões ${antesCards} -> ${depoisCards}`);
  await semAvisos(); await page.screenshot({ path: path.join(OUT, 'automacao-agendados.png') });
  // novo agendado pelo editor
  await page.click('.au-intro >> text=Novo agendado');
  await page.waitForSelector('.au-tit');
  await page.locator('.au-sec').nth(0).locator('input').fill('Faxina do mês');
  await page.locator('.au-sec').nth(1).locator('select').first().selectOption('month');
  await page.locator('.au-acao input[placeholder^="Ex.: Revis"]').fill('Faxina de {data}');
  await semAvisos(); await page.screenshot({ path: path.join(OUT, 'automacao-editor-agendado.png') });
  await page.click('.au-rodape >> text=Salvar');
  await page.waitForSelector('.au-lista');
  const ag = await page.evaluate(() => [...window.__T.automations.values()].find(a => a.name === 'Faxina do mês'));
  uiCheck('novo agendado nasce com last_run no horário atual (não dispara retroativo)', !!ag && ag.kind === 'schedule' && !!ag.last_run && ag.trigger.every === 'month', ag ? ag.last_run : '');
  await abasEl.nth(4).click(); await page.waitForTimeout(100);
  await semAvisos(); await page.screenshot({ path: path.join(OUT, 'automacao-datas.png') });
  await abasEl.nth(0).click(); await page.waitForTimeout(100);
  await semAvisos(); await page.screenshot({ path: path.join(OUT, 'automacao-painel-final.png') });

  console.log(`\nINTERFACE: ${ui.filter(Boolean).length}/${ui.length} ok`);
  const relevantes = erros.filter(e => !/favicon/i.test(e));
  console.log('Erros/avisos no console:', relevantes.length ? '\n  ' + relevantes.join('\n  ') : 'nenhum');
  await browser.close();
  process.exit(falhas.length || ui.some(x => !x) ? 1 : 0);
})().catch(e => { console.error('ERRO NO RUNNER', e); process.exit(2); });
