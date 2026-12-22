// Tudo que altera dados passa por aqui: grava na tela na hora (otimista), manda para o banco numa fila
// em ordem, registra a atividade e avisa a automacao (fire).
import { isDoneList } from './store.js';
import { T, bump, setLocal, removeLocal, listsOf, cardsOfList, cardsOfBoard, labelsOf, checklistsOf, itemsOf, itemsOfCard, commentsOf, attachmentsOf, fieldsOf, automationsOf, profile, profiles } from './store.js';
import { SESSION } from './db.js';

let db = null;
export function setDB(d) { db = d; }
export const getDB = () => db;

// ---------- quem sou eu ----------
export const me = () => localStorage.getItem('dq-me');
export function setMe(id) { if (id) localStorage.setItem('dq-me', id); else localStorage.removeItem('dq-me'); bump(); }
export const isGestor = () => (profile(me())?.role || '') === 'Sócio Gestor';

export const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2)).replace(/-/g, '');
export const now = () => new Date().toISOString();

// ---------- fila de gravacao ----------
const savingSubs = new Set();
export const saving = { count: 0, error: null };
export const onSaving = f => { savingSubs.add(f); return () => savingSubs.delete(f); };
const notifySaving = () => savingSubs.forEach(f => f(saving));
let chain = Promise.resolve();
let toastFn = (m) => console.warn(m);
export function setToast(f) { toastFn = f; }
const sleep = ms => new Promise(r => setTimeout(r, ms));
function write(fn) {
  saving.count++; notifySaving();
  chain = chain.then(async () => {
    for (let i = 0; ; i++) {
      try { await fn(); saving.error = null; return; }
      catch (e) {
        const net = /fetch|network|Failed|timeout|503|502|504/i.test(e.message || '');
        if (net && i < 4) { saving.error = 'sem conexão, tentando de novo'; notifySaving(); await sleep([1000, 3000, 8000, 15000][i]); continue; }
        console.error(e); saving.error = e.message; toastFn('Não salvou: ' + e.message, 'erro'); return;
      }
    }
  }).finally(() => { saving.count--; notifySaving(); });
  return chain;
}
const stamp = o => { o.updated_at = now(); o.upd_by = SESSION; return o; };

export function ins(t, rows) {
  rows = [].concat(rows).map(r => stamp({ ...r }));
  if (!rows.length) return chain;
  rows.forEach(r => setLocal(t, r)); bump();
  return write(() => db.upsert(t, rows));
}
export function upd(t, id, patch) {
  const cur = T[t].get(id); if (!cur) return chain;
  patch = stamp({ ...patch });
  setLocal(t, { id, ...patch }); bump();
  return write(() => db.update(t, id, patch));
}
export function del(t, ids) {
  ids = [].concat(ids).filter(Boolean); if (!ids.length) return chain;
  ids.forEach(id => removeLocal(t, id)); bump();
  return write(() => db.remove(t, ids));
}
export const flush = () => chain;

// ---------- atividade e automacao ----------
export function log(type, { board_id, card_id = null, ...data }) {
  ins('activity', { id: uid(), board_id, card_id, actor: me(), type, data, created_at: now() });
}
export const hooks = { event: null };
let depth = 0;
export function fire(evt) {
  if (!hooks.event || depth > 2) return;
  depth++;
  try { hooks.event(evt); } catch (e) { console.error('automação', e); } finally { depth--; }
}

// ---------- posicao ----------
const GAP = 65536;
export function posAt(arr, index, excludeId) {
  const a = excludeId ? arr.filter(x => x.id !== excludeId) : arr;
  index = Math.max(0, Math.min(index ?? a.length, a.length));
  const prev = a[index - 1], next = a[index];
  if (!prev && !next) return GAP;
  if (!prev) return next.pos / 2;
  if (!next) return prev.pos + GAP;
  return (prev.pos + next.pos) / 2;
}
function renumberIfTight(t, arr) {
  for (let i = 1; i < arr.length; i++) if (Math.abs(arr[i].pos - arr[i - 1].pos) < 1e-3) {
    arr.forEach((x, j) => upd(t, x.id, { pos: (j + 1) * GAP }));
    return;
  }
}

