// Converte o JSON exportado de outro organizador (quadro com lists, cards, labels, actions...)
// nas linhas das tabelas do Dexter Quadros (supabase/schema.sql).
// Modulo puro: roda no navegador e no Node, sem DOM e sem dependencias.

import { DEFAULT_PROFILES, FUNDO_COR } from './consts.js';
import { isDoneListRow } from './consts.js';

// Data de criacao embutida no id de origem (8 primeiros hex = segundos desde 1970).
export function dataDoId(id, fallback) {
  const n = parseInt(String(id || '').slice(0, 8), 16);
  if (!Number.isFinite(n) || n <= 0) return fallback;
  const d = new Date(n * 1000);
  return Number.isNaN(d.getTime()) ? fallback : d.toISOString();
}

// Sem acento e minusculo, para comparar nomes.
export function norm(s) {
  return String(s == null ? '' : s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
}

// Valor de um item de campo personalizado (customFieldItems) no formato { idCampo: valor }.
function fieldValue(item) {
  if (item.idValue) return item.idValue; // campo do tipo lista: id da opcao
  const v = item.value;
  if (!v || typeof v !== 'object') return undefined;
  if ('text' in v) return v.text;
  if ('number' in v) { const n = Number(v.number); return Number.isNaN(n) ? null : n; }
  if ('date' in v) return v.date;
  if ('checked' in v) return v.checked === true || v.checked === 'true';
  return undefined;
}

export function quadroParaLinhas(tb, { profiles = DEFAULT_PROFILES, actor = 'matheus', pos = 0 } = {}) {
  const now = new Date().toISOString();
  const stamp = { updated_at: now, upd_by: 'import' };
  const out = {
    boards: [], lists: [], cards: [], labels: [], checklists: [], check_items: [],
    comments: [], attachments: [], custom_fields: [], activity: [],
  };
  const bid = tb.id;
  const created = id => dataDoId(id, now);

  // id da pessoa na origem -> perfil, pelo nome completo (quem ja saiu do quadro aparece so no historico)
  const porNome = new Map(profiles.filter(p => p.full_name).map(p => [norm(p.full_name), p.id]));
  const memberMap = new Map();
  for (const m of [...(tb.members || []), ...(tb.actions || []).flatMap(a => [a.memberCreator, a.member])]) {
    const pid = m && porNome.get(norm(m.fullName)); if (pid) memberMap.set(m.id, pid);
  }
  const who = tid => memberMap.get(tid) || null;
  const whoOrActor = tid => who(tid) || actor;

  const cards = tb.cards || [];
  const lists = tb.lists || [];
  const labels = tb.labels || [];
  const customFields = tb.customFields || [];
  const cardIds = new Set(cards.map(c => c.id));
  const fieldIds = new Set(customFields.map(f => f.id));
  const labelById = new Map(labels.map(l => [l.id, l]));

  // board
  out.boards.push({
    id: bid,
    name: tb.name,
    description: tb.desc || '',
    color: FUNDO_COR[(tb.prefs || {}).background] || 'azul',
    pos,
    closed: !!tb.closed,
    owner: actor,
    starred_by: [],
    watchers: [],
    prefs: {},
    is_template: false,
    next_number: cards.reduce((m, c) => Math.max(m, c.idShort || 0), 0) + 1,
    created_by: actor,
    created_at: created(bid),
    ...stamp,
  });

  // lists
  for (const l of lists) {
    out.lists.push({
      id: l.id, board_id: bid, name: l.name, pos: l.pos, closed: !!l.closed,
      color: l.color || null, wip: null, created_at: created(l.id), ...stamp,
    });
  }

  // labels
  labels.forEach((l, i) => {
    out.labels.push({ id: l.id, board_id: bid, name: l.name || '', color: l.color || null, pos: i, ...stamp });
  });

  // custom fields
  customFields.forEach((f, i) => {
    out.custom_fields.push({
      id: f.id, board_id: bid, name: f.name, type: f.type,
      options: (f.options || []).map(o => ({ id: o.id, text: (o.value || {}).text, color: o.color || null })),
      pos: f.pos != null ? f.pos : i,
      on_front: (f.display || {}).cardFront !== false,
      ...stamp,
    });
  });

  // etiqueta que comeca com o nome de um perfil vira responsavel do cartao
  const profNames = profiles.map(p => ({ id: p.id, n: norm(p.name) })).filter(p => p.n);
  function inferFromLabels(idLabels) {
    const found = [];
    for (const lid of idLabels) {
      const ln = norm((labelById.get(lid) || {}).name);
      if (!ln) continue;
      for (const p of profNames) {
        if (ln === p.n || (ln.startsWith(p.n) && /[ (]/.test(ln[p.n.length]))) found.push(p.id);
      }
    }
    return found;
  }

  // cards
  for (const c of cards) {
    const members = [];
    for (const m of c.idMembers || []) { const p = who(m); if (p && !members.includes(p)) members.push(p); }
    for (const p of inferFromLabels(c.idLabels || [])) if (!members.includes(p)) members.push(p);

    let cover = null;
    const cv = c.cover || {};
    if (cv.color) cover = { color: cv.color, size: cv.size || 'normal' };
    else if (cv.idAttachment) cover = { attachment_id: cv.idAttachment, size: cv.size || 'normal' };

    const fields = {};
    for (const it of c.customFieldItems || []) {
      if (!fieldIds.has(it.idCustomField)) continue;
      const v = fieldValue(it);
      if (v !== undefined) fields[it.idCustomField] = v;
    }

    out.cards.push({
      id: c.id, board_id: bid, list_id: c.idList, title: c.name, description: c.desc || '',
      pos: c.pos, closed: !!c.closed, number: c.idShort,
      start_at: c.start || null, due_at: c.due || null, due_done: !!c.dueComplete,
      due_reminder: c.dueReminder != null && c.dueReminder >= 0 ? c.dueReminder : null,
      done_at: c.dateCompleted || null,
      labels: [...(c.idLabels || [])], members, watchers: [], cover, fields,
      is_template: !!c.isTemplate,
      created_by: whoOrActor(c.idMemberCreator), created_at: created(c.id), ...stamp,
    });

    // attachments
    for (const a of c.attachments || []) {
      out.attachments.push({
        id: a.id, board_id: bid, card_id: c.id, name: a.name || '', url: a.url,
        mime: a.mimeType || null, size: a.bytes != null ? a.bytes : null, path: null,
        created_by: whoOrActor(a.idMember), created_at: a.date || created(a.id), ...stamp,
      });
    }
  }

  // checklists and items
  for (const cl of tb.checklists || []) {
    if (!cardIds.has(cl.idCard)) continue;
    out.checklists.push({
      id: cl.id, board_id: bid, card_id: cl.idCard, title: cl.name, pos: cl.pos, hide_done: false, ...stamp,
    });
    for (const it of cl.checkItems || []) {
      out.check_items.push({
        id: it.id, board_id: bid, card_id: cl.idCard, checklist_id: cl.id, text: it.name,
        done: it.state === 'complete', pos: it.pos, member: who(it.idMember), due_at: it.due || null, ...stamp,
      });
    }
  }

  // comments and activity
  for (const a of tb.actions || []) {
    const d = a.data || {};
    const cardId = (d.card || {}).id;
    if (!cardId || !cardIds.has(cardId)) continue;
    const by = whoOrActor(a.idMemberCreator);

    if (a.type === 'commentCard') {
      out.comments.push({
        id: a.id, board_id: bid, card_id: cardId, author: whoOrActor(d.idAuthor || a.idMemberCreator),
        text: d.text || '', reactions: {}, created_at: a.date, edited_at: null, ...stamp,
      });
      continue;
    }

    let type = null, data = null;
    const old = d.old || {};
    switch (a.type) {
      case 'createCard':
        type = 'card.create'; data = { list: (d.list || {}).name }; break;
      case 'updateCard':
        if (d.listAfter) { type = 'card.move'; data = { from: (d.listBefore || {}).name, to: d.listAfter.name }; }
        else if ('dueComplete' in old) { type = 'card.due_done'; data = { value: !!d.card.dueComplete }; }
        else if ('closed' in old) { type = d.card.closed ? 'card.archive' : 'card.restore'; data = {}; }
        else if ('due' in old) { type = 'card.due'; data = { due_at: d.card.due || null }; }
        break;
      case 'addChecklistToCard':
        type = 'checklist.add'; data = { title: (d.checklist || {}).name }; break;
      case 'updateCheckItemStateOnCard':
        type = 'item.check'; data = { text: (d.checkItem || {}).name, done: (d.checkItem || {}).state === 'complete' }; break;
      case 'addMemberToCard': {
        const m = who(d.idMember);
        if (m) { type = 'card.member_add'; data = { member: m }; }
        break;
      }
      case 'addAttachmentToCard':
        type = 'attachment.add'; data = { name: (d.attachment || {}).name }; break;
    }
    if (!type) continue;
    out.activity.push({
      id: a.id, board_id: bid, card_id: cardId, actor: by, type,
      data: { card_title: d.card.name, ...data }, created_at: a.date, ...stamp,
    });
  }

  // Quando e quem concluiu: ultima entrada na lista de concluidos ou ultima marcacao da entrega
  const listById = new Map(out.lists.map(l => [l.id, l]));
  const acts = [...out.activity].sort((a, b) => (a.created_at || '').localeCompare(b.created_at || ''));
  for (const c of out.cards) {
    const l = listById.get(c.list_id);
    const mine = acts.filter(a => a.card_id === c.id);
    if (isDoneListRow(l)) {
      const mv = mine.filter(a => a.type === 'card.move' && a.data && a.data.to === l.name).pop();
      if (mv) { c.done_at = c.done_at && c.done_at > mv.created_at ? c.done_at : mv.created_at; c.done_by = mv.actor; }
    }
    if (c.due_done && !c.done_by) {
      const dd = mine.filter(a => a.type === 'card.due_done' && a.data && a.data.value).pop();
      if (dd) { c.done_by = dd.actor; c.done_at = c.done_at || dd.created_at; }
    }
  }

  return out;
}
