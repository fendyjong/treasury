create table assets (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  taxpayer_id uuid not null references taxpayers,
  current_version integer not null,
  -- Shows when the last versions were taken out and the number set back.
  seal bytea not null
);

create index assets_taxpayer on assets (taxpayer_id);

create table asset_versions (
  asset_id uuid not null references assets,
  version integer not null,
  -- The record as a JSON object, exactly as it was sealed.
  data text not null,
  saved_by uuid not null references users,
  saved_at timestamptz not null,
  -- The fingerprint of the version before; null for the first one.
  previous bytea null,
  fingerprint bytea not null,
  primary key (asset_id, version)
);

create trigger asset_versions_kept before update or delete on asset_versions
  for each row execute function books_keep_history();

insert into access_actions (name) values
  ('assets.asset.view'),
  ('assets.asset.create'),
  ('assets.asset.edit');
