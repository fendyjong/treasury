-- The files attached to the records of other parts. Their content is on the disk, under the id.
create table files (
  -- Made by the code: the file is on the disk before its row is here.
  id uuid primary key,
  created_at timestamptz not null default now(),
  -- The first two words of the record's actions, for example books.entry. The record is in another part's table.
  record_kind text not null,
  record_id uuid not null,
  -- As the user's device named it, for showing only.
  name text not null check (char_length(name) between 1 and 200),
  type text not null check (type in ('application/pdf', 'image/jpeg', 'image/png', 'image/webp')),
  size integer not null check (size > 0),
  sha256 bytea not null,
  uploaded_by uuid not null references users
);

create index files_record on files (record_kind, record_id);
