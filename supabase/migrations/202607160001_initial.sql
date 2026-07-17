create extension if not exists pgmq;

create table if not exists public.analysis_jobs (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  reel_url text not null,
  status text not null check (status in ('queued', 'processing', 'needs_review', 'completed', 'failed')),
  stage text not null default 'Waiting for analysis',
  progress integer not null default 0 check (progress between 0 and 100),
  result jsonb,
  error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.user_places (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  google_place_id text not null,
  name text not null,
  formatted_address text not null,
  latitude double precision not null,
  longitude double precision not null,
  google_maps_uri text not null,
  primary_type text,
  dishes jsonb not null default '[]'::jsonb,
  cuisines jsonb not null default '[]'::jsonb,
  occasion_tags jsonb not null default '[]'::jsonb,
  reel_url text not null,
  creator_handle text,
  saved_at timestamptz not null default now(),
  unique (user_id, google_place_id)
);

create index if not exists analysis_jobs_user_created_idx
  on public.analysis_jobs (user_id, created_at desc);
create index if not exists user_places_user_saved_idx
  on public.user_places (user_id, saved_at desc);

alter table public.analysis_jobs enable row level security;
alter table public.user_places enable row level security;

drop policy if exists "Users read own analysis jobs" on public.analysis_jobs;
create policy "Users read own analysis jobs"
  on public.analysis_jobs for select
  using (auth.uid() = user_id);

drop policy if exists "Users read own saved places" on public.user_places;
create policy "Users read own saved places"
  on public.user_places for select
  using (auth.uid() = user_id);

do $$
begin
  perform pgmq.create('reel_analysis');
exception
  when unique_violation then null;
end $$;

create or replace function public.enqueue_reel_analysis(requested_job_id uuid)
returns bigint
language sql
security definer
set search_path = public, pgmq
as $$
  select pgmq.send('reel_analysis', jsonb_build_object('job_id', requested_job_id));
$$;

create or replace function public.dequeue_reel_analysis(visibility_seconds integer default 600)
returns table(message_id bigint, job_id uuid)
language sql
security definer
set search_path = public, pgmq
as $$
  select message.msg_id, (message.message->>'job_id')::uuid
  from pgmq.read('reel_analysis', visibility_seconds, 1) as message;
$$;

create or replace function public.ack_reel_analysis(requested_message_id bigint)
returns boolean
language sql
security definer
set search_path = public, pgmq
as $$
  select pgmq.delete('reel_analysis', requested_message_id);
$$;

revoke all on function public.enqueue_reel_analysis(uuid) from public, anon, authenticated;
revoke all on function public.dequeue_reel_analysis(integer) from public, anon, authenticated;
revoke all on function public.ack_reel_analysis(bigint) from public, anon, authenticated;
grant execute on function public.enqueue_reel_analysis(uuid) to service_role;
grant execute on function public.dequeue_reel_analysis(integer) to service_role;
grant execute on function public.ack_reel_analysis(bigint) to service_role;

do $$
begin
  alter publication supabase_realtime add table public.analysis_jobs;
exception
  when duplicate_object then null;
end $$;
