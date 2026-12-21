// Motor de automacao (equivalente ao Butler do Trello Premium). Sem interface.
// Roda so no navegador de quem fez a acao (e onde o fire acontece), entao nao ha execucao dupla das regras.
// Agendados reservam o horario no banco antes de rodar; comandos de data guardam o que ja fizeram em state.feitos.
import { T, setLocal, bump, liveCards, checkProgress, automationsOf, profile } from './store.js';
import { SESSION } from './db.js';
import { LABEL_COLORS } from './consts.js';
import { hooks, upd, me, now, log, getDB, createCard, updateCard, moveCard, copyCard, toggleCardMember, toggleCardLabel, addChecklist, addItem, addComment, sortList, archiveCardsOfList, moveAllCards } from './actions.js';

const DIA = 86400e3;

// ---------- catalogo (usado pela tela) ----------
export const KINDS = ['rule', 'card_button', 'board_button', 'schedule', 'due'];
export const RULE_TRIGGERS = [
  ['card.create', 'Um cartão for criado'],
  ['card.move', 'Um cartão for movido para uma lista'],
  ['card.due_done', 'A entrega de um cartão for marcada como concluída'],
  ['checklist.done', 'Uma checklist for concluída'],
  ['card.label_add', 'Uma etiqueta for adicionada a um cartão'],
  ['card.member_add', 'Um membro for adicionado a um cartão'],
];
export const CARD_ACTIONS = [
  ['move_to', 'Mover para uma lista'], ['add_label', 'Adicionar etiqueta'], ['remove_label', 'Remover etiqueta'],
  ['add_member', 'Adicionar membro'], ['remove_member', 'Remover membro'], ['due_done', 'Marcar entrega como concluída ou não'],
  ['set_due', 'Definir data de entrega'], ['clear_due', 'Limpar data de entrega'], ['add_checklist', 'Adicionar checklist'],
  ['comment', 'Comentar'], ['archive', 'Arquivar o cartão'], ['copy_to', 'Copiar para uma lista'],
];
export const PROJECT_ACTIONS = [
  ['create_card', 'Criar cartão'], ['sort_list', 'Ordenar uma lista'], ['archive_list_cards', 'Arquivar os cartões de uma lista'],
  ['move_list_cards', 'Mover todos os cartões de uma lista para outra'],
];
export const SORT_BY = { due: 'data de entrega', title: 'título', created: 'data de criação' };
const SEMANA = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];
export const WEEKDAYS = SEMANA;

// ---------- iniciar ----------
let timer = null, first = null;
export function initAutomation() {
  hooks.event = handleEvent;
  stopAutomation(false);
  timer = setInterval(runClock, 60000);
  first = setTimeout(runClock, 5000);
}
export function stopAutomation(unhook = true) {
  clearInterval(timer); clearTimeout(first); timer = first = null;
  if (unhook && hooks.event === handleEvent) hooks.event = null;
}

// ---------- regras (gatilhos de evento) ----------
function matches(t = {}, evt) {
  switch (t.type) {
    case 'card.create': return !t.list_id || t.list_id === evt.list_id;
    case 'card.move': return (!t.list_id || t.list_id === evt.list_id) && (!t.from_list_id || t.from_list_id === evt.from_list_id);
    case 'card.due_done': return evt.value === true;
    case 'checklist.done': { if (!t.all) return true; const p = checkProgress(evt.card_id); return p.total > 0 && p.done === p.total; }
    case 'card.label_add': return !t.label_id || t.label_id === evt.label_id;
    case 'card.member_add': return !t.member || t.member === evt.member;
    default: return false;
  }
}
function handleEvent(evt) {
  if (!evt || !evt.board_id || !evt.card_id) return;
  const rules = automationsOf(evt.board_id).filter(a => a.kind === 'rule' && a.enabled && a.board_id === evt.board_id && matches(a.trigger, evt));
  for (const a of rules) runCardActions(a, evt.card_id);
}

