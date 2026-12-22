// Estado em memoria: uma Map por tabela (T.cards.get(id)), indices recalculados quando muda a versao,
// e o hook useStore() que redesenha o componente quando qualquer dado muda.
import { useState, useEffect } from '../vendor/preact-htm.js';
import { TABLES, SESSION, cascadeIds } from './db.js';
import { isDoneListRow, DOING_RE, INFO_RE } from './consts.js';

export const T = {};
for (const t of TABLES) T[t] = new Map();

let version = 0;
const subs = new Set();
let scheduled = false;
let holdDepth = 0; // enquanto arrasta, segura o redesenho

export function bump() {
  version++;
  if (scheduled || holdDepth) return;
  scheduled = true;
  requestAnimationFrame(() => { scheduled = false; for (const f of [...subs]) f(version); });
}
export function hold() { holdDepth++; }
export function release() { holdDepth = Math.max(0, holdDepth - 1); if (!holdDepth) bump(); }
export function subscribe(fn) { subs.add(fn); return () => subs.delete(fn); }
export function getVersion() { return version; }

export function useStore() {
  const [, set] = useState(0);
  useEffect(() => subscribe(v => set(v)), []);
  return version;
}

export function loadInto(all) {
  for (const t of TABLES) { T[t].clear(); for (const r of all[t] || []) T[t].set(r.id, r); }
  bump();
}

export function setLocal(t, row) { T[t].set(row.id, { ...T[t].get(row.id), ...row }); }
export function removeLocal(t, id) {
  for (const [ct, cid] of cascadeIds(x => T[x].values(), t, id)) T[ct].delete(cid);
  T[t].delete(id);
}

// Evento do tempo real (ou de outra aba no modo local)
export function applyRemote({ table, type, row, old }) {
  if (!T[table]) return;
  if (type === 'DELETE') { if (old && old.id) removeLocal(table, old.id); }
  else if (row && row.id) {
    const cur = T[table].get(row.id);
    // eco antigo de uma gravacao minha: ignora (a versao local ja e mais nova)
    if (cur && row.upd_by === SESSION && cur.updated_at && row.updated_at && row.updated_at < cur.updated_at) return;
    T[table].set(row.id, { ...cur, ...row });
  }
  bump();
}

// ---------- indices (recalculados uma vez por versao) ----------
let ix = null, ixv = -1;
const byPos = (a, b) => (a.pos ?? 0) - (b.pos ?? 0);
function group(t, key, sort = byPos, filter) {
  const m = new Map();
  for (const r of T[t].values()) {
    if (filter && !filter(r)) continue;
    const k = r[key]; if (k == null) continue;
    let a = m.get(k); if (!a) m.set(k, a = []); a.push(r);
  }
  if (sort) for (const a of m.values()) a.sort(sort);
  return m;
}
export function idx() {
  if (ixv === version && ix) return ix;
  const recent = (a, b) => (b.created_at || '').localeCompare(a.created_at || '');
  ix = {
    listsByBoard: group('lists', 'board_id'),
    cardsByList: group('cards', 'list_id'),
    cardsByBoard: group('cards', 'board_id'),
    labelsByBoard: group('labels', 'board_id'),
    fieldsByBoard: group('custom_fields', 'board_id'),
    checklistsByCard: group('checklists', 'card_id'),
    itemsByChecklist: group('check_items', 'checklist_id'),
    itemsByCard: group('check_items', 'card_id', null),
    commentsByCard: group('comments', 'card_id', recent),
    attachmentsByCard: group('attachments', 'card_id', recent),
    activityByCard: group('activity', 'card_id', recent),
    activityByBoard: group('activity', 'board_id', recent),
    automationsByBoard: group('automations', 'board_id'),
  };
  ixv = version;
  return ix;
}
const EMPTY = [];
export const profiles = () => [...T.profiles.values()].sort(byPos);
export const profile = id => T.profiles.get(id);
export const boardsAll = () => [...T.boards.values()].sort(byPos);
export const boardsOpen = () => boardsAll().filter(b => !b.closed && !b.is_template);
export const listsOf = (boardId, withClosed = false) => (idx().listsByBoard.get(boardId) || EMPTY).filter(l => withClosed || !l.closed);
export const cardsOfList = (listId, withClosed = false) => (idx().cardsByList.get(listId) || EMPTY).filter(c => withClosed || !c.closed);
export const cardsOfBoard = (boardId, withClosed = false) => (idx().cardsByBoard.get(boardId) || EMPTY).filter(c => withClosed || !c.closed);
// cartoes "vivos": nao arquivados e em lista nao arquivada
export function liveCards(boardId) {
  const open = new Set(listsOf(boardId).map(l => l.id));
  return cardsOfBoard(boardId).filter(c => open.has(c.list_id));
}
export const labelsOf = boardId => idx().labelsByBoard.get(boardId) || EMPTY;
export const fieldsOf = boardId => idx().fieldsByBoard.get(boardId) || EMPTY;
export const checklistsOf = cardId => idx().checklistsByCard.get(cardId) || EMPTY;
export const itemsOf = checklistId => idx().itemsByChecklist.get(checklistId) || EMPTY;
export const itemsOfCard = cardId => idx().itemsByCard.get(cardId) || EMPTY;
export const commentsOf = cardId => idx().commentsByCard.get(cardId) || EMPTY;
export const attachmentsOf = cardId => idx().attachmentsByCard.get(cardId) || EMPTY;
export const activityOfCard = cardId => idx().activityByCard.get(cardId) || EMPTY;
export const activityOfBoard = boardId => idx().activityByBoard.get(boardId) || EMPTY;
export const automationsOf = boardId => idx().automationsByBoard.get(boardId) || EMPTY;
export function checkProgress(cardId) {
  const items = itemsOfCard(cardId);
  return { done: items.filter(i => i.done).length, total: items.length };
}

// Concluido = entrega marcada ou cartao numa lista de concluidos
export const isDoneList = l => isDoneListRow(typeof l === 'string' ? T.lists.get(l) : l);
export const isDone = c => !!c && (!!c.due_done || isDoneList(c.list_id));
// Fazendo = nao concluido e numa lista de andamento. Info = cartao de lista "Situação", que nao e tarefa.
const nomeLista = c => (T.lists.get(c.list_id)?.name || '').trim();
export const isDoing = c => !!c && !isDone(c) && DOING_RE.test(nomeLista(c));
export const isInfo = c => !!c && INFO_RE.test(nomeLista(c));
