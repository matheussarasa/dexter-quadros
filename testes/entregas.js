// Entregas (modo local): mover para Feito anota quem e quando; a pagina Entregas por dia, semana, mes e periodo,
// com os numeros conferidos por uma conta feita por fora, direto do banco local. Grava cartoes de teste: so roda com ?local.
// Uso: python -m http.server 8780 na raiz do projeto; node testes/entregas.js [url com ?local]
const fs = require('fs');
const { chromium } = require('../_npm/node_modules/playwright-core');
const base = process.argv[2] || 'http://localhost:8780/web/?local';
if (!/[?&]local\b/.test(base)) { console.error('FALHOU este teste grava cartoes: so roda com ?local na URL'); process.exit(1); }
const ok = (n, v) => { console.log((v ? 'OK  ' : 'ERRO') + ' ' + n); if (!v) process.exitCode = 1; };
const FUSO = 'America/Sao_Paulo';
const AGORA = '2026-12-23T15:00:00-03:00'; // quarta-feira
const OFFICIUM = '6b12f8bf9bea226f3401404a';
const DB = 'dq-local-db-v1';
const saida = n => __dirname + '/saida/' + n;
const igual = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// datas em texto aaaa-mm-dd, so para o lado de fora da pagina
const mais = (d, n) => new Date(Date.parse(d + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10);
const segunda = d => mais(d, -((new Date(d + 'T12:00:00Z').getUTCDay() + 6) % 7));
const mesMais = (d, n) => { const x = new Date(Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1 + n, 1, 12)); return x.toISOString().slice(0, 10); };
const faixa = (v, d) => v === 'dia' ? [d, d] : v === 'mes' ? [mesMais(d, 0), mais(mesMais(d, 1), -1)] : [segunda(d), mais(segunda(d), 6)];

// cartoes de teste nas viradas: [id, quem, concluido em, prazo]
const FEITOS = [
  ['t-2330', ['gregor'], '2026-12-15T23:30:00-03:00'],
  ['t-hoje', ['lucas'], '2026-12-23T10:00:00-03:00'],
  ['t-dois', ['vinicius', 'lucas'], '2026-12-21T00:00:00-03:00'],
  ['t-domingo', ['gregor'], '2026-12-20T23:59:00-03:00'],
  ['t-fim-nov', ['matheus'], '2026-11-30T23:30:00-03:00'],
  ['t-ini-dez', ['matheus'], '2026-12-01T00:00:00-03:00'],
  ['t-fim-ano', ['vinicius'], '2026-12-31T23:30:00-03:00'],
  ['t-ano-novo', ['gregor'], '2027-01-01T00:10:00-03:00'],
  ['t-sem-dono', [], '2026-12-22T09:00:00-03:00'],
];
const ABERTOS = [
  ['a-hoje', ['lucas'], '2026-12-23T23:00:00-03:00'],
  ['a-atrasado', ['matheus'], '2026-12-22T09:00:00-03:00'],
  ['a-semana-que-vem', ['vinicius', 'matheus'], '2026-12-28T09:00:00-03:00'],
  ['a-janeiro', ['gregor'], '2027-01-05T09:00:00-03:00'],
  ['a-sem-dono', [], '2026-12-24T09:00:00-03:00'],
];

