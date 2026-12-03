const DARAJA_URLS = {
  sandbox: "https://sandbox.safaricom.co.ke",
  production: "https://api.safaricom.co.ke",
};

const TOKEN_TIMEOUT_MS = 10_000;
const REQUEST_TIMEOUT_MS = 15_000;

export class DarajaError extends Error {
  constructor(message, outcome) {
    super(message);
    this.name = "DarajaError";
    this.outcome = outcome;
  }
}

function readConfig(env) {
  const configuredUrl = env.DARAJA_BASE_URL;
  const environment =
    env.DARAJA_ENVIRONMENT ??
    (configuredUrl === DARAJA_URLS.production ||
    (!configuredUrl && env.NODE_ENV === "production")
      ? "production"
      : "sandbox");

  if (!Object.hasOwn(DARAJA_URLS, environment)) {
    throw new DarajaError(
      "DARAJA_ENVIRONMENT must be sandbox or production.",
      "configuration",
    );
  }
  if (env.NODE_ENV === "production" && environment !== "production") {
    throw new DarajaError(
      "Production deployments must use the Daraja production environment.",
      "configuration",
    );
  }
  if (env.NODE_ENV !== "production" && environment === "production") {
    throw new DarajaError(
      "Daraja production credentials require NODE_ENV=production.",
      "configuration",
    );
  }

  const baseUrl = DARAJA_URLS[environment];
  if (configuredUrl && configuredUrl !== baseUrl) {
    throw new DarajaError(
      "DARAJA_BASE_URL does not match the selected environment.",
      "configuration",
    );
  }

  const required = [
    "DARAJA_CONSUMER_KEY",
    "DARAJA_CONSUMER_SECRET",
    "DARAJA_SHORTCODE",
    "DARAJA_PASSKEY",
    "DARAJA_CALLBACK_URL",
    "DARAJA_TRANSACTION_TYPE",
  ];
  if (required.some((name) => typeof env[name] !== "string" || !env[name].trim())) {
    throw new DarajaError(
      "Daraja credentials and payment configuration are incomplete.",
      "configuration",
    );
  }
  if (!/^\d{5,7}$/.test(env.DARAJA_SHORTCODE)) {
    throw new DarajaError("DARAJA_SHORTCODE is invalid.", "configuration");
  }
  if (
    !["CustomerPayBillOnline", "CustomerBuyGoodsOnline"].includes(
      env.DARAJA_TRANSACTION_TYPE,
    )
  ) {
    throw new DarajaError("DARAJA_TRANSACTION_TYPE is invalid.", "configuration");
  }

  let callbackUrl;
  try {
    callbackUrl = new URL(env.DARAJA_CALLBACK_URL);
  } catch {
    throw new DarajaError("DARAJA_CALLBACK_URL is invalid.", "configuration");
  }
  if (callbackUrl.protocol !== "https:" || callbackUrl.username || callbackUrl.password) {
    throw new DarajaError(
      "DARAJA_CALLBACK_URL must be an absolute HTTPS URL.",
      "configuration",
    );
  }

  return {
    environment,
    baseUrl,
    consumerKey: env.DARAJA_CONSUMER_KEY,
    consumerSecret: env.DARAJA_CONSUMER_SECRET,
    shortcode: env.DARAJA_SHORTCODE,
    passkey: env.DARAJA_PASSKEY,
    callbackUrl: callbackUrl.toString(),
    transactionType: env.DARAJA_TRANSACTION_TYPE,
  };
}

function darajaTimestamp(date) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Africa/Nairobi",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return `${values.year}${values.month}${values.day}${values.hour}${values.minute}${values.second}`;
}

async function readJson(response, outcome) {
  try {
    return await response.json();
  } catch {
    throw new DarajaError("Daraja returned an invalid response.", outcome);
  }
}

