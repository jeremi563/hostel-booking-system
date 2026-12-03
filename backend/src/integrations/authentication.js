import {
  createHmac,
  randomBytes,
  scrypt as scryptCallback,
  timingSafeEqual,
} from "node:crypto";
import { promisify } from "node:util";
import { createAuthController } from "../../../members/member-03-authentication/src/controllers/auth.controller.js";
import {
  createAuthenticationMiddleware,
} from "../../../members/member-03-authentication/src/middleware/authentication.js";
import { createAuthRoutes } from "../../../members/member-03-authentication/src/routes/auth.routes.js";
import { createAuthService } from "../../../members/member-03-authentication/src/services/auth.service.js";

const COOKIE_NAME = "campusstay.sid";
const SESSION_ID_PATTERN = /^[A-Za-z0-9_-]{43}$/;
const SCRYPT_N = 16384;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const SCRYPT_KEY_LENGTH = 64;
const SCRYPT_MAX_MEMORY = 64 * 1024 * 1024;
const scrypt = promisify(scryptCallback);

function hashSessionId(sessionId, secret) {
  return createHmac("sha256", secret).update(sessionId).digest("hex");
}

function readSessionCookie(req) {
  const header = req.headers.cookie;
  if (typeof header !== "string") {
    return null;
  }

  const matchingCookies = header
    .split(";")
    .map((part) => part.trim())
    .filter((part) => part.startsWith(`${COOKIE_NAME}=`));

  if (matchingCookies.length !== 1) {
    return null;
  }

  const sessionId = matchingCookies[0].slice(COOKIE_NAME.length + 1);
  return SESSION_ID_PATTERN.test(sessionId) ? sessionId : null;
}

function createPasswordHasher() {
  return {
    async hash(password) {
      const salt = randomBytes(16).toString("base64url");
      const derivedKey = await scrypt(password, salt, SCRYPT_KEY_LENGTH, {
        N: SCRYPT_N,
        r: SCRYPT_R,
        p: SCRYPT_P,
        maxmem: SCRYPT_MAX_MEMORY,
      });

      return [
        "scrypt",
        SCRYPT_N,
        SCRYPT_R,
        SCRYPT_P,
        salt,
        derivedKey.toString("base64url"),
      ].join("$");
    },

    async verify(password, encodedHash) {
      if (typeof encodedHash !== "string") {
        return false;
      }

      const [algorithm, nText, rText, pText, salt, hash, extra] =
        encodedHash.split("$");
      if (
        algorithm !== "scrypt" ||
        nText !== String(SCRYPT_N) ||
        rText !== String(SCRYPT_R) ||
        pText !== String(SCRYPT_P) ||
        !salt ||
        !hash ||
        extra !== undefined
      ) {
        return false;
      }

      let expected;
      try {
        expected = Buffer.from(hash, "base64url");
      } catch {
        return false;
      }
      if (expected.length !== SCRYPT_KEY_LENGTH) {
        return false;
      }

      const actual = await scrypt(password, salt, SCRYPT_KEY_LENGTH, {
        N: SCRYPT_N,
        r: SCRYPT_R,
        p: SCRYPT_P,
        maxmem: SCRYPT_MAX_MEMORY,
      });
      return timingSafeEqual(actual, expected);
    },
  };
}

function createUserRepository(db) {
  return {
    async findByEmail(email) {
      const result = await db.query(
        `SELECT id, email, password_hash, first_name, last_name, phone_number,
                role, created_at, updated_at
           FROM users
          WHERE email = $1`,
        [email],
      );
      return result.rows[0] ?? null;
    },

    async create(user) {
      const result = await db.query(
        `INSERT INTO users
           (email, password_hash, first_name, last_name, phone_number, role)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING id, email, password_hash, first_name, last_name,
                   phone_number, role, created_at, updated_at`,
        [
          user.email,
          user.password_hash,
          user.first_name,
          user.last_name,
          user.phone_number,
          user.role,
        ],
      );
      return result.rows[0];
    },

    async findById(userId) {
      const result = await db.query(
        `SELECT id, email, password_hash, first_name, last_name, phone_number,
                role, created_at, updated_at
           FROM users
          WHERE id = $1`,
        [userId],
      );
      return result.rows[0] ?? null;
    },

    async updateById(userId, updates) {
      const allowedColumns = {
        first_name: "first_name",
        last_name: "last_name",
        phone_number: "phone_number",
      };
      const fields = Object.keys(updates);
      if (fields.length === 0 || fields.some((field) => !allowedColumns[field])) {
        throw new TypeError("Unsupported profile fields.");
      }

      const assignments = fields
        .map((field, index) => `${allowedColumns[field]} = $${index + 1}`)
        .join(", ");
      const result = await db.query(
        `UPDATE users
            SET ${assignments}, updated_at = now()
          WHERE id = $${fields.length + 1}
          RETURNING id, email, password_hash, first_name, last_name,
                    phone_number, role, created_at, updated_at`,
        [...fields.map((field) => updates[field]), userId],
      );
      return result.rows[0] ?? null;
    },
  };
}

