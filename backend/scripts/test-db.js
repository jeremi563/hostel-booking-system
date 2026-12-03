import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { isIP } from "node:net";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import dotenv from "dotenv";
import pg from "pg";

const scriptDirectory = dirname(fileURLToPath(import.meta.url));
const backendDirectory = resolve(scriptDirectory, "..");
const repositoryDirectory = resolve(backendDirectory, "..");
const migrationDirectory = resolve(repositoryDirectory, "database/migrations");
const { Client } = pg;

dotenv.config({
  path: resolve(repositoryDirectory, ".env"),
  quiet: true,
});

export function isLocalDatabaseHost(host) {
  if (typeof host !== "string" || host.length === 0) {
    return false;
  }

  if (host.startsWith("/")) {
    return true;
  }

  const normalizedHost = host.replace(/^\[|\]$/g, "").toLowerCase();
  if (normalizedHost === "localhost" || normalizedHost === "::1") {
    return true;
  }

  return isIP(normalizedHost) === 4 && normalizedHost.startsWith("127.");
}

export function isTestDatabaseName(database) {
  return (
    typeof database === "string" &&
    /^[a-z0-9][a-z0-9_]*_test$/i.test(database) &&
    !/(^|[_-])(?:prod|production)(?:[_-]|$)/i.test(database)
  );
}

export function resolveTestDatabaseConfig(env = process.env) {
  if (env.NODE_ENV === "production") {
    throw new Error("Database integration tests are disabled in production mode.");
  }

  let host;
  let port;
  let database;
  let user;
  let password;
  let sslMode;

  if (env.TEST_DATABASE_URL) {
    let url;
    try {
      url = new URL(env.TEST_DATABASE_URL);
    } catch {
      throw new Error("TEST_DATABASE_URL must be a valid PostgreSQL URL.");
    }

    if (!["postgres:", "postgresql:"].includes(url.protocol)) {
      throw new Error("TEST_DATABASE_URL must use the PostgreSQL protocol.");
    }

    host = url.hostname.replace(/^\[|\]$/g, "");
    port = url.port || env.TEST_PGPORT || env.PGPORT || "5432";
    database = decodeURIComponent(url.pathname.slice(1));
    user = decodeURIComponent(url.username) || env.TEST_PGUSER || env.PGUSER;
    password =
      decodeURIComponent(url.password) || env.TEST_PGPASSWORD || env.PGPASSWORD;
    sslMode = url.searchParams.get("sslmode") ?? env.TEST_PGSSLMODE ?? "";
  } else {
    host = env.TEST_PGHOST ?? env.PGHOST;
    port = env.TEST_PGPORT ?? env.PGPORT ?? "5432";
    const configuredDatabase = env.PGDATABASE;
    database =
      env.TEST_PGDATABASE ??
      (configuredDatabase
        ? /_test$/i.test(configuredDatabase)
          ? configuredDatabase
          : `${configuredDatabase}_test`
        : undefined);
    user = env.TEST_PGUSER ?? env.PGUSER;
    password = env.TEST_PGPASSWORD ?? env.PGPASSWORD;
    sslMode = env.TEST_PGSSLMODE ?? env.PGSSLMODE ?? "";
  }

  if (!isLocalDatabaseHost(host)) {
    throw new Error(
      "Test database host must be local; production and remote hosts are refused.",
    );
  }

  if (!isTestDatabaseName(database)) {
    throw new Error(
      "The test database name must end in _test and must not be production-like.",
    );
  }

  const numericPort = Number(port);
  if (!Number.isInteger(numericPort) || numericPort < 1 || numericPort > 65535) {
    throw new Error("A valid PostgreSQL test port is required.");
  }

  if (!user || !password) {
    throw new Error("PostgreSQL test user and password are required.");
  }

  return {
    host,
    port: numericPort,
    database,
    user,
    password,
    sslMode,
  };
}

function toClientConfig(config, database = config.database) {
  return {
    host: config.host,
    port: config.port,
    database,
    user: config.user,
    password: config.password,
    ssl: config.sslMode === "require" ? { rejectUnauthorized: true } : false,
    connectionTimeoutMillis: 5000,
  };
}

async function ensureTestDatabase(config) {
  const targetClient = new Client(toClientConfig(config));
  try {
    await targetClient.connect();
    return;
  } catch (error) {
    if (error.code !== "3D000") {
      throw error;
    }
  } finally {
    await targetClient.end();
  }

  const client = new Client(toClientConfig(config, "postgres"));
  await client.connect();

  try {
    const result = await client.query(
      "SELECT 1 FROM pg_database WHERE datname = $1",
      [config.database],
    );
    if (result.rowCount === 0) {
      await client.query(`CREATE DATABASE "${config.database}"`);
    }
  } catch (error) {
    if (error.code !== "42P04") {
      throw error;
    }
  } finally {
    await client.end();
  }
}

