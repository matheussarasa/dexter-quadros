// Camada de dados. Dois modos com a mesma interface:
//  - 'supabase': banco na nuvem + tempo real (config.js com supabaseUrl e supabaseKey)
//  - 'local': localStorage do navegador + BroadcastChannel entre abas (para testar sem internet)
// Interface: loadAll() -> {tabela: linhas[]}, upsert(t, linhas), update(t, id, patch), remove(t, ids),
//            subscribe(cb({table,type,row,old}), onStatus(s)), upload(file, path) -> url, removeFile(path)
import { DEFAULT_PROFILES } from './consts.js';

export const TABLES = ['profiles', 'boards', 'lists', 'cards', 'labels', 'checklists', 'check_items', 'comments', 'attachments', 'custom_fields', 'activity', 'automations'];
export const SESSION = Math.random().toString(36).slice(2, 10);
const ACTIVITY_LIMIT = 1500;

export async function openDB(cfg) {
  if (cfg && cfg.supabaseUrl && cfg.supabaseKey && window.supabase) return supa(cfg);
  return local();
}

function supa(cfg) {
  const client = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseKey, {
    auth: { persistSession: false },
    realtime: { params: { eventsPerSecond: 30 } },
  });
  const chk = ({ error }) => { if (error) throw new Error(error.message || String(error)); };
  return {
    mode: 'supabase', client,
    async loadAll() {
      const out = {};
      await Promise.all(TABLES.map(async t => {
        let rows = [], from = 0;
        const page = 1000;
        for (;;) {
          let q = client.from(t).select('*');
          if (t === 'activity') q = q.order('created_at', { ascending: false }).range(0, ACTIVITY_LIMIT - 1);
          else q = q.range(from, from + page - 1);
          const r = await q; chk(r);
          rows = rows.concat(r.data);
          if (t === 'activity' || r.data.length < page) break;
          from += page;
        }
        out[t] = rows;
      }));
      return out;
    },
    async upsert(t, rows) { chk(await client.from(t).upsert(rows)); },
    async update(t, id, patch) { chk(await client.from(t).update(patch).eq('id', id)); },
    async remove(t, ids) { chk(await client.from(t).delete().in('id', [].concat(ids))); },
    subscribe(cb, onStatus) {
      const ch = client.channel('dq-tudo');
      ch.on('postgres_changes', { event: '*', schema: 'public' }, p => cb({ table: p.table, type: p.eventType, row: p.new, old: p.old }));
      ch.subscribe(s => onStatus && onStatus(s === 'SUBSCRIBED' ? 'online' : s === 'CLOSED' || s === 'CHANNEL_ERROR' || s === 'TIMED_OUT' ? 'offline' : 'conectando'));
      return () => client.removeChannel(ch);
    },
    async upload(file, path) {
      chk(await client.storage.from('anexos').upload(path, file, { upsert: false, contentType: file.type || 'application/octet-stream' }));
      return client.storage.from('anexos').getPublicUrl(path).data.publicUrl;
    },
    async removeFile(path) { await client.storage.from('anexos').remove([path]); },
  };
}

// ---------- modo local ----------
const CHILDREN = {
  boards: [['lists', 'board_id'], ['cards', 'board_id'], ['labels', 'board_id'], ['checklists', 'board_id'], ['check_items', 'board_id'], ['comments', 'board_id'], ['attachments', 'board_id'], ['custom_fields', 'board_id'], ['automations', 'board_id']],
  cards: [['checklists', 'card_id'], ['check_items', 'card_id'], ['comments', 'card_id'], ['attachments', 'card_id']],
  checklists: [['check_items', 'checklist_id']],
};
export function cascadeIds(get, table, id) {
  // devolve [[tabela, id], ...] dos filhos que caem junto (mesma regra do "on delete cascade" do banco)
  const out = [];
  for (const [t, col] of CHILDREN[table] || []) for (const r of get(t)) if (r[col] === id) out.push([t, r.id]);
  return out;
}

function local() {
  const KEY = 'dq-local-db-v1';
  let data = null;
  const bc = 'BroadcastChannel' in window ? new BroadcastChannel('dq-local') : null;
  let listener = null;
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(data)); } catch (e) { console.warn('localStorage cheio', e); } };
  const find = (t, id) => data[t].findIndex(r => r.id === id);
  const emit = ev => { if (bc) bc.postMessage(ev); };
  const applyEv = ev => {
    const arr = data[ev.table];
    if (ev.type === 'DELETE') { const i = find(ev.table, ev.old.id); if (i >= 0) arr.splice(i, 1); }
    else { const i = find(ev.table, ev.row.id); if (i >= 0) arr[i] = ev.row; else arr.push(ev.row); }
  };
  if (bc) bc.onmessage = e => { if (!data) return; applyEv(e.data); listener && listener(e.data); };
  return {
    mode: 'local',
    async loadAll() {
      try { data = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { data = null; }
      if (!data) {
        try { const r = await fetch(new URL('../dados-locais.json', import.meta.url), { cache: 'no-store' }); data = r.ok ? await r.json() : {}; } catch { data = {}; }
      }
      for (const t of TABLES) data[t] = data[t] || [];
      if (!data.profiles.length) data.profiles = DEFAULT_PROFILES.map(p => ({ ...p }));
      save();
      return JSON.parse(JSON.stringify(data));
    },
    async upsert(t, rows) {
      for (const r of [].concat(rows)) {
        const i = find(t, r.id);
        const row = i >= 0 ? { ...data[t][i], ...r } : { ...r };
        if (i >= 0) data[t][i] = row; else data[t].push(row);
        emit({ table: t, type: i >= 0 ? 'UPDATE' : 'INSERT', row });
      }
      save();
    },
    async update(t, id, patch) {
      const i = find(t, id); if (i < 0) return;
      data[t][i] = { ...data[t][i], ...patch };
      emit({ table: t, type: 'UPDATE', row: data[t][i] });
      save();
    },
    async remove(t, ids) {
      for (const id of [].concat(ids)) {
        for (const [ct, cid] of cascadeIds(x => data[x], t, id)) {
          const j = find(ct, cid); if (j >= 0) { data[ct].splice(j, 1); emit({ table: ct, type: 'DELETE', old: { id: cid } }); }
        }
        const i = find(t, id);
        if (i >= 0) { data[t].splice(i, 1); emit({ table: t, type: 'DELETE', old: { id } }); }
      }
      save();
    },
    subscribe(cb, onStatus) { listener = cb; onStatus && onStatus('local'); return () => { listener = null; }; },
    async upload(file) {
      // modo local: guarda como data URL (so para teste; arquivos grandes estouram o localStorage)
      return await new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.onerror = rej; fr.readAsDataURL(file); });
    },
    async removeFile() {},
  };
}