// ---------- projetos (boards) ----------
export const DEFAULT_LABELS = ['green', 'yellow', 'orange', 'red', 'purple', 'blue'];
export function createBoard({ name, color = 'azul', description = '', lists = ['A fazer', 'Em andamento', 'Feito'] }) {
  const all = [...T.boards.values()];
  const board = { id: uid(), name, description, color, pos: (Math.max(0, ...all.map(b => b.pos || 0)) + GAP), closed: false, owner: me(), starred_by: [], watchers: [], prefs: { showCovers: true }, is_template: false, next_number: 1, created_by: me(), created_at: now() };
  ins('boards', board);
  ins('lists', lists.map((n, i) => ({ id: uid(), board_id: board.id, name: n, pos: (i + 1) * GAP, closed: false, created_at: now() })));
  ins('labels', DEFAULT_LABELS.map((c, i) => ({ id: uid(), board_id: board.id, name: '', color: c, pos: i })));
  log('board.create', { board_id: board.id, name });
  return board;
}
export function updateBoard(id, patch) {
  const b = T.boards.get(id); if (!b) return;
  upd('boards', id, patch);
  if ('name' in patch && patch.name !== b.name) log('board.rename', { board_id: id, from: b.name, to: patch.name });
  if ('closed' in patch && patch.closed !== b.closed) log(patch.closed ? 'board.archive' : 'board.restore', { board_id: id, name: b.name });
}
export function toggleStar(boardId) {
  const b = T.boards.get(boardId), m = me();
  const s = new Set(b.starred_by || []); s.has(m) ? s.delete(m) : s.add(m);
  upd('boards', boardId, { starred_by: [...s] });
}
export function toggleWatch(table, id) {
  const r = T[table].get(id), m = me();
  const s = new Set(r.watchers || []); s.has(m) ? s.delete(m) : s.add(m);
  upd(table, id, { watchers: [...s] });
}
export function deleteBoard(id) {
  if (!isGestor()) { toastFn('Só o Sócio Gestor exclui projeto de vez. Arquive.', 'erro'); return; }
  for (const a of T.attachments.values()) if (a.board_id === id && a.path) db.removeFile(a.path).catch(() => {});
  del('activity', [...T.activity.values()].filter(a => a.board_id === id).map(a => a.id));
  del('boards', id);
}

// Copia um projeto inteiro (listas, etiquetas, campos, automacoes e, se pedir, cartoes com checklists)
export function copyBoard(boardId, { name, keepCards = true, asTemplate = false } = {}) {
  const src = T.boards.get(boardId);
  const map = new Map(); const nid = old => { if (!map.has(old)) map.set(old, uid()); return map.get(old); };
  const nb = { ...src, id: nid(src.id), name: name || src.name + ' (cópia)', starred_by: [], watchers: [], is_template: asTemplate, closed: false, created_by: me(), created_at: now(), trello_url: null, pos: Math.max(0, ...[...T.boards.values()].map(b => b.pos || 0)) + GAP };
  ins('boards', nb);
  ins('labels', labelsOf(boardId).map(l => ({ ...l, id: nid(l.id), board_id: nb.id })));
  ins('custom_fields', fieldsOf(boardId).map(f => ({ ...f, id: nid(f.id), board_id: nb.id })));
  const lists = listsOf(boardId);
  ins('lists', lists.map(l => ({ ...l, id: nid(l.id), board_id: nb.id, created_at: now() })));
  if (keepCards) {
    const cards = lists.flatMap(l => cardsOfList(l.id));
    ins('cards', cards.map(c => ({ ...c, id: nid(c.id), board_id: nb.id, list_id: map.get(c.list_id), labels: (c.labels || []).map(x => map.get(x)).filter(Boolean), fields: Object.fromEntries(Object.entries(c.fields || {}).map(([k, v]) => [map.get(k), v]).filter(([k]) => k)), cover: c.cover && c.cover.attachment_id ? null : c.cover, watchers: [], created_at: now() })));
    const cls = cards.flatMap(c => checklistsOf(c.id));
    ins('checklists', cls.map(cl => ({ ...cl, id: nid(cl.id), board_id: nb.id, card_id: map.get(cl.card_id) })));
    ins('check_items', cls.flatMap(cl => itemsOf(cl.id)).map(it => ({ ...it, id: nid(it.id), board_id: nb.id, card_id: map.get(it.card_id), checklist_id: map.get(it.checklist_id) })));
  }
  let autos = JSON.stringify(automationsOf(boardId));
  for (const [o, n] of map) autos = autos.split(o).join(n);
  ins('automations', JSON.parse(autos).map(a => ({ ...a, id: uid(), board_id: nb.id, state: {}, last_run: null })));
  log('board.create', { board_id: nb.id, name: nb.name, from: src.name });
  return nb;
}

