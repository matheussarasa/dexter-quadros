// Preenche done_at e done_by (quando e quem concluiu) nos cartoes ja importados, pelo historico do export do Trello.
// So mexe em cartao que ainda esta sem done_by. Uso: node importar/preencher-conclusoes.mjs [--local] [--arquivo <json>]
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { trelloToRows } from '../web/js/trello-import.js';
import { DEFAULT_PROFILES as BASE } from '../web/js/consts.js';

const args = process.argv.slice(2);
const arq = args.includes('--arquivo') ? args[args.indexOf('--arquivo') + 1] : new URL('./trello-sem-sopro.json', import.meta.url);
const extraP = new URL('./perfis-locais.json', import.meta.url);
const extra = existsSync(extraP) ? JSON.parse(readFileSync(extraP, 'utf8')) : {};
const profiles = BASE.map(p => ({ ...p, ...(extra[p.id] || {}) }));
const exp = JSON.parse(readFileSync(arq, 'utf8'));
const quadros = exp.lists && exp.cards ? [exp] : Object.values(exp);
const alvo = new Map();
for (const tb of quadros) for (const c of trelloToRows(tb, { profiles }).cards) if (c.done_at) alvo.set(c.id, { done_at: c.done_at, done_by: c.done_by || null });
console.log('cartoes concluidos no export:', alvo.size);

if (args.includes('--local')) {
  const p = new URL('../web/dados-locais.json', import.meta.url);
  const d = JSON.parse(readFileSync(p, 'utf8')); let n = 0;
  for (const c of d.cards) { const v = alvo.get(c.id); if (v && !c.done_by) { Object.assign(c, v); n++; } }
  writeFileSync(p, JSON.stringify(d)); console.log('local atualizado:', n);
} else {
  const env = Object.fromEntries(readFileSync(new URL('../.env', import.meta.url), 'utf8').split(/\r?\n/).filter(Boolean).map(l => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]));
  const H = { apikey: env.SUPABASE_KEY, Authorization: 'Bearer ' + env.SUPABASE_KEY, 'Content-Type': 'application/json' };
  const atuais = await (await fetch(env.SUPABASE_URL + '/rest/v1/cards?select=id,done_at,done_by', { headers: H })).json();
  let n = 0;
  for (const c of atuais) {
    const v = alvo.get(c.id);
    if (!v || c.done_by) continue;
    const r = await fetch(env.SUPABASE_URL + '/rest/v1/cards?id=eq.' + c.id, { method: 'PATCH', headers: H, body: JSON.stringify({ done_at: c.done_at || v.done_at, done_by: v.done_by, updated_at: new Date().toISOString(), upd_by: 'import' }) });
    if (!r.ok) { console.log('erro', r.status, await r.text()); process.exit(1); }
    n++;
  }
  console.log('banco atualizado:', n);
}
