// Entregas: o que cada um esta fazendo agora, a conta por projeto e quem concluiu o que no periodo. E a pagina dos socios.
// Fazendo = cartao na lista Em andamento; a fazer = o resto que nao foi concluido. Cartao com dois responsaveis conta para os dois.
// Entrega de uma pessoa = cartao concluido (entrega marcada ou na lista de concluidos) em que ela e membro.
import { html, useState, useEffect, useRef, useUI, Icon, Avatar, Avatars, openCard, fmtDate, boardColor, download, plural, parseRoute } from '../ui.js';
import { T, useStore, profiles, profile, boardsOpen, liveCards, isDone, isDoing, isInfo, activityOfCard } from '../store.js';

const PERIODOS = [[4, '4 semanas'], [8, '8 semanas'], [12, '3 meses'], [26, '6 meses'], [52, '12 meses']];
const DIA = 864e5;
const inicioSemana = d => { const x = new Date(d); x.setHours(0, 0, 0, 0); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; };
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

function prazo(c) {
  if (!c.due_at) return { k: 'sem', t: 'Sem prazo' };
  const atraso = Math.floor((new Date(c.done_at) - new Date(c.due_at)) / DIA);
  return atraso <= 0 ? { k: 'ok', t: 'No prazo' } : { k: 'atraso', t: `Atrasou ${plural(atraso, 'dia', 'dias')}` };
}