async function truncateTestDatabase(config) {
  const client = new Client(toClientConfig(config));
  await client.connect();
  try {
    await client.query(
      "TRUNCATE auth_sessions, mpesa_transactions, payments, bookings, rooms, hostels, users CASCADE",
    );
  } finally {
    await client.end();
  }
}

async function applyMigrations(config) {
  const client = new Client(toClientConfig(config));
  await client.connect();

  try {
    await client.query(`
      CREATE TABLE IF NOT EXISTS campusstay_schema_migrations (
        filename text PRIMARY KEY,
        applied_at timestamptz NOT NULL DEFAULT now()
      )
    `);

    const migrationFiles = (await readdir(migrationDirectory))
      .filter((filename) => filename.endsWith(".sql"))
      .sort();
    if (migrationFiles.length === 0) {
      throw new Error("No database migration files were found.");
    }

    for (const filename of migrationFiles) {
      const applied = await client.query(
        "SELECT 1 FROM campusstay_schema_migrations WHERE filename = $1",
        [filename],
      );
      if (applied.rowCount > 0) {
        continue;
      }

      if (filename === "001_initial_schema.sql") {
        const existingTables = await client.query(`
          SELECT tablename
          FROM pg_tables
          WHERE schemaname = 'public'
            AND tablename IN (
              'users', 'hostels', 'rooms', 'bookings', 'payments',
              'mpesa_transactions'
            )
        `);

        if (existingTables.rowCount === 6) {
          await client.query(
            "INSERT INTO campusstay_schema_migrations (filename) VALUES ($1)",
            [filename],
          );
          continue;
        }

        if (existingTables.rowCount > 0) {
          throw new Error(
            "The local test database has a partial schema; inspect it before running tests.",
          );
        }
      }

      const migration = await readFile(
        resolve(migrationDirectory, filename),
        "utf8",
      );
      await client.query("BEGIN");
      try {
        await client.query(migration);
        await client.query(
          "INSERT INTO campusstay_schema_migrations (filename) VALUES ($1)",
          [filename],
        );
        await client.query("COMMIT");
      } catch (error) {
        try {
          await client.query("ROLLBACK");
        } catch (rollbackError) {
          error.rollbackError = rollbackError;
        }
        throw error;
      }
    }
  } finally {
    await client.end();
  }
}

async function runDatabaseTests() {
  const config = resolveTestDatabaseConfig();
  await ensureTestDatabase(config);
  await applyMigrations(config);

  const transactionMode = process.argv.includes("--transactions");
  const testDirectory = transactionMode
    ? resolve(repositoryDirectory, "members/member-07-transactions/tests")
    : resolve(backendDirectory, "tests/database");
  const testFiles = (await readdir(testDirectory))
    .filter((filename) => filename.endsWith(".test.js"))
    .map((filename) => resolve(testDirectory, filename));
  if (testFiles.length === 0) {
    throw new Error("No database test files were found.");
  }

  await truncateTestDatabase(config);
  const testEnvironment = {
    ...process.env,
    PGHOST: config.host,
    PGPORT: String(config.port),
    PGDATABASE: config.database,
    PGUSER: config.user,
    PGPASSWORD: config.password,
    SESSION_SECRET: randomBytes(32).toString("hex"),
    CAMPUSSTAY_TEST_MODE: "1",
    CAMPUSSTAY_TEST_DATABASE: config.database,
  };
  if (config.sslMode) {
    testEnvironment.PGSSLMODE = config.sslMode;
  } else {
    delete testEnvironment.PGSSLMODE;
  }

  console.log(`Prepared local PostgreSQL test database "${config.database}".`);
  const result = spawnSync(
    process.execPath,
    ["--test", "--test-concurrency=1", ...testFiles],
    {
      cwd: backendDirectory,
      env: testEnvironment,
      stdio: "inherit",
    },
  );
  if (result.error) {
    throw result.error;
  }
  process.exitCode = result.status ?? 1;
}

if (
  process.argv[1] &&
  pathToFileURL(resolve(process.argv[1])).href === import.meta.url
) {
  runDatabaseTests().catch((error) => {
    console.error("Database test setup failed:", error.message);
    process.exitCode = 1;
  });
}
