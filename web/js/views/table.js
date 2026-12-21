// Visao Tabela (como a Table view do Trello Premium): uma linha por cartao, colunas editaveis no lugar,
// ordenar pelo cabecalho, agrupar, adicionar cartao e exportar CSV.
import { html, useState, useEffect, useRef, useUI, Icon, Avatars, Avatar, LabelPill, boardColor, openPop, closePop, toast, openCard, openBoard, fmtDate, dueState, toLocalInput, fromLocalInput, plural, normTxt, download } from '../ui.js';
import { useStore, T, profiles, listsOf, labelsOf, fieldsOf, checkProgress, boardsOpen } from '../store.js';
import { visibleCards } from '../filters.js';
import { moveCard, toggleCardLabel, toggleCardMember, updateCard, setCardField, createCard } from '../actions.js';
import { LABEL_COLORS, labelStyle } from '../consts.js';

const GROUPS = [['none', 'Nenhum'], ['list', 'Lista'], ['member', 'Membro'], ['label', 'Etiqueta'], ['due', 'Entrega (semana)']];
const labelText = l => l.name || LABEL_COLORS[l.color]?.name || 'Sem nome';
const optColor = o => (o && o.color && LABEL_COLORS[o.color] ? o.color : null);

// ---------- comparacao e valores de ordenacao ----------
function cmp(a, b) {
  if (Array.isArray(a)) { for (let i = 0; i < a.length; i++) { const r = cmp(a[i], b[i]); if (r) return r; } return 0; }
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  return String(a).localeCompare(String(b), 'pt-BR', { numeric: true });
}
function sortVal(c, col, boardIdx) {
  switch (col.id) {
    case 'card': return normTxt(c.title);
    case 'list': { const l = T.lists.get(c.list_id); return [boardIdx.get(c.board_id) ?? 0, l ? l.pos : 0]; }
    case 'board': return normTxt(T.boards.get(c.board_id)?.name);
    case 'labels': { const s = (c.labels || []).map(id => T.labels.get(id)).filter(Boolean).map(l => normTxt(labelText(l))).join(' '); return s || null; }
    case 'members': { const s = (c.members || []).map(id => T.profiles.get(id)?.name || '').join(' '); return s ? normTxt(s) : null; }
    case 'due': return c.due_at || null;
    case 'check': { const p = checkProgress(c.id); return p.total ? p.done / p.total : null; }
    default: {
      const f = col.field, v = c.fields?.[f.id];
      if (f.type === 'checkbox') return v ? 1 : 0;
      if (v == null || v === '') return null;
      if (f.type === 'number') return Number(v);
      if (f.type === 'list') return normTxt((f.options || []).find(o => o.id === v)?.text);
      return f.type === 'text' ? normTxt(v) : String(v);
    }
  }
}

