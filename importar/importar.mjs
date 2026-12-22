// Importador de quadros de outro organizador (export em JSON) para o Dexter Quadros.
//   node importar/importar.mjs --local                   grava web/dados-locais.json (semente do modo local)
//   node importar/importar.mjs --supabase                envia para o Supabase (SUPABASE_URL e SUPABASE_KEY no .env da raiz)
//   opcional: --arquivo <caminho>  (padrao importar/export-completo.json)
// Aceita {shortLink: quadro} (varios quadros) ou um quadro unico (tem .lists e .cards).

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { quadroParaLinhas } from '../web/js/importador.js';
import { DEFAULT_PROFILES as BASE_PROFILES } from '../web/js/consts.js';
import { readFileSync, existsSync } from 'node:fs';
// O nome completo de cada perfil (que liga a pessoa ao historico importado) fica em importar/perfis-locais.json (fora do git, o repositorio e publico)
const LOCAIS = new URL('./perfis-locais.json', import.meta.url);
const extra = existsSync(LOCAIS) ? JSON.parse(readFileSync(LOCAIS, 'utf8')) : {};
const DEFAULT_PROFILES = BASE_PROFILES.map(p => ({ ...p, ...(extra[p.id] || {}) }));

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TABELAS = ['profiles', 'boards', 'lists', 'labels', 'custom_fields', 'cards', 'checklists', 'check_items', 'comments', 'attachments', 'activity'];
const LOTE = 200;

const args = process.argv.slice(2);
const flag = n => args.includes(n);
const valor = n => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : undefined; };

if (!flag('--local') && !flag('--supabase')) {
  console.log('Uso: node importar/importar.mjs --local | --supabase  [--arquivo caminho.json]');
  process.exit(1);
}

// le o export
function resolverArquivo() {
  const a = valor('--arquivo');
  if (!a) return path.join(RAIZ, 'importar', 'export-completo.json');
  if (fs.existsSync(a)) return path.resolve(a);
  const r = path.join(RAIZ, a);
  return r;
}
const arquivo = resolverArquivo();
if (!fs.existsSync(arquivo)) { console.error('Arquivo nao encontrado: ' + arquivo); process.exit(1); }
const bruto = JSON.parse(fs.readFileSync(arquivo, 'utf8'));
const quadros = (bruto && Array.isArray(bruto.lists) && Array.isArray(bruto.cards)) ? [bruto] : Object.values(bruto);
if (!quadros.length || !quadros.every(q => q && Array.isArray(q.lists) && Array.isArray(q.cards))) {
  console.error('Formato nao reconhecido: esperava um quadro exportado em JSON ou {shortLink: quadro}.');
  process.exit(1);
}

// converte tudo e junta as tabelas (sem id repetido: o ultimo vence)
const tabelas = Object.fromEntries(TABELAS.map(t => [t, []]));
tabelas.profiles = DEFAULT_PROFILES.map(p => ({ ...p }));
quadros.forEach((q, i) => {
  const rows = quadroParaLinhas(q, { profiles: DEFAULT_PROFILES, actor: 'matheus', pos: 1024 * (i + 1) });
  for (const t of Object.keys(rows)) tabelas[t].push(...rows[t]);
});
let repetidos = 0;
for (const t of TABELAS) {
  const mapa = new Map();
  for (const r of tabelas[t]) { if (mapa.has(r.id)) repetidos++; mapa.set(r.id, r); }
  tabelas[t] = [...mapa.values()];
}
if (repetidos) console.log(`Aviso: ${repetidos} linha(s) com id repetido, ficou a ultima.`);

function resumo() {
  for (const t of TABELAS) console.log(String(tabelas[t].length).padStart(6) + '  ' + t);
}

if (flag('--local')) {
  const destino = path.join(RAIZ, 'web', 'dados-locais.json');
  const saida = { ...tabelas, profiles: DEFAULT_PROFILES, automations: [] };
  fs.writeFileSync(destino, JSON.stringify(saida));
  console.log(`Gravado ${destino} (${quadros.length} quadro(s))`);
  resumo();
}

if (flag('--supabase')) {
  // .env na raiz: CHAVE=valor por linha (a chave nao e impressa em lugar nenhum)
  const env = { ...process.env };
  const envPath = path.join(RAIZ, '.env');
  if (fs.existsSync(envPath)) {
    for (const linha of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
      const m = linha.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
      if (!m || linha.trim().startsWith('#')) continue;
      env[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
    }
  }
  const url = (env.SUPABASE_URL || '').replace(/\/+$/, '');
  const chave = env.SUPABASE_KEY || '';
  if (!url || !chave) { console.error('Faltam SUPABASE_URL e SUPABASE_KEY no .env da raiz do projeto.'); process.exit(1); }

  // perfis tambem levam updated_at/upd_by, como as demais tabelas
  const agora = new Date().toISOString();
  tabelas.profiles = DEFAULT_PROFILES.map(p => ({ ...p, updated_at: agora, upd_by: 'import' }));

  const contagem = {};
  for (const t of TABELAS) {
    const linhas = tabelas[t];
    contagem[t] = 0;
    for (let i = 0; i < linhas.length; i += LOTE) {
      const lote = linhas.slice(i, i + LOTE);
      const r = await fetch(`${url}/rest/v1/${t}?on_conflict=id`, {
        method: 'POST',
        headers: {
          apikey: chave, Authorization: `Bearer ${chave}`, 'Content-Type': 'application/json',
          Prefer: 'resolution=merge-duplicates,return=minimal',
        },
        body: JSON.stringify(lote),
      });
      if (!r.ok) {
        console.error(`Erro em ${t} (lote ${i / LOTE + 1}): HTTP ${r.status}\n${await r.text()}`);
        process.exit(1);
      }
      contagem[t] += lote.length;
    }
    console.log(String(contagem[t]).padStart(6) + '  ' + t);
  }
  console.log('Importacao concluida.');
}
