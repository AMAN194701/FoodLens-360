begin;

alter table public.sync_metadata drop constraint sync_metadata_kind_check;
alter table public.sync_metadata add constraint sync_metadata_kind_check
  check (kind in ('profiles','history','comparisons','baskets','preferences','nutrition'));

-- An opaque per-owner slot can survive household profile deletion or sync
-- without transferring the household profile's name, allergies or preferences.
create table public.nutrition_profile_slots (
  owner uuid not null references auth.users(id) on delete cascade,
  profile_key text not null check (profile_key ~ '^[A-Za-z0-9_-]{1,100}$'),
  created_at timestamptz not null default now(),
  primary key(owner,profile_key)
);

create table public.nutrition_snapshots (
  owner uuid not null references auth.users(id) on delete cascade,
  snapshot_key text not null check (snapshot_key ~ '^[A-Za-z0-9_-]{1,100}$'),
  schema_version smallint not null default 1 check (schema_version>0),
  data jsonb not null check (jsonb_typeof(data)='object' and data#>>'{result,status}'='success'),
  created_at timestamptz not null default now(),
  primary key(owner,snapshot_key)
);

create table public.nutrition_consumption (
  owner uuid not null references auth.users(id) on delete cascade,
  entry_key text not null check (entry_key ~ '^[A-Za-z0-9_-]{1,100}$'),
  profile_key text not null,
  snapshot_key text not null,
  diary_day date not null,
  position integer not null check (position between 1 and 5000),
  schema_version smallint not null default 1 check (schema_version>0),
  data jsonb not null check (jsonb_typeof(data)='object'),
  created_at timestamptz not null,
  updated_at timestamptz not null,
  primary key(owner,entry_key),
  foreign key(owner,profile_key) references public.nutrition_profile_slots(owner,profile_key) on delete cascade,
  foreign key(owner,snapshot_key) references public.nutrition_snapshots(owner,snapshot_key)
);
create index nutrition_consumption_day on public.nutrition_consumption(owner,profile_key,diary_day desc);
create index nutrition_consumption_snapshot on public.nutrition_consumption(owner,snapshot_key);

create table public.nutrition_targets (
  owner uuid not null references auth.users(id) on delete cascade,
  profile_key text not null,
  schema_version smallint not null default 1 check (schema_version>0),
  data jsonb not null check (jsonb_typeof(data)='array' and jsonb_array_length(data)<=80),
  updated_at timestamptz not null default now(),
  primary key(owner,profile_key),
  foreign key(owner,profile_key) references public.nutrition_profile_slots(owner,profile_key) on delete cascade
);

do $$
declare relation text;
begin
  foreach relation in array array['nutrition_profile_slots','nutrition_snapshots','nutrition_consumption','nutrition_targets'] loop
    execute format('alter table public.%I enable row level security',relation);
    execute format('revoke all on public.%I from public, anon, authenticated',relation);
    execute format('grant select on public.%I to authenticated',relation);
    execute format('create policy own_rows on public.%I for select to authenticated using
      (owner=(select auth.uid()) and coalesce((select auth.jwt())->>''is_anonymous'',''false'')<>''true'')',relation);
  end loop;
end $$;

alter function public.read_foodlens_dataset(uuid,text) rename to read_foodlens_dataset_v1;
alter function public.save_foodlens_dataset(uuid,text,bigint,jsonb) rename to save_foodlens_dataset_v1;
revoke all on function public.read_foodlens_dataset_v1(uuid,text),
  public.save_foodlens_dataset_v1(uuid,text,bigint,jsonb) from public, anon, authenticated;

create function public.read_foodlens_dataset(expected_owner uuid,dataset text) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=public.foodlens_owner(expected_owner);
  version_row public.sync_metadata;
begin
  if dataset is distinct from 'nutrition' then
    return public.read_foodlens_dataset_v1(actor,dataset);
  end if;
  select * into version_row from public.sync_metadata where owner=actor and kind='nutrition';
  if not found then return jsonb_build_object('revision',0,'data',null); end if;
  return jsonb_build_object('revision',version_row.revision,'updatedAt',version_row.updated_at,'data',
    jsonb_build_object('version',1,
      'snapshots',coalesce((select jsonb_object_agg(snapshot_key,data) from public.nutrition_snapshots where owner=actor),'{}'::jsonb),
      'targets',coalesce((select jsonb_object_agg(profile_key,data) from public.nutrition_targets where owner=actor),'{}'::jsonb),
      'entries',coalesce((select jsonb_agg(data order by position) from public.nutrition_consumption where owner=actor),'[]'::jsonb)));
end $$;

create function public.save_foodlens_dataset(expected_owner uuid,dataset text,expected_revision bigint,payload jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=public.foodlens_owner(expected_owner);
  current_revision bigint;
begin
  if dataset is distinct from 'nutrition' then
    return public.save_foodlens_dataset_v1(actor,dataset,expected_revision,payload);
  end if;
  if expected_revision is null or expected_revision<0 or jsonb_typeof(payload) is distinct from 'object'
    or payload->>'version' is distinct from '1' or octet_length(payload::text)>2000000 or payload::text ~* 'data:image/'
    or jsonb_typeof(payload->'entries') is distinct from 'array' or jsonb_typeof(payload->'targets') is distinct from 'object'
    or jsonb_typeof(payload->'snapshots') is distinct from 'object'
  then raise exception 'Invalid nutrition dataset' using errcode='22023'; end if;
  if jsonb_array_length(payload->'entries')>5000 or (select count(*) from jsonb_object_keys(payload->'targets'))>100
    or (select count(*) from jsonb_object_keys(payload->'snapshots'))>5000
  then raise exception 'Nutrition dataset is too large' using errcode='22023'; end if;

  insert into public.sync_metadata(owner,kind) values(actor,'nutrition') on conflict do nothing;
  select revision into current_revision from public.sync_metadata where owner=actor and kind='nutrition' for update;
  if current_revision<>expected_revision then return jsonb_build_object('revision',current_revision,'conflict',true); end if;
  if current_revision>0 and (public.read_foodlens_dataset(actor,dataset)->'data')=payload
  then return jsonb_build_object('revision',current_revision,'conflict',false); end if;

  insert into public.nutrition_profile_slots(owner,profile_key)
  select actor, slot from (
    select value->>'profile' as slot from jsonb_array_elements(payload->'entries')
    union select jsonb_object_keys(payload->'targets')
  ) slots on conflict do nothing;

  -- A new extraction must carry a fresh snapshot key. Revision updates cannot
  -- rewrite the nutritional basis of historical rows tied to an existing key.
  if exists(select 1 from public.nutrition_snapshots s join jsonb_each(payload->'snapshots') p on p.key=s.snapshot_key
    where s.owner=actor and p.value<>s.data)
  then raise exception 'Nutrition snapshots are immutable' using errcode='22023'; end if;
  insert into public.nutrition_snapshots(owner,snapshot_key,data)
  select actor,key,value from jsonb_each(payload->'snapshots') on conflict do nothing;

  delete from public.nutrition_consumption c where c.owner=actor and not exists(
    select 1 from jsonb_array_elements(payload->'entries') p where p->>'id'=c.entry_key);
  insert into public.nutrition_consumption(owner,entry_key,profile_key,snapshot_key,diary_day,position,data,created_at,updated_at)
  select actor,value->>'id',value->>'profile',value->>'snapshot',(value->>'day')::date,ordinality,value,
    (value->>'createdAt')::timestamptz,(value->>'updatedAt')::timestamptz
  from jsonb_array_elements(payload->'entries') with ordinality
  on conflict(owner,entry_key) do update set profile_key=excluded.profile_key,snapshot_key=excluded.snapshot_key,
    diary_day=excluded.diary_day,position=excluded.position,data=excluded.data,updated_at=excluded.updated_at;

  delete from public.nutrition_targets t where t.owner=actor and not (payload->'targets') ? t.profile_key;
  insert into public.nutrition_targets(owner,profile_key,data) select actor,key,value from jsonb_each(payload->'targets')
    on conflict(owner,profile_key) do update set data=excluded.data,updated_at=now();

  delete from public.nutrition_snapshots s where s.owner=actor and not exists(
    select 1 from public.nutrition_consumption c where (c.owner,c.snapshot_key)=(s.owner,s.snapshot_key));
  delete from public.nutrition_profile_slots p where p.owner=actor and not exists(
    select 1 from public.nutrition_consumption c where (c.owner,c.profile_key)=(p.owner,p.profile_key))
    and not exists(select 1 from public.nutrition_targets t where (t.owner,t.profile_key)=(p.owner,p.profile_key));

  update public.sync_metadata set revision=revision+1,updated_at=now() where owner=actor and kind='nutrition'
  returning revision into current_revision;
  return jsonb_build_object('revision',current_revision,'conflict',false);
end $$;

revoke all on function public.read_foodlens_dataset(uuid,text),
  public.save_foodlens_dataset(uuid,text,bigint,jsonb) from public, anon, authenticated;
grant execute on function public.read_foodlens_dataset(uuid,text),
  public.save_foodlens_dataset(uuid,text,bigint,jsonb) to authenticated;

commit;
