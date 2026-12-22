// Cartao aberto (modal) e os popovers de cartao: membros, etiquetas, datas, mover, copiar, capa, checklist,
// anexo, campos. Tambem: item de atividade, editor de etiquetas e de campos do projeto.
import Sortable from '../vendor/sortable.js';
import { html, h, useState, useEffect, useRef, useUI, UI, Icon, Avatar, Avatars, LabelPill, InlineEdit, Md, openPop, closePop, confirmBox, promptBox, toast, openCard, go, fmtDate, ago, dueState, DUE_TXT, toLocalInput, fromLocalInput, boardColor, autosize, normTxt, fmtBytes, plural } from './ui.js';
import { isDone } from './store.js';
import { T, useStore, hold, release, listsOf, cardsOfList, labelsOf, fieldsOf, checklistsOf, itemsOf, commentsOf, attachmentsOf, activityOfCard, profiles, profile, boardsOpen, checkProgress, automationsOf } from './store.js';
import * as A from './actions.js';
import { LABEL_COLORS, labelStyle, ACT } from './consts.js';
import { DescEditor, Concluir } from './board.js';

const anchorAgain = () => { const r = UI.pop && UI.pop.r; return { getBoundingClientRect: () => r }; };
export function fieldText(f, v) {
  if (v == null || v === '') return '';
  if (f.type === 'date') return fmtDate(v);
  if (f.type === 'checkbox') return v ? 'Sim' : '';
  if (f.type === 'list') return (f.options || []).find(o => o.id === v)?.text || '';
  if (f.type === 'number') return String(v).replace('.', ',');
  return String(v);
}

