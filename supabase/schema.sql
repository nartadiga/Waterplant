-- =====================================================================
-- Ideal Clean v1.1.0 — Supabase schema (offline-first sync, multi-tenant)
-- Paste the whole file into Supabase → SQL Editor → Run. Safe to re-run.
-- Matches the app's sync layer (IdealClean.html, block icV110js).
--
-- Model
--   records         : one row per app object (collection + id), JSON data, LWW by updated_at
--   record_secrets  : owner-only part of a record (costs, purchase prices, formulas…)
--   ledger          : APPEND-ONLY stock deltas (materials.stock, packaging.stock, batches.sold)
--   audit_log       : APPEND-ONLY audit trail with role (owner / employee)
--   Every table carries workspace_id; RLS lets a user see only workspaces they belong to.
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------
-- 1. Workspaces & membership
-- ---------------------------------------------------------------------
create table if not exists public.workspaces (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (char_length(name) between 1 and 120),
  created_by  uuid not null default auth.uid() references auth.users(id) on delete restrict,
  created_at  timestamptz not null default now()
);

create table if not exists public.workspace_members (
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id      uuid not null references auth.users(id) on delete cascade,
  role         text not null check (role in ('owner','employee')),
  display_name text check (char_length(display_name) <= 80),
  created_at   timestamptz not null default now(),
  primary key (workspace_id, user_id)
);
create index if not exists workspace_members_user_idx on public.workspace_members(user_id);
-- v1.1.1: e-mail shown in the owner's member list (copied from auth.users at join time)
alter table public.workspace_members add column if not exists email text;

create table if not exists public.workspace_invites (
  code         text primary key default encode(gen_random_bytes(12),'hex'),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  role         text not null default 'employee' check (role in ('owner','employee')),
  created_by   uuid not null default auth.uid(),
  expires_at   timestamptz not null default now() + interval '7 days',
  used_by      uuid,
  used_at      timestamptz
);

-- Role helpers (SECURITY DEFINER so policies do not recurse into workspace_members RLS)
create or replace function public.ws_role(ws uuid) returns text
language sql stable security definer set search_path = public as $$
  select role from public.workspace_members where workspace_id = ws and user_id = auth.uid()
$$;
create or replace function public.is_member(ws uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.workspace_members where workspace_id = ws and user_id = auth.uid())
$$;
create or replace function public.is_owner(ws uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.workspace_members where workspace_id = ws and user_id = auth.uid() and role = 'owner')
$$;

-- ---------------------------------------------------------------------
-- 2. Sync configuration (which collections / fields get special handling)
-- ---------------------------------------------------------------------
-- Collections employees may read but never write (owner-managed master data)
create table if not exists public.owner_write_collections (collection text primary key);
insert into public.owner_write_collections(collection) values
  ('formulas'),('expensesList'),('factoryExpenses'),('kpiTargets'),('users'),('employees'),('settings'),
  ('pos'),('suppliers'),('supplierReceipts'),('supplierPayments'),('purchaseReturns'),('packProfiles'),
  ('ownerDraws'),   -- v1.2.0: owner's personal draws (never visible to employees)
  ('reps'),         -- v1.2.0: distributors / sales reps (employees may read, never write)
  ('repPayouts'),   -- v1.2.0: commission payouts
  ('rfqs')          -- v1.4.0: supplier price comparisons (owner only)
on conflict do nothing;

-- Collections whose rows may be soft-deleted only by the owner (invoices & money never vanish)
create table if not exists public.protected_collections (collection text primary key);
insert into public.protected_collections(collection) values
  ('invoices'),('sales'),('customerReceipts'),('customerPayouts'),('creditNotes'),('deposits'),
  ('supplierReceipts'),('supplierPayments'),('purchaseReturns'),('pos'),('batches'),
  ('ownerDraws'),('quotes'),('vanLoads'),('repPayouts'),   -- v1.2.0
  ('rfqs')   -- v1.4.0
on conflict do nothing;

-- Numeric fields that are NEVER overwritten by last-write-wins; they change only through ledger deltas
create table if not exists public.counter_fields (
  collection text not null,
  field      text not null,
  primary key (collection, field)
);
insert into public.counter_fields(collection, field) values
  ('materials','stock'),('packaging','stock'),('batches','sold'),
  ('batches','custody')   -- v1.2.0: units loaded on a distributor's van (moves only through ledger deltas)
