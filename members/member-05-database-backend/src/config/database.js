import pg from 'pg';
import dotenv from 'dotenv';

dotenv.config({
  path: new URL('../../../../.env', import.meta.url),
  quiet: true
});

const { Pool } = pg;

const requiredVariables = [
  'PGHOST',
  'PGPORT',
  'PGDATABASE',
  'PGUSER',
  'PGPASSWORD'
];

for (const variable of requiredVariables) {
  if (!process.env[variable]) {
    throw new Error(`Missing required environment variable: ${variable}`);
  }
}

const port = Number(process.env.PGPORT);
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error('PGPORT must be a valid TCP port');
}

const pool = new Pool({
  host: process.env.PGHOST,
  port,
  database: process.env.PGDATABASE,
  user: process.env.PGUSER,
  password: process.env.PGPASSWORD,
  ssl: process.env.PGSSLMODE === 'require'
    ? { rejectUnauthorized: true }
    : false,
  max: 10,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 5000
});

pool.on('error', (error) => {
  console.error('Unexpected PostgreSQL pool error:', error.message);
});

export async function checkDatabaseConnection() {
  const result = await pool.query('SELECT NOW() AS current_time');
  return result.rows[0];
}

export default pool;