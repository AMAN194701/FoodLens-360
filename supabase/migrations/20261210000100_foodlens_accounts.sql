begin;

create table public.account_settings (
  owner uuid primary key references auth.users(id) on delete cascade,
  active_profile text,
  deletion_requested_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.household_profiles (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null references auth.users(id) on delete cascade,
  client_id text not null check (client_id ~ '^[A-Za-z0-9_-]{1,80}$'),
  position integer not null check (position between 1 and 100),
  schema_version smallint not null default 1 check (schema_version > 0),
  data jsonb not null check (jsonb_typeof(data) = 'object' and not data ? 'picture'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(owner, client_id)
);
alter table public.account_settings add foreign key (owner, active_profile)
  references public.household_profiles(owner, client_id) on delete set null (active_profile);

create table public.saved_product_analyses (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null references auth.users(id) on delete cascade,
  client_id text not null check (client_id ~ '^[A-Za-z0-9_-]{1,80}$'),
  product_name text not null check (char_length(product_name) between 1 and 3500),
  brand text,
  category text,
  origin text not null check (origin in ('scan','open-food-facts')),
  schema_version smallint not null default 1 check (schema_version > 0),
  data jsonb not null check (jsonb_typeof(data) = 'object' and not data ? 'thumbnail'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(owner, id), unique(owner, client_id)
);

create table public.scan_history (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null references auth.users(id) on delete cascade,
  analysis_id uuid not null,
  scanned_at timestamptz not null,
  claims jsonb check (claims is null or jsonb_typeof(claims)='object' and octet_length(claims::text)<=200000),
  position integer not null check (position between 1 and 50),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(owner, analysis_id),
  foreign key(owner, analysis_id) references public.saved_product_analyses(owner, id) on delete cascade
);
create index scan_history_owner_date on public.scan_history(owner, scanned_at desc);

create table public.saved_comparisons (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null references auth.users(id) on delete cascade,
  client_id text not null check (char_length(client_id) between 1 and 90),
  position integer not null check (position between 0 and 8),
  title text not null check (char_length(title) between 1 and 80),
  basis text check (basis in ('hundred_g','hundred_ml','serving')),
  schema_version smallint not null default 1 check (schema_version > 0),
  products jsonb not null check (jsonb_typeof(products) = 'array' and jsonb_array_length(products) <= 4),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(owner, client_id)
);

create table public.saved_grocery_baskets (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null references auth.users(id) on delete cascade,
  client_id text not null check (char_length(client_id) between 1 and 80),
  title text check (title is null or char_length(title) between 1 and 60),
  position integer not null check (position between 0 and 4),
  schema_version smallint not null default 1 check (schema_version > 0),
  settings jsonb not null check (jsonb_typeof(settings) = 'object'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(owner, id), unique(owner, client_id)
);

create table public.grocery_basket_items (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null references auth.users(id) on delete cascade,
  basket_id uuid not null,
  client_id text not null check (client_id ~ '^[A-Za-z0-9_-]{1,80}$'),
  position integer not null check (position between 1 and 24),
  quantity integer not null check (quantity between 1 and 99),
  data jsonb not null check (jsonb_typeof(data) = 'object'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(owner, basket_id, client_id),
  foreign key(owner, basket_id) references public.saved_grocery_baskets(owner, id) on delete cascade
);

create table public.user_preferences (
  owner uuid primary key references auth.users(id) on delete cascade,
  data jsonb not null check (jsonb_typeof(data) = 'object'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.sync_metadata (
  owner uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('profiles','history','comparisons','baskets','preferences')),
  revision bigint not null default 0 check (revision between 0 and 9007199254740991),
  schema_version smallint not null default 1 check (schema_version > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key(owner, kind)
);

do $$
declare relation text;
begin
  foreach relation in array array['account_settings','household_profiles','saved_product_analyses','scan_history',
    'saved_comparisons','saved_grocery_baskets','grocery_basket_items','user_preferences','sync_metadata'] loop
    execute format('alter table public.%I enable row level security', relation);
    execute format('revoke all on public.%I from public, anon, authenticated', relation);
    execute format('grant select on public.%I to authenticated', relation);
    execute format(
      'create policy own_rows on public.%I for select to authenticated using (owner = (select auth.uid()) and coalesce((select auth.jwt()) ->> ''is_anonymous'', ''false'') <> ''true'')',
      relation
    );
  end loop;
end $$;

-- Only RPCs can mutate private tables. Derive ownership from the verified JWT
-- and compare the expected session to prevent stale browser requests switching owners.
create function public.foodlens_owner(expected_owner uuid) returns uuid
language plpgsql stable security invoker set search_path = '' as $$
declare actor uuid := auth.uid();
begin
  if actor is null or actor is distinct from expected_owner or coalesce(auth.jwt() ->> 'is_anonymous','false') = 'true' then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  return actor;
end $$;

create function public.read_foodlens_dataset(expected_owner uuid, dataset text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  actor uuid := public.foodlens_owner(expected_owner);
  version_row public.sync_metadata;
  result jsonb;
begin
  if dataset is null or dataset not in ('profiles','history','comparisons','baskets','preferences') then
    raise exception 'Unknown dataset' using errcode = '22023';
  end if;
  select * into version_row from public.sync_metadata where owner = actor and kind = dataset;
  if not found then return jsonb_build_object('revision', 0, 'data', null); end if;
  case dataset
  when 'profiles' then
    select jsonb_build_object('version',1,'activeId',coalesce((select active_profile from public.account_settings where owner=actor),''),
      'profiles',coalesce(jsonb_agg(data order by position),'[]'::jsonb)) into result
      from public.household_profiles where owner=actor;
  when 'history' then
    select jsonb_build_object('version',1,'entries',coalesce(jsonb_agg(jsonb_build_object(
      'id', a.client_id, 'product', a.data, 'scannedAt', to_char(h.scanned_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')) || jsonb_strip_nulls(jsonb_build_object('name',a.product_name,'brand',a.brand,'category',a.category,'claims',h.claims)) order by h.position),'[]'::jsonb))
      into result from public.scan_history h join public.saved_product_analyses a on (h.owner,h.analysis_id)=(a.owner,a.id)
      where h.owner=actor;
  when 'comparisons' then
    select jsonb_build_object('version',schema_version,'title',title,'products',products) || jsonb_strip_nulls(jsonb_build_object('basis',basis))
      || jsonb_build_object('savedComparisons',coalesce((
        select jsonb_agg(jsonb_build_object('title',n.title,'products',n.products) || jsonb_strip_nulls(jsonb_build_object('basis',n.basis)) order by n.position)
        from public.saved_comparisons n where n.owner=actor and n.position>0
      ),'[]'::jsonb)) into result from public.saved_comparisons where owner=actor and position=0;
  when 'baskets' then
    with baskets as (
      select b.position,b.title,b.settings||jsonb_build_object('items',coalesce((
        select jsonb_agg(i.data||jsonb_build_object('quantity',i.quantity) order by i.position)
        from public.grocery_basket_items i where (i.owner,i.basket_id)=(b.owner,b.id)
      ),'[]'::jsonb)) as data
      from public.saved_grocery_baskets b where owner=actor
    )
    select b.data||jsonb_build_object('savedPlans',coalesce((
      select jsonb_agg(jsonb_build_object('title',n.title,'plan',n.data) order by n.position) from baskets n where n.position>0
    ),'[]'::jsonb)) into result from baskets b where b.position=0;
  when 'preferences' then
    select data into result from public.user_preferences where owner=actor;
  end case;
  return jsonb_build_object('revision',version_row.revision,'data',result,'updatedAt',version_row.updated_at);
end $$;

create function public.save_foodlens_dataset(expected_owner uuid, dataset text, expected_revision bigint, payload jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := public.foodlens_owner(expected_owner);
  current_revision bigint;
  entry jsonb;
  entry_order bigint;
  related_id uuid;
  basket record;
begin
  if dataset is null or dataset not in ('profiles','history','comparisons','baskets','preferences')
    or expected_revision is null or expected_revision < 0
    or jsonb_typeof(payload) is distinct from 'object'
    or payload->>'version' is distinct from '1'
    or octet_length(payload::text)>2000000 or payload::text ~* 'data:image/'
  then raise exception 'Unsupported dataset' using errcode = '22023'; end if;

  insert into public.sync_metadata(owner,kind) values(actor,dataset) on conflict do nothing;
  select revision into current_revision from public.sync_metadata where owner=actor and kind=dataset for update;
  if expected_revision<>current_revision then
    return jsonb_build_object('revision',current_revision,'conflict',true);
  end if;
  if current_revision>0 and (public.read_foodlens_dataset(actor,dataset)->'data')=payload then
    return jsonb_build_object('revision',current_revision,'conflict',false);
  end if;

  case dataset
  when 'profiles' then
    if jsonb_typeof(payload->'profiles') is distinct from 'array' or jsonb_array_length(payload->'profiles')>100
    then raise exception 'Invalid profiles' using errcode='22023'; end if;
    delete from public.household_profiles where owner=actor and not exists (
      select 1 from jsonb_array_elements(payload->'profiles') p(data) where p.data->>'id'=client_id);
    for entry,entry_order in select value,ordinality from jsonb_array_elements(payload->'profiles') with ordinality loop
      if length(btrim(entry->>'name')) not between 1 and 50 or entry->>'name' is null then
        raise exception 'Invalid profile' using errcode='22023';
      end if;
      insert into public.household_profiles(owner,client_id,position,data) values(actor,entry->>'id',entry_order,entry)
      on conflict(owner,client_id) do update set position=excluded.position,data=excluded.data,updated_at=now();
    end loop;
    insert into public.account_settings(owner,active_profile) values(actor,nullif(payload->>'activeId',''))
    on conflict(owner) do update set active_profile=excluded.active_profile,updated_at=now();
  when 'history' then
    if jsonb_typeof(payload->'entries') is distinct from 'array' or jsonb_array_length(payload->'entries')>50
    then raise exception 'Invalid saved scans' using errcode='22023'; end if;
    delete from public.saved_product_analyses where owner=actor and not exists (
      select 1 from jsonb_array_elements(payload->'entries') h(data) where h.data->>'id'=client_id);
    for entry,entry_order in select value,ordinality from jsonb_array_elements(payload->'entries') with ordinality loop
      if entry#>>'{product,id}' is distinct from entry->>'id'
        or entry#>>'{product,result,status}' is distinct from 'success'
      then raise exception 'Invalid scan' using errcode='22023'; end if;
      insert into public.saved_product_analyses(owner,client_id,product_name,brand,category,origin,data)
      values(actor,entry->>'id',coalesce(nullif(entry->>'name',''),'Unnamed product'),entry->>'brand',entry->>'category',
        case when entry#>>'{product,source,provider}'='open-food-facts' then 'open-food-facts' else 'scan' end,entry->'product')
      on conflict(owner,client_id) do update set product_name=excluded.product_name,brand=excluded.brand,category=excluded.category,
        origin=excluded.origin,data=excluded.data,updated_at=now() returning id into related_id;
      insert into public.scan_history(owner,analysis_id,scanned_at,position,claims) values(actor,related_id,(entry->>'scannedAt')::timestamptz,entry_order,entry->'claims')
      on conflict(owner,analysis_id) do update set scanned_at=excluded.scanned_at,position=excluded.position,claims=excluded.claims,updated_at=now();
    end loop;
  when 'comparisons' then
    if jsonb_typeof(payload->'savedComparisons') is distinct from 'array' or jsonb_array_length(payload->'savedComparisons')>8
    then raise exception 'Invalid saved comparisons' using errcode='22023'; end if;
    delete from public.saved_comparisons c where c.owner=actor and c.position>0 and not exists (
      select 1 from jsonb_array_elements(payload->'savedComparisons') n(data) where n.data->>'title'=c.title);
    for basket in
      select 'active' as client_id, 0::bigint as pos, payload as data
      union all select 'named:'||(value->>'title'),ordinality,value
      from jsonb_array_elements(payload->'savedComparisons') with ordinality
    loop
      insert into public.saved_comparisons(owner,client_id,position,title,basis,products)
      values(actor,basket.client_id,basket.pos,basket.data->>'title',basket.data->>'basis',basket.data->'products')
      on conflict(owner,client_id) do update set position=excluded.position,title=excluded.title,basis=excluded.basis,products=excluded.products,updated_at=now();
    end loop;
  when 'baskets' then
    if jsonb_typeof(payload->'savedPlans') is distinct from 'array' or jsonb_array_length(payload->'savedPlans')>4
    then raise exception 'Invalid saved plans' using errcode='22023'; end if;
    delete from public.saved_grocery_baskets b where b.owner=actor and b.position>0 and not exists (
      select 1 from jsonb_array_elements(payload->'savedPlans') n(data) where n.data->>'title'=b.title);
    for basket in
      select 'active' as client_id, null::text as title, 0::bigint as pos, payload-'savedPlans' as data
      union all select 'named:'||(value->>'title'),value->>'title',ordinality,value->'plan'
      from jsonb_array_elements(payload->'savedPlans') with ordinality
    loop
      if jsonb_typeof(basket.data->'items') is distinct from 'array' or jsonb_array_length(basket.data->'items')>24
      then raise exception 'Invalid basket items' using errcode='22023'; end if;
      insert into public.saved_grocery_baskets(owner,client_id,title,position,settings)
      values(actor,basket.client_id,basket.title,basket.pos,basket.data-'items')
      on conflict(owner,client_id) do update set title=excluded.title,position=excluded.position,settings=excluded.settings,updated_at=now()
      returning id into related_id;
      delete from public.grocery_basket_items i where i.owner=actor and i.basket_id=related_id and not exists (
        select 1 from jsonb_array_elements(basket.data->'items') n(data) where n.data->>'id'=i.client_id);
      for entry,entry_order in select value,ordinality from jsonb_array_elements(basket.data->'items') with ordinality loop
        insert into public.grocery_basket_items(owner,basket_id,client_id,position,quantity,data)
        values(actor,related_id,entry->>'id',entry_order,(entry->>'quantity')::integer,entry-'quantity')
        on conflict(owner,basket_id,client_id) do update set position=excluded.position,quantity=excluded.quantity,data=excluded.data,updated_at=now();
      end loop;
    end loop;
  when 'preferences' then
    insert into public.user_preferences(owner,data) values(actor,payload)
    on conflict(owner) do update set data=excluded.data,updated_at=now();
  end case;
  update public.sync_metadata set revision=revision+1,updated_at=now() where owner=actor and kind=dataset returning revision into current_revision;
  return jsonb_build_object('revision',current_revision,'conflict',false);
end $$;

create function public.request_foodlens_deletion(expected_owner uuid, confirmation text) returns timestamptz
language plpgsql security definer set search_path = '' as $$
declare actor uuid := public.foodlens_owner(expected_owner);
  requested timestamptz;
begin
  if confirmation is distinct from 'DELETE' then raise exception 'Confirmation required' using errcode='22023'; end if;
  insert into public.account_settings(owner,deletion_requested_at) values(actor,now())
  on conflict(owner) do update set deletion_requested_at=coalesce(public.account_settings.deletion_requested_at,excluded.deletion_requested_at),updated_at=now()
  returning deletion_requested_at into requested;
  return requested;
end $$;

revoke all on function public.foodlens_owner(uuid), public.read_foodlens_dataset(uuid,text),
  public.save_foodlens_dataset(uuid,text,bigint,jsonb), public.request_foodlens_deletion(uuid,text) from public, anon, authenticated;
grant execute on function public.read_foodlens_dataset(uuid,text), public.save_foodlens_dataset(uuid,text,bigint,jsonb),
  public.request_foodlens_deletion(uuid,text) to authenticated;

commit;
