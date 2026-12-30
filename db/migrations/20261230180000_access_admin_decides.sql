-- Whether an admin's answer alone decides the request, and nobody's when nobody is asked. Set when the request is made and
-- never changed.
alter table access_requests add column admin_decides boolean not null default false;
