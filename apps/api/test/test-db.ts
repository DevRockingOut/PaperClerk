// A separate database so tests never touch dev data. CI publishes Postgres on the same port.
export const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL ??
  "postgresql://paperclerk:paperclerk@localhost:5433/paperclerk_test";
