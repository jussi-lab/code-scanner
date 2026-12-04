begin;

create table public.lists (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  name text not null check (btrim(name) <> ''),
  code_type text not null check (code_type in ('imei','serial','mac','general')),
  scan_method text not null check (scan_method in ('qr','barcode','ocr')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  archived_at timestamptz,
  revision bigint not null default 0,
  last_exported_at timestamptz,
  last_exported_revision bigint,
  last_export_kind text check (last_export_kind in ('file', 'download'))
);

create table public.codes (
  id uuid primary key,
  list_id uuid not null references public.lists on delete cascade,
  code text not null check (code ~ '[^[:space:]]'),
  normalized_code text collate "C" not null,
  scanned_at timestamptz not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default clock_timestamp(),
  unique (list_id, normalized_code)
);

create table public.user_settings (
  user_id uuid primary key default auth.uid() references auth.users on delete cascade,
  language text not null default 'fi' check (language in ('fi','en')),
  theme text not null default 'auto' check (theme in ('auto','light','dark')),
  sound_enabled boolean not null default true,
  vibration_enabled boolean not null default true,
  updated_at timestamptz not null default now()
);

-- Successful operation IDs survive a lost HTTP response and a deleted list.
create table public.code_operations (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  id uuid not null,
  primary key (user_id,id)
);

create index lists_user_id_idx on public.lists(user_id);
create index codes_list_time_idx on public.codes(list_id, scanned_at, id);

alter table public.lists enable row level security;
alter table public.codes enable row level security;
alter table public.user_settings enable row level security;
alter table public.code_operations enable row level security;

create policy lists_owner on public.lists to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy codes_owner on public.codes to authenticated
  using (exists (select 1 from public.lists l where l.id = list_id and l.user_id = (select auth.uid())))
  with check (exists (select 1 from public.lists l where l.id = list_id and l.user_id = (select auth.uid())));
create policy settings_owner on public.user_settings to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy operations_owner on public.code_operations to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

revoke all on public.lists, public.codes, public.user_settings, public.code_operations from public, anon, authenticated;
grant select, delete on public.lists to authenticated;
grant insert (name, code_type, scan_method) on public.lists to authenticated;
grant update (name, archived_at, last_exported_at, last_exported_revision, last_export_kind) on public.lists to authenticated;
grant select, delete on public.codes to authenticated;
grant insert (id, list_id, code, scanned_at) on public.codes to authenticated;
grant update (code) on public.codes to authenticated;
grant select, insert, update, delete on public.user_settings to authenticated;
grant select, insert on public.code_operations to authenticated;

create function public.canonical_code(kind text, value text) returns text
language sql immutable set search_path = '' as $$
  select case
    when kind in ('imei','serial') then regexp_replace(value, '^[[:space:]]+|[[:space:]]+$', '', 'g')
    when kind = 'mac' and value ~* '^[[:space:]]*([0-9a-f]{12}|([0-9a-f]{2}:){5}[0-9a-f]{2}|([0-9a-f]{2}-){5}[0-9a-f]{2}|([0-9a-f]{4}[.]){2}[0-9a-f]{4})[[:space:]]*$'
      then regexp_replace(upper(regexp_replace(value, '[^0-9a-fA-F]', '', 'g')), '(.{2})(?=.)', '\1:', 'g')
    else value
  end;
$$;

create function public.prepare_code() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.code := public.canonical_code((select code_type from public.lists where id = new.list_id), new.code);
  -- PostgreSQL B-tree keys have a size limit. Long labels keep their complete code.
  new.normalized_code := case when octet_length(new.code) <= 2000 then 'v:' || new.code
    else 'h:' || encode(sha256(convert_to(new.code,'UTF8')), 'hex') end;
  new.updated_at := clock_timestamp();
  return new;
end $$;

create function public.touch_list() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.name is distinct from old.name or new.archived_at is distinct from old.archived_at then
    new.revision := old.revision + 1;
  end if;
  if new.revision <> old.revision then
    new.updated_at := clock_timestamp();
  end if;
  if new.last_exported_revision is distinct from old.last_exported_revision
     or new.last_exported_at is distinct from old.last_exported_at then
    if new.last_exported_revision is null or new.last_exported_revision > old.revision
      or new.last_exported_revision < coalesce(old.last_exported_revision, -1) then
      raise exception 'INVALID_EXPORT_REVISION';
    end if;
  end if;
  return new;
end $$;

-- The code write is checked by RLS. This trigger can only bump its parent.
create function public.bump_list() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.lists set revision = revision + 1 where id in (select distinct list_id from changed_codes);
  return null;
end $$;

create trigger prepare_code before insert or update on public.codes for each row execute function public.prepare_code();
create trigger bump_list_insert after insert on public.codes
  referencing new table as changed_codes for each statement execute function public.bump_list();
create trigger bump_list_update after update on public.codes
  referencing new table as changed_codes for each statement execute function public.bump_list();
create trigger bump_list_delete after delete on public.codes
  referencing old table as changed_codes for each statement execute function public.bump_list();
create trigger touch_list before update on public.lists for each row execute function public.touch_list();

create policy scanner_private_receive on realtime.messages for select to authenticated
  using (extension in ('broadcast','presence')
    and (select realtime.topic()) = 'code-scanner:' || (select auth.uid())::text);

create policy scanner_private_presence on realtime.messages for insert to authenticated
  with check (extension = 'presence' and (select realtime.topic()) = 'code-scanner:' || (select auth.uid())::text);

create function public.scanner_notify() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform realtime.send('{}'::jsonb, 'changed', 'code-scanner:' || coalesce(new.user_id,old.user_id)::text, true);
  return null;
end $$;

create trigger lists_notify after insert or update or delete on public.lists for each row execute function public.scanner_notify();
create trigger settings_notify after insert or update or delete on public.user_settings for each row execute function public.scanner_notify();

create function public.scanner_snapshot() returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'lists', coalesce((select jsonb_agg(l order by l.updated_at desc) from public.lists l), '[]'::jsonb),
    'codes', coalesce((select jsonb_agg(c) from public.codes c), '[]'::jsonb),
    'settings', (select to_jsonb(s) from public.user_settings s where s.user_id = auth.uid())
  );
