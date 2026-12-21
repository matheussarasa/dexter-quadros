// Linha do tempo: cartoes como barras de start_at a due_at, agrupadas por lista, membro, etiqueta ou projeto.
// Zoom Dia/Semana/Mes, linha de "Hoje", arrastar para mover/redimensionar e secao "Sem datas".
import { html, useState, useEffect, useRef, useMemo, useLayoutEffect, useUI, Icon, Avatar, LabelPill, openCard, dueState, fmtDate, MESES_LONGOS, DIAS, boardColor } from '../ui.js';
import { useStore, T, profiles, listsOf, labelsOf, boardsOpen } from '../store.js';
import { visibleCards, getFilter } from '../filters.js';
import { updateCard, moveCard } from '../actions.js';
import { LABEL_COLORS, labelStyle } from '../consts.js';

const NAME_W = 190, DAY_MS = 864e5, ROW_H = 30, BAR_H = 24, PAD = 6, OUT_MIN = 120;
const ZOOMS = { dia: { px: 40, nome: 'Dia' }, semana: { px: 16, nome: 'Semana' }, mes: { px: 8, nome: 'Mês' } };
const MES_C = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const GROUPS = { lista: 'Lista', membro: 'Membro', etiqueta: 'Etiqueta', projeto: 'Projeto' };
const PREF = new Map(); // lembra zoom e agrupamento de cada projeto enquanto a pagina esta aberta

// ---------- datas (sempre dia local) ----------
const sod = d => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };
const addD = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const idxOf = (d, base) => Math.round((sod(d) - base) / DAY_MS);
const atDay = (base, i, h = 9, m = 0) => { const d = addD(base, i); d.setHours(h, m, 0, 0); return d.toISOString(); };
// move a data n dias mantendo a hora; sem hora (meia-noite) vira 09:00
function shiftDay(iso, n) {
  if (!n) return iso;
  const d = new Date(iso), t = d.getHours() || d.getMinutes();
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n, t ? d.getHours() : 9, t ? d.getMinutes() : 0).toISOString();
}
const hasDates = c => !!(c.start_at || c.due_at);

// dias (indices) de inicio e fim da barra
function span(c, base) {
  const s = c.start_at ? idxOf(c.start_at, base) : null, e = c.due_at ? idxOf(c.due_at, base) : null;
  const a = s ?? e, b = e ?? s;
  return { s: Math.min(a, b), e: Math.max(a, b) };
}

// o que acontece ao arrastar (mode: 'move' | 'start' | 'end') por dd dias: nova barra e o patch a gravar
function resolve(c, base, mode, dd) {
  const { s, e } = span(c, base), hasS = !!c.start_at, hasD = !!c.due_at;
  if (mode === 'end' && hasD && !hasS) mode = 'move';     // so entrega: a borda direita move a entrega
  if (mode === 'start' && hasS && !hasD) mode = 'move';   // so inicio: a borda esquerda move o inicio
  const patch = {};
  if (mode === 'move') {
    if (hasS) patch.start_at = shiftDay(c.start_at, dd);
    if (hasD) patch.due_at = shiftDay(c.due_at, dd);
    return { mode, s: s + dd, e: e + dd, patch };
  }
  if (mode === 'start') {
    const ns = Math.min(s + dd, e);
    if (hasS) patch.start_at = shiftDay(c.start_at, ns - s); else if (ns < e) patch.start_at = atDay(base, ns);
    return { mode, s: ns, e, patch };
  }
  const ne = Math.max(e + dd, s);
  if (hasD) patch.due_at = shiftDay(c.due_at, ne - e); else if (ne > s) patch.due_at = atDay(base, ne);
  return { mode, s, e: ne, patch };
}

function barStyle(c) {
  if (c.due_done) return 'background:var(--verde);color:#fff';
  const l = (c.labels || []).map(id => T.labels.get(id)).find(Boolean);
  return l && LABEL_COLORS[l.color] ? labelStyle(l.color) : 'background:var(--azul);color:#fff';
}
const labelKey = l => (l.name || '').trim().toLowerCase() || 'cor:' + l.color;

