-- Whom people ask about their data here. The privacy page shows it to everybody who is signed in.
alter table app.settings add column privacy_contact text check (privacy_contact = lower(privacy_contact));
