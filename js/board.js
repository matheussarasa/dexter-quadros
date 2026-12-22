// Pagina do projeto: cabecalho, troca de visao, quadro kanban (listas e cartoes com arrastar), menus e gaveta.
import Sortable from '../vendor/sortable.js';
import { html, h, useState, useEffect, useRef, useMemo, useUI, uiBump, Icon, Avatar, Avatars, LabelPill, InlineEdit, openPop, closePop, confirmBox, promptBox, toast, openCard, go, fmtDate, ago, dueState, boardColor, autosize, download, plural, Md } from './ui.js';
import { isDoneList, isDone } from './store.js';
import { T, useStore, hold, release, listsOf, cardsOfList, cardsOfBoard, labelsOf, fieldsOf, checkProgress, commentsOf, attachmentsOf, profiles, profile, activityOfBoard, liveCards, boardsOpen, checklistsOf, itemsOf } from './store.js';
import * as A from './actions.js';
import { getFilter, setFilter, matchCard, filterActive, filterCount, FilterPanel, clearFilter } from './filters.js';
import { BOARD_COLORS, LABEL_COLORS, labelStyle } from './consts.js';
import { CardMenu, LabelsPop, MembersPop, DatesPop, MovePop, CopyPop, ActivityItem, fieldText, LabelEditor, FieldsManager } from './card.js';

// ---------- visoes ----------
export const VIEWS = [
  ['quadro', 'Quadro', 'board'], ['tabela', 'Tabela', 'table'], ['agenda', 'Agenda', 'calendar'], ['linha', 'Linha do tempo', 'timeline'], ['painel', 'Painel', 'dash'],
];
const VIEW_FILE = { tabela: 'table', agenda: 'calendar', linha: 'timeline', painel: 'dashboard', entregas: 'entregas' };
const loaded = {};
export function LazyView({ name, board }) {
  const file = VIEW_FILE[name];
  const [, set] = useState(0);
  useEffect(() => {
    if (!file || loaded[file]) return;
    const link = document.createElement('link'); link.rel = 'stylesheet';
    link.href = 'css/' + { table: 'tabela', calendar: 'agenda', timeline: 'linha', dashboard: 'painel', entregas: 'entregas' }[file] + '.css';
    document.head.appendChild(link);
    import('./views/' + file + '.js').then(m => { loaded[file] = m.default; set(x => x + 1); })
      .catch(e => { console.error(e); loaded[file] = () => html`<div class="vazio">Esta visão ainda não carregou. ${e.message}</div>`; set(x => x + 1); });
  }, [file]);
  if (!file) return html`<${Kanban} board=${board} />`;
  const V = loaded[file];
  return V ? html`<div class="vista">${h(V, { board })}</div>` : html`<div class="vazio">Carregando...</div>`;
}

