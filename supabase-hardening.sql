-- Chart School: security hardening (2026-12-16). Run once in Supabase → SQL Editor.
-- Safe to run more than once.

-- 1. Cap the size of one person's saved progress at 1 MB.
--    Real progress is a few hundred KB at most; this stops a bot account from filling the free database.
--    NOT VALID = existing rows are left alone, every new save is checked.
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'progress_s_size') then
    alter table public.progress add constraint progress_s_size check (octet_length(s) <= 1000000) not valid;
  end if;
end $$;

-- 2. Make sure row security is on and nobody but the owner can touch a row.
alter table public.progress enable row level security;
revoke all on table public.progress from anon;

-- 3. Show the rules that are live, so you can check there is nothing extra (expect exactly 3 "own progress" rows).
select policyname, cmd, roles, qual, with_check from pg_policies where schemaname = 'public' and tablename = 'progress';
