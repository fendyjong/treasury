alter table books_lines add column asset_id uuid null references assets;

create index books_lines_asset on books_lines (asset_id);