// ---------- pagina do projeto ----------
export function BoardPage({ board, view }) {
  useStore(); useUI();
  const [gaveta, setGaveta] = useState(null); // 'menu' | 'auto'
  const [Auto, setAuto] = useState(null);
  useEffect(() => { localStorage.setItem('dq-visao-' + board.id, view); }, [board.id, view]);
  useEffect(() => {
    import('./views/automation.js').then(m => setAuto(() => m)).catch(() => {});
  }, []);
  useEffect(() => {
    const k = e => {
      if (e.target.closest('input,textarea,select,[contenteditable]') || e.ctrlKey || e.metaKey || e.altKey || document.querySelector('.veu')) return;
      if (e.key === 'f') { e.preventDefault(); document.getElementById('bt-filtro')?.click(); }
      if (e.key === 'q') { const f = getFilter(board.id); const has = f.members.includes('me'); setFilter(board.id, { members: has ? f.members.filter(x => x !== 'me') : [...f.members, 'me'] }); }
      if (e.key === 'x') clearFilter(board.id);
    };
    addEventListener('keydown', k); return () => removeEventListener('keydown', k);
  }, [board.id]);
  const f = getFilter(board.id);
  const starred = (board.starred_by || []).includes(A.me());
  const people = [...new Set([board.owner, ...cardsOfBoard(board.id).flatMap(c => c.members || [])])].filter(Boolean);
  return html`<div class="main-proj" style=${`--cor:${boardColor(board)};display:flex;flex-direction:column;flex:1;min-height:0`}>
    <div class="bhead">
      <div class="titulo"><${InlineEdit} value=${board.name} onSave=${v => A.updateBoard(board.id, { name: v })} /></div>
      <button class=${'ib' + (starred ? ' on' : '')} title="Favoritar" onClick=${() => A.toggleStar(board.id)}><${Icon} n="star" /></button>
      ${board.prefs?.prioridade ? html`<span class="prio">Prioridade total</span>` : null}
      ${board.closed ? html`<span class="etq" style="background:var(--amarelo);color:var(--marinho)">Arquivado</span>` : null}
      <div class="visoes">${VIEWS.map(([k, t, ic]) => html`<button key=${k} class=${view === k ? 'on' : ''} onClick=${() => go('/b/' + board.id + '/' + k)}><${Icon} n=${ic} s=${15} />${t}</button>`)}</div>
      <div class="dir">
        ${Auto && Auto.BoardButtons ? h(Auto.BoardButtons, { board }) : null}
        <${Avatars} ids=${people} size=${28} />
        <button id="bt-filtro" class=${'bt bt-q' + (filterActive(f) ? ' on' : '')} title="Filtro (F)" onClick=${e => openPop(e, () => html`<${FilterPanel} boardId=${board.id} />`, { title: 'Filtro', w: 330 })}>
          <${Icon} n="filter" /> Filtro ${filterActive(f) ? html`<span class="cont-filtro">${filterCount(f)}</span>` : null}</button>
        ${filterActive(f) ? html`<button class="ib" title="Limpar filtro (X)" onClick=${() => clearFilter(board.id)}><${Icon} n="x" /></button>` : null}
        <button class="bt bt-q" title="Automação" onClick=${() => setGaveta(gaveta === 'auto' ? null : 'auto')}><${Icon} n="bolt" /> Automação</button>
        <button class="ib" title="Menu do projeto" onClick=${() => setGaveta(gaveta === 'menu' ? null : 'menu')}><${Icon} n="more" /></button>
      </div>
    </div>
    <${LazyView} name=${view} board=${board} />
    ${gaveta === 'menu' ? html`<${BoardMenu} board=${board} onClose=${() => setGaveta(null)} />` : null}
    ${gaveta === 'auto' && Auto ? h(Auto.default, { board, onClose: () => setGaveta(null) }) : null}
  </div>`;
}

// ---------- kanban ----------
const COLL_KEY = 'dq-recolhidas';
const getColl = () => new Set(JSON.parse(localStorage.getItem(COLL_KEY) || '[]'));
function toggleColl(id) { const s = getColl(); s.has(id) ? s.delete(id) : s.add(id); localStorage.setItem(COLL_KEY, JSON.stringify([...s])); uiBump(); }
// desfaz a mudanca que o Sortable fez no DOM (quem redesenha e o Preact, a partir dos dados)
function revert(e) {
  const { from, to, item, oldIndex, newIndex } = e;
  if (from === to) from.insertBefore(item, from.children[oldIndex + (oldIndex > newIndex ? 1 : 0)] || null);
  else { to.removeChild(item); from.insertBefore(item, from.children[oldIndex] || null); }
}
const SORT_BASE = { animation: 160, forceFallback: true, fallbackOnBody: true, fallbackTolerance: 4, ghostClass: 'arrasto-fantasma', dragClass: 'arrastando', delayOnTouchOnly: true, delay: 160, scrollSensitivity: 90, scrollSpeed: 14, bubbleScroll: true };

export function Kanban({ board }) {
  useStore(); useUI();
  const lists = listsOf(board.id);
  const f = getFilter(board.id);
  const ref = useRef();
  useEffect(() => {
    const s = Sortable.create(ref.current, {
      ...SORT_BASE, handle: '.lh', draggable: '.lista-arr', direction: 'horizontal', filter: '.ie-in,.ib,button,input,textarea', preventOnFilter: false,
      onStart: hold,
      onEnd: e => { const id = e.item.dataset.id, ni = e.newDraggableIndex, changed = e.oldIndex !== e.newIndex; revert(e); if (changed) A.moveList(id, ni); release(); },
    });
    return () => s.destroy();
  }, [board.id]);
  const coll = getColl();
  return html`<div class="canvas"><div class="listas" ref=${ref}>
    ${lists.map(l => html`<${ListCol} key=${l.id} list=${l} board=${board} f=${f} collapsed=${coll.has(l.id)} />`)}
    <${NewList} board=${board} />
  </div></div>`;
}

