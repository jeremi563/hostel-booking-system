// Usage: npm run admin:promote -- someone@example.com
import pool from "../src/config/database.js";

const email = process.argv[2]?.trim().toLowerCase();

try {
  if (!email) throw new Error("Provide the email address of a registered account.");
  const result = await pool.query(
    "UPDATE users SET role = 'admin', updated_at = now() WHERE lower(email) = $1",
    [email],
  );
  if (result.rowCount === 0) throw new Error("No account uses that email. Register it first.");
  console.log(`${email} is now an administrator.`);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
