// Pecas de interface compartilhadas: html (htm+preact), icones, avatar, popover, confirmacao, aviso,
// markdown, datas e navegacao. Nao altera dados (isso e actions.js).
import { h, html, render, useState, useEffect, useRef, useMemo, useCallback, useLayoutEffect } from '../vendor/preact-htm.js';
import { ICONS } from './icons.js';
import { T, profile, profiles, useStore } from './store.js';
import { labelStyle, textOn, BOARD_COLORS } from './consts.js';

export { h, html, render, useState, useEffect, useRef, useMemo, useCallback, useLayoutEffect };

// ---------- estado da interface (popover, confirmacao, avisos) ----------
const uiSubs = new Set();
export const UI = { pop: null, confirm: null, toasts: [], prompt: null };
export function uiBump() { uiSubs.forEach(f => f()); }
export function useUI() {
  const [, set] = useState(0);
  useEffect(() => { const f = () => set(x => x + 1); uiSubs.add(f); return () => uiSubs.delete(f); }, []);
  return UI;
}

// ---------- icone ----------
export function Icon({ n, s = 16, cls = '' }) {
  return html`<svg class=${'ic ' + cls} width=${s} height=${s} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" dangerouslySetInnerHTML=${{ __html: ICONS[n] || '' }}></svg>`;
}

// ---------- avatar ----------
export function Avatar({ id, p, size = 28, title = true, ring = false }) {
  p = p || profile(id);
  if (!p) return null;
  const bg = p.color || '#302D7D';
  return html`<span class=${'av' + (ring ? ' av-ring' : '')} title=${title ? `${p.name} (${p.role})` : null}
    style=${`width:${size}px;height:${size}px;font-size:${Math.round(size * 0.38)}px;background:${bg};color:${textOn(bg)}`}>${p.initials || p.name.slice(0, 2).toUpperCase()}</span>`;
}
export function Avatars({ ids = [], size = 26, max = 5 }) {
  const list = ids.filter(id => profile(id));
  return html`<span class="avs">${list.slice(0, max).map(id => html`<${Avatar} key=${id} id=${id} size=${size} />`)}${list.length > max ? html`<span class="av av-mais" style=${`width:${size}px;height:${size}px`}>+${list.length - max}</span>` : null}</span>`;
}

export function LabelPill({ l, compact = false }) {
  if (!l) return null;
  return html`<span class=${'etq' + (compact ? ' etq-c' : '')} style=${labelStyle(l.color)} title=${l.name || ''}>${compact ? '' : l.name || ' '}</span>`;
}
export const boardColor = b => BOARD_COLORS[b?.color] || BOARD_COLORS.azul;

// ---------- popover ancorado ----------
// openPop(evento ou elemento, (fechar) => conteudo, {title, w})
export function openPop(anchor, content, opts = {}) {
  const el = anchor && anchor.currentTarget ? anchor.currentTarget : anchor;
  const r = el && el.getBoundingClientRect ? el.getBoundingClientRect() : { left: innerWidth / 2 - 150, bottom: 120, top: 100, right: innerWidth / 2 + 150 };
  UI.pop = { r, content, opts, key: Math.random() };
  uiBump();
}
export function closePop() { if (UI.pop) { UI.pop = null; uiBump(); } }
export function PopLayer() {
  useUI(); useStore();
  const ref = useRef();
  const p = UI.pop;
  const [pos, setPos] = useState(null);
  useLayoutEffect(() => {
    if (!p || !ref.current) return;
    const w = ref.current.offsetWidth, hgt = ref.current.offsetHeight;
    let left = Math.min(p.r.left, innerWidth - w - 8); left = Math.max(8, left);
    let top = p.r.bottom + 6;
    if (top + hgt > innerHeight - 8) top = Math.max(8, Math.min(p.r.top - hgt - 6, innerHeight - hgt - 8));
    setPos({ left, top });
  }, [p && p.key]);
  useEffect(() => {
    if (!p) return;
    const down = e => { if (ref.current && !ref.current.contains(e.target) && !e.target.closest('.pop-keep')) closePop(); };
    const key = e => { if (e.key === 'Escape') { e.stopPropagation(); closePop(); } };
    setTimeout(() => document.addEventListener('mousedown', down), 0);
    document.addEventListener('keydown', key, true);
    return () => { document.removeEventListener('mousedown', down); document.removeEventListener('keydown', key, true); };
  }, [p && p.key]);
  if (!p) return null;
  return html`<div class="pop" ref=${ref} key=${p.key} style=${`width:${p.opts.w || 304}px;${pos ? `left:${pos.left}px;top:${pos.top}px` : 'left:-9999px;top:0'}`}>
    ${p.opts.title ? html`<div class="pop-h"><span>${p.opts.title}</span><button class="ib" onClick=${closePop} title="Fechar"><${Icon} n="x" /></button></div>` : null}
    <div class="pop-b">${typeof p.content === 'function' ? h(p.content, { close: closePop }) : p.content}</div>
  </div>`;
}