// ---------- agrupamento ----------
function weekStart(iso) { const d = new Date(iso); return new Date(d.getFullYear(), d.getMonth(), d.getDate() - d.getDay()); }
const dayKey = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
function groupRows(rows, mode, board) {
  if (mode === 'none') return [{ key: 'tudo', rows }];
  const gen = !board;
  const boardName = id => T.boards.get(id)?.name || '';
  if (mode === 'list') {
    const m = new Map();
    for (const c of rows) { if (!m.has(c.list_id)) m.set(c.list_id, []); m.get(c.list_id).push(c); }
    const bi = new Map(boardsOpen().map((b, i) => [b.id, i]));
    return [...m].map(([id, rs]) => ({ key: 'l:' + id, title: T.lists.get(id)?.name || 'Sem lista', sub: gen ? boardName(rs[0].board_id) : '', rows: rs, ord: [bi.get(rs[0].board_id) ?? 0, T.lists.get(id)?.pos ?? 0] }))
      .sort((a, b) => cmp(a.ord, b.ord));
  }
  if (mode === 'member') {
    const out = profiles().map(p => ({ key: 'm:' + p.id, title: p.name, avatar: p.id, sub: p.role, rows: rows.filter(c => (c.members || []).includes(p.id)) }));
    out.push({ key: 'm:none', title: 'Sem membro', rows: rows.filter(c => !(c.members || []).length) });
    return out.filter(g => g.rows.length);
  }
  if (mode === 'label') {
    const bi = new Map(boardsOpen().map((b, i) => [b.id, i]));
    const ls = [...T.labels.values()].filter(l => bi.has(l.board_id) && (!board || l.board_id === board.id))
      .sort((a, b) => (bi.get(a.board_id) - bi.get(b.board_id)) || ((a.pos || 0) - (b.pos || 0)));
    const out = ls.map(l => ({ key: 'e:' + l.id, title: labelText(l), pill: l, sub: gen ? boardName(l.board_id) : '', rows: rows.filter(c => (c.labels || []).includes(l.id)) }));
    out.push({ key: 'e:none', title: 'Sem etiqueta', rows: rows.filter(c => !(c.labels || []).length) });
    return out.filter(g => g.rows.length);
  }
  // entrega por semana (domingo a sabado)
  const m = new Map(); const none = [];
  for (const c of rows) {
    if (!c.due_at) { none.push(c); continue; }
    const s = weekStart(c.due_at), k = dayKey(s);
    if (!m.has(k)) m.set(k, { s, rs: [] });
    m.get(k).rs.push(c);
  }
  const thisWeek = dayKey(weekStart(new Date().toISOString()));
  const out = [...m].sort((a, b) => a[0].localeCompare(b[0])).map(([k, { s, rs }]) => {
    const e = new Date(s.getFullYear(), s.getMonth(), s.getDate() + 6);
    return { key: 'w:' + k, title: `Semana de ${fmtDate(s, { time: false, year: false })} a ${fmtDate(e, { time: false, year: true })}`, sub: k === thisWeek ? 'esta semana' : '', rows: rs };
  });
  if (none.length) out.push({ key: 'w:none', title: 'Sem entrega', rows: none });
  return out;
}

// ---------- popovers de edicao ----------
function LabelsPop({ id }) {
  useStore();
  const c = T.cards.get(id); if (!c) return null;
  const ls = labelsOf(c.board_id);
  if (!ls.length) return html`<div class="vazio">Este projeto ainda não tem etiquetas.</div>`;
  return html`<div>${ls.map(l => html`<label class="etq-op" key=${l.id}>
    <input type="checkbox" checked=${(c.labels || []).includes(l.id)} onChange=${() => toggleCardLabel(id, l.id)} />
    <${LabelPill} l=${l} /></label>`)}</div>`;
}
function MembersPop({ id }) {
  useStore();
  const c = T.cards.get(id); if (!c) return null;
  return html`<div>${profiles().map(p => html`<label class="op" key=${p.id}>
    <input type="checkbox" checked=${(c.members || []).includes(p.id)} onChange=${() => toggleCardMember(id, p.id)} />
    <${Avatar} p=${p} size=${24} /> <span class="cresce">${p.name}</span> <span class="leg">${p.role}</span></label>`)}</div>`;
}
function DuePop({ id, close }) {
  useStore();
  const c = T.cards.get(id); if (!c) return null;
  const [v, setV] = useState(toLocalInput(c.due_at, true));
  const save = () => { const iso = fromLocalInput(v); if (!iso) { toast('Escolha uma data válida.', 'erro'); return; } updateCard(id, { due_at: iso }); close(); };
  return html`<div class="tb-pop-due">
    <label class="rot">Data de entrega</label>
    <input class="in" type="datetime-local" value=${v} onInput=${e => setV(e.target.value)} onKeyDown=${e => e.key === 'Enter' && save()} />
    <label class="op"><input type="checkbox" disabled=${!c.due_at} checked=${!!c.due_done} onChange=${e => updateCard(id, { due_done: e.target.checked })} /> Concluído</label>
    <div class="filtro-pe"><button class="bt bt-perigo bt-sm" disabled=${!c.due_at} onClick=${() => { updateCard(id, { due_at: null, due_done: false }); close(); }}>Remover</button>
    <button class="bt bt-pri bt-sm" onClick=${save}>Salvar</button></div>
  </div>`;
}

