-- Extra databases for local development (runs once, when the Postgres volume is first created).
--   lumio_test   API test suite (services/api/tests, TEST_DATABASE_URL)
--   lumio_migr   empty database for the Alembic migration test (TEST_MIGRATION_DATABASE_URL, tests/integration/test_migrations.py)
-- An existing volume keeps its databases: `docker compose -f infra/docker-compose.yml down -v` to re-run this.
CREATE DATABASE lumio_test OWNER lumio;
CREATE DATABASE lumio_migr OWNER lumio;
