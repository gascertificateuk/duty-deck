/* Postgres connection and schema. Any Postgres works: Neon (Vercel Storage),
   Supabase, or a local server. The schema is created on first use, so a new
   database needs no manual setup. */
import postgres from 'postgres';
import { SAMPLE_SOURCE } from './tariff.js';
import { loadBundledTariff } from './official-tariff.js';

let client = null;
let ready = null;

export function dbUrl() {
  return process.env.DATABASE_URL || process.env.POSTGRES_URL || process.env.POSTGRES_PRISMA_URL || '';
}

export function sql() {
  if (client) return client;
  const url = dbUrl();
  if (!url) {
    const e = new Error('DATABASE_URL is not set');
    e.code = 'no_database';
    throw e;
  }
  const local = /@(localhost|127\.0\.0\.1)[:/]/.test(url) || url.includes('host=/');
  client = postgres(url, {
    max: Number(process.env.DB_POOL_MAX || 3),
    idle_timeout: 20,
    connect_timeout: 15,
    prepare: false, // works behind PgBouncer / Supabase pooler / Neon pooler
    ssl: local || /sslmode=disable/.test(url) ? false : 'require',
    onnotice: () => {},
    transform: { undefined: null }
  });
  return client;
}

export const SCHEMA_VERSION = 3;

const SCHEMA = `
create extension if not exists pgcrypto;

create table if not exists dd_meta (key text primary key, value text not null);

create table if not exists companies (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  address text not null default '',
  bin text not null default '',
  irc text not null default '',
  phone text not null default '',
  email text not null default '',
  logo text not null default '',
  settings jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists users (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id) on delete cascade,
  name text not null,
  email text not null,
  mobile text not null default '',
  role text not null check (role in ('owner','staff')),
  status text not null default 'active' check (status in ('active','invited')),
  password_hash text,
  token_version int not null default 0,
  invite_hash text,
  invite_expires timestamptz,
  reset_hash text,
  reset_expires timestamptz,
  last_active timestamptz,
  created_at timestamptz not null default now()
);
create unique index if not exists users_email_key on users (lower(email));
create index if not exists users_company_idx on users (company_id);

create table if not exists login_attempts (
  key text primary key,
  count int not null default 0,
  window_start timestamptz not null default now()
);

create table if not exists tariff_versions (
  id uuid primary key default gen_random_uuid(),
  label text not null,
  fiscal_year text not null default '',
  official boolean not null default false,
  active boolean not null default false,
  source text not null default '',
  line_count int not null default 0,
  imported_by text not null default '',
  created_at timestamptz not null default now()
);
create unique index if not exists tariff_one_active on tariff_versions (active) where active;

create table if not exists tariff_lines (
  version_id uuid not null references tariff_versions(id) on delete cascade,
  code text not null,
  heading text not null default '',
  desc_en text not null default '',
  desc_bn text not null default '',
  unit text not null default '',
  cd numeric,
  sd numeric,
  rd numeric,
  vat numeric,
  ait numeric,
  at numeric,
  prev jsonb,
  primary key (version_id, code)
);

-- version 2: a rate that is not known is null, not 0
alter table tariff_lines alter column cd drop not null, alter column cd drop default, alter column sd drop not null, alter column sd drop default,
  alter column rd drop not null, alter column rd drop default, alter column vat drop not null, alter column vat drop default,
  alter column ait drop not null, alter column ait drop default, alter column at drop not null, alter column at drop default;

-- duty rates a company typed in itself, per HS code
create table if not exists company_rates (
  company_id uuid not null references companies(id) on delete cascade,
  code text not null,
  rates jsonb not null,
  updated_by uuid references users(id) on delete set null,
  updated_at timestamptz not null default now(),
  primary key (company_id, code)
);

create table if not exists hs_searches (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id) on delete cascade,
  user_id uuid references users(id) on delete set null,
  query jsonb not null,
  thumb text not null default '',
  result jsonb not null,
  top_code text not null default '',
  top_conf int not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists hs_searches_company_idx on hs_searches (company_id, created_at desc);

create table if not exists saved_products (
  company_id uuid not null references companies(id) on delete cascade,
  code text not null,
  name text not null default '',
  img text not null default '',
  created_by uuid references users(id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (company_id, code)
);

create table if not exists costings (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id) on delete cascade,
  name text not null,
  rows jsonb not null default '[]'::jsonb,
  item_count int not null default 0,
  total_landed numeric not null default 0,
  total_duty numeric not null default 0,
  created_by uuid references users(id) on delete set null,
  updated_by uuid references users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
-- version 3: LC, C&F, transport and other costs belong to the sheet; null = still on the rows
alter table costings add column if not exists costs jsonb;
create index if not exists costings_company_idx on costings (company_id, updated_at desc);

create table if not exists invoices (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id) on delete cascade,
  costing_id uuid references costings(id) on delete set null,
  type text not null check (type in ('PI','CI')),
  no text not null,
  buyer text not null default '',
  total numeric not null default 0,
  currency text not null default 'BDT',
  data jsonb not null,
  created_by uuid references users(id) on delete set null,
  updated_by uuid references users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists invoices_no_key on invoices (company_id, lower(no));
create index if not exists invoices_company_idx on invoices (company_id, updated_at desc);
`;

async function currentVersion(db) {
  const [{ t }] = await db`select to_regclass('dd_meta') is not null as t`;
  if (!t) return 0;
  const r = await db`select value from dd_meta where key = 'schema_version'`;
  return r.length ? Number(r[0].value) : 0;
}

export async function migrate(db = sql()) {
  if (await currentVersion(db) >= SCHEMA_VERSION) return;
  await db.begin(async tx => {
    // one instance at a time, so parallel cold starts don't race on CREATE
    await tx`select pg_advisory_xact_lock(726202601)`;
    if (await currentVersion(tx) >= SCHEMA_VERSION) return;
    await tx.unsafe(SCHEMA);
    // version 1 loaded made-up sample rates: never show those as a tariff again
    await tx`update tariff_versions set active = false where active and source = ${SAMPLE_SOURCE}`;
    await tx`insert into dd_meta (key, value) values ('schema_version', ${String(SCHEMA_VERSION)})
             on conflict (key) do update set value = excluded.value`;
  });
}

/* Run the schema once per warm function instance. */
export function ensureDb() {
  if (!ready) {
    ready = migrate().then(() => (process.env.BUNDLED_TARIFF === 'off' ? false : loadBundledTariff(sql()))).catch(e => { ready = null; throw e; });
  }
  return ready;
}

export async function closeDb() {
  if (client) { const c = client; client = null; ready = null; await c.end({ timeout: 5 }); }
}
