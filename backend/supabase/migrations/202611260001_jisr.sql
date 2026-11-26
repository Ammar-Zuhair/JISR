-- Jisr application data. All access passes through the backend.
-- Idempotent and additive: no existing Supabase objects or data are dropped.
begin;
create table if not exists public.jisr_schema_migrations(version text primary key,applied_at timestamptz not null default now());
create table if not exists public.jisr_domains(id text primary key,name text not null,metadata jsonb not null default '{}');
create table if not exists public.jisr_users(
 id uuid primary key default gen_random_uuid(),name text not null check(length(name) between 1 and 80),
 email text not null unique check(email=lower(email)),password text not null,
 role text not null check(role in('graduate','company')),created_at timestamptz not null default now()
);
create table if not exists public.jisr_profiles(
 user_id uuid primary key references public.jisr_users(id) on delete cascade,
 major text not null default '',city text not null default '',bio text not null default '',
 domains jsonb not null default '[]' check(jsonb_typeof(domains)='array'),
 visible boolean not null default false,company text not null default ''
);
create table if not exists public.jisr_sessions(
 token text primary key,user_id uuid not null references public.jisr_users(id) on delete cascade,expires bigint not null
);
create index if not exists jisr_sessions_expiry_idx on public.jisr_sessions(expires);
create index if not exists jisr_sessions_user_idx on public.jisr_sessions(user_id);
create table if not exists public.jisr_attempts(
 id uuid primary key default gen_random_uuid(),user_id uuid not null references public.jisr_users(id) on delete cascade,
 domain text not null references public.jisr_domains(id),questions jsonb not null check(jsonb_typeof(questions)='array' and jsonb_array_length(questions)=10),
 answers jsonb not null default '{}' check(jsonb_typeof(answers)='object'),
 status text not null default 'active' check(status in('active','submitted')),
 score integer check(score between 0 and 100),source text not null check(source in('ai','bank')),
 created_at timestamptz not null default now(),submitted_at timestamptz,
 check((status='active' and score is null and submitted_at is null) or (status='submitted' and score is not null and submitted_at is not null))
);
create unique index if not exists jisr_active_attempt_idx on public.jisr_attempts(user_id,domain) where status='active';
create index if not exists jisr_attempts_user_idx on public.jisr_attempts(user_id,created_at desc);
create index if not exists jisr_qualified_idx on public.jisr_attempts(domain,score desc,user_id) where status='submitted' and score>=70;
create table if not exists public.jisr_paths(
 id uuid primary key default gen_random_uuid(),user_id uuid not null references public.jisr_users(id) on delete cascade,
 attempt_id uuid not null unique references public.jisr_attempts(id) on delete cascade,domain text not null references public.jisr_domains(id),
 steps jsonb not null check(jsonb_typeof(steps)='array'),completed jsonb not null default '[]' check(jsonb_typeof(completed)='array'),
 created_at timestamptz not null default now()
);
create index if not exists jisr_paths_user_idx on public.jisr_paths(user_id,created_at desc);
create table if not exists public.jisr_opportunities(
 id text primary key,company_id uuid references public.jisr_users(id) on delete cascade,
 title text not null,company text not null,company_en text not null default '',logo text not null default '',color text not null default 'orange',
 domain text not null references public.jisr_domains(id),type text not null check(type in('تدريب تعاوني','مشروع عملي','تدريب مهني','وظيفة مبتدئة')),
 location text not null,mode text not null check(mode in('حضوري','هجين','عن بُعد')),duration text not null,description text not null,
 requirements jsonb not null default '[]' check(jsonb_typeof(requirements)='array'),tags jsonb not null default '[]' check(jsonb_typeof(tags)='array'),
 demo boolean not null default false,created_at timestamptz not null default now(),
 check((demo and company_id is null) or (not demo and company_id is not null))
);
create index if not exists jisr_opportunities_company_idx on public.jisr_opportunities(company_id);
create index if not exists jisr_opportunities_domain_idx on public.jisr_opportunities(domain);
create table if not exists public.jisr_bookmarks(
 user_id uuid not null references public.jisr_users(id) on delete cascade,
 opportunity_id text not null references public.jisr_opportunities(id) on delete cascade,primary key(user_id,opportunity_id)
);
create table if not exists public.jisr_applications(
 id uuid primary key default gen_random_uuid(),user_id uuid not null references public.jisr_users(id) on delete cascade,
 opportunity_id text not null references public.jisr_opportunities(id) on delete cascade,note text not null default '',
 status text not null default 'pending' check(status in('pending','shortlisted','accepted','rejected','demo')),
 created_at timestamptz not null default now(),unique(user_id,opportunity_id)
);
create index if not exists jisr_applications_opportunity_idx on public.jisr_applications(opportunity_id);
create table if not exists public.jisr_shortlists(
 company_id uuid not null references public.jisr_users(id) on delete cascade,
 graduate_id uuid not null references public.jisr_users(id) on delete cascade,
 domain text not null references public.jisr_domains(id),created_at timestamptz not null default now(),primary key(company_id,graduate_id,domain)
);
create index if not exists jisr_shortlists_graduate_idx on public.jisr_shortlists(graduate_id);
-- RLS is enabled with no browser policies: anon and authenticated cannot read
-- password hashes, sessions, answers, profiles, or company data directly.
do $$
declare item text;
begin
 foreach item in array array['jisr_schema_migrations','jisr_domains','jisr_users','jisr_profiles','jisr_sessions','jisr_attempts','jisr_paths','jisr_opportunities','jisr_bookmarks','jisr_applications','jisr_shortlists'] loop
  execute format('alter table public.%I enable row level security',item);
  execute format('revoke all on table public.%I from public, anon, authenticated',item);
  execute format('grant select,insert,update,delete on table public.%I to service_role',item);
 end loop;
