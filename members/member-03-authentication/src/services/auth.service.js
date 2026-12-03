
/**
 * CampusStay - Member 03: Authentication and Users
 *
 * Authentication business logic.
 * Database, password hashing and session management are injected
 * by the shared backend. This module creates no separate infrastructure.
 */

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_REGEX = /^\+[1-9]\d{7,14}$/;

export class AuthError extends Error {
  constructor(message, statusCode = 400, code = "VALIDATION_ERROR") {
    super(message);
    this.name = "AuthError";
    this.statusCode = statusCode;
    this.code = code;
  }
}

export function normalizeEmail(email) {
  if (typeof email !== "string") {
    throw new AuthError("A valid email address is required.");
  }

  const value = email.trim().toLowerCase();

  if (value.length > 254 || !EMAIL_REGEX.test(value)) {
    throw new AuthError("A valid email address is required.");
  }

  return value;
}

export function validatePassword(password) {
  if (
    typeof password !== "string" ||
    password.length < 8 ||
    password.length > 128
  ) {
    throw new AuthError("Password must contain between 8 and 128 characters.");
  }

  return password;
}

export function validateName(value, field) {
  if (typeof value !== "string") {
    throw new AuthError(`${field} is required.`);
  }

  const name = value.trim();

  if (name.length < 1 || name.length > 100) {
    throw new AuthError(`${field} must contain between 1 and 100 characters.`);
  }

  return name;
}

export function toSafeUser(user) {
  if (!user) return null;

  return {
    id: user.id,
    email: user.email,
    first_name: user.first_name,
    last_name: user.last_name,
    phone_number: user.phone_number ?? null,
    role: user.role,
    ...(user.created_at && { created_at: user.created_at }),
    ...(user.updated_at && { updated_at: user.updated_at }),
  };
}

export function validateRegistrationInput(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new AuthError("A valid registration request is required.");
  }

  const allowed = [
    "email",
    "password",
    "first_name",
    "last_name",
    "phone_number",
  ];

  if (Object.keys(input).some((key) => !allowed.includes(key))) {
    throw new AuthError("The registration request contains unsupported fields.");
  }

  let phone_number = null;

  if (input.phone_number !== undefined && input.phone_number !== null) {
    if (
      typeof input.phone_number !== "string" ||
      !PHONE_REGEX.test(input.phone_number.trim())
    ) {
      throw new AuthError("Phone number must use valid international format.");
    }

    phone_number = input.phone_number.trim();
  }

  return {
    email: normalizeEmail(input.email),
    password: validatePassword(input.password),
    first_name: validateName(input.first_name, "First name"),
    last_name: validateName(input.last_name, "Last name"),
    phone_number,
  };
}

export function validateLoginInput(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new AuthError("Email and password are required.");
  }

  if (
    Object.keys(input).length !== 2 ||
    !Object.hasOwn(input, "email") ||
    !Object.hasOwn(input, "password")
  ) {
    throw new AuthError("Invalid login request.");
  }

  return {
    email: normalizeEmail(input.email),
    password: validatePassword(input.password),
  };
}

export function validateProfileUpdate(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new AuthError("A valid profile update is required.");
  }

  const allowed = ["first_name", "last_name", "phone_number"];
  const fields = Object.keys(input);

  if (
    fields.length === 0 ||
    fields.some((field) => !allowed.includes(field))
  ) {
    throw new AuthError("Provide at least one valid profile field.");
  }

  const updates = {};

  if (Object.hasOwn(input, "first_name")) {
    updates.first_name = validateName(input.first_name, "First name");
  }

  if (Object.hasOwn(input, "last_name")) {
    updates.last_name = validateName(input.last_name, "Last name");
  }

  if (Object.hasOwn(input, "phone_number")) {
    const phone = input.phone_number;

    if (phone === null || phone === "") {
      updates.phone_number = null;
    } else if (typeof phone === "string" && PHONE_REGEX.test(phone.trim())) {
      updates.phone_number = phone.trim();
    } else {
      throw new AuthError("Phone number must use valid international format.");
    }
  }

  return updates;
}

/**
 * Required injected interfaces:
 *
 * userRepository:
 *   findByEmail(email)
 *   create(userData)
 *   findById(userId)
 *   updateById(userId, updates)
 *
 * passwordHasher:
 *   hash(password)
 *   verify(password, passwordHash)
 *
 * sessionService:
 *   create(userId)
 *   revoke(sessionId)
 *
 * These are integration contracts for the shared backend, not
 * implementations of Member 05's database or session infrastructure.
 */
export function createAuthService({
  userRepository,
  passwordHasher,
  sessionService,
}) {
  if (!userRepository || !passwordHasher || !sessionService) {
    throw new Error("Authentication dependencies are required.");
  }

  async function findUserByEmail(email) {
    return userRepository.findByEmail(email);
  }

  return {
    async register(input) {
      const data = validateRegistrationInput(input);
      const existing = await findUserByEmail(data.email);

      if (existing) {
        throw new AuthError(
          "An account with this email already exists.",
          409,
          "CONFLICT",
        );
      }

      const password_hash = await passwordHasher.hash(data.password);

      let user;

      try {
        user = await userRepository.create({
          email: data.email,
          password_hash,
          first_name: data.first_name,
          last_name: data.last_name,
          phone_number: data.phone_number,
          role: "student",
        });
      } catch (error) {
        // PostgreSQL unique-constraint violation.
        if (error.code === "23505") {
          throw new AuthError(
            "An account with this email already exists.",
            409,
            "CONFLICT",
          );
        }

        throw error;
      }

      const session = await sessionService.create(user.id);

      return {
        user: toSafeUser(user),
        session,
      };
    },

    async login(input) {
      const { email, password } = validateLoginInput(input);
      const user = await findUserByEmail(email);

      if (!user) {
        throw new AuthError(
          "Invalid email or password.",
          401,
          "UNAUTHENTICATED",
        );
      }

      const valid = await passwordHasher.verify(
        password,
        user.password_hash,
      );

      if (!valid) {
        throw new AuthError(
          "Invalid email or password.",
          401,
          "UNAUTHENTICATED",
        );
      }

      const session = await sessionService.create(user.id);

      return {
        user: toSafeUser(user),
        session,
      };
    },

    async logout(sessionId) {
      if (sessionId) {
        await sessionService.revoke(sessionId);
      }
    },

    async getCurrentUser(userId) {
      const user = await userRepository.findById(userId);

      if (!user) {
        throw new AuthError("User not found.", 404, "NOT_FOUND");
      }

      return toSafeUser(user);
    },

    async updateProfile(userId, input) {
      const updates = validateProfileUpdate(input);
      const user = await userRepository.updateById(userId, updates);

      if (!user) {
        throw new AuthError("User not found.", 404, "NOT_FOUND");
      }

      return toSafeUser(user);
    },
  };
}