export default function EntregasView() {
  useStore(); useUI();
  const q = parseRoute().q;
  const [pessoa, setPessoa] = useState(q.get('p') || '');
  const [proj, setProj] = useState('');
  const [sem, setSem] = useState(8);
  const [aba, setAba] = useState('feitos');

  const boards = boardsOpen();
  const desde = inicioSemana(Date.now() - (sem - 1) * 7 * DIA);
  const ids = new Set(boards.map(b => b.id));
  const geral = [...T.cards.values()].filter(c => ids.has(c.board_id) && !c.is_template && !isInfo(c));
  const geralAberto = boards.flatMap(b => liveCards(b.id)).filter(c => !c.is_template && !isDone(c) && !isInfo(c)).sort(porEntrega);
  const doProj = c => !proj || c.board_id === proj;
  const todos = geral.filter(doProj);
  const daPessoa = c => !pessoa || (c.members || []).includes(pessoa);
  const feitos = todos.filter(c => isDone(c) && c.done_at && new Date(c.done_at) >= desde && daPessoa(c))
    .sort((a, b) => b.done_at.localeCompare(a.done_at));
  const semData = todos.filter(c => isDone(c) && !c.done_at && daPessoa(c)).length;
  const abertos = geralAberto.filter(c => doProj(c) && daPessoa(c));
  const fazendo = abertos.filter(isDoing), aFazer = abertos.filter(c => !isDoing(c));
  const atrasados = abertos.filter(atrasado);
  const comPrazo = feitos.filter(c => c.due_at), noPrazo = comPrazo.filter(c => prazo(c).k === 'ok');
  const ciclo = feitos.length ? Math.round(feitos.reduce((s, c) => s + dias(c.created_at, c.done_at), 0) / feitos.length) : null;

  // series
  const semanas = Array.from({ length: sem }, (_, i) => new Date(desde.getTime() + i * 7 * DIA));
  const porSemana = semanas.map(w => ({ w, n: feitos.filter(c => { const d = new Date(c.done_at); return d >= w && d < new Date(w.getTime() + 7 * DIA); }).length }));
  // conta por projeto: sempre todos os projetos (a linha escolhida filtra o resto da pagina)
  const porProjeto = boards.map(b => {
    const ab = geralAberto.filter(c => c.board_id === b.id && daPessoa(c)), ft = geral.filter(c => c.board_id === b.id && isDone(c) && daPessoa(c));
    return { b, fazendo: ab.filter(isDoing).length, aFazer: ab.filter(c => !isDoing(c)).length, atrasados: ab.filter(atrasado).length, semDono: ab.filter(c => !(c.members || []).length).length,
      periodo: ft.filter(c => c.done_at && new Date(c.done_at) >= desde).length, feitos: ft.length, total: ab.length + ft.length };
  }).filter(x => x.total || !pessoa);
  const soma = k => porProjeto.reduce((s, x) => s + x[k], 0);
  // nas maos de cada um agora
  const maos = (pessoa ? [profile(pessoa)].filter(Boolean) : profiles()).map(p => { const meus = abertos.filter(c => (c.members || []).includes(p.id)); return { p, fazendo: meus.filter(isDoing), aFazer: meus.filter(c => !isDoing(c)) }; });
  const semDono = pessoa ? [] : fazendo.filter(c => !(c.members || []).length);
  const verFila = id => { setPessoa(id); setAba('fila'); setTimeout(() => document.querySelector('.en-lista')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60); };
  const porPessoa = profiles().map(p => ({ id: p.id, nome: p.name, p, n: todos.filter(c => isDone(c) && c.done_at && new Date(c.done_at) >= desde && (c.members || []).includes(p.id)).length }));
  const p = profile(pessoa);
  const naAba = aba === 'fazendo' ? fazendo : aFazer;

  const csv = () => {
    const qq = v => '"' + String(v ?? '').replace(/"/g, '""') + '"';
    const head = ['Concluído em', 'Cartão', 'Projeto', 'Responsáveis', 'Concluído por', 'Prazo', 'Situação', 'Dias desde a criação'];
    const rows = feitos.map(c => { const pr = prazo(c); return [fmtDate(c.done_at, { year: true }), c.title, T.boards.get(c.board_id)?.name, (c.members || []).map(id => profile(id)?.name).join(', '), profile(c.done_by)?.name || '', c.due_at ? fmtDate(c.due_at, { year: true }) : '', pr.t, dias(c.created_at, c.done_at)]; });
    download(`entregas-${p ? p.name : 'equipe'}.csv`.toLowerCase(), '﻿' + [head, ...rows].map(r => r.map(qq).join(';')).join('\r\n'), 'text/csv;charset=utf-8');
  };

  return html`<div class="pagina en">
    <div class="pag-cab"><div class="cresce"><div class="rotulo-n"><b>07</b>Entregas</div><h1>${p ? 'Entregas de ' + p.name : 'Entregas da equipe'}</h1></div>
      <button class="bt" onClick=${csv} disabled=${!feitos.length}><${Icon} n="download" s=${15} />Exportar planilha</button></div>

    <div class="en-filtros">
      <div class="en-pessoas">
        <button class=${'en-p' + (!pessoa ? ' on' : '')} onClick=${() => setPessoa('')}><span class="av en-todos">${profiles().length}</span>Todos</button>
        ${profiles().map(x => html`<button key=${x.id} class=${'en-p' + (pessoa === x.id ? ' on' : '')} onClick=${() => setPessoa(x.id)}><${Avatar} p=${x} size=${24} title=${false} />${x.name}<span class="leg">${x.role}</span></button>`)}
      </div>
      <div class="linha-h">
        <select class="in in-p" value=${proj} onChange=${e => setProj(e.target.value)}><option value="">Todos os projetos</option>${boards.map(b => html`<option value=${b.id}>${b.name}</option>`)}</select>
        <select class="in in-p" value=${sem} onChange=${e => setSem(Number(e.target.value))}>${PERIODOS.map(([v, t]) => html`<option value=${v}>${t}</option>`)}</select>
      </div>
    </div>

    <div class="en-numeros">
      <div class="en-num"><b>${feitos.length}</b><span class="rot">Entregas no período</span><span class="leg">desde ${fmtDate(desde.toISOString(), { time: false })}</span></div>
      <div class="en-num"><b>${comPrazo.length ? Math.round(noPrazo.length / comPrazo.length * 100) + '%' : 'sem prazo'}</b><span class="rot">No prazo</span><span class="leg">${comPrazo.length ? `${noPrazo.length} de ${plural(comPrazo.length, 'entrega com prazo', 'entregas com prazo')}` : 'nenhuma entrega tinha data'}</span></div>
      <div class="en-num"><b>${ciclo == null ? '...' : plural(ciclo, 'dia', 'dias')}</b><span class="rot">Tempo médio</span><span class="leg">da criação do cartão à conclusão</span></div>
      <div class=${'en-num' + (atrasados.length ? ' alerta' : '')}><b>${fazendo.length}</b><span class="rot">Fazendo agora</span><span class="leg">mais ${aFazer.length} a fazer, ${atrasados.length ? html`<span class="en-st atraso"><${Icon} n="alert" s=${12} />${plural(atrasados.length, 'atrasado', 'atrasados')}</span>` : 'nenhum atrasado'}</span></div>
    </div>

    <div class="caixa en-maos-cx">
      <h2>${p ? 'Nas mãos de ' + p.name + ' agora' : 'Nas mãos de cada um agora'}</h2>
      <div class=${'en-maos' + (pessoa ? ' so' : '')}>${maos.map(m => html`<section key=${m.p.id} class="en-mao" data-p=${m.p.id}>
        <header><${Avatar} p=${m.p} size=${30} title=${false} /><div><b>${m.p.name}</b><span class="leg">${m.fazendo.length ? 'fazendo ' + m.fazendo.length : 'nada em andamento'}</span></div></header>
        <div class="en-mao-l">${(pessoa ? m.fazendo : m.fazendo.slice(0, 4)).map(c => html`<${Fazendo} key=${c.id} c=${c} eu=${m.p.id} />`)}</div>
        ${!pessoa && m.fazendo.length > 4 ? html`<button class="en-mais en-ver" onClick=${() => setPessoa(m.p.id)}>ver os ${m.fazendo.length} em andamento</button>` : null}
        ${m.aFazer.length ? html`<button class="en-mais en-fila" onClick=${() => verFila(m.p.id)}>mais ${m.aFazer.length} a fazer</button>` : null}
      </section>`)}</div>
      ${semDono.length ? html`<div class="en-semdono"><span class="en-st atraso"><${Icon} n="alert" s=${13} />Em andamento sem responsável (${semDono.length})</span>
        <div class="en-mao-l">${semDono.map(c => html`<${Fazendo} key=${c.id} c=${c} />`)}</div></div>` : null}
    </div>

    <div class="caixa en-proj">
      <h2>Tarefas por projeto${p ? ' de ' + p.name : ''}</h2>
      <div class="en-rola"><table class="en-tab"><thead><tr><th>Projeto</th><th class="n">Fazendo</th><th class="n">A fazer</th><th class="n">Atrasadas</th>${pessoa ? null : html`<th class="n">Sem responsável</th>`}<th class="n">Entregues no período</th><th>Concluído do total</th></tr></thead>
        <tbody>${porProjeto.map(x => html`<tr key=${x.b.id} data-b=${x.b.id} class=${proj === x.b.id ? 'on' : ''} title=${proj === x.b.id ? 'Mostrar todos os projetos' : 'Ver só este projeto'} onClick=${() => setProj(proj === x.b.id ? '' : x.b.id)}>
          <td class="t"><span class="qd" style=${`background:${boardColor(x.b)}`}></span> ${x.b.name}</td>
          <td class="n f">${x.fazendo}</td><td class="n">${x.aFazer}</td>
          <td class="n">${x.atrasados ? html`<span class="en-st atraso"><${Icon} n="alert" s=${12} />${x.atrasados}</span>` : 0}</td>
          ${pessoa ? null : html`<td class="n">${x.semDono}</td>`}<td class="n">${x.periodo}</td>
          <td><span class="en-prog"><span class="en-b-trilho"><i style=${`width:${x.total ? x.feitos / x.total * 100 : 0}%`}></i></span>${x.feitos} de ${x.total}</span></td></tr>`)}</tbody>
        <tfoot><tr><td>Total</td><td class="n">${soma('fazendo')}</td><td class="n">${soma('aFazer')}</td><td class="n">${soma('atrasados')}</td>${pessoa ? null : html`<td class="n">${soma('semDono')}</td>`}<td class="n">${soma('periodo')}</td><td>${soma('feitos')} de ${soma('total')}</td></tr></tfoot></table></div>
    </div>

    <div class="en-graficos">
      <div class="caixa en-g-larga"><h2>Entregas por semana</h2><${Colunas} dados=${porSemana} /></div>
      <div class="caixa"><h2>Entregas por pessoa</h2>
        <${Barras} dados=${porPessoa.map(x => ({ id: x.id, rot: html`<${Avatar} p=${x.p} size=${20} title=${false} />${x.nome}`, n: x.n, click: () => setPessoa(pessoa === x.id ? '' : x.id) }))} vazio="Nenhuma entrega no período." />
      </div>
    </div>

    <div class="caixa en-lista">
      <div class="linha-h" style="margin-bottom:8px">
        <div class="visoes"><button class=${aba === 'feitos' ? 'on' : ''} onClick=${() => setAba('feitos')}>Concluídos (${feitos.length})</button><button class=${aba === 'fazendo' ? 'on' : ''} onClick=${() => setAba('fazendo')}>Fazendo (${fazendo.length})</button><button class=${aba === 'fila' ? 'on' : ''} onClick=${() => setAba('fila')}>A fazer (${aFazer.length})</button></div>
        ${semData && aba === 'feitos' ? html`<span class="leg" style="margin-left:auto">${plural(semData, 'cartão concluído', 'cartões concluídos')} antes do histórico, sem data</span>` : null}
      </div>
      ${aba === 'feitos' ? (feitos.length ? html`<table class="en-tab"><thead><tr><th>Concluído em</th><th>Cartão</th><th>Projeto</th><th>Responsável</th><th>Concluído por</th><th>Prazo</th><th class="n">Dias</th></tr></thead>
        <tbody>${feitos.map(c => { const pr = prazo(c); const b = T.boards.get(c.board_id); return html`<tr key=${c.id} onClick=${() => openCard(c.id)}>
          <td class="dt">${fmtDate(c.done_at)}</td><td class="t">${c.title}</td>
          <td><span class="qd" style=${`background:${boardColor(b)}`}></span> ${b?.name}</td>
          <td><${Avatars} ids=${c.members || []} size=${22} max=${3} /></td>
          <td>${c.done_by ? html`<span class="linha-h" style="gap:6px"><${Avatar} id=${c.done_by} size=${22} />${profile(c.done_by)?.name}</span>` : html`<span class="leg">...</span>`}</td>
          <td><span class=${'en-st ' + pr.k}>${pr.k === 'ok' ? html`<${Icon} n="check" s=${12} />` : pr.k === 'atraso' ? html`<${Icon} n="alert" s=${12} />` : null}${pr.t}</span></td>
          <td class="n">${dias(c.created_at, c.done_at)}</td></tr>`; })}</tbody></table>`
        : html`<p class="vazio">Nenhuma entrega ${p ? 'de ' + p.name + ' ' : ''}neste período. Entrega conta quando o cartão vai para a lista de concluídos (Feito) ou tem a entrega marcada.</p>`)
      : (naAba.length ? html`<table class="en-tab"><thead><tr><th>Entrega</th><th>Cartão</th><th>Projeto</th><th>Lista</th><th>Responsável</th><th class="n">Sem mexer há</th></tr></thead>
        <tbody>${naAba.map(c => { const b = T.boards.get(c.board_id); const late = atrasado(c); return html`<tr key=${c.id} onClick=${() => openCard(c.id)}>
          <td class="dt">${c.due_at ? html`<span class=${'en-st ' + (late ? 'atraso' : 'sem')}>${late ? html`<${Icon} n="alert" s=${12} />` : null}${fmtDate(c.due_at, { time: false })}</span>` : html`<span class="leg">sem data</span>`}</td>
          <td class="t">${c.title}</td><td><span class="qd" style=${`background:${boardColor(b)}`}></span> ${b?.name}</td>
          <td>${T.lists.get(c.list_id)?.name}</td><td><${Avatars} ids=${c.members || []} size=${22} max=${3} /></td>
          <td class="n">${plural(dias(ultimoMov(c), Date.now()), 'dia', 'dias')}</td></tr>`; })}</tbody></table>`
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

// ---------- graficos (SVG proprio, uma cor so: Azul) ----------
function useLargura() {
  const ref = useRef(); const [w, setW] = useState(600);
  useEffect(() => { if (!ref.current) return; const ro = new ResizeObserver(e => setW(Math.max(260, Math.floor(e[0].contentRect.width)))); ro.observe(ref.current); return () => ro.disconnect(); }, []);
  return [ref, w];
}
function Colunas({ dados }) {
  const [ref, w] = useLargura();
  const [hov, setHov] = useState(null);
  const h = 210, top = 14, bot = 26, left = 30, right = 8;
  const max = Math.max(1, ...dados.map(d => d.n));
  const passo = max <= 4 ? 1 : max <= 10 ? 2 : Math.ceil(max / 5);
  const teto = Math.ceil(max / passo) * passo;
  const iw = w - left - right, ih = h - top - bot;
  const bw = iw / dados.length, larg = Math.min(34, bw * 0.62);
  const y = v => top + ih - (v / teto) * ih;
  const ticks = []; for (let v = 0; v <= teto; v += passo) ticks.push(v);
  const total = dados.reduce((s, d) => s + d.n, 0);
  const rotulo = (d, i) => dados.length <= 12 || i % Math.ceil(dados.length / 12) === 0 ? `${d.w.getDate()}/${d.w.getMonth() + 1}` : '';
  return html`<div class="en-g" ref=${ref}>
    ${!total ? html`<p class="vazio" style="padding:40px 0">Nenhuma entrega no período.</p>` : html`
    <svg width=${w} height=${h} role="img" aria-label="Entregas por semana">
      ${ticks.map(v => html`<g key=${v}><line x1=${left} x2=${w - right} y1=${y(v)} y2=${y(v)} class=${v ? 'grade' : 'base'} /><text x=${left - 6} y=${y(v) + 4} class="eixo" text-anchor="end">${v}</text></g>`)}
      ${dados.map((d, i) => { const x = left + i * bw + (bw - larg) / 2; const hh = y(0) - y(d.n); return html`<g key=${i}>
        <rect x=${left + i * bw} y=${top} width=${bw} height=${ih} fill="transparent" onMouseEnter=${() => setHov(i)} onMouseLeave=${() => setHov(null)} />
        ${d.n ? html`<path class=${'col' + (hov === i ? ' on' : '')} d=${`M${x},${y(0)} V${y(d.n) + Math.min(4, hh)} q0,-${Math.min(4, hh)} ${Math.min(4, larg / 2)},-${Math.min(4, hh)} H${x + larg - Math.min(4, larg / 2)} q${Math.min(4, larg / 2)},0 ${Math.min(4, larg / 2)},${Math.min(4, hh)} V${y(0)} Z`} pointer-events="none" />` : null}
        <text x=${left + i * bw + bw / 2} y=${h - 8} class="eixo" text-anchor="middle">${rotulo(d, i)}</text></g>`; })}
    </svg>
    ${hov != null ? html`<div class="en-tip" style=${`left:${Math.min(w - 150, Math.max(0, left + hov * bw + bw / 2 - 70))}px;top:${Math.max(0, y(dados[hov].n) - 52)}px`}>
      <b>${plural(dados[hov].n, 'entrega', 'entregas')}</b><span>semana de ${fmtDate(dados[hov].w.toISOString(), { time: false })}</span></div>` : null}`}
  </div>`;
}
function Barras({ dados, vazio }) {
  const max = Math.max(1, ...dados.map(d => d.n));
  if (!dados.some(d => d.n)) return html`<p class="vazio" style="padding:40px 0">${vazio}</p>`;
  return html`<div class="en-barras">${dados.map(d => html`<div key=${d.id} class=${'en-b' + (d.click ? ' clic' : '')} onClick=${d.click} title=${plural(d.n, 'entrega', 'entregas')}>
    <span class="en-b-rot">${d.rot}</span><span class="en-b-trilho"><i style=${`width:${d.n ? Math.max(2, d.n / max * 100) : 0}%`}></i></span><span class="en-b-n">${d.n}</span></div>`)}</div>`;
}
