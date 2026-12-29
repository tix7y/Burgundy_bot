-- Burgundy Bot database schema
-- Apply this file only to the dedicated Burgundy Supabase project.

create table if not exists public.telegram_users (
  telegram_id bigint primary key,
  username text,
  first_name text not null,
  telegram_language_code text,
  language_code text not null default 'en',
  language_override text,
  is_blocked boolean not null default false,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);

create index if not exists telegram_users_last_seen_idx
  on public.telegram_users (last_seen_at desc);
create index if not exists telegram_users_language_idx
  on public.telegram_users (language_code);

alter table public.telegram_users enable row level security;
revoke all on table public.telegram_users from anon, authenticated;
-- Only the server-side service role can access this table.
-- Never expose SUPABASE_SERVICE_ROLE_KEY to the browser or Mini App.

comment on table public.telegram_users is
  'Telegram bot users. Accessed only by the trusted server-side bot using the service role key.';