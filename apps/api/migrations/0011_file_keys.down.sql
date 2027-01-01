-- Files that were kept encrypted cannot be read any more without their key, so this stops when there are any.
do $$ begin
  if exists (select 1 from app.files where key is not null) then raise exception 'There are encrypted files. Restore a backup from before the update instead.'; end if;
end $$;
alter table app.files drop column key;