// ---------- acoes de cartao ----------
function futureDate(days, hour) {
  const d = new Date(); d.setDate(d.getDate() + (Number(days) || 0));
  d.setHours(Number.isFinite(+hour) && hour !== '' && hour != null ? +hour : 18, 0, 0, 0);
  return d.toISOString();
}
function listOk(id, boardId) { const l = T.lists.get(id); return l && !l.closed && l.board_id === boardId ? l : null; }
function doCardAction(act, id) {
  const c = () => T.cards.get(id);
  if (!c()) return;
  const board = c().board_id;
  switch (act.type) {
    case 'move_to': {
      if (!listOk(act.list_id, board)) return;
      if (c().list_id === act.list_id && act.where !== 'top') return;
      moveCard(id, act.list_id, act.where === 'top' ? 0 : undefined); break;
    }
    case 'add_label': if (T.labels.get(act.label_id) && !(c().labels || []).includes(act.label_id)) toggleCardLabel(id, act.label_id); break;
    case 'remove_label': if ((c().labels || []).includes(act.label_id)) toggleCardLabel(id, act.label_id); break;
    case 'add_member': { const m = act.member === 'actor' ? me() : act.member; if (m && profile(m) && !(c().members || []).includes(m)) toggleCardMember(id, m); break; }
    case 'remove_member': { const m = act.member === 'actor' ? me() : act.member; if (m && (c().members || []).includes(m)) toggleCardMember(id, m); break; }
    case 'due_done': { const v = act.value !== false; if (!!c().due_done !== v) updateCard(id, { due_done: v }); break; }
    case 'set_due': updateCard(id, { due_at: futureDate(act.days, act.hour) }); break;
    case 'clear_due': if (c().due_at) updateCard(id, c().due_done ? { due_at: null, due_done: false } : { due_at: null }); break;
    case 'add_checklist': {
      const cl = addChecklist(id, (act.title || '').trim() || 'Checklist');
      for (const t of act.items || []) if (t && t.trim()) addItem(cl.id, t.trim());
      break;
    }
    case 'comment': if ((act.text || '').trim()) addComment(id, 'Automação: ' + act.text.trim()); break;
    case 'archive': if (!c().closed) updateCard(id, { closed: true }); break;
    case 'copy_to': if (listOk(act.list_id, board)) copyCard(id, { toListId: act.list_id }); break;
  }
}
function runCardActions(a, cardId) {
  const c0 = T.cards.get(cardId); if (!c0) return false;
  const title = c0.title;
  for (const act of a.actions || []) {
    try { doCardAction(act, cardId); } catch (e) { console.error('automação', a.name, act.type, e); }
  }
  log('automation.run', { board_id: a.board_id, card_id: cardId, card_title: title, name: a.name });
  return true;
}
export function runCardButton(automation, cardId) { return runCardActions(automation, cardId); }

// ---------- acoes de projeto ----------
const hoje = () => new Date().toLocaleDateString('pt-BR');
function doProjectAction(act, boardId) {
  switch (act.type) {
    case 'create_card': {
      if (!listOk(act.list_id, boardId)) return;
      const extra = {
        members: (act.members || []).filter(m => profile(m)),
        labels: (act.labels || []).filter(l => T.labels.get(l)),
      };
      if (act.due_days !== null && act.due_days !== undefined && act.due_days !== '') extra.due_at = futureDate(act.due_days, 9);
      createCard(act.list_id, String(act.title || 'Novo cartão').replace(/\{data\}/g, hoje()), extra);
      break;
    }
    case 'sort_list': if (listOk(act.list_id, boardId)) sortList(act.list_id, act.by || 'due'); break;
    case 'archive_list_cards': if (listOk(act.list_id, boardId)) archiveCardsOfList(act.list_id); break;
    case 'move_list_cards': if (act.from_list_id !== act.to_list_id && listOk(act.from_list_id, boardId) && listOk(act.to_list_id, boardId)) moveAllCards(act.from_list_id, act.to_list_id); break;
  }
}
function runProjectActions(a) {
  for (const act of a.actions || []) {
    try { doProjectAction(act, a.board_id); } catch (e) { console.error('automação', a.name, act.type, e); }
  }
  log('automation.run', { board_id: a.board_id, card_id: null, card_title: '', name: a.name });
  return true;
}
// Serve para botao do projeto e para "Rodar agora" de um agendado.
export function runBoardButton(automation) { return runProjectActions(automation); }

// ---------- relogio: agendados e comandos de data ----------
const daysIn = (y, m) => new Date(y, m + 1, 0).getDate();
// Ultimo horario previsto <= ref (o "slot" do agendado).
export function lastSlot(t = {}, ref = new Date()) {
  const hour = Math.min(23, Math.max(0, Number.isFinite(+t.hour) ? +t.hour : 9));
  const d = new Date(ref); d.setHours(hour, 0, 0, 0);
  if (t.every === 'week') {
    const wd = Number.isFinite(+t.weekday) ? +t.weekday : 1;
    d.setDate(d.getDate() - ((d.getDay() - wd + 7) % 7));
    if (d > ref) d.setDate(d.getDate() - 7);
  } else if (t.every === 'month') {
    const md = Math.min(31, Math.max(1, Number.isFinite(+t.monthday) ? +t.monthday : 1));
    const at = (y, m) => new Date(y, m, Math.min(md, daysIn(y, m)), hour, 0, 0, 0);
    let s = at(ref.getFullYear(), ref.getMonth());
    if (s > ref) s = at(ref.getFullYear(), ref.getMonth() - 1);
    return s;
  } else if (d > ref) d.setDate(d.getDate() - 1);
  return d;
}
const boardLive = id => { const b = T.boards.get(id); return b && !b.closed && !b.is_template; };

