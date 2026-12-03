import assert from 'node:assert/strict';
import test, { after, before } from 'node:test';

if (
  process.env.CAMPUSSTAY_TEST_MODE !== '1' ||
  !process.env.CAMPUSSTAY_TEST_DATABASE ||
  process.env.PGDATABASE !== process.env.CAMPUSSTAY_TEST_DATABASE
) {
  throw new Error('Run database tests through `npm run test:db` on an isolated local test database.');
}

const { default: pool } = await import('../../src/config/database.js');
const { withTransaction } = await import('../../src/utils/transaction.js');

before(async () => {
  await pool.query('TRUNCATE auth_sessions, mpesa_transactions, payments, bookings, rooms, hostels, users CASCADE');
});

after(async () => {
  await pool.query('TRUNCATE auth_sessions, mpesa_transactions, payments, bookings, rooms, hostels, users CASCADE');
  await pool.end();
});

async function createFixtures() {
  const user = await pool.query(
    `INSERT INTO users (email, password_hash, first_name, last_name, role)
     VALUES ($1, 'test-hash', 'Test', 'Student', 'student')
     RETURNING id`,
    [`student-${crypto.randomUUID()}@example.test`]
  );
  const hostel = await pool.query(
    `INSERT INTO hostels (name, description, address, created_by)
     VALUES ('Test Hostel', 'Test', 'Test address', $1)
     RETURNING id`,
    [user.rows[0].id]
  );
  const room = await pool.query(
    `INSERT INTO rooms (hostel_id, room_number, description, nightly_rate, capacity)
     VALUES ($1, $2, 'Test room', 1500.00, 2)
     RETURNING id`,
    [hostel.rows[0].id, `A-${crypto.randomUUID()}`]
  );
  return { userId: user.rows[0].id, roomId: room.rows[0].id };
}

test('PostgreSQL connection pool accepts queries', async () => {
  const result = await pool.query('SELECT current_database() AS database');
  assert.equal(result.rows[0].database, process.env.CAMPUSSTAY_TEST_DATABASE);
});

test('migrations create the required feature and auth-session tables', async () => {
  const result = await pool.query(
    `SELECT tablename
     FROM pg_tables
     WHERE schemaname = 'public'
       AND tablename IN (
         'users', 'auth_sessions', 'hostels', 'rooms', 'bookings',
         'payments', 'mpesa_transactions'
       )
     ORDER BY tablename`
  );
  assert.deepEqual(
    result.rows.map((row) => row.tablename),
    [
      'auth_sessions',
      'bookings',
      'hostels',
      'mpesa_transactions',
      'payments',
      'rooms',
      'users',
    ]
  );
});

test('duplicate email is rejected', async () => {
  const email = `duplicate-${crypto.randomUUID()}@example.test`;
  await pool.query(
    `INSERT INTO users (email, password_hash, first_name, last_name)
     VALUES ($1, 'hash', 'One', 'User')`,
    [email]
  );
  await assert.rejects(
    pool.query(
      `INSERT INTO users (email, password_hash, first_name, last_name)
       VALUES ($1, 'hash', 'Two', 'User')`,
      [email]
    )
  );
});

test('invalid foreign keys and financial values are rejected', async () => {
  await assert.rejects(
    pool.query(
      `INSERT INTO hostels (name, description, address, created_by)
       VALUES ('Invalid Hostel', 'Test', 'Test address', $1)`,
      [crypto.randomUUID()]
    )
  );

  const fixtures = await createFixtures();
  await assert.rejects(
    pool.query(
      `INSERT INTO rooms (hostel_id, room_number, nightly_rate, capacity)
       VALUES ($1, $2, 0, 0)`,
      [fixtures.roomId, `invalid-${crypto.randomUUID()}`]
    )
  );
});

test('duplicate M-Pesa checkout IDs are rejected', async () => {
  const fixtures = await createFixtures();
  const booking = await pool.query(
    `INSERT INTO bookings
       (user_id, room_id, check_in, check_out, guest_count, total_amount)
     VALUES ($1, $2, '2027-03-10', '2027-03-12', 1, 3000.00)
     RETURNING id`,
    [fixtures.userId, fixtures.roomId]
  );
  const payment = await pool.query(
    `INSERT INTO payments (booking_id, amount)
     VALUES ($1, 3000.00)
     RETURNING id`,
    [booking.rows[0].id]
  );
  const checkoutId = `checkout-${crypto.randomUUID()}`;
  await pool.query(
    `INSERT INTO mpesa_transactions (payment_id, checkout_request_id, phone_number, amount)
     VALUES ($1, $2, '254700000000', 3000.00)`,
    [payment.rows[0].id, checkoutId]
  );
  await assert.rejects(
    pool.query(
      `INSERT INTO mpesa_transactions (payment_id, checkout_request_id, phone_number, amount)
       VALUES ($1, $2, '254700000001', 3000.00)`,
      [payment.rows[0].id, checkoutId]
    )
  );
});

test('concurrent overlapping reservations allow only one booking', async () => {
  const fixtures = await createFixtures();
  const insert = () => pool.query(
    `INSERT INTO bookings
       (user_id, room_id, check_in, check_out, guest_count, total_amount)
     VALUES ($1, $2, '2027-05-10', '2027-05-14', 1, 6000.00)`,
    [fixtures.userId, fixtures.roomId]
  );

  const results = await Promise.allSettled([insert(), insert()]);
  assert.equal(results.filter((result) => result.status === 'fulfilled').length, 1);
  assert.equal(results.filter((result) => result.status === 'rejected').length, 1);
});