export function createDarajaClient({
  env = process.env,
  fetchImpl = globalThis.fetch,
  now = () => new Date(),
} = {}) {
  if (typeof fetchImpl !== "function") {
    throw new TypeError("Daraja integration requires a fetch implementation.");
  }

  let accessToken;
  let tokenExpiresAt = 0;

  function getConfig() {
    return readConfig(env);
  }

  async function getAccessToken(config) {
    if (accessToken && Date.now() < tokenExpiresAt) {
      return accessToken;
    }

    const credentials = Buffer.from(
      `${config.consumerKey}:${config.consumerSecret}`,
    ).toString("base64");
    let response;
    try {
      response = await fetchImpl(
        `${config.baseUrl}/oauth/v1/generate?grant_type=client_credentials`,
        {
          headers: { Authorization: `Basic ${credentials}` },
          signal: AbortSignal.timeout(TOKEN_TIMEOUT_MS),
        },
      );
    } catch {
      throw new DarajaError("Daraja authentication is unavailable.", "definite");
    }

    if (!response.ok) {
      throw new DarajaError("Daraja authentication was rejected.", "definite");
    }
    const data = await readJson(response, "definite");
    if (
      typeof data.access_token !== "string" ||
      !data.access_token ||
      !/^\d+$/.test(String(data.expires_in))
    ) {
      throw new DarajaError("Daraja returned invalid authentication data.", "definite");
    }
    accessToken = data.access_token;
    tokenExpiresAt =
      Date.now() + Math.max(0, Number(data.expires_in) - 60) * 1000;
    return accessToken;
  }

  function createPassword(config, timestamp) {
    return Buffer.from(
      `${config.shortcode}${config.passkey}${timestamp}`,
    ).toString("base64");
  }

  async function postJson(config, path, body, outcome) {
    const token = await getAccessToken(config);
    let response;
    try {
      response = await fetchImpl(`${config.baseUrl}${path}`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch {
      throw new DarajaError(
        outcome === "uncertain"
          ? "Daraja payment request outcome is uncertain."
          : "Daraja status verification is unavailable.",
        outcome,
      );
    }
    if (!response.ok) {
      throw new DarajaError(
        outcome === "uncertain" && response.status >= 500
          ? "Daraja payment request outcome is uncertain."
          : "Daraja rejected the request.",
        outcome === "uncertain" && response.status >= 500
          ? "uncertain"
          : "definite",
      );
    }
    return readJson(response, outcome);
  }

  return {
    assertConfigured() {
      return getConfig();
    },

    async initiateStkPush({
      phone,
      amount,
      accountReference,
      description,
    }) {
      const config = getConfig();
      const timestamp = darajaTimestamp(now());
      const response = await postJson(
        config,
        "/mpesa/stkpush/v1/processrequest",
        {
          BusinessShortCode: config.shortcode,
          Password: createPassword(config, timestamp),
          Timestamp: timestamp,
          TransactionType: config.transactionType,
          Amount: amount,
          PartyA: phone,
          PartyB: config.shortcode,
          PhoneNumber: phone,
          CallBackURL: config.callbackUrl,
          AccountReference: accountReference,
          TransactionDesc: description,
        },
        "uncertain",
      );
      if (
        response.ResponseCode !== undefined &&
        String(response.ResponseCode) !== "0"
      ) {
        throw new DarajaError("Daraja rejected the STK Push request.", "definite");
      }
      if (String(response.ResponseCode) !== "0") {
        throw new DarajaError(
          "Daraja payment request outcome is uncertain.",
          "uncertain",
        );
      }
      if (
        typeof response.MerchantRequestID !== "string" ||
        typeof response.CheckoutRequestID !== "string"
      ) {
        throw new DarajaError(
          "Daraja accepted the request without usable correlation identifiers.",
          "uncertain",
        );
      }
      return response;
    },

    async queryStkPush({ checkoutRequestId }) {
      const config = getConfig();
      const timestamp = darajaTimestamp(now());
      return postJson(
        config,
        "/mpesa/stkpushquery/v1/query",
        {
          BusinessShortCode: config.shortcode,
          Password: createPassword(config, timestamp),
          Timestamp: timestamp,
          CheckoutRequestID: checkoutRequestId,
        },
        "verification",
      );
    },
  };
}