-- Facts about this database itself. Feature tables arrive in later migrations.
CREATE TABLE app_meta (
  key text PRIMARY KEY,
  value text NOT NULL
);