// ---------- listas ----------
export function createList(boardId, name, index) {
  const lists = listsOf(boardId);
  const l = { id: uid(), board_id: boardId, name, pos: posAt(lists, index ?? lists.length), closed: false, created_at: now() };
  ins('lists', l);
  log('list.create', { board_id: boardId, name });
  return l;
}
export function updateList(id, patch) {
  const l = T.lists.get(id); if (!l) return;
  upd('lists', id, patch);
  if ('name' in patch && patch.name !== l.name) log('list.rename', { board_id: l.board_id, from: l.name, to: patch.name });
  if ('closed' in patch && patch.closed !== l.closed) log(patch.closed ? 'list.archive' : 'list.restore', { board_id: l.board_id, name: l.name });
}
export function moveList(listId, index) {
  const l = T.lists.get(listId);
  const lists = listsOf(l.board_id);
  upd('lists', listId, { pos: posAt(lists, index, listId) });
  renumberIfTight('lists', listsOf(l.board_id));
}
export function moveListToBoard(listId, boardId) {
  const l = T.lists.get(listId);
  const cards = cardsOfList(listId, true);
  const lists = listsOf(boardId);
  upd('lists', listId, { board_id: boardId, pos: posAt(lists, lists.length) });
  cards.forEach(c => moveCard(c.id, listId, undefined, { boardChangeOnly: boardId }));
  log('list.move', { board_id: boardId, name: l.name });
}
export function copyList(listId, name) {
  const l = T.lists.get(listId);
  const lists = listsOf(l.board_id);
  const i = lists.findIndex(x => x.id === listId);
  const nl = createList(l.board_id, name || l.name, i + 1);
  cardsOfList(listId).forEach(c => copyCard(c.id, { toListId: nl.id, silent: true }));
  return nl;
}
export function archiveCardsOfList(listId) { cardsOfList(listId).forEach(c => updateCard(c.id, { closed: true })); }
export function moveAllCards(fromListId, toListId) {
  const cards = cardsOfList(fromListId);
  cards.forEach(c => moveCard(c.id, toListId));
}
export function sortList(listId, by) {
  const cards = [...cardsOfList(listId)];
  const far = '9999';
  const key = {
    due: c => c.due_at || far, created: c => c.created_at || '', created_desc: c => c.created_at || '',
    title: c => (c.title || '').toLowerCase(), number: c => String(c.number || 0).padStart(8, '0'),
  }[by];
  cards.sort((a, b) => key(a).localeCompare(key(b)));
  if (by === 'created_desc') cards.reverse();
  cards.forEach((c, i) => upd('cards', c.id, { pos: (i + 1) * GAP }));
}

