-- The mark of a server admin, who manages people for the whole server. It opens no book, document or asset.
alter table users add column server_admin boolean not null default false;
