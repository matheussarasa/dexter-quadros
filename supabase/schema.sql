-- Dexter Quadros: esquema do banco (Supabase / Postgres)
-- Rodar inteiro no SQL Editor do projeto (ou pela API de gerenciamento). Pode rodar de novo: e idempotente.
-- Ids sao texto gerado no navegador (crypto.randomUUID) ou o id original do Trello na importacao.
-- Toda tabela tem updated_at (hora do cliente) e upd_by (sessao que gravou), usados para ignorar eco antigo do tempo real.

create table if not exists profiles (
  id text primary key,              -- 'matheus', 'vinicius', 'gregor', 'lucas'
  name text not null,               -- nome curto
  full_name text,
  role text not null,               -- 'Socio Gestor', 'Socio', 'Desenvolvedor'
  area text default '',             -- o que fica com essa pessoa (quem faz o que)
  color text default '#302D7D',
  initials text,
  pos float8 default 0,
  trello_id text,
  updated_at timestamptz default now(), upd_by text
);

create table if not exists boards (
  id text primary key,
  name text not null,
  description text default '',
  color text default 'azul',        -- chave da paleta de projetos (ver js/ui.js BOARD_COLORS)
  pos float8 default 0,
  closed boolean default false,     -- arquivado
  owner text,                       -- perfil responsavel pelo projeto
  starred_by text[] default '{}',
  watchers text[] default '{}',
  prefs jsonb default '{}',         -- { cardAging:bool, showCovers:bool, cardNumbers:bool }
  is_template boolean default false,
  next_number int default 1,        -- numero curto do proximo cartao (#12)
  trello_url text,
  created_by text, created_at timestamptz default now(),
  updated_at timestamptz default now(), upd_by text
);

create table if not exists lists (
  id text primary key,
  board_id text not null references boards(id) on delete cascade,
  name text not null,
  pos float8 default 0,
  closed boolean default false,
  color text,                       -- chave de LABEL_COLORS ou null
  wip int,                          -- limite de cartoes (null = sem limite)
  is_done boolean,                  -- lista de concluidos (null = decide pelo nome: Feito, Concluido...)
  created_at timestamptz default now(),
  updated_at timestamptz default now(), upd_by text
);

create table if not exists cards (
  id text primary key,
  board_id text not null references boards(id) on delete cascade,
  list_id text not null,
  title text not null,
  description text default '',
  pos float8 default 0,
  closed boolean default false,     -- arquivado
  number int,                       -- numero curto no quadro
  start_at timestamptz,
  due_at timestamptz,
  due_done boolean default false,
  due_reminder int,                 -- minutos antes da entrega (null = sem lembrete)
  done_at timestamptz,             -- quando foi concluido (entrega marcada ou entrou na lista de concluidos)
  done_by text,                    -- quem concluiu
  labels text[] default '{}',       -- ids de labels
  members text[] default '{}',      -- ids de profiles
  watchers text[] default '{}',
  cover jsonb,                      -- { color:'azul' } ou { attachment_id:'...' } + { size:'normal'|'full' }
  fields jsonb default '{}',        -- { <custom_field_id>: valor }
  is_template boolean default false,
  created_by text, created_at timestamptz default now(),
  updated_at timestamptz default now(), upd_by text
);
create index if not exists cards_board on cards(board_id);

create table if not exists labels (
  id text primary key,
  board_id text not null references boards(id) on delete cascade,
  name text default '',
  color text,                       -- chave de LABEL_COLORS
  pos float8 default 0,
  updated_at timestamptz default now(), upd_by text
);

create table if not exists checklists (
  id text primary key,
  board_id text not null references boards(id) on delete cascade,
  card_id text not null references cards(id) on delete cascade,
  title text not null,
  pos float8 default 0,
  hide_done boolean default false,
  updated_at timestamptz default now(), upd_by text
);

create table if not exists check_items (
  id text primary key,
  board_id text not null references boards(id) on delete cascade,
  card_id text not null references cards(id) on delete cascade,
  checklist_id text not null references checklists(id) on delete cascade,
  text text not null,
  done boolean default false,
  pos float8 default 0,
  member text,                      -- responsavel pelo item
  due_at timestamptz,
  updated_at timestamptz default now(), upd_by text
);

create table if not exists comments (
  id text primary key,
  board_id text not null references boards(id) on delete cascade,
  card_id text not null references cards(id) on delete cascade,
  author text,
  text text not null,
  reactions jsonb default '{}',     -- { "👍": ["matheus","lucas"] }
  created_at timestamptz default now(),
  edited_at timestamptz,
  updated_at timestamptz default now(), upd_by text
);

create table if not exists attachments (
  id text primary key,
  board_id text not null references boards(id) on delete cascade,
  card_id text not null references cards(id) on delete cascade,
  name text,
  url text not null,
  mime text,
  size bigint,
  path text,                        -- caminho no storage (null = link externo)
  created_by text, created_at timestamptz default now(),
  updated_at timestamptz default now(), upd_by text
);

create table if not exists custom_fields (
  id text primary key,
  board_id text not null references boards(id) on delete cascade,
  name text not null,
  type text not null,               -- 'text' | 'number' | 'date' | 'checkbox' | 'list'
  options jsonb default '[]',       -- [{id,text,color}] para 'list'
  pos float8 default 0,
  on_front boolean default true,
  updated_at timestamptz default now(), upd_by text
);

create table if not exists activity (
  id text primary key,
  board_id text,
  card_id text,
  actor text,
  type text not null,               -- ver js/actions.js (ACT)
  data jsonb default '{}',
  created_at timestamptz default now(),
  updated_at timestamptz default now(), upd_by text
);
create index if not exists activity_board on activity(board_id, created_at desc);

create table if not exists automations (
  id text primary key,
  board_id text not null references boards(id) on delete cascade,
  kind text not null,               -- 'rule' | 'card_button' | 'board_button' | 'schedule' | 'due'
  name text default '',
  enabled boolean default true,
  trigger jsonb default '{}',
  actions jsonb default '[]',
  state jsonb default '{}',         -- controle de execucao (ultima rodada, cartoes ja tratados)
  pos float8 default 0,
  last_run timestamptz,
  created_by text, created_at timestamptz default now(),
  updated_at timestamptz default now(), upd_by text
);

-- Colunas acrescentadas depois da primeira versao (rodar de novo e seguro)
alter table cards add column if not exists done_by text;
alter table lists add column if not exists is_done boolean;

-- Acesso: quem tem o link mexe em tudo (pedido do Matheus). RLS ligado com politica aberta para o papel anon.
do $$
declare t text;
begin
  foreach t in array array['profiles','boards','lists','cards','labels','checklists','check_items','comments','attachments','custom_fields','activity','automations'] loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists aberto on %I', t);
    execute format('create policy aberto on %I for all to anon, authenticated using (true) with check (true)', t);
    execute format('alter table %I replica identity full', t);
    begin
      execute format('alter publication supabase_realtime add table %I', t);
    exception when duplicate_object then null; when undefined_object then null;
    end;
  end loop;
end $$;

-- Arquivos anexados (bucket publico 'anexos')
insert into storage.buckets (id, name, public) values ('anexos','anexos', true) on conflict (id) do nothing;
drop policy if exists anexos_ler on storage.objects;
drop policy if exists anexos_gravar on storage.objects;
drop policy if exists anexos_apagar on storage.objects;
create policy anexos_ler on storage.objects for select to anon, authenticated using (bucket_id = 'anexos');
create policy anexos_gravar on storage.objects for insert to anon, authenticated with check (bucket_id = 'anexos');
create policy anexos_apagar on storage.objects for delete to anon, authenticated using (bucket_id = 'anexos');

-- Perfis iniciais
insert into profiles (id, name, full_name, role, area, color, initials, pos, trello_id) values
 ('matheus','Matheus',null,'Sócio Gestor','Gestão, produto, ideia e vibecoding','#302D7D','MS',1,null),
 ('vinicius','Vinícius',null,'Sócio','Comercial e decisões de sócio','#0D1F45','VS',2,null),
 ('gregor','Gregor',null,'Sócio','Comercial e decisões de sócio','#4B5A75','GF',3,null),
 ('lucas','Lucas',null,'Desenvolvedor','Desenvolvimento e manutenção dos sistemas','#4DC1EE','LS',4,null)
on conflict (id) do nothing;
