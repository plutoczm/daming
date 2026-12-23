-- Runs once on an empty PostgreSQL volume. Runtime services never receive
-- the bootstrap administrator's password.
\getenv app_password AUDIT_DB_PASSWORD
CREATE ROLE audit LOGIN PASSWORD :'app_password';
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT USAGE, CREATE ON SCHEMA public TO audit;