on conflict do nothing;

-- ---------------------------------------------------------------------
-- 3. Records (shared part) and record_secrets (owner-only part)
-- ---------------------------------------------------------------------
create table if not exists public.records (
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  collection   text not null check (collection ~ '^[A-Za-z][A-Za-z0-9_]{0,40}$'),
  id           text not null check (char_length(id) between 1 and 80),
  data         jsonb not null default '{}'::jsonb,
  deleted      boolean not null default false,
  updated_at   timestamptz not null,               -- client edit time (LWW key)
  device_id    text check (char_length(device_id) <= 64),
  updated_by   uuid default auth.uid(),
  server_at    timestamptz not null default now(), -- pull cursor
  primary key (workspace_id, collection, id)
);
create index if not exists records_pull_idx on public.records(workspace_id, server_at);

create table if not exists public.record_secrets (
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  collection   text not null check (collection ~ '^[A-Za-z][A-Za-z0-9_]{0,40}$'),
  id           text not null check (char_length(id) between 1 and 80),
  data         jsonb not null default '{}'::jsonb,
  deleted      boolean not null default false,
  updated_at   timestamptz not null,
  device_id    text check (char_length(device_id) <= 64),
  updated_by   uuid default auth.uid(),
  server_at    timestamptz not null default now(),
  primary key (workspace_id, collection, id)
);
create index if not exists record_secrets_pull_idx on public.record_secrets(workspace_id, server_at);

-- LWW + counter protection + delete protection, shared by both tables
create or replace function public.ic_before_write() returns trigger
language plpgsql security definer set search_path = public as $$
declare f text;
begin
  -- clamp clients with a clock far in the future (they would otherwise win every conflict)
  if new.updated_at > now() + interval '5 minutes' then new.updated_at := now(); end if;

  if tg_op = 'UPDATE' then
    -- ledger trigger is updating a counter: bypass LWW
    if coalesce(current_setting('ic.ledger', true), '') = '1' then
      new.server_at := now();
      return new;
    end if;
    -- last-write-wins: an older edit is silently dropped (tie → higher device_id wins, deterministic)
    if new.updated_at < old.updated_at
       or (new.updated_at = old.updated_at and coalesce(new.device_id,'') < coalesce(old.device_id,'')) then
      return null;
    end if;
    -- counters keep the server value; they move only through public.ledger
    if tg_table_name = 'records' then
      for f in select field from public.counter_fields where collection = new.collection loop
        if old.data ? f then
          new.data := jsonb_set(new.data, array[f], old.data -> f, true);
        end if;
      end loop;
    end if;
    -- only the owner may delete protected rows (invoices, payments, …)
    if new.deleted and not old.deleted
       and exists (select 1 from public.protected_collections p where p.collection = new.collection)
       and not public.is_owner(new.workspace_id) then
      raise exception 'only the owner can delete % records', new.collection using errcode = '42501';
    end if;
    -- a tombstone cannot be revived by an employee
    if old.deleted and not new.deleted and not public.is_owner(new.workspace_id) then
      return null;
    end if;
  end if;

  new.updated_by := auth.uid();
  new.server_at  := now();
  return new;
end $$;

drop trigger if exists records_before_write on public.records;
create trigger records_before_write before insert or update on public.records
  for each row execute function public.ic_before_write();
drop trigger if exists record_secrets_before_write on public.record_secrets;
create trigger record_secrets_before_write before insert or update on public.record_secrets
  for each row execute function public.ic_before_write();

-- ---------------------------------------------------------------------
-- 4. Ledger (append-only stock movements, idempotent by client id)
-- ---------------------------------------------------------------------
create table if not exists public.ledger (
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  id           text not null check (char_length(id) between 1 and 80),  -- generated on device → retries are harmless
  collection   text not null,
  record_id    text not null,
  field        text not null,
  delta        numeric not null,
  reason       text check (char_length(reason) <= 40),   -- sale, purchase, production, return, count, adjust
  ref          text check (char_length(ref) <= 80),      -- invoice / batch / PO id
  created_at   timestamptz not null,
  device_id    text,
  created_by   uuid default auth.uid(),
  role         text,
  server_at    timestamptz not null default now(),
  primary key (workspace_id, id),
  foreign key (collection, field) references public.counter_fields(collection, field)
);
create index if not exists ledger_record_idx on public.ledger(workspace_id, collection, record_id);

