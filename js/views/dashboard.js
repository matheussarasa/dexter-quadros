// Painel: numeros do topo e graficos em SVG desenhados a mao (sem biblioteca).
// Clicar numa barra aplica o filtro correspondente e abre o quadro do projeto (na visao geral so aplica o filtro).
import { html, useState, useRef, useLayoutEffect, useUI, Avatar, openBoard, dueState, fmtDate, plural, boardColor } from '../ui.js';
import { useStore, profiles, listsOf, labelsOf, boardsOpen, T } from '../store.js';
import { visibleCards, getFilter, setFilter, clearFilter, filterActive, filterCount } from '../filters.js';
import { LABEL_COLORS, textOn } from '../consts.js';

const DAY = 864e5;
const BUCKETS = [
  { k: 'feito', nome: 'Concluído', cor: 'var(--verde)', filtro: { due: ['done'] } },
  { k: 'atrasado', nome: 'Atrasado', cor: 'var(--vermelho)', filtro: { due: ['overdue'] } },
  { k: 'semana', nome: 'Vence na semana', cor: 'var(--amarelo)', filtro: { due: ['week'] } },
  { k: 'depois', nome: 'Mais tarde', cor: 'var(--azul)', filtro: null },
  { k: 'sem', nome: 'Sem data', cor: 'var(--nevoa)', filtro: { due: ['none'] } },
];
const labelKey = l => (l.name || '').trim().toLowerCase() || 'cor:' + l.color;

// largura real do bloco, para desenhar o SVG em pixels (texto sempre 12px)
function useWidth() {
  const ref = useRef(), [w, setW] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current; if (!el) return;
    const f = () => setW(Math.floor(el.clientWidth));
    f();
    const ro = new ResizeObserver(f); ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w];
}
function Grafico({ draw }) {
  const [ref, w] = useWidth();
  return html`<div class="pn-graf" ref=${ref}>${w > 0 ? draw(w) : null}</div>`;
}

// quebra o rotulo em ate 2 linhas
function wrap(s, max) {
  s = String(s || '');
  if (s.length <= max) return [s];
  const words = s.split(/\s+/), lines = [''];
  for (const wd of words) {
    const cur = lines[lines.length - 1];
    if (!cur) lines[lines.length - 1] = wd;
    else if ((cur + ' ' + wd).length <= max) lines[lines.length - 1] = cur + ' ' + wd;
    else lines.push(wd);
  }
  if (lines.length > 2) { lines.length = 2; lines[1] = lines[1].slice(0, max - 1).replace(/\s+\S*$/, '') + '…'; }
  lines.forEach((l, i) => { if (l.length > max) lines[i] = l.slice(0, max - 1) + '…'; });
  return lines;
}

// barras horizontais. itens: {key, label, value, color, avatar:{color, ini}, onClick, title}
function Barras({ items, w }) {
  const labelW = Math.min(230, Math.round(w * 0.42)), padR = 46, bx = labelW, bw = Math.max(40, w - labelW - padR);
  const maxChars = Math.floor((labelW - (items.some(i => i.avatar) ? 34 : 10)) / 6.4);
  const max = Math.max(1, ...items.map(i => i.value));
  let y = 0;
  const rows = items.map(it => {
    const lines = wrap(it.label, maxChars), rh = lines.length > 1 ? 42 : 32, top = y; y += rh;
    return { it, lines, rh, top };
  });
  return html`<svg class="pn-svg" width=${w} height=${y + 2} role="img">
    ${rows.map(({ it, lines, rh, top }) => {
      const len = it.value ? Math.max(3, Math.round(it.value / max * bw)) : 0, cy = top + rh / 2, tx = it.avatar ? 34 : 8;
      return html`<g key=${it.key} class=${'pn-lin' + (it.onClick ? ' clic' : '')} tabindex=${it.onClick ? 0 : null} role=${it.onClick ? 'button' : null}
        onClick=${it.onClick} onKeyDown=${it.onClick ? (e => { if (e.key === 'Enter') it.onClick(); }) : null}>
        <title>${it.title || `${it.label}: ${it.value}`}</title>
        <rect class="pn-hit" x="0" y=${top + 1} width=${w} height=${rh - 2} rx="6" />
        ${it.avatar ? html`<circle cx="19" cy=${cy} r="11" fill=${it.avatar.color} /><text class="pn-ini" x="19" y=${cy + 3.5} text-anchor="middle" fill=${textOn(it.avatar.color)}>${it.avatar.ini}</text>` : null}
        <text class="pn-rot" x=${tx} y=${cy - (lines.length - 1) * 7 + 4}>${lines.map((l, i) => html`<tspan key=${i} x=${tx} dy=${i ? 14 : 0}>${l}</tspan>`)}</text>
        ${len ? html`<rect x=${bx} y=${cy - 8} width=${len} height="16" rx="4" fill=${it.color} />` : null}
        <text class="pn-val" x=${bx + len + 8} y=${cy + 4}>${it.value}</text>
      </g>`;
    })}
  </svg>`;
}