async function reserve(a, slotIso) {
  const db = getDB();
  if (db && db.mode === 'supabase') {
    const t = now();
    const r = await db.client.from('automations').update({ last_run: slotIso, updated_at: t, upd_by: SESSION })
      .eq('id', a.id).or('last_run.is.null,last_run.lt.' + slotIso).select();
    if (r.error) { console.warn('automação: não reservou', r.error.message); return false; }
    setLocal('automations', { id: a.id, last_run: slotIso, updated_at: t }); bump();
    return !!(r.data && r.data.length === 1); // 0 linhas = outro navegador reservou antes
  }
  upd('automations', a.id, { last_run: slotIso });
  return true;
}

const busy = new Set();
async function runSchedules() {
  for (const a of [...T.automations.values()]) {
    if (a.kind !== 'schedule' || !a.enabled || !boardLive(a.board_id) || busy.has(a.id)) continue;
    const slot = lastSlot(a.trigger);
    if (a.last_run && new Date(a.last_run) >= slot) continue;
    busy.add(a.id);
    try { if (await reserve(a, slot.toISOString())) runProjectActions(T.automations.get(a.id) || a); }
    finally { busy.delete(a.id); }
  }
}

const dueKey = c => c.id + '|' + c.due_at;
function dueHit(c, t, ts) {
  const days = Math.max(0, Number(t.days) || 0), ms = days * DIA, diff = new Date(c.due_at).getTime() - ts;
  if (t.when === 'after') return -diff >= ms;
  return diff >= 0 && (diff <= ms || (days === 0 && new Date(c.due_at).toDateString() === new Date(ts).toDateString()));
}
async function serverFeitos(a) {
  const db = getDB();
  if (!db || db.mode !== 'supabase') return null;
  try { const r = await db.client.from('automations').select('state').eq('id', a.id).single(); return r.error ? null : (r.data?.state?.feitos || []); }
  catch { return null; }
}
async function runDue() {
  const ts = Date.now();
  for (const a of [...T.automations.values()]) {
    if (a.kind !== 'due' || !a.enabled || !boardLive(a.board_id) || busy.has(a.id) || !(a.actions || []).length) continue;
    let feitos = new Set(a.state?.feitos || []);
    let hits = liveCards(a.board_id).filter(c => c.due_at && !c.due_done && dueHit(c, a.trigger || {}, ts) && !feitos.has(dueKey(c)));
    if (!hits.length) continue;
    busy.add(a.id);
    try {
      // outro navegador pode ter tratado esses cartoes agora: relê o estado no banco antes de gravar
      const remoto = await serverFeitos(a);
      if (remoto) { remoto.forEach(k => feitos.add(k)); hits = hits.filter(c => !feitos.has(dueKey(c))); }
      if (!hits.length) continue;
      hits.forEach(c => feitos.add(dueKey(c)));
      const vivos = new Set([...T.cards.values()].map(dueKey));
      const lista = [...feitos].filter(k => vivos.has(k)).slice(-500);
      upd('automations', a.id, { state: { ...(a.state || {}), feitos: lista } }); // reserva antes de rodar
      for (const c of hits) runCardActions(a, c.id);
    } finally { busy.delete(a.id); }
  }
}

let tickP = null;
export function runClock() {
  if (tickP) return tickP;
  tickP = (async () => {
    try { await runSchedules(); await runDue(); }
    catch (e) { console.error('automação', e); }
    finally { tickP = null; }
  })();
  return tickP;
}

// ---------- texto em portugues ----------
const listName = id => T.lists.get(id)?.name || '(lista removida)';
const labelName = id => { const l = T.labels.get(id); return l ? (l.name || LABEL_COLORS[l.color]?.name || 'sem nome') : '(etiqueta removida)'; };
const memberName = m => (m === 'actor' ? 'quem fez a ação' : profile(m)?.name || '(perfil removido)');
const hh = h => String(Number.isFinite(+h) ? +h : 9).padStart(2, '0') + ':00';
const dias = n => `${n} ${n === 1 ? 'dia' : 'dias'}`;
function juntar(a) { return a.length <= 1 ? a.join('') : a.slice(0, -1).join(', ') + ' e ' + a[a.length - 1]; }