// ---------- modal ----------
export function CardModal({ cardId, onClose }) {
  useStore(); useUI();
  const card = T.cards.get(cardId);
  const [Auto, setAuto] = useState(null);
  useEffect(() => { import('./views/automation.js').then(m => setAuto(() => m)).catch(() => {}); }, []);
  useEffect(() => {
    const k = e => { if (e.key !== 'Escape' || document.querySelector('.pop') || UI.confirm || UI.prompt) return; if (e.target.closest('.modal textarea,.modal input')) { e.target.blur(); return; } onClose(); };
    document.addEventListener('keydown', k); return () => document.removeEventListener('keydown', k);
  }, []);
  if (!card) return html`<div class="veu veu-cartao" onMouseDown=${e => e.target === e.currentTarget && onClose()}><div class="modal" style="padding:30px"><p>Este cartão não existe mais (foi excluído).</p><button class="bt" onClick=${onClose}>Fechar</button></div></div>`;
  const board = T.boards.get(card.board_id) || {};
  const list = T.lists.get(card.list_id);
  const labels = (card.labels || []).map(id => T.labels.get(id)).filter(Boolean);
  const ds = dueState(card);
  const cov = card.cover;
  const covAtt = cov && cov.attachment_id ? T.attachments.get(cov.attachment_id) : null;
  const watching = (card.watchers || []).includes(A.me());
  const fields = fieldsOf(card.board_id);
  const pop = (C, title, w) => e => openPop(e, ({ close }) => html`<${C} cardId=${card.id} close=${close} />`, { title, w });
  const share = () => { const url = location.href.split('#')[0] + '#/c/' + card.id; navigator.clipboard?.writeText(url).then(() => toast('Link do cartão copiado')).catch(() => promptBox('Link do cartão', url)); };
  return html`<div class="veu veu-cartao" onMouseDown=${e => e.target === e.currentTarget && onClose()}>
    <div class="modal" onDragOver=${e => { if (e.dataTransfer?.types?.includes('Files')) e.preventDefault(); }}
      onDrop=${e => { if (!e.dataTransfer?.files?.length) return; e.preventDefault(); [...e.dataTransfer.files].forEach(f => A.uploadAttachment(card.id, f).catch(err => toast('Falhou: ' + err.message, 'erro'))); }}>
      <button class="ib modal-x" title="Fechar (Esc)" onClick=${onClose}><${Icon} n="x" /></button>
      ${covAtt ? html`<div class="modal-capa"><img src=${covAtt.url} alt="" /></div>` : cov && cov.color ? html`<div class="modal-capa" style=${`background:${LABEL_COLORS[cov.color]?.hex};height:72px`}></div>` : null}
      ${card.closed ? html`<div style="background:var(--amarelo);color:var(--marinho);padding:10px 24px;font-weight:500;border-radius:${cov ? '0' : '14px 14px 0 0'}">Este cartão está arquivado.</div>` : null}
      <div class="modal-cab">
        <${Concluir} card=${card} grande=${true} />
        <div class="modal-tit">
          <${InlineEdit} value=${card.title} onSave=${v => A.updateCard(card.id, { title: v })} />
          <div class="modal-sub">${card.number ? html`<span>#${card.number} · </span>` : null}na lista <button onClick=${pop(MovePop, 'Mover cartão')}>${list?.name || '?'}</button> do projeto <button onClick=${() => { onClose(); go('/b/' + card.board_id); }}>${board.name}</button>
            ${watching ? html` · <${Icon} n="eye" s=${13} cls="ic-inline" /> seguindo` : null}${card.is_template ? ' · modelo' : ''}
            ${card.done_at && isDone(card) ? html`<div class="concluido-por"><${Icon} n="check" s=${13} cls="ic-inline" /> Concluído ${card.done_by ? 'por ' + (profile(card.done_by)?.name || card.done_by) + ' ' : ''}em ${fmtDate(card.done_at, { year: true })}</div>` : null}</div>
        </div>
      </div>
      <div class="modal-corpo">
        <div class="col-princ">
          <div class="meta">
            ${(card.members || []).length ? html`<div><div class="rot">Membros</div><div class="meta-linha">${card.members.map(id => html`<span key=${id} style="cursor:pointer" onClick=${pop(MembersPop, 'Membros')}><${Avatar} id=${id} size=${32} /></span>`)}<button class="add-redondo" title="Membros" onClick=${pop(MembersPop, 'Membros')}><${Icon} n="plus" /></button></div></div>` : null}
            ${labels.length ? html`<div><div class="rot">Etiquetas</div><div class="meta-linha">${labels.map(l => html`<span key=${l.id} style="cursor:pointer" onClick=${pop(LabelsPop, 'Etiquetas')}><${LabelPill} l=${l} /></span>`)}<button class="add-redondo" style="border-radius:6px;width:32px;height:24px" onClick=${pop(LabelsPop, 'Etiquetas')}><${Icon} n="plus" s=${14} /></button></div></div>` : null}
            ${card.due_at || card.start_at ? html`<div><div class="rot">${card.start_at && card.due_at ? 'Datas' : card.due_at ? 'Entrega' : 'Início'}</div><div class="meta-linha">
              ${card.due_at ? html`<input type="checkbox" title="Marcar como concluído" checked=${card.due_done} style="width:18px;height:18px;accent-color:var(--verde)" onChange=${e => A.updateCard(card.id, { due_done: e.target.checked })} />` : null}
              <button class="data-chip" onClick=${pop(DatesPop, 'Datas', 320)}>${card.start_at ? fmtDate(card.start_at, { time: false }) + (card.due_at ? ' a ' : '') : ''}${card.due_at ? fmtDate(card.due_at) : ''}
                ${ds && DUE_TXT[ds] ? html`<span class=${'tag ' + ds}>${DUE_TXT[ds]}</span>` : null}<${Icon} n="down" s=${14} /></button></div></div>` : null}
            <div><div class="rot">Notificações</div><button class=${'bt' + (watching ? ' on' : '')} onClick=${() => A.toggleWatch('cards', card.id)}><${Icon} n="eye" s=${15} />${watching ? 'Seguindo' : 'Seguir'}</button></div>
          </div>

          ${fields.length ? html`<div class="secao"><div class="secao-h"><${Icon} n="fields" s=${18} /><h3>Campos personalizados</h3></div>
            <div class="recuo campos-grade">${fields.map(f => html`<${FieldInput} key=${f.id} f=${f} card=${card} />`)}</div></div>` : null}

          <div class="secao"><div class="secao-h"><${Icon} n="text" s=${18} /><h3>Descrição</h3></div>
            <div class="recuo"><${DescEditor} value=${card.description} onSave=${v => A.updateCard(card.id, { description: v })} placeholder="Adicione uma descrição mais detalhada. Aceita **negrito**, listas com - e links." /></div></div>

          <${Attachments} card=${card} />
          ${checklistsOf(card.id).map(cl => html`<${Checklist} key=${cl.id} cl=${cl} />`)}
          <${Feed} card=${card} />
        </div>

        <div class="lateral">
          <div class="rot" style="margin-top:4px">Adicionar ao cartão</div>
          <button class=${'bt' + ((card.members || []).includes(A.me()) ? ' on' : '')} onClick=${() => A.toggleCardMember(card.id, A.me())}><${Icon} n="mine" s=${15} />${(card.members || []).includes(A.me()) ? 'Sair do cartão' : 'Entrar no cartão'}</button>
          <button class="bt" onClick=${pop(MembersPop, 'Membros')}><${Icon} n="user" s=${15} />Membros</button>
          <button class="bt" onClick=${pop(LabelsPop, 'Etiquetas')}><${Icon} n="tag" s=${15} />Etiquetas</button>
          <button class="bt" onClick=${pop(ChecklistPop, 'Adicionar checklist')}><${Icon} n="checkbox" s=${15} />Checklist</button>
          <button class="bt" onClick=${pop(DatesPop, 'Datas', 320)}><${Icon} n="clock" s=${15} />Datas</button>
          <button class="bt" onClick=${pop(AttachPop, 'Anexar')}><${Icon} n="clip" s=${15} />Anexo</button>
          <button class="bt" onClick=${pop(CoverPop, 'Capa')}><${Icon} n="image" s=${15} />Capa</button>
          <button class="bt" onClick=${e => openPop(e, () => html`<${FieldsManager} boardId=${card.board_id} />`, { title: 'Campos personalizados', w: 340 })}><${Icon} n="fields" s=${15} />Campos</button>
          ${Auto && Auto.CardButtons && automationsOf(card.board_id).some(a => a.kind === 'card_button' && a.enabled !== false) ? h(Auto.CardButtons, { card }) : null}
          <div class="rot">Ações</div>
          <button class="bt" onClick=${pop(MovePop, 'Mover cartão')}><${Icon} n="move" s=${15} />Mover</button>
          <button class="bt" onClick=${pop(CopyPop, 'Copiar cartão')}><${Icon} n="copy" s=${15} />Copiar</button>
          <button class=${'bt' + (card.is_template ? ' on' : '')} onClick=${() => { A.updateCard(card.id, { is_template: !card.is_template }, { silent: true }); toast(card.is_template ? 'Deixou de ser modelo' : 'Agora é modelo: use em "Criar a partir de modelo" no menu da lista'); }}><${Icon} n="template" s=${15} />${card.is_template ? 'Deixar de ser modelo' : 'Tornar modelo'}</button>
          <button class="bt" onClick=${share}><${Icon} n="share" s=${15} />Copiar link</button>
          ${card.closed ? html`<button class="bt" onClick=${() => A.updateCard(card.id, { closed: false })}><${Icon} n="restore" s=${15} />Restaurar</button>
            <button class="bt" style="color:#fff;background:var(--vermelho)" onClick=${async () => { if (await confirmBox('Excluir o cartão de vez?', { ok: 'Excluir', danger: true, detail: 'Comentários, checklists e anexos vão junto. Não tem volta.' })) { A.deleteCard(card.id); onClose(); } }}><${Icon} n="trash" s=${15} />Excluir</button>`
            : html`<button class="bt" onClick=${() => A.updateCard(card.id, { closed: true })}><${Icon} n="archive" s=${15} />Arquivar</button>`}
        </div>
      </div>
    </div></div>`;
}

// ---------- campos ----------
function FieldInput({ f, card }) {
  const v = (card.fields || {})[f.id];
  const set = val => A.setCardField(card.id, f.id, val);
  let input;
  if (f.type === 'checkbox') input = html`<label class="op"><input type="checkbox" checked=${!!v} onChange=${e => set(e.target.checked)} /> ${f.name}</label>`;
  else if (f.type === 'list') input = html`<select class="in in-p" style="width:100%" value=${v || ''} onChange=${e => set(e.target.value || null)}><option value="">Selecionar...</option>${(f.options || []).map(o => html`<option value=${o.id}>${o.text}</option>`)}</select>`;
  else if (f.type === 'date') input = html`<input class="in in-p" style="width:100%" type="datetime-local" value=${toLocalInput(v)} onChange=${e => set(fromLocalInput(e.target.value))} />`;
  else input = html`<input class="in in-p" style="width:100%" type=${f.type === 'number' ? 'number' : 'text'} step="any" value=${v ?? ''} placeholder="Adicionar ${f.name.toLowerCase()}..."
    onChange=${e => set(f.type === 'number' ? (e.target.value === '' ? null : Number(e.target.value)) : e.target.value)} />`;
  return html`<div class="campo-in">${f.type !== 'checkbox' ? html`<div class="leg" style="margin-bottom:3px">${f.name}</div>` : null}${input}</div>`;
}

// ---------- anexos ----------
function Attachments({ card }) {
  const atts = attachmentsOf(card.id);
  if (!atts.length) return null;
  return html`<div class="secao"><div class="secao-h"><${Icon} n="clip" s=${18} /><h3>Anexos</h3>
    <button class="bt bt-sm" onClick=${e => openPop(e, ({ close }) => html`<${AttachPop} cardId=${card.id} close=${close} />`, { title: 'Anexar' })}>Adicionar</button></div>
    <div class="recuo">${atts.map(a => {
      const img = /^image\//.test(a.mime || '');
      const isCover = card.cover && card.cover.attachment_id === a.id;
      const ext = a.mime === 'link' ? 'link' : (a.name || '').split('.').pop().slice(0, 4);
      return html`<div class="anexo" key=${a.id}>
        <a class="thumb" href=${a.url} target="_blank" rel="noopener">${img ? html`<img src=${a.url} alt="" loading="lazy" />` : a.mime === 'link' ? html`<${Icon} n="link" s=${20} />` : ext}</a>
        <div class="cresce"><a class="nome" href=${a.url} target="_blank" rel="noopener">${a.name}</a>
          <div class="acoes-l"><span>${ago(a.created_at)}${a.size ? ' · ' + fmtBytes(a.size) : ''}</span>
            ${img ? html`<button onClick=${() => A.updateCard(card.id, { cover: isCover ? null : { attachment_id: a.id, size: 'normal' } })}>${isCover ? 'Remover capa' : 'Tornar capa'}</button>` : null}
            <button onClick=${async () => { const n = await promptBox('Nome do anexo', a.name); if (n) A.upd('attachments', a.id, { name: n }); }}>Editar</button>
            <button onClick=${async () => { if (await confirmBox('Remover o anexo "' + a.name + '"?', { ok: 'Remover', danger: true })) A.deleteAttachment(a.id); }}>Remover</button></div></div>
      </div>`;
    })}</div></div>`;
}

// ---------- checklist ----------
function Checklist({ cl }) {
  useStore();
  const items = itemsOf(cl.id);
  const done = items.filter(i => i.done).length;
  const pct = items.length ? Math.round(done / items.length * 100) : 0;
  const shown = cl.hide_done ? items.filter(i => !i.done) : items;
  const [adding, setAdding] = useState(false);
  const ref = useRef();
  useEffect(() => {
    if (!ref.current) return;
    const s = Sortable.create(ref.current, {
      animation: 150, handle: '.item', draggable: '.item', filter: 'input,button,textarea,.ie', preventOnFilter: false, ghostClass: 'arrasto-fantasma',
      onStart: hold,
      onEnd: e => { const id = e.item.dataset.id; const ni = e.newDraggableIndex; const ch = e.oldIndex !== e.newIndex; const { from, item, oldIndex, newIndex } = e; from.insertBefore(item, from.children[oldIndex + (oldIndex > newIndex ? 1 : 0)] || null); if (ch) A.moveItem(id, ni); release(); },
    });
    return () => s.destroy();
  }, [cl.id, cl.hide_done]);
  return html`<div class="secao">
    <div class="secao-h"><${Icon} n="checkbox" s=${18} /><h3><${InlineEdit} value=${cl.title} onSave=${v => A.updateChecklist(cl.id, { title: v })} /></h3>
      ${done ? html`<button class="bt bt-sm" onClick=${() => A.updateChecklist(cl.id, { hide_done: !cl.hide_done })}>${cl.hide_done ? `Mostrar itens marcados (${done})` : 'Ocultar itens marcados'}</button>` : null}
      <button class="bt bt-sm" onClick=${async () => { if (await confirmBox(`Excluir a checklist "${cl.title}"?`, { ok: 'Excluir', danger: true })) A.deleteChecklist(cl.id); }}>Excluir</button></div>
    <div class="chk-barra"><span>${pct}%</span><div><i class=${pct === 100 ? 'ok' : ''} style=${`width:${pct}%`}></i></div></div>
    <div class="itens" ref=${ref}>${shown.map(it => html`<${Item} key=${it.id} it=${it} />`)}</div>
    <div class="recuo" style="margin-top:6px">${adding ? html`<${ItemComposer} cl=${cl} onClose=${() => setAdding(false)} />` : html`<button class="bt bt-sm" onClick=${() => setAdding(true)}>Adicionar um item</button>`}</div>
  </div>`;
}
function Item({ it }) {
  return html`<div class="item" data-id=${it.id}>
    <input type="checkbox" checked=${it.done} onChange=${() => A.toggleItem(it.id)} />
    <div class=${'txt' + (it.done ? ' ok' : '')}><${InlineEdit} value=${it.text} onSave=${v => A.updateItem(it.id, { text: v })} /></div>
    ${it.due_at ? html`<span class="mini" title="Prazo do item">${fmtDate(it.due_at, { time: false })}</span>` : null}
    ${it.member ? html`<span style="cursor:pointer" onClick=${e => openPop(e, ({ close }) => html`<${ItemMemberPop} it=${it} close=${close} />`, { title: 'Responsável pelo item', w: 260 })}><${Avatar} id=${it.member} size=${24} /></span>` : null}
    <div class="acoes">
      <button class="ib" title="Prazo do item" onClick=${e => openPop(e, ({ close }) => html`<${ItemDuePop} it=${it} close=${close} />`, { title: 'Prazo do item', w: 260 })}><${Icon} n="clock" s=${14} /></button>
      <button class="ib" title="Responsável" onClick=${e => openPop(e, ({ close }) => html`<${ItemMemberPop} it=${it} close=${close} />`, { title: 'Responsável pelo item', w: 260 })}><${Icon} n="user" s=${14} /></button>
      <button class="ib" title="Mais" onClick=${e => openPop(e, ({ close }) => html`<div class="menu">
        <button onClick=${() => { close(); const n = A.itemToCard(it.id); toast('Item virou cartão'); }}><${Icon} n="board" s=${15} />Converter em cartão</button>
        <button class="perigo" onClick=${() => { close(); A.deleteItem(it.id); }}><${Icon} n="trash" s=${15} />Excluir item</button></div>`, { w: 220 })}><${Icon} n="more" s=${14} /></button>
    </div></div>`;
}
function ItemComposer({ cl, onClose }) {
  const [v, setV] = useState('');
  const ref = useRef();
  useEffect(() => ref.current && ref.current.focus(), []);
  const add = () => { const ls = v.split('\n').map(s => s.trim()).filter(Boolean); ls.forEach(t => A.addItem(cl.id, t)); setV(''); ref.current && ref.current.focus(); };
  return html`<div class="compor"><textarea ref=${ref} placeholder="Adicionar um item (cole várias linhas para vários itens)" value=${v} onInput=${e => { setV(e.target.value); autosize(e.target); }}
    onKeyDown=${e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); add(); } if (e.key === 'Escape') { e.stopPropagation(); onClose(); } }}></textarea>
    <div class="linha-h"><button class="bt bt-pri" onClick=${add}>Adicionar</button><button class="bt bt-q" onClick=${onClose}>Cancelar</button></div></div>`;
}
function ItemMemberPop({ it, close }) {
  return html`<div class="menu">${profiles().map(p => html`<button key=${p.id} onClick=${() => { A.updateItem(it.id, { member: it.member === p.id ? null : p.id }); close(); }}><${Avatar} p=${p} size=${24} />${p.name}${it.member === p.id ? html`<span class="cresce"></span><${Icon} n="check" s=${15} />` : null}</button>`)}
    ${it.member ? html`<div class="sep"></div><button onClick=${() => { A.updateItem(it.id, { member: null }); close(); }}>Remover responsável</button>` : null}</div>`;
}
function ItemDuePop({ it, close }) {
  const [v, setV] = useState(toLocalInput(it.due_at, false));
  return html`<div><input class="in" type="date" value=${v} onInput=${e => setV(e.target.value)} />
    <div class="linha-h" style="margin-top:10px"><button class="bt bt-pri" onClick=${() => { A.updateItem(it.id, { due_at: fromLocalInput(v) }); close(); }}>Salvar</button>
    <button class="bt" onClick=${() => { A.updateItem(it.id, { due_at: null }); close(); }}>Remover</button></div></div>`;
}

// ---------- comentarios e atividade ----------
const REACOES = ['👍', '✅', '👀', '🎉', '❤️'];
function Feed({ card }) {
  const [det, setDet] = useState(localStorage.getItem('dq-detalhes') !== '0');
  const coms = commentsOf(card.id).map(c => ({ k: 'c', at: c.created_at, c }));
  const acts = det ? activityOfCard(card.id).filter(a => a.type !== 'comment.add').map(a => ({ k: 'a', at: a.created_at, a })) : [];
  const feed = [...coms, ...acts].sort((x, y) => (y.at || '').localeCompare(x.at || ''));
  return html`<div class="secao">
    <div class="secao-h"><${Icon} n="comment" s=${18} /><h3>Comentários e atividade</h3>
      <button class="bt bt-sm" onClick=${() => { localStorage.setItem('dq-detalhes', det ? '0' : '1'); setDet(!det); }}>${det ? 'Ocultar detalhes' : 'Mostrar detalhes'}</button></div>
    <div class="linha-h" style="align-items:flex-start;gap:10px"><${Avatar} id=${A.me()} size=${32} /><div class="cresce"><${CommentBox} onSave=${t => A.addComment(card.id, t)} /></div></div>
    ${feed.map(x => x.k === 'c' ? html`<${Comment} key=${x.c.id} c=${x.c} />` : html`<${ActivityItem} key=${x.a.id} a=${x.a} />`)}
  </div>`;
}
export function CommentBox({ onSave, initial = '', autoFocus = false, onCancel }) {
  const [v, setV] = useState(initial);
  const [open, setOpen] = useState(autoFocus || !!initial);
  const [sug, setSug] = useState(null); // {q, i}
  const ref = useRef();
  useEffect(() => { if (open && ref.current) { ref.current.focus(); autosize(ref.current); } }, [open]);
  const matches = sug ? profiles().filter(p => normTxt(p.name).startsWith(normTxt(sug.q)) || p.id.startsWith(normTxt(sug.q))) : [];
  const onInput = e => {
    setV(e.target.value); autosize(e.target);
    const before = e.target.value.slice(0, e.target.selectionStart);
    const m = before.match(/(^|\s)@([\wÀ-ÿ]*)$/);
    setSug(m ? { q: m[2], i: 0 } : null);
  };
  const pick = p => {
    const el = ref.current; const pos = el.selectionStart;
    const before = v.slice(0, pos).replace(/@([\wÀ-ÿ]*)$/, '@' + p.name + ' ');
    const nv = before + v.slice(pos);
    el.value = nv; el.selectionStart = el.selectionEnd = before.length; el.focus();
    setV(nv); setSug(null);
  };
  const save = () => { const t = v.trim(); if (!t) return; onSave(t); setV(''); setSug(null); if (!autoFocus) setOpen(false); };
  if (!open) return html`<div class="in" style="cursor:text;color:var(--nevoa);height:auto;min-height:38px;padding-top:8px" onClick=${() => setOpen(true)}>Escreva um comentário... (use @ para chamar alguém)</div>`;
  return html`<div class="escrever">
    <textarea ref=${ref} class="in" rows="2" value=${v} placeholder="Escreva um comentário... (use @ para chamar alguém)" onInput=${onInput}
      onKeyDown=${e => {
        if (sug && matches.length) {
          if (e.key === 'ArrowDown') { e.preventDefault(); setSug({ ...sug, i: (sug.i + 1) % matches.length }); return; }
          if (e.key === 'ArrowUp') { e.preventDefault(); setSug({ ...sug, i: (sug.i - 1 + matches.length) % matches.length }); return; }
          if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); pick(matches[sug.i]); return; }
        }
        if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); save(); }
        if (e.key === 'Escape') { e.stopPropagation(); if (sug) setSug(null); else { setOpen(false); onCancel && onCancel(); } }
      }}></textarea>
    ${sug && matches.length ? html`<div class="mencoes">${matches.map((p, i) => html`<button key=${p.id} class=${i === sug.i ? 'on' : ''} onMouseDown=${e => { e.preventDefault(); pick(p); }}><${Avatar} p=${p} size=${22} />${p.name} <span class="leg">${p.role}</span></button>`)}</div>` : null}
    <div class="linha-h" style="margin-top:6px"><button class="bt bt-pri bt-sm" onClick=${save} disabled=${!v.trim()}>Salvar</button>
      <button class="bt bt-q bt-sm" onClick=${() => { setV(''); setOpen(false); onCancel && onCancel(); }}>Cancelar</button><span class="leg">Ctrl+Enter salva</span></div>
  </div>`;
}
function Comment({ c }) {
  const [ed, setEd] = useState(false);
  const p = profile(c.author);
  const mine = c.author === A.me();
  return html`<div class="coment"><${Avatar} id=${c.author} size=${32} />
    <div class="bolha"><div><span class="quem">${p?.name || 'Alguém'}</span><span class="quando" title=${fmtDate(c.created_at, { year: true })}>${ago(c.created_at)}${c.edited_at ? ' (editado)' : ''}</span></div>
      ${ed ? html`<${CommentBox} initial=${c.text} autoFocus onSave=${t => { A.editComment(c.id, t); setEd(false); }} onCancel=${() => setEd(false)} />` : html`<div class="txt"><${Md} text=${c.text} /></div>`}
      <div class="acoes-l">
        <span class="reacoes">${Object.entries(c.reactions || {}).map(([em, ids]) => html`<button key=${em} class=${'reacao' + (ids.includes(A.me()) ? ' on' : '')} title=${ids.map(id => profile(id)?.name).join(', ')} onClick=${() => A.toggleReaction(c.id, em)}>${em} ${ids.length}</button>`)}</span>
        <button title="Reagir" onClick=${e => openPop(e, ({ close }) => html`<div class="linha-h">${REACOES.map(em => html`<button key=${em} class="ib" style="font-size:18px" onClick=${() => { A.toggleReaction(c.id, em); close(); }}>${em}</button>`)}</div>`, { w: 220 })}><${Icon} n="smile" s=${14} /></button>
        ${mine ? html`<button onClick=${() => setEd(true)}>Editar</button><button onClick=${async () => { if (await confirmBox('Excluir o comentário?', { ok: 'Excluir', danger: true })) A.deleteComment(c.id); }}>Excluir</button>` : null}
      </div></div></div>`;
}
export function ActivityItem({ a, showCard = false }) {
  const p = profile(a.actor);
  const d = a.data || {};
  const link = showCard && a.card_id ? html`<a href=${'#/c/' + a.card_id} onClick=${e => { e.preventDefault(); openCard(a.card_id); }}>${d.card_title || 'cartão'}</a>` : showCard && d.card_title ? html`<b>${d.card_title}</b>` : null;
  const cardRef = link ? html` ${link}` : ' este cartão';
  const De = link ? html` de ${link}` : ' deste cartão';
  const Em = link ? html` em ${link}` : ' neste cartão';
  const who = id => profile(id)?.name || id;
  let txt;
  switch (a.type) {
    case 'card.create': txt = html`criou${cardRef}${d.list ? html` em <b>${d.list}</b>` : ''}`; break;
    case 'card.move': txt = html`moveu${cardRef} de <b>${d.from}</b> para <b>${d.to}</b>`; break;
    case 'card.due_done': txt = d.value ? html`marcou a entrega ${De} como concluída` : html`desmarcou a entrega ${De}`; break;
    case 'card.due': txt = d.due_at ? html`mudou a entrega ${De} para <b>${fmtDate(d.due_at, { year: true })}</b>` : html`removeu a entrega ${De}`; break;
    case 'card.start': txt = d.start_at ? html`mudou o início ${De} para <b>${fmtDate(d.start_at, { year: true, time: false })}</b>` : html`removeu o início ${De}`; break;
    case 'card.member_add': txt = d.member === a.actor ? html`entrou ${Em}` : html`adicionou <b>${who(d.member)}</b> ${Em}`; break;
    case 'card.member_remove': txt = d.member === a.actor ? html`saiu ${De}` : html`removeu <b>${who(d.member)}</b> ${De}`; break;
    case 'card.label_add': txt = html`pôs a etiqueta <b>${d.label || ''}</b> ${Em}`; break;
    case 'card.label_remove': txt = html`tirou a etiqueta <b>${d.label || ''}</b> ${De}`; break;
    case 'card.rename': txt = html`renomeou${showCard ? cardRef : ' este cartão'} (antes: <i>${d.from}</i>)`; break;
    case 'comment.add': txt = html`comentou ${Em}: <i>${d.excerpt}</i>`; break;
    case 'item.check': txt = d.done ? html`concluiu <b>${d.text}</b> ${Em}` : html`desmarcou <b>${d.text}</b> ${Em}`; break;
    case 'checklist.add': txt = html`adicionou a checklist <b>${d.title}</b> ${Em}`; break;
    case 'checklist.remove': txt = html`removeu a checklist <b>${d.title}</b> ${De}`; break;
    case 'attachment.add': txt = html`anexou <b>${d.name}</b> ${Em}`; break;
    case 'field.set': txt = html`preencheu <b>${d.field}</b> ${Em}`; break;
    case 'card.copy': txt = html`criou${cardRef} copiando <b>${d.from}</b>`; break;
    case 'card.move_board': txt = html`moveu${cardRef} de <b>${d.from_board}</b> para <b>${d.to_board}</b>`; break;
    case 'card.delete': txt = html`excluiu o cartão <b>${d.card_title}</b>`; break;
    case 'automation.run': txt = a.card_id ? html`rodou a automação <b>${d.name}</b> ${Em}` : html`rodou a automação <b>${d.name}</b>`; break;
    case 'list.create': case 'list.archive': case 'list.restore': case 'list.move': txt = html`${ACT[a.type]} <b>${d.name}</b>`; break;
    case 'list.rename': txt = html`renomeou a lista <b>${d.from}</b> para <b>${d.to}</b>`; break;
    case 'board.create': txt = html`criou o projeto${d.from ? html` copiando <b>${d.from}</b>` : ''}`; break;
    case 'board.rename': txt = html`renomeou o projeto para <b>${d.to}</b>`; break;
    default: txt = html`${ACT[a.type] || a.type}${a.card_id ? cardRef : ''}`;
  }
  return html`<div class="ativ"><${Avatar} id=${a.actor} size=${28} /><div class="cresce"><div><b>${p?.name || 'Alguém'}</b> ${txt}</div><div class="quando" title=${fmtDate(a.created_at, { year: true })}>${ago(a.created_at)}</div></div></div>`;
}

// ---------- popovers do cartao ----------
export function MembersPop({ cardId }) {
  useStore();
  const card = T.cards.get(cardId); if (!card) return null;
  const [q, setQ] = useState('');
  const list = profiles().filter(p => !q || normTxt(p.name + ' ' + p.role).includes(normTxt(q)));
  return html`<div><input class="in" placeholder="Buscar pessoa" value=${q} onInput=${e => setQ(e.target.value)} autofocus />
    <div class="rot">Equipe Dexter</div>
    <div class="menu">${list.map(p => html`<button key=${p.id} onClick=${() => A.toggleCardMember(cardId, p.id)}><${Avatar} p=${p} size=${28} /><span class="cresce">${p.name} <span class="leg">${p.role}</span></span>${(card.members || []).includes(p.id) ? html`<${Icon} n="check" s=${16} />` : null}</button>`)}</div></div>`;
}
export function LabelsPop({ cardId }) {
  useStore();
  const card = T.cards.get(cardId); if (!card) return null;
  const [q, setQ] = useState('');
  const [edit, setEdit] = useState(null); // label ou {novo:true}
  const labels = labelsOf(card.board_id).filter(l => !q || normTxt(l.name || LABEL_COLORS[l.color]?.name).includes(normTxt(q)));
  if (edit) return html`<${LabelForm} boardId=${card.board_id} label=${edit.novo ? null : edit} onDone=${l => { if (l && edit.novo) A.toggleCardLabel(cardId, l.id); setEdit(null); }} />`;
  return html`<div><input class="in" placeholder="Buscar etiqueta" value=${q} onInput=${e => setQ(e.target.value)} autofocus />
    <div class="rot">Etiquetas</div>
    ${labels.map(l => html`<div class="etq-op" key=${l.id}><input type="checkbox" checked=${(card.labels || []).includes(l.id)} onChange=${() => A.toggleCardLabel(cardId, l.id)} />
      <span class="etq" style=${labelStyle(l.color)} onClick=${() => A.toggleCardLabel(cardId, l.id)}>${l.name}</span>
      <button class="ib" title="Editar" onClick=${() => setEdit(l)}><${Icon} n="edit" s=${14} /></button></div>`)}
    <button class="bt bt-bloco" style="margin-top:8px" onClick=${() => setEdit({ novo: true })}>Criar uma nova etiqueta</button></div>`;
}
export function LabelForm({ boardId, label, onDone }) {
  const [name, setName] = useState(label ? label.name : '');
  const [color, setColor] = useState(label ? label.color : 'blue');
  const save = () => { if (label) { A.updateLabel(label.id, { name, color }); onDone(label); } else onDone(A.createLabel(boardId, name, color)); };
  return html`<div>
    <div style="background:var(--gelo);padding:18px;border-radius:8px;margin-bottom:10px"><span class="etq" style=${labelStyle(color) + ';width:100%;height:32px;line-height:32px'}>${name}</span></div>
    <label class="rot">Título</label><input class="in" value=${name} autofocus onInput=${e => setName(e.target.value)} onKeyDown=${e => e.key === 'Enter' && save()} />
    <label class="rot">Cor</label>
    <div class="cores">${Object.keys(LABEL_COLORS).map(k => html`<button key=${k} title=${LABEL_COLORS[k].name} class=${color === k ? 'on' : ''} style=${`background:${LABEL_COLORS[k].hex}`} onClick=${() => setColor(k)}></button>`)}</div>
    <button class="bt bt-bloco" style="margin-top:8px" onClick=${() => setColor(null)}>Sem cor</button>
    <div class="linha-h" style="margin-top:12px;justify-content:space-between"><button class="bt bt-pri" onClick=${save}>${label ? 'Salvar' : 'Criar'}</button>
      ${label ? html`<button class="bt bt-perigo" onClick=${async () => { if (await confirmBox('Excluir a etiqueta?', { ok: 'Excluir', danger: true, detail: 'Ela sai de todos os cartões.' })) { A.deleteLabel(label.id); onDone(null); } }}>Excluir</button>` : html`<button class="bt" onClick=${() => onDone(null)}>Voltar</button>`}</div>
  </div>`;
}
export function LabelEditor({ boardId }) {
  useStore();
  const [edit, setEdit] = useState(null);
  if (edit) return html`<${LabelForm} boardId=${boardId} label=${edit.novo ? null : edit} onDone=${() => setEdit(null)} />`;
  return html`<div>${labelsOf(boardId).map(l => html`<div class="etq-op" key=${l.id}><span class="etq" style=${labelStyle(l.color)} onClick=${() => setEdit(l)}>${l.name}</span><button class="ib" onClick=${() => setEdit(l)}><${Icon} n="edit" s=${14} /></button></div>`)}
    <button class="bt bt-bloco" style="margin-top:8px" onClick=${() => setEdit({ novo: true })}>Criar uma nova etiqueta</button></div>`;
}
export function DatesPop({ cardId, close }) {
  const card = T.cards.get(cardId);
  const [hasStart, setHasStart] = useState(!!card.start_at);
  const [hasDue, setHasDue] = useState(!!card.due_at || !card.start_at);
  const [start, setStart] = useState(toLocalInput(card.start_at, false) || toLocalInput(new Date().toISOString(), false));
  const tomorrow = new Date(Date.now() + 864e5); tomorrow.setHours(18, 0, 0, 0);
  const [due, setDue] = useState(toLocalInput(card.due_at) || toLocalInput(tomorrow.toISOString()));
  const [rem, setRem] = useState(card.due_reminder ?? -1);
  const save = () => { A.updateCard(cardId, { start_at: hasStart ? fromLocalInput(start) : null, due_at: hasDue ? fromLocalInput(due) : null, due_reminder: hasDue && rem >= 0 ? Number(rem) : null }); close(); };
  return html`<div>
    <label class="rot">Data de início</label>
    <div class="linha-h"><input type="checkbox" checked=${hasStart} onChange=${e => setHasStart(e.target.checked)} style="accent-color:var(--azul)" /><input class="in" type="date" disabled=${!hasStart} value=${start} onInput=${e => setStart(e.target.value)} /></div>
    <label class="rot">Data de entrega</label>
    <div class="linha-h"><input type="checkbox" checked=${hasDue} onChange=${e => setHasDue(e.target.checked)} style="accent-color:var(--azul)" /><input class="in" type="datetime-local" disabled=${!hasDue} value=${due} onInput=${e => setDue(e.target.value)} /></div>
    <label class="rot">Lembrete</label>
    <select class="in" value=${rem} disabled=${!hasDue} onChange=${e => setRem(Number(e.target.value))}>
      ${[[-1, 'Nenhum'], [0, 'Na hora da entrega'], [15, '15 minutos antes'], [60, '1 hora antes'], [120, '2 horas antes'], [1440, '1 dia antes'], [2880, '2 dias antes']].map(([v, t]) => html`<option value=${v}>${t}</option>`)}</select>
    <p class="leg" style="margin:6px 0 0">O lembrete aparece no sino de quem é membro ou segue o cartão.</p>
    <div class="linha-h" style="margin-top:14px"><button class="bt bt-pri" onClick=${save}>Salvar</button><button class="bt" onClick=${() => { A.updateCard(cardId, { start_at: null, due_at: null, due_done: false, due_reminder: null }); close(); }}>Remover</button></div>
  </div>`;
}
function Destino({ boardId, setBoardId, listId, setListId, index, setIndex, cardId }) {
  useStore();
  const lists = listsOf(boardId);
  const cards = listId ? cardsOfList(listId).filter(c => c.id !== cardId) : [];
  useEffect(() => { if (!lists.find(l => l.id === listId)) setListId(lists[0]?.id); }, [boardId]);
  useEffect(() => { setIndex(cards.length); }, [listId]);
  return html`<div>
    <label class="rot">Projeto</label><select class="in" value=${boardId} onChange=${e => setBoardId(e.target.value)}>${boardsOpen().map(b => html`<option value=${b.id}>${b.name}</option>`)}</select>
    <div class="linha-h" style="align-items:flex-end;gap:8px">
      <div class="cresce"><label class="rot">Lista</label><select class="in" value=${listId} onChange=${e => setListId(e.target.value)}>${lists.map(l => html`<option value=${l.id}>${l.name}</option>`)}</select></div>
      <div style="width:90px"><label class="rot">Posição</label><select class="in" value=${index} onChange=${e => setIndex(Number(e.target.value))}>${Array.from({ length: cards.length + 1 }, (_, i) => html`<option value=${i}>${i + 1}</option>`)}</select></div>
    </div></div>`;
}
export function MovePop({ cardId, close }) {
  const card = T.cards.get(cardId);
  const [boardId, setBoardId] = useState(card.board_id);
  const [listId, setListId] = useState(card.list_id);
  const [index, setIndex] = useState(0);
  useEffect(() => { setIndex(cardsOfList(card.list_id).findIndex(c => c.id === cardId)); }, []);
  return html`<div><${Destino} ...${{ boardId, setBoardId, listId, setListId, index, setIndex, cardId }} />
    <button class="bt bt-pri" style="margin-top:14px" onClick=${() => { A.moveCard(cardId, listId, index); close(); }}>Mover</button></div>`;
}
export function CopyPop({ cardId, close }) {
  const card = T.cards.get(cardId);
  const [title, setTitle] = useState(card.title);
  const [boardId, setBoardId] = useState(card.board_id);
  const [listId, setListId] = useState(card.list_id);
  const [index, setIndex] = useState(0);
  const [keep, setKeep] = useState({ checklists: true, labels: true, members: true, attachments: true, comments: false });
  const k = (key, txt, n) => n ? html`<label class="op"><input type="checkbox" checked=${keep[key]} onChange=${e => setKeep({ ...keep, [key]: e.target.checked })} />${txt} (${n})</label>` : null;
  return html`<div>
    <label class="rot">Título</label><textarea class="in" rows="2" value=${title} onInput=${e => setTitle(e.target.value)}></textarea>
    <label class="rot">Manter</label>
    ${k('checklists', 'Checklists', checklistsOf(cardId).length)}${k('labels', 'Etiquetas', (card.labels || []).length)}${k('members', 'Membros', (card.members || []).length)}${k('attachments', 'Anexos', attachmentsOf(cardId).length)}${k('comments', 'Comentários', commentsOf(cardId).length)}
    <${Destino} ...${{ boardId, setBoardId, listId, setListId, index, setIndex, cardId }} />
    <button class="bt bt-pri" style="margin-top:14px" onClick=${() => { const n = A.copyCard(cardId, { toListId: listId, index, title: title.trim() || card.title, keep }); close(); toast('Cartão copiado'); }}>Criar cartão</button></div>`;
}
export function CoverPop({ cardId, close }) {
  useStore();
  const card = T.cards.get(cardId);
  const cov = card.cover || {};
  const imgs = attachmentsOf(cardId).filter(a => /^image\//.test(a.mime || ''));
  const set = patch => A.updateCard(cardId, { cover: { ...cov, ...patch } }, { silent: true });
  return html`<div>
    ${cov.color ? html`<label class="rot">Tamanho</label><div class="linha-h">
      <button class=${'bt cresce' + (cov.size !== 'full' ? ' on' : '')} onClick=${() => set({ size: 'normal' })}>Faixa no topo</button>
      <button class=${'bt cresce' + (cov.size === 'full' ? ' on' : '')} onClick=${() => set({ size: 'full' })}>Cartão inteiro</button></div>` : null}
    ${card.cover ? html`<button class="bt bt-bloco" style="margin-top:10px" onClick=${() => A.updateCard(cardId, { cover: null }, { silent: true })}>Remover capa</button>` : null}
    <label class="rot">Cores</label>
    <div class="cores">${Object.keys(LABEL_COLORS).filter(k => !k.endsWith('_light') && !k.endsWith('_dark')).map(k => html`<button key=${k} title=${LABEL_COLORS[k].name} class=${cov.color === k ? 'on' : ''} style=${`background:${LABEL_COLORS[k].hex}`} onClick=${() => A.updateCard(cardId, { cover: { color: k, size: cov.size || 'normal' } }, { silent: true })}></button>`)}</div>
    ${imgs.length ? html`<label class="rot">Imagens anexadas</label><div class="cores" style="grid-template-columns:repeat(3,1fr)">${imgs.map(a => html`<button key=${a.id} class=${cov.attachment_id === a.id ? 'on' : ''} style=${`height:56px;background:url(${a.url}) center/cover`} onClick=${() => A.updateCard(cardId, { cover: { attachment_id: a.id, size: 'normal' } }, { silent: true })}></button>`)}</div>` : null}
    <label class="rot">Enviar imagem</label><input type="file" accept="image/*" onChange=${async e => { const f = e.target.files[0]; if (!f) return; const a = await A.uploadAttachment(cardId, f); if (a) A.updateCard(cardId, { cover: { attachment_id: a.id, size: 'normal' } }, { silent: true }); close(); }} />
  </div>`;
}
export function ChecklistPop({ cardId, close }) {
  const card = T.cards.get(cardId);
  const [t, setT] = useState('Checklist');
  const [from, setFrom] = useState('');
  const others = [...T.checklists.values()].filter(c => c.board_id === card.board_id && c.card_id !== cardId);
  const add = () => { A.addChecklist(cardId, t.trim() || 'Checklist', from || null); close(); };
  return html`<div><label class="rot">Título</label><input class="in" value=${t} autofocus onFocus=${e => e.target.select()} onInput=${e => setT(e.target.value)} onKeyDown=${e => e.key === 'Enter' && add()} />
    ${others.length ? html`<label class="rot">Copiar itens de</label><select class="in" value=${from} onChange=${e => setFrom(e.target.value)}><option value="">(nenhuma)</option>${others.map(c => html`<option value=${c.id}>${c.title} (${T.cards.get(c.card_id)?.title?.slice(0, 40)})</option>`)}</select>` : null}
    <button class="bt bt-pri" style="margin-top:12px" onClick=${add}>Adicionar</button></div>`;
}
export function AttachPop({ cardId, close }) {
  const [url, setUrl] = useState('');
  const [name, setName] = useState('');
  const up = async files => { close(); for (const f of files) { try { await A.uploadAttachment(cardId, f); } catch (e) { toast('Não enviou ' + f.name + ': ' + e.message, 'erro'); } } };
  return html`<div>
    <label class="rot">Arquivo do computador</label>
    <label class="desc-vazia" style="display:block;text-align:center" onDragOver=${e => e.preventDefault()} onDrop=${e => { e.preventDefault(); up([...e.dataTransfer.files]); }}>
      Escolha ou arraste arquivos aqui (até 50 MB cada)<input type="file" multiple style="display:none" onChange=${e => up([...e.target.files])} /></label>
    <label class="rot">Link</label><input class="in" placeholder="Cole o endereço (https://...)" value=${url} onInput=${e => setUrl(e.target.value)} />
    <input class="in" style="margin-top:6px" placeholder="Texto do link (opcional)" value=${name} onInput=${e => setName(e.target.value)} />
    <button class="bt bt-pri" style="margin-top:10px" disabled=${!url.trim()} onClick=${() => { A.addLink(cardId, url.trim(), name.trim()); close(); }}>Anexar link</button></div>`;
}
export function FieldsManager({ boardId }) {
  useStore();
  const [novo, setNovo] = useState(null);
  const fields = fieldsOf(boardId);
  const TIPOS = { text: 'Texto', number: 'Número', date: 'Data', checkbox: 'Caixa de seleção', list: 'Lista de opções' };
  if (novo) {
    const save = () => {
      if (!novo.name.trim()) return;
      const options = novo.type === 'list' ? novo.opts.split('\n').map(s => s.trim()).filter(Boolean).map((t, i) => ({ id: (novo.old || [])[i]?.id || A.uid().slice(0, 10), text: t })) : [];
      if (novo.id) A.updateField(novo.id, { name: novo.name.trim(), on_front: novo.on_front, options });
      else A.createField(boardId, { name: novo.name.trim(), type: novo.type, options });
      setNovo(null);
    };
    return html`<div>
      <label class="rot">Nome do campo</label><input class="in" value=${novo.name} autofocus onInput=${e => setNovo({ ...novo, name: e.target.value })} />
      <label class="rot">Tipo</label><select class="in" value=${novo.type} disabled=${!!novo.id} onChange=${e => setNovo({ ...novo, type: e.target.value })}>${Object.entries(TIPOS).map(([k, t]) => html`<option value=${k}>${t}</option>`)}</select>
      ${novo.type === 'list' ? html`<label class="rot">Opções (uma por linha)</label><textarea class="in" rows="4" value=${novo.opts} onInput=${e => setNovo({ ...novo, opts: e.target.value })}></textarea>` : null}
      <label class="op" style="margin-top:8px"><input type="checkbox" checked=${novo.on_front} onChange=${e => setNovo({ ...novo, on_front: e.target.checked })} /> Mostrar na frente do cartão</label>
      <div class="linha-h" style="margin-top:12px"><button class="bt bt-pri" onClick=${save}>Salvar</button><button class="bt" onClick=${() => setNovo(null)}>Voltar</button></div></div>`;
  }
  return html`<div>
    ${fields.length ? fields.map(f => html`<div class="linha-h" key=${f.id} style="padding:6px 0;border-bottom:1px solid var(--linha)"><span class="cresce"><b style="color:var(--marinho)">${f.name}</b> <span class="leg">${TIPOS[f.type]}</span></span>
      <button class="ib" title="Editar" onClick=${() => setNovo({ id: f.id, name: f.name, type: f.type, on_front: f.on_front !== false, opts: (f.options || []).map(o => o.text).join('\n'), old: f.options })}><${Icon} n="edit" s=${14} /></button>
      <button class="ib" title="Excluir" onClick=${async () => { if (await confirmBox(`Excluir o campo "${f.name}"?`, { ok: 'Excluir', danger: true, detail: 'Os valores preenchidos nos cartões somem.' })) A.deleteField(f.id); }}><${Icon} n="trash" s=${14} /></button></div>`)
      : html`<p class="leg">Campos extras para todos os cartões deste projeto: valor, cliente, prioridade, link do repositório...</p>`}
    <button class="bt bt-bloco" style="margin-top:10px" onClick=${() => setNovo({ name: '', type: 'text', on_front: true, opts: '' })}><${Icon} n="plus" s=${14} />Novo campo</button></div>`;
}

// menu rapido da frente do cartao (lapis ou botao direito)
export function CardMenu({ cardId, close }) {
  const card = T.cards.get(cardId); if (!card) return null;
  const sub = (C, title, w) => () => { const a = anchorAgain(); openPop(a, ({ close }) => html`<${C} cardId=${cardId} close=${close} />`, { title, w }); };
  return html`<div class="menu">
    <button onClick=${() => { close(); openCard(cardId); }}><${Icon} n="board" s=${15} />Abrir cartão</button>
    <button onClick=${sub(LabelsPop, 'Etiquetas')}><${Icon} n="tag" s=${15} />Editar etiquetas</button>
    <button onClick=${sub(MembersPop, 'Membros')}><${Icon} n="user" s=${15} />Alterar membros</button>
    <button onClick=${sub(DatesPop, 'Datas', 320)}><${Icon} n="clock" s=${15} />Editar datas</button>
    <button onClick=${sub(CoverPop, 'Capa')}><${Icon} n="image" s=${15} />Alterar capa</button>
    <button onClick=${sub(MovePop, 'Mover cartão')}><${Icon} n="move" s=${15} />Mover</button>
    <button onClick=${sub(CopyPop, 'Copiar cartão')}><${Icon} n="copy" s=${15} />Copiar</button>
    <button onClick=${() => { A.toggleCardMember(cardId, A.me()); close(); }}><${Icon} n="mine" s=${15} />${(card.members || []).includes(A.me()) ? 'Sair do cartão' : 'Entrar no cartão'}</button>
    <div class="sep"></div>
    <button class="perigo" onClick=${() => { A.updateCard(cardId, { closed: true }); close(); toast('Cartão arquivado'); }}><${Icon} n="archive" s=${15} />Arquivar</button>
  </div>`;
}