// ---------- celulas ----------
function FieldCell({ c, f }) {
  const val = c.fields ? c.fields[f.id] : undefined;
  const [v, setV] = useState(val ?? '');
  useEffect(() => { setV(val ?? ''); }, [val]);
  const setF = x => setCardField(c.id, f.id, x);
  if (f.type === 'checkbox') return html`<div class="tb-fc"><input type="checkbox" checked=${!!val} onChange=${e => setF(e.target.checked)} /></div>`;
  if (f.type === 'date') return html`<input class=${'tb-in' + (val ? '' : ' vz')} type="date" value=${toLocalInput(val, false)} onChange=${e => setF(fromLocalInput(e.target.value))} />`;
  if (f.type === 'list') {
    const o = (f.options || []).find(x => x.id === val);
    const col = optColor(o);
    return html`<select class=${'tb-in tb-sel' + (col ? ' cor' : '') + (val ? '' : ' vz')} style=${col ? labelStyle(col) : ''} value=${val || ''} onChange=${e => setF(e.target.value || null)}>
      <option value=""></option>${(f.options || []).map(x => html`<option key=${x.id} value=${x.id}>${x.text}</option>`)}</select>`;
  }
  const num = f.type === 'number';
  const commit = () => {
    const nv = num ? (v === '' ? '' : Number(v)) : String(v).trim();
    if (nv !== (val ?? '')) setF(nv === '' ? null : nv);
  };
  return html`<input class="tb-in" type=${num ? 'number' : 'text'} value=${v} onInput=${e => setV(e.target.value)} onBlur=${commit}
    onKeyDown=${e => { if (e.key === 'Enter') e.target.blur(); if (e.key === 'Escape') { setV(val ?? ''); e.target.blur(); } }} />`;
}

function Row({ c, cols, general }) {
  const labels = (c.labels || []).map(id => T.labels.get(id)).filter(Boolean);
  const st = dueState(c);
  const p = checkProgress(c.id);
  const b = T.boards.get(c.board_id);
  const cell = (col) => {
    switch (col.id) {
      case 'card': return html`<div class="tb-card"><span class="tb-n">#${c.number}</span><button class="tb-tit" onClick=${() => openCard(c.id)} title=${c.title}>${c.title}</button></div>`;
      case 'list': return html`<select class="tb-in tb-sel" value=${c.list_id} onChange=${e => { if (e.target.value !== c.list_id) moveCard(c.id, e.target.value); }}>
          ${listsOf(c.board_id).map(l => html`<option key=${l.id} value=${l.id}>${l.name}</option>`)}</select>`;
      case 'board': return html`<button class="tb-proj" onClick=${() => openBoard(c.board_id)} title=${b?.name}><span class="qd" style=${'background:' + boardColor(b)}></span><span>${b?.name}</span></button>`;
      case 'labels': return html`<button class="tb-cel" onClick=${e => openPop(e, () => html`<${LabelsPop} id=${c.id} />`, { title: 'Etiquetas', w: 280 })}>
          ${labels.length ? html`<span class="tb-pills">${labels.map(l => html`<${LabelPill} key=${l.id} l=${l} />`)}</span>` : html`<span class="tb-mais"><${Icon} n="plus" s=14 /></span>`}</button>`;
      case 'members': return html`<button class="tb-cel" onClick=${e => openPop(e, () => html`<${MembersPop} id=${c.id} />`, { title: 'Membros', w: 280 })}>
          ${(c.members || []).length ? html`<${Avatars} ids=${c.members} size=${24} />` : html`<span class="tb-mais"><${Icon} n="plus" s=14 /></span>`}</button>`;
      case 'due': return html`<button class="tb-cel" onClick=${e => openPop(e, ({ close }) => html`<${DuePop} id=${c.id} close=${close} />`, { title: 'Entrega', w: 280 })}>
          ${c.due_at ? html`<span class=${'tb-data ' + (st || '')} title=${st ? ({ feito: 'Concluído', atrasado: 'Atrasado', hoje: 'Vence hoje', breve: 'Vence em breve' })[st] || '' : ''}>${st === 'feito' ? html`<${Icon} n="check" s=13 />` : null}${fmtDate(c.due_at)}</span>` : html`<span class="tb-mais"><${Icon} n="plus" s=14 /></span>`}</button>`;
      case 'check': return p.total ? html`<span class=${'tb-chk' + (p.done === p.total ? ' ok' : '')}><${Icon} n="checkbox" s=14 />${p.done}/${p.total}</span>` : null;
      default: return html`<${FieldCell} c=${c} f=${col.field} />`;
    }
  };
  return html`<tr class="tb-lin">${cols.map(col => html`<td key=${col.id} class=${'tb-c-' + (col.id.startsWith('f:') ? 'campo' : col.id)}>${cell(col)}</td>`)}</tr>`;
}

