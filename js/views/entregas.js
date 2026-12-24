// Entregas: o que foi entregue e o que vence no dia, na semana, no mes ou num periodo, por pessoa; o que cada um esta
// fazendo agora e a conta por projeto. E a pagina dos socios.
// Fazendo = cartao na lista Em andamento; a fazer = o resto que nao foi concluido. Cartao com dois responsaveis conta para os dois.
// Entrega de uma pessoa = cartao concluido (entrega marcada ou na lista de concluidos) em que ela e membro.
// O intervalo escolhido e [de, ate) no fuso do navegador. Na URL o dia vai como aaaa-mm-dd local (nunca toISOString).
import { html, useState, useEffect, useLayoutEffect, useRef, useUI, Icon, Avatar, Avatars, openCard, fmtDate, boardColor, download, plural, parseRoute, toast, MESES_LONGOS, DIAS } from '../ui.js';
import { T, useStore, profiles, profile, boardsOpen, liveCards, isDone, isDoing, isInfo, activityOfCard } from '../store.js';
import { textOn } from '../consts.js';

const VISOES = [['dia', 'Dia'], ['semana', 'Semana'], ['mes', 'Mês'], ['periodo', 'Período']];
const PERIODOS = [[4, '4 semanas'], [8, '8 semanas'], [12, '3 meses'], [26, '6 meses'], [52, '12 meses']];
// quantas barras e o titulo: terminando hoje, ou no dia, semana ou mes passado que foi escolhido
const HISTORICO = { dia: [14, 'Últimos 14 dias', '14 dias até o escolhido'], semana: [12, 'Últimas 12 semanas', '12 semanas até a escolhida'], mes: [12, 'Últimos 12 meses', '12 meses até o escolhido'] };
const UNIDADE = { dia: 'dia', semana: 'semana', mes: 'mês' };
const QUANDO = { dia: 'no dia escolhido', semana: 'na semana escolhida', mes: 'no mês escolhido', periodo: 'no período escolhido' };
const ABAS = ['feitos', 'fazendo', 'fila'];
const DIA = 864e5;
// cor de cada um: a do perfil; sem cor no perfil, um tom da marca pela posicao
const TONS = ['#302D7D', '#4DC1EE', '#0D1F45', '#94A3B8', '#4B5A75'];
const SEM_RESP = '#CBD5E1';
const cor = p => p.color || TONS[profiles().findIndex(x => x.id === p.id) % TONS.length];

// ---------- datas, sempre no fuso local ----------
const zero = d => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };
const inicioSemana = d => { const x = zero(d); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; };
const inicioDe = (v, d) => v === 'dia' ? zero(d) : v === 'mes' ? new Date(d.getFullYear(), d.getMonth(), 1) : inicioSemana(d);
// anda n dias, semanas ou meses pelo calendario a partir do inicio de um deles
const andar = (v, ini, n) => v === 'mes' ? new Date(ini.getFullYear(), ini.getMonth() + n, 1) : new Date(ini.getFullYear(), ini.getMonth(), ini.getDate() + n * (v === 'dia' ? 1 : 7));
const contem = (v, ini, d) => d >= ini && d < andar(v, ini, 1);
const chaveDia = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const lerDia = s => { const m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(s); const d = m && new Date(+m[1], m[2] - 1, +m[3]); return d && chaveDia(d) === s ? d : null; };
function rotuloPeriodo(v, de, ate) {
  const atual = new Date().getFullYear(), deAno = y => y === atual ? '' : ' de ' + y;
  const nome = d => `${d.getDate()} de ${MESES_LONGOS[d.getMonth()]}`;
  if (v === 'dia') return `${DIAS[de.getDay()]}, ${nome(de)}${deAno(de.getFullYear())}`;
  if (v === 'mes') return `${MESES_LONGOS[de.getMonth()]} de ${de.getFullYear()}`;
  const fim = andar('dia', ate, -1);
  if (de.getFullYear() !== fim.getFullYear()) return `${nome(de)} de ${de.getFullYear()} a ${nome(fim)} de ${fim.getFullYear()}`;
  return `${de.getMonth() !== fim.getMonth() ? nome(de) : de.getDate()} a ${nome(fim)}${deAno(fim.getFullYear())}`;
}

