// Visao Agenda (como a Calendar view do Trello Premium): mes e semana, cartoes no dia da entrega,
// arrastar para mudar a data, criar cartao clicando no dia e lateral "Sem data".
// Cartao com inicio e entrega em dias diferentes aparece so no dia da entrega, com "desde <inicio>".
import { html, useState, useEffect, useRef, useUI, Icon, Avatars, boardColor, openPop, closePop, toast, openCard, fmtDate, dueState, MESES_LONGOS, DIAS, sameDay } from '../ui.js';
import { useStore, T, listsOf, boardsOpen } from '../store.js';
import { visibleCards } from '../filters.js';
import { updateCard, createCard } from '../actions.js';
import { LABEL_COLORS } from '../consts.js';

const MES_C = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const pad = n => String(n).padStart(2, '0');
const dayKey = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const startOfDay = d => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const MIME = 'application/x-dq-card';
const LIMITE = { month: 4, week: 10 };

function titleOf(mode, cur, days) {
  if (mode === 'month') return `${MESES_LONGOS[cur.getMonth()]} de ${cur.getFullYear()}`;
  const a = days[0], b = days[6];
  if (a.getFullYear() !== b.getFullYear()) return `${a.getDate()} de ${MESES_LONGOS[a.getMonth()]} de ${a.getFullYear()} a ${b.getDate()} de ${MESES_LONGOS[b.getMonth()]} de ${b.getFullYear()}`;
  if (a.getMonth() !== b.getMonth()) return `${a.getDate()} de ${MESES_LONGOS[a.getMonth()]} a ${b.getDate()} de ${MESES_LONGOS[b.getMonth()]} de ${b.getFullYear()}`;
  return `${a.getDate()} a ${b.getDate()} de ${MESES_LONGOS[b.getMonth()]} de ${b.getFullYear()}`;
}

// muda a entrega para outro dia mantendo a hora (09:00 se o cartao nao tinha data); inicio acompanha
function moveToDay(id, day) {
  const c = T.cards.get(id); if (!c) return;
  const old = c.due_at ? new Date(c.due_at) : null;
  const nd = new Date(day.getFullYear(), day.getMonth(), day.getDate(), old ? old.getHours() : 9, old ? old.getMinutes() : 0, 0);
  if (old && sameDay(old, nd)) return;
  const patch = { due_at: nd.toISOString() };
  if (old && c.start_at) patch.start_at = new Date(new Date(c.start_at).getTime() + (nd - old)).toISOString();
  updateCard(id, patch);
  toast('Entrega em ' + fmtDate(nd, { time: false, year: nd.getFullYear() !== new Date().getFullYear() }));
}

// ---------- mini cartao ----------
function Chip({ c, general, week, onOpen }) {
  const b = T.boards.get(c.board_id);
  const lab = (c.labels || []).map(id => T.labels.get(id)).find(Boolean);
  const st = dueState(c);
  const d = new Date(c.due_at);
  const hora = week && (d.getHours() || d.getMinutes()) ? `${pad(d.getHours())}:${pad(d.getMinutes())}` : '';
  const desde = c.start_at && !sameDay(new Date(c.start_at), d) ? 'desde ' + fmtDate(c.start_at, { time: false }) : '';
  return html`<div class=${'ag-card' + (st === 'feito' ? ' feito' : '') + (st === 'atrasado' ? ' atrasado' : '')} draggable="true"
      title=${c.title + (b ? ' · ' + b.name : '')}
      onDragStart=${e => { e.dataTransfer.setData(MIME, c.id); e.dataTransfer.setData('text/plain', c.id); e.dataTransfer.effectAllowed = 'move'; e.currentTarget.classList.add('arrastando'); }}
      onDragEnd=${e => e.currentTarget.classList.remove('arrastando')}
      onClick=${() => { if (onOpen) onOpen(); else { closePop(); openCard(c.id); } }}>
    <i class="ag-faixa" style=${'background:' + (lab && LABEL_COLORS[lab.color] ? LABEL_COLORS[lab.color].hex : '#CBD5E1')}></i>
    <div class="ag-c-corpo">
      <div class="ag-c-tit">${general ? html`<span class="qd" style=${'background:' + boardColor(b)}></span>` : null}<span class="ag-c-txt">${hora ? html`<span class="ag-hora">${hora}</span> ` : null}${c.title}</span></div>
      ${desde ? html`<div class="ag-desde">${desde}</div>` : null}
    </div>
    ${(c.members || []).length ? html`<${Avatars} ids=${c.members} size=${18} max=2 />` : null}
  </div>`;
}

