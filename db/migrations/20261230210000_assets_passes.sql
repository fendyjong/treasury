-- Whose books the asset left with this version; null for a version that is no pass. The record itself says so too.
alter table asset_versions add column passed_from uuid null references taxpayers;

create index asset_versions_passed_from on asset_versions (passed_from) where passed_from is not null;