// rosca: segs {k, nome, cor, value, onClick}
function Rosca({ segs, total }) {
  const R = 68, SW = 26, C = 2 * Math.PI * R, S = 190;
  const vis = segs.filter(s => s.value > 0);
  let off = 0;
  return html`<svg class="pn-svg pn-rosca-svg" width=${S} height=${S} viewBox=${`0 0 ${S} ${S}`} role="img">
    <circle cx=${S / 2} cy=${S / 2} r=${R} fill="none" stroke="var(--linha)" stroke-width=${SW} />
    <g transform=${`rotate(-90 ${S / 2} ${S / 2})`}>
      ${vis.map(s => {
        const len = s.value / total * C, gap = vis.length > 1 ? 2 : 0, o = off; off += len;
        return html`<circle key=${s.k} class=${'pn-seg' + (s.onClick ? ' clic' : '')} cx=${S / 2} cy=${S / 2} r=${R} fill="none" stroke=${s.cor} stroke-width=${SW}
          stroke-dasharray=${`${Math.max(0.5, len - gap)} ${C - Math.max(0.5, len - gap)}`} stroke-dashoffset=${-o} onClick=${s.onClick}><title>${s.nome}: ${s.value}</title></circle>`;
      })}
    </g>
    <text class="pn-tot" x=${S / 2} y=${S / 2 + 4} text-anchor="middle">${total}</text>
    <text class="pn-rot" x=${S / 2} y=${S / 2 + 22} text-anchor="middle">${total === 1 ? 'cartão' : 'cartões'}</text>
  </svg>`;
}

// colunas (concluidos por semana)
function Colunas({ cols, w }) {
  const H = 200, L = 30, R = 6, T0 = 22, B = 30, iw = w - L - R, ih = H - T0 - B;
  const mx = Math.max(1, ...cols.map(c => c.value));
  const step = [1, 2, 5, 10, 20, 25, 50, 100, 200, 500].find(s => mx / s <= 4) || 1000;
  const top = Math.ceil(mx / step) * step, ticks = [];
  for (let v = 0; v <= top; v += step) ticks.push(v);
  const cw = iw / cols.length, bw = Math.min(34, cw * 0.55);
  const yv = v => T0 + ih - v / top * ih;
  return html`<svg class="pn-svg" width=${w} height=${H} role="img">
    ${ticks.map(v => html`<g key=${v}><line x1=${L} x2=${w - R} y1=${yv(v)} y2=${yv(v)} class=${v ? 'pn-gr' : 'pn-base'} /><text class="pn-eixo" x=${L - 6} y=${yv(v) + 4} text-anchor="end">${v}</text></g>`)}
    ${cols.map((c, i) => {
      const x = L + i * cw + (cw - bw) / 2, hh = c.value / top * ih;
      return html`<g key=${c.k}><title>${c.title}</title>
        ${c.value ? html`<rect x=${x} y=${yv(c.value)} width=${bw} height=${hh} rx="4" fill="var(--verde)" />` : null}
        <text class="pn-val" x=${x + bw / 2} y=${yv(c.value) - 6} text-anchor="middle">${c.value}</text>
        <text class=${'pn-eixo' + (c.atual ? ' atual' : '')} x=${x + bw / 2} y=${H - 10} text-anchor="middle">${c.label}</text></g>`;
    })}
  </svg>`;
}

function Kpi({ n, rot, cor, onClick, dica }) {
  const Tag = onClick ? 'button' : 'div';
  return html`<${Tag} class=${'pn-kpi caixa' + (onClick ? ' clic' : '')} style=${`--c:${cor}`} onClick=${onClick} title=${dica || null}>
    <b class="pn-num">${n}</b><span class="rot">${rot}</span></${Tag}>`;
}