function createSessionService(db, ttlHours, secret) {
  return {
    async create(userId) {
      const id = randomBytes(32).toString("base64url");
      await db.query("DELETE FROM auth_sessions WHERE expires_at <= now()");
      await db.query(
        `INSERT INTO auth_sessions (token_hash, user_id, expires_at)
         VALUES ($1, $2, now() + ($3 * interval '1 hour'))`,
        [hashSessionId(id, secret), userId, ttlHours],
      );
      return { id, userId };
    },

    async resolve(id) {
      if (typeof id !== "string" || !SESSION_ID_PATTERN.test(id)) {
        return null;
      }

      const result = await db.query(
        `UPDATE auth_sessions AS s
            SET last_seen_at = now()
           FROM users AS u
          WHERE s.token_hash = $1
            AND s.user_id = u.id
            AND s.expires_at > now()
        RETURNING s.user_id::text AS "userId", u.role, s.expires_at`,
        [hashSessionId(id, secret)],
      );
      const session = result.rows[0];
      return session
        ? { id, userId: session.userId, role: session.role }
        : null;
    },

    async revoke(id) {
      if (typeof id === "string" && SESSION_ID_PATTERN.test(id)) {
        await db.query("DELETE FROM auth_sessions WHERE token_hash = $1", [
          hashSessionId(id, secret),
        ]);
      }
    },
  };
}

function parseSessionTtlHours(value) {
  const ttlHours = Number(value ?? 24);
  if (!Number.isFinite(ttlHours) || ttlHours < 1 || ttlHours > 720) {
    throw new Error("SESSION_TTL_HOURS must be between 1 and 720.");
  }
  return ttlHours;
}

export function createAuthenticationIntegration({
  db,
  createRouter,
  allowedOrigins,
  env = process.env,
}) {
  if (!db || typeof db.query !== "function" || typeof createRouter !== "function") {
    throw new Error("Authentication integration requires a database and router factory.");
  }

  const ttlHours = parseSessionTtlHours(env.SESSION_TTL_HOURS);
  const ttlSeconds = Math.floor(ttlHours * 60 * 60);
  const secureCookie = env.NODE_ENV === "production";
  const sessionSecret = env.SESSION_SECRET;
  const minimumSecretLength = secureCookie ? 32 : 16;
  if (
    typeof sessionSecret !== "string" ||
    sessionSecret.length < minimumSecretLength ||
    sessionSecret.startsWith("replace-with-")
  ) {
    throw new Error(
      `SESSION_SECRET must contain at least ${minimumSecretLength} non-placeholder characters.`,
    );
  }
  const sessionService = createSessionService(db, ttlHours, sessionSecret);

  const authService = createAuthService({
    userRepository: createUserRepository(db),
    passwordHasher: createPasswordHasher(),
    sessionService,
  });
  const authentication = createAuthenticationMiddleware({
    sessionService,
    getSessionId: readSessionCookie,
  });
  const authController = createAuthController({
    authService,
    setSessionCookie(res, session) {
      const secureAttribute = secureCookie ? "; Secure" : "";
      res.append(
        "Set-Cookie",
        `${COOKIE_NAME}=${session.id}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${ttlSeconds}${secureAttribute}`,
      );
    },
    clearSessionCookie(res) {
      const secureAttribute = secureCookie ? "; Secure" : "";
      res.append(
        "Set-Cookie",
        `${COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT${secureAttribute}`,
      );
    },
  });

  function protectStateChange(req, _res, next) {
    const origin = req.get("origin");
    if (!origin || !allowedOrigins?.has(origin)) {
      const error = new Error("Request origin is not allowed.");
      error.statusCode = 403;
      error.code = "FORBIDDEN";
      return next(error);
    }
    return next();
  }

  const router = createAuthRoutes({
    authController,
    authenticate: authentication.authenticate,
    protectStateChange,
    createRouter,
  });

  return {
    router,
    authenticate: authentication.authenticate,
    requireRole: authentication.requireRole,
    protectStateChange,
  };
}
