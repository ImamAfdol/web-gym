alter table public.user_home_states
  add column if not exists chat_messages jsonb not null default '[]'::jsonb,
  add column if not exists nutrition_chat_messages jsonb not null default '[]'::jsonb;
