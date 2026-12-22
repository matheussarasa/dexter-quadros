// Casca do Dexter Quadros: entrada (perfil), menu lateral com os projetos, barra de cima (busca, criar,
// notificacoes), rotas e paginas gerais (Inicio, Meus cartoes, Equipe, Agenda e Tabela gerais, Arquivados).
import { html, h, render, useState, useEffect, useRef, useUI, uiBump, Icon, Avatar, Avatars, LabelPill, InlineEdit, PopLayer, DialogLayer, ToastLayer, openPop, closePop, confirmBox, promptBox, toast, useRoute, go, openCard, openBoard, fmtDate, ago, dueState, DUE_TXT, boardColor, normTxt, plural } from './ui.js';
import { openDB } from './db.js';
import { T, useStore, loadInto, applyRemote, profiles, profile, boardsAll, boardsOpen, listsOf, liveCards, cardsOfBoard, activityOfBoard, checkProgress } from './store.js';
import * as A from './actions.js';
import { BOARD_COLORS, ROLES } from './consts.js';
import { BoardPage, LazyView, CardFront } from './board.js';
import { CardModal, ActivityItem } from './card.js';
import { FilterPanel, getFilter, filterActive, filterCount, clearFilter } from './filters.js';

// ?local na URL = modo local (teste sem mexer no banco)
const cfg = new URLSearchParams(location.search).has('local') ? {} : (window.DQ_CONFIG || {});
let dbMode = 'local';
let conn = 'conectando';

// ---------- inicio ----------
async function boot() {
  const root = document.getElementById('app');
  try {
    const db = await openDB(cfg);
    dbMode = db.mode;
    A.setDB(db); A.setToast(toast);
    loadInto(await db.loadAll());
    let wasOffline = false;
    db.subscribe(applyRemote, async s => {
      conn = s; uiBump();
      if (s === 'offline') wasOffline = true;
      if (s === 'online' && wasOffline) { wasOffline = false; try { loadInto(await db.loadAll()); } catch (e) { console.warn(e); } }
    });
    // ao voltar para a aba depois de muito tempo, recarrega tudo (pega o que se perdeu com a conexao dormindo)
    let hidden = 0;
    document.addEventListener('visibilitychange', async () => {
      if (document.hidden) hidden = Date.now();
      else if (hidden && Date.now() - hidden > 5 * 60e3 && db.mode === 'supabase') { try { loadInto(await db.loadAll()); } catch (e) { console.warn(e); } }
    });
    // garantia: a cada 3 min, com a aba visivel e nada pendente, relê tudo (pega evento de tempo real perdido)
    if (db.mode === 'supabase') setInterval(async () => {
      if (document.hidden || A.saving.count || document.querySelector('.arrastando,.sortable-fallback')) return;
      try { loadInto(await db.loadAll()); } catch (e) { console.warn('ressincronizar', e); }
    }, 180e3);
    import('./automation.js').then(m => m.initAutomation && m.initAutomation()).catch(e => console.warn('automação indisponível', e));
    render(html`<${App} />`, root);
  } catch (e) {
    console.error(e);
    root.innerHTML = `<div class="entrada"><h1>Não consegui abrir os quadros</h1><p>${String(e.message || e).replace(/</g, '&lt;')}</p><button class="bt" onclick="location.reload()">Tentar de novo</button></div>`;
  }
}

function App() {
  useStore(); useUI();
  const route = useRoute();
  const me = A.me();
  if (!me || !profile(me)) return html`<${Entrada} />`;
  return html`<${Shell} route=${route} />`;
}

// ---------- quem e voce ----------
function Entrada() {
  return html`<div class="entrada">
    <img class="logo" src="img/DexterTech_logo_negativa.svg" alt="Dexter Tech" />
    <div class="rotulo-c">Dexter Quadros</div>
    <h1>Quem está <em>entrando</em>?</h1>
    <div class="perfis">${profiles().map(p => html`<button class="perfil-bt" key=${p.id} onClick=${() => { A.setMe(p.id); toast('Olá, ' + p.name); }}>
      <${Avatar} p=${p} size=${72} title=${false} /><b>${p.name}</b><span>${p.role}</span></button>`)}</div>
    <p class="leg" style="max-width:520px;text-align:center">Quem tem o link mexe em tudo. O perfil escolhido assina cartões, comentários e o histórico e fica salvo neste navegador.</p>
  </div>`;
}

