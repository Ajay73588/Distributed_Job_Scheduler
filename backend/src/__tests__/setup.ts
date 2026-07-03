// Runs before every test file. Sets required env vars so any module that
// calls getEnv() (which reads process.env once and caches) doesn't crash
// the test process at import time.
process.env.NODE_ENV ??= "test";
process.env.DATABASE_URL ??= "postgresql://test:test@localhost:5432/test_db";
process.env.JWT_ACCESS_SECRET ??= "test-access-secret-at-least-32-characters-long";
process.env.JWT_REFRESH_SECRET ??= "test-refresh-secret-at-least-32-characters-long";
process.env.LOG_LEVEL ??= "silent";
