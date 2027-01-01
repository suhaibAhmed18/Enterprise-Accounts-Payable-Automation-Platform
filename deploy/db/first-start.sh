#!/bin/sh
# Runs once, when the database is empty. Two logins: the owner changes tables, the program only fills them.
set -eu
psql -v ON_ERROR_STOP=1 -v owner="$DB_OWNER_PASSWORD" -v app="$DB_APP_PASSWORD" -U postgres <<'SQL'
create role apex_owner login createdb password :'owner';
create role apex_app login password :'app';
create database apex owner apex_owner;
revoke connect on database apex from public;
grant connect on database apex to apex_app;
SQL