// ---------- grupos ----------
function buildLanes(board, cards, groupBy) {
  const lanes = [], byKey = new Map();
  const add = (key, o) => { const l = { key, cards: [], ...o }; lanes.push(l); byKey.set(key, l); return l; };
  const bs = board ? [board] : boardsOpen();
  if (groupBy === 'lista') {
    for (const b of bs) for (const l of listsOf(b.id)) add('l:' + l.id, { kind: 'lista', name: l.name, sub: board ? '' : b.name, boardId: b.id, listId: l.id });
  } else if (groupBy === 'membro') {
    for (const p of profiles()) add('m:' + p.id, { kind: 'membro', p, name: p.name });
    add('m:none', { kind: 'nada', name: 'Sem membro', none: true });
  } else if (groupBy === 'etiqueta') {
    for (const b of bs) for (const l of labelsOf(b.id)) {
      const k = 'e:' + labelKey(l);
      if (!byKey.has(k)) add(k, { kind: 'etiqueta', l: { color: l.color, name: l.name || LABEL_COLORS[l.color]?.name || '' }, name: l.name });
    }
    add('e:none', { kind: 'nada', name: 'Sem etiqueta', none: true });
  } else {
    for (const b of boardsOpen()) add('p:' + b.id, { kind: 'projeto', name: b.name, boardId: b.id, b });
  }
  const keysOf = c => {
    let ks;
    if (groupBy === 'lista') ks = ['l:' + c.list_id];
    else if (groupBy === 'projeto') ks = ['p:' + c.board_id];
    else if (groupBy === 'membro') { ks = (c.members || []).map(id => 'm:' + id).filter(k => byKey.has(k)); if (!ks.length) ks = ['m:none']; }
    else { ks = (c.labels || []).map(id => T.labels.get(id)).filter(Boolean).map(l => 'e:' + labelKey(l)); if (!ks.length) ks = ['e:none']; }
    return [...new Set(ks)];
  };
  for (const c of cards) for (const k of keysOf(c)) byKey.get(k)?.cards.push(c);
  return lanes.filter(l => l.cards.length || (!!board && !l.none));
}

// coloca as barras de cada grupo em linhas sem sobrepor (barra mais o texto que fica ao lado das barras estreitas)
function layoutLane(lane, base, px) {
  const items = lane.cards.map(c => {
    const { s, e } = span(c, base), w = (e - s + 1) * px, inside = w >= OUT_MIN;
    const tw = Math.min(260, (c.title || '').length * 6.6 + 16);
    return { c, s, e, w, x1: s * px, inside, x2: s * px + w + (inside ? 0 : tw + 6) };
  }).sort((a, b) => a.x1 - b.x1 || (a.c.title || '').localeCompare(b.c.title || ''));
  const ends = [];
  for (const it of items) {
    let r = ends.findIndex(end => it.x1 >= end + 6);
    if (r < 0) { r = ends.length; ends.push(0); }
    it.row = r; ends[r] = it.x2;
  }
  lane.items = items;
  lane.rows = Math.max(1, ends.length);
}

// ---------- eixo ----------
function buildAxis(base, n, zoom, today) {
  const px = ZOOMS[zoom].px, top = [], ticks = [], weekends = [];
  let bot = [];
  const segs = (keyFn, labelFn) => {
    const out = []; let cur = null;
    for (let i = 0; i < n; i++) {
      const d = addD(base, i), k = keyFn(d);
      if (!cur || cur.k !== k) { cur = { k, x: i * px, w: 0, label: labelFn(d), i }; out.push(cur); }
      cur.w += px;
    }
    return out;
  };
  const byMonth = d => d.getFullYear() * 12 + d.getMonth();
  if (zoom === 'mes') {
    segs(d => d.getFullYear(), d => String(d.getFullYear())).forEach(s => top.push(s));
    bot = segs(byMonth, d => MES_C[d.getMonth()]).map(s => ({ ...s, hoje: today >= s.i && today < s.i + s.w / px }));
    bot.forEach(b => ticks.push({ x: b.x, strong: true }));
  } else {
    segs(byMonth, d => MESES_LONGOS[d.getMonth()] + ' ' + d.getFullYear()).forEach(s => top.push(s));
    if (zoom === 'dia') {
      for (let i = 0; i < n; i++) {
        const d = addD(base, i), dow = d.getDay();
        bot.push({ x: i * px, w: px, label: d.getDate(), sub: DIAS[dow], hoje: i === today });
        ticks.push({ x: i * px, strong: dow === 1 });
        if (dow === 0 || dow === 6) weekends.push({ x: i * px, w: px });
      }
    } else {
      for (let i = 0; i < n; i += 7) {
        const d = addD(base, i);
        bot.push({ x: i * px, w: Math.min(7, n - i) * px, label: d.getDate() + ' ' + MES_C[d.getMonth()], hoje: today >= i && today < i + 7 });
        ticks.push({ x: i * px, strong: true });
      }
    }
  }
  return { top, bot, ticks, weekends };
}