-- BEFORE: stamp who wrote it. AFTER: apply the delta. AFTER INSERT triggers do not fire for rows
-- skipped by ON CONFLICT DO NOTHING, so a retried upload can never apply the same delta twice.
create or replace function public.ic_ledger_stamp() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.created_by := auth.uid();
  new.role := public.ws_role(new.workspace_id);
  return new;
end $$;

create or replace function public.ic_ledger_apply() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform set_config('ic.ledger', '1', true);
  update public.records r
     set data = jsonb_set(r.data, array[new.field],
                 to_jsonb(round(coalesce(nullif(r.data ->> new.field, '')::numeric, 0) + new.delta, 9)), true)
   where r.workspace_id = new.workspace_id and r.collection = new.collection and r.id = new.record_id;
  perform set_config('ic.ledger', '', true);
  return null;
end $$;

drop trigger if exists ledger_apply on public.ledger;
drop trigger if exists ledger_stamp on public.ledger;
create trigger ledger_stamp before insert on public.ledger
  for each row execute function public.ic_ledger_stamp();
create trigger ledger_apply after insert on public.ledger
  for each row execute function public.ic_ledger_apply();

-- ---------------------------------------------------------------------
-- 5. Audit log (append-only)
-- ---------------------------------------------------------------------
create table if not exists public.audit_log (
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  id           text not null,
  at           timestamptz not null,
  app_user     text,                 -- name chosen on the PIN screen
  role         text not null check (role in ('owner','employee')),
  action       text not null,
  entity       text,
  details      text check (char_length(details) <= 2000),
  device_id    text,
  auth_user    uuid default auth.uid(),
  server_at    timestamptz not null default now(),
  primary key (workspace_id, id)
);
create index if not exists audit_log_ws_idx on public.audit_log(workspace_id, at desc);

create or replace function public.ic_audit_stamp() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.auth_user := auth.uid();
  -- an employee account can never write an entry that claims the owner role
  if public.ws_role(new.workspace_id) = 'employee' then new.role := 'employee'; end if;
  return new;
end $$;
drop trigger if exists audit_log_stamp on public.audit_log;
create trigger audit_log_stamp before insert on public.audit_log
  for each row execute function public.ic_audit_stamp();

-- ---------------------------------------------------------------------
-- 6. Row Level Security
-- ---------------------------------------------------------------------
alter table public.workspaces        enable row level security;
alter table public.workspace_members enable row level security;
alter table public.workspace_invites enable row level security;
alter table public.records           enable row level security;
alter table public.record_secrets    enable row level security;
alter table public.ledger            enable row level security;
alter table public.audit_log         enable row level security;
alter table public.owner_write_collections enable row level security;
alter table public.protected_collections   enable row level security;
alter table public.counter_fields          enable row level security;

-- config tables: readable by any signed-in user, writable by nobody through the API
drop policy if exists cfg_read on public.owner_write_collections;
create policy cfg_read on public.owner_write_collections for select to authenticated using (true);
drop policy if exists cfg_read on public.protected_collections;
create policy cfg_read on public.protected_collections for select to authenticated using (true);
drop policy if exists cfg_read on public.counter_fields;
create policy cfg_read on public.counter_fields for select to authenticated using (true);

-- workspaces
drop policy if exists ws_select on public.workspaces;
create policy ws_select on public.workspaces for select to authenticated using (public.is_member(id));
drop policy if exists ws_update on public.workspaces;
create policy ws_update on public.workspaces for update to authenticated
  using (public.is_owner(id)) with check (public.is_owner(id));
-- (insert only through create_workspace(); no delete through the API)

-- members
drop policy if exists wm_select on public.workspace_members;
create policy wm_select on public.workspace_members for select to authenticated
  using (user_id = auth.uid() or public.is_owner(workspace_id));
