-- What a request of the kind `sign_in_reset` needs besides: the device that asked, known by the hash of its cookie's token,
-- the hash of the code that the people asked type, and from when the reset can be used, set when it is approved.
-- `ended_at` is set when it was used, stopped or withdrawn.
create table access_resets (
  request_id uuid primary key references access_requests,
  token_hash bytea not null unique,
  code_hash bytea not null,
  usable_from timestamptz null,
  ended_at timestamptz null
);