// ---------- a escolha na URL: #/entregas?p=lucas&v=dia&d=2026-12-23 ----------
function lerURL() {
  const q = parseRoute().q, ruins = [];
  // o que vier no link e nao existir e avisado na tela, nunca trocado calado
  const ler = (k, padrao, valido, nome) => { const x = q.get(k); if (!x) return padrao; const r = valido(x); if (r) return r; ruins.push(`${nome} "${x}"`); return padrao; };
  return {
    pessoa: ler('p', '', x => profile(x) && x, 'pessoa'),
    proj: ler('b', '', x => boardsOpen().some(b => b.id === x) && x, 'projeto'),
    v: ler('v', 'semana', x => VISOES.some(o => o[0] === x) && x, 'visão'),
    ancora: ler('d', null, lerDia, 'data'), // null = acompanha o dia de hoje
    sem: ler('s', 8, x => PERIODOS.some(o => o[0] === Number(x)) && Number(x), 'período'),
    aba: ler('a', 'feitos', x => ABAS.includes(x) && x, 'aba'),
    ruins,
  };
}
function montarURL({ pessoa, proj, v, ancora, sem, aba }) {
  if (!pessoa && !proj && v === 'semana' && !ancora && aba === 'feitos') return '/entregas';
  const q = new URLSearchParams();
  if (pessoa) q.set('p', pessoa);
  q.set('v', v);
  if (v === 'periodo') q.set('s', sem); else q.set('d', chaveDia(ancora || new Date()));
  if (proj) q.set('b', proj);
  if (aba !== 'feitos') q.set('a', aba);
  return '/entregas?' + q;
}

// ultima movimentacao real do cartao (o historico tem as datas de origem; updated_at da importacao nao serve)
const ultimoMov = c => (activityOfCard(c.id)[0] || {}).created_at || c.created_at;
// desde quando esta na lista de agora: a ultima entrada nela; cartao que nunca mudou de lista conta da criacao
const naListaDesde = c => {
  const m = activityOfCard(c.id).find(a => a.type === 'card.move');
  return !m ? c.created_at : (m.data || {}).to === T.lists.get(c.list_id)?.name ? m.created_at : ultimoMov(c);
};
const atrasado = c => !!c.due_at && new Date(c.due_at) < Date.now();
const porEntrega = (a, b) => (a.due_at || '9').localeCompare(b.due_at || '9');
const haDias = n => n ? 'há ' + plural(n, 'dia', 'dias') : 'desde hoje';
const dias = (a, b) => Math.max(0, Math.round((new Date(b) - new Date(a)) / DIA));
const semResponsavel = c => !(c.members || []).some(id => profile(id));

function prazo(c) {
  if (!c.due_at) return { k: 'sem', t: 'Sem prazo' };
  const atraso = Math.floor((new Date(c.done_at) - new Date(c.due_at)) / DIA);
  return atraso <= 0 ? { k: 'ok', t: 'No prazo' } : { k: 'atraso', t: `Atrasou ${plural(atraso, 'dia', 'dias')}` };
}