drop policy if exists wm_update on public.workspace_members;
create policy wm_update on public.workspace_members for update to authenticated
  using (public.is_owner(workspace_id) and user_id <> auth.uid())
  with check (public.is_owner(workspace_id));
drop policy if exists wm_delete on public.workspace_members;
create policy wm_delete on public.workspace_members for delete to authenticated
  using (public.is_owner(workspace_id) and user_id <> auth.uid());

-- invites (owner only)
drop policy if exists inv_owner on public.workspace_invites;
create policy inv_owner on public.workspace_invites for all to authenticated
  using (public.is_owner(workspace_id)) with check (public.is_owner(workspace_id));

-- records: members read; employees write except owner-managed collections; no hard delete
drop policy if exists rec_select on public.records;
create policy rec_select on public.records for select to authenticated using (public.is_member(workspace_id));
drop policy if exists rec_insert on public.records;
create policy rec_insert on public.records for insert to authenticated with check (
  public.is_owner(workspace_id)
  or (public.is_member(workspace_id)
      and not exists (select 1 from public.owner_write_collections o where o.collection = records.collection)));
drop policy if exists rec_update on public.records;
create policy rec_update on public.records for update to authenticated
  using (public.is_member(workspace_id))
  with check (
    public.is_owner(workspace_id)
    or (public.is_member(workspace_id)
        and not exists (select 1 from public.owner_write_collections o where o.collection = records.collection)));

-- secrets: owner only, all operations except hard delete
drop policy if exists sec_select on public.record_secrets;
create policy sec_select on public.record_secrets for select to authenticated using (public.is_owner(workspace_id));
drop policy if exists sec_insert on public.record_secrets;
create policy sec_insert on public.record_secrets for insert to authenticated with check (public.is_owner(workspace_id));
drop policy if exists sec_update on public.record_secrets;
create policy sec_update on public.record_secrets for update to authenticated
  using (public.is_owner(workspace_id)) with check (public.is_owner(workspace_id));

-- ledger: members append and read; no update / delete policy = immutable
drop policy if exists led_select on public.ledger;
create policy led_select on public.ledger for select to authenticated using (public.is_member(workspace_id));
drop policy if exists led_insert on public.ledger;
create policy led_insert on public.ledger for insert to authenticated with check (public.is_member(workspace_id));

-- audit: members append; only the owner reads; immutable
drop policy if exists aud_select on public.audit_log;
create policy aud_select on public.audit_log for select to authenticated using (public.is_owner(workspace_id));
drop policy if exists aud_insert on public.audit_log;
create policy aud_insert on public.audit_log for insert to authenticated with check (public.is_member(workspace_id));

-- Nothing is exposed to the anonymous role
revoke all on public.workspaces, public.workspace_members, public.workspace_invites,
              public.records, public.record_secrets, public.ledger, public.audit_log from anon;

