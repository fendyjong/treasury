-- Nobody objects to a request any more. The outcome `objected` stays: old requests have it, and a reset that its person
-- stops is closed with it.
alter table access_requests drop column objected_at;