// ---------- casca ----------
function Shell({ route }) {
  const [sideOpen, setSideOpen] = useState(localStorage.getItem('dq-side') !== '0');
  const [mob, setMob] = useState(false);
  const { parts } = route;
  let page, boardId = null, cardId = null, view = null;
  if (parts[0] === 'c' && parts[1]) {
    cardId = parts[1];
    const c = T.cards.get(cardId);
    boardId = c ? c.board_id : null;
    view = boardId ? localStorage.getItem('dq-visao-' + boardId) || 'quadro' : null;
  } else if (parts[0] === 'b' && parts[1]) { boardId = parts[1]; view = parts[2] || localStorage.getItem('dq-visao-' + boardId) || 'quadro'; }
  // cartao aberto a partir de Entregas fica por cima dela: ao fechar, a pagina volta com os mesmos filtros
  const origem = useRef(null);
  if (parts[0] === 'entregas') origem.current = route.raw; else if (!cardId) origem.current = null;
  const deEntregas = cardId ? origem.current : null;
  if (deEntregas) boardId = null;
  const board = boardId ? T.boards.get(boardId) : null;
  if (deEntregas) page = html`<${LazyView} key=${deEntregas} name="entregas" board=${null} />`;
  else if (board) page = html`<${BoardPage} key=${board.id} board=${board} view=${view} />`;
  else if (boardId) page = html`<div class="vazio">Projeto não encontrado. <a href="#/">Voltar ao início</a></div>`;
  else if (parts[0] === 'meus') page = html`<${Mine} key=${route.q.get('p') || ''} inicial=${route.q.get('p')} />`;
  else if (parts[0] === 'equipe') page = html`<${Team} />`;
  else if (parts[0] === 'agenda') page = html`<${Geral} view="agenda" titulo="Agenda geral" n="04" />`;
  else if (parts[0] === 'tabela') page = html`<${Geral} view="tabela" titulo="Tabela geral" n="05" />`;
  else if (parts[0] === 'arquivo') page = html`<${Arquivo} />`;
  else if (parts[0] === 'entregas') page = html`<${LazyView} key=${route.raw} name="entregas" board=${null} />`;
  else page = html`<${Home} />`;
  useEffect(() => {
    const k = e => {
      if ((e.key === 'k' && (e.ctrlKey || e.metaKey)) || (e.key === '/' && !e.target.closest('input,textarea,select'))) { e.preventDefault(); document.getElementById('busca-in')?.focus(); }
      if (e.key === '?' && !e.target.closest('input,textarea,select')) openPop(null, Atalhos, { title: 'Atalhos do teclado', w: 380 });
    };
    addEventListener('keydown', k); return () => removeEventListener('keydown', k);
  }, []);
  useEffect(() => setMob(false), [route.raw]);
  const toggleSide = () => { localStorage.setItem('dq-side', sideOpen ? '0' : '1'); setSideOpen(!sideOpen); };
  return html`<div class=${'app' + (sideOpen ? '' : ' side-fechada') + (mob ? ' side-aberta-m' : '')}>
    ${sideOpen || mob ? html`<${Sidebar} route=${route} boardId=${boardId} onClose=${mob ? () => setMob(false) : toggleSide} />` : html`<div style="position:relative;background:var(--marinho)"><button class="side-abrir" title="Abrir menu" onClick=${toggleSide}><${Icon} n="right" s=${14} /></button></div>`}
    <div class="main">
      <${Topbar} onMenu=${() => setMob(!mob)} />
      <div class="conteudo" style=${board ? 'display:flex;flex-direction:column;overflow:hidden' : ''}>${page}</div>
    </div>
    ${cardId ? html`<${CardModal} key=${cardId} cardId=${cardId} onClose=${() => go(deEntregas ? deEntregas : boardId ? '/b/' + boardId + '/' + (view || 'quadro') : '/')} />` : null}
    <${PopLayer} /><${DialogLayer} /><${ToastLayer} />
  </div>`;
}

