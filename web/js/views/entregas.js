// Entregas: quem concluiu o que, por pessoa, projeto e periodo. Feito para acompanhar o desenvolvedor.
// Entrega de uma pessoa = cartao concluido (entrega marcada ou na lista de concluidos) em que ela e membro.
import { html, useState, useEffect, useRef, useUI, Icon, Avatar, Avatars, openCard, fmtDate, boardColor, download, plural, parseRoute } from '../ui.js';
import { T, useStore, profiles, profile, boardsOpen, liveCards, isDone, activityOfCard } from '../store.js';

const PERIODOS = [[4, '4 semanas'], [8, '8 semanas'], [12, '3 meses'], [26, '6 meses'], [52, '12 meses']];
const DIA = 864e5;
const inicioSemana = d => { const x = new Date(d); x.setHours(0, 0, 0, 0); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; };
// ultima movimentacao real do cartao (o historico tem as datas do Trello; updated_at da importacao nao serve)
const ultimoMov = c => (activityOfCard(c.id)[0] || {}).created_at || c.created_at;
const dias = (a, b) => Math.max(0, Math.round((new Date(b) - new Date(a)) / DIA));

function prazo(c) {
  if (!c.due_at) return { k: 'sem', t: 'Sem prazo' };
  const atraso = Math.floor((new Date(c.done_at) - new Date(c.due_at)) / DIA);
  return atraso <= 0 ? { k: 'ok', t: 'No prazo' } : { k: 'atraso', t: `Atrasou ${plural(atraso, 'dia', 'dias')}` };
}

export default function EntregasView() {
  useStore(); useUI();
  const q = parseRoute().q;
  const dev = profiles().find(p => p.role === 'Desenvolvedor');
  const [pessoa, setPessoa] = useState(q.get('p') || (dev ? dev.id : ''));
  const [proj, setProj] = useState('');
  const [sem, setSem] = useState(8);
  const [aba, setAba] = useState('feitos');

  const boards = boardsOpen();
  const desde = inicioSemana(Date.now() - (sem - 1) * 7 * DIA);
  const todos = (proj ? [proj] : boards.map(b => b.id)).flatMap(id => [...T.cards.values()].filter(c => c.board_id === id && !c.is_template));
  const daPessoa = c => !pessoa || (c.members || []).includes(pessoa);
  const feitos = todos.filter(c => isDone(c) && c.done_at && new Date(c.done_at) >= desde && daPessoa(c))
    .sort((a, b) => b.done_at.localeCompare(a.done_at));
  const semData = todos.filter(c => isDone(c) && !c.done_at && daPessoa(c)).length;
  const abertos = (proj ? [proj] : boards.map(b => b.id)).flatMap(id => liveCards(id)).filter(c => !isDone(c) && daPessoa(c))
    .sort((a, b) => (a.due_at || '9').localeCompare(b.due_at || '9'));
  const atrasados = abertos.filter(c => c.due_at && new Date(c.due_at) < Date.now());
  const comPrazo = feitos.filter(c => c.due_at), noPrazo = comPrazo.filter(c => prazo(c).k === 'ok');
  const ciclo = feitos.length ? Math.round(feitos.reduce((s, c) => s + dias(c.created_at, c.done_at), 0) / feitos.length) : null;

  // series
  const semanas = Array.from({ length: sem }, (_, i) => new Date(desde.getTime() + i * 7 * DIA));
  const porSemana = semanas.map(w => ({ w, n: feitos.filter(c => { const d = new Date(c.done_at); return d >= w && d < new Date(w.getTime() + 7 * DIA); }).length }));
  const porProjeto = boards.filter(b => !proj || b.id === proj).map(b => ({ id: b.id, nome: b.name, cor: boardColor(b), n: feitos.filter(c => c.board_id === b.id).length })).filter(x => x.n).sort((a, b) => b.n - a.n);
  const porPessoa = profiles().map(p => ({ id: p.id, nome: p.name, p, n: todos.filter(c => isDone(c) && c.done_at && new Date(c.done_at) >= desde && (c.members || []).includes(p.id)).length }));
  const p = profile(pessoa);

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
      <div class=${'en-num' + (atrasados.length ? ' alerta' : '')}><b>${abertos.length}</b><span class="rot">Na fila agora</span><span class="leg">${atrasados.length ? html`<span class="en-st atraso"><${Icon} n="alert" s=${12} />${plural(atrasados.length, 'atrasado', 'atrasados')}</span>` : 'nenhum atrasado'}</span></div>
    </div>

    <div class="en-graficos">
      <div class="caixa en-g-larga"><h2>Entregas por semana</h2><${Colunas} dados=${porSemana} /></div>
      <div class="caixa"><h2>${pessoa ? 'Por projeto' : 'Por pessoa'}</h2>
        ${pessoa ? html`<${Barras} dados=${porProjeto.map(x => ({ id: x.id, rot: html`<span class="qd" style=${`background:${x.cor}`}></span>${x.nome}`, n: x.n }))} vazio="Nenhuma entrega no período." />`
          : html`<${Barras} dados=${porPessoa.map(x => ({ id: x.id, rot: html`<${Avatar} p=${x.p} size=${20} title=${false} />${x.nome}`, n: x.n, click: () => setPessoa(x.id) }))} vazio="Nenhuma entrega no período." />`}
      </div>
    </div>

    <div class="caixa en-lista">
      <div class="linha-h" style="margin-bottom:8px">
        <div class="visoes"><button class=${aba === 'feitos' ? 'on' : ''} onClick=${() => setAba('feitos')}>Concluídos (${feitos.length})</button><button class=${aba === 'fila' ? 'on' : ''} onClick=${() => setAba('fila')}>Na fila (${abertos.length})</button></div>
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
      : (abertos.length ? html`<table class="en-tab"><thead><tr><th>Entrega</th><th>Cartão</th><th>Projeto</th><th>Lista</th><th>Responsável</th><th class="n">Sem mexer há</th></tr></thead>
        <tbody>${abertos.map(c => { const b = T.boards.get(c.board_id); const late = c.due_at && new Date(c.due_at) < Date.now(); return html`<tr key=${c.id} onClick=${() => openCard(c.id)}>
          <td class="dt">${c.due_at ? html`<span class=${'en-st ' + (late ? 'atraso' : 'sem')}>${late ? html`<${Icon} n="alert" s=${12} />` : null}${fmtDate(c.due_at, { time: false })}</span>` : html`<span class="leg">sem data</span>`}</td>
          <td class="t">${c.title}</td><td><span class="qd" style=${`background:${boardColor(b)}`}></span> ${b?.name}</td>
          <td>${T.lists.get(c.list_id)?.name}</td><td><${Avatars} ids=${c.members || []} size=${22} max=${3} /></td>
          <td class="n">${plural(dias(ultimoMov(c), Date.now()), 'dia', 'dias')}</td></tr>`; })}</tbody></table>`
        : html`<p class="vazio">Nada na fila${p ? ' com ' + p.name : ''}.</p>`)}
    </div>
  </div>`;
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