// ---------- confirmacao e pergunta (nunca window.confirm) ----------
export function confirmBox(msg, { ok = 'Confirmar', danger = false, detail = '' } = {}) {
  return new Promise(res => { UI.confirm = { msg, ok, danger, detail, res }; uiBump(); });
}
export function promptBox(msg, value = '', { ok = 'Salvar', multiline = false } = {}) {
  return new Promise(res => { UI.prompt = { msg, value, ok, multiline, res }; uiBump(); });
}
export function DialogLayer() {
  useUI();
  const c = UI.confirm, p = UI.prompt;
  const [v, setV] = useState('');
  useEffect(() => { if (p) setV(p.value || ''); }, [p]);
  const done = (which, val) => { const x = UI[which]; UI[which] = null; uiBump(); x.res(val); };
  if (c) return html`<div class="veu" onMouseDown=${e => e.target === e.currentTarget && done('confirm', false)}>
    <div class="dlg" onKeyDown=${e => { if (e.key === 'Escape') done('confirm', false); }}>
      <p class="dlg-t">${c.msg}</p>${c.detail ? html`<p class="dlg-d">${c.detail}</p>` : null}
      <div class="dlg-a"><button class="bt" onClick=${() => done('confirm', false)}>Cancelar</button>
      <button class=${'bt ' + (c.danger ? 'bt-perigo' : 'bt-pri')} autofocus onClick=${() => done('confirm', true)}>${c.ok}</button></div></div></div>`;
  if (p) return html`<div class="veu" onMouseDown=${e => e.target === e.currentTarget && done('prompt', null)}>
    <form class="dlg" onSubmit=${e => { e.preventDefault(); done('prompt', v.trim()); }} onKeyDown=${e => { if (e.key === 'Escape') done('prompt', null); }}>
      <p class="dlg-t">${p.msg}</p>
      ${p.multiline ? html`<textarea class="in" rows="4" value=${v} onInput=${e => setV(e.target.value)} autofocus></textarea>` : html`<input class="in" value=${v} onInput=${e => setV(e.target.value)} autofocus />`}
      <div class="dlg-a"><button type="button" class="bt" onClick=${() => done('prompt', null)}>Cancelar</button><button class="bt bt-pri">${p.ok}</button></div></form></div>`;
  return null;
}

// ---------- avisos ----------
export function toast(msg, kind = 'ok', ms = 3200) {
  const t = { id: Math.random(), msg, kind };
  UI.toasts = [...UI.toasts, t]; uiBump();
  setTimeout(() => { UI.toasts = UI.toasts.filter(x => x !== t); uiBump(); }, ms);
}
export function ToastLayer() {
  useUI();
  return html`<div class="toasts">${UI.toasts.map(t => html`<div key=${t.id} class=${'toast toast-' + t.kind}>${t.msg}</div>`)}</div>`;
}

