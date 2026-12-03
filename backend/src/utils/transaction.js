import pool from '../config/database.js';

export async function withTransaction(callback, db = pool) {
  if (typeof callback !== 'function') {
    throw new TypeError('withTransaction callback must be a function');
  }
  if (!db || typeof db.connect !== 'function') {
    throw new TypeError('withTransaction requires a PostgreSQL pool');
  }

  const client = await db.connect();
  let transactionStarted = false;

  try {
    await client.query('BEGIN');
    transactionStarted = true;

    const result = await callback(client);

    await client.query('COMMIT');
    transactionStarted = false;
    return result;
  } catch (error) {
    if (transactionStarted) {
      try {
        await client.query('ROLLBACK');
      } catch (rollbackError) {
        error.rollbackError = rollbackError;
      }
    }
    throw error;
  } finally {
    client.release();
  }
}