test('overlapping bookings are rejected while adjacent bookings are allowed', async () => {
  const fixtures = await createFixtures();
  await pool.query(
    `INSERT INTO bookings
       (user_id, room_id, check_in, check_out, guest_count, total_amount)
     VALUES ($1, $2, '2027-01-10', '2027-01-15', 1, 7500.00)`,
    [fixtures.userId, fixtures.roomId]
  );
  await assert.rejects(
    pool.query(
      `INSERT INTO bookings
         (user_id, room_id, check_in, check_out, guest_count, total_amount)
       VALUES ($1, $2, '2027-01-14', '2027-01-18', 1, 6000.00)`,
      [fixtures.userId, fixtures.roomId]
    )
  );
  await pool.query(
    `INSERT INTO bookings
       (user_id, room_id, check_in, check_out, guest_count, total_amount)
     VALUES ($1, $2, '2027-01-15', '2027-01-18', 1, 4500.00)`,
    [fixtures.userId, fixtures.roomId]
  );
});

test('failed transaction rolls back earlier writes and releases client', async () => {
  const beforeCount = (await pool.query('SELECT count(*) FROM users')).rows[0].count;

  await assert.rejects(
    withTransaction(async (client) => {
      await client.query(
        `INSERT INTO users (email, password_hash, first_name, last_name)
         VALUES ($1, 'hash', 'Rollback', 'User')`,
        [`rollback-${crypto.randomUUID()}@example.test`]
      );
      await client.query('SELECT * FROM table_that_does_not_exist');
    })
  );

  const afterCount = (await pool.query('SELECT count(*) FROM users')).rows[0].count;
  assert.equal(afterCount, beforeCount);
  assert.equal(pool.idleCount + pool.waitingCount, pool.totalCount);
});

test('successful transaction commits writes and releases client', async () => {
  const email = `commit-${crypto.randomUUID()}@example.test`;

  await withTransaction(async (client) => {
    await client.query(
      `INSERT INTO users (email, password_hash, first_name, last_name)
       VALUES ($1, 'hash', 'Commit', 'User')`,
      [email]
    );
  });

  const result = await pool.query(
    'SELECT id FROM users WHERE email = $1',
    [email]
  );
  assert.equal(result.rowCount, 1);
  assert.equal(pool.idleCount + pool.waitingCount, pool.totalCount);
});

test('payment uniqueness and primary keys are enforced', async () => {
  const fixtures = await createFixtures();
  const primaryUser = await pool.query(
    `INSERT INTO users (email, password_hash, first_name, last_name)
     VALUES ($1, 'hash', 'Primary', 'Key')
     RETURNING id`,
    [`primary-${crypto.randomUUID()}@example.test`]
  );
  await assert.rejects(
    pool.query(
      `INSERT INTO users (id, email, password_hash, first_name, last_name)
       VALUES ($1, $2, 'hash', 'Duplicate', 'Key')`,
      [primaryUser.rows[0].id, `duplicate-primary-${crypto.randomUUID()}@example.test`]
    )
  );

  const booking = await pool.query(
    `INSERT INTO bookings
       (user_id, room_id, check_in, check_out, guest_count, total_amount)
     VALUES ($1, $2, '2027-07-10', '2027-07-12', 1, 3000.00)
     RETURNING id`,
    [fixtures.userId, fixtures.roomId]
  );

  await pool.query(
    'INSERT INTO payments (booking_id, amount) VALUES ($1, 3000.00)',
    [booking.rows[0].id]
  );
  await assert.rejects(
    pool.query(
      'INSERT INTO payments (booking_id, amount) VALUES ($1, 3000.00)',
      [booking.rows[0].id]
    )
  );

});

test('invalid booking dates and duplicate M-Pesa receipts are rejected', async () => {
  const fixtures = await createFixtures();

  await assert.rejects(
    pool.query(
      `INSERT INTO bookings
         (user_id, room_id, check_in, check_out, guest_count, total_amount)
       VALUES ($1, $2, '2027-08-12', '2027-08-12', 1, 1500.00)`,
      [fixtures.userId, fixtures.roomId]
    )
  );

  const booking = await pool.query(
    `INSERT INTO bookings
       (user_id, room_id, check_in, check_out, guest_count, total_amount)
     VALUES ($1, $2, '2027-08-12', '2027-08-13', 1, 1500.00)
     RETURNING id`,
    [fixtures.userId, fixtures.roomId]
  );
  const payment = await pool.query(
    'INSERT INTO payments (booking_id, amount) VALUES ($1, 1500.00) RETURNING id',
    [booking.rows[0].id]
  );
  const receipt = `RECEIPT-${crypto.randomUUID()}`;

  await pool.query(
    `INSERT INTO mpesa_transactions
       (payment_id, checkout_request_id, mpesa_receipt_number, phone_number, amount)
     VALUES ($1, $2, $3, '254700000002', 1500.00)`,
    [payment.rows[0].id, `receipt-checkout-${crypto.randomUUID()}`, receipt]
  );
  await assert.rejects(
    pool.query(
      `INSERT INTO mpesa_transactions
         (payment_id, checkout_request_id, mpesa_receipt_number, phone_number, amount)
       VALUES ($1, $2, $3, '254700000003', 1500.00)`,
      [payment.rows[0].id, `receipt-checkout-${crypto.randomUUID()}`, receipt]
    )
  );
});

test('database isolation keeps test writes outside the development database', async () => {
  const testDatabase = await pool.query('SELECT current_database()');
  assert.equal(
    testDatabase.rows[0].current_database,
    process.env.CAMPUSSTAY_TEST_DATABASE,
  );

  const result = await pool.query(
    `INSERT INTO users (email, password_hash, first_name, last_name)
     VALUES ($1, 'hash', 'Isolation', 'Test')
     RETURNING id`,
    [`isolation-${crypto.randomUUID()}@example.test`]
  );
  assert.ok(result.rows[0].id);
});