(async () => {
  const b = await chromium.launch({ channel: 'chrome' });
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, timezoneId: FUSO, locale: 'pt-BR', acceptDownloads: true });
  let aoBanco = 0; await ctx.route(/supabase\.(co|in)/, r => { aoBanco++; return r.abort(); });
  await ctx.clock.setFixedTime(new Date(AGORA));
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error' && !/404|favicon/.test(m.text())) errs.push(m.text()); });
  const banco = () => p.evaluate(k => JSON.parse(localStorage.getItem(k)), DB);
  await p.goto(base); await p.evaluate(() => localStorage.clear()); await p.reload();
  await p.waitForSelector('.perfil-bt'); await p.click('.perfil-bt:has-text("Lucas")'); await p.waitForSelector('.proj');

  // ---------- mover para Feito ----------
  await p.goto(base + '#/b/' + OFFICIUM + '/quadro'); await p.waitForSelector('.lista');
  ok('lista Feito com selo de concluidos', !!(await p.$('.lista:has-text("Feito") .lista-feito')));
  const card = await p.$('.lista:has-text("Falta para funcionar") .cartao >> nth=0');
  const id = await card.getAttribute('data-id');
  await card.click(); await p.waitForSelector('.modal');
  const mover = async lista => { await p.click('.lateral button:has-text("Mover")'); await p.selectOption('.pop select >> nth=1', { label: lista }); await p.click('.pop button:has-text("Mover")'); await p.waitForTimeout(400); };
  await mover('Feito');
  const c = (await banco()).cards.find(x => x.id === id);
  ok('done_by = lucas e done_at hoje', c.done_by === 'lucas' && !!c.done_at && c.done_at.startsWith('2026-12-23T18'));
  ok('modal mostra "Concluído por Lucas"', /Concluído por Lucas/.test(await p.$eval('.modal', e => e.innerText)));
  await p.screenshot({ path: saida('entregas-0-cartao.png') });
  await p.keyboard.press('Escape');
  await p.click(`.cartao[data-id="${id}"]`); await p.waitForSelector('.modal');
  await mover('Em andamento');
  const c2 = (await banco()).cards.find(x => x.id === id);
  ok('saiu do Feito: conclusao desfeita', !c2.done_at && !c2.done_by);
  await mover('Feito');
  await p.keyboard.press('Escape');

  // ---------- cartoes de teste nas viradas de dia, semana, mes e ano (so no banco local deste navegador de teste) ----------
  await p.evaluate(({ k, FEITOS, ABERTOS, board }) => {
    const d = JSON.parse(localStorage.getItem(k));
    const lista = n => d.lists.find(l => l.board_id === board && !l.closed && l.name === n).id;
    const novo = (id, members, list_id, x) => d.cards.push({ id, board_id: board, list_id, title: 'TESTE ' + id, members, labels: [], watchers: [], fields: {}, pos: 9000, closed: false, is_template: false, due_done: false, due_at: null, done_at: null, done_by: null, created_at: '2026-11-20T12:00:00.000Z', updated_at: '2026-11-20T12:00:00.000Z', ...x });
    for (const [id, m, quando] of FEITOS) novo(id, m, lista('Feito'), { done_at: new Date(quando).toISOString() });
    for (const [id, m, prazo] of ABERTOS) novo(id, m, lista('Melhorias'), { due_at: new Date(prazo).toISOString() });
    localStorage.setItem(k, JSON.stringify(d));
  }, { k: DB, FEITOS, ABERTOS, board: OFFICIUM });

  // ---------- conta feita por fora: le o banco local e separa pelo dia em Sao Paulo, sem usar o codigo da pagina ----------
  const conta = async (v, d, quem = '') => {
    const [de, ate] = v === 'faixa' ? d : faixa(v, d);
    return p.evaluate(({ k, de, ate, quem, fuso }) => {
      const db = JSON.parse(localStorage.getItem(k));
      const dia = iso => new Intl.DateTimeFormat('sv-SE', { timeZone: fuso }).format(new Date(iso));
      const ls = Object.fromEntries(db.lists.map(l => [l.id, l]));
      const bs = new Set(db.boards.filter(b => !b.closed && !b.is_template).map(b => b.id));
      const nome = c => ls[c.list_id].name.trim();
      const feito = c => !!c.due_done || ls[c.list_id].is_done === true || (ls[c.list_id].is_done == null && /^(feito|conclu|done|entregue|finalizad)/i.test(nome(c)));
      const tarefas = db.cards.filter(c => bs.has(c.board_id) && !c.is_template && !/^situa/i.test(nome(c)));
      const dentro = iso => !!iso && dia(iso) >= de && dia(iso) <= ate;
      const tem = c => !quem || (c.members || []).includes(quem);
      const todas = tarefas.filter(c => feito(c) && dentro(c.done_at));
      const abertos = tarefas.filter(c => !c.closed && !ls[c.list_id].closed && !feito(c));
      const por = cs => Object.fromEntries(db.profiles.map(x => [x.id, cs.filter(c => (c.members || []).includes(x.id)).length]));
      const meus = abertos.filter(tem);
      return { total: todas.filter(tem).length, ids: todas.filter(tem).map(c => c.id).sort(), pessoas: por(todas), vencem: por(abertos.filter(c => dentro(c.due_at))),
        atrasados: meus.filter(c => c.due_at && new Date(c.due_at) < new Date()).length, semPrazo: meus.filter(c => !c.due_at).length };
    }, { k: DB, de, ate, quem, fuso: FUSO });
  };

  const num = () => p.$eval('.en-num b', e => Number(e.textContent));
  const rot = () => p.$eval('.en-quando', e => e.textContent);
  const titulo = () => p.$eval('.pag-cab h1', e => e.textContent);
  const visao = () => p.$eval('.en-periodo [aria-pressed="true"]', e => e.dataset.v);
  const temHoje = async () => !!(await p.$('.en-hoje'));
  const hash = () => decodeURIComponent(new URL(p.url()).hash);
  const idsDaLista = () => p.$$eval('.en-lista tbody tr', es => es.map(e => e.dataset.id).sort());
  const colunas = sel => p.$$eval(sel + ' .en-col', es => Object.fromEntries(es.map(e => [e.dataset.p, Number(e.querySelector('b').textContent)])));
  const barras = () => p.$$eval('.en-h-col', es => es.map(e => ({ d: e.dataset.d, total: Number(e.querySelector('b').textContent), on: e.getAttribute('aria-pressed') === 'true', nome: e.getAttribute('aria-label') })));
  const clicar = async sel => { await p.click(sel); await p.waitForTimeout(200); };
  const abrir = async q => { await p.goto('about:blank'); await p.goto(base + '#/entregas' + q); await p.waitForSelector('.en-numeros'); await p.waitForTimeout(400); };

  // tudo o que depende do intervalo, comparado de uma vez com a conta de fora
  async function confere(nome, v, d, quem = '') {
    const x = await conta(v, d, quem);
    const tela = { num: await num(), lista: await idsDaLista(), feitas: await colunas('.en-feitas'), vencem: await colunas('.en-afazer'),
      projetos: Number(await p.$eval('.en-proj tfoot tr', e => e.cells[e.cells.length - 2].innerText)),
      atrasados: Number(await p.$eval('.en-atrasados b', e => e.textContent)), semPrazo: Number(await p.$eval('.en-semprazo b', e => e.textContent)) };
    const erros = [];
    if (tela.num !== x.total) erros.push(`numero ${tela.num} != ${x.total}`);
    if (tela.projetos !== x.total && !(await p.$eval('.en-sel-proj', e => e.value))) erros.push(`total por projeto ${tela.projetos} != ${x.total}`);
    if (!igual(tela.lista, x.ids)) erros.push(`lista ${tela.lista.length} != ${x.ids.length}`);
    if (!igual(tela.feitas, x.pessoas)) erros.push('concluidas por pessoa ' + JSON.stringify(tela.feitas) + ' != ' + JSON.stringify(x.pessoas));
    if (!igual(tela.vencem, x.vencem)) erros.push('a concluir ' + JSON.stringify(tela.vencem) + ' != ' + JSON.stringify(x.vencem));
    if (tela.atrasados !== x.atrasados || tela.semPrazo !== x.semPrazo) erros.push(`atrasados/sem data ${tela.atrasados}/${tela.semPrazo} != ${x.atrasados}/${x.semPrazo}`);
    ok(`${nome}: ${x.total} entregas, concluidas ${JSON.stringify(x.pessoas)}, a concluir ${JSON.stringify(x.vencem)}${erros.length ? ' | ' + erros.join('; ') : ''}`, !erros.length);
    return x.total;
  }
  async function confereHistorico(nome, v, quantas, ultimo, quem = '') {
    const bs = await barras(), erros = [];
    if (bs.length !== quantas) erros.push(`${bs.length} barras`);
    if (bs[bs.length - 1].d !== ultimo) erros.push(`termina em ${bs[bs.length - 1].d}`);
    for (const x of bs) {
      const fora = await conta(v, x.d, quem);
      if (x.total !== fora.total) erros.push(`${x.d}: total ${x.total} != ${fora.total}`);
      const nomes = { matheus: 'Matheus', vinicius: 'Vinícius', gregor: 'Gregor', lucas: 'Lucas' };
      for (const [k, n] of Object.entries(fora.pessoas)) if (!quem || k === quem) if (Number((x.nome.match(new RegExp(nomes[k] + ' (\\d+)')) || [0, 0])[1]) !== n) erros.push(`${x.d}: ${k} != ${n}`);
    }
    ok(`${nome}: ${quantas} barras ate ${ultimo}, total e parte de cada um batem com a conta de fora${erros.length ? ' | ' + erros.join('; ') : ''}`, !erros.length);
  }

  // ---------- abre na semana atual ----------
  await p.setViewportSize({ width: 1440, height: 1900 });
  await abrir('');
  ok('abre na equipe toda, em Semana, na semana atual, sem botao Hoje', /equipe/.test(await titulo()) && await visao() === 'semana' && await rot() === '21 a 27 de dezembro' && !(await temHoje()) && hash() === '#/entregas');
  const nSemana = await confere('semana atual', 'semana', '2026-12-23');
  await confereHistorico('historico por semana', 'semana', 12, '2026-12-21');
  ok('periodo escolhido destacado', igual((await barras()).filter(x => x.on).map(x => x.d), ['2026-12-21']));
  ok('pessoa com zero aparece com 0', (await p.locator('.en-feitas .en-col').count()) === 4 && Object.values(await colunas('.en-feitas')).includes(0));
  ok('atrasados em vermelho quando maior que zero', await p.$eval('.en-atrasados', e => e.classList.contains('alerta') === (Number(e.querySelector('b').textContent) > 0)));
  ok('aviso do cartao com dois responsaveis na legenda', /aparece nos dois/.test(await p.$eval('.en-leg', e => e.innerText)));
  ok('avisa que ha cartao sem responsavel fora das colunas', /sem responsável não aparece/.test(await p.$eval('.en-feitas', e => e.innerText)) && /sem responsável não aparece/.test(await p.$eval('.en-afazer', e => e.innerText)));
  ok('cada cartao com titulo e explicacao', await p.$$eval('.en .caixa', es => es.every(e => e.querySelector('h2') && e.querySelector('.en-sub'))));
  await p.screenshot({ path: saida('entregas-1-semana.png') });

  // ---------- nas maos de cada um e conta por projeto (situacao de agora) ----------
  const agora = await p.evaluate(k => { const d = JSON.parse(localStorage.getItem(k));
    const ls = Object.fromEntries(d.lists.map(l => [l.id, l])), bs = d.boards.filter(b => !b.closed && !b.is_template);
    const feito = c => c.due_done || /^(feito|conclu)/i.test(ls[c.list_id].name), info = c => /^Situa/.test(ls[c.list_id].name);
    const ab = d.cards.filter(c => bs.some(b => b.id === c.board_id) && !c.closed && !c.is_template && !ls[c.list_id].closed && !feito(c) && !info(c));
    const faz = ab.filter(c => ls[c.list_id].name === 'Em andamento');
    return { fazendo: faz.length, aFazer: ab.length - faz.length, semDono: faz.filter(c => !(c.members || []).length).length,
      pessoas: Object.fromEntries(d.profiles.map(p => [p.id, faz.filter(c => (c.members || []).includes(p.id)).length])),
      projetos: Object.fromEntries(bs.map(b => [b.id, [faz.filter(c => c.board_id === b.id).length, ab.filter(c => c.board_id === b.id).length - faz.filter(c => c.board_id === b.id).length]])) }; }, DB);
  const maos = await p.$$eval('.en-mao', es => Object.fromEntries(es.map(e => [e.dataset.p, [e.querySelectorAll('.en-faz').length, Number((e.querySelector('header .leg').innerText.match(/\d+/) || [0])[0])]])));
  ok('nas maos de cada um: ' + JSON.stringify(maos), Object.keys(agora.pessoas).every(k => maos[k][1] === agora.pessoas[k] && maos[k][0] === Math.min(4, agora.pessoas[k])));
  ok('sem responsavel em andamento: ' + agora.semDono, await p.locator('.en-semdono .en-faz').count() === agora.semDono);
  const proj = await p.$$eval('.en-proj tbody tr', es => Object.fromEntries(es.map(e => [e.dataset.b, [Number(e.cells[1].innerText), Number(e.cells[2].innerText)]])));
  ok('conta por projeto bate: ' + JSON.stringify(Object.values(proj)), Object.keys(agora.projetos).every(k => String(proj[k]) === String(agora.projetos[k])));
  const tot = await p.$$eval('.en-proj tfoot td', es => es.map(e => e.innerText));
  ok('total: ' + tot.join(' | '), Number(tot[1]) === agora.fazendo && Number(tot[2]) === agora.aFazer);
  await clicar('.en-proj tbody tr >> nth=0');
  const k0 = Object.keys(proj)[0];
  ok('clicar no projeto filtra', (await p.$eval('.en-abas button:has-text("Fazendo")', e => e.innerText)) === `Fazendo (${agora.projetos[k0][0]})` && await p.locator('.en-proj tbody tr').count() === Object.keys(proj).length);
  await clicar('.en-proj tbody tr >> nth=0');

  // ---------- dia ----------
  await clicar('.en-periodo [data-v="dia"]');
  ok('dia: rotulo de hoje, sem botao Hoje, URL ' + hash(), await rot() === 'qua, 23 de dezembro' && !(await temHoje()) && hash() === '#/entregas?v=dia&d=2026-12-23');
  const nDia = await confere('dia de hoje', 'dia', '2026-12-23');
  await confereHistorico('historico por dia', 'dia', 14, '2026-12-23');
  await p.screenshot({ path: saida('entregas-2-dia.png') });
  await clicar('.en-ant');
  ok('seta anterior: ' + await rot(), await rot() === 'ter, 22 de dezembro' && await temHoje() && /d=2026-12-22/.test(hash()));
  await confere('dia anterior', 'dia', '2026-12-22');
  await clicar('.en-hoje');
  ok('botao Hoje volta e some', await rot() === 'qua, 23 de dezembro' && !(await temHoje()));
  await clicar('.en-prox');
  ok('pode avancar para o que vence depois: ' + await rot(), await rot() === 'qui, 24 de dezembro' && await temHoje());
  await confere('amanha', 'dia', '2026-12-24');
  await confereHistorico('escolhido no futuro: historico para em hoje', 'dia', 14, '2026-12-23');
  await clicar('.en-ant');
  ok('voltando pela seta ate hoje some o botao Hoje', !(await temHoje()));

  // ---------- mes ----------
  await clicar('.en-periodo [data-v="mes"]');
  ok('mes atual: ' + await rot(), await rot() === 'dezembro de 2026' && !(await temHoje()));
  const nMes = await confere('mes atual', 'mes', '2026-12-01');
  await confereHistorico('historico por mes', 'mes', 12, '2026-12-01');
  await p.screenshot({ path: saida('entregas-3-mes.png') });
  ok(`trocar Dia/Semana/Mes muda os numeros: ${nDia} / ${nSemana} / ${nMes}`, nDia < nSemana && nSemana < nMes);
  await clicar('.en-ant');
  await confere('mes anterior (' + await rot() + ')', 'mes', '2026-11-01');
  ok('virada de mes: 30/11 23h30 e de novembro, 1/12 00h e de dezembro', (await idsDaLista()).includes('t-fim-nov') && !(await idsDaLista()).includes('t-ini-dez'));
  await clicar('.en-prox'); await clicar('.en-prox');
  ok('avanca para ' + await rot() + ' (virada de ano pela seta)', await rot() === 'janeiro de 2027' && await temHoje());
  await confere('janeiro de 2027', 'mes', '2027-01-01');
  await clicar('.en-hoje');

  // ---------- viradas de dia e de semana ----------
  await abrir('?v=dia&d=2026-12-15');
  ok('concluido 23h30 (-03:00) cai no proprio dia 15', (await idsDaLista()).includes('t-2330'));
  await confere('dia 15', 'dia', '2026-12-15');
  await abrir('?v=dia&d=2026-12-16');
  ok('e nao no dia 16', !(await idsDaLista()).includes('t-2330'));
  await abrir('?v=semana&d=2026-12-23');
  let l = await idsDaLista();
  ok('semana comeca na segunda: segunda 00h entra, domingo 23h59 nao', l.includes('t-dois') && !l.includes('t-domingo'));
  await clicar('.en-ant');
  l = await idsDaLista();
  ok('domingo 23h59 fica na semana anterior (' + await rot() + ')', await rot() === '14 a 20 de dezembro' && l.includes('t-domingo') && !l.includes('t-dois'));

  // ---------- link ----------
  await abrir('?v=mes&d=2026-11-15');
  ok('link ?v=mes&d=2026-11-15 abre em novembro', await visao() === 'mes' && await rot() === 'novembro de 2026' && await temHoje());
  await confere('pelo link', 'mes', '2026-11-01');
  await abrir('?p=lucas&v=dia&d=2026-12-23');
  ok('link com pessoa: ' + await titulo(), await titulo() === 'Entregas de Lucas' && await visao() === 'dia' && await rot() === 'qua, 23 de dezembro' && hash() === '#/entregas?p=lucas&v=dia&d=2026-12-23');
  await confere('Lucas no dia', 'dia', '2026-12-23', 'lucas');
  await confereHistorico('historico so do Lucas', 'dia', 14, '2026-12-23', 'lucas');
  await p.evaluate(() => { location.hash = '#/entregas?v=mes&d=2026-11-01'; }); await p.waitForTimeout(500);
  ok('link colado com a pagina ja aberta', await visao() === 'mes' && await rot() === 'novembro de 2026' && /equipe/.test(await titulo()));
  await abrir('?v=mes&d=2026-02-31');
  const aviso = (await p.locator('.toast-erro').count()) ? await p.$eval('.toast-erro', e => e.textContent) : '';
  ok('link com data que nao existe avisa: ' + aviso, /2026-02-31/.test(aviso) && await rot() === 'dezembro de 2026');

  // ---------- clicar na barra escolhe o periodo ----------
  await abrir('');
  await clicar('.en-h-col[data-d="2026-12-07"]');
  ok('clicar numa barra escolhe a semana: ' + await rot(), await rot() === '7 a 13 de dezembro' && /d=2026-12-07/.test(hash()) && await temHoje() && (await barras()).find(x => x.on).d === '2026-12-07');
  await confere('semana da barra', 'semana', '2026-12-07');
  ok('titulo do historico diz que a janela termina na escolhida', (await p.$eval('.en-hist h2', e => e.textContent)) === '12 semanas até a escolhida');
  await confereHistorico('janela termina na semana escolhida', 'semana', 12, '2026-12-07');
  await clicar('.en-hoje');
  await clicar('.en-periodo [data-v="mes"]'); await clicar('.en-h-col[data-d="2026-11-01"]');
  ok('barra do mes', await rot() === 'novembro de 2026');
  await p.focus('.en-h-col[data-d="2026-10-01"]'); await p.keyboard.press('Enter'); await p.waitForTimeout(200);
  ok('barra tambem pelo teclado, com foco visivel', await rot() === 'outubro de 2026');
  await p.keyboard.press('Shift+Tab');
  ok('contorno no foco', await p.evaluate(() => getComputedStyle(document.activeElement).outlineStyle === 'solid'));

  // ---------- clicar na pessoa ----------
  await abrir('');
  await clicar('.en-feitas .en-col[data-p="lucas"]');
  ok('concluidas: clicar filtra a pagina pela pessoa', await titulo() === 'Entregas de Lucas' && await p.$eval('.en-feitas .en-col[data-p="lucas"]', e => e.getAttribute('aria-pressed')) === 'true');
  await clicar('.en-feitas .en-col[data-p="lucas"]');
  ok('clicar de novo volta para a equipe', /equipe/.test(await titulo()));
  await p.click('.en-afazer .en-col[data-p="matheus"]'); await p.waitForTimeout(700);
  ok('a concluir: clicar filtra e abre a aba A fazer', await titulo() === 'Entregas de Matheus' && /^A fazer/.test(await p.$eval('.en-abas button.on', e => e.innerText)));
  // o cartao contado ja esta em andamento: abre Fazendo, nao uma lista vazia. Depois devolve o banco como estava
  const antesBanco = await p.evaluate(k => localStorage.getItem(k), DB);
  await p.evaluate(k => { const d = JSON.parse(localStorage.getItem(k)), doing = d.lists.find(l => !l.closed && /andamento|fazendo/i.test(l.name)), feitas = new Set(d.lists.filter(l => /feito|conclu/i.test(l.name)).map(l => l.id)); for (const c of d.cards) if (!c.closed && !c.due_done && c.due_at && !feitas.has(c.list_id) && (c.members || []).includes('lucas')) { c.list_id = doing.id; c.board_id = doing.board_id; } localStorage.setItem(k, JSON.stringify(d)); }, DB);
  await p.reload(); await abrir(''); await p.click('.en-afazer .en-col[data-p="lucas"]'); await p.waitForTimeout(700);
  ok('a concluir so com cartao em andamento: abre Fazendo com o cartao', /^Fazendo/.test(await p.$eval('.en-abas button.on', e => e.innerText)) && await p.locator('.en-lista tbody tr').count() > 0);
  await p.evaluate(([k, v]) => localStorage.setItem(k, v), [DB, antesBanco]); await p.reload();
  await abrir('');
  const alvo = await p.$eval('.en-fila', e => [e.closest('.en-mao').dataset.p, e.innerText.match(/\d+/)[0]]);
  await p.click('.en-fila >> nth=0'); await p.waitForTimeout(700);
  ok('mais N a fazer: ' + alvo, (await p.$eval('.en-abas button.on', e => e.innerText)) === `A fazer (${alvo[1]})` && await p.locator('.en-lista tbody tr').count() === Number(alvo[1]));

  // ---------- periodo longo ----------
  await abrir('');
  await clicar('.en-periodo [data-v="periodo"]');
  await p.selectOption('.en-sel-sem', '52'); await p.waitForTimeout(300);
  ok('periodo: sem setas, URL ' + hash(), !(await p.$('.en-nav')) && hash() === '#/entregas?v=periodo&s=52');
  await confere('12 meses', 'faixa', [mais('2026-12-21', -51 * 7), '2026-12-27']);
  await confereHistorico('periodo por semana', 'semana', 52, '2026-12-21');
  await p.screenshot({ path: saida('entregas-4-periodo.png') });

  ok('com 52 semanas o mes so aparece quando muda', await p.$$eval('.en-h-col .en-h-x span:last-child', es => es.filter(e => e.textContent.trim()).length) <= 13);

  await clicar('.en-h-col[data-d="2026-12-14"]');
  ok('no Periodo, clicar numa barra abre aquela semana: ' + await rot(), await visao() === 'semana' && await rot() === '14 a 20 de dezembro');
  await clicar('.en-periodo [data-v="periodo"]');
  ok('o ?local continua na URL: ' + new URL(p.url()).search, new URL(p.url()).search === '?local');
  // ---------- planilha ----------
  async function planilha(esperado) {
    const [d] = await Promise.all([p.waitForEvent('download'), p.click('.en-csv')]);
    const linhas = fs.readFileSync(await d.path(), 'utf8').split('\r\n').length - 1, n = await num();
    ok(`planilha ${d.suggestedFilename()} com ${linhas} linhas`, d.suggestedFilename() === esperado && linhas === n);
  }
  await planilha(`entregas-equipe-${mais('2026-12-21', -51 * 7)}-a-2026-12-27.csv`);
  await clicar('.en-periodo [data-v="semana"]');
  ok('a data escolhida continua ao trocar de visao (' + await rot() + '), e Hoje volta', await rot() === '14 a 20 de dezembro');
  await clicar('.en-hoje'); await planilha('entregas-equipe-2026-12-21-a-2026-12-27.csv');
  await clicar('.en-periodo [data-v="dia"]'); await planilha('entregas-equipe-2026-12-23.csv');
  await clicar('.en-periodo [data-v="mes"]'); await planilha('entregas-equipe-2026-12.csv');
  await clicar('.en-p:has-text("Vinícius")'); await planilha('entregas-vinícius-2026-12.csv');

  // ---------- abrir cartao e voltar ----------
  await abrir('');
  await clicar('.en-periodo [data-v="mes"]'); await clicar('.en-ant');
  const antes = hash();
  await p.click('.en-lista tbody tr >> nth=0'); await p.waitForSelector('.modal');
  await p.screenshot({ path: saida('entregas-5-cartao-por-cima.png') });
  await p.keyboard.press('Escape'); await p.waitForSelector('.modal', { state: 'detached' }); await p.waitForTimeout(300);
  ok('fechar o cartao volta na mesma visao: ' + hash(), await rot() === 'novembro de 2026' && hash() === antes);
  await p.click('.en-lista tbody tr >> nth=0'); await p.waitForSelector('.modal');
  await p.goBack(); await p.waitForSelector('.modal', { state: 'detached' }); await p.waitForTimeout(500);
  ok('voltar do navegador tambem: ' + hash(), await rot() === 'novembro de 2026' && hash() === antes);
  await abrir('');
  await p.click('.en-p:has-text("Matheus")'); await p.click('.en-faz >> nth=0'); await p.waitForSelector('.modal');
  await p.keyboard.press('Escape'); await p.waitForSelector('.modal', { state: 'detached' });
  ok('cartao da coluna: fechar volta com o filtro', await titulo() === 'Entregas de Matheus');

  await abrir('?p=lucas&v=mes&d=2026-11-01');
  await clicar('.en-periodo [data-v="dia"]'); await clicar('.en-p:has-text("Todos")');
  const mudou = hash();
  await p.click('.en-faz >> nth=0'); await p.waitForSelector('.modal'); await p.keyboard.press('Escape'); await p.waitForSelector('.modal', { state: 'detached' }); await p.waitForTimeout(300);
  ok('aberto por link, mudado na tela: fechar o cartao mantem o que mudou (' + hash() + ')', hash() === mudou && await visao() === 'dia' && /equipe/.test(await titulo()));
  await clicar('.side-item[href="#/entregas"]'); await p.waitForTimeout(300);
  ok('menu Entregas volta para o padrao', await visao() === 'semana' && !(await temHoje()) && hash() === '#/entregas');

  // ---------- virada de ano, com o relogio em 1/1/2027 ----------
  await ctx.clock.setFixedTime(new Date('2027-01-01T12:00:00-03:00'));
  await abrir('');
  l = await idsDaLista();
  ok('1/1/2027, semana: ' + await rot(), await rot() === '28 de dezembro de 2026 a 3 de janeiro de 2027' && l.includes('t-fim-ano') && l.includes('t-ano-novo'));
  await confere('semana da virada', 'semana', '2027-01-01');
  await clicar('.en-periodo [data-v="dia"]');
  l = await idsDaLista();
  ok('dia: ' + await rot(), await rot() === 'sex, 1 de janeiro' && l.includes('t-ano-novo') && !l.includes('t-fim-ano'));
  await confereHistorico('historico por dia atravessando o ano', 'dia', 14, '2027-01-01');
  await clicar('.en-ant');
  l = await idsDaLista();
  ok('dia anterior: ' + await rot(), await rot() === 'qui, 31 de dezembro de 2026' && l.includes('t-fim-ano') && !l.includes('t-ano-novo'));
  await clicar('.en-hoje'); await clicar('.en-periodo [data-v="mes"]');
  l = await idsDaLista();
  ok('mes: ' + await rot(), await rot() === 'janeiro de 2027' && l.includes('t-ano-novo') && !l.includes('t-fim-ano'));
  await confereHistorico('historico por mes atravessando o ano', 'mes', 12, '2027-01-01');
  await clicar('.en-ant');
  ok('mes anterior: ' + await rot(), await rot() === 'dezembro de 2026' && (await idsDaLista()).includes('t-fim-ano'));
  await ctx.clock.setFixedTime(new Date(AGORA));

  // ---------- celular ----------
  // sobra = o que passa da largura sem estar dentro de uma caixa com rolagem propria
  const sobra = () => p.evaluate(() => {
    const v = document.querySelector('.vista'), rola = e => { for (let x = e.parentElement; x && x !== v; x = x.parentElement) if (/auto|scroll|hidden/.test(getComputedStyle(x).overflowX)) return true; return false; };
    const fora = [...v.querySelectorAll('*')].filter(e => e.getBoundingClientRect().right > innerWidth + 0.5 && !rola(e)).map(e => e.tagName + '.' + e.getAttribute('class'));
    if (v.scrollWidth > v.clientWidth) fora.push(`vista rola de lado (${v.scrollWidth} > ${v.clientWidth})`);
    if (document.documentElement.scrollWidth > innerWidth) fora.push('pagina rola de lado');
    return fora.slice(0, 6);
  });
  await p.setViewportSize({ width: 390, height: 844 });
  for (const [nome, q] of [['semana', ''], ['dia', '?v=dia&d=2026-12-23'], ['mes', '?v=mes&d=2026-12-01'], ['periodo', '?v=periodo&s=52'], ['rotulo-longo', '?v=semana&d=2026-12-30'], ['pessoa-fila', '?p=matheus&v=dia&d=2026-12-22&a=fila']]) {
    await p.setViewportSize({ width: 390, height: 844 });
    await abrir(q);
    const f = await sobra(); ok(`390 px sem rolagem lateral (${nome})${f.length ? ': ' + f.join(' | ') : ''}`, !f.length);
    await p.screenshot({ path: saida(`entregas-cel-${nome}.png`) });
    await p.setViewportSize({ width: 390, height: 2300 }); await p.waitForTimeout(300);
    await p.screenshot({ path: saida(`entregas-cel-${nome}-inteira.png`) });
  }
  await p.setViewportSize({ width: 1440, height: 900 }); await abrir(''); await p.screenshot({ path: saida('entregas-6-topo.png') });
  const f = await sobra(); ok('1440 px sem rolagem lateral' + (f.length ? ': ' + f.join(' | ') : ''), !f.length);

  ok('nenhum pedido ao banco online', aoBanco === 0);
  ok('sem erros no console: ' + (errs.join(' | ') || 'nenhum'), !errs.length);
  await b.close();
})().catch(e => { console.error('FALHOU', e.message.split('\n')[0], (e.stack.match(/entregas\.js:\d+/) || [''])[0]); process.exit(1); });