// ---------- popovers ----------
function DiaPop({ k, board, general }) {
  useStore();
  const cs = visibleCards(board ? board.id : null).filter(c => c.due_at && dayKey(new Date(c.due_at)) === k).sort((a, b) => a.due_at.localeCompare(b.due_at));
  if (!cs.length) return html`<div class="vazio">Nenhum cartão neste dia.</div>`;
  return html`<div class="ag-pop-lista">${cs.map(c => html`<${Chip} key=${c.id} c=${c} general=${general} week=${true} />`)}</div>`;
}

function NovoPop({ day, board, close }) {
  const boards = boardsOpen();
  const [bid, setBid] = useState(board ? board.id : boards[0]?.id);
  const lists = bid ? listsOf(bid) : [];
  const [lid, setLid] = useState(lists[0]?.id || '');
  const [t, setT] = useState('');
  const ref = useRef();
  useEffect(() => { if (ref.current) ref.current.focus(); }, []);
  const pickBoard = v => { setBid(v); setLid(listsOf(v)[0]?.id || ''); };
  const submit = () => {
    const title = t.trim();
    if (!title) { ref.current && ref.current.focus(); return; }
    if (!lid) { toast('Escolha uma lista.', 'erro'); return; }
    const due = new Date(day.getFullYear(), day.getMonth(), day.getDate(), 9, 0, 0).toISOString();
    createCard(lid, title, { due_at: due });
    toast('Cartão criado para ' + fmtDate(due, { time: false }));
    close();
  };
  return html`<div class="ag-novo">
    <label class="rot">Título</label>
    <input ref=${ref} class="in" placeholder="O que precisa ser feito?" value=${t} onInput=${e => setT(e.target.value)} onKeyDown=${e => e.key === 'Enter' && submit()} />
    ${!board ? html`<label class="rot">Projeto</label>
      <select class="in" value=${bid} onChange=${e => pickBoard(e.target.value)}>${boards.map(b => html`<option key=${b.id} value=${b.id}>${b.name}</option>`)}</select>` : null}
    <label class="rot">Lista</label>
    <select class="in" value=${lid} onChange=${e => setLid(e.target.value)}>${lists.map(l => html`<option key=${l.id} value=${l.id}>${l.name}</option>`)}</select>
    <div class="filtro-pe"><button class="bt bt-sm" onClick=${close}>Cancelar</button><button class="bt bt-pri bt-sm" onClick=${submit}>Criar cartão</button></div>
  </div>`;
}

