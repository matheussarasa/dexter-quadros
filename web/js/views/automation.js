// Automacao: painel em gaveta (regras, botoes, agendados, datas), editor e os botoes que aparecem no cartao e no projeto.
// O motor fica em ../automation.js. Carrega o proprio CSS (web/css/automacao.css).
import { html, useState, Icon, toast, confirmBox, openPop, closePop, ago } from '../ui.js';
import { T, useStore, listsOf, labelsOf, profiles, automationsOf } from '../store.js';
import { ins, upd, del, uid, now, me } from '../actions.js';
import { describe, runCardButton, runBoardButton, lastSlot, RULE_TRIGGERS, CARD_ACTIONS, PROJECT_ACTIONS, SORT_BY, WEEKDAYS } from '../automation.js';
import { LABEL_COLORS } from '../consts.js';

function ensureCss() {
  if (typeof document === 'undefined' || document.getElementById('au-css')) return;
  const l = document.createElement('link');
  l.id = 'au-css'; l.rel = 'stylesheet'; l.href = new URL('../../css/automacao.css', import.meta.url).href;
  document.head.appendChild(l);
}

const ABAS = [
  { k: 'rule', t: 'Regras', novo: 'Nova regra', ajuda: 'Quando algo acontece num cartão, a regra roda sozinha, no navegador de quem fez a ação.', vazio: 'Nenhuma regra ainda. Crie uma ou use as sugestões.' },
  { k: 'card_button', t: 'Botões do cartão', novo: 'Novo botão', ajuda: 'Aparecem na lateral do cartão aberto e aplicam as ações naquele cartão.', vazio: 'Nenhum botão do cartão ainda.' },
  { k: 'board_button', t: 'Botões do projeto', novo: 'Novo botão', ajuda: 'Aparecem no cabeçalho do projeto e rodam as ações ao clicar.', vazio: 'Nenhum botão do projeto ainda.' },
  { k: 'schedule', t: 'Agendados', novo: 'Novo agendado', ajuda: 'Rodam todo dia, semana ou mês, no horário marcado, enquanto alguém estiver com o sistema aberto.', vazio: 'Nenhuma automação agendada ainda.' },
  { k: 'due', t: 'Datas', novo: 'Novo comando', ajuda: 'Agem nos cartões quando a entrega está chegando ou já passou. Cada cartão é tratado uma vez por data.', vazio: 'Nenhum comando de data ainda.' },
];
const NOVO_NOME = { rule: 'regra', card_button: 'botão do cartão', board_button: 'botão do projeto', schedule: 'automação agendada', due: 'comando de data' };
const ehProjeto = k => k === 'board_button' || k === 'schedule';
const tiposDe = k => (ehProjeto(k) ? PROJECT_ACTIONS : CARD_ACTIONS);
const horas = Array.from({ length: 24 }, (_, i) => i);
const hh = h => String(h).padStart(2, '0') + ':00';

// ---------- pecas do editor ----------
function ListSelect({ board, value, onChange, vazio }) {
  const L = listsOf(board.id);
  return html`<select class="in" value=${value || ''} onChange=${e => onChange(e.target.value)}>
    ${vazio ? html`<option value="">${vazio}</option>` : null}
    ${value && !L.some(l => l.id === value) ? html`<option value=${value}>(lista indisponível)</option>` : null}
    ${L.map(l => html`<option value=${l.id}>${l.name}</option>`)}
  </select>`;
}
const labelTxt = l => l.name || LABEL_COLORS[l.color]?.name || 'Sem nome';
function LabelSelect({ board, value, onChange, vazio }) {
  const L = labelsOf(board.id);
  return html`<select class="in" value=${value || ''} onChange=${e => onChange(e.target.value)}>
    ${vazio ? html`<option value="">${vazio}</option>` : null}
    ${L.map(l => html`<option value=${l.id}>${labelTxt(l)}</option>`)}
  </select>`;
}
function MemberSelect({ value, onChange, vazio, actor }) {
  return html`<select class="in" value=${value || ''} onChange=${e => onChange(e.target.value)}>
    ${vazio ? html`<option value="">${vazio}</option>` : null}
    ${actor ? html`<option value="actor">Quem fez a ação</option>` : null}
    ${profiles().map(p => html`<option value=${p.id}>${p.name}</option>`)}
  </select>`;
}
const HourSelect = ({ value, onChange }) => html`<select class="in au-curto" value=${value} onChange=${e => onChange(+e.target.value)}>${horas.map(h => html`<option value=${h}>${hh(h)}</option>`)}</select>`;
const Campo = ({ t, children }) => html`<div class="au-campo"><label>${t}</label>${children}</div>`;
const toggle = (arr, v) => (arr || []).includes(v) ? arr.filter(x => x !== v) : [...(arr || []), v];