// ---------- navegacao (hash) ----------
export function go(path) { if (location.hash !== '#' + path) location.hash = path; }
export function parseRoute() {
  const raw = location.hash.replace(/^#/, '') || '/';
  const [path, qs] = raw.split('?');
  const parts = path.split('/').filter(Boolean);
  return { parts, q: new URLSearchParams(qs || ''), raw };
}
export function useRoute() {
  const [r, set] = useState(parseRoute());
  useEffect(() => { const f = () => set(parseRoute()); addEventListener('hashchange', f); return () => removeEventListener('hashchange', f); }, []);
  return r;
}
export const openCard = id => go('/c/' + id);
export const openBoard = (id, view) => go('/b/' + id + (view ? '/' + view : ''));

// ---------- datas ----------
const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
export const MESES_LONGOS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
export const DIAS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
export function fmtDate(iso, { time = true, year = 'auto' } = {}) {
  if (!iso) return '';
  const d = new Date(iso);
  const y = year === 'auto' ? d.getFullYear() !== new Date().getFullYear() : year;
  let s = `${d.getDate()} ${MESES[d.getMonth()]}${y ? ' ' + d.getFullYear() : ''}`;
  if (time && (d.getHours() || d.getMinutes())) s += `, ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  return s;
}
export function ago(iso) {
  if (!iso) return '';
  const s = (Date.now() - new Date(iso)) / 1000;
  if (s < 60) return 'agora';
  if (s < 3600) return `há ${Math.floor(s / 60)} min`;
  if (s < 86400) return `há ${Math.floor(s / 3600)} h`;
  if (s < 86400 * 7) { const d = Math.floor(s / 86400); return d === 1 ? 'ontem' : `há ${d} dias`; }
  return fmtDate(iso, { time: false });
}
// 'feito' | 'atrasado' | 'hoje' | 'breve' (48h) | 'futuro' | null
export function dueState(card) {
  if (!card.due_at) return null;
  if (card.due_done) return 'feito';
  const ms = new Date(card.due_at) - Date.now();
  if (ms < 0) return 'atrasado';
  const d = new Date(card.due_at), n = new Date();
  if (d.toDateString() === n.toDateString()) return 'hoje';
  if (ms < 48 * 3600e3) return 'breve';
  return 'futuro';
}
export const DUE_TXT = { feito: 'Concluído', atrasado: 'Atrasado', hoje: 'Vence hoje', breve: 'Vence em breve', futuro: '' };
// <input type=datetime-local> <-> ISO
export function toLocalInput(iso, withTime = true) {
  if (!iso) return '';
  const d = new Date(iso); const p = n => String(n).padStart(2, '0');
  const day = `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  return withTime ? `${day}T${p(d.getHours())}:${p(d.getMinutes())}` : day;
}
export function fromLocalInput(v) { if (!v) return null; const d = new Date(v.length === 10 ? v + 'T09:00' : v); return isNaN(d) ? null : d.toISOString(); }
export const sameDay = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

// ---------- markdown simples e seguro ----------
const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
function inline(s) {
  s = esc(s);
  s = s.replace(/`([^`]+)`/g, '<code>$1</code>');
  s = s.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
  s = s.replace(/(^|[\s(])(https?:\/\/[^\s<)]+)/g, '$1<a href="$2" target="_blank" rel="noopener">$2</a>');
  s = s.replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>').replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<i>$2</i>').replace(/~~([^~]+)~~/g, '<s>$1</s>');
  s = s.replace(/(^|\s)@([\wÀ-ÿ]+)/g, (m, a, n) => {
    const nn = n.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
    const p = profiles().find(p => p.id === nn || p.name.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase() === nn);
    return p ? `${a}<span class="mencao">@${esc(p.name)}</span>` : m;
  });
  return s;
}
export function md(text) {
  const lines = String(text || '').replace(/\r/g, '').split('\n');
  let out = '', list = null, code = false, buf = [];
  const closeList = () => { if (list) { out += `</${list}>`; list = null; } };
  for (const ln of lines) {
    if (/^```/.test(ln)) { if (code) { out += `<pre><code>${esc(buf.join('\n'))}</code></pre>`; buf = []; code = false; } else { closeList(); code = true; } continue; }
    if (code) { buf.push(ln); continue; }
    let m;
    if ((m = ln.match(/^(#{1,4})\s+(.*)/))) { closeList(); const n = Math.min(6, m[1].length + 2); out += `<h${n}>${inline(m[2])}</h${n}>`; }
    else if ((m = ln.match(/^\s*[-*]\s+\[( |x|X)\]\s+(.*)/))) { if (list !== 'ul') { closeList(); out += '<ul class="md-chk">'; list = 'ul'; } out += `<li><span class=${m[1] === ' ' ? '"cx"' : '"cx on"'}></span>${inline(m[2])}</li>`; }
    else if ((m = ln.match(/^\s*[-*•]\s+(.*)/))) { if (list !== 'ul') { closeList(); out += '<ul>'; list = 'ul'; } out += `<li>${inline(m[1])}</li>`; }
    else if ((m = ln.match(/^\s*\d+[.)]\s+(.*)/))) { if (list !== 'ol') { closeList(); out += '<ol>'; list = 'ol'; } out += `<li>${inline(m[1])}</li>`; }
    else if ((m = ln.match(/^>\s?(.*)/))) { closeList(); out += `<blockquote>${inline(m[1])}</blockquote>`; }
    else if (/^\s*(---|\*\*\*)\s*$/.test(ln)) { closeList(); out += '<hr>'; }
    else if (!ln.trim()) { closeList(); out += ''; }
    else { closeList(); out += `<p>${inline(ln)}</p>`; }
  }
  if (code) out += `<pre><code>${esc(buf.join('\n'))}</code></pre>`;
  closeList();
  return out;
}
export function Md({ text, cls = '' }) {
  return html`<div class=${'md ' + cls} dangerouslySetInnerHTML=${{ __html: md(text) }}></div>`;
}

// ---------- edicao no lugar ----------
export function InlineEdit({ value, onSave, cls = '', multiline = false, placeholder = '', autoFocus = false }) {
  const [ed, setEd] = useState(autoFocus);
  const [v, setV] = useState(value || '');
  const ref = useRef();
  useEffect(() => { if (!ed) setV(value || ''); }, [value, ed]);
  useEffect(() => { if (ed && ref.current) { ref.current.focus(); ref.current.select && ref.current.select(); autosize(ref.current); } }, [ed]);
  const save = () => { setEd(false); const t = v.trim(); if (t && t !== value) onSave(t); else setV(value || ''); };
  if (!ed) return html`<div class=${'ie ' + cls} tabIndex="0" onClick=${() => setEd(true)} onKeyDown=${e => e.key === 'Enter' && setEd(true)}>${value || html`<span class="ph">${placeholder}</span>`}</div>`;
  return html`<textarea ref=${ref} class=${'ie-in ' + cls} rows="1" value=${v} placeholder=${placeholder}
    onInput=${e => { setV(e.target.value); autosize(e.target); }} onBlur=${save}
    onKeyDown=${e => { if (e.key === 'Enter' && !(multiline && e.shiftKey)) { e.preventDefault(); save(); } if (e.key === 'Escape') { e.stopPropagation(); setV(value || ''); setEd(false); } }}></textarea>`;
}
export function autosize(el) { if (!el) return; el.style.height = 'auto'; el.style.height = el.scrollHeight + 'px'; }

// ---------- utilidades ----------
export const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
export const normTxt = s => (s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
export function download(name, content, type = 'application/json') {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([content], { type }));
  a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => a.remove(), 100);
}
export function fmtBytes(n) { if (!n) return ''; const u = ['B', 'KB', 'MB', 'GB']; let i = 0; while (n >= 1024 && i < 3) { n /= 1024; i++; } return n.toFixed(i ? 1 : 0) + ' ' + u[i]; }
