begin;
select version from public.tx_workspace where id=true for update;

with wanted(id,name,ord) as (values
 ('canal-barcelona','Barcelona',1),
 ('canal-sitges','Sitges',2),
 ('canal-mataro','Mataró',3),
 ('canal-rt-valles','RT Vallès',4),
 ('canal-sabadell','Sabadell',5),
 ('canal-cambrils','Cambrils',6),
 ('canal-global','Global',7),
 ('canal-castellar','Castellar',8),
 ('canal-baix-penedes','Baix Penedès',9),
 ('canal-garraf','Garraf',10),
 ('canal-llucmajor','Llucmajor',11),
 ('canal-vilafranca','Vilafranca',12),
 ('canal-malgrat-de-mar','Malgrat de Mar',13),
 ('canal-terrassa','Terrassa',14)
), base as (
 select coalesce(max(position),0) as maxpos from public.tx_records where kind='centrals'
)
insert into public.tx_records(kind,id,position,body)
select 'centrals', w.id, (select maxpos from base)+w.ord,
 jsonb_build_object(
  'id',w.id,'name',w.name,'status','active','available',true,
  'created',to_char(now() at time zone 'utc','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
  'updated',to_char(now() at time zone 'utc','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
 )
from wanted w
where not exists (
 select 1 from public.tx_records r
 where r.kind='centrals' and lower(r.body->>'name')=lower(w.name)
);

-- Si alguno ya existía con otro id, queda autorizado y disponible sin duplicarlo.
update public.tx_records r
set body = r.body || jsonb_build_object('status','active','available',true,
 'updated',to_char(now() at time zone 'utc','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
where r.kind='centrals'
 and lower(r.body->>'name') in ('barcelona','sitges','mataró','rt vallès','sabadell','cambrils','global','castellar','baix penedès','garraf','llucmajor','vilafranca','malgrat de mar','terrassa');

update public.tx_workspace set version=version+1 where id=true;
commit;

select position, body->>'name' as name, body->>'status' as status, body->>'available' as available
from public.tx_records where kind='centrals' order by position;
