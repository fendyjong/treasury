-- A user's conversations with the assistant. Nobody else reads them, so everything that was said is encrypted with
-- SECRET_KEY.
create table assistant_conversations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users,
  title_sealed bytea not null,
  created_at timestamptz not null default now()
);

create index assistant_conversations_user on assistant_conversations (user_id, created_at desc);

-- The questions and the answers in their order. An answer holds what was read for it, never what was found there.
create table assistant_messages (
  conversation_id uuid not null references assistant_conversations on delete cascade,
  position integer not null,
  content_sealed bytea not null,
  primary key (conversation_id, position)
);

insert into access_actions (name, scope) values ('assistant.chat.use', 'household');
