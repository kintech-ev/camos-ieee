import {
  demand,
  validAmount,
  Fault,
  jsonBody,
  checkoutUrl,
  clientAddress,
  outbound,
} from "../registration-payment/security.mjs";
import { keys } from "./registration-fields.mjs";

export async function handlePaymentBridge({
  req,
  env,
  s,
  p,
  account,
  session,
  identity,
  reg,
  now,
  output,
  op,
}) {
  demand(
    s.status === "SUBMITTED" &&
      env.ENABLE_PAYMENT_BRIDGE === "true" &&
      env.PAYMENTS?.fetch,
    503,
    "payment_not_enabled",
  );
  const method = op && op !== "history" ? "POST" : "GET";
  demand(req.method === method, 405, "method_not_allowed");
  let body;
  if (method === "POST") {
    body = await jsonBody(req, 1024);
    demand(
      op === "create"
        ? keys(body, ["provider"]) &&
            ["stripe", "paypal"].includes(body.provider)
        : keys(body, []),
      400,
      "invalid_payment_request",
    );
  }
  if (op === "create")
    demand(
      output(s, p, account, env, now).payment.checkoutAvailable,
      409,
      "quote_not_approved",
    );
  // The browser never sees an Appwrite JWT. Only the private bound Worker receives it.
  const jwt = await identity.jwt(session);
  const participantAddress = clientAddress(req.headers.get("cf-connecting-ip"));
  const r = await outbound(
    (url, opt) => env.PAYMENTS.fetch(new Request(url, opt)),
    "https://payment.internal/api/v1/registrations/" +
      reg +
      "/payment" +
      (op ? "/" + op : ""),
    {
      method,
      headers: {
        Origin: env.AUTH_ORIGIN,
        Authorization: "Bearer " + jwt,
        "Content-Type": "application/json",
        ...(participantAddress
          ? { "X-Camos-Client-IP": participantAddress }
          : {}),
      },
      ...(method === "POST" ? { body: JSON.stringify(body) } : {}),
    },
    16384,
  );
  if (!r.ok)
    throw new Fault(
      [400, 401, 403, 404, 409, 429, 503].includes(r.status) ? r.status : 502,
      "payment_request_rejected",
    );
  if (op === "history") {
    const b = r.body;
    demand(
      Array.isArray(b.history) &&
        b.history.length <= 3 &&
        b.history.every(
          (x) =>
            ["stripe", "paypal"].includes(x.provider) &&
            x.currency === "EUR" &&
            validAmount(x.amountMinor) &&
            ["terminal_unpaid", "incident"].includes(x.status) &&
            Number.isFinite(Date.parse(x.retiredAt)),
        ),
      502,
      "invalid_payment_response",
    );
    return {
      history: b.history.map((x) => ({
        provider: x.provider,
        currency: x.currency,
        amountMinor: x.amountMinor,
        status: x.status,
        retiredAt: x.retiredAt,
      })),
    };
  }
  const a = r.body;
  demand(
    [
      "not_started",
      "refunded",
      "partially_refunded",
      "review_required",
      "paid",
      "verification_stale",
      "awaiting_payment",
      "initializing",
    ].includes(a.status),
    502,
    "invalid_payment_response",
  );
  const result = { status: a.status };
  if (a.status !== "not_started") {
    demand(
      ["stripe", "paypal"].includes(a.provider) &&
        a.currency === "EUR" &&
        validAmount(a.amountMinor),
      502,
      "invalid_payment_response",
    );
    Object.assign(result, {
      provider: a.provider,
      currency: a.currency,
      amountMinor: a.amountMinor,
      lastVerifiedAt: a.lastVerifiedAt ?? null,
      recoveryAvailable: a.recoveryAvailable === true,
    });
  }
  if (op === "create") {
    demand(a.provider === body.provider, 502, "invalid_payment_response");
    demand(
      ["sandbox", "production"].includes(env.APPWRITE_ENV) &&
        a.environment === env.APPWRITE_ENV,
      502,
      "invalid_payment_environment",
    );
    result.environment = a.environment;
    result.checkoutUrl = checkoutUrl(a.checkoutUrl, a.provider, a.environment);
  }
  return result;
}
