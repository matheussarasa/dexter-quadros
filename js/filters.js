// Filtro do projeto (vale para todas as visoes): palavra, membros, etiquetas, entrega.
import { html, useUI, uiBump, Avatar, LabelPill, Icon, normTxt } from './ui.js';
import { T, profiles, labelsOf, liveCards, boardsOpen } from './store.js';
import { me } from './actions.js';

const FILTERS = new Map();
const EMPTY = { q: '', members: [], labels: [], due: [], mode: 'any' };
export const getFilter = boardId => FILTERS.get(boardId || '*') || EMPTY;
export function setFilter(boardId, patch) { FILTERS.set(boardId || '*', { ...getFilter(boardId), ...patch }); uiBump(); }
export const clearFilter = boardId => { FILTERS.delete(boardId || '*'); uiBump(); };
export const filterActive = f => !!(f.q || f.members.length || f.labels.length || f.due.length);
export const filterCount = f => (f.q ? 1 : 0) + f.members.length + f.labels.length + f.due.length;

export function matchCard(c, f) {
  if (!filterActive(f)) return true;
  const tests = [];
  if (f.q) {
    const q = normTxt(f.q);
    const lbl = (c.labels || []).map(id => T.labels.get(id)?.name || '').join(' ');
    const mem = (c.members || []).map(id => T.profiles.get(id)?.name || '').join(' ');
    const hay = normTxt([c.title, c.description, lbl, mem, c.number ? '#' + c.number : ''].join(' '));
    // a palavra e sempre obrigatoria
    if (!q.split(/\s+/).every(w => hay.includes(w))) return false;
  }
  if (f.members.length) tests.push(f.members.some(m => m === 'none' ? !(c.members || []).length : (c.members || []).includes(m === 'me' ? me() : m)));
  if (f.labels.length) tests.push(f.labels.some(l => l === 'none' ? !(c.labels || []).length : (c.labels || []).includes(l)));
  if (f.due.length) {
    const now = Date.now(), d = c.due_at ? new Date(c.due_at).getTime() : null, day = 86400e3;
    tests.push(f.due.some(k => ({
      none: !d, overdue: d && !c.due_done && d < now, day: d && !c.due_done && d >= now && d < now + day,
      week: d && !c.due_done && d >= now && d < now + 7 * day, month: d && !c.due_done && d >= now && d < now + 30 * day,
      done: !!c.due_done, notdone: d && !c.due_done,
    })[k]));
  }
  if (!tests.length) return true;
  return f.mode === 'all' ? tests.every(Boolean) : tests.some(Boolean);
}

// Cartoes visiveis de um projeto (nao arquivados, em lista aberta, que passam no filtro).
// boardId null = todos os projetos abertos (visoes gerais), com o filtro geral '*'.
export function visibleCards(boardId) {
  const f = getFilter(boardId);
  const cards = boardId ? liveCards(boardId) : boardsOpen().flatMap(b => liveCards(b.id));
  return cards.filter(c => matchCard(c, f));
}

const DUE_OPTS = [['none', 'Sem entrega'], ['overdue', 'Atrasados'], ['day', 'Vencem nas próximas 24 h'], ['week', 'Vencem na semana'], ['month', 'Vencem no mês'], ['done', 'Marcados como concluídos'], ['notdone', 'Não concluídos']];

export function FilterPanel({ boardId }) {
  useUI();
  const f = getFilter(boardId);
  const tog = (k, v) => { const s = new Set(f[k]); s.has(v) ? s.delete(v) : s.add(v); setFilter(boardId, { [k]: [...s] }); };
  const chk = (k, v) => f[k].includes(v);
  const labels = boardId ? labelsOf(boardId) : [];
  return html`<div class="filtro">
    <label class="rot">Palavra-chave</label>
    <input class="in" placeholder="Título, descrição, etiqueta, membro, #número" value=${f.q} autofocus onInput=${e => setFilter(boardId, { q: e.target.value })} />
    <label class="rot">Membros</label>
    <label class="op"><input type="checkbox" checked=${chk('members', 'none')} onChange=${() => tog('members', 'none')} /> <span class="av av-vazio"><${Icon} n="user" s=${14} /></span> Sem membros</label>
    <label class="op"><input type="checkbox" checked=${chk('members', 'me')} onChange=${() => tog('members', 'me')} /> <${Avatar} id=${me()} size=${22} /> Cartões atribuídos a mim</label>
    ${profiles().filter(p => p.id !== me()).map(p => html`<label class="op" key=${p.id}><input type="checkbox" checked=${chk('members', p.id)} onChange=${() => tog('members', p.id)} /> <${Avatar} p=${p} size=${22} /> ${p.name} <span class="leg">${p.role}</span></label>`)}
    <label class="rot">Entrega</label>
    ${DUE_OPTS.map(([k, t]) => html`<label class="op" key=${k}><input type="checkbox" checked=${chk('due', k)} onChange=${() => tog('due', k)} /> ${t}</label>`)}
    ${labels.length ? html`<label class="rot">Etiquetas</label>
      <label class="op"><input type="checkbox" checked=${chk('labels', 'none')} onChange=${() => tog('labels', 'none')} /> Sem etiqueta</label>
      ${labels.map(l => html`<label class="op" key=${l.id}><input type="checkbox" checked=${chk('labels', l.id)} onChange=${() => tog('labels', l.id)} /> <${LabelPill} l=${l} /></label>`)}` : null}
    <div class="filtro-pe">
      <select class="in in-p" value=${f.mode} onChange=${e => setFilter(boardId, { mode: e.target.value })}>
        <option value="any">Qualquer critério</option><option value="all">Todos os critérios</option>
      </select>
      <button class="bt" onClick=${() => clearFilter(boardId)}>Limpar filtro</button>
    </div>
  </div>`;
}