function Sidebar({ route, boardId, onClose }) {
  useStore();
  const me = A.me();
  const boards = boardsOpen();
  const fav = boards.filter(b => (b.starred_by || []).includes(me));
  const p0 = route.parts[0] || '';
  const item = (path, icon, label, active) => html`<a class=${'side-item' + (active ? ' ativo' : '')} href=${'#' + path}><${Icon} n=${icon} s=${17} /><span class="nome">${label}</span></a>`;
  const bItem = b => {
    const st = (b.starred_by || []).includes(me);
    return html`<a key=${b.id} class=${'side-item' + (b.id === boardId ? ' ativo' : '')} href=${'#/b/' + b.id}>
      <span class="qd" style=${`background:${boardColor(b)}`}></span><span class="nome">${b.name}</span>${b.prefs?.prioridade ? html`<span class="prio-mini" title="Prioridade total">P</span>` : null}
      <button class=${'ib estrela' + (st ? ' on' : '')} style="width:24px;height:24px" title=${st ? 'Tirar dos favoritos' : 'Favoritar'} onClick=${e => { e.preventDefault(); e.stopPropagation(); A.toggleStar(b.id); }}><${Icon} n="star" s=${14} /></button></a>`;
  };
  return html`<aside class="side">
    <div class="side-topo"><a href="#/"><img src="img/DexterTech_logo_negativa.svg" alt="Dexter Tech" /></a><button class="ib" title="Recolher menu" onClick=${onClose}><${Icon} n="left" /></button></div>
    <div class="side-rol">
      ${item('/', 'home', 'Início', !p0)}
      ${item('/meus', 'mine', 'Meus cartões', p0 === 'meus')}
      ${item('/equipe', 'users', 'Equipe: quem faz o quê', p0 === 'equipe')}
      ${item('/entregas', 'dash', 'Entregas', p0 === 'entregas')}
      ${item('/agenda', 'calendar', 'Agenda geral', p0 === 'agenda')}
      ${item('/tabela', 'table', 'Tabela geral', p0 === 'tabela')}
      ${fav.length ? html`<div class="side-sec"><span>Favoritos</span></div>${fav.map(bItem)}` : null}
      <div class="side-sec"><span>Projetos</span><button class="ib" style="width:24px;height:24px" title="Novo projeto" onClick=${e => openPop(e, NovoProjeto, { title: 'Novo projeto', w: 340 })}><${Icon} n="plus" s=${15} /></button></div>
      ${boards.map(bItem)}
      <button class="side-item" onClick=${e => openPop(e, NovoProjeto, { title: 'Novo projeto', w: 340 })}><${Icon} n="plus" s=${17} /><span class="nome">Novo projeto</span></button>
    </div>
    <div class="side-pe">${item('/arquivo', 'archive', 'Arquivados', p0 === 'arquivo')}</div>
  </aside>`;
}

function Topbar({ onMenu }) {
  useStore(); useUI();
  const [sv, setSv] = useState(A.saving.count);
  useEffect(() => A.onSaving(s => setSv(s.count)), []);
  const me = profile(A.me());
  const nots = notifications();
  const seen = localStorage.getItem('dq-visto-' + A.me()) || '';
  const novas = nots.filter(n => n.at > seen).length;
  const st = A.saving.error ? 'offline' : sv ? 'salvando' : dbMode === 'local' ? '' : conn;
  const stTxt = A.saving.error ? A.saving.error : sv ? 'Salvando...' : dbMode === 'local' ? 'Modo local (só neste navegador)' : conn === 'online' ? 'Tempo real' : conn === 'offline' ? 'Sem conexão' : 'Conectando...';
  return html`<header class="top">
    <button class="ib menu-mob" title="Menu" onClick=${onMenu} style="display:none"><${Icon} n="menu" /></button>
    <a class="assin" href="#/"><img src="img/DexterTech_simbolo_principal.svg" alt="" />Dexter<i>Quadros</i></a>
    <${Busca} />
    <button class="bt bt-pri" onClick=${e => openPop(e, Criar, { title: 'Criar', w: 320 })}><${Icon} n="plus" />Criar</button>
    <span class=${'estado ' + st} title=${stTxt}><i></i><span>${stTxt}</span></span>
    <button class="ib sino" title="Notificações" onClick=${e => { localStorage.setItem('dq-visto-' + A.me(), new Date().toISOString()); openPop(e, () => html`<${Notificacoes} itens=${nots} seen=${seen} />`, { title: 'Notificações', w: 400 }); uiBump(); }}>
      <${Icon} n="bell" s=${19} />${novas ? html`<b>${novas > 99 ? '99+' : novas}</b>` : null}</button>
    <button class="ib" style="width:auto;padding:0 2px" title=${me.name + ' (' + me.role + ')'} onClick=${e => openPop(e, MenuPerfil, { w: 280 })}><${Avatar} p=${me} size=${32} title=${false} /></button>
  </header>`;
}

function MenuPerfil({ close }) {
  const me = profile(A.me());
  return html`<div>
    <div class="linha-h" style="padding:6px 4px 12px;border-bottom:1px solid var(--linha);margin-bottom:6px"><${Avatar} p=${me} size=${40} /><div><b style="color:var(--marinho)">${me.full_name || me.name}</b><div class="leg">${me.role}</div></div></div>
    <div class="menu">
      <button onClick=${() => { close(); go('/meus'); }}><${Icon} n="mine" s=${15} />Meus cartões</button>
      <button onClick=${() => { close(); go('/equipe'); }}><${Icon} n="users" s=${15} />Equipe e funções</button>
      <button onClick=${() => { close(); openPop(null, Atalhos, { title: 'Atalhos do teclado', w: 380 }); }}><${Icon} n="info" s=${15} />Atalhos do teclado</button>
      <div class="sep"></div>
      <button onClick=${() => { close(); A.setMe(null); }}><${Icon} n="logout" s=${15} />Trocar de perfil</button>
    </div></div>`;
}

