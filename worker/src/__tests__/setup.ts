process.env.NODE_ENV ??= "test";
process.env.DATABASE_URL ??= "postgresql://test:test@localhost:5432/test_db";
process.env.WORKER_QUEUE_IDS ??= "queue-1";
process.env.LOG_LEVEL ??= "silent";