// ---------- visao ----------
export default function CalendarView({ board }) {
  useStore(); useUI();
  const general = !board;
  const [mode, setMode] = useState('month');
  const [cur, setCur] = useState(() => startOfDay(new Date()));
  const [side, setSide] = useState(true);
  const [over, setOver] = useState(null);

  const cards = visibleCards(board ? board.id : null);
  const byDay = new Map(); const semData = [];
  for (const c of cards) {
    if (!c.due_at) { semData.push(c); continue; }
    const k = dayKey(new Date(c.due_at));
    if (!byDay.has(k)) byDay.set(k, []);
    byDay.get(k).push(c);
  }
  for (const a of byDay.values()) a.sort((x, y) => x.due_at.localeCompare(y.due_at) || (x.title || '').localeCompare(y.title || '', 'pt-BR'));
  const bi = new Map(boardsOpen().map((b, i) => [b.id, i]));
  semData.sort((a, b) => ((bi.get(a.board_id) ?? 0) - (bi.get(b.board_id) ?? 0)) || ((T.lists.get(a.list_id)?.pos ?? 0) - (T.lists.get(b.list_id)?.pos ?? 0)) || ((a.pos ?? 0) - (b.pos ?? 0)));

  // dias da grade
  let days;
  if (mode === 'month') {
    const first = new Date(cur.getFullYear(), cur.getMonth(), 1);
    const total = first.getDay() + new Date(cur.getFullYear(), cur.getMonth() + 1, 0).getDate();
    const n = Math.ceil(total / 7) * 7;
    days = Array.from({ length: n }, (_, i) => addDays(first, i - first.getDay()));
  } else {
    const s = addDays(cur, -cur.getDay());
    days = Array.from({ length: 7 }, (_, i) => addDays(s, i));
  }
  const hoje = startOfDay(new Date());
  const go = dir => setCur(c => mode === 'month' ? new Date(c.getFullYear(), c.getMonth() + dir, 1) : addDays(c, 7 * dir));
  const limite = LIMITE[mode];

  const renderDay = d => {
    const k = dayKey(d);
    const list = byDay.get(k) || [];
    const shown = list.slice(0, limite), rest = list.length - shown.length;
    const isHoje = sameDay(d, hoje), fora = mode === 'month' && d.getMonth() !== cur.getMonth();
    const num = mode === 'week' || d.getDate() === 1 ? `${d.getDate()} ${MES_C[d.getMonth()]}` : String(d.getDate());
    return html`<div key=${k} class=${'ag-dia' + (isHoje ? ' hoje' : '') + (fora ? ' fora' : '') + (over === k ? ' alvo' : '')} data-dia=${k}
      onClick=${e => {
        if (e.target.closest('.ag-card,.ag-mais')) return;
        const pt = { getBoundingClientRect: () => ({ left: e.clientX, right: e.clientX, top: e.clientY, bottom: e.clientY }) };
        openPop(pt, ({ close }) => html`<${NovoPop} day=${d} board=${board} close=${close} />`, { title: `Novo cartão, ${d.getDate()} de ${MESES_LONGOS[d.getMonth()]}`, w: 300 });
      }}
      onDragOver=${e => { if (!e.dataTransfer.types.includes(MIME)) return; e.preventDefault(); e.dataTransfer.dropEffect = 'move'; if (over !== k) setOver(k); }}
      onDragLeave=${e => { if (!e.currentTarget.contains(e.relatedTarget)) setOver(o => (o === k ? null : o)); }}
      onDrop=${e => { e.preventDefault(); setOver(null); const id = e.dataTransfer.getData(MIME); if (id) { closePop(); moveToDay(id, d); } }}>
      <div class="ag-dh"><span class=${'ag-num' + (isHoje ? ' hoje' : '')}>${num}</span><span class="ag-add"><${Icon} n="plus" s=14 /></span></div>
      <div class="ag-lista">${shown.map(c => html`<${Chip} key=${c.id} c=${c} general=${general} week=${mode === 'week'} />`)}
        ${rest > 0 ? html`<button class="ag-mais" onClick=${e => openPop(e, () => html`<${DiaPop} k=${k} board=${board} general=${general} />`, { title: `${d.getDate()} de ${MESES_LONGOS[d.getMonth()]}`, w: 320 })}>+${rest} mais</button>` : null}</div>
    </div>`;
  };

  return html`<div class="ag-raiz">
    <div class="ag-barra">
      <button class="bt bt-sm" onClick=${() => setCur(startOfDay(new Date()))}>Hoje</button>
      <button class="ib ag-nav" onClick=${() => go(-1)} title=${mode === 'month' ? 'Mês anterior' : 'Semana anterior'}><${Icon} n="left" s=18 /></button>
      <button class="ib ag-nav" onClick=${() => go(1)} title=${mode === 'month' ? 'Próximo mês' : 'Próxima semana'}><${Icon} n="right" s=18 /></button>
      <h2 class="ag-titulo">${titleOf(mode, cur, days)}</h2>
      <span class="cresce"></span>
      <div class="ag-seg">
        <button class=${mode === 'month' ? 'on' : ''} onClick=${() => setMode('month')}>Mês</button>
        <button class=${mode === 'week' ? 'on' : ''} onClick=${() => setMode('week')}>Semana</button>
      </div>
      <button class=${'bt bt-sm' + (side ? ' on' : '')} onClick=${() => setSide(s => !s)} title="Cartões sem data de entrega"><${Icon} n="clock" s=15 /> Sem data <span class="ag-sdn">${semData.length}</span></button>
    </div>
    <div class="ag-corpo">
      <div class="ag-cal">
        <div class="ag-sem">${DIAS.map(n => html`<span key=${n}>${n}</span>`)}</div>
        <div class=${'ag-grade ' + mode}>${days.map(renderDay)}</div>
      </div>
      ${side ? html`<aside class="ag-lat">
        <div class="ag-lat-h"><span class="rot">Sem data</span><span class="ag-sdn">${semData.length}</span>
          <button class="ib" onClick=${() => setSide(false)} title="Recolher"><${Icon} n="collapse" s=16 /></button></div>
        <div class="ag-lat-dica">Arraste um cartão para um dia para definir a entrega.</div>
        <div class="ag-lat-lista">
          ${semData.map(c => {
            const b = T.boards.get(c.board_id), l = T.lists.get(c.list_id);
            return html`<div key=${c.id} class="ag-sd" draggable="true" title=${c.title}
              onDragStart=${e => { e.dataTransfer.setData(MIME, c.id); e.dataTransfer.setData('text/plain', c.id); e.dataTransfer.effectAllowed = 'move'; e.currentTarget.classList.add('arrastando'); }}
              onDragEnd=${e => e.currentTarget.classList.remove('arrastando')}
              onClick=${() => openCard(c.id)}>
              <div class="ag-sd-t">${general ? html`<span class="qd" style=${'background:' + boardColor(b)}></span>` : null}<span class="ag-c-txt">${c.title}</span></div>
              <div class="ag-sd-l">${general && b ? b.name + ' · ' : ''}${l ? l.name : ''}</div></div>`;
          })}
          ${!semData.length ? html`<div class="vazio">Todos os cartões têm data.</div>` : null}
        </div>
      </aside>` : null}
    </div>
  </div>`;
}