function blankAction(type, board) {
  const L = listsOf(board.id), first = L[0]?.id || '', last = L[L.length - 1]?.id || '', lab = labelsOf(board.id)[0]?.id || '';
  return ({
    move_to: { type, list_id: last, where: 'bottom' }, add_label: { type, label_id: lab }, remove_label: { type, label_id: lab },
    add_member: { type, member: 'actor' }, remove_member: { type, member: profiles()[0]?.id || '' }, due_done: { type, value: true },
    set_due: { type, days: 1, hour: 18 }, clear_due: { type }, add_checklist: { type, title: 'Checklist', items: [] },
    comment: { type, text: '' }, archive: { type }, copy_to: { type, list_id: first },
    create_card: { type, list_id: first, title: '', members: [], labels: [], due_days: null },
    sort_list: { type, list_id: first, by: 'due' }, archive_list_cards: { type, list_id: first },
    move_list_cards: { type, from_list_id: first, to_list_id: last },
  })[type];
}

function ActionForm({ board, a, i, kind, set, change, remove }) {
  const f = (() => {
    switch (a.type) {
      case 'move_to': return html`<${Campo} t="Lista de destino"><div class="au-linha"><${ListSelect} board=${board} value=${a.list_id} onChange=${v => set({ list_id: v })} />
        <select class="in" value=${a.where || 'bottom'} onChange=${e => set({ where: e.target.value })}><option value="bottom">No fim da lista</option><option value="top">No topo da lista</option></select></div><//>`;
      case 'add_label': case 'remove_label': return html`<${Campo} t="Etiqueta"><${LabelSelect} board=${board} value=${a.label_id} onChange=${v => set({ label_id: v })} /><//>`;
      case 'add_member': case 'remove_member': return html`<${Campo} t="Membro"><${MemberSelect} actor=${true} value=${a.member} onChange=${v => set({ member: v })} /><//>`;
      case 'due_done': return html`<${Campo} t="Marcar como"><select class="in" value=${a.value === false ? 'nao' : 'sim'} onChange=${e => set({ value: e.target.value === 'sim' })}><option value="sim">Concluída</option><option value="nao">Não concluída</option></select><//>`;
      case 'set_due': return html`<${Campo} t="Entrega"><div class="au-linha"><span class="au-l">daqui a</span><input type="number" min="0" class="in au-curto" value=${a.days} onInput=${e => set({ days: e.target.value === '' ? '' : +e.target.value })} /><span class="au-l">dias, às</span><${HourSelect} value=${a.hour ?? 18} onChange=${v => set({ hour: v })} /></div><//>`;
      case 'add_checklist': return html`<${Campo} t="Título da checklist"><input class="in" value=${a.title || ''} onInput=${e => set({ title: e.target.value })} /><//>
        <${Campo} t="Itens (um por linha)"><textarea class="in" rows="3" value=${(a.items || []).join('\n')} onInput=${e => set({ items: e.target.value.split('\n') })}></textarea><//>`;
      case 'comment': return html`<${Campo} t="Texto (o comentário começa com 'Automação: ')"><textarea class="in" rows="2" value=${a.text || ''} onInput=${e => set({ text: e.target.value })}></textarea><//>`;
      case 'copy_to': return html`<${Campo} t="Copiar para a lista"><${ListSelect} board=${board} value=${a.list_id} onChange=${v => set({ list_id: v })} /><//>`;
      case 'create_card': return html`<${Campo} t="Lista"><${ListSelect} board=${board} value=${a.list_id} onChange=${v => set({ list_id: v })} /><//>
        <${Campo} t="Título do cartão"><input class="in" placeholder="Ex.: Revisão semanal {data}" value=${a.title || ''} onInput=${e => set({ title: e.target.value })} /><span class="au-dica">{data} vira a data do dia em que rodar.</span><//>
        <${Campo} t="Membros"><div class="au-chips">${profiles().map(p => html`<button type="button" key=${p.id} class=${'au-chip' + ((a.members || []).includes(p.id) ? ' on' : '')} onClick=${() => set({ members: toggle(a.members, p.id) })}>${p.name}</button>`)}</div><//>
        <${Campo} t="Etiquetas"><div class="au-chips">${labelsOf(board.id).map(l => html`<button type="button" key=${l.id} class=${'au-chip' + ((a.labels || []).includes(l.id) ? ' on' : '')} onClick=${() => set({ labels: toggle(a.labels, l.id) })}><span class="etq" style=${`background:${LABEL_COLORS[l.color]?.hex || '#E2E8F0'}`}></span>${labelTxt(l)}</button>`)}</div><//>
        <${Campo} t="Entrega"><div class="au-linha"><span class="au-l">daqui a</span><input type="number" min="0" class="in au-curto" placeholder="sem" value=${a.due_days ?? ''} onInput=${e => set({ due_days: e.target.value === '' ? null : +e.target.value })} /><span class="au-l">dias (vazio = sem data)</span></div><//>`;
      case 'sort_list': return html`<${Campo} t="Lista e critério"><div class="au-linha"><${ListSelect} board=${board} value=${a.list_id} onChange=${v => set({ list_id: v })} />
        <select class="in" value=${a.by || 'due'} onChange=${e => set({ by: e.target.value })}>${Object.entries(SORT_BY).map(([k, t]) => html`<option value=${k}>${t[0].toUpperCase() + t.slice(1)}</option>`)}</select></div><//>`;
      case 'archive_list_cards': return html`<${Campo} t="Lista"><${ListSelect} board=${board} value=${a.list_id} onChange=${v => set({ list_id: v })} /><//>`;
      case 'move_list_cards': return html`<${Campo} t="De"><${ListSelect} board=${board} value=${a.from_list_id} onChange=${v => set({ from_list_id: v })} /><//><${Campo} t="Para"><${ListSelect} board=${board} value=${a.to_list_id} onChange=${v => set({ to_list_id: v })} /><//>`;
      default: return null;
    }
  })();
  return html`<div class="au-acao">
    <div class="au-acao-h"><span class="n">${i + 1}</span>
      <select class="in" value=${a.type} onChange=${e => change(e.target.value)}>${tiposDe(kind).map(([k, t]) => html`<option value=${k}>${t}</option>`)}</select>
      <button class="ib" title="Remover ação" onClick=${remove}><${Icon} n="trash" /></button></div>
    ${f}
  </div>`;
}

