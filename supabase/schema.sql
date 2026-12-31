-- The tables behind CubeMetrics accounts. Paste all of this into the SQL editor of the Supabase
-- project and run it. Running it again changes nothing that is already there.

create sequence if not exists public.changes;

create table if not exists public.solves (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  key text not null check (length(key) between 3 and 64),
  device text not null check (length(device) between 1 and 64),
  deleted boolean not null default false,
  solve jsonb check (pg_column_size(solve) < 150000),
  analysis jsonb check (pg_column_size(analysis) < 500000),
  seq bigint not null default 0,
  primary key (user_id, key),
  check (deleted = (solve is null))
);
create index if not exists solves_in_order on public.solves (user_id, seq);

create table if not exists public.documents (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (name in ('settings', 'training')),
  data jsonb not null check (pg_column_size(data) < 1000000),
  primary key (user_id, name)
);

-- Each write gets the next number, so a computer can ask for what is newer than the last number it
-- saw. The lock makes one person's writes finish in the order of their numbers: without it a slow
-- write could appear behind a number another computer has already passed, and never be fetched.
create or replace function public.number_change() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(new.user_id::text, 0));
  new.seq := nextval('public.changes');
  return new;
end $$;
revoke execute on function public.number_change() from public, anon, authenticated;

drop trigger if exists number_change on public.solves;
create trigger number_change before insert or update on public.solves
  for each row execute function public.number_change();

-- People see and change only their own rows.
alter table public.solves enable row level security;
alter table public.documents enable row level security;

drop policy if exists own_solves on public.solves;
create policy own_solves on public.solves for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy if exists own_documents on public.documents;
create policy own_documents on public.documents for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

revoke all on public.solves, public.documents from anon, authenticated;
grant select, insert, update on public.solves, public.documents to authenticated;
revoke all on sequence public.changes from anon, authenticated;

-- "Delete my data": removes the account itself, and the rows above go with it.
create or replace function public.delete_my_data() returns void
language sql security definer set search_path = '' as $$
  delete from auth.users where id = auth.uid();
$$;
revoke execute on function public.delete_my_data() from public, anon;
grant execute on function public.delete_my_data() to authenticated;
