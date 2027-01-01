drop table app.saml_assertions;
drop table app.sign_in_attempts;
-- These sessions could not be told from sessions with a password any more.
delete from app.sessions where signed_in_with <> 'password';
alter table app.sessions drop constraint sessions_provider, drop column provider_id;
drop table app.identities;
drop table app.sign_in_providers;
