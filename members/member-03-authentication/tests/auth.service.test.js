
import test from "node:test";
import assert from "node:assert/strict";

import {
  AuthError,
  normalizeEmail,
  validateRegistrationInput,
  validateProfileUpdate,
  toSafeUser,
  createAuthService,
} from "../src/services/auth.service.js";

const sampleUser = {
  id: "user-001",
  email: "student@example.com",
  first_name: "Jane",
  last_name: "Doe",
  phone_number: "+254712345678",
  role: "student",
  password_hash: "private-hash",
};

function createDependencies() {
  const users = [];

  const userRepository = {
    async findByEmail(email) {
      return users.find((user) => user.email === email) ?? null;
    },

    async create(data) {
      const user = {
        ...data,
        id: `user-${users.length + 1}`,
      };
      users.push(user);
      return user;
    },

    async findById(id) {
      return users.find((user) => user.id === id) ?? null;
    },

    async updateById(id, updates) {
      const user = users.find((item) => item.id === id);
      if (!user) return null;
      Object.assign(user, updates);
      return user;
    },
  };

  const passwordHasher = {
    async hash(password) {
      return `hashed:${password}`;
    },

    async verify(password, hash) {
      return hash === `hashed:${password}`;
    },
  };

  const sessionService = {
    async create(userId) {
      return { id: "session-001", userId };
    },

    async revoke(sessionId) {
      return sessionId === "session-001";
    },
  };

  return {
    users,
    userRepository,
    passwordHasher,
    sessionService,
    authService: createAuthService({
      userRepository,
      passwordHasher,
      sessionService,
    }),
  };
}

test("normalizes email addresses", () => {
  assert.equal(
    normalizeEmail("  STUDENT@EXAMPLE.COM "),
    "student@example.com",
  );
});

test("rejects an invalid email address", () => {
  assert.throws(
    () => normalizeEmail("not-an-email"),
    AuthError,
  );
});

test("registration rejects a client-supplied role", () => {
  assert.throws(
    () =>
      validateRegistrationInput({
        email: "student@example.com",
        password: "password123",
        first_name: "Jane",
        last_name: "Doe",
        role: "admin",
      }),
    AuthError,
  );
});

test("profile updates reject role changes", () => {
  assert.throws(
    () => validateProfileUpdate({ role: "admin" }),
    AuthError,
  );
});

test("safe user response never exposes password hashes", () => {
  const safeUser = toSafeUser(sampleUser);

  assert.equal(safeUser.email, sampleUser.email);
  assert.equal(safeUser.role, "student");
  assert.equal("password_hash" in safeUser, false);
});

test("registration creates a student and establishes a session", async () => {
  const { authService } = createDependencies();

  const result = await authService.register({
    email: "STUDENT@example.com",
    password: "password123",
    first_name: "Jane",
    last_name: "Doe",
  });

  assert.equal(result.user.email, "student@example.com");
  assert.equal(result.user.role, "student");
  assert.equal(result.session.userId, result.user.id);
  assert.equal("password_hash" in result.user, false);
});

test("duplicate registration returns a conflict", async () => {
  const { authService } = createDependencies();

  const input = {
    email: "student@example.com",
    password: "password123",
    first_name: "Jane",
    last_name: "Doe",
  };

  await authService.register(input);

  await assert.rejects(
    authService.register(input),
    (error) => error.statusCode === 409,
  );
});

test("login rejects incorrect credentials with a generic message", async () => {
  const { authService } = createDependencies();

  await authService.register({
    email: "student@example.com",
    password: "password123",
    first_name: "Jane",
    last_name: "Doe",
  });

  await assert.rejects(
    authService.login({
      email: "student@example.com",
      password: "wrongpassword",
    }),
    (error) =>
      error.statusCode === 401 &&
      error.message === "Invalid email or password.",
  );
});

test("logout revokes the supplied session", async () => {
  const { authService } = createDependencies();

  await assert.doesNotReject(
    authService.logout("session-001"),
  );
});

test("profile update changes only permitted fields", async () => {
  const { authService } = createDependencies();

  const registered = await authService.register({
    email: "student@example.com",
    password: "password123",
    first_name: "Jane",
    last_name: "Doe",
  });

  const updated = await authService.updateProfile(
    registered.user.id,
    { first_name: "Janet" },
  );

  assert.equal(updated.first_name, "Janet");
  assert.equal(updated.role, "student");
  assert.equal("password_hash" in updated, false);
});