function TriggerForm({ board, d, setD, setTrig }) {
  const t = d.trigger || {};
  if (d.kind === 'card_button') return html`<p class="au-dica">Vira um botão na lateral do cartão aberto. Ao clicar, as ações rodam naquele cartão.</p>`;
  if (d.kind === 'board_button') return html`<p class="au-dica">Vira um botão no cabeçalho do projeto. Ao clicar, as ações rodam.</p>`;
  if (d.kind === 'schedule') return html`<${Campo} t="Quando rodar"><div class="au-linha">
      <select class="in" value=${t.every || 'day'} onChange=${e => setTrig({ every: e.target.value })}><option value="day">Todo dia</option><option value="week">Toda semana</option><option value="month">Todo mês</option></select>
      ${t.every === 'week' ? html`<select class="in" value=${t.weekday ?? 1} onChange=${e => setTrig({ weekday: +e.target.value })}>${WEEKDAYS.map((n, i) => html`<option value=${i}>${n[0].toUpperCase() + n.slice(1)}</option>`)}</select>` : null}
      ${t.every === 'month' ? html`<select class="in au-curto" value=${t.monthday ?? 1} onChange=${e => setTrig({ monthday: +e.target.value })}>${Array.from({ length: 31 }, (_, i) => html`<option value=${i + 1}>Dia ${i + 1}</option>`)}</select>` : null}
      <span class="au-l">às</span><${HourSelect} value=${t.hour ?? 9} onChange=${v => setTrig({ hour: v })} /></div>
    <span class="au-dica">Em mês curto, o dia 31 cai no último dia do mês.</span><//>`;
  if (d.kind === 'due') return html`<${Campo} t="Quando agir"><div class="au-linha">
      <select class="in" value=${t.when || 'before'} onChange=${e => setTrig({ when: e.target.value })}><option value="before">Faltando</option><option value="after">Vencida há</option></select>
      <input type="number" min="0" class="in au-curto" value=${t.days ?? 1} onInput=${e => setTrig({ days: e.target.value === '' ? '' : +e.target.value })} /><span class="au-l">${t.when === 'after' ? 'dias ou mais' : 'dias ou menos'}</span></div>
    <span class="au-dica">Só cartões com data de entrega e ainda não concluídos. Cada cartão é tratado uma vez por data.</span><//>`;
  // regra
  return html`<${Campo} t="Quando"><select class="in" value=${t.type || 'card.move'} onChange=${e => setD(x => ({ ...x, trigger: { type: e.target.value } }))}>${RULE_TRIGGERS.map(([k, n]) => html`<option value=${k}>${n}</option>`)}</select><//>
    ${t.type === 'card.create' ? html`<${Campo} t="Em qual lista"><${ListSelect} board=${board} value=${t.list_id} vazio="Em qualquer lista" onChange=${v => setTrig({ list_id: v })} /><//>` : null}
    ${t.type === 'card.move' ? html`<${Campo} t="Para qual lista"><${ListSelect} board=${board} value=${t.list_id} vazio="Para qualquer lista" onChange=${v => setTrig({ list_id: v })} /><//>` : null}
    ${t.type === 'checklist.done' ? html`<label class="au-op"><input type="checkbox" checked=${!!t.all} onChange=${e => setTrig({ all: e.target.checked })} />Só quando todas as checklists do cartão estiverem completas</label>` : null}
    ${t.type === 'card.label_add' ? html`<${Campo} t="Qual etiqueta"><${LabelSelect} board=${board} value=${t.label_id} vazio="Qualquer etiqueta" onChange=${v => setTrig({ label_id: v })} /><//>` : null}
    ${t.type === 'card.member_add' ? html`<${Campo} t="Qual membro"><${MemberSelect} value=${t.member} vazio="Qualquer membro" onChange=${v => setTrig({ member: v })} /><//>` : null}`;
}

function validar(d) {
  if (['card_button', 'board_button', 'schedule'].includes(d.kind) && !d.name.trim()) return 'Dê um nome.';
  if (d.kind === 'due' && !(Number(d.trigger.days) >= 0)) return 'Informe quantos dias.';
  if (!d.actions.length) return 'Adicione ao menos uma ação.';
  for (let i = 0; i < d.actions.length; i++) {
    const x = d.actions[i], n = `Ação ${i + 1}: `;
    if (['move_to', 'copy_to', 'create_card', 'sort_list', 'archive_list_cards'].includes(x.type) && !T.lists.get(x.list_id)) return n + 'escolha a lista.';
    if (x.type === 'move_list_cards') { if (!T.lists.get(x.from_list_id) || !T.lists.get(x.to_list_id)) return n + 'escolha as duas listas.'; if (x.from_list_id === x.to_list_id) return n + 'as listas precisam ser diferentes.'; }
    if (['add_label', 'remove_label'].includes(x.type) && !T.labels.get(x.label_id)) return n + 'escolha a etiqueta.';
    if (['add_member', 'remove_member'].includes(x.type) && !x.member) return n + 'escolha o membro.';
    if (x.type === 'comment' && !(x.text || '').trim()) return n + 'escreva o comentário.';
    if (x.type === 'create_card' && !(x.title || '').trim()) return n + 'dê um título ao cartão.';
    if (x.type === 'add_checklist' && !(x.title || '').trim()) return n + 'dê um título à checklist.';
  }
  return null;
}

function Editor({ board, kind, initial, onClose }) {
  useStore();
  const [d, setD] = useState(() => {
    if (initial) return JSON.parse(JSON.stringify({ id: initial.id, kind: initial.kind, name: initial.name || '', trigger: initial.trigger || {}, actions: initial.actions || [] }));
    const L = listsOf(board.id);
    const trigger = { rule: { type: 'card.move', list_id: L[L.length - 1]?.id || '' }, schedule: { every: 'day', weekday: 1, monthday: 1, hour: 9 }, due: { when: 'before', days: 1 } }[kind] || {};
    return { kind, name: '', trigger, actions: [blankAction(tiposDe(kind)[0][0], board)] };
  });
  const setTrig = p => setD(x => ({ ...x, trigger: { ...x.trigger, ...p } }));
  const setAct = (i, p) => setD(x => ({ ...x, actions: x.actions.map((a, j) => (j === i ? { ...a, ...p } : a)) }));
  const swapAct = (i, type) => setD(x => ({ ...x, actions: x.actions.map((a, j) => (j === i ? blankAction(type, board) : a)) }));
  const rmAct = i => setD(x => ({ ...x, actions: x.actions.filter((_, j) => j !== i) }));
  const addAct = type => setD(x => ({ ...x, actions: [...x.actions, blankAction(type, board)] }));
  const menuAdd = e => openPop(e, ({ close }) => html`<div class="menu">${tiposDe(d.kind).map(([k, t]) => html`<button onClick=${() => { addAct(k); close(); }}>${t}</button>`)}</div>`, { title: 'Adicionar ação', w: 320 });

  const salvar = () => {
    const err = validar(d); if (err) { toast(err, 'erro'); return; }
    const name = d.name.trim() || describe(d, board).slice(0, 90);
    if (d.id) upd('automations', d.id, { name, trigger: d.trigger, actions: d.actions });
    else ins('automations', {
      id: uid(), board_id: board.id, kind: d.kind, name, enabled: true, trigger: d.trigger, actions: d.actions, state: {},
      pos: Math.max(0, ...automationsOf(board.id).map(a => a.pos || 0)) + 1,
      last_run: d.kind === 'schedule' ? lastSlot(d.trigger).toISOString() : null, // não dispara horário que já passou
      created_by: me(), created_at: now(),
    });
    toast('Automação salva');
    onClose();
  };
  const titulo = (initial ? 'Editar ' : 'Nova ') + NOVO_NOME[d.kind];
  return html`<div>
    <button class="au-voltar" onClick=${onClose}><${Icon} n="left" s=${15} />Voltar</button>
    <h3 class="au-tit">${titulo}</h3>
    <div class="au-sec"><span class="rot">Nome</span>
      <input class="in" placeholder=${d.kind === 'rule' || d.kind === 'due' ? 'Opcional' : 'Ex.: Enviar para revisão'} value=${d.name} onInput=${e => setD(x => ({ ...x, name: e.target.value }))} /></div>
    <div class="au-sec"><span class="rot">Gatilho</span><${TriggerForm} board=${board} d=${d} setD=${setD} setTrig=${setTrig} /></div>
    <div class="au-sec"><span class="rot">Ações</span>
      ${d.actions.map((a, i) => html`<${ActionForm} key=${i + a.type} board=${board} a=${a} i=${i} kind=${d.kind} set=${p => setAct(i, p)} change=${t => swapAct(i, t)} remove=${() => rmAct(i)} />`)}
      <button class="bt bt-sm" onClick=${menuAdd}><${Icon} n="plus" s=${14} />Adicionar ação</button></div>
    <div class="au-resumo"><span class="rot">Resumo</span>${describe(d, board)}</div>
    <div class="au-rodape"><button class="bt" onClick=${onClose}>Cancelar</button><button class="bt bt-pri" onClick=${salvar}>Salvar</button></div>
  </div>`;
}

// ---------- sugestoes ----------
function sugestoes(board) {
  const L = listsOf(board.id), ult = L[L.length - 1];
  if (!ult) return [];
  return [
    { t: `Ao mover para ${ult.name}, marcar entrega como concluída`, trigger: { type: 'card.move', list_id: ult.id }, actions: [{ type: 'due_done', value: true }] },
    { t: `Ao marcar a entrega como concluída, mover para ${ult.name}`, trigger: { type: 'card.due_done' }, actions: [{ type: 'move_to', list_id: ult.id, where: 'top' }] },
    { t: 'Ao criar cartão, adicionar quem criou', trigger: { type: 'card.create' }, actions: [{ type: 'add_member', member: 'actor' }] },
    { t: `Ao concluir todas as checklists, mover para ${ult.name}`, trigger: { type: 'checklist.done', all: true }, actions: [{ type: 'move_to', list_id: ult.id, where: 'top' }] },
  ];
}
function Sugestoes({ board, close }) {
  useStore();
  const jaTem = s => automationsOf(board.id).some(a => a.kind === 'rule' && JSON.stringify(a.trigger) === JSON.stringify(s.trigger) && JSON.stringify(a.actions) === JSON.stringify(s.actions));
  const criar = s => {
    ins('automations', { id: uid(), board_id: board.id, kind: 'rule', name: s.t, enabled: true, trigger: s.trigger, actions: s.actions, state: {}, pos: Math.max(0, ...automationsOf(board.id).map(a => a.pos || 0)) + 1, last_run: null, created_by: me(), created_at: now() });
    toast('Regra criada');
    close();
  };
  const L = sugestoes(board);
  if (!L.length) return html`<div class="vazio">O projeto não tem listas.</div>`;
  return html`<div class="au-sug">${L.map(s => html`<button key=${s.t} disabled=${jaTem(s)} onClick=${() => criar(s)}><${Icon} n=${jaTem(s) ? 'check' : 'bolt'} s=${15} /><span>${s.t}${jaTem(s) ? html`<small>Já existe</small>` : null}</span></button>`)}</div>`;
}

// ---------- painel ----------
function Item({ a, board, onEdit }) {
  const projeto = a.kind === 'board_button' || a.kind === 'schedule';
  const ligar = () => {
    const patch = { enabled: !a.enabled };
    if (a.kind === 'schedule' && !a.enabled) patch.last_run = lastSlot(a.trigger).toISOString(); // ao religar, não recupera horários perdidos
    upd('automations', a.id, patch);
  };
  const excluir = async () => { if (await confirmBox(`Excluir "${a.name}"?`, { ok: 'Excluir', danger: true })) del('automations', a.id); };
  const rodar = () => { runBoardButton(a); toast(`"${a.name}" rodou`); };
  return html`<div class=${'au-item' + (a.enabled ? '' : ' off')}>
    <div class="au-cab">
      <button class=${'au-sw' + (a.enabled ? ' on' : '')} role="switch" aria-checked=${a.enabled} title=${a.enabled ? 'Desligar' : 'Ligar'} onClick=${ligar}></button>
      <span class="au-nome">${a.name || 'Sem nome'}</span>
      <span class="au-ib"><button class="ib" title="Editar" onClick=${() => onEdit(a)}><${Icon} n="edit" s=${15} /></button><button class="ib perigo" title="Excluir" onClick=${excluir}><${Icon} n="trash" s=${15} /></button></span>
    </div>
    <div class="au-desc">${describe(a, board)}</div>
    ${projeto ? html`<div class="au-pe"><button class="bt bt-sm" onClick=${rodar}><${Icon} n="play" s=${13} />Rodar agora</button>
      ${a.kind === 'schedule' ? html`<span class="au-meta">${a.last_run ? 'Última vez: ' + ago(a.last_run) : 'Ainda não rodou'}</span>` : null}</div>` : null}
  </div>`;
}

export default function AutomationPanel({ board, onClose }) {
  useStore();
  ensureCss();
  const [tab, setTab] = useState('rule');
  const [edit, setEdit] = useState(null); // { kind, initial }
  const all = automationsOf(board.id);
  const aba = ABAS.find(x => x.k === tab);
  const lista = all.filter(a => a.kind === tab);
  const sug = e => openPop(e, ({ close }) => html`<${Sugestoes} board=${board} close=${close} />`, { title: 'Sugestões', w: 380 });
  const fechar = () => { closePop(); onClose && onClose(); };
  return html`<div class="gaveta au-painel" style="width:520px">
    <div class="gaveta-h"><span class="au-topo-t"><${Icon} n="bolt" s=${16} />Automação</span>
      <button class="ib" title="Fechar" onClick=${fechar}><${Icon} n="x" /></button></div>
    <div class="gaveta-b">
      ${edit ? html`<${Editor} key=${edit.initial?.id || 'novo'} board=${board} kind=${edit.kind} initial=${edit.initial} onClose=${() => setEdit(null)} />` : html`
        <div class="au-abas" role="tablist">${ABAS.map(x => html`<button key=${x.k} role="tab" class=${'au-aba' + (x.k === tab ? ' on' : '')} onClick=${() => setTab(x.k)}>${x.t}<i>${all.filter(a => a.kind === x.k).length}</i></button>`)}</div>
        <div class="au-intro"><p>${aba.ajuda}</p>
          <span class="linha-h">${tab === 'rule' ? html`<button class="bt bt-sm" onClick=${sug}><${Icon} n="bolt" s=${14} />Sugestões</button>` : null}
          <button class="bt bt-pri bt-sm" onClick=${() => setEdit({ kind: tab })}><${Icon} n="plus" s=${14} />${aba.novo}</button></span></div>
        ${lista.length ? html`<div class="au-lista">${lista.map(a => html`<${Item} key=${a.id} a=${a} board=${board} onEdit=${x => setEdit({ kind: x.kind, initial: x })} />`)}</div>` : html`<div class="au-vazio">${aba.vazio}</div>`}`}
    </div>
  </div>`;
}

// ---------- botoes fora do painel ----------
// Para a lateral do cartao aberto (dentro de .lateral): rotulo + um botao por automacao ligada.
export function CardButtons({ card }) {
  useStore();
  ensureCss();
  const bts = automationsOf(card.board_id).filter(a => a.kind === 'card_button' && a.enabled);
  if (!bts.length) return null;
  const rodar = a => { runCardButton(a, card.id); toast(`"${a.name}" aplicado`); };
  return html`<span class="rot">Automação</span>${bts.map(a => html`<button key=${a.id} class="bt bt-bloco" title=${describe(a)} onClick=${() => rodar(a)}><${Icon} n="bolt" s=${15} />${a.name}</button>`)}`;
}
// Para o cabecalho do projeto: um botao pequeno por automacao ligada.
export function BoardButtons({ board }) {
  useStore();
  ensureCss();
  const bts = automationsOf(board.id).filter(a => a.kind === 'board_button' && a.enabled);
  if (!bts.length) return null;
  const rodar = a => { runBoardButton(a); toast(`"${a.name}" rodou`); };
  return html`${bts.map(a => html`<button key=${a.id} class="bt bt-sm" title=${describe(a)} onClick=${() => rodar(a)}><${Icon} n="bolt" s=${14} />${a.name}</button>`)}`;
}