// ---------- cartoes ----------
export function createCard(listId, title, extra = {}, { index, top = false } = {}) {
  const list = T.lists.get(listId); const board = T.boards.get(list.board_id);
  const cards = cardsOfList(listId);
  const pos = posAt(cards, top ? 0 : index ?? cards.length);
  const number = board.next_number || (Math.max(0, ...cardsOfBoard(board.id, true).map(c => c.number || 0)) + 1);
  upd('boards', board.id, { next_number: number + 1 });
  const card = { id: uid(), board_id: board.id, list_id: listId, title, description: '', pos, closed: false, number, labels: [], members: [], watchers: [], fields: {}, due_done: false, cover: null, is_template: false, created_by: me(), created_at: now(), ...extra };
  if (isDoneList(list) && !card.done_at) { card.done_at = now(); card.done_by = me(); }
  ins('cards', card);
  log('card.create', { board_id: board.id, card_id: card.id, card_title: title, list: list.name });
  fire({ type: 'card.create', card_id: card.id, board_id: board.id, list_id: listId });
  return card;
}
export function updateCard(id, patch, { silent = false } = {}) {
  const c = T.cards.get(id); if (!c) return;
  const base = { board_id: c.board_id, card_id: id, card_title: patch.title || c.title };
  if ('due_done' in patch) {
    if (patch.due_done) { patch.done_at = c.done_at || now(); patch.done_by = c.done_by || me(); }
    else if (!isDoneList(c.list_id)) { patch.done_at = null; patch.done_by = null; }
  }
  upd('cards', id, patch);
  if (silent) return;
  if ('title' in patch && patch.title !== c.title) log('card.rename', { ...base, from: c.title, to: patch.title });
  if ('due_at' in patch && (patch.due_at ?? null) !== (c.due_at ?? null)) log('card.due', { ...base, due_at: patch.due_at });
  if ('start_at' in patch && (patch.start_at ?? null) !== (c.start_at ?? null)) log('card.start', { ...base, start_at: patch.start_at });
  if ('due_done' in patch && !!patch.due_done !== !!c.due_done) { log('card.due_done', { ...base, value: patch.due_done }); fire({ type: 'card.due_done', card_id: id, board_id: c.board_id, value: patch.due_done }); }
  if ('description' in patch && (patch.description || '') !== (c.description || '')) log('card.desc', base);
  if ('closed' in patch && patch.closed !== c.closed) log(patch.closed ? 'card.archive' : 'card.restore', base);
}
// Circulo de concluir (frente do cartao e cartao aberto), com ou sem data, em qualquer projeto.
// Conclui = marca a entrega e leva ao topo do Feito. Se o projeto tem a regra "concluido vai para o Feito",
// ela faz a mudanca de lista; senao, movo aqui. Ja no Feito: nao reabre por aqui (arrastar para fora).
export function toggleConcluido(cardId) {
  const c = T.cards.get(cardId); if (!c) return '';
  if (isDoneList(c.list_id)) return 'no-feito';
  if (c.due_done) { updateCard(cardId, { due_done: false }); return 'reaberto'; }
  const regra = automationsOf(c.board_id).some(a => a.enabled !== false && a.kind === 'rule' && a.trigger?.type === 'card.due_done' && (a.actions || []).some(x => x.type === 'move_to'));
  updateCard(cardId, { due_done: true });
  if (!regra) { const feito = listsOf(c.board_id).find(l => isDoneList(l)); if (feito && T.cards.get(cardId)?.list_id !== feito.id) moveCard(cardId, feito.id, 0); }
  return 'concluido';
}
function nextNumber(boardId) {
  const b = T.boards.get(boardId);
  const n = b.next_number || 1; upd('boards', boardId, { next_number: n + 1 }); return n;
}
function mapLabelsTo(labelIds, fromBoard, toBoard) {
  const target = labelsOf(toBoard);
  const out = [];
  for (const id of labelIds || []) {
    const l = T.labels.get(id); if (!l) continue;
    let t = target.find(x => x.name === l.name && x.color === l.color);
    if (!t) { t = { id: uid(), board_id: toBoard, name: l.name, color: l.color, pos: target.length + out.length }; ins('labels', t); }
    out.push(t.id);
  }
  return out;
}
export function moveCard(cardId, toListId, index, { boardChangeOnly } = {}) {
  const c = T.cards.get(cardId); if (!c) return;
  const toList = T.lists.get(toListId); const fromList = T.lists.get(c.list_id);
  const toBoard = boardChangeOnly || toList.board_id;
  const patch = {};
  if (!boardChangeOnly) {
    const target = cardsOfList(toListId).filter(x => x.id !== cardId);
    patch.list_id = toListId;
    patch.pos = posAt(target, index ?? target.length);
    // entrou na lista de concluidos: anota quando e quem; saiu: desfaz (se a entrega nao estiver marcada)
    const was = isDoneList(fromList), will = isDoneList(toList);
    if (will && !was && !c.done_at) { patch.done_at = now(); patch.done_by = me(); }
    if (!will && was && !c.due_done) { patch.done_at = null; patch.done_by = null; }
  }
  if (toBoard !== c.board_id) {
    patch.board_id = toBoard;
    patch.labels = mapLabelsTo(c.labels, c.board_id, toBoard);
    patch.fields = {};
    patch.number = nextNumber(toBoard);
    for (const t of ['checklists', 'check_items', 'comments', 'attachments'])
      for (const r of [...T[t].values()]) if (r.card_id === cardId) upd(t, r.id, { board_id: toBoard });
  }
  upd('cards', cardId, patch);
  if (!boardChangeOnly) renumberIfTight('cards', cardsOfList(toListId));
  const base = { board_id: toBoard, card_id: cardId, card_title: c.title };
  if (toBoard !== c.board_id) log('card.move_board', { ...base, from_board: T.boards.get(c.board_id)?.name, to_board: T.boards.get(toBoard)?.name });
  if (!boardChangeOnly && fromList && fromList.id !== toListId) {
    log('card.move', { ...base, from: fromList.name, to: toList.name });
    fire({ type: 'card.move', card_id: cardId, board_id: toBoard, list_id: toListId, from_list_id: fromList.id });
  }
}
export function copyCard(cardId, { toListId, index, title, keep = {}, silent = false } = {}) {
  const k = { labels: true, members: true, checklists: true, attachments: true, comments: false, dates: true, fields: true, ...keep };
  const c = T.cards.get(cardId);
  const list = T.lists.get(toListId || c.list_id);
  const sameBoard = list.board_id === c.board_id;
  const extra = {
    description: c.description,
    labels: k.labels ? (sameBoard ? [...(c.labels || [])] : mapLabelsTo(c.labels, c.board_id, list.board_id)) : [],
    members: k.members ? [...(c.members || [])] : [],
    start_at: k.dates ? c.start_at : null, due_at: k.dates ? c.due_at : null, due_reminder: c.due_reminder,
    fields: k.fields && sameBoard ? { ...(c.fields || {}) } : {},
    cover: c.cover && !c.cover.attachment_id ? c.cover : null,
  };
  const n = createCard(list.id, title || c.title, extra, { index });
  if (k.checklists) for (const cl of checklistsOf(cardId)) {
    const ncl = { ...cl, id: uid(), card_id: n.id, board_id: list.board_id };
    ins('checklists', ncl);
    ins('check_items', itemsOf(cl.id).map(it => ({ ...it, id: uid(), checklist_id: ncl.id, card_id: n.id, board_id: list.board_id })));
  }
  if (k.attachments) ins('attachments', attachmentsOf(cardId).map(a => ({ ...a, id: uid(), card_id: n.id, board_id: list.board_id, path: null })));
  if (k.comments) ins('comments', commentsOf(cardId).map(x => ({ ...x, id: uid(), card_id: n.id, board_id: list.board_id })));
  if (!silent) log('card.copy', { board_id: list.board_id, card_id: n.id, card_title: n.title, from: c.title });
  return n;
}
export function deleteCard(id) {
  const c = T.cards.get(id); if (!c) return;
  for (const a of attachmentsOf(id)) if (a.path) db.removeFile(a.path).catch(() => {});
  log('card.delete', { board_id: c.board_id, card_title: c.title });
  del('cards', id);
}
export function toggleCardMember(cardId, memberId) {
  const c = T.cards.get(cardId);
  const s = new Set(c.members || []); const add = !s.has(memberId);
  add ? s.add(memberId) : s.delete(memberId);
  upd('cards', cardId, { members: [...s] });
  log(add ? 'card.member_add' : 'card.member_remove', { board_id: c.board_id, card_id: cardId, card_title: c.title, member: memberId });
  if (add) fire({ type: 'card.member_add', card_id: cardId, board_id: c.board_id, member: memberId });
}
export function toggleCardLabel(cardId, labelId) {
  const c = T.cards.get(cardId);
  const s = new Set(c.labels || []); const add = !s.has(labelId);
  add ? s.add(labelId) : s.delete(labelId);
  upd('cards', cardId, { labels: [...s] });
  const l = T.labels.get(labelId);
  log(add ? 'card.label_add' : 'card.label_remove', { board_id: c.board_id, card_id: cardId, card_title: c.title, label: l?.name || l?.color });
  if (add) fire({ type: 'card.label_add', card_id: cardId, board_id: c.board_id, label_id: labelId });
}
export function setCardField(cardId, fieldId, value) {
  const c = T.cards.get(cardId);
  const fields = { ...(c.fields || {}) };
  if (value === null || value === '' || value === undefined || value === false) delete fields[fieldId]; else fields[fieldId] = value;
  upd('cards', cardId, { fields });
  const f = T.custom_fields.get(fieldId);
  log('field.set', { board_id: c.board_id, card_id: cardId, card_title: c.title, field: f?.name, value });
}

