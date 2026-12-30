-- The papers of a person or a business, and those of a household. Their scans are files of `documents.personal` and
-- `documents.household`.
create table documents (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  taxpayer_id uuid null references taxpayers,
  household_id uuid null references households,
  -- One of `src/modules/documents/kinds.ts`.
  kind text not null,
  name text null check (char_length(name) between 1 and 100),
  number text null check (char_length(number) between 1 and 100),
  issued_on date null,
  expires_on date null,
  notes text null check (char_length(notes) between 1 and 1000),
  -- A renewed card is a new document, and the one before is old: nobody is reminded of it.
  is_old boolean not null default false,
  added_by uuid not null references users,
  constraint documents_one_side check (num_nonnulls(taxpayer_id, household_id) = 1),
  constraint documents_other_named check (kind <> 'other' or name is not null),
  constraint documents_issued_first check (issued_on <= expires_on)
);

create index documents_taxpayer on documents (taxpayer_id);
create index documents_household on documents (household_id);

insert into access_actions (name, scope) values
  ('documents.personal.view', 'taxpayer'),
  ('documents.personal.create', 'taxpayer'),
  ('documents.personal.edit', 'taxpayer'),
  ('documents.personal.delete', 'taxpayer'),
  ('documents.household.view', 'household'),
  ('documents.household.create', 'household'),
  ('documents.household.edit', 'household'),
  ('documents.household.delete', 'household');