export default function DashboardView({ board }) {
  useStore();
  useUI();
  const bid = board ? board.id : null;
  const f = getFilter(bid);
  const cards = visibleCards(bid);
  const now = Date.now();
  const abertos = cards.filter(c => !c.due_done).length;
  const atrasados = cards.filter(c => dueState(c) === 'atrasado').length;
  const sete = cards.filter(c => c.due_at && !c.due_done && +new Date(c.due_at) >= now && +new Date(c.due_at) < now + 7 * DAY).length;
  const conc30 = cards.filter(c => c.due_done && c.done_at && now - +new Date(c.done_at) <= 30 * DAY).length;

  // aplica o filtro (so aquele criterio) e, num projeto, abre o quadro
  const apply = patch => () => {
    setFilter(bid, { q: '', members: [], labels: [], due: [], mode: 'any', ...patch });
    if (board) openBoard(board.id, 'quadro');
  };

  // ----- por lista (projeto) ou por projeto (visao geral)
  let blocoA;
  if (board) {
    const items = listsOf(board.id).map(l => ({ key: l.id, label: l.name, value: cards.filter(c => c.list_id === l.id).length, color: 'var(--azul)', onClick: () => openBoard(board.id, 'quadro'), title: `${l.name}: abrir o quadro` }));
    blocoA = { titulo: 'Cartões por lista', items };
  } else {
    const items = boardsOpen().map(b => ({ key: b.id, label: b.name, value: cards.filter(c => c.board_id === b.id).length, color: boardColor(b), onClick: () => openBoard(b.id), title: `${b.name}: abrir o projeto` }));
    blocoA = { titulo: 'Cartões por projeto', items };
  }

  // ----- por membro
  const memItems = profiles().map(p => ({
    key: p.id, label: p.name, value: cards.filter(c => (c.members || []).includes(p.id)).length, color: 'var(--azul)',
    avatar: { color: p.color || '#302D7D', ini: p.initials || p.name.slice(0, 2).toUpperCase() },
    onClick: apply({ members: [p.id] }), title: `${p.name} (${p.role}): filtrar`,
  }));
  const semMem = cards.filter(c => !(c.members || []).length).length;
  if (semMem) memItems.push({ key: 'none', label: 'Sem membro', value: semMem, color: 'var(--nevoa)', onClick: apply({ members: ['none'] }), title: 'Sem membro: filtrar' });

  // ----- por etiqueta (na visao geral junta as de mesmo nome entre projetos)
  const groups = new Map();
  for (const b of board ? [board] : boardsOpen()) for (const l of labelsOf(b.id)) {
    const k = labelKey(l);
    if (!groups.has(k)) groups.set(k, { key: k, ids: [], label: l.name || LABEL_COLORS[l.color]?.name || '', color: LABEL_COLORS[l.color]?.hex || '#94A3B8', value: 0 });
    groups.get(k).ids.push(l.id);
  }
  let semEtq = 0;
  for (const c of cards) {
    const ks = [...new Set((c.labels || []).map(id => T.labels.get(id)).filter(Boolean).map(labelKey))];
    if (!ks.length) semEtq++;
    ks.forEach(k => { const g = groups.get(k); if (g) g.value++; });
  }
  const etqItems = [...groups.values()].filter(g => g.value > 0).sort((a, b) => b.value - a.value || a.label.localeCompare(b.label)).map(g => ({ ...g, onClick: apply({ labels: g.ids }), title: `${g.label}: filtrar` }));
  if (semEtq) etqItems.push({ key: 'none', label: 'Sem etiqueta', value: semEtq, color: 'var(--nevoa)', onClick: apply({ labels: ['none'] }), title: 'Sem etiqueta: filtrar' });

  // ----- entregas
  const cnt = Object.fromEntries(BUCKETS.map(b => [b.k, 0]));
  for (const c of cards) {
    let k;
    if (c.due_done) k = 'feito';
    else if (!c.due_at) k = 'sem';
    else { const d = +new Date(c.due_at); k = d < now ? 'atrasado' : d < now + 7 * DAY ? 'semana' : 'depois'; }
    cnt[k]++;
  }
  const segs = BUCKETS.map(b => ({ ...b, value: cnt[b.k], onClick: b.filtro ? apply(b.filtro) : null }));

  // ----- concluidos por semana (8 semanas, segunda a domingo)
  const hoje = new Date(); hoje.setHours(0, 0, 0, 0);
  const seg0 = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() - ((hoje.getDay() + 6) % 7));
  const cols = [];
  for (let i = 7; i >= 0; i--) {
    const ini = new Date(seg0.getFullYear(), seg0.getMonth(), seg0.getDate() - 7 * i), fim = new Date(ini.getFullYear(), ini.getMonth(), ini.getDate() + 7);
    const n = cards.filter(c => c.done_at && +new Date(c.done_at) >= +ini && +new Date(c.done_at) < +fim).length;
    const lab = fmtDate(ini.toISOString(), { time: false, year: false });
    cols.push({ k: +ini, value: n, label: lab, atual: i === 0, title: `Semana de ${lab}: ${plural(n, 'concluído', 'concluídos')}` });
  }

  // ----- quem faz o que (visao geral)
  const boards = boardsOpen(), pessoas = profiles();
  const open = cards.filter(c => !c.due_done);
  const cell = (b, p) => open.filter(c => c.board_id === b.id && (p === 'none' ? !(c.members || []).length : (c.members || []).includes(p))).length;
  const irCelula = (b, p) => () => {
    setFilter(b.id, { q: '', members: [p], labels: [], due: [], mode: 'any' });
    openBoard(b.id, 'quadro');
  };

  if (!cards.length && !filterActive(f)) return html`<div class="pn"><div class="vazio">Sem cartões para mostrar.</div></div>`;

  return html`<div class="pn">
    ${filterActive(f) ? html`<div class="pn-filtro"><span>Filtro ativo (${filterCount(f)}): os números abaixo consideram só os cartões filtrados.</span>
      <button class="bt bt-sm" onClick=${() => clearFilter(bid)}>Limpar filtro</button></div>` : null}
    <div class="pn-kpis">
      <${Kpi} n=${abertos} rot="Cartões abertos" cor="var(--azul)" />
      <${Kpi} n=${atrasados} rot="Atrasados" cor="var(--vermelho)" onClick=${atrasados ? apply({ due: ['overdue'] }) : null} dica="Filtrar os atrasados" />
      <${Kpi} n=${sete} rot="Vencem em 7 dias" cor="var(--amarelo)" onClick=${sete ? apply({ due: ['week'] }) : null} dica="Filtrar os que vencem na semana" />
      <${Kpi} n=${conc30} rot="Concluídos em 30 dias" cor="var(--verde)" />
    </div>
    <div class="pn-grade">
      <section class="caixa pn-bloco"><h2>${blocoA.titulo}</h2>
        <${Grafico} draw=${w => html`<${Barras} items=${blocoA.items} w=${w} />`} /></section>
      <section class="caixa pn-bloco"><h2>Cartões por membro</h2>
        <${Grafico} draw=${w => html`<${Barras} items=${memItems} w=${w} />`} /></section>
      <section class="caixa pn-bloco"><h2>Cartões por etiqueta</h2>
        ${etqItems.length ? html`<${Grafico} draw=${w => html`<${Barras} items=${etqItems} w=${w} />`} />` : html`<div class="vazio">Sem etiquetas.</div>`}</section>
      <section class="caixa pn-bloco"><h2>Entregas</h2>
        <div class="pn-rosca">
          <${Rosca} segs=${segs} total=${cards.length} />
          <ul class="pn-leg">${segs.map(s => html`<li key=${s.k} class=${s.onClick ? 'clic' : ''} onClick=${s.onClick} title=${s.onClick ? 'Filtrar' : ''}>
            <i style=${'background:' + s.cor}></i><span>${s.nome}</span><b>${s.value}</b><span class="leg">${cards.length ? Math.round(s.value / cards.length * 100) + '%' : ''}</span></li>`)}</ul>
        </div></section>
      <section class="caixa pn-bloco pn-largo"><h2>Concluídos por semana</h2><div class="pn-nota leg">Últimas 8 semanas, pela data de conclusão do cartão.</div>
        <${Grafico} draw=${w => html`<${Colunas} cols=${cols} w=${w} />`} /></section>
      ${board ? null : html`<section class="caixa pn-bloco pn-largo"><h2>Quem faz o quê</h2><div class="pn-nota leg">Cartões abertos de cada pessoa em cada projeto. Clique numa célula para ver esses cartões.</div>
        <div class="pn-tab-w"><table class="pn-tab">
          <thead><tr><th>Projeto</th>${pessoas.map(p => html`<th key=${p.id}><span class="pn-pe"><${Avatar} p=${p} size=${22} /> ${p.name}</span></th>`)}<th>Sem responsável</th><th>Total</th></tr></thead>
          <tbody>${boards.map(b => {
            const vals = pessoas.map(p => cell(b, p.id)), sem = cell(b, 'none'), tot = open.filter(c => c.board_id === b.id).length;
            return html`<tr key=${b.id}>
              <th><button class="pn-proj" onClick=${() => openBoard(b.id)}><i class="qd" style=${'background:' + boardColor(b)}></i>${b.name}</button></th>
              ${pessoas.map((p, i) => html`<td key=${p.id}>${vals[i] ? html`<button class="pn-cel" onClick=${irCelula(b, p.id)} title=${`${p.name} em ${b.name}`}>${vals[i]}</button>` : html`<span class="pn-zero">0</span>`}</td>`)}
              <td>${sem ? html`<button class="pn-cel" onClick=${irCelula(b, 'none')} title=${`Sem responsável em ${b.name}`}>${sem}</button>` : html`<span class="pn-zero">0</span>`}</td>
              <td class="pn-tt">${tot}</td></tr>`;
          })}</tbody>
          <tfoot><tr><th>Total</th>${pessoas.map(p => html`<td key=${p.id} class="pn-tt">${open.filter(c => (c.members || []).includes(p.id)).length}</td>`)}<td class="pn-tt">${open.filter(c => !(c.members || []).length).length}</td><td class="pn-tt">${open.length}</td></tr></tfoot>
        </table></div></section>`}
    </div>
  </div>`;
}
