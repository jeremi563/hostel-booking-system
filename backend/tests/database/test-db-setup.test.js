import assert from "node:assert/strict";
import test from "node:test";

import {
  isLocalDatabaseHost,
  isTestDatabaseName,
  resolveTestDatabaseConfig,
} from "../../scripts/test-db.js";

const localEnv = {
  PGHOST: "localhost",
  PGPORT: "5432",
  PGDATABASE: "campusstay",
  PGUSER: "campusstay_app",
  PGPASSWORD: "test-password",
};

test("derives an isolated test database from the configured database", () => {
  const config = resolveTestDatabaseConfig(localEnv);
  assert.equal(config.database, "campusstay_test");
  assert.equal(config.host, "localhost");
});

test("uses explicit test database environment variables", () => {
  const config = resolveTestDatabaseConfig({
    ...localEnv,
    TEST_PGDATABASE: "ci_campusstay_test",
  });
  assert.equal(config.database, "ci_campusstay_test");
});

test("accepts a local test-only connection URL", () => {
  const config = resolveTestDatabaseConfig({
    TEST_DATABASE_URL:
      "postgresql://campusstay_app:test-password@127.0.0.1:5432/campusstay_test",
  });
  assert.equal(config.database, "campusstay_test");
  assert.equal(config.host, "127.0.0.1");
});

test("rejects non-local test database hosts", () => {
  assert.throws(
    () =>
      resolveTestDatabaseConfig({
        ...localEnv,
        TEST_PGHOST: "db.example.com",
        TEST_PGDATABASE: "campusstay_test",
      }),
    /must be local/,
  );
});

test("rejects database names that are not isolated test databases", () => {
  assert.throws(
    () =>
      resolveTestDatabaseConfig({
        ...localEnv,
        TEST_PGDATABASE: "campusstay",
      }),
    /must end in _test/,
  );
  assert.throws(
    () =>
      resolveTestDatabaseConfig({
        ...localEnv,
        TEST_PGDATABASE: "campusstay_production_test",
      }),
    /production-like/,
  );
});

test("refuses to run in production mode", () => {
  assert.throws(
    () =>
      resolveTestDatabaseConfig({
        ...localEnv,
        NODE_ENV: "production",
      }),
    /disabled in production mode/,
  );
});

test("recognizes only local hosts and test-suffixed database names", () => {
  assert.equal(isLocalDatabaseHost("localhost"), true);
  assert.equal(isLocalDatabaseHost("127.0.0.1"), true);
  assert.equal(isLocalDatabaseHost("::1"), true);
  assert.equal(isLocalDatabaseHost("db.example.com"), false);
  assert.equal(isTestDatabaseName("campusstay_test"), true);
  assert.equal(isTestDatabaseName("campusstay"), false);
});
