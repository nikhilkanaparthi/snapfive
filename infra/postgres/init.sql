-- Local dev only. The API connects as snap5_app: a LOGIN role that does NOT own
-- tables and has NOBYPASSRLS, so row-level security always applies to it.
CREATE ROLE snap5_app LOGIN PASSWORD 'snap5_app_dev' NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE;
GRANT CONNECT ON DATABASE snap5 TO snap5_app;
CREATE ROLE snap5_worker LOGIN PASSWORD 'snap5_worker_dev' NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE;
GRANT CONNECT ON DATABASE snap5 TO snap5_worker;