export function describeAction(x) {
  switch (x.type) {
    case 'move_to': return `mover para ${listName(x.list_id)}${x.where === 'top' ? ' (no topo)' : ''}`;
    case 'add_label': return `adicionar a etiqueta ${labelName(x.label_id)}`;
    case 'remove_label': return `remover a etiqueta ${labelName(x.label_id)}`;
    case 'add_member': return `adicionar ${memberName(x.member)}`;
    case 'remove_member': return `remover ${memberName(x.member)}`;
    case 'due_done': return x.value === false ? 'marcar a entrega como não concluída' : 'marcar a entrega como concluída';
    case 'set_due': { const n = Number(x.days) || 0; return `definir a entrega para ${n === 0 ? 'hoje' : n === 1 ? 'amanhã' : 'daqui a ' + dias(n)} às ${hh(x.hour ?? 18)}`; }
    case 'clear_due': return 'limpar a data de entrega';
    case 'add_checklist': { const n = (x.items || []).filter(t => t && t.trim()).length; return `adicionar a checklist "${x.title || 'Checklist'}"${n ? ` com ${n} ${n === 1 ? 'item' : 'itens'}` : ''}`; }
    case 'comment': return `comentar "${(x.text || '').length > 40 ? x.text.slice(0, 40) + '...' : x.text || ''}"`;
    case 'archive': return 'arquivar o cartão';
    case 'copy_to': return `copiar para ${listName(x.list_id)}`;
    case 'create_card': return `criar o cartão "${x.title || 'Novo cartão'}" em ${listName(x.list_id)}`;
    case 'sort_list': return `ordenar ${listName(x.list_id)} por ${SORT_BY[x.by] || 'data de entrega'}`;
    case 'archive_list_cards': return `arquivar os cartões de ${listName(x.list_id)}`;
    case 'move_list_cards': return `mover os cartões de ${listName(x.from_list_id)} para ${listName(x.to_list_id)}`;
    default: return x.type || 'ação';
  }
}
export function describeTrigger(a) {
  const t = a.trigger || {};
  if (a.kind === 'card_button') return 'Ao clicar no botão do cartão';
  if (a.kind === 'board_button') return 'Ao clicar no botão do projeto';
  if (a.kind === 'schedule') {
    const h = hh(t.hour);
    if (t.every === 'week') { const w = Number.isFinite(+t.weekday) ? +t.weekday : 1; return `${w === 0 || w === 6 ? 'Todo' : 'Toda'} ${SEMANA[w]} às ${h}`; }
    if (t.every === 'month') return `Todo dia ${t.monthday || 1} do mês às ${h}`;
    return `Todo dia às ${h}`;
  }
  if (a.kind === 'due') {
    const n = Math.max(0, Number(t.days) || 0);
    if (t.when === 'after') return n === 0 ? 'Quando a entrega de um cartão vencer' : `Quando a entrega de um cartão estiver vencida há ${dias(n)} ou mais`;
    return n === 0 ? 'Quando a entrega de um cartão for hoje' : n === 1 ? 'Quando faltar 1 dia ou menos para a entrega de um cartão' : `Quando faltarem ${n} dias ou menos para a entrega de um cartão`;
  }
  switch (t.type) {
    case 'card.create': return 'Quando um cartão for criado' + (t.list_id ? ` em ${listName(t.list_id)}` : '');
    case 'card.move': return 'Quando um cartão for movido' + (t.list_id ? ` para ${listName(t.list_id)}` : '') + (t.from_list_id ? ` a partir de ${listName(t.from_list_id)}` : '');
    case 'card.due_done': return 'Quando a entrega de um cartão for marcada como concluída';
    case 'checklist.done': return t.all ? 'Quando todas as checklists de um cartão forem concluídas' : 'Quando uma checklist for concluída';
    case 'card.label_add': return t.label_id ? `Quando a etiqueta ${labelName(t.label_id)} for adicionada a um cartão` : 'Quando uma etiqueta for adicionada a um cartão';
    case 'card.member_add': return t.member ? `Quando ${memberName(t.member)} for adicionado a um cartão` : 'Quando um membro for adicionado a um cartão';
    default: return 'Quando algo acontecer';
  }
}
// Frase completa. Ex.: "Quando um cartão for movido para Feito: marcar a entrega como concluída e remover Lucas"
export function describe(a, board) {
  const acts = (a.actions || []).map(describeAction);
  return `${describeTrigger(a)}: ${acts.length ? juntar(acts) : 'sem ações'}`;
}