// ---------- etiquetas e campos ----------
export function createLabel(boardId, name, color) {
  const l = { id: uid(), board_id: boardId, name: name || '', color: color || null, pos: labelsOf(boardId).length };
  ins('labels', l); return l;
}
export const updateLabel = (id, patch) => upd('labels', id, patch);
export function deleteLabel(id) {
  const l = T.labels.get(id);
  for (const c of cardsOfBoard(l.board_id, true)) if ((c.labels || []).includes(id)) upd('cards', c.id, { labels: c.labels.filter(x => x !== id) });
  del('labels', id);
}
export function createField(boardId, { name, type, options = [] }) {
  const f = { id: uid(), board_id: boardId, name, type, options, pos: fieldsOf(boardId).length, on_front: true };
  ins('custom_fields', f); return f;
}
export const updateField = (id, patch) => upd('custom_fields', id, patch);
export function deleteField(id) {
  const f = T.custom_fields.get(id);
  for (const c of cardsOfBoard(f.board_id, true)) if (c.fields && id in c.fields) { const x = { ...c.fields }; delete x[id]; upd('cards', c.id, { fields: x }); }
  del('custom_fields', id);
}

// ---------- checklists ----------
export function addChecklist(cardId, title, copyFromId) {
  const c = T.cards.get(cardId);
  const cls = checklistsOf(cardId);
  const cl = { id: uid(), board_id: c.board_id, card_id: cardId, title: title || 'Checklist', pos: posAt(cls, cls.length), hide_done: false };
  ins('checklists', cl);
  if (copyFromId) ins('check_items', itemsOf(copyFromId).map(it => ({ ...it, id: uid(), checklist_id: cl.id, card_id: cardId, board_id: c.board_id, done: false })));
  log('checklist.add', { board_id: c.board_id, card_id: cardId, card_title: c.title, title: cl.title });
  return cl;
}
export const updateChecklist = (id, patch) => upd('checklists', id, patch);
export function deleteChecklist(id) {
  const cl = T.checklists.get(id); const c = T.cards.get(cl.card_id);
  log('checklist.remove', { board_id: cl.board_id, card_id: cl.card_id, card_title: c?.title, title: cl.title });
  del('checklists', id);
}
export function addItem(checklistId, text, extra = {}) {
  const cl = T.checklists.get(checklistId);
  const items = itemsOf(checklistId);
  const it = { id: uid(), board_id: cl.board_id, card_id: cl.card_id, checklist_id: checklistId, text, done: false, pos: posAt(items, items.length), member: null, due_at: null, ...extra };
  ins('check_items', it); return it;
}
export const updateItem = (id, patch) => upd('check_items', id, patch);
export function toggleItem(id) {
  const it = T.check_items.get(id); const c = T.cards.get(it.card_id);
  upd('check_items', id, { done: !it.done });
  log('item.check', { board_id: it.board_id, card_id: it.card_id, card_title: c?.title, text: it.text, done: !it.done });
  if (!it.done) {
    const items = itemsOf(it.checklist_id);
    if (items.every(x => x.id === id || x.done)) fire({ type: 'checklist.done', card_id: it.card_id, board_id: it.board_id, checklist_id: it.checklist_id });
  }
}
export const deleteItem = id => del('check_items', id);
export function moveItem(id, index) {
  const it = T.check_items.get(id);
  upd('check_items', id, { pos: posAt(itemsOf(it.checklist_id), index, id) });
}
export function itemToCard(id) {
  const it = T.check_items.get(id); const c = T.cards.get(it.card_id);
  const n = createCard(c.list_id, it.text, { members: it.member ? [it.member] : [], due_at: it.due_at });
  del('check_items', id);
  return n;
}

