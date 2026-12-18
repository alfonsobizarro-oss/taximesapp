-- Comunicación con la central 2026-12-18: persistencia de centrales autorizadas.
-- Sin esta migración, las centrales se perderían al recargar
-- porque tx_records es una lista cerrada de colecciones. Aditiva y reversible
-- en la práctica: no borra datos; las colecciones nuevas empiezan vacías.
begin;
alter table public.tx_records drop constraint if exists tx_records_kind_check;
alter table public.tx_records add constraint tx_records_kind_check
  check(kind in ('users','members','incidents','shifts','messages','documents','polls','notifications','audit','coverageRequests','locations','handovers','pushSubscriptions','centrals'));

create or replace function public.tx_load() returns jsonb language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object('version', w.version, 'initialized',w.initialized,'owner_email',w.owner_email,'state',
    jsonb_build_object('categories',w.categories) ||
    (select jsonb_object_agg(k,coalesce((select jsonb_agg(r.body order by r.position) from public.tx_records r where r.kind=k),'[]'::jsonb))
      from unnest(array['users','members','incidents','shifts','messages','documents','polls','notifications','audit','coverageRequests','locations','handovers','pushSubscriptions','centrals']) as k))
  from public.tx_workspace w where w.id=true;
$$;

create or replace function public.tx_commit(expected_version bigint, next_state jsonb) returns bigint
language plpgsql security invoker set search_path = '' as $$
declare current_version bigint; collection text; next_version bigint;
begin
  select version into current_version from public.tx_workspace where id=true for update;
  if current_version <> expected_version then raise exception 'TX_CONFLICT'; end if;
  foreach collection in array array['users','members','incidents','shifts','messages','documents','polls','notifications','audit','coverageRequests','locations','handovers','pushSubscriptions','centrals'] loop
    if jsonb_typeof(coalesce(next_state->collection,'[]'::jsonb)) is distinct from 'array' then raise exception 'TX_INVALID_STATE'; end if;
    delete from public.tx_records r where kind=collection and not exists(select 1 from jsonb_array_elements(coalesce(next_state->collection,'[]'::jsonb)) e where e->>'id'=r.id);
    insert into public.tx_records(kind,id,position,body)
      select collection,e.value->>'id',e.ordinality::integer,e.value from jsonb_array_elements(coalesce(next_state->collection,'[]'::jsonb)) with ordinality e
    on conflict(kind,id) do update set position=excluded.position,body=excluded.body
      where tx_records.position is distinct from excluded.position or tx_records.body is distinct from excluded.body;
  end loop;
  update public.tx_workspace set version=version+1,initialized=true,categories=next_state->'categories' where id=true returning version into next_version;
  return next_version;
end $$;
commit;