end $$;

create or replace function public.jisr_register_account(p_id uuid,p_name text,p_email text,p_password text,p_role text,p_major text,p_city text,p_domains jsonb,p_company text)
returns void language plpgsql set search_path=public,pg_temp as $$
begin
 if p_role not in('graduate','company') or (p_role='graduate' and (length(p_major)=0 or jsonb_array_length(p_domains)=0)) or (p_role='company' and length(p_company)=0) then raise exception using errcode='PT400',message='بيانات الحساب غير مكتملة.';end if;
 if exists(select 1 from jsonb_array_elements_text(p_domains) d where not exists(select 1 from jisr_domains where id=d)) then raise exception using errcode='PT400',message='مجال غير صالح.';end if;
 insert into jisr_users(id,name,email,password,role) values(p_id,p_name,p_email,p_password,p_role);
 insert into jisr_profiles(user_id,major,city,domains,company) values(p_id,p_major,p_city,p_domains,p_company);
end $$;
create or replace function public.jisr_update_profile(p_user_id uuid,p_name text,p_major text,p_city text,p_bio text,p_domains jsonb,p_visible boolean,p_company text)
returns void language plpgsql set search_path=public,pg_temp as $$
begin
 if exists(select 1 from jsonb_array_elements_text(p_domains) d where not exists(select 1 from jisr_domains where id=d)) then raise exception using errcode='PT400',message='مجال غير صالح.';end if;
 update jisr_users set name=p_name where id=p_user_id;
 update jisr_profiles set major=p_major,city=p_city,bio=p_bio,domains=p_domains,visible=p_visible,company=p_company where user_id=p_user_id;