function ListCol({ list, board, f, collapsed }) {
  const all = cardsOfList(list.id).filter(c => !c.is_template || true);
  const cards = all.filter(c => matchCard(c, f));
  const ref = useRef();
  const [adding, setAdding] = useState(false);
  useEffect(() => {
    if (!ref.current) return;
    const s = Sortable.create(ref.current, {
      ...SORT_BASE, group: 'cartoes', draggable: '.cartao',
      onStart: hold,
      onEnd: e => {
        const id = e.item.dataset.id, toList = e.to.dataset.list, fromList = e.from.dataset.list;
        const prev = e.item.previousElementSibling?.dataset?.id, next = e.item.nextElementSibling?.dataset?.id;
        const moved = fromList !== toList || e.oldIndex !== e.newIndex;
        revert(e);
        if (moved) {
          const target = cardsOfList(toList).filter(c => c.id !== id);
          let index = target.length;
          if (next) { const i = target.findIndex(c => c.id === next); if (i >= 0) index = i; }
          else if (prev) { const i = target.findIndex(c => c.id === prev); if (i >= 0) index = i + 1; }
          A.moveCard(id, toList, index);
        }
        release();
      },
    });
    return () => s.destroy();
  }, [list.id, collapsed]);
  const over = list.wip && all.length > list.wip;
  if (collapsed) return html`<div class="lista lista-arr recolhida" data-id=${list.id} style=${list.color ? `--lcor:${LABEL_COLORS[list.color]?.hex}` : ''} onClick=${() => toggleColl(list.id)} title="Expandir lista">
    <div class="lh"><${Icon} n="collapse" s=${15} /><span class="vert">${list.name}</span><span class="qt">${all.length}</span></div></div>`;
  return html`<div class="lista lista-arr" data-id=${list.id} style=${list.color ? `--lcor:${LABEL_COLORS[list.color]?.hex}` : ''}>
    <div class="lh">
      ${isDoneList(list) ? html`<span class="lista-feito" title="Lista de concluídos: o cartão que entra aqui conta como entrega"><${Icon} n="check" s=${14} /></span>` : null}
      <div class="nome"><${InlineEdit} value=${list.name} onSave=${v => A.updateList(list.id, { name: v })} /></div>
      <span class=${'qt' + (over ? ' estouro' : '')} title=${list.wip ? `Limite de ${list.wip} cartões` : ''}>${filterActive(f) ? `${cards.length}/${all.length}` : all.length}${list.wip ? ' / ' + list.wip : ''}</span>
      <button class="ib" title="Recolher" onClick=${() => toggleColl(list.id)}><${Icon} n="collapse" s=${15} /></button>
      <button class="ib" title="Ações da lista" onClick=${e => openPop(e, ({ close }) => html`<${ListMenu} list=${list} board=${board} close=${close} onAdd=${() => setAdding(true)} />`, { title: 'Ações da lista' })}><${Icon} n="more" s=${16} /></button>
    </div>
    <div class="cartoes" ref=${ref} data-list=${list.id}>
      ${cards.map(c => html`<${CardFront} key=${c.id} card=${c} board=${board} />`)}
    </div>
    <div class="lista-pe">${adding ? html`<${Composer} list=${list} onClose=${() => setAdding(false)} />`
      : html`<button class="add-cartao" onClick=${() => setAdding(true)}><${Icon} n="plus" /> Adicionar um cartão</button>`}</div>
  </div>`;
}

function Composer({ list, onClose }) {
  const [v, setV] = useState('');
  const ref = useRef();
  useEffect(() => { ref.current && ref.current.focus(); }, []);
  const add = () => {
    const lines = v.split('\n').map(s => s.trim()).filter(Boolean);
    if (!lines.length) return onClose();
    lines.forEach(t => A.createCard(list.id, t));
    setV(''); setTimeout(() => { ref.current && ref.current.focus(); const c = ref.current?.closest('.lista')?.querySelector('.cartoes'); if (c) c.scrollTop = c.scrollHeight; }, 30);
  };
  return html`<div class="compor">
    <textarea ref=${ref} placeholder="Título do cartão (uma linha por cartão)" value=${v} onInput=${e => { setV(e.target.value); autosize(e.target); }}
      onKeyDown=${e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); add(); } if (e.key === 'Escape') onClose(); }}
      onBlur=${() => setTimeout(() => { if (!v.trim() && document.activeElement !== ref.current) onClose(); }, 150)}></textarea>
    <div class="linha-h"><button class="bt bt-pri" onMouseDown=${e => e.preventDefault()} onClick=${add}>Adicionar cartão</button><button class="ib" onClick=${onClose}><${Icon} n="x" /></button></div>
  </div>`;
}

function NewList({ board }) {
  const [on, setOn] = useState(false);
  const [v, setV] = useState('');
  const add = () => { if (v.trim()) { A.createList(board.id, v.trim()); setV(''); } };
  if (!on) return html`<div class="nova-lista"><button class="add-cartao" onClick=${() => setOn(true)}><${Icon} n="plus" /> Adicionar outra lista</button></div>`;
  return html`<div class="nova-lista"><div class="box">
    <input class="in" placeholder="Nome da lista" value=${v} autofocus onInput=${e => setV(e.target.value)} onKeyDown=${e => { if (e.key === 'Enter') add(); if (e.key === 'Escape') setOn(false); }} />
    <div class="linha-h" style="margin-top:8px"><button class="bt bt-pri" onClick=${add}>Adicionar lista</button><button class="ib" onClick=${() => setOn(false)}><${Icon} n="x" /></button></div>
  </div></div>`;
}