// ---------- adicionar cartao ----------
function AddRow({ board, span }) {
  const [on, setOn] = useState(false);
  const [t, setT] = useState('');
  const ref = useRef();
  useEffect(() => { if (on && ref.current) ref.current.focus(); }, [on]);
  const list = listsOf(board.id)[0];
  const add = () => {
    const title = t.trim(); if (!title) return;
    if (!list) { toast('Este projeto não tem lista aberta.', 'erro'); return; }
    createCard(list.id, title); setT('');
  };
  return html`<tr class="tb-add"><td colspan=${span}><div class="tb-add-in">
    ${on ? html`<input ref=${ref} class="in in-p tb-novo" placeholder=${'Título do cartão em ' + (list ? list.name : '...')} value=${t} onInput=${e => setT(e.target.value)}
        onKeyDown=${e => { if (e.key === 'Enter') add(); if (e.key === 'Escape') { setT(''); setOn(false); } }} onBlur=${() => { if (!t.trim()) setOn(false); }} />
      <button class="bt bt-pri bt-sm" onMouseDown=${e => e.preventDefault()} onClick=${add}>Adicionar</button>
      <button class="bt bt-sm" onMouseDown=${e => e.preventDefault()} onClick=${() => { setT(''); setOn(false); }}>Cancelar</button>`
      : html`<button class="add-cartao tb-add-bt" onClick=${() => setOn(true)}><${Icon} n="plus" s=16 /> Adicionar cartão</button>`}
  </div></td></tr>`;
}