end $$;
create or replace function public.jisr_open_assessment(p_user_id uuid,p_domain text,p_questions jsonb,p_source text)
returns jsonb language plpgsql set search_path=public,pg_temp as $$
declare attempt jisr_attempts;
begin
 perform pg_advisory_xact_lock(hashtextextended(p_user_id::text||':'||p_domain,0));
 select * into attempt from jisr_attempts where user_id=p_user_id and domain=p_domain and status='active';
 if found then return jsonb_build_object('attempt',to_jsonb(attempt),'resumed',true);end if;
 if not exists(select 1 from jisr_profiles p join jisr_users u on u.id=p.user_id where p.user_id=p_user_id and u.role='graduate' and p.domains ? p_domain) then raise exception using errcode='PT403',message='أضف المجال إلى ملفك أولاً.';end if;
 if exists(select 1 from jisr_attempts a cross join lateral jsonb_array_elements(a.questions) old_q cross join jsonb_array_elements(p_questions) new_q where a.user_id=p_user_id and a.domain=p_domain and (old_q->>'id'=new_q->>'id' or old_q->>'text'=new_q->>'text')) then raise exception using errcode='PT409',message='أسئلة سبق استخدامها. أعد المحاولة للحصول على تقييم جديد.';end if;
 insert into jisr_attempts(user_id,domain,questions,source) values(p_user_id,p_domain,p_questions,p_source) returning * into attempt;
 return jsonb_build_object('attempt',to_jsonb(attempt),'resumed',false);
end $$;
create or replace function public.jisr_submit_assessment(p_user_id uuid,p_attempt_id uuid,p_answers jsonb,p_steps jsonb)
returns jsonb language plpgsql set search_path=public,pg_temp as $$
declare attempt jisr_attempts;question_count integer;correct_count integer;
begin
 select * into attempt from jisr_attempts where id=p_attempt_id and user_id=p_user_id for update;
 if not found then raise exception using errcode='PT404',message='التقييم غير موجود.';end if;
 if attempt.status='submitted' then return to_jsonb(attempt);end if;
 question_count:=jsonb_array_length(attempt.questions);
 if jsonb_typeof(p_answers) is distinct from 'object' then raise exception using errcode='PT400',message='إجابات غير صالحة.';end if;
 if (select count(*) from jsonb_each(p_answers))<>question_count or exists(select 1 from jsonb_each(p_answers) a where a.key !~ '^(0|[1-9][0-9]*)$' or length(a.key)>2 or jsonb_typeof(a.value)<>'number' or a.value::text !~ '^[0-3]$') then raise exception using errcode='PT400',message='أجب عن جميع الأسئلة بإجابات صالحة.';end if;
 if exists(select 1 from jsonb_each(p_answers) a where a.key::integer>=question_count) then raise exception using errcode='PT400',message='رقم السؤال غير صالح.';end if;
 select count(*) into correct_count from jsonb_array_elements(attempt.questions) with ordinality q(value,n) where p_answers->>((q.n-1)::text)=q.value->>'correct';
 update jisr_attempts set answers=p_answers,score=round(correct_count*100.0/question_count),status='submitted',submitted_at=now() where id=attempt.id returning * into attempt;
 insert into jisr_paths(user_id,attempt_id,domain,steps) values(p_user_id,attempt.id,attempt.domain,p_steps);
 return to_jsonb(attempt);
end $$;
create or replace function public.jisr_toggle_bookmark(p_user_id uuid,p_opportunity_id text)
returns boolean language plpgsql set search_path=public,pg_temp as $$
begin
 perform pg_advisory_xact_lock(hashtextextended(p_user_id::text||':bookmark:'||p_opportunity_id,0));
 if not exists(select 1 from jisr_opportunities where id=p_opportunity_id) then raise exception using errcode='PT404',message='الفرصة غير موجودة.';end if;
 delete from jisr_bookmarks where user_id=p_user_id and opportunity_id=p_opportunity_id;
 if found then return false;end if;
 insert into jisr_bookmarks(user_id,opportunity_id) values(p_user_id,p_opportunity_id);return true;