export default function EntregasView() {
  useStore(); useUI();
  const [f, setF] = useState(lerURL);
  const mudar = patch => setF(x => ({ ...x, ...patch }));
  const { pessoa, proj, v, ancora, sem, aba } = f;

  // link colado ou clicado com a pagina ja aberta: rele a URL. Voltando de um cartao (#/c/...) vale o que esta na tela.
  useEffect(() => {
    const ouvir = e => { if (parseRoute().parts[0] === 'entregas' && !/#\/c\//.test(e.oldURL)) setF(lerURL()); };
    addEventListener('hashchange', ouvir, true);
    return () => removeEventListener('hashchange', ouvir, true);
  }, []);
  // grava a escolha na URL sem criar passo no historico do navegador; com um cartao aberto por cima nao mexe
  useLayoutEffect(() => {
    if (parseRoute().parts[0] !== 'entregas') return;
    const alvo = '#' + montarURL(f);
    if (location.hash !== alvo) history.replaceState(history.state, '', alvo);
  });
  useEffect(() => { if (f.ruins.length) toast(`Não encontrei ${f.ruins.join(' nem ')}, pedido no link. Mostrando o padrão no lugar.`, 'erro', 7000); }, [f.ruins]);

  // intervalo escolhido [de, ate)
  const hoje = new Date();
  const fixo = v !== 'periodo'; // dia, semana ou mes (com setas); periodo = as ultimas N semanas
  const de = fixo ? inicioDe(v, ancora || hoje) : andar('semana', inicioSemana(hoje), 1 - sem);
  const ate = fixo ? andar(v, de, 1) : andar('semana', inicioSemana(hoje), 1);
  const dentro = iso => { const t = new Date(iso); return t >= de && t < ate; };
  const noAtual = !fixo || contem(v, de, hoje);
  // escolher um dia, semana ou mes: se for o atual, volta a acompanhar o relogio
  const escolher = (visao, ini) => mudar({ v: visao, ancora: contem(visao, ini, hoje) ? null : ini });
  const rotulo = rotuloPeriodo(v, de, ate), quando = QUANDO[v];

  const boards = boardsOpen();
  const ids = new Set(boards.map(b => b.id));
  const geral = [...T.cards.values()].filter(c => ids.has(c.board_id) && !c.is_template && !isInfo(c));
  const geralAberto = boards.flatMap(b => liveCards(b.id)).filter(c => !c.is_template && !isDone(c) && !isInfo(c)).sort(porEntrega);
  const doProj = c => !proj || c.board_id === proj;
  const todos = geral.filter(doProj);
  const daPessoa = c => !pessoa || (c.members || []).includes(pessoa);
  const entregues = todos.filter(c => isDone(c) && c.done_at);
  const noIntervalo = entregues.filter(c => dentro(c.done_at));
  const feitos = noIntervalo.filter(daPessoa).sort((a, b) => b.done_at.localeCompare(a.done_at));
  const semData = todos.filter(c => isDone(c) && !c.done_at && daPessoa(c)).length;
  const abertos = geralAberto.filter(c => doProj(c) && daPessoa(c));
  const fazendo = abertos.filter(isDoing), aFazer = abertos.filter(c => !isDoing(c));
  const atrasados = abertos.filter(atrasado);
  const semPrazo = abertos.filter(c => !c.due_at);
  const comPrazo = feitos.filter(c => c.due_at), noPrazo = comPrazo.filter(c => prazo(c).k === 'ok');
  const ciclo = feitos.length ? Math.round(feitos.reduce((s, c) => s + dias(c.created_at, c.done_at), 0) / feitos.length) : null;

  // por responsavel: todo mundo aparece, inclusive com zero (o filtro de pessoa so destaca)
  const vencem = geralAberto.filter(c => doProj(c) && c.due_at && dentro(c.due_at));
  const porResp = cs => profiles().map(x => ({ p: x, n: cs.filter(c => (c.members || []).includes(x.id)).length }));
  const feitasSemResp = noIntervalo.filter(semResponsavel).length, vencemSemResp = vencem.filter(semResponsavel).length;

  // historico: termina no periodo escolhido, ou no atual se o escolhido estiver no futuro
  const gran = fixo ? v : 'semana';
  const [nBaldes, tHoje, tAntes] = fixo ? HISTORICO[v] : [sem, 'Entregas por semana'];
  const tituloHist = fixo && de < inicioDe(gran, hoje) ? tAntes : tHoje;
  const ultimo = !fixo || de > hoje ? inicioDe(gran, hoje) : de;
  const series = (pessoa ? [profile(pessoa)] : profiles()).filter(Boolean);
  const historico = Array.from({ length: nBaldes }, (_, i) => {
    const ini = andar(gran, ultimo, i - nBaldes + 1), fim = andar(gran, ini, 1);
    const cs = entregues.filter(c => daPessoa(c) && new Date(c.done_at) >= ini && new Date(c.done_at) < fim);
    return { ini, fim, total: cs.length, partes: series.map(x => cs.filter(c => (c.members || []).includes(x.id)).length), semResp: cs.filter(semResponsavel).length };
  });

  // conta por projeto: sempre todos os projetos (a linha escolhida filtra o resto da pagina)
  const porProjeto = boards.map(b => {
    const ab = geralAberto.filter(c => c.board_id === b.id && daPessoa(c)), ft = geral.filter(c => c.board_id === b.id && isDone(c) && daPessoa(c));
    return { b, fazendo: ab.filter(isDoing).length, aFazer: ab.filter(c => !isDoing(c)).length, atrasados: ab.filter(atrasado).length, semDono: ab.filter(c => !(c.members || []).length).length,
      periodo: ft.filter(c => c.done_at && dentro(c.done_at)).length, feitos: ft.length, total: ab.length + ft.length };
  }).filter(x => x.total || !pessoa);
  const soma = k => porProjeto.reduce((s, x) => s + x[k], 0);
  // nas maos de cada um agora
  const maos = (pessoa ? [profile(pessoa)].filter(Boolean) : profiles()).map(p => { const meus = abertos.filter(c => (c.members || []).includes(p.id)); return { p, fazendo: meus.filter(isDoing), aFazer: meus.filter(c => !isDoing(c)) }; });
  const semDono = pessoa ? [] : fazendo.filter(c => !(c.members || []).length);
  const verVencem = id => { const meus = vencem.filter(c => (c.members || []).includes(id)); verFila(id, meus.length && meus.every(isDoing) ? 'fazendo' : 'fila'); }; // o contado pode ja estar em andamento
  const verFila = (id, aba = 'fila') => { mudar({ pessoa: id, aba }); setTimeout(() => document.querySelector('.en-lista')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60); };
  const p = profile(pessoa);
  const naAba = aba === 'fazendo' ? fazendo : aFazer;

  const csv = () => {
    const qq = v => '"' + String(v ?? '').replace(/"/g, '""') + '"';
    const head = ['Concluído em', 'Cartão', 'Projeto', 'Responsáveis', 'Concluído por', 'Prazo', 'Situação', 'Dias desde a criação'];
    const rows = feitos.map(c => { const pr = prazo(c); return [fmtDate(c.done_at, { year: true }), c.title, T.boards.get(c.board_id)?.name, (c.members || []).map(id => profile(id)?.name).join(', '), profile(c.done_by)?.name || '', c.due_at ? fmtDate(c.due_at, { year: true }) : '', pr.t, dias(c.created_at, c.done_at)]; });
    const trecho = v === 'dia' ? chaveDia(de) : v === 'mes' ? chaveDia(de).slice(0, 7) : `${chaveDia(de)}-a-${chaveDia(andar('dia', ate, -1))}`;
    download(`entregas-${p ? p.name : 'equipe'}-${trecho}.csv`.toLowerCase(), '﻿' + [head, ...rows].map(r => r.map(qq).join(';')).join('\r\n'), 'text/csv;charset=utf-8');
  };

  return html`<div class="pagina en">
    <div class="pag-cab"><div class="cresce"><div class="rotulo-n"><b>07</b>Entregas</div><h1>${p ? 'Entregas de ' + p.name : 'Entregas da equipe'}</h1></div>
      <button class="bt en-csv" onClick=${csv} disabled=${!feitos.length}><${Icon} n="download" s=${15} />Exportar planilha</button></div>

    <div class="en-filtros">
      <div class="en-pessoas">
        <button type="button" class=${'en-p' + (!pessoa ? ' on' : '')} aria-pressed=${String(!pessoa)} onClick=${() => mudar({ pessoa: '' })}><span class="av en-todos">${profiles().length}</span>Todos</button>
        ${profiles().map(x => html`<button type="button" key=${x.id} class=${'en-p' + (pessoa === x.id ? ' on' : '')} aria-pressed=${String(pessoa === x.id)} onClick=${() => mudar({ pessoa: x.id })}><${Avatar} p=${x} size=${24} title=${false} />${x.name}<span class="leg">${x.role}</span></button>`)}
      </div>
      <select class="in in-p en-sel-proj" aria-label="Projeto" value=${proj} onChange=${e => mudar({ proj: e.target.value })}><option value="">Todos os projetos</option>${boards.map(b => html`<option value=${b.id}>${b.name}</option>`)}</select>
    </div>

    <div class="en-periodo">
      <div class="visoes" role="group" aria-label="Ver por">${VISOES.map(([k, t]) => html`<button type="button" key=${k} data-v=${k} class=${v === k ? 'on' : ''} aria-pressed=${String(v === k)} onClick=${() => mudar({ v: k })}>${t}</button>`)}</div>
      ${fixo ? html`<div class="en-nav">
          <button type="button" class="ib en-ant" title="Anterior" aria-label="Anterior" onClick=${() => escolher(v, andar(v, de, -1))}><${Icon} n="left" /></button>
          <b class="en-quando" aria-live="polite">${rotulo}</b>
          <button type="button" class="ib en-prox" title="Próximo" aria-label="Próximo" onClick=${() => escolher(v, andar(v, de, 1))}><${Icon} n="right" /></button>
        </div>
        ${noAtual ? null : html`<button type="button" class="bt bt-sm en-hoje" onClick=${() => mudar({ ancora: null })}>Hoje</button>`}`
      : html`<select class="in in-p en-sel-sem" aria-label="Tamanho do período" value=${sem} onChange=${e => mudar({ sem: Number(e.target.value) })}>${PERIODOS.map(([n, t]) => html`<option value=${n}>${t}</option>`)}</select>`}
    </div>

    <div class="en-numeros">
      <div class="en-num"><b>${feitos.length}</b><span class="rot">Entregas no período</span><span class="leg">${fixo ? rotulo : 'desde ' + fmtDate(de, { time: false })}</span></div>
      <div class="en-num"><b>${comPrazo.length ? Math.round(noPrazo.length / comPrazo.length * 100) + '%' : 'sem prazo'}</b><span class="rot">No prazo</span><span class="leg">${comPrazo.length ? `${noPrazo.length} de ${plural(comPrazo.length, 'entrega com prazo', 'entregas com prazo')}` : 'nenhuma entrega tinha data'}</span></div>
      <div class="en-num"><b>${ciclo == null ? '...' : plural(ciclo, 'dia', 'dias')}</b><span class="rot">Tempo médio</span><span class="leg">da criação do cartão à conclusão</span></div>
      <div class=${'en-num' + (atrasados.length ? ' alerta' : '')}><b>${fazendo.length}</b><span class="rot">Fazendo agora</span><span class="leg">mais ${aFazer.length} a fazer, ${atrasados.length ? html`<span class="en-st atraso"><${Icon} n="alert" s=${12} />${plural(atrasados.length, 'atrasado', 'atrasados')}</span>` : 'nenhum atrasado'}</span></div>
    </div>

    <div class="en-quem">
      <section class="caixa en-feitas">
        <h2>Concluídas por responsável</h2>
        <p class="en-sub">Quantos cartões cada um entregou ${quando}.</p>
        <${PorPessoa} dados=${porResp(noIntervalo)} marcado=${pessoa} um="concluída" varios="concluídas" onPessoa=${id => mudar({ pessoa: pessoa === id ? '' : id })} />
        ${feitasSemResp ? html`<p class="en-nota">${plural(feitasSemResp, 'entrega sem responsável não aparece', 'entregas sem responsável não aparecem')} nas colunas.</p>` : null}
      </section>
      <section class="caixa en-afazer">
        <h2>A concluir por responsável</h2>
        <p class="en-sub">Cartões ainda abertos com prazo ${quando}.</p>
        <div class="en-afazer-c">
          <${PorPessoa} dados=${porResp(vencem)} marcado=${pessoa} um="a concluir" varios="a concluir" onPessoa=${verVencem} />
          <div class="en-lado">
            <div class=${'en-mini en-atrasados' + (atrasados.length ? ' alerta' : '')}><b>${atrasados.length}</b><span class="en-mini-t">${atrasados.length ? html`<${Icon} n="alert" s=${12} />` : null}Atrasados</span><span class="en-mini-l">${p ? 'de ' + p.name : 'da equipe'}, até agora</span></div>
            <div class="en-mini en-semprazo"><b>${semPrazo.length}</b><span class="en-mini-t">Sem data</span><span class="en-mini-l">não entram nas colunas</span></div>
          </div>
        </div>
        ${vencemSemResp ? html`<p class="en-nota">${plural(vencemSemResp, 'cartão sem responsável não aparece', 'cartões sem responsável não aparecem')} nas colunas.</p>` : null}
      </section>
    </div>

    <section class="caixa en-hist">
      <h2>${tituloHist}${p ? ' de ' + p.name : ''}</h2>
      <p class="en-sub">Entregas por ${UNIDADE[gran]}${pessoa ? '' : ', com a parte de cada um'}. Clique numa barra para abrir ${gran === 'semana' ? 'aquela semana' : 'aquele ' + UNIDADE[gran]}.</p>
      <${Historico} baldes=${historico} gran=${gran} series=${series} sel=${fixo ? chaveDia(de) : ''} onEscolher=${escolher} />
    </section>

    <div class="caixa en-maos-cx">
      <h2>${p ? 'Nas mãos de ' + p.name + ' agora' : 'Nas mãos de cada um agora'}</h2>
      <p class="en-sub">O que está em andamento hoje. Não muda com o período escolhido.</p>
      <div class=${'en-maos' + (pessoa ? ' so' : '')}>${maos.map(m => html`<section key=${m.p.id} class="en-mao" data-p=${m.p.id}>
        <header><${Avatar} p=${m.p} size=${30} title=${false} /><div><b>${m.p.name}</b><span class="leg">${m.fazendo.length ? 'fazendo ' + m.fazendo.length : 'nada em andamento'}</span></div></header>
        <div class="en-mao-l">${(pessoa ? m.fazendo : m.fazendo.slice(0, 4)).map(c => html`<${Fazendo} key=${c.id} c=${c} eu=${m.p.id} />`)}</div>
        ${!pessoa && m.fazendo.length > 4 ? html`<button class="en-mais en-ver" onClick=${() => mudar({ pessoa: m.p.id })}>ver os ${m.fazendo.length} em andamento</button>` : null}
        ${m.aFazer.length ? html`<button class="en-mais en-fila" onClick=${() => verFila(m.p.id)}>mais ${m.aFazer.length} a fazer</button>` : null}
      </section>`)}</div>
      ${semDono.length ? html`<div class="en-semdono"><span class="en-st atraso"><${Icon} n="alert" s=${13} />Em andamento sem responsável (${semDono.length})</span>
        <div class="en-mao-l">${semDono.map(c => html`<${Fazendo} key=${c.id} c=${c} />`)}</div></div>` : null}
    </div>

    <div class="caixa en-proj">
      <h2>Tarefas por projeto${p ? ' de ' + p.name : ''}</h2>
      <p class="en-sub">A situação de hoje em cada projeto e o que foi entregue ${quando}. Clique num projeto para filtrar.</p>
      <div class="en-rola"><table class="en-tab"><thead><tr><th>Projeto</th><th class="n">Fazendo</th><th class="n">A fazer</th><th class="n">Atrasadas</th>${pessoa ? null : html`<th class="n">Sem responsável</th>`}<th class="n">Entregues no período</th><th>Concluído do total</th></tr></thead>
        <tbody>${porProjeto.map(x => html`<tr key=${x.b.id} data-b=${x.b.id} class=${proj === x.b.id ? 'on' : ''} title=${proj === x.b.id ? 'Mostrar todos os projetos' : 'Ver só este projeto'} onClick=${() => mudar({ proj: proj === x.b.id ? '' : x.b.id })}>
          <td class="t"><span class="qd" style=${`background:${boardColor(x.b)}`}></span> ${x.b.name}</td>
          <td class="n f">${x.fazendo}</td><td class="n">${x.aFazer}</td>
          <td class="n">${x.atrasados ? html`<span class="en-st atraso"><${Icon} n="alert" s=${12} />${x.atrasados}</span>` : 0}</td>
          ${pessoa ? null : html`<td class="n">${x.semDono}</td>`}<td class="n">${x.periodo}</td>
          <td><span class="en-prog"><span class="en-b-trilho"><i style=${`width:${x.total ? x.feitos / x.total * 100 : 0}%`}></i></span>${x.feitos} de ${x.total}</span></td></tr>`)}</tbody>
        <tfoot><tr><td>Total</td><td class="n">${soma('fazendo')}</td><td class="n">${soma('aFazer')}</td><td class="n">${soma('atrasados')}</td>${pessoa ? null : html`<td class="n">${soma('semDono')}</td>`}<td class="n">${soma('periodo')}</td><td>${soma('feitos')} de ${soma('total')}</td></tr></tfoot></table></div>
    </div>

    <div class="caixa en-lista">
      <h2>Cartões</h2>
      <p class="en-sub">Concluídos são os entregues ${quando}. Fazendo e A fazer são a situação de hoje.</p>
      <div class="linha-h en-abas">
        <div class="visoes"><button class=${aba === 'feitos' ? 'on' : ''} aria-pressed=${String(aba === 'feitos')} onClick=${() => mudar({ aba: 'feitos' })}>Concluídos (${feitos.length})</button><button class=${aba === 'fazendo' ? 'on' : ''} aria-pressed=${String(aba === 'fazendo')} onClick=${() => mudar({ aba: 'fazendo' })}>Fazendo (${fazendo.length})</button><button class=${aba === 'fila' ? 'on' : ''} aria-pressed=${String(aba === 'fila')} onClick=${() => mudar({ aba: 'fila' })}>A fazer (${aFazer.length})</button></div>
        ${semData && aba === 'feitos' ? html`<span class="leg" style="margin-left:auto">${plural(semData, 'cartão concluído', 'cartões concluídos')} antes do histórico, sem data</span>` : null}
      </div>
      ${aba === 'feitos' ? (feitos.length ? html`<div class="en-rola"><table class="en-tab"><thead><tr><th>Concluído em</th><th>Cartão</th><th>Projeto</th><th>Responsável</th><th>Concluído por</th><th>Prazo</th><th class="n">Dias</th></tr></thead>
        <tbody>${feitos.map(c => { const pr = prazo(c); const b = T.boards.get(c.board_id); return html`<tr key=${c.id} data-id=${c.id} onClick=${() => openCard(c.id)}>
          <td class="dt">${fmtDate(c.done_at)}</td><td class="t">${c.title}</td>
          <td><span class="qd" style=${`background:${boardColor(b)}`}></span> ${b?.name}</td>
          <td><${Avatars} ids=${c.members || []} size=${22} max=${3} /></td>
          <td>${c.done_by ? html`<span class="linha-h" style="gap:6px"><${Avatar} id=${c.done_by} size=${22} />${profile(c.done_by)?.name}</span>` : html`<span class="leg">...</span>`}</td>
          <td><span class=${'en-st ' + pr.k}>${pr.k === 'ok' ? html`<${Icon} n="check" s=${12} />` : pr.k === 'atraso' ? html`<${Icon} n="alert" s=${12} />` : null}${pr.t}</span></td>
          <td class="n">${dias(c.created_at, c.done_at)}</td></tr>`; })}</tbody></table></div>`
        : html`<p class="vazio">Nenhuma entrega ${p ? 'de ' + p.name + ' ' : ''}neste período. Entrega conta quando o cartão vai para a lista de concluídos (Feito) ou tem a entrega marcada.</p>`)
      : (naAba.length ? html`<div class="en-rola"><table class="en-tab"><thead><tr><th>Entrega</th><th>Cartão</th><th>Projeto</th><th>Lista</th><th>Responsável</th><th class="n">Sem mexer há</th></tr></thead>
        <tbody>${naAba.map(c => { const b = T.boards.get(c.board_id); const late = atrasado(c); return html`<tr key=${c.id} data-id=${c.id} onClick=${() => openCard(c.id)}>
          <td class="dt">${c.due_at ? html`<span class=${'en-st ' + (late ? 'atraso' : 'sem')}>${late ? html`<${Icon} n="alert" s=${12} />` : null}${fmtDate(c.due_at, { time: false })}</span>` : html`<span class="leg">sem data</span>`}</td>
          <td class="t">${c.title}</td><td><span class="qd" style=${`background:${boardColor(b)}`}></span> ${b?.name}</td>
          <td>${T.lists.get(c.list_id)?.name}</td><td><${Avatars} ids=${c.members || []} size=${22} max=${3} /></td>
          <td class="n">${plural(dias(ultimoMov(c), Date.now()), 'dia', 'dias')}</td></tr>`; })}</tbody></table></div>`
        : html`<p class="vazio">${aba === 'fazendo' ? 'Nada em andamento' : 'Nada a fazer'}${p ? ' com ' + p.name : ''}.</p>`)}
    </div>
  </div>`;
}

// cartao em andamento, na coluna de quem esta com ele (eu = dono da coluna; aparece quem mais esta junto)
function Fazendo({ c, eu }) {
  const b = T.boards.get(c.board_id), junto = (c.members || []).filter(id => id !== eu), late = atrasado(c);
  return html`<button class=${'en-faz' + (late ? ' late' : '')} onClick=${() => openCard(c.id)}>
    <span class="en-faz-p"><span class="qd" style=${`background:${boardColor(b)}`}></span>${b?.name}</span>
    <span class="en-faz-t">${c.title}</span>
    <span class="en-faz-r">${c.due_at ? html`<span class=${'en-st ' + (late ? 'atraso' : 'sem')}><${Icon} n=${late ? 'alert' : 'clock'} s=${12} />${late ? 'venceu ' : 'até '}${fmtDate(c.due_at, { time: false })}</span>` : html`<span class="en-st sem">sem data</span>`}
      <span>fazendo ${haDias(dias(naListaDesde(c), Date.now()))}</span>${junto.length && eu ? html`<span class="en-faz-j">com <${Avatars} ids=${junto} size=${18} max=${3} /></span>` : null}</span></button>`;
}

// ---------- graficos (HTML proprio; cada coluna e um botao) ----------
// uma coluna por pessoa, com o total em cima; quem nao tem nada aparece com 0
function PorPessoa({ dados, marcado, onPessoa, um, varios }) {
  const max = Math.max(1, ...dados.map(d => d.n));
  return html`<div class="en-cols">${dados.map(d => { const t = `${d.p.name}: ${plural(d.n, um, varios)}`; return html`<button type="button" key=${d.p.id} class="en-col" data-p=${d.p.id} aria-pressed=${String(marcado === d.p.id)} aria-label=${t} title=${t} onClick=${() => onPessoa(d.p.id)}>
    <span class="en-col-area"><b>${d.n}</b><i style=${`height:${d.n / max * 88}px;background:${cor(d.p)}`}></i></span>
    <span class="en-col-p"><${Avatar} p=${d.p} size=${22} title=${false} /><span>${d.p.name}</span></span></button>`; })}</div>`;
}

// historico empilhado por pessoa. A altura soma a parte de cada um; o numero de cima conta cartoes, sem repetir.
const ALTURA = 150;
const eixo = (gran, d) => gran === 'dia' ? [d.getDate(), DIAS[d.getDay()]] : gran === 'mes' ? [MESES_LONGOS[d.getMonth()].slice(0, 3), d.getFullYear()] : [d.getDate(), MESES_LONGOS[d.getMonth()].slice(0, 3)];
function Historico({ baldes, gran, series, sel, onEscolher }) {
  const ref = useRef();
  const fim = baldes[baldes.length - 1].ini.getTime();
  // muitas colunas: a rolagem fica dentro do cartao e comeca no mais recente
  useEffect(() => {
    const el = ref.current, aoFim = () => { el.scrollLeft = el.scrollWidth; };
    const ro = new ResizeObserver(aoFim); ro.observe(el); aoFim();
    return () => ro.disconnect();
  }, [baldes.length, fim]);
  const max = Math.max(1, ...baldes.map(b => b.partes.reduce((s, n) => s + n, b.semResp)));
  const temSemResp = baldes.some(b => b.semResp);
  return html`<div class=${'en-h' + (baldes.length > 20 ? ' junto' : '')} ref=${ref}>${baldes.map((b, i) => {
      const k = chaveDia(b.ini);
      const partes = [...series.map((p, i) => ({ id: p.id, nome: p.name, cor: cor(p), n: b.partes[i] })), { id: 'nenhum', nome: 'Sem responsável', cor: SEM_RESP, n: b.semResp }].filter(x => x.n);
      const t = `${rotuloPeriodo(gran, b.ini, b.fim)}: ${plural(b.total, 'entrega', 'entregas')}${partes.length ? ' (' + partes.map(x => x.nome + ' ' + x.n).join(', ') + ')' : ''}`;
      let [l1, l2] = eixo(gran, b.ini);
      // com muitas colunas o mes so aparece quando muda
      if (baldes.length > 20 && i && baldes[i - 1].ini.getMonth() === b.ini.getMonth()) l2 = '\u00a0';
      return html`<button type="button" key=${gran + k} class="en-h-col" data-d=${k} aria-pressed=${String(sel === k)} aria-label=${t} title=${t} onClick=${() => onEscolher(gran, b.ini)}>
        <span class="en-h-area"><b class=${b.total ? '' : 'zero'}>${b.total}</b><span class="en-h-pilha">${partes.map(x => { const h = x.n / max * ALTURA; return html`<i key=${x.id} data-p=${x.id} style=${`height:${h}px;background:${x.cor};color:${textOn(x.cor)}`}>${h >= 13 ? x.n : ''}</i>`; })}</span></span>
        <span class="en-h-x"><span>${l1}</span><span>${l2}</span></span></button>`;
    })}</div>
    <div class="en-leg">
      ${series.map(p => html`<span key=${p.id}><span class="qd" style=${`background:${cor(p)}`}></span>${p.name}</span>`)}
      ${temSemResp ? html`<span><span class="qd" style=${`background:${SEM_RESP}`}></span>Sem responsável</span>` : null}
      ${series.length > 1 ? html`<span class="en-aviso">cartão com dois responsáveis aparece nos dois</span>` : null}
    </div>
    ${baldes.some(b => b.total) ? null : html`<p class="en-nota">Nenhuma entrega nesse intervalo.</p>`}`;
}
