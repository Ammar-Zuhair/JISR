-- Keep domain display/default selection consistent across both applications.
begin;
alter table public.jisr_domains add column if not exists sort_order smallint not null default 0;
update public.jisr_domains set sort_order=case id when 'frontend' then 1 when 'data' then 2 when 'design' then 3 when 'marketing' then 4 else 100 end;
insert into public.jisr_schema_migrations(version) values('202611260003') on conflict do nothing;
notify pgrst,'reload schema';
commit;
