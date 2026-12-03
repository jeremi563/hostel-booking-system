import pool, { checkDatabaseConnection } from './src/config/database.js';

try {
  const result = await checkDatabaseConnection();
  console.log('Database connected successfully!');
  console.log(result);
} catch (error) {
  console.error('Database connection failed:', error.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