// ---------- CSV ----------
const csv = v => { v = v == null ? '' : String(v); return /[";\n\r]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
function exportCsv(rows, board, fields) {
  const head = ['Número', 'Título', 'Projeto', 'Lista', 'Etiquetas', 'Membros', 'Início', 'Entrega', 'Concluído', 'Checklist', ...fields.map(f => f.name)];
  const when = iso => (iso ? toLocalInput(iso, true).replace('T', ' ') : '');
  const lines = rows.map(c => {
    const p = checkProgress(c.id);
    const fv = fields.map(f => {
      const v = c.fields?.[f.id];
      if (f.type === 'checkbox') return v ? 'Sim' : 'Não';
      if (v == null) return '';
      if (f.type === 'list') return (f.options || []).find(o => o.id === v)?.text || '';
      if (f.type === 'date') return when(v);
      return v;
    });
    return [c.number, c.title, T.boards.get(c.board_id)?.name, T.lists.get(c.list_id)?.name,
      (c.labels || []).map(id => T.labels.get(id)).filter(Boolean).map(labelText).join(', '),
      (c.members || []).map(id => T.profiles.get(id)?.name).filter(Boolean).join(', '),
      when(c.start_at), when(c.due_at), c.due_at ? (c.due_done ? 'Sim' : 'Não') : '', p.total ? `${p.done}/${p.total}` : '', ...fv];
  });
  const body = [head, ...lines].map(r => r.map(csv).join(';')).join('\r\n');
  const slug = normTxt(board ? board.name : 'todos os projetos').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  download(`dexter-quadros-${slug}-${toLocalInput(new Date().toISOString(), false)}.csv`, '﻿' + body, 'text/csv;charset=utf-8');
  toast(plural(rows.length, 'cartão exportado', 'cartões exportados'));
}

// ---------- visao ----------
export default function TableView({ board }) {
  useStore(); useUI();
  const general = !board;
  const [sort, setSort] = useState(null); // {id, dir}
  const [group, setGroup] = useState('none');
  const [shut, setShut] = useState(() => new Set());

  const fields = board ? fieldsOf(board.id) : [];
  const cols = [
    { id: 'card', nome: 'Cartão', w: 360 }, { id: 'list', nome: 'Lista', w: 190 },
    ...(general ? [{ id: 'board', nome: 'Projeto', w: 240 }] : []),
    { id: 'labels', nome: 'Etiquetas', w: 230 }, { id: 'members', nome: 'Membros', w: 130 },
    { id: 'due', nome: 'Entrega', w: 160 }, { id: 'check', nome: 'Checklist', w: 120 },
    ...fields.map(f => ({ id: 'f:' + f.id, nome: f.name, w: 170, field: f })),
  ];
  const totalW = cols.reduce((s, c) => s + c.w, 0);

  const boardIdx = new Map(boardsOpen().map((b, i) => [b.id, i]));
  let rows = visibleCards(board ? board.id : null).slice();
  const natKey = c => [boardIdx.get(c.board_id) ?? 0, T.lists.get(c.list_id)?.pos ?? 0, c.pos ?? 0];
  rows.sort((a, b) => cmp(natKey(a), natKey(b)));
  const scol = sort && cols.find(c => c.id === sort.id);
  if (scol) {
    const dir = sort.dir === 'desc' ? -1 : 1;
    const vals = new Map(rows.map(c => [c.id, sortVal(c, scol, boardIdx)]));
    rows.sort((a, b) => { const x = vals.get(a.id), y = vals.get(b.id); if (x == null && y == null) return 0; if (x == null) return 1; if (y == null) return -1; return dir * cmp(x, y); });
  }
  const groups = groupRows(rows, group, board);

  const clickSort = id => setSort(s => !s || s.id !== id ? { id, dir: 'asc' } : s.dir === 'asc' ? { id, dir: 'desc' } : null);
  const toggleShut = k => setShut(s => { const n = new Set(s); n.has(k) ? n.delete(k) : n.add(k); return n; });

  return html`<div class="tb-raiz">
    <div class="tb-barra">
      <span class="tb-cont"><b>${rows.length}</b> ${rows.length === 1 ? 'cartão' : 'cartões'}</span>
      <label class="tb-agr"><span class="rot">Agrupar por</span>
        <select class="in in-p" value=${group} onChange=${e => setGroup(e.target.value)}>${GROUPS.map(([k, t]) => html`<option key=${k} value=${k}>${t}</option>`)}</select></label>
      ${sort ? html`<button class="bt bt-sm bt-q" onClick=${() => setSort(null)} title="Voltar à ordem das listas"><${Icon} n="x" s=14 /> Limpar ordem</button>` : null}
      <span class="cresce"></span>
      <button class="bt bt-sm" onClick=${() => exportCsv(rows, board, fields)} disabled=${!rows.length}><${Icon} n="download" s=15 /> Exportar CSV</button>
    </div>
    <div class="tb-rolagem">
      <table class="tb-tab" style=${`width:${totalW}px`}>
        <colgroup>${cols.map(c => html`<col key=${c.id} style=${`width:${c.w}px`} />`)}</colgroup>
        <thead><tr>${cols.map(c => {
          const on = sort && sort.id === c.id;
          return html`<th key=${c.id} class=${'tb-h-' + (c.id.startsWith('f:') ? 'campo' : c.id)} aria-sort=${on ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}>
            <button class=${'tb-th' + (on ? ' on' : '')} onClick=${() => clickSort(c.id)} title="Ordenar"><span>${c.nome}</span>${on ? html`<${Icon} n="down" s=14 cls=${'tb-seta ' + sort.dir} />` : null}</button></th>`;
        })}</tr></thead>
        <tbody>
          ${groups.map(g => {
            const k = group + g.key, closed = shut.has(k);
            return html`${group !== 'none' ? html`<tr class="tb-grp" key=${'h' + k}><td colspan=${cols.length}><button class="tb-grp-in" onClick=${() => toggleShut(k)}>
                <${Icon} n="down" s=14 cls=${'tb-car' + (closed ? ' shut' : '')} />
                ${g.avatar ? html`<${Avatar} id=${g.avatar} size=${20} title=${false} />` : null}
                ${g.pill ? html`<${LabelPill} l=${g.pill} compact=${true} />` : null}
                <b>${g.title}</b>${g.sub ? html`<span class="leg">${g.sub}</span>` : null}<span class="tb-gn">${g.rows.length}</span></button></td></tr>` : null}
              ${closed ? null : g.rows.map(c => html`<${Row} key=${k + c.id} c=${c} cols=${cols} general=${general} />`)}`;
          })}
          ${!rows.length ? html`<tr><td colspan=${cols.length}><div class="vazio tb-vazio">Nenhum cartão para mostrar${board ? '' : ' nos projetos abertos'}.</div></td></tr>` : null}
          ${board ? html`<${AddRow} board=${board} span=${cols.length} />` : null}
        </tbody>
      </table>
    </div>
  </div>`;
}
