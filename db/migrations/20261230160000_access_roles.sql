-- What a user may do in their own household: an admin sets roles and gives access, a manager changes what the household
-- holds, a reader only reads it.
alter table users add column role text not null default 'reader' check (role in ('admin', 'manager', 'reader'));

insert into access_actions (name, scope) values ('access.user.role', 'household');