// ---------- frente do cartao ----------
const SHORT_KEY = 'dq-etq-curta';
export function CardFront({ card, board }) {
  const short = localStorage.getItem(SHORT_KEY) === '1';
  const labels = (card.labels || []).map(id => T.labels.get(id)).filter(Boolean).sort((a, b) => (a.pos || 0) - (b.pos || 0));
  const prog = checkProgress(card.id);
  const ncom = commentsOf(card.id).length, natt = attachmentsOf(card.id).length;
  const ds = dueState(card);
  const prefs = board.prefs || {};
  const cov = card.cover;
  const att = cov && cov.attachment_id ? T.attachments.get(cov.attachment_id) : null;
  const full = cov && cov.size === 'full' && cov.color;
  const fields = fieldsOf(board.id).filter(f => f.on_front && card.fields && card.fields[f.id] != null && card.fields[f.id] !== '');
  let age = '';
  if (prefs.cardAging && card.updated_at) { const d = (Date.now() - new Date(card.updated_at)) / 864e5; age = d > 28 ? ' idade3' : d > 14 ? ' idade2' : d > 7 ? ' idade1' : ''; }
  const watching = (card.watchers || []).includes(A.me());
  const menu = e => { e.preventDefault(); e.stopPropagation(); openPop(e.currentTarget.closest('.cartao').querySelector('.lapis') || e, ({ close }) => html`<${CardMenu} cardId=${card.id} close=${close} />`, { w: 240 }); };
  return html`<div class=${'cartao' + (full ? ' capa-cheia' : '') + (card.is_template ? ' modelo' : '') + (card.due_done ? ' feito-ok' : '') + age} data-id=${card.id}
    style=${full ? `background:${LABEL_COLORS[cov.color]?.hex};border-color:transparent` : ''} onClick=${() => openCard(card.id)} onContextMenu=${menu}>
    <button class="ib lapis" title="Editar" onClick=${menu}><${Icon} n="edit" s=${14} /></button>
    ${prefs.showCovers !== false && att && /^image\//.test(att.mime || '') ? html`<img class="capa-img" src=${att.url} loading="lazy" alt="" />` : null}
    ${cov && cov.color && !full ? html`<div class="capa" style=${`background:${LABEL_COLORS[cov.color]?.hex}`}></div>` : null}
    <div class="corpo">
      ${labels.length && !full ? html`<div class="etqs" onClick=${e => { e.stopPropagation(); localStorage.setItem(SHORT_KEY, short ? '0' : '1'); uiBump(); }}>${labels.map(l => html`<${LabelPill} key=${l.id} l=${l} compact=${short} />`)}</div>` : null}
      <div class="tit"><${Concluir} card=${card} />${prefs.cardNumbers ? html`<span class="num">#${card.number}</span>` : null}${card.title}</div>
      ${fields.length ? html`<div class="campos">${fields.map(f => html`<span class="campo" key=${f.id}>${f.name}: ${fieldText(f, card.fields[f.id])}</span>`)}</div>` : null}
      <div class="pe"><div class="badges">
        ${watching ? html`<span class="bdg" title="Você segue este cartão"><${Icon} n="eye" s=${14} /></span>` : null}
        ${card.due_at || card.start_at ? html`<span class=${'bdg bdg-data ' + (ds || '')} title=${ds === 'feito' ? 'Concluído (clique para desmarcar)' : 'Clique para marcar como concluído'}
          onClick=${e => { if (!card.due_at) return; e.stopPropagation(); A.updateCard(card.id, { due_done: !card.due_done }); }}>
          <${Icon} n="clock" s=${13} />${card.start_at && card.due_at ? fmtDate(card.start_at, { time: false }) + ' a ' : card.start_at ? 'Início: ' : ''}${fmtDate(card.due_at || card.start_at, { time: false })}</span>` : null}
        ${card.description ? html`<span class="bdg" title="Tem descrição"><${Icon} n="text" s=${14} /></span>` : null}
        ${ncom ? html`<span class="bdg" title="Comentários"><${Icon} n="comment" s=${14} />${ncom}</span>` : null}
        ${natt ? html`<span class="bdg" title="Anexos"><${Icon} n="clip" s=${14} />${natt}</span>` : null}
        ${prog.total ? html`<span class=${'bdg bdg-chk' + (prog.done === prog.total ? ' ok' : '')} title="Checklist"><${Icon} n="checkbox" s=${14} />${prog.done}/${prog.total}</span>` : null}
      </div>${(card.members || []).length ? html`<${Avatars} ids=${card.members} size=${24} max=${4} />` : null}</div>
    </div>
  </div>`;
}

// Circulo de concluir: na frente do cartao (aparece ao passar o mouse) e no cartao aberto. Nao depende de data.
export function Concluir({ card, grande }) {
  const ok = isDone(card), noFeito = isDoneList(card.list_id);
  const titulo = !ok ? 'Concluir (vai para o Feito)' : noFeito ? 'Concluído. Para reabrir, arraste para outra lista' : 'Concluído: clique para reabrir';
  const clicar = e => { e.stopPropagation(); e.preventDefault(); const r = A.toggleConcluido(card.id);
    if (r === 'concluido') toast('Concluído' + (isDoneList(T.cards.get(card.id)?.list_id) ? ': foi para o Feito' : ''));
    else if (r === 'no-feito') toast('Já está no Feito. Para reabrir, arraste para outra lista.'); };
  return html`<button type="button" class=${'conc' + (ok ? ' on' : '') + (grande ? ' conc-g' : '')} title=${titulo} aria-label=${titulo} aria-pressed=${ok}
    onMouseDown=${e => e.stopPropagation()} onClick=${clicar}><${Icon} n="check" s=${grande ? 15 : 11} /></button>`;
}

// ---------- menu da lista ----------
function ListMenu({ list, board, close, onAdd }) {
  const [pg, setPg] = useState('');
  const lists = listsOf(board.id).filter(l => l.id !== list.id);
  const templates = cardsOfBoard(board.id).filter(c => c.is_template);
  const back = html`<button class="bt bt-q bt-sm" style="margin-bottom:6px" onClick=${() => setPg('')}><${Icon} n="left" s=${14} /> Voltar</button>`;
  if (pg === 'ordenar') return html`<div class="menu">${back}
    ${[['due', 'Data de entrega'], ['created_desc', 'Mais recentes primeiro'], ['created', 'Mais antigos primeiro'], ['title', 'Nome (A a Z)'], ['number', 'Número do cartão']].map(([k, t]) => html`<button key=${k} onClick=${() => { A.sortList(list.id, k); close(); }}>${t}</button>`)}</div>`;
  if (pg === 'mover-todos') return html`<div class="menu">${back}<p class="leg" style="margin:0 6px 6px">Mover todos os cartões de "${list.name}" para:</p>
    ${lists.map(l => html`<button key=${l.id} onClick=${() => { A.moveAllCards(list.id, l.id); close(); }}>${l.name}</button>`)}</div>`;
  if (pg === 'mover-lista') return html`<div class="menu">${back}<p class="leg" style="margin:0 6px 6px">Mover a lista para o projeto:</p>
    ${boardsOpen().filter(b => b.id !== board.id).map(b => html`<button key=${b.id} onClick=${() => { A.moveListToBoard(list.id, b.id); close(); toast('Lista movida para ' + b.name); }}><span class="qd" style=${`background:${boardColor(b)}`}></span>${b.name}</button>`)}</div>`;
  if (pg === 'cor') return html`<div>${back}<div class="cores">
    ${Object.keys(LABEL_COLORS).filter(k => !k.endsWith('_light')).map(k => html`<button key=${k} title=${LABEL_COLORS[k].name} class=${list.color === k ? 'on' : ''} style=${`background:${LABEL_COLORS[k].hex}`} onClick=${() => A.updateList(list.id, { color: k })}></button>`)}</div>
    <button class="bt bt-bloco" style="margin-top:10px" onClick=${() => A.updateList(list.id, { color: null })}>Sem cor</button></div>`;
  if (pg === 'modelo') return html`<div class="menu">${back}
    ${templates.length ? templates.map(t => html`<button key=${t.id} onClick=${() => { const n = A.copyCard(t.id, { toListId: list.id }); A.updateCard(n.id, { is_template: false }, { silent: true }); close(); openCard(n.id); }}><${Icon} n="template" s=${15} />${t.title}</button>`)
      : html`<p class="leg" style="margin:6px">Nenhum modelo neste projeto. Abra um cartão e use "Tornar modelo".</p>`}</div>`;
  return html`<div class="menu">
    <button onClick=${() => { close(); onAdd(); }}><${Icon} n="plus" s=${15} />Adicionar cartão</button>
    <button onClick=${() => setPg('modelo')}><${Icon} n="template" s=${15} />Criar a partir de modelo</button>
    <button onClick=${async () => { close(); const n = await promptBox('Nome da cópia da lista', list.name); if (n) A.copyList(list.id, n); }}><${Icon} n="copy" s=${15} />Copiar lista</button>
    <button onClick=${() => setPg('mover-lista')}><${Icon} n="move" s=${15} />Mover lista para outro projeto</button>
    <div class="sep"></div>
    <button onClick=${() => setPg('ordenar')}><${Icon} n="sort" s=${15} />Ordenar por...</button>
    <button onClick=${() => setPg('mover-todos')}><${Icon} n="move" s=${15} />Mover todos os cartões</button>
    <button onClick=${async () => { close(); if (await confirmBox(`Arquivar os ${cardsOfList(list.id).length} cartões de "${list.name}"?`, { ok: 'Arquivar' })) A.archiveCardsOfList(list.id); }}><${Icon} n="archive" s=${15} />Arquivar todos os cartões</button>
    <div class="sep"></div>
    <button onClick=${() => { A.updateList(list.id, { is_done: !isDoneList(list) }); close(); toast(isDoneList(list) ? 'Deixou de ser lista de concluídos' : 'Cartão que entrar aqui conta como entrega concluída'); }}><${Icon} n="checkbox" s=${15} />${isDoneList(list) ? 'Deixar de contar como concluídos' : 'Contar como lista de concluídos'}</button>
    <button onClick=${() => setPg('cor')}><${Icon} n="dot" s=${15} />Cor da lista</button>
    <button onClick=${async () => { close(); const v = await promptBox('Limite de cartões na lista (vazio = sem limite)', list.wip ? String(list.wip) : ''); if (v === null) return; const n = parseInt(v, 10); A.updateList(list.id, { wip: n > 0 ? n : null }); }}><${Icon} n="alert" s=${15} />Limite de cartões${list.wip ? ` (${list.wip})` : ''}</button>
    <button onClick=${() => { close(); toggleColl(list.id); }}><${Icon} n="collapse" s=${15} />Recolher lista</button>
    <div class="sep"></div>
    <button class="perigo" onClick=${() => { close(); A.updateList(list.id, { closed: true }); toast('Lista arquivada. Restaure pelo menu do projeto, Itens arquivados.'); }}><${Icon} n="archive" s=${15} />Arquivar esta lista</button>
  </div>`;
}

// ---------- gaveta: menu do projeto ----------
export function BoardMenu({ board, onClose }) {
  useStore();
  const [pg, setPg] = useState('');
  const title = { '': 'Menu', sobre: 'Sobre este projeto', ativ: 'Atividade', arq: 'Itens arquivados', etq: 'Etiquetas', campos: 'Campos personalizados', cfg: 'Configurações', cor: 'Cor do projeto' }[pg];
  const prefs = board.prefs || {};
  const setPref = (k, v) => A.updateBoard(board.id, { prefs: { ...prefs, [k]: v } });
  const watching = (board.watchers || []).includes(A.me());
  let body;
  if (pg === 'sobre') body = html`<div>
    <label class="rot">Responsável pelo projeto</label>
    <select class="in" value=${board.owner || ''} onChange=${e => A.updateBoard(board.id, { owner: e.target.value || null })}>
      <option value="">Ninguém</option>${profiles().map(p => html`<option value=${p.id}>${p.name} (${p.role})</option>`)}</select>
    <label class="rot">Descrição</label>
    <${DescEditor} value=${board.description} onSave=${v => A.updateBoard(board.id, { description: v })} />
    ${board.trello_url ? html`<p class="leg" style="margin-top:14px">Importado do Trello: <a href=${board.trello_url} target="_blank" rel="noopener">quadro original</a></p>` : null}
  </div>`;
  else if (pg === 'ativ') body = html`<div>${activityOfBoard(board.id).slice(0, 300).map(a => html`<${ActivityItem} key=${a.id} a=${a} showCard />`)}${!activityOfBoard(board.id).length ? html`<p class="vazio">Sem atividade ainda.</p>` : null}</div>`;
  else if (pg === 'arq') body = html`<${Archived} board=${board} />`;
  else if (pg === 'etq') body = html`<${LabelEditor} boardId=${board.id} />`;
  else if (pg === 'campos') body = html`<${FieldsManager} boardId=${board.id} />`;
  else if (pg === 'cor') body = html`<div class="cores">${Object.entries(BOARD_COLORS).map(([k, v]) => html`<button key=${k} title=${k} class=${board.color === k ? 'on' : ''} style=${`background:${v}`} onClick=${() => A.updateBoard(board.id, { color: k })}></button>`)}</div>`;
  else if (pg === 'cfg') body = html`<div>
    <label class="op"><input type="checkbox" checked=${!!prefs.prioridade} onChange=${e => setPref('prioridade', e.target.checked)} /> Prioridade total (selo no menu, no início e no cabeçalho)</label>
    <label class="op"><input type="checkbox" checked=${prefs.showCovers !== false} onChange=${e => setPref('showCovers', e.target.checked)} /> Mostrar capas de imagem nos cartões</label>
    <label class="op"><input type="checkbox" checked=${!!prefs.cardNumbers} onChange=${e => setPref('cardNumbers', e.target.checked)} /> Mostrar número do cartão (#12)</label>
    <label class="op"><input type="checkbox" checked=${!!prefs.cardAging} onChange=${e => setPref('cardAging', e.target.checked)} /> Envelhecer cartões parados (somem aos poucos depois de 1, 2 e 4 semanas sem mexer)</label>
  </div>`;
  else body = html`<div class="menu">
    <button onClick=${() => setPg('sobre')}><${Icon} n="info" s=${16} />Sobre este projeto</button>
    <button onClick=${() => setPg('ativ')}><${Icon} n="history" s=${16} />Atividade</button>
    <button onClick=${() => setPg('arq')}><${Icon} n="archive" s=${16} />Itens arquivados</button>
    <div class="sep"></div>
    <button onClick=${() => setPg('cor')}><span class="qd" style=${`background:${boardColor(board)};width:16px;height:16px`}></span>Cor do projeto</button>
    <button onClick=${() => setPg('etq')}><${Icon} n="tag" s=${16} />Etiquetas</button>
    <button onClick=${() => setPg('campos')}><${Icon} n="fields" s=${16} />Campos personalizados</button>
    <button onClick=${() => setPg('cfg')}><${Icon} n="settings" s=${16} />Configurações</button>
    <div class="sep"></div>
    <button onClick=${() => A.toggleWatch('boards', board.id)}><${Icon} n="eye" s=${16} />${watching ? 'Deixar de seguir o projeto' : 'Seguir o projeto'}</button>
    <button onClick=${async () => { const n = await promptBox('Nome do novo projeto', board.name + ' (cópia)'); if (!n) return; const keep = await confirmBox('Levar os cartões junto?', { ok: 'Levar cartões', detail: 'Cancelar copia só listas, etiquetas, campos e automações.' }); const nb = A.copyBoard(board.id, { name: n, keepCards: keep }); onClose(); go('/b/' + nb.id); }}><${Icon} n="copy" s=${16} />Copiar projeto</button>
    <button onClick=${() => exportJSON(board)}><${Icon} n="download" s=${16} />Exportar JSON</button>
    <button onClick=${() => exportCSV(board)}><${Icon} n="download" s=${16} />Exportar planilha (CSV)</button>
    <div class="sep"></div>
    ${board.closed ? html`<button onClick=${() => A.updateBoard(board.id, { closed: false })}><${Icon} n="restore" s=${16} />Restaurar projeto</button>`
      : html`<button class="perigo" onClick=${async () => { if (await confirmBox(`Arquivar o projeto "${board.name}"?`, { ok: 'Arquivar', detail: 'Ele sai do menu e fica em Arquivados, de onde volta quando quiser.' })) { A.updateBoard(board.id, { closed: true }); onClose(); go('/'); } }}><${Icon} n="archive" s=${16} />Arquivar projeto</button>`}
    ${A.isGestor() ? html`<button class="perigo" onClick=${async () => { if (await confirmBox(`Excluir "${board.name}" de vez?`, { ok: 'Excluir de vez', danger: true, detail: 'Apaga listas, cartões, comentários e anexos. Não tem volta.' })) { A.deleteBoard(board.id); onClose(); go('/'); } }}><${Icon} n="trash" s=${16} />Excluir projeto</button>` : null}
  </div>`;
  return html`<div class="gaveta">
    <div class="gaveta-h">${pg ? html`<button class="ib" onClick=${() => setPg('')}><${Icon} n="left" /></button>` : html`<span style="width:32px"></span>`}<b>${title}</b><button class="ib" onClick=${onClose}><${Icon} n="x" /></button></div>
    <div class="gaveta-b">${body}</div></div>`;
}

export function DescEditor({ value, onSave, placeholder = 'Escreva os detalhes. Aceita **negrito**, *itálico*, listas com - e links.' }) {
  const [ed, setEd] = useState(false);
  const [v, setV] = useState(value || '');
  useEffect(() => { if (!ed) setV(value || ''); }, [value, ed]);
  if (!ed) return value ? html`<div class="desc-view" onClick=${e => { if (!e.target.closest('a')) setEd(true); }}><${Md} text=${value} /></div>`
    : html`<div class="desc-vazia" onClick=${() => setEd(true)}>${placeholder}</div>`;
  return html`<div>
    <textarea class="in" rows="7" value=${v} autofocus onInput=${e => setV(e.target.value)} placeholder=${placeholder}
      onKeyDown=${e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { onSave(v); setEd(false); } if (e.key === 'Escape') { e.stopPropagation(); setEd(false); } }}></textarea>
    <div class="linha-h" style="margin-top:8px"><button class="bt bt-pri" onClick=${() => { onSave(v); setEd(false); }}>Salvar</button><button class="bt bt-q" onClick=${() => setEd(false)}>Cancelar</button><span class="leg">Ctrl+Enter salva</span></div>
  </div>`;
}

function Archived({ board }) {
  const [tab, setTab] = useState('cartoes');
  const cards = cardsOfBoard(board.id, true).filter(c => c.closed);
  const lists = listsOf(board.id, true).filter(l => l.closed);
  return html`<div>
    <div class="linha-h" style="margin-bottom:10px"><button class=${'bt bt-sm' + (tab === 'cartoes' ? ' on' : '')} onClick=${() => setTab('cartoes')}>Cartões (${cards.length})</button><button class=${'bt bt-sm' + (tab === 'listas' ? ' on' : '')} onClick=${() => setTab('listas')}>Listas (${lists.length})</button></div>
    ${tab === 'cartoes' ? (cards.length ? cards.map(c => html`<div class="caixa" style="padding:10px;margin-bottom:8px" key=${c.id}>
        <div style="font-weight:500;color:var(--marinho);cursor:pointer" onClick=${() => openCard(c.id)}>${c.title}</div>
        <div class="linha-h" style="margin-top:6px"><button class="bt bt-sm" onClick=${() => A.updateCard(c.id, { closed: false })}>Restaurar</button>
        <button class="bt bt-sm bt-q" style="color:var(--vermelho)" onClick=${async () => { if (await confirmBox('Excluir o cartão de vez?', { ok: 'Excluir', danger: true })) A.deleteCard(c.id); }}>Excluir</button></div></div>`) : html`<p class="vazio">Nenhum cartão arquivado.</p>`)
      : (lists.length ? lists.map(l => html`<div class="caixa linha-h" style="padding:10px;margin-bottom:8px" key=${l.id}><span class="cresce">${l.name} <span class="leg">${plural(cardsOfList(l.id).length, 'cartão', 'cartões')}</span></span><button class="bt bt-sm" onClick=${() => A.updateList(l.id, { closed: false })}>Restaurar</button></div>`) : html`<p class="vazio">Nenhuma lista arquivada.</p>`)}
  </div>`;
}

// ---------- exportar ----------
function boardRows(board) {
  const ids = new Set([board.id]);
  const out = { exportado_em: new Date().toISOString(), app: 'Dexter Quadros' };
  for (const t of ['boards', 'lists', 'cards', 'labels', 'checklists', 'check_items', 'comments', 'attachments', 'custom_fields', 'automations', 'activity'])
    out[t] = [...T[t].values()].filter(r => t === 'boards' ? r.id === board.id : ids.has(r.board_id));
  return out;
}
function exportJSON(board) { download(slug(board.name) + '.json', JSON.stringify(boardRows(board), null, 1)); }
const slug = s => (s || 'projeto').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w]+/g, '-').replace(/^-|-$/g, '').toLowerCase();
function exportCSV(board) {
  const q = v => '"' + String(v ?? '').replace(/"/g, '""') + '"';
  const fields = fieldsOf(board.id);
  const head = ['Número', 'Cartão', 'Lista', 'Etiquetas', 'Membros', 'Início', 'Entrega', 'Concluído', 'Checklist', 'Descrição', 'Arquivado', ...fields.map(f => f.name)];
  const rows = cardsOfBoard(board.id, true).map(c => {
    const p = checkProgress(c.id);
    return [c.number, c.title, T.lists.get(c.list_id)?.name, (c.labels || []).map(id => T.labels.get(id)?.name || T.labels.get(id)?.color).join(', '),
      (c.members || []).map(id => profile(id)?.name).join(', '), c.start_at ? fmtDate(c.start_at, { year: true }) : '', c.due_at ? fmtDate(c.due_at, { year: true }) : '',
      c.due_done ? 'sim' : '', p.total ? `${p.done}/${p.total}` : '', c.description, c.closed ? 'sim' : '', ...fields.map(f => fieldText(f, (c.fields || {})[f.id]))];
  });
  download(slug(board.name) + '.csv', '﻿' + [head, ...rows].map(r => r.map(q).join(';')).join('\r\n'), 'text/csv;charset=utf-8');
}
