// No dependencies; Cloudflare Worker / Node test compatible.
export class Fault extends Error {
  constructor(status, code) {
    super(code);
    this.status = status;
    this.code = code;
  }
}
export const demand = (ok, status, code) => {
  if (!ok) throw new Fault(status, code);
};
export const id = (v) =>
  typeof v === "string" && /^[A-Za-z0-9][A-Za-z0-9._-]{0,35}$/.test(v);
export const providerId = (v) =>
  typeof v === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(v);
export const validAmount = (n) =>
  Number.isSafeInteger(n) && n > 0 && n <= 60000;
// Only a pending or executed withdrawal blocks checkout, quoting, evidence,
// attendance and staff actions. A rejected request (DECLINED) does not.
export const blockingCancellation = (s) =>
  !!s && !["DECLINED", "CLOSED"].includes(s);
export function clientAddress(value) {
  if (typeof value !== "string") return null;
  const s = value.trim();
  if (s.length < 2 || s.length > 45) return null;
  if (
    /^(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)$/.test(
      s,
    )
  )
    return s;
  if (!s.includes(":") || !/^[0-9a-fA-F:]+$/.test(s)) return null;
  try {
    const h = new URL("http://[" + s + "]/").hostname;
    return h.startsWith("[") && h.endsWith("]")
      ? h.slice(1, -1).toLowerCase()
      : null;
  } catch {
    return null;
  }
}
// A quote cannot override a pending independent requirement. Both are checked again at settlement.
export function requirementsSatisfied(r) {
  if (
    !r ||
    r.paymentIncident === true ||
    r.status !== "SUBMITTED" ||
    blockingCancellation(r.cancellationState)
  )
    return false;
  const student = ["full-student-author", "student-non-author"].includes(
      r.category,
    ),
    author = ["full-author", "full-student-author"].includes(r.category);
  if (
    ![
      "full-author",
      "full-student-author",
      "full-regular",
      "student-non-author",
      "online",
    ].includes(r.category)
  )
    return false;
  // Non-applicable requirements are explicit; online policy can optionally mark a requirement approved.
  const ok = (required, state) =>
    required
      ? state === "APPROVED"
      : ["NOT_REQUIRED", "APPROVED"].includes(state);
  return ok(student, r.studentReview) && ok(author, r.authorReview);
}
export const asDecimal = (n) => {
  demand(validAmount(n), 409, "invalid_quote");
  return (n / 100).toFixed(2);
};
export async function readBounded(req, max = 16384) {
  const declared = req.headers.get("content-length");
  demand(
    !declared || (/^\d+$/.test(declared) && Number(declared) <= max),
    413,
    "body_too_large",
  );
  if (!req.body) return new Uint8Array();
  const reader = req.body.getReader();
  let size = 0,
    chunks = [];
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > max) {
        await reader.cancel();
        throw new Fault(413, "body_too_large");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const all = new Uint8Array(size);
  let offset = 0;
  for (const x of chunks) {
    all.set(x, offset);
    offset += x.length;
  }
  return all;
}
export function parseJson(bytes) {
  try {
    const x = JSON.parse(
      new TextDecoder("utf-8", { fatal: true }).decode(bytes),
    );
    demand(
      x && typeof x === "object" && !Array.isArray(x),
      400,
      "invalid_json",
    );
    return x;
  } catch {
    throw new Fault(400, "invalid_json");
  }
}
export async function jsonBody(req, max = 16384) {
  demand(
    /^application\/json(?:\s*;|$)/i.test(req.headers.get("content-type") || ""),
    415,
    "expected_json",
  );
  return parseJson(await readBounded(req, max));
}
export function fixedUrl(raw) {
  const u = new URL(raw);
  demand(
    u.protocol === "https:" &&
      !u.username &&
      !u.password &&
      !u.hash &&
      !u.search,
    503,
    "invalid_config",
  );
  return u;
}
export function checkoutUrl(raw, provider, mode) {
  try {
    const u = new URL(raw);
    const hosts =
      provider === "stripe"
        ? ["checkout.stripe.com"]
        : mode === "production"
          ? ["www.paypal.com"]
          : mode === "sandbox"
            ? ["www.sandbox.paypal.com"]
            : [];
    demand(
      u.protocol === "https:" &&
        !u.username &&
        !u.password &&
        !u.port &&
        hosts.includes(u.hostname),
      502,
      "invalid_checkout_url",
    );
    return u.href;
  } catch {
    throw new Fault(502, "invalid_checkout_url");
  }
}
export function returnUrl(env, id, provider, outcome) {
  const u = fixedUrl(env.RETURN_URL);
  u.searchParams.set("registration", id);
  u.searchParams.set("provider", provider);
  u.searchParams.set("result", outcome);
  return u.href;
}
export async function outbound(fetcher, url, options = {}, max = 1048576) {
  let response;
  try {
    response = await fetcher(url, {
      ...options,
      redirect: "error",
      signal: AbortSignal.timeout(12000),
    });
  } catch {
    throw new Fault(503, "upstream_unavailable");
  }
  if (response.status === 204) return { status: 204, ok: true, body: {} };
  let body;
  try {
    body = parseJson(await readBounded(response, max));
  } catch {
    throw new Fault(502, "upstream_invalid_response");
  }
  return { status: response.status, ok: response.ok, body };
}
export function assertUpstream(result) {
  demand(
    result.ok,
    result.status === 429 || result.status >= 500 ? 503 : 502,
    "provider_rejected_request",
  );
  return result.body;
}
export async function stripeSignature(raw, header, secret, now = Date.now()) {
  if (!secret || typeof header !== "string" || header.length > 2048)
    return false;
  const pieces = header.split(",").map((x) => x.split("=")),
    times = pieces.filter(([k]) => k === "t").map(([, v]) => v),
    signs = pieces.filter(([k]) => k === "v1").map(([, v]) => v);
  if (
    times.length !== 1 ||
    !/^\d{1,12}$/.test(times[0]) ||
    Math.abs(now / 1000 - Number(times[0])) > 300 ||
    signs.length > 8
  )
    return false;
  const enc = new TextEncoder(),
    prefix = enc.encode(times[0] + "."),
    bytes = new Uint8Array(prefix.length + raw.length);
  bytes.set(prefix);
  bytes.set(raw, prefix.length);
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["verify"],
  );
  for (const sig of signs) {
    if (!/^[a-fA-F0-9]{64}$/.test(sig)) continue;
    const arr = Uint8Array.from(sig.match(/../g), (x) => parseInt(x, 16));
    if (await crypto.subtle.verify("HMAC", key, arr, bytes)) return true;
  }
  return false;
}
export function paymentMode(env) {
  demand(
    ["sandbox", "production"].includes(env.PAYMENT_ENV) &&
      env.PAYMENT_ENV === env.APPWRITE_ENV,
    503,
    "invalid_payment_environment",
  );
  return env.PAYMENT_ENV;
}
export function paymentEnvironment(env) {
  const mode = paymentMode(env);
  const production = mode === "production";
  demand(
    typeof env.STRIPE_SECRET_KEY === "string" &&
      env.STRIPE_SECRET_KEY.startsWith(production ? "sk_live_" : "sk_test_"),
    503,
    production ? "stripe_live_key_required" : "stripe_test_key_required",
  );
  demand(
    env.PAYPAL_CLIENT_ID &&
      env.PAYPAL_CLIENT_SECRET &&
      env.PAYPAL_MERCHANT_ID &&
      env.PAYPAL_WEBHOOK_ID,
    503,
    "paypal_config_required",
  );
  demand(
    env.STRIPE_WEBHOOK_SECRET &&
      env.APPWRITE_API_KEY &&
      env.APPWRITE_PROJECT_ID,
    503,
    "service_config_required",
  );
  return {
    mode,
    production,
    stripeLivemode: production,
    stripeSessionPrefix: production ? "cs_live_" : "cs_test_",
    paypalApiHosts: production
      ? ["api-m.paypal.com", "api.paypal.com"]
      : ["api-m.sandbox.paypal.com", "api.sandbox.paypal.com"],
    paypalApiBase: production
      ? "https://api-m.paypal.com"
      : "https://api-m.sandbox.paypal.com",
    paypalCheckoutHost: production
      ? "www.paypal.com"
      : "www.sandbox.paypal.com",
  };
}
export function paymentMutationsEnabled(env) {
  return paymentMode(env) === "production"
    ? env.ENABLE_LIVE_CHECKOUT === "true"
    : env.ENABLE_SANDBOX_CHECKOUT === "true";
}
