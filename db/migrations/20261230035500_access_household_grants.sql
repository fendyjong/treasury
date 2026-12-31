-- A grant can also be for one record of a household, such as one of its documents, and never for the household itself.
alter table access_grants
  alter column taxpayer_id drop not null,
  add column household_id uuid null references households,
  add constraint access_grants_one_side check (num_nonnulls(taxpayer_id, household_id) = 1),
  add constraint access_grants_household_record check (household_id is null or record_id is not null);
