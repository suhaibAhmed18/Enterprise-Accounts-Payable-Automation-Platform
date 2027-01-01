-- Each file is encrypted with a key of its own. The key lies here, sealed with MASTER_KEY, so a copy of the folder or the bucket alone is
-- worth nothing, and a new MASTER_KEY does not mean writing every file again. Files from before have none and stay readable.
alter table app.files add column key bytea;