// ---------- comentarios ----------
const norm = s => (s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
export function mentionsIn(text) {
  const t = norm(text);
  return profiles().filter(p => t.includes('@' + norm(p.name)) || t.includes('@' + norm(p.id))).map(p => p.id);
}
export function addComment(cardId, text) {
  const c = T.cards.get(cardId);
  const row = { id: uid(), board_id: c.board_id, card_id: cardId, author: me(), text, reactions: {}, created_at: now() };
  ins('comments', row);
  log('comment.add', { board_id: c.board_id, card_id: cardId, card_title: c.title, comment_id: row.id, excerpt: text.slice(0, 140), mentions: mentionsIn(text) });
  return row;
}
export const editComment = (id, text) => upd('comments', id, { text, edited_at: now() });
export const deleteComment = id => del('comments', id);
export function toggleReaction(id, emoji) {
  const c = T.comments.get(id);
  const r = { ...(c.reactions || {}) }; const s = new Set(r[emoji] || []);
  s.has(me()) ? s.delete(me()) : s.add(me());
  if (s.size) r[emoji] = [...s]; else delete r[emoji];
  upd('comments', id, { reactions: r });
}

// ---------- anexos ----------
export async function uploadAttachment(cardId, file) {
  const c = T.cards.get(cardId);
  if (file.size > 50 * 1024 * 1024) { toastFn('Arquivo acima de 50 MB. Anexe como link.', 'erro'); return; }
  const safe = file.name.normalize('NFD').replace(/[^\w.\-]+/g, '_').slice(-80);
  const path = `${c.board_id}/${cardId}/${uid().slice(0, 10)}-${safe}`;
  toastFn('Enviando ' + file.name + '...');
  const url = await db.upload(file, path);
  const a = { id: uid(), board_id: c.board_id, card_id: cardId, name: file.name, url, mime: file.type, size: file.size, path: db.mode === 'local' ? null : path, created_by: me(), created_at: now() };
  ins('attachments', a);
  if (/^image\//.test(file.type) && !c.cover) upd('cards', cardId, { cover: { attachment_id: a.id, size: 'normal' } });
  log('attachment.add', { board_id: c.board_id, card_id: cardId, card_title: c.title, name: file.name });
  return a;
}
export function addLink(cardId, url, name) {
  const c = T.cards.get(cardId);
  if (!/^https?:\/\//i.test(url)) url = 'https://' + url;
  const a = { id: uid(), board_id: c.board_id, card_id: cardId, name: name || url.replace(/^https?:\/\//, '').slice(0, 80), url, mime: 'link', size: null, path: null, created_by: me(), created_at: now() };
  ins('attachments', a);
  log('attachment.add', { board_id: c.board_id, card_id: cardId, card_title: c.title, name: a.name });
  return a;
}
export function deleteAttachment(id) {
  const a = T.attachments.get(id);
  if (a.path) db.removeFile(a.path).catch(() => {});
  const c = T.cards.get(a.card_id);
  if (c && c.cover && c.cover.attachment_id === id) upd('cards', c.id, { cover: null });
  del('attachments', id);
}

// ---------- perfis ----------
export const updateProfile = (id, patch) => upd('profiles', id, patch);