end $$;
create or replace function public.jisr_apply(p_user_id uuid,p_opportunity_id text,p_note text)
returns jsonb language plpgsql set search_path=public,pg_temp as $$
declare opportunity jisr_opportunities;application jisr_applications;
begin
 select * into opportunity from jisr_opportunities where id=p_opportunity_id;
 if not found then raise exception using errcode='PT404',message='الفرصة غير موجودة.';end if;
 if not exists(select 1 from jisr_attempts where user_id=p_user_id and domain=opportunity.domain and status='submitted' and score>=70) then raise exception using errcode='PT403',message='اجتز تقييم المجال بدرجة 70 فأعلى قبل التقديم.';end if;
 insert into jisr_applications(user_id,opportunity_id,note,status) values(p_user_id,p_opportunity_id,p_note,case when opportunity.demo then 'demo' else 'pending' end) returning * into application;
 return jsonb_build_object('id',application.id,'demo',opportunity.demo);
end $$;
create or replace function public.jisr_toggle_shortlist(p_company_id uuid,p_graduate_id uuid,p_domain text)
returns boolean language plpgsql set search_path=public,pg_temp as $$
begin
 perform pg_advisory_xact_lock(hashtextextended(p_company_id::text||':shortlist:'||p_graduate_id::text||':'||p_domain,0));
 if not exists(select 1 from jisr_attempts a join jisr_profiles p on p.user_id=a.user_id join jisr_users u on u.id=p.user_id where a.user_id=p_graduate_id and a.domain=p_domain and a.score>=70 and a.status='submitted' and p.visible and u.role='graduate') then raise exception using errcode='PT404',message='المرشح غير متاح أو غير مؤهل.';end if;
 delete from jisr_shortlists where company_id=p_company_id and graduate_id=p_graduate_id and domain=p_domain;
 if found then return false;end if;
 insert into jisr_shortlists(company_id,graduate_id,domain) values(p_company_id,p_graduate_id,p_domain);return true;
end $$;
create or replace function public.jisr_candidates(p_company_id uuid,p_domain text default '',p_q text default '',p_min integer default 70)
returns table(id uuid,name text,major text,city text,bio text,domain text,score integer,assessed_at timestamptz,shortlisted boolean)
language sql stable set search_path=public,pg_temp as $$
 with ranked as(select a.*,row_number() over(partition by a.user_id,a.domain order by a.score desc,a.submitted_at desc,a.id) as rank from jisr_attempts a where a.status='submitted' and a.score>=greatest(70,least(100,p_min)))
 select u.id,u.name,p.major,p.city,p.bio,a.domain,a.score,a.submitted_at,exists(select 1 from jisr_shortlists s where s.company_id=p_company_id and s.graduate_id=u.id and s.domain=a.domain)
 from ranked a join jisr_users u on u.id=a.user_id join jisr_profiles p on p.user_id=u.id
 where a.rank=1 and u.role='graduate' and p.visible and (p_domain='' or a.domain=p_domain)
 and (p_q='' or strpos(lower(u.name||' '||p.major||' '||p.city),lower(p_q))>0)
 order by a.score desc,u.name;
$$;
create or replace function public.jisr_update_application(p_company_id uuid,p_application_id uuid,p_status text)
returns boolean language plpgsql set search_path=public,pg_temp as $$
begin
 if p_status not in('pending','shortlisted','accepted','rejected') then raise exception using errcode='PT400',message='حالة غير صالحة.';end if;
 update jisr_applications a set status=p_status from jisr_opportunities o where a.id=p_application_id and o.id=a.opportunity_id and o.company_id=p_company_id and not o.demo;
 return found;
end $$;
-- Restrict only this application's functions. Do not change other project grants.
do $$
declare fn record;
begin
 for fn in select p.oid::regprocedure as signature from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname in('jisr_register_account','jisr_update_profile','jisr_open_assessment','jisr_submit_assessment','jisr_toggle_bookmark','jisr_apply','jisr_toggle_shortlist','jisr_candidates','jisr_update_application') loop
  execute format('revoke all on function %s from public,anon,authenticated',fn.signature);
  execute format('grant execute on function %s to service_role',fn.signature);
 end loop;
end $$;
insert into public.jisr_schema_migrations(version) values('202611260001') on conflict do nothing;
notify pgrst,'reload schema';
commit;