-- ---------------------------------------------------------------------
-- 7. RPCs used by the app
-- ---------------------------------------------------------------------
-- Create a workspace; caller becomes its owner
create or replace function public.create_workspace(p_name text, p_display_name text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare ws uuid;
begin
  if auth.uid() is null then raise exception 'not signed in' using errcode = '42501'; end if;
  insert into public.workspaces(name, created_by) values (p_name, auth.uid()) returning id into ws;
  insert into public.workspace_members(workspace_id, user_id, role, display_name, email)
    values (ws, auth.uid(), 'owner', p_display_name, (select u.email from auth.users u where u.id = auth.uid()));
  return ws;
end $$;

-- Owner creates an invite code for another device / employee account
create or replace function public.create_invite(p_ws uuid, p_role text default 'employee')
returns text language plpgsql security definer set search_path = public as $$
declare c text;
begin
  if not public.is_owner(p_ws) then raise exception 'owner only' using errcode = '42501'; end if;
  insert into public.workspace_invites(workspace_id, role, created_by) values (p_ws, p_role, auth.uid())
    returning code into c;
  return c;
end $$;

-- Signed-in user joins with an invite code (one use, expires in 7 days)
create or replace function public.join_workspace(p_code text, p_display_name text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare inv public.workspace_invites;
begin
  if auth.uid() is null then raise exception 'not signed in' using errcode = '42501'; end if;
  select * into inv from public.workspace_invites
   where code = p_code and used_at is null and expires_at > now() for update;
  if not found then raise exception 'invalid or expired invite' using errcode = '22023'; end if;
  insert into public.workspace_members(workspace_id, user_id, role, display_name, email)
    values (inv.workspace_id, auth.uid(), inv.role, p_display_name, (select u.email from auth.users u where u.id = auth.uid()))
    on conflict (workspace_id, user_id) do nothing;
  update public.workspace_invites set used_by = auth.uid(), used_at = now() where code = p_code;
  return inv.workspace_id;
end $$;

-- Pull changes in pages, ordered by (server_at, k). The device starts every sync cycle at
-- (its cursor - 60 s, '') so rows from transactions that committed late are not missed, then
-- follows the last row's (server_at, k) of each page. Re-applying a row is harmless.
-- SECURITY INVOKER: RLS hides record_secrets from employees automatically.
create or replace function public.pull_changes(p_ws uuid, p_since timestamptz, p_after text default '', p_limit int default 1000)
returns table (src text, collection text, id text, data jsonb, deleted boolean,
               updated_at timestamptz, server_at timestamptz, k text)
language sql stable security invoker set search_path = public as $$
  select * from (
    select 'records'::text as src, r.collection, r.id, r.data, r.deleted, r.updated_at, r.server_at,
           'r|' || r.collection || '|' || r.id as k
      from public.records r
     where r.workspace_id = p_ws
    union all
    select 'secrets'::text, s.collection, s.id, s.data, s.deleted, s.updated_at, s.server_at,
           's|' || s.collection || '|' || s.id
      from public.record_secrets s
     where s.workspace_id = p_ws
  ) x
  where (x.server_at, x.k) > (coalesce(p_since, '-infinity'::timestamptz), coalesce(p_after, ''))
  order by x.server_at, x.k
  limit least(greatest(p_limit, 1), 5000)
$$;

-- v1.1.1: member management (owner only; an owner can never remove or demote themselves,
-- so every workspace always keeps at least one owner)
create or replace function public.remove_member(p_ws uuid, p_user uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_owner(p_ws) then raise exception 'owner only' using errcode = '42501'; end if;
  if p_user = auth.uid() then raise exception 'you cannot remove yourself' using errcode = '22023'; end if;
  delete from public.workspace_members where workspace_id = p_ws and user_id = p_user;
  if not found then raise exception 'not a member' using errcode = '22023'; end if;
end $$;

create or replace function public.set_member_role(p_ws uuid, p_user uuid, p_role text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_owner(p_ws) then raise exception 'owner only' using errcode = '42501'; end if;
  if p_role not in ('owner','employee') then raise exception 'invalid role' using errcode = '22023'; end if;
  if p_user = auth.uid() then raise exception 'you cannot change your own role' using errcode = '22023'; end if;
  update public.workspace_members set role = p_role where workspace_id = p_ws and user_id = p_user;
  if not found then raise exception 'not a member' using errcode = '22023'; end if;
end $$;

create or replace function public.revoke_invite(p_code text)
returns void language plpgsql security definer set search_path = public as $$
declare ws uuid;
begin
  select workspace_id into ws from public.workspace_invites where code = p_code;
  if ws is null or not public.is_owner(ws) then raise exception 'owner only' using errcode = '42501'; end if;
  delete from public.workspace_invites where code = p_code and used_at is null;
end $$;

grant execute on function public.create_workspace(text, text)      to authenticated;
grant execute on function public.create_invite(uuid, text)         to authenticated;
grant execute on function public.join_workspace(text, text)        to authenticated;
grant execute on function public.pull_changes(uuid, timestamptz, text, int) to authenticated;
grant execute on function public.remove_member(uuid, uuid)          to authenticated;
grant execute on function public.set_member_role(uuid, uuid, text)  to authenticated;
grant execute on function public.revoke_invite(text)                to authenticated;
revoke execute on function public.remove_member(uuid, uuid), public.set_member_role(uuid, uuid, text),
  public.revoke_invite(text) from anon, public;
revoke execute on function public.create_workspace(text, text), public.create_invite(uuid, text),
  public.join_workspace(text, text), public.pull_changes(uuid, timestamptz, text, int) from anon, public;
