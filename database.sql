-- Execute once in a NEW dedicated Supabase project. No public table access.
create table if not exists public.astra_wallets(user_id uuid primary key references auth.users(id) on delete cascade,credits integer not null default 1 check(credits>=0));
create table if not exists public.astra_reservations(id uuid primary key,user_id uuid not null references auth.users(id) on delete cascade,created_at timestamptz not null default now(),state text not null default 'reserved' check(state in ('reserved','spent','restored')));
create table if not exists public.astra_daily(day date primary key,num integer not null default 0 check(num>=0));
create table if not exists public.astra_payments(session_id text primary key,user_id uuid not null references auth.users(id),credits integer not null check(credits>0),created_at timestamptz default now());
alter table public.astra_wallets enable row level security;
alter table public.astra_reservations enable row level security;
alter table public.astra_daily enable row level security;
alter table public.astra_payments enable row level security;
revoke all on public.astra_wallets,public.astra_reservations,public.astra_daily,public.astra_payments from anon,authenticated,public;
grant select,insert,update on public.astra_wallets,public.astra_reservations,public.astra_daily,public.astra_payments to service_role;
create or replace function public.astra_balance(p_user uuid) returns integer language plpgsql security invoker set search_path='' as $$ declare b integer; begin insert into public.astra_wallets(user_id) values(p_user) on conflict do nothing; select credits into b from public.astra_wallets where user_id=p_user;return b;end;$$;
create or replace function public.astra_reserve(p_user uuid,p_id uuid,p_daily_limit integer) returns text language plpgsql security invoker set search_path='' as $$ declare b integer;d date := (now() at time zone 'UTC')::date; n integer;begin
insert into public.astra_wallets(user_id) values(p_user) on conflict do nothing;select credits into b from public.astra_wallets where user_id=p_user for update;if b<1 then return 'empty';end if;
insert into public.astra_daily(day) values(d) on conflict do nothing;select num into n from public.astra_daily where day=d for update;if n>=p_daily_limit then return 'limit';end if;
update public.astra_wallets set credits=credits-1 where user_id=p_user;update public.astra_daily set num=num+1 where day=d;insert into public.astra_reservations(id,user_id) values(p_id,p_user);return 'ok';end;$$;
create or replace function public.astra_finish(p_id uuid,p_success boolean) returns boolean language plpgsql security invoker set search_path='' as $$ declare u uuid;begin
update public.astra_reservations set state=case when p_success then 'spent' else 'restored' end where id=p_id and state='reserved' returning user_id into u;
if u is not null and not p_success then update public.astra_wallets set credits=credits+1 where user_id=u;end if;return u is not null;end;$$;
create or replace function public.astra_fulfill(p_user uuid,p_session text,p_credits integer) returns boolean language plpgsql security invoker set search_path='' as $$ declare s text;begin
insert into public.astra_payments(session_id,user_id,credits) values(p_session,p_user,p_credits) on conflict do nothing returning session_id into s;if s is null then return false;end if;
insert into public.astra_wallets(user_id,credits) values(p_user,1+p_credits) on conflict(user_id) do update set credits=public.astra_wallets.credits+p_credits;return true;end;$$;
revoke execute on function public.astra_balance(uuid),public.astra_reserve(uuid,uuid,integer),public.astra_finish(uuid,boolean),public.astra_fulfill(uuid,text,integer) from public,anon,authenticated;
grant execute on function public.astra_balance(uuid),public.astra_reserve(uuid,uuid,integer),public.astra_finish(uuid,boolean),public.astra_fulfill(uuid,text,integer) to service_role;