$$;

create function public.scanner_code(op_id uuid, action text, target uuid, parent uuid,
  value text, captured timestamptz, expected timestamptz) returns text
language plpgsql security invoker set search_path = '' as $$
declare affected uuid;
begin
  insert into public.code_operations(id) values (op_id)
    on conflict do nothing returning id into affected;
  if affected is null then return 'ok'; end if;

  -- Archive is a scanner UI state, not a write barrier. Devices that were
  -- offline can deliver previously queued changes after the list is archived.
  -- Acquire parent first, consistently with cascade deletion and the revision trigger.
  perform 1 from public.lists where id = parent for update;
  if not found then raise exception 'LIST_MISSING'; end if;

  if action = 'add' then
    insert into public.codes(id,list_id,code,scanned_at) values (target,parent,value,captured)
      on conflict (list_id,normalized_code) do nothing returning id into affected;
    if affected is null then
      if exists (select 1 from public.codes c where c.list_id = parent and c.code collate "C" =
        public.canonical_code((select code_type from public.lists where id = parent), value))
        then raise exception 'DUPLICATE'; end if;
      raise exception 'CODE_KEY_CONFLICT';
    end if;
  elsif action = 'edit' then
    update public.codes set code = value
      where id = target and list_id = parent and updated_at = expected returning id into affected;
    if affected is null then raise exception 'CODE_CHANGED'; end if;
  elsif action = 'delete' then
    delete from public.codes where id = target and list_id = parent and updated_at = expected returning id into affected;
    if affected is null and exists (select 1 from public.codes where id = target and list_id = parent) then
      raise exception 'CODE_CHANGED';
    end if;
  else
    raise exception 'INVALID_ACTION';
  end if;
  return 'ok';
end $$;

create function public.scanner_copy(source uuid, title text, include_codes boolean) returns uuid
language plpgsql security invoker set search_path = '' as $$
declare result uuid;
begin
  perform 1 from public.lists where id = source for update;
  if not found then raise exception 'LIST_MISSING'; end if;
  insert into public.lists(name,code_type,scan_method)
    select title, code_type, scan_method from public.lists where id = source returning id into result;
  if include_codes then
    insert into public.codes(id,list_id,code,scanned_at)
      select gen_random_uuid(), result, code, scanned_at from public.codes where list_id = source;
  end if;
  return result;
end $$;

revoke execute on function public.canonical_code(text,text), public.prepare_code(), public.touch_list(), public.bump_list(), public.scanner_notify(),
  public.scanner_snapshot(), public.scanner_code(uuid,text,uuid,uuid,text,timestamptz,timestamptz),
  public.scanner_copy(uuid,text,boolean) from public, anon, authenticated;
grant execute on function public.canonical_code(text,text), public.scanner_snapshot(), public.scanner_code(uuid,text,uuid,uuid,text,timestamptz,timestamptz),
  public.scanner_copy(uuid,text,boolean) to authenticated;
commit;