function Atalhos() {
  const l = [['Ctrl+K ou /', 'Buscar'], ['F', 'Abrir o filtro do projeto'], ['Q', 'Só os meus cartões (liga e desliga)'], ['X', 'Limpar o filtro'], ['Esc', 'Fechar cartão, menu ou janela'], ['Enter', 'Salvar título, criar cartão'], ['Shift+Enter', 'Nova linha no título'], ['Ctrl+Enter', 'Salvar descrição e comentário'], ['Botão direito no cartão', 'Menu rápido'], ['?', 'Esta lista']];
  return html`<div>${l.map(([k, t]) => html`<div class="linha-h" style="padding:5px 0;border-bottom:1px solid var(--linha)"><kbd style="min-width:140px;font:500 12px/1 var(--fonte);color:var(--azul)">${k}</kbd><span>${t}</span></div>`)}</div>`;
}

// ---------- busca ----------
function Busca() {
  useStore();
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const ref = useRef();
  const res = q.trim().length >= 2 ? search(q) : null;
  useEffect(() => { const f = e => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); }; document.addEventListener('mousedown', f); return () => document.removeEventListener('mousedown', f); }, []);
  return html`<div class="busca" ref=${ref}>
    <${Icon} n="search" s=${16} />
    <input id="busca-in" class="in" placeholder="Buscar cartões e projetos" value=${q} onInput=${e => { setQ(e.target.value); setOpen(true); }} onFocus=${() => setOpen(true)}
      onKeyDown=${e => { if (e.key === 'Escape') { setOpen(false); e.target.blur(); } if (e.key === 'Enter' && res && res.cards[0]) { openCard(res.cards[0].id); setOpen(false); e.target.blur(); } }} />
    <kbd>Ctrl K</kbd>
    ${open && res ? html`<div class="pop res-busca" style="position:absolute;left:0;right:0;top:40px;max-height:70vh;padding:6px">
      ${res.boards.length ? html`<h4>Projetos</h4>${res.boards.map(b => html`<div class="lin-cartao" key=${b.id} onClick=${() => { go('/b/' + b.id); setOpen(false); }}><span class="qd" style=${`background:${boardColor(b)}`}></span><span class="t">${b.name}</span></div>`)}` : null}
      <h4>Cartões</h4>
      ${res.cards.length ? res.cards.slice(0, 40).map(c => { const b = T.boards.get(c.board_id); return html`<div class="lin-cartao" key=${c.id} onClick=${() => { openCard(c.id); setOpen(false); document.activeElement?.blur(); }}>
        <span class="qd" style=${`background:${boardColor(b)}`}></span><span class="t">${c.title}</span><span class="onde">${b?.name} · ${T.lists.get(c.list_id)?.name}${c.closed ? ' · arquivado' : ''}</span></div>`; }) : html`<p class="vazio" style="padding:12px">Nada encontrado.</p>`}
    </div>` : null}
  </div>`;
}
function search(q) {
  const words = normTxt(q).split(/\s+/).filter(Boolean);
  const hit = s => { const t = normTxt(s); return words.every(w => t.includes(w)); };
  const boards = boardsAll().filter(b => hit(b.name));
  const comBy = new Map();
  for (const c of T.comments.values()) comBy.set(c.card_id, (comBy.get(c.card_id) || '') + ' ' + c.text);
  const cards = [...T.cards.values()].filter(c => { const b = T.boards.get(c.board_id); return b && hit([c.title, c.description, comBy.get(c.id), '#' + c.number].join(' ')); })
    .sort((a, b) => (a.closed - b.closed) || (normTxt(a.title).includes(words[0]) ? -1 : 1));
  return { boards, cards };
}

// ---------- notificacoes ----------
function notifications() {
  const me = A.me();
  const out = [];
  const myCards = new Set([...T.cards.values()].filter(c => (c.members || []).includes(me) || (c.watchers || []).includes(me)).map(c => c.id));
  const myBoards = new Set(boardsAll().filter(b => (b.watchers || []).includes(me)).map(b => b.id));
  for (const a of T.activity.values()) {
    if (a.actor === me || !T.boards.has(a.board_id)) continue;
    const ment = (a.data?.mentions || []).includes(me);
    const added = a.type === 'card.member_add' && a.data?.member === me;
    if (ment || added || (a.card_id && myCards.has(a.card_id)) || myBoards.has(a.board_id)) out.push({ at: a.created_at, a, ment, added });
  }
  // lembretes de entrega
  const now = Date.now();
  for (const c of T.cards.values()) {
    if (c.closed || c.due_done || !c.due_at || c.due_reminder == null || c.due_reminder < 0) continue;
    if (!(c.members || []).includes(me) && !(c.watchers || []).includes(me)) continue;
    const due = new Date(c.due_at).getTime(), at = due - c.due_reminder * 60e3;
    if (at <= now && now - due < 7 * 864e5) out.push({ at: new Date(at).toISOString(), lembrete: c });
  }
  return out.sort((x, y) => y.at.localeCompare(x.at)).slice(0, 80);
}
function Notificacoes({ itens, seen }) {
  if (!itens.length) return html`<p class="vazio">Nada por aqui. Você recebe aviso quando alguém te chama com @, te põe num cartão ou mexe em cartão que você segue.</p>`;
  return html`<div>${itens.map((n, i) => html`<div key=${i} style=${n.at > seen ? 'background:var(--ciano-claro);border-radius:8px;padding:0 6px' : 'padding:0 6px'}>
    ${n.lembrete ? html`<div class="ativ" style="cursor:pointer" onClick=${() => openCard(n.lembrete.id)}><span class="av" style="width:28px;height:28px;background:var(--amarelo);color:var(--marinho)"><${Icon} n="clock" s=${15} /></span>
      <div class="cresce"><div><b>Lembrete:</b> ${n.lembrete.title} vence ${fmtDate(n.lembrete.due_at)}</div><div class="quando">${T.boards.get(n.lembrete.board_id)?.name}</div></div></div>`
    : html`<div>${n.ment ? html`<span class="leg" style="margin-left:38px">Mencionou você</span>` : null}<${ActivityItem} a=${n.a} showCard /></div>`}</div>`)}</div>`;
}