function laneAt(sc, x, y) {
  const r = sc.getBoundingClientRect();
  if (x < r.left || x > r.right || y < r.top || y > r.bottom) return null;
  for (const el of sc.querySelectorAll('.lt-lane')) { const b = el.getBoundingClientRect(); if (y >= b.top && y < b.bottom) return el.dataset; }
  return null;
}

export default function TimelineView({ board }) {
  return html`<${Timeline} key=${board ? board.id : '*'} board=${board} />`;
}

function Timeline({ board }) {
  const ver = useStore();
  useUI();
  const bk = board ? board.id : '*';
  const pref = PREF.get(bk) || {};
  const [zoom, setZ] = useState(pref.zoom || 'semana');
  const [groupBy, setGroupBy] = useState(pref.groupBy || (board ? 'lista' : 'projeto'));
  const [semOpen, setSemOpen] = useState(pref.semOpen !== false);
  const [drag, setDrag] = useState(null);   // arrasto de barra: {id, from, mode, dd, dy, listId, laneKey}
  const [chip, setChip] = useState(null);   // arrasto de cartao sem data: {id, title, x, y, day, listId}
  const scRef = useRef(), headRef = useRef(), anchor = useRef(null);
  useEffect(() => { PREF.set(bk, { zoom, groupBy, semOpen }); }, [zoom, groupBy, semOpen]);

  const px = ZOOMS[zoom].px;
  const f = getFilter(board ? board.id : null);
  const data = useMemo(() => {
    const all = visibleCards(board ? board.id : null);
    const dated = all.filter(hasDates), undated = all.filter(c => !hasDates(c));
    const today = sod(new Date());
    let lo = addD(today, -90), hi = addD(today, 200);
    for (const c of dated) for (const k of ['start_at', 'due_at']) if (c[k]) {
      const d = sod(c[k]);
      if (d < lo) lo = addD(d, -14);
      if (d > hi) hi = addD(d, 30);
    }
    lo = addD(lo, -((lo.getDay() + 6) % 7)); // segunda-feira
    const n = idxOf(hi, lo) + 1;
    return { dated, undated, base: lo, n, today: idxOf(today, lo) };
  }, [ver, f, bk]);
  const { dated, undated, base, n, today } = data;
  const lanes = useMemo(() => {
    const ls = buildLanes(board, dated, groupBy);
    ls.forEach(l => layoutLane(l, base, px));
    return ls;
  }, [data, groupBy, zoom]);
  const axis = useMemo(() => buildAxis(base, n, zoom, today), [base, n, zoom, today]);
  const W = n * px;

  // centraliza no dia (indice) com a grade visivel
  const centerOn = (idx, smooth) => {
    const sc = scRef.current; if (!sc) return;
    const left = (idx + 0.5) * px - (sc.clientWidth - NAME_W) / 2;
    sc.scrollTo({ left: Math.max(0, left), behavior: smooth ? 'smooth' : 'instant' });
  };
  useLayoutEffect(() => { centerOn(today, false); }, []);
  // ao mudar o zoom, mantem o mesmo dia no centro
  const setZoom = z => {
    if (z === zoom) return;
    const sc = scRef.current;
    if (sc) anchor.current = (sc.scrollLeft + (sc.clientWidth - NAME_W) / 2) / px;
    setZ(z);
  };
  useLayoutEffect(() => {
    const sc = scRef.current;
    if (anchor.current != null && sc) {
      sc.scrollTo({ left: Math.max(0, anchor.current * px - (sc.clientWidth - NAME_W) / 2), behavior: 'instant' });
      anchor.current = null;
    }
  }, [zoom]);
  // se o inicio da escala andou (cartao arrastado para antes), compensa a rolagem
  const prevBase = useRef(base);
  useLayoutEffect(() => {
    const sc = scRef.current;
    if (+prevBase.current !== +base && sc) {
      const d = Math.round((prevBase.current - base) / DAY_MS);
      sc.scrollTo({ left: Math.max(0, sc.scrollLeft + d * px), behavior: 'instant' });
    }
    prevBase.current = base;
  });
  const step = dir => { const sc = scRef.current; if (sc) sc.scrollBy({ left: dir * (sc.clientWidth - NAME_W) * 0.6, behavior: 'smooth' }); };

  // rolagem automatica nas bordas durante um arrasto
  function autoScroll(st, apply) {
    const sc = scRef.current; let raf = 0;
    const loop = () => {
      raf = requestAnimationFrame(loop);
      if (!st.moved) return;
      const r = sc.getBoundingClientRect();
      let d = 0;
      if (st.mx > r.right - 56) d = 14; else if (st.mx < r.left + NAME_W + 56 && st.mx > r.left) d = -14;
      if (d) { sc.scrollLeft += d; apply(); }
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }

  // arrastar barra: corpo move, bordas redimensionam; sem mover = abre o cartao
  function beginBar(e, c0, mode, laneKey) {
    if (e.button !== 0) return;
    e.preventDefault(); e.stopPropagation();
    const sc = scRef.current;
    const st = { x0: e.clientX, y0: e.clientY, sl0: sc.scrollLeft, mx: e.clientX, my: e.clientY, moved: false, cur: null };
    sc.classList.add('lt-arrastando');
    const apply = () => {
      if (!st.moved && Math.hypot(st.mx - st.x0, st.my - st.y0) < 4) return;
      st.moved = true;
      const dd = Math.round((st.mx - st.x0 + (sc.scrollLeft - st.sl0)) / px);
      let lane = null;
      if (groupBy === 'lista' && mode === 'move') { const d = laneAt(sc, st.mx, st.my); if (d && d.board === c0.board_id) lane = d; }
      st.cur = { id: c0.id, from: laneKey, mode, dd, dy: groupBy === 'lista' && mode === 'move' ? st.my - st.y0 : 0, laneKey: lane ? lane.key : null, listId: lane ? lane.list : null };
      setDrag(st.cur);
    };
    const move = ev => { st.mx = ev.clientX; st.my = ev.clientY; apply(); };
    const stopAuto = autoScroll(st, apply);
    const end = commit => {
      removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', cancel); removeEventListener('keydown', key, true);
      stopAuto(); sc.classList.remove('lt-arrastando'); setDrag(null);
      if (!commit) return;
      if (!st.moved) { openCard(c0.id); return; }
      const card = T.cards.get(c0.id); if (!card || !st.cur) return;
      const r = resolve(card, base, mode, st.cur.dd);
      if (Object.keys(r.patch).length) updateCard(card.id, r.patch);
      if (st.cur.listId && st.cur.listId !== card.list_id) moveCard(card.id, st.cur.listId);
    };
    const up = () => end(true), cancel = () => end(false);
    const key = ev => { if (ev.key === 'Escape') { ev.stopPropagation(); end(false); } };
    addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', cancel); addEventListener('keydown', key, true);
  }

  // arrastar cartao sem data para a grade: start = dia, due = dia + 2
  function beginChip(e, c0) {
    if (e.button !== 0) return;
    e.preventDefault();
    const sc = scRef.current;
    const st = { x0: e.clientX, y0: e.clientY, mx: e.clientX, my: e.clientY, moved: false, cur: null };
    sc.classList.add('lt-arrastando');
    const apply = () => {
      if (!st.moved && Math.hypot(st.mx - st.x0, st.my - st.y0) < 4) return;
      st.moved = true;
      const r = sc.getBoundingClientRect(), headH = headRef.current ? headRef.current.offsetHeight : 52;
      const inGrid = st.mx >= r.left + NAME_W && st.mx <= r.right && st.my >= r.top + headH && st.my <= r.bottom;
      let day = Math.floor((st.mx - r.left - sc.clientLeft + sc.scrollLeft - NAME_W) / px);
      if (!inGrid || day < 0 || day >= n) day = null;
      let lane = null;
      if (day != null && groupBy === 'lista') { const d = laneAt(sc, st.mx, st.my); if (d && d.board === c0.board_id) lane = d; }
      st.cur = { id: c0.id, title: c0.title, x: st.mx, y: st.my, day, listId: lane ? lane.list : null, laneKey: lane ? lane.key : null };
      setChip(st.cur);
    };
    const move = ev => { st.mx = ev.clientX; st.my = ev.clientY; apply(); };
    const stopAuto = autoScroll(st, apply);
    const end = commit => {
      removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', cancel); removeEventListener('keydown', key, true);
      stopAuto(); sc.classList.remove('lt-arrastando'); setChip(null);
      if (!commit) return;
      if (!st.moved) { openCard(c0.id); return; }
      if (!st.cur || st.cur.day == null) return;
      const card = T.cards.get(c0.id); if (!card) return;
      updateCard(card.id, { start_at: atDay(base, st.cur.day), due_at: atDay(base, st.cur.day + 2) });
      if (st.cur.listId && st.cur.listId !== card.list_id) moveCard(card.id, st.cur.listId);
    };
    const up = () => end(true), cancel = () => end(false);
    const key = ev => { if (ev.key === 'Escape') { ev.stopPropagation(); end(false); } };
    addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', cancel); addEventListener('keydown', key, true);
  }

  const groupOpts = board ? ['lista', 'membro', 'etiqueta'] : ['projeto', 'lista', 'membro', 'etiqueta'];
  const dateTxt = (s, e) => s === e ? fmtDate(atDay(base, s), { time: false }) : fmtDate(atDay(base, s), { time: false }) + ' a ' + fmtDate(atDay(base, e), { time: false });

  const laneHead = l => {
    if (l.kind === 'membro') return html`<${Avatar} p=${l.p} size=${24} /><span class="lt-gn"><b>${l.p.name}</b><span class="leg">${l.p.role}</span></span>`;
    if (l.kind === 'etiqueta') return html`<${LabelPill} l=${l.l} />`;
    if (l.kind === 'projeto') return html`<i class="qd" style=${'background:' + boardColor(l.b)}></i><span class="lt-gn"><b>${l.name}</b></span>`;
    if (l.kind === 'nada') return html`<span class="lt-gn"><span class="leg">${l.name}</span></span>`;
    return html`<span class="lt-gn"><b>${l.name}</b>${l.sub ? html`<span class="leg">${l.sub}</span>` : null}</span>`;
  };

  const renderItem = (it, lane) => {
    const c = it.c;
    const isDrag = drag && drag.id === c.id && drag.from === lane.key;
    let s = it.s, e = it.e;
    if (isDrag) { const r = resolve(c, base, drag.mode, drag.dd); s = r.s; e = r.e; }
    const w = (e - s + 1) * px, inside = isDrag ? w >= OUT_MIN : it.inside;
    const st = dueState(c);
    const dtxt = [c.start_at && fmtDate(c.start_at, { time: false }), c.due_at && fmtDate(c.due_at, { time: false })].filter(Boolean).join(' a ');
    return html`<div key=${lane.key + c.id} class=${'lt-item' + (isDrag ? ' arrasta' : '') + (w < 28 ? ' estreito' : '')}
      style=${`left:${s * px}px;top:${PAD + it.row * ROW_H}px;width:${w}px;${isDrag && drag.dy ? `transform:translateY(${drag.dy}px)` : ''}`}
      title=${`${c.title}${dtxt ? '\n' + dtxt : ''}`} onPointerDown=${ev => beginBar(ev, c, 'move', lane.key)}>
      <div class=${'lt-bar' + (c.due_done ? ' feito' : '') + (st === 'atrasado' ? ' atrasado' : '')} style=${barStyle(c)}>
        <span class="lt-h lt-h-l" onPointerDown=${ev => beginBar(ev, c, 'start', lane.key)}></span>
        ${inside ? html`<span class="lt-txt">${c.title}</span>` : null}
        <span class="lt-h lt-h-r" onPointerDown=${ev => beginBar(ev, c, 'end', lane.key)}></span>
      </div>
      ${inside ? null : html`<span class="lt-out">${c.title}</span>`}
      ${isDrag ? html`<span class="lt-dica">${dateTxt(s, e)}</span>` : null}
    </div>`;
  };

  const nDated = dated.length;
  return html`<div class="lt">
    <div class="lt-tools">
      <button class="bt bt-sm" onClick=${() => centerOn(today, true)}><${Icon} n="calendar" s=${14} /> Hoje</button>
      <button class="ib" title="Voltar" onClick=${() => step(-1)}><${Icon} n="left" /></button>
      <button class="ib" title="Avançar" onClick=${() => step(1)}><${Icon} n="right" /></button>
      <div class="visoes">${Object.entries(ZOOMS).map(([k, z]) => html`<button key=${k} class=${zoom === k ? 'on' : ''} onClick=${() => setZoom(k)}>${z.nome}</button>`)}</div>
      <label class="lt-ag"><span class="rot">Agrupar por</span>
        <select class="in in-p" value=${groupBy} onChange=${e => setGroupBy(e.target.value)}>${groupOpts.map(k => html`<option key=${k} value=${k}>${GROUPS[k]}</option>`)}</select></label>
      <span class="leg lt-cont">${nDated} ${nDated === 1 ? 'cartão com data' : 'cartões com data'}, ${undated.length} sem data</span>
    </div>
    <div class="lt-sc" ref=${scRef}>
      <div class="lt-in" style=${`width:${NAME_W + W}px`}>
        <div class="lt-head" ref=${headRef}>
          <div class="lt-corner"><span class="rot">${GROUPS[groupBy]}</span></div>
          <div class="lt-axis" style=${`width:${W}px`}>
            ${axis.top.map(s => html`<div key=${'t' + s.x} class="lt-at" style=${`left:${s.x}px;width:${s.w}px`}><span>${s.label}</span></div>`)}
            ${axis.bot.map(b => html`<div key=${'b' + b.x} class=${'lt-ab' + (b.hoje ? ' hoje' : '')} style=${`left:${b.x}px;width:${b.w}px`}>${b.sub ? html`<small>${b.sub}</small>` : null}<span>${b.label}</span></div>`)}
          </div>
        </div>
        <div class="lt-body">
          <div class="lt-grid" style=${`left:${NAME_W}px;width:${W}px`}>
            ${axis.weekends.map(w => html`<i key=${'w' + w.x} class="lt-we" style=${`left:${w.x}px;width:${w.w}px`}></i>`)}
            ${axis.ticks.map(t => html`<i key=${'k' + t.x} class=${'lt-tk' + (t.strong ? ' f' : '')} style=${`left:${t.x}px`}></i>`)}
            ${chip && chip.day != null ? html`<i class="lt-drop" style=${`left:${chip.day * px}px;width:${3 * px}px`}></i>` : null}
          </div>
          ${lanes.map(l => html`<div key=${l.key} class=${'lt-lane' + ((drag && drag.laneKey === l.key) || (chip && chip.laneKey === l.key) ? ' alvo' : '')} data-key=${l.key} data-list=${l.listId || ''} data-board=${l.boardId || ''}>
            <div class="lt-gname">${laneHead(l)}<span class="lt-n">${l.cards.length || ''}</span></div>
            <div class="lt-track" style=${`width:${W}px;height:${l.rows * ROW_H + PAD * 2 - (ROW_H - BAR_H)}px`}>${l.items.map(it => renderItem(it, l))}</div>
          </div>`)}
          ${!lanes.length ? html`<div class="lt-vazio vazio">Nenhum cartão com data${f.q || f.members.length || f.labels.length || f.due.length ? ' neste filtro' : ''}.</div>` : null}
          <div class="lt-rest"><div class="lt-gname"></div><div class="lt-track" style=${`width:${W}px`}></div></div>
          <div class="lt-hoje" style=${`left:${NAME_W + today * px + px / 2}px`}></div>
        </div>
      </div>
    </div>
    <div class="lt-sem">
      <button class="lt-sem-h" onClick=${() => setSemOpen(!semOpen)}><${Icon} n=${semOpen ? 'down' : 'right'} s=${14} /> Sem datas <span class="lt-n">${undated.length}</span>
        <span class="leg">${semOpen ? 'arraste um cartão para a grade: início no dia solto e entrega 2 dias depois' : ''}</span></button>
      ${semOpen ? html`<div class="lt-sem-b">${undated.length ? undated.map(c => html`<div key=${c.id} class=${'lt-chip' + (chip && chip.id === c.id ? ' pega' : '')} title=${c.title} onPointerDown=${ev => beginChip(ev, c)}>
          <i style=${barStyle(c).split(';')[0]}></i><span>${c.title}</span></div>`) : html`<span class="leg">Todos os cartões têm data.</span>`}</div>` : null}
    </div>
    ${chip && chip.x != null ? html`<div class="lt-fantasma" style=${`left:${chip.x + 12}px;top:${chip.y + 10}px`}>${chip.title}${chip.day != null ? html`<small>${dateTxt(chip.day, chip.day + 2)}</small>` : null}</div>` : null}
  </div>`;
}