// ---------- criar ----------
function Criar({ close }) {
  const [pg, setPg] = useState('');
  if (pg === 'cartao') return html`<${NovoCartao} close=${close} />`;
  if (pg === 'projeto') return html`<${NovoProjeto} close=${close} />`;
  return html`<div class="menu">
    <button onClick=${() => setPg('cartao')}><${Icon} n="board" s=${16} /><span><b>Cartão</b><div class="leg">Em qualquer projeto e lista</div></span></button>
    <button onClick=${() => setPg('projeto')}><${Icon} n="plus" s=${16} /><span><b>Projeto</b><div class="leg">Em branco, cópia de um projeto ou importado de outro organizador</div></span></button>
  </div>`;
}
function NovoCartao({ close }) {
  const r = location.hash.match(/#\/b\/([^/]+)/);
  const [bid, setBid] = useState((r && r[1]) || boardsOpen()[0]?.id);
  const lists = listsOf(bid);
  const [lid, setLid] = useState(lists[0]?.id);
  const [t, setT] = useState('');
  useEffect(() => { if (!lists.find(l => l.id === lid)) setLid(lists[0]?.id); }, [bid]);
  const ok = () => { if (!t.trim() || !lid) return; const c = A.createCard(lid, t.trim(), { members: [A.me()] }); close(); openCard(c.id); };
  return html`<div>
    <label class="rot">Título</label><input class="in" value=${t} autofocus onInput=${e => setT(e.target.value)} onKeyDown=${e => e.key === 'Enter' && ok()} />
    <label class="rot">Projeto</label><select class="in" value=${bid} onChange=${e => setBid(e.target.value)}>${boardsOpen().map(b => html`<option value=${b.id}>${b.name}</option>`)}</select>
    <label class="rot">Lista</label><select class="in" value=${lid} onChange=${e => setLid(e.target.value)}>${lists.map(l => html`<option value=${l.id}>${l.name}</option>`)}</select>
    <button class="bt bt-pri" style="margin-top:12px" onClick=${ok}>Criar cartão</button></div>`;
}
export function NovoProjeto({ close }) {
  const [name, setName] = useState('');
  const [color, setColor] = useState('azul');
  const [modo, setModo] = useState('branco');
  const [from, setFrom] = useState(boardsAll()[0]?.id || '');
  const [busy, setBusy] = useState(false);
  const templates = boardsAll().filter(b => b.is_template);
  const create = () => {
    if (!name.trim()) return;
    let b;
    if (modo === 'copia') b = A.copyBoard(from, { name: name.trim(), keepCards: false });
    else b = A.createBoard({ name: name.trim(), color });
    if (modo === 'copia') A.updateBoard(b.id, { color, is_template: false });
    close(); go('/b/' + b.id);
  };
  const importar = async files => {
    setBusy(true);
    try {
      const { quadroParaLinhas } = await import('./importador.js');
      let n = 0;
      for (const f of files) {
        const json = JSON.parse(await f.text());
        const many = json.lists && json.cards ? [json] : Object.values(json);
        for (const tb of many) {
          if (T.boards.get(tb.id) && !(await confirmBox(`"${tb.name}" já foi importado. Importar de novo por cima?`, { ok: 'Importar por cima' }))) continue;
          const rows = quadroParaLinhas(tb, { profiles: profiles(), actor: A.me(), pos: Math.max(0, ...boardsAll().map(b => b.pos || 0)) + 65536 });
          for (const t of ['boards', 'lists', 'labels', 'custom_fields', 'cards', 'checklists', 'check_items', 'comments', 'attachments', 'activity']) if (rows[t] && rows[t].length) A.ins(t, rows[t]);
          n++;
        }
      }
      await A.flush();
      toast(n ? `${plural(n, 'quadro importado', 'quadros importados')}` : 'Nada importado');
      close();
    } catch (e) { toast('Não consegui ler o arquivo: ' + e.message, 'erro'); }
    setBusy(false);
  };
  return html`<div>
    <label class="rot">Nome do projeto</label><input class="in" value=${name} autofocus onInput=${e => setName(e.target.value)} onKeyDown=${e => e.key === 'Enter' && create()} />
    <label class="rot">Cor</label>
    <div class="cores">${Object.entries(BOARD_COLORS).map(([k, v]) => html`<button key=${k} title=${k} class=${color === k ? 'on' : ''} style=${`background:${v}`} onClick=${() => setColor(k)}></button>`)}</div>
    <label class="rot">Começar</label>
    <label class="op"><input type="radio" name="modo" checked=${modo === 'branco'} onChange=${() => setModo('branco')} /> Em branco (A fazer, Em andamento, Feito)</label>
    <label class="op"><input type="radio" name="modo" checked=${modo === 'copia'} onChange=${() => setModo('copia')} /> Com a estrutura de outro projeto${templates.length ? ' ou modelo' : ''}</label>
    ${modo === 'copia' ? html`<select class="in" value=${from} onChange=${e => setFrom(e.target.value)}>${boardsAll().map(b => html`<option value=${b.id}>${b.is_template ? 'Modelo: ' : ''}${b.name}</option>`)}</select>
      <p class="leg" style="margin:4px 0 0">Leva listas, etiquetas, campos e automações, sem os cartões.</p>` : null}
    <button class="bt bt-pri" style="margin-top:12px;width:100%" disabled=${!name.trim()} onClick=${create}>Criar projeto</button>
    <div class="rot" style="margin-top:18px">Importar de outro organizador</div>
    <p class="leg" style="margin:0 0 6px">No organizador que você usa hoje, exporte o quadro como JSON (fica no menu do quadro). Depois escolha o arquivo aqui.</p>
    <label class="bt bt-bloco" style=${busy ? 'opacity:.6' : ''}><${Icon} n="upload" s=${15} />${busy ? 'Importando...' : 'Escolher arquivo .json'}<input type="file" accept=".json,application/json" multiple style="display:none" disabled=${busy} onChange=${e => importar([...e.target.files])} /></label>
  </div>`;
}

// ---------- paginas gerais ----------
function Cab({ n, rot, titulo, children }) {
  return html`<div class="pag-cab"><div class="cresce"><div class="rotulo-n"><b>${n}</b>${rot}</div><h1>${titulo}</h1></div>${children}</div>`;
}
function stats(boardId) {
  const cards = liveCards(boardId);
  const done = cards.filter(c => c.due_done || /feito|conclu/i.test(T.lists.get(c.list_id)?.name || '')).length;
  const late = cards.filter(c => dueState(c) === 'atrasado').length;
  return { total: cards.length, done, late };
}
function Home() {
  useStore();
  const me = A.me(), p = profile(me);
  const boards = [...boardsOpen()].sort((a, b) => (b.prefs?.prioridade ? 1 : 0) - (a.prefs?.prioridade ? 1 : 0));
  const mine = boards.flatMap(b => liveCards(b.id)).filter(c => (c.members || []).includes(me) && !c.due_done);
  const urgent = mine.filter(c => c.due_at).sort((a, b) => a.due_at.localeCompare(b.due_at)).slice(0, 8);
  const recent = [...T.activity.values()].filter(a => T.boards.has(a.board_id)).sort((a, b) => (b.created_at || '').localeCompare(a.created_at || '')).slice(0, 14);
  const h = new Date().getHours();
  return html`<div class="pagina">
    <${Cab} n="01" rot="Início" titulo=${`${h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite'}, ${p.name}`}>
      <span class="leg">${plural(mine.length, 'cartão aberto', 'cartões abertos')} com você</span></${Cab}>
    <div class="grade-proj">
      ${boards.map(b => { const s = stats(b.id); const pct = s.total ? Math.round(s.done / s.total * 100) : 0; return html`<a class="proj" key=${b.id} href=${'#/b/' + b.id} style=${`--cor:${boardColor(b)}`}>
        ${b.prefs?.prioridade ? html`<span class="prio">Prioridade total</span>` : null}<div class="linha-h"><h3 class="cresce">${b.name}</h3>${b.owner ? html`<${Avatar} id=${b.owner} size=${24} />` : null}</div>
        <div class="barra"><i style=${`width:${pct}%`}></i></div>
        <div class="nums"><span><b>${s.total}</b> cartões</span><span><b>${pct}%</b> feito</span>${s.late ? html`<span style="color:var(--vermelho)"><b style="color:inherit">${s.late}</b> atrasados</span>` : null}</div></a>`; })}
      <button class="proj novo" onClick=${e => openPop(e, NovoProjeto, { title: 'Novo projeto', w: 340 })}><${Icon} n="plus" /> Novo projeto</button>
    </div>
    <div class="duas" style="margin-top:22px">
      <div class="caixa"><h2>Suas próximas entregas</h2>
        ${urgent.length ? urgent.map(c => html`<${LinhaCartao} key=${c.id} c=${c} />`) : html`<p class="leg">Nenhum cartão seu com data. Veja todos em <a href="#/meus">Meus cartões</a>.</p>`}</div>
      <div class="caixa"><h2>Movimento recente</h2>${recent.map(a => html`<${ActivityItem} key=${a.id} a=${a} showCard />`)}</div>
    </div>
  </div>`;
}
function LinhaCartao({ c, showBoard = true }) {
  const b = T.boards.get(c.board_id); const ds = dueState(c);
  return html`<div class="lin-cartao" onClick=${() => openCard(c.id)}>
    <span class="qd" style=${`background:${boardColor(b)}`}></span><span class="t">${c.title}</span>
    <span class="onde">${showBoard ? b?.name + ' · ' : ''}${T.lists.get(c.list_id)?.name}</span>
    ${c.due_at ? html`<span class=${'bdg bdg-data ' + (ds || '')} style="font-size:12px">${fmtDate(c.due_at, { time: false })}</span>` : null}
    <${Avatars} ids=${c.members || []} size=${22} max=${3} /></div>`;
}
function Mine({ inicial }) {
  useStore();
  const [who, setWho] = useState(inicial && profile(inicial) ? inicial : A.me());
  const [ver, setVer] = useState('entrega');
  const cards = boardsOpen().flatMap(b => liveCards(b.id)).filter(c => (c.members || []).includes(who));
  const groups = {};
  const key = c => {
    if (ver === 'projeto') return T.boards.get(c.board_id)?.name;
    const ds = dueState(c);
    return ds === 'feito' ? '5 Concluídos' : ds === 'atrasado' ? '1 Atrasados' : ds === 'hoje' || ds === 'breve' ? '2 Próximos dias' : ds === 'futuro' ? '3 Mais adiante' : '4 Sem data';
  };
  for (const c of cards) (groups[key(c)] = groups[key(c)] || []).push(c);
  const p = profile(who);
  return html`<div class="pagina">
    <${Cab} n="02" rot="Cartões" titulo=${who === A.me() ? 'Meus cartões' : 'Cartões de ' + p.name}>
      <select class="in in-p" value=${who} onChange=${e => setWho(e.target.value)}>${profiles().map(x => html`<option value=${x.id}>${x.name}</option>`)}</select>
      <div class="visoes"><button class=${ver === 'entrega' ? 'on' : ''} onClick=${() => setVer('entrega')}>Por entrega</button><button class=${ver === 'projeto' ? 'on' : ''} onClick=${() => setVer('projeto')}>Por projeto</button></div></${Cab}>
    ${!cards.length ? html`<p class="vazio">Nenhum cartão aberto com ${p.name}.</p>` : null}
    ${Object.keys(groups).sort().map(g => html`<div class="caixa" style="margin-bottom:14px" key=${g}><h2>${ver === 'entrega' ? g.slice(2) : g} <span class="leg">${groups[g].length}</span></h2>
      ${groups[g].sort((a, b) => (a.due_at || '9').localeCompare(b.due_at || '9')).map(c => html`<${LinhaCartao} key=${c.id} c=${c} showBoard=${ver !== 'projeto'} />`)}</div>`)}
  </div>`;
}
function Team() {
  useStore();
  const boards = boardsOpen();
  const all = boards.flatMap(b => liveCards(b.id));
  const week = Date.now() - 7 * 864e5;
  return html`<div class="pagina">
    <${Cab} n="03" rot="Equipe" titulo="Quem faz o quê" />
    <div class="grade-proj" style="grid-template-columns:repeat(auto-fill,minmax(260px,1fr))">
      ${profiles().map(p => {
        const mine = all.filter(c => (c.members || []).includes(p.id));
        const open = mine.filter(c => !c.due_done), late = mine.filter(c => dueState(c) === 'atrasado');
        const doneWeek = [...T.cards.values()].filter(c => (c.members || []).includes(p.id) && c.done_at && new Date(c.done_at) > week).length;
        const own = boards.filter(b => b.owner === p.id);
        return html`<div class="proj" key=${p.id} style=${`--cor:${p.color};cursor:default`}>
          <div class="linha-h"><${Avatar} p=${p} size=${44} /><div class="cresce"><h3>${p.full_name || p.name}</h3>
            ${A.isGestor() || p.id === A.me() ? html`<select class="in in-p" style="margin-top:4px" value=${p.role} onChange=${e => A.updateProfile(p.id, { role: e.target.value })}>${ROLES.map(r => html`<option value=${r}>${r}</option>`)}</select>` : html`<span class="leg">${p.role}</span>`}</div></div>
          <div><div class="rot" style="margin-top:4px">Responsabilidades</div><div style="color:var(--marinho)"><${InlineEdit} value=${p.area} placeholder="O que fica com esta pessoa" onSave=${v => A.updateProfile(p.id, { area: v })} /></div></div>
          <div class="nums"><span><b>${open.length}</b> abertos</span><span style=${late.length ? 'color:var(--vermelho)' : ''}><b style="color:inherit">${late.length}</b> atrasados</span><span><b>${doneWeek}</b> concluídos na semana</span></div>
          ${own.length ? html`<div class="leg">Responsável por: ${own.map(b => b.name).join(', ')}</div>` : null}
          <div class="linha-h"><a class="bt bt-sm" href=${'#/meus?p=' + p.id}>Cartões</a><a class="bt bt-sm" href=${'#/entregas?p=' + p.id}><${Icon} n="dash" s=${14} />Entregas</a></div>
        </div>`;
      })}
    </div>
    <div class="caixa" style="margin-top:20px;overflow:auto"><h2>Cartões abertos por projeto e pessoa</h2>
      <table class="matriz"><thead><tr><th>Projeto</th><th>Responsável</th>${profiles().map(p => html`<th key=${p.id}><${Avatar} p=${p} size=${26} /></th>`)}<th>Sem dono</th></tr></thead>
      <tbody>${boards.map(b => { const cs = liveCards(b.id).filter(c => !c.due_done); return html`<tr key=${b.id}>
        <td><a href=${'#/b/' + b.id} class="linha-h" style="text-decoration:none;color:var(--marinho);font-weight:500"><span class="qd" style=${`background:${boardColor(b)}`}></span>${b.name}</a></td>
        <td><select class="in in-p" value=${b.owner || ''} onChange=${e => A.updateBoard(b.id, { owner: e.target.value || null })}><option value="">Ninguém</option>${profiles().map(p => html`<option value=${p.id}>${p.name}</option>`)}</select></td>
        ${profiles().map(p => { const n = cs.filter(c => (c.members || []).includes(p.id)).length; return html`<td key=${p.id} class=${n ? 'tem' : ''}>${n || ''}</td>`; })}
        <td class=${cs.filter(c => !(c.members || []).length).length ? 'sem' : ''}>${cs.filter(c => !(c.members || []).length).length || ''}</td></tr>`; })}</tbody></table>
    </div>
  </div>`;
}
function Geral({ view, titulo, n }) {
  useUI();
  const f = getFilter(null);
  return html`<div style="display:flex;flex-direction:column;height:100%">
    <div class="bhead" style="--cor:var(--marinho)"><div class="titulo" style="padding:3px 6px">${titulo}</div><span class="leg">Todos os projetos abertos</span>
      <div class="dir"><button class=${'bt bt-q' + (filterActive(f) ? ' on' : '')} onClick=${e => openPop(e, () => html`<${FilterPanel} boardId=${null} />`, { title: 'Filtro', w: 330 })}><${Icon} n="filter" /> Filtro ${filterActive(f) ? html`<span class="cont-filtro">${filterCount(f)}</span>` : null}</button>
      ${filterActive(f) ? html`<button class="ib" onClick=${() => clearFilter(null)}><${Icon} n="x" /></button>` : null}</div></div>
    <${LazyView} name=${view} board=${null} />
  </div>`;
}
function Arquivo() {
  useStore();
  const closed = boardsAll().filter(b => b.closed);
  const tpl = boardsAll().filter(b => b.is_template && !b.closed);
  return html`<div class="pagina">
    <${Cab} n="06" rot="Arquivo" titulo="Projetos arquivados" />
    ${closed.length ? closed.map(b => html`<div class="caixa linha-h" style="margin-bottom:10px" key=${b.id}><span class="qd" style=${`background:${boardColor(b)}`}></span><span class="cresce" style="font-weight:500;color:var(--marinho)">${b.name}</span>
      <button class="bt bt-sm" onClick=${() => go('/b/' + b.id)}>Abrir</button><button class="bt bt-sm" onClick=${() => A.updateBoard(b.id, { closed: false })}>Restaurar</button>
      ${A.isGestor() ? html`<button class="bt bt-sm bt-q" style="color:var(--vermelho)" onClick=${async () => { if (await confirmBox(`Excluir "${b.name}" de vez?`, { ok: 'Excluir de vez', danger: true, detail: 'Não tem volta.' })) A.deleteBoard(b.id); }}>Excluir</button>` : null}</div>`)
      : html`<p class="vazio">Nenhum projeto arquivado.</p>`}
    ${tpl.length ? html`<h2 style="color:var(--marinho);margin-top:26px">Modelos de projeto</h2>${tpl.map(b => html`<div class="caixa linha-h" style="margin-bottom:10px" key=${b.id}><span class="cresce">${b.name}</span><button class="bt bt-sm" onClick=${() => go('/b/' + b.id)}>Abrir</button></div>`)}` : null}
  </div>`;
}

boot();
