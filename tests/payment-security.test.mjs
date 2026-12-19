import test from "node:test";
import assert from "node:assert/strict";
import { createHandler } from "../workers/registration-payment/index.mjs";
import { Fault } from "../workers/security/security.mjs";
import { makeStore } from "../workers/registration-payment/appwrite.mjs";
import {
  makeProviders,
  paymentIdempotencyKey,
} from "../workers/registration-payment/providers.mjs";
import {
  stripeSignature,
  checkoutUrl,
  readBounded,
} from "../workers/security/security.mjs";
import {
  parseAffiliations,
  validOrcid,
} from "../workers/registration-payment/orcid.mjs";
import { registrationApi } from "../src/portal/payment-api.mjs";
const fixed = Date.UTC(2027, 0, 2),
  expiry = new Date(fixed + 7200000).toISOString();
const rate = { limit: async () => ({ success: true }) };
const env = {
  EDGE_LIMIT: rate,
  ACCOUNT_LIMIT: rate,
  PAYMENT_ENV: "sandbox",
  APPWRITE_ENV: "sandbox",
  ENABLE_SANDBOX_CHECKOUT: "true",
  STRIPE_SECRET_KEY: "sk_test_fixture",
  STRIPE_WEBHOOK_SECRET: "fixture-secret",
  PAYPAL_CLIENT_ID: "fixture",
  PAYPAL_CLIENT_SECRET: "fixture",
  PAYPAL_MERCHANT_ID: "MERCHANT1",
  PAYPAL_WEBHOOK_ID: "fixture",
  APPWRITE_API_KEY: "fixture",
  APPWRITE_PROJECT_ID: "fixture",
  EVENT_ID: "camos-2027",
  APPROVED_POLICY_VERSION: "approved-fixture",
  PARTICIPANT_ORIGIN: "https://participant.example.test",
  RETURN_URL: "https://participant.example.test/payment-return",
};
const fixture = () => {
  const registrations = new Map([
      [
        "reg1",
        {
          $id: "reg1",
          ownerId: "owner1",
          eventId: env.EVENT_ID,
          status: "SUBMITTED",
          category: "full-regular",
          studentReview: "NOT_REQUIRED",
          authorReview: "NOT_REQUIRED",
          paymentApproved: true,
          quoteCurrency: "EUR",
          quoteMinor: 40000,
          policyVersion: env.APPROVED_POLICY_VERSION,
          quoteExpiresAt: expiry,
        },
      ],
    ]),
    attempts = new Map(),
    events = new Map();
  let verified = false,
    creates = 0,
    captures = 0,
    verifies = 0,
    expires = 0,
    clock = fixed,
    paidAt = fixed,
    failVerify = false;
  const store = {
    authenticate: async (r) =>
      r.headers.get("authorization") === "Bearer owner1"
        ? "owner1"
        : r.headers.get("authorization") === "Bearer owner2"
          ? "owner2"
          : null,
    registration: async (id) => registrations.get(id),
    attempt: async (id) => attempts.get(id),
    identity: async (id) => ({ $id: id, orcidVerified: true }),
    event: async (id) => events.get(id),
    createEvent: async (id, data) => {
      if (events.has(id)) return null;
      const x = { $id: id, ...data };
      events.set(id, x);
      return x;
    },
    markEvent: async (id, data) => {
      const x = { ...events.get(id), ...data };
      events.set(id, x);
      return x;
    },
    createAttempt: async (id, data) => {
      if (attempts.has(id)) return null;
      let x = { $id: id, ...data };
      attempts.set(id, x);
      return x;
    },
    patchAttempt: async (id, data) => {
      let x = { ...attempts.get(id), ...data };
      attempts.set(id, x);
      return x;
    },
  };
  const providers = {
    create: async (a) => {
      creates++;
      return {
        providerRef: a.provider === "stripe" ? "cs_test_foo" : "PAYPALORDER1",
        checkoutUrl:
          a.provider === "stripe"
            ? "https://checkout.stripe.com/c/pay/fixture"
            : "https://www.sandbox.paypal.com/checkoutnow?token=PAYPALORDER1",
      };
    },
    verify: async () => {
      verifies++;
      if (failVerify) throw new Fault(503, "fixture_outage");
      return verified
        ? { paymentRef: "evidence", paidAt: new Date(paidAt).toISOString() }
        : null;
    },
    capture: async (a, authorize) => {
      await authorize();
      captures++;
      verified = true;
    },
    expire: async () => {
      expires++;
    },
    paypalWebhook: async () => {},
    paypalOrderRegistration: async () => "reg1",
  };
  const handler = createHandler({
    storeFactory: () => store,
    providerFactory: () => providers,
    affiliationFetcher: async () => [{ name: "Test university" }],
    now: () => clock,
  });
  const call = (
    op = "",
    body,
    owner = "owner1",
    extra = {},
    path = "/api/v1/registrations/reg1/payment",
  ) =>
    handler(
      new Request("https://api.example.test" + path + op, {
        method: body === undefined ? "GET" : "POST",
        headers: {
          Authorization: "Bearer " + owner,
          Origin: env.PARTICIPANT_ORIGIN,
          ...(body === undefined ? {} : { "Content-Type": "application/json" }),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      }),
      { ...env, ...extra },
    );
  return {
    call,
    registrations,
    attempts,
    events,
    store,
    providers,
    setVerified: (v = true) => (verified = v),
    setTime: (v) => (clock = v),
    setPaidAt: (v) => (paidAt = v),
    failVerify: (v) => (failVerify = v),
    counts: () => ({ creates, captures, verifies, expires }),
    handler,
  };
};
test("owner restriction and strict body, amount cannot be client-controlled", async () => {
  const f = fixture();
  assert.equal(
    (await f.call("/create", { provider: "stripe" }, "owner2")).status,
    404,
  );
  assert.equal(
    (await f.call("/create", { provider: "stripe", amount: 1 })).status,
    400,
  );
  assert.equal(f.counts().creates, 0);
  assert.equal(
    (
      await f.call("/create", { provider: "stripe" }, "owner1", {
        ENABLE_SANDBOX_CHECKOUT: "false",
      })
    ).status,
    503,
  );
  assert.equal(
    (
      await f.call("/create", { provider: "stripe" }, "owner1", {
        PAYMENT_ENV: "live",
      })
    ).status,
    503,
  );
  assert.equal(
    (
      await f.call("/create", { provider: "stripe" }, "owner1", {
        APPWRITE_ENV: "production",
      })
    ).status,
    503,
  );
});
test("quote approval, expiry and amount restrictions", async () => {
  const f = fixture();
  let r = f.registrations.get("reg1");
  r.paymentApproved = false;
  assert.equal((await f.call("/create", { provider: "stripe" })).status, 409);
  r.paymentApproved = true;
  r.quoteMinor = 1.5;
  assert.equal((await f.call("/create", { provider: "stripe" })).status, 409);
  r.quoteMinor = 40000;
  r.quoteExpiresAt = new Date(fixed - 1).toISOString();
  assert.equal((await f.call("/create", { provider: "stripe" })).status, 409);
});
test("stable attempt, no provider switching, return is not payment", async () => {
  const f = fixture();
  let res = await f.call("/create", { provider: "stripe" });
  assert.equal(res.status, 200);
  assert.equal((await res.json()).amountMinor, 40000);
  assert.equal((await f.call("/create", { provider: "stripe" })).status, 200);
  assert.equal((await f.call("/create", { provider: "paypal" })).status, 409);
  assert.equal(f.counts().creates, 1);
  assert.equal(
    (await (await f.call("/refresh", {})).json()).status,
    "awaiting_payment",
  );
  f.setVerified();
  assert.equal((await (await f.call("/refresh", {})).json()).status, "paid");
  assert.equal((await f.call("/create", { provider: "stripe" })).status, 409);
});
test("PayPal capture only for stored owned approved attempt", async () => {
  const f = fixture();
  assert.equal((await f.call("/capture", {})).status, 409);
  assert.equal((await f.call("/create", { provider: "paypal" })).status, 200);
  assert.equal((await f.call("/capture", { orderId: "foreign" })).status, 400);
  assert.equal((await f.call("/capture", {}, "owner2")).status, 404);
  assert.equal(
    (
      await f.call("/capture", {}, "owner1", {
        ENABLE_SANDBOX_CHECKOUT: "false",
      })
    ).status,
    200,
  );
  assert.equal(f.counts().captures, 0);
  assert.equal(
    (await (await f.call("/capture", {})).json()).status,
    "review_required",
  );
  assert.equal(f.counts().captures, 0);
  const g = fixture();
  await g.call("/create", { provider: "paypal" });
  assert.equal((await (await g.call("/capture", {})).json()).status, "paid");
  assert.equal(g.counts().captures, 1);
});
test("forged Stripe signature rejected; valid signature verified against raw bytes", async () => {
  const raw = new TextEncoder().encode('{"test":true}'),
    t = Math.floor(fixed / 1000),
    key = await crypto.subtle.importKey(
      "raw",
      new TextEncoder().encode(env.STRIPE_WEBHOOK_SECRET),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["sign"],
    );
  let signed = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(t + "." + new TextDecoder().decode(raw)),
  );
  const h = "t=" + t + ",v1=" + Buffer.from(signed).toString("hex");
  assert.equal(
    await stripeSignature(raw, h, env.STRIPE_WEBHOOK_SECRET, fixed),
    true,
  );
  assert.equal(
    await stripeSignature(
      new TextEncoder().encode('{"test":false}'),
      h,
      env.STRIPE_WEBHOOK_SECRET,
      fixed,
    ),
    false,
  );
  assert.equal(
    await stripeSignature(raw, h, env.STRIPE_WEBHOOK_SECRET, fixed + 301000),
    false,
  );
  const f = fixture();
  const r = await f.handler(
    new Request("https://api.example.test/api/v1/webhooks/stripe", {
      method: "POST",
      body: "{}",
      headers: { "stripe-signature": "t=" + t + ",v1=" + "0".repeat(64) },
    }),
    env,
  );
  assert.equal(r.status, 401);
});
test("redirect allowlist rejects spoofed domains and HTTP; request size bound", async () => {
  for (const u of [
    "https://checkout.stripe.com.evil.test",
    "https://checkout.stripe.com@evil.test",
    "http://checkout.stripe.com",
    "https://checkout.stripe.com:444",
  ])
    assert.throws(() => checkoutUrl(u, "stripe", "sandbox"));
  assert.equal(
    checkoutUrl("https://checkout.stripe.com/c/pay/x", "stripe", "sandbox"),
    "https://checkout.stripe.com/c/pay/x",
  );
  assert.equal(
    checkoutUrl(
      "https://www.paypal.com/checkoutnow?token=x",
      "paypal",
      "production",
    ),
    "https://www.paypal.com/checkoutnow?token=x",
  );
  assert.throws(() =>
    checkoutUrl(
      "https://www.paypal.com/checkoutnow?token=x",
      "paypal",
      "sandbox",
    ),
  );
  assert.throws(() =>
    checkoutUrl(
      "https://www.sandbox.paypal.com/checkoutnow?token=x",
      "paypal",
      "production",
    ),
  );
  await assert.rejects(
    readBounded(
      new Request("https://a.test", { method: "POST", body: "x".repeat(20) }),
      10,
    ),
  );
});
test("production mode enforces live Stripe evidence and remains mutation-disabled", async () => {
  const live = {
    ...env,
    PAYMENT_ENV: "production",
    APPWRITE_ENV: "production",
    STRIPE_SECRET_KEY: "sk_live_fixture",
    ENABLE_SANDBOX_CHECKOUT: "false",
    ENABLE_LIVE_CHECKOUT: "false",
  };
  const f = fixture();
  assert.equal(
    (await f.call("/create", { provider: "stripe" }, "owner1", live)).status,
    503,
  );
  assert.equal(f.counts().creates, 0);
  assert.throws(
    () => makeProviders({ ...live, STRIPE_SECRET_KEY: "sk_test_fixture" }),
    (e) => e instanceof Fault && e.code === "stripe_live_key_required",
  );
  const a = {
      $id: "reg1",
      provider: "stripe",
      providerRef: "cs_live_fixture",
      amountMinor: 40000,
    },
    session = {
      id: a.providerRef,
      livemode: true,
      mode: "payment",
      client_reference_id: "reg1",
      metadata: { registration_id: "reg1" },
      currency: "eur",
      amount_total: 40000,
      status: "complete",
      payment_status: "paid",
      payment_intent: "pi_fixture",
    },
    pi = {
      id: "pi_fixture",
      livemode: true,
      status: "succeeded",
      currency: "eur",
      amount: 40000,
      amount_received: 40000,
      metadata: { registration_id: "reg1" },
      latest_charge: "ch_fixture",
    },
    charge = {
      id: "ch_fixture",
      payment_intent: pi.id,
      livemode: true,
      paid: true,
      captured: true,
      disputed: false,
      refunded: false,
      amount_refunded: 0,
      amount: 40000,
      amount_captured: 40000,
      currency: "eur",
      created: Math.floor(fixed / 1000),
    };
  const p = makeProviders(live, async (url) =>
    Response.json(
      url.includes("payment_intents")
        ? pi
        : url.includes("/charges/")
          ? charge
          : session,
    ),
  );
  assert.equal((await p.verify(a)).paymentRef, "pi_fixture");
  session.livemode = false;
  await assert.rejects(p.verify(a));
});
test("production Stripe checkout accepts only live session evidence", async () => {
  const live = {
    ...env,
    PAYMENT_ENV: "production",
    APPWRITE_ENV: "production",
    STRIPE_SECRET_KEY: "sk_live_fixture",
    ENABLE_LIVE_CHECKOUT: "true",
  };
  const a = {
    $id: "reg1",
    provider: "stripe",
    amountMinor: 40000,
    checkoutExpires: Math.floor(fixed / 1000) + 3600,
  };
  const session = {
    id: "cs_live_fixture",
    livemode: true,
    mode: "payment",
    client_reference_id: a.$id,
    metadata: { registration_id: a.$id },
    currency: "eur",
    amount_total: a.amountMinor,
    status: "open",
    url: "https://checkout.stripe.com/c/pay/fixture",
  };
  const provider = makeProviders(live, async () => Response.json(session));
  assert.equal((await provider.create(a)).providerRef, session.id);
  session.livemode = false;
  await assert.rejects(provider.create(a));
});
test("disabled production capture rejects without calling the provider", async () => {
  const f = fixture();
  await f.call("/create", { provider: "paypal" });
  const live = {
    PAYMENT_ENV: "production",
    APPWRITE_ENV: "production",
    STRIPE_SECRET_KEY: "sk_live_fixture",
    ENABLE_LIVE_CHECKOUT: "false",
  };
  const before = f.counts(),
    response = await f.call("/capture", {}, "owner1", live);
  assert.equal(response.status, 503);
  assert.equal((await response.json()).error, "checkout_disabled");
  assert.deepEqual(f.counts(), before);
});
test("PayPal production uses live first-party hosts and rejects sandbox links", async () => {
  const live = {
      ...env,
      PAYMENT_ENV: "production",
      APPWRITE_ENV: "production",
      STRIPE_SECRET_KEY: "sk_live_fixture",
      ENABLE_LIVE_CHECKOUT: "true",
    },
    calls = [];
  const a = {
      $id: "12345678-1234-1234-1234-123456789012",
      provider: "paypal",
      amountMinor: 40000,
      checkoutExpires: Math.floor(fixed / 1000) + 3600,
    },
    order = {
      id: "PAYPALORDER1",
      intent: "CAPTURE",
      purchase_units: [
        {
          reference_id: a.$id,
          custom_id: a.$id,
          amount: { currency_code: "EUR", value: "400.00" },
          payee: { merchant_id: live.PAYPAL_MERCHANT_ID },
        },
      ],
      links: [
        {
          rel: "approve",
          href: "https://www.paypal.com/checkoutnow?token=PAYPALORDER1",
        },
      ],
    };
  const p = makeProviders(live, async (url, options) => {
    calls.push({ url, options });
    return Response.json(
      url.includes("/oauth2/token") ? { access_token: "fixture" } : order,
    );
  });
  assert.equal((await p.create(a)).checkoutUrl, order.links[0].href);
  assert.ok(calls.every((x) => x.url.startsWith("https://api-m.paypal.com/")));
  order.links[0].href =
    "https://www.sandbox.paypal.com/checkoutnow?token=PAYPALORDER1";
  await assert.rejects(p.create(a));
  const headers = new Headers({
    "paypal-auth-algo": "SHA256withRSA",
    "paypal-cert-url":
      "https://api.sandbox.paypal.com/v1/notifications/certs/fixture",
    "paypal-transmission-id": "a",
    "paypal-transmission-sig": "abc",
    "paypal-transmission-time": new Date(fixed).toISOString(),
  });
  await assert.rejects(p.paypalWebhook({ id: "evt" }, headers));
});
test("Stripe adapter confirms exact session, intent and charge; mismatch rejected", async () => {
  const a = {
    $id: "reg1",
    provider: "stripe",
    providerRef: "cs_test_fixture",
    amountMinor: 40000,
  };
  const session = {
      id: a.providerRef,
      livemode: false,
      mode: "payment",
      client_reference_id: "reg1",
      metadata: { registration_id: "reg1" },
      currency: "eur",
      amount_total: 40000,
      status: "complete",
      payment_status: "paid",
      payment_intent: "pi_fixture",
    },
    pi = {
      id: "pi_fixture",
      livemode: false,
      status: "succeeded",
      currency: "eur",
      amount: 40000,
      amount_received: 40000,
      metadata: { registration_id: "reg1" },
      latest_charge: "ch_fixture",
    },
    charge = {
      id: "ch_fixture",
      payment_intent: pi.id,
      livemode: false,
      paid: true,
      captured: true,
      disputed: false,
      refunded: false,
      amount_refunded: 0,
      amount: 40000,
      amount_captured: 40000,
      currency: "eur",
      created: Math.floor(fixed / 1000),
    };
  const fetcher = async (url) =>
    Response.json(
      url.includes("payment_intents")
        ? pi
        : url.includes("/charges/")
          ? charge
          : session,
    );
  const p = makeProviders(env, fetcher);
  assert.equal((await p.verify(a)).paymentRef, "pi_fixture");
  session.amount_total = 1;
  await assert.rejects(p.verify(a));
  session.amount_total = 40000;
  charge.amount_refunded = 100;
  await assert.rejects(p.verify(a));
});
test("PayPal adapter verifies merchant, order and final captured amount", async () => {
  const a = {
      $id: "reg1",
      provider: "paypal",
      providerRef: "PAYPALORDER1",
      amountMinor: 40000,
    },
    cap = {
      id: "CAPTURE12345",
      status: "COMPLETED",
      final_capture: true,
      amount: { currency_code: "EUR", value: "400.00" },
      create_time: new Date(fixed).toISOString(),
    },
    unit = {
      reference_id: "reg1",
      custom_id: "reg1",
      amount: { currency_code: "EUR", value: "400.00" },
      payee: { merchant_id: env.PAYPAL_MERCHANT_ID },
      payments: { captures: [cap] },
    },
    order = {
      id: a.providerRef,
      intent: "CAPTURE",
      status: "COMPLETED",
      purchase_units: [unit],
    };
  const p = makeProviders(env, async (url) =>
    Response.json(
      url.includes("/oauth2/token")
        ? { access_token: "fixture-token" }
        : url.includes("/captures/")
          ? cap
          : order,
    ),
  );
  assert.equal((await p.verify(a)).paymentRef, cap.id);
  unit.payee.merchant_id = "other";
  await assert.rejects(p.verify(a));
  unit.payee.merchant_id = env.PAYPAL_MERCHANT_ID;
  cap.amount.value = "399.99";
  await assert.rejects(p.verify(a));
});
test("ORCID filters private, ended, future and duplicate affiliations", () => {
  const ent = (name, visibility = "PUBLIC", end = null, start = null) => ({
    "employment-summary": {
      organization: { name },
      visibility,
      "end-date": end,
      "start-date": start,
    },
  });
  const records = {
    employment: {
      "affiliation-group": [
        {
          summaries: [
            ent("Good university"),
            ent("Good university"),
            ent("Private", "PRIVATE"),
            ent("Ended", "PUBLIC", { year: { value: "2020" } }),
            ent("Future", "PUBLIC", null, { year: { value: "2030" } }),
          ],
        },
      ],
    },
  };
  assert.deepEqual(parseAffiliations(records, new Date(fixed)), [
    {
      name: "Good university",
      kind: "employment",
      source: "ORCID public record",
    },
  ]);
});
test("staging client submits only provider selection and does not accept unsafe API URL", async () => {
  assert.throws(() =>
    registrationApi({ baseUrl: "http://evil.test", getJwt: () => "" }),
  );
  let request;
  const api = registrationApi({
    baseUrl: "https://api.example.test",
    getJwt: async () => "test.jwt.token",
    fetcher: async (url, options) => {
      request = { url: String(url), options };
      return Response.json({ status: "awaiting_payment" });
    },
  });
  await api.create("reg1", "stripe");
  assert.equal(request.options.body, '{"provider":"stripe"}');
  assert.equal(request.options.credentials, "omit");
  assert.equal(request.options.redirect, "error");
});
test("CORS, pre-auth and per-account rate-limit controls fail closed", async () => {
  const f = fixture();
  let r = await f.handler(
    new Request("https://api.example.test/api/v1/registrations/reg1/payment", {
      headers: { Origin: "https://evil.test", Authorization: "Bearer owner1" },
    }),
    env,
  );
  assert.equal(r.status, 403);
  assert.equal(
    (
      await f.call("", undefined, "owner1", {
        ACCOUNT_LIMIT: { limit: async () => ({ success: false }) },
      })
    ).status,
    429,
  );
  assert.equal(
    (await f.call("", undefined, "owner1", { ACCOUNT_LIMIT: undefined }))
      .status,
    503,
  );
  assert.equal((await f.call("", undefined, "unknown")).status, 401);
});
test("Stripe and PayPal create exact server amount and deterministic provider idempotency key", async () => {
  let calls = [];
  const a = {
    $id: "12345678-1234-1234-1234-123456789012",
    provider: "stripe",
    amountMinor: 40000,
    checkoutExpires: Math.floor(fixed / 1000) + 3600,
  };
  const s = {
    id: "cs_test_fixture",
    livemode: false,
    mode: "payment",
    client_reference_id: a.$id,
    metadata: { registration_id: a.$id },
    currency: "eur",
    amount_total: 40000,
    status: "open",
    url: "https://checkout.stripe.com/c/pay/test",
  };
  const p = makeProviders(env, async (url, options) => {
    calls.push({ url, options });
    return Response.json(s);
  });
  await p.create(a);
  await p.create(a);
  assert.equal(
    calls[0].options.body.get("line_items[0][price_data][unit_amount]"),
    "40000",
  );
  assert.equal(
    calls[0].options.headers["Idempotency-Key"],
    calls[1].options.headers["Idempotency-Key"],
  );
  assert.equal(calls[0].options.redirect, "error");
  const order = {
    id: "PAYPALORDER1",
    intent: "CAPTURE",
    purchase_units: [
      {
        reference_id: a.$id,
        custom_id: a.$id,
        amount: { currency_code: "EUR", value: "400.00" },
        payee: { merchant_id: env.PAYPAL_MERCHANT_ID },
      },
    ],
    links: [
      {
        rel: "approve",
        href: "https://www.sandbox.paypal.com/checkoutnow?token=PAYPALORDER1",
      },
    ],
  };
  calls = [];
  const pp = makeProviders(env, async (url, options) => {
    calls.push({ url, options });
    return Response.json(
      url.includes("/oauth2/token") ? { access_token: "fixture" } : order,
    );
  });
  await pp.create({ ...a, provider: "paypal" });
  const req = calls.find((x) => x.url.endsWith("/orders"));
  assert.equal(
    JSON.parse(req.options.body).purchase_units[0].amount.value,
    "400.00",
  );
  assert.ok(req.options.headers["PayPal-Request-Id"].length <= 38);
});
test("idempotency keys are stable and separated by payment mode", async () => {
  const a = {
    $id: "reg1",
    provider: "stripe",
    amountMinor: 40000,
    checkoutExpires: Math.floor(fixed / 1000) + 3600,
  };
  const sandbox = await paymentIdempotencyKey(env, a, "create"),
    again = await paymentIdempotencyKey({ ...env }, a, "create"),
    production = await paymentIdempotencyKey(
      { ...env, PAYMENT_ENV: "production" },
      a,
      "create",
    );
  assert.equal(sandbox, again);
  assert.notEqual(sandbox, production);
});
test("sandbox idempotency preserves keys issued before production mode was introduced", async () => {
  const a = { $id: "reg1", provider: "stripe", attemptNonce: "nonce1" };
  const original = [
    "camos-sandbox-v4",
    env.APPWRITE_PROJECT_ID,
    env.EVENT_ID,
    a.provider,
    a.$id,
    a.attemptNonce,
    "full-refund-v1",
  ];
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(JSON.stringify(original)),
  );
  assert.equal(
    await paymentIdempotencyKey(env, a, "full-refund-v1"),
    Buffer.from(digest).subarray(0, 16).toString("hex"),
  );
});
test("PayPal webhook postback verification rejects invalid signature and never downloads certificate URL", async () => {
  let calls = [];
  const p = makeProviders(env, async (url, options) => {
    calls.push(url);
    return Response.json(
      url.includes("/oauth2/token")
        ? { access_token: "fixture" }
        : { verification_status: "FAILURE" },
    );
  });
  const headers = new Headers({
    "paypal-auth-algo": "SHA256withRSA",
    "paypal-cert-url":
      "https://api.sandbox.paypal.com/v1/notifications/certs/fixture",
    "paypal-transmission-id": "a",
    "paypal-transmission-sig": "abc",
    "paypal-transmission-time": new Date(fixed).toISOString(),
  });
  await assert.rejects(p.paypalWebhook({ id: "evt" }, headers));
  assert.ok(
    calls.every((x) => x.startsWith("https://api-m.sandbox.paypal.com/")),
  );
  headers.set("paypal-cert-url", "https://evil.test/cert");
  calls = [];
  await assert.rejects(p.paypalWebhook({ id: "evt" }, headers));
  assert.equal(calls.length, 0);
});
test("revoked quote retains actual receipt, but requires review", async () => {
  const f = fixture();
  await f.call("/create", { provider: "stripe" });
  f.registrations.get("reg1").paymentApproved = false;
  f.setVerified();
  const r = await f.call("/refresh", {});
  assert.equal((await r.json()).status, "review_required");
  assert.equal(f.attempts.get("reg1").paid, true);
  assert.equal(f.attempts.get("reg1").paymentRef, "evidence");
  assert.equal(f.attempts.get("reg1").reviewRequired, true);
});
test("review flag never blocks recording subsequently verified evidence", async () => {
  const f = fixture();
  await f.call("/create", { provider: "paypal" });
  f.attempts.get("reg1").reviewRequired = true;
  f.setVerified();
  assert.equal(
    (await (await f.call("/refresh", {})).json()).status,
    "review_required",
  );
  assert.equal(f.attempts.get("reg1").paid, true);
  assert.equal(f.attempts.get("reg1").paymentRef, "evidence");
  assert.equal(f.attempts.get("reg1").reviewRequired, true);
});
test("late settlement needs review; delayed webhook for timely settlement does not", async () => {
  const f = fixture();
  await f.call("/create", { provider: "stripe" });
  f.setTime(fixed + 3700000);
  f.setVerified();
  assert.equal((await (await f.call("/refresh", {})).json()).status, "paid");
  const g = fixture();
  await g.call("/create", { provider: "stripe" });
  g.setTime(fixed + 3700000);
  g.setPaidAt(fixed + 3700000);
  g.setVerified();
  assert.equal(
    (await (await g.call("/refresh", {})).json()).status,
    "review_required",
  );
});
test("stale paid status requires revalidation and adverse evidence remains visible", async () => {
  const f = fixture();
  await f.call("/create", { provider: "stripe" });
  f.setVerified();
  await f.call("/refresh", {});
  f.setTime(fixed + 901000);
  assert.equal((await (await f.call()).json()).status, "verification_stale");
  f.setVerified(false);
  assert.equal(
    (await (await f.call("/refresh", {})).json()).status,
    "review_required",
  );
  assert.equal(f.attempts.get("reg1").paymentRef, "evidence");
});
test("Stripe session expiry after quote revoked and uncollected", async () => {
  const f = fixture();
  await f.call("/create", { provider: "stripe" });
  f.registrations.get("reg1").paymentApproved = false;
  assert.equal(
    (await (await f.call("/refresh", {})).json()).status,
    "review_required",
  );
  assert.equal(f.counts().expires, 1);
  assert.equal((await f.call("/create", { provider: "stripe" })).status, 409);
});
test("revocation during external checkout creation prevents returning payable URL", async () => {
  const f = fixture(),
    create = f.providers.create;
  f.providers.create = async (a) => {
    const x = await create(a);
    f.registrations.get("reg1").paymentApproved = false;
    return x;
  };
  const r = await f.call("/create", { provider: "stripe" });
  assert.equal(r.status, 409);
  assert.equal((await r.json()).checkoutUrl, undefined);
  assert.equal(f.attempts.get("reg1").reviewRequired, true);
  assert.equal(f.counts().expires, 1);
});
test("PayPal revocation between order read and capture prevents capture", async () => {
  const f = fixture();
  await f.call("/create", { provider: "paypal" });
  const capture = f.providers.capture;
  f.providers.capture = async (a, authorize) => {
    f.registrations.get("reg1").paymentApproved = false;
    return capture(a, authorize);
  };
  assert.equal((await f.call("/capture", {})).status, 409);
  assert.equal(f.counts().captures, 0);
});
test("authenticated webhooks are durable, retryable and deduplicated", async () => {
  const f = fixture();
  await f.call("/create", { provider: "paypal" });
  f.setVerified();
  const event = {
    id: "WH-FIXTURE-001",
    event_type: "PAYMENT.CAPTURE.COMPLETED",
    resource: {
      supplementary_data: { related_ids: { order_id: "PAYPALORDER1" } },
    },
  };
  const hook = () =>
    f.handler(
      new Request("https://api.example.test/api/v1/webhooks/paypal", {
        method: "POST",
        body: JSON.stringify(event),
      }),
      env,
    );
  f.failVerify(true);
  assert.equal((await hook()).status, 503);
  assert.equal(f.events.size, 1);
  assert.equal([...f.events.values()][0].processed, false);
  f.failVerify(false);
  assert.equal((await hook()).status, 200);
  assert.equal([...f.events.values()][0].processed, true);
  const n = f.counts().verifies;
  assert.equal((await hook()).status, 200);
  assert.equal(f.counts().verifies, n);
  assert.equal(f.events.size, 1);
});
test("concurrent Stripe and PayPal selection reserves one provider only", async () => {
  const f = fixture();
  const results = await Promise.all([
    f.call("/create", { provider: "stripe" }),
    f.call("/create", { provider: "paypal" }),
  ]);
  assert.deepEqual(results.map((x) => x.status).sort(), [200, 409]);
  assert.equal(f.attempts.size, 1);
  assert.equal(f.counts().creates, 1);
});
test("real Appwrite adapter uses JWT for account and server credentials for private row access", async () => {
  const calls = [];
  const vars = {
    ...env,
    APPWRITE_ENDPOINT: "https://appwrite.example.test/v1",
    APPWRITE_DATABASE_ID: "db",
    REGISTRATION_TABLE_ID: "regs",
    PAYMENT_TABLE_ID: "payments",
    IDENTITY_TABLE_ID: "identities",
    PAYMENT_EVENT_TABLE_ID: "events",
  };
  let account = { $id: "owner1", status: true, emailVerification: true };
  const s = makeStore(vars, async (url, options) => {
    calls.push({ url, options });
    return Response.json(url.endsWith("/account") ? account : { $id: "reg1" });
  });
  const req = new Request("https://api.example.test", {
    headers: { Authorization: "Bearer abc.def.ghi" },
  });
  assert.equal(await s.authenticate(req), "owner1");
  assert.equal(calls[0].options.headers["X-Appwrite-JWT"], "abc.def.ghi");
  assert.equal(calls[0].options.headers["X-Appwrite-Key"], undefined);
  await s.registration("reg1");
  assert.equal(
    calls[1].options.headers["X-Appwrite-Key"],
    env.APPWRITE_API_KEY,
  );
  assert.equal(calls[1].options.headers["X-Appwrite-JWT"], undefined);
  account.emailVerification = false;
  await assert.rejects(s.authenticate(req));
  account.emailVerification = true;
  account.status = false;
  await assert.rejects(s.authenticate(req));
  await assert.rejects(s.registration("../bad"));
  await s.createEvent("event1", { processed: false });
  assert.deepEqual(JSON.parse(calls.at(-1).options.body).permissions, []);
});
test("completed webhook without provider evidence is not acknowledged as processed", async () => {
  const f = fixture();
  await f.call("/create", { provider: "paypal" });
  const event = {
    id: "WH-FIXTURE-NOEVIDENCE",
    event_type: "PAYMENT.CAPTURE.COMPLETED",
    resource: {
      supplementary_data: { related_ids: { order_id: "PAYPALORDER1" } },
    },
  };
  const hook = () =>
    f.handler(
      new Request("https://api.example.test/api/v1/webhooks/paypal", {
        method: "POST",
        body: JSON.stringify(event),
      }),
      env,
    );
  assert.equal((await hook()).status, 503);
  assert.equal([...f.events.values()][0].processed, false);
  f.setVerified();
  assert.equal((await hook()).status, 200);
  assert.equal([...f.events.values()][0].processed, true);
});
test("refund fallback uses only fixed first-party API paths", async () => {
  let calls = [];
  let link = "https://api.sandbox.paypal.com/v2/payments/captures/CAPTURE12345";
  const p = makeProviders(env, async (url) => {
    calls.push(url);
    if (url.endsWith("/oauth2/token"))
      return Response.json({ access_token: "fixture" });
    if (url.includes("/refunds/"))
      return Response.json({
        id: "REFUND12345",
        links: [{ rel: "up", href: link }],
      });
    return Response.json({
      id: "CAPTURE12345",
      supplementary_data: { related_ids: { order_id: "PAYPALORDER1" } },
    });
  });
  const event = {
    event_type: "PAYMENT.CAPTURE.REFUNDED",
    resource: { id: "REFUND12345" },
  };
  assert.equal(await p.paypalEventOrder(event), "PAYPALORDER1");
  assert.ok(
    calls.every((x) => x.startsWith("https://api-m.sandbox.paypal.com/")),
  );
  calls = [];
  link = "https://evil.test/v2/payments/captures/CAPTURE12345";
  assert.equal(await p.paypalEventOrder(event), null);
  assert.ok(calls.every((x) => !x.includes("evil.test")));
});
test("Stripe refund and dispute must bind to exact original session intent", async () => {
  const a = {
      $id: "reg1",
      provider: "stripe",
      providerRef: "cs_test_fixture",
      amountMinor: 40000,
    },
    session = {
      id: a.providerRef,
      livemode: false,
      mode: "payment",
      client_reference_id: a.$id,
      metadata: { registration_id: a.$id },
      currency: "eur",
      amount_total: 40000,
      payment_intent: "pi_fixture",
    };
  const p = makeProviders(env, async (url) =>
    Response.json(
      url.includes("/charges/")
        ? { id: "ch_fixture", livemode: false, payment_intent: "pi_fixture" }
        : session,
    ),
  );
  assert.equal(
    await p.stripeEventPaymentRef({
      type: "charge.dispute.created",
      data: { object: { charge: "ch_fixture" } },
    }),
    "pi_fixture",
  );
  await p.stripeMatchesIntent(a, "pi_fixture");
  await assert.rejects(p.stripeMatchesIntent(a, "pi_wrong"));
});
test("ORCID checksum and malformed upstream groups", () => {
  assert.equal(validOrcid("0000-0002-1825-0097"), true);
  assert.equal(validOrcid("0000-0002-1825-0098"), false);
  assert.deepEqual(
    parseAffiliations({
      employment: { "affiliation-group": { a: 1 } },
      education: { "affiliation-group": [null, { summaries: [null] }] },
    }),
    [],
  );
});
test("non-sandbox Appwrite configuration fails closed", async () => {
  const f = fixture();
  assert.equal(
    (
      await f.call("/create", { provider: "stripe" }, "owner1", {
        APPWRITE_ENV: "production",
      })
    ).status,
    503,
  );
  assert.equal(f.counts().creates, 0);
});
test("out-of-order refund and completion never clear review or erase receipt", async () => {
  const f = fixture();
  await f.call("/create", { provider: "paypal" });
  const deliver = (id, event_type) =>
    f.handler(
      new Request("https://api.example.test/api/v1/webhooks/paypal", {
        method: "POST",
        body: JSON.stringify({
          id,
          event_type,
          resource: {
            supplementary_data: { related_ids: { order_id: "PAYPALORDER1" } },
          },
        }),
      }),
      env,
    );
  assert.equal(
    (await deliver("WH-REFUND-1", "PAYMENT.CAPTURE.REFUNDED")).status,
    200,
  );
  f.setVerified();
  assert.equal(
    (await deliver("WH-COMPLETE-1", "PAYMENT.CAPTURE.COMPLETED")).status,
    200,
  );
  assert.equal(f.attempts.get("reg1").reviewRequired, true);
  assert.equal(f.attempts.get("reg1").paid, true);
  assert.equal((await (await f.call()).json()).status, "review_required");
});
test("kill switch preserves incoming receipt but routes new settlement to review", async () => {
  const f = fixture();
  await f.call("/create", { provider: "stripe" });
  f.setVerified();
  assert.equal(
    (
      await (
        await f.call("/refresh", {}, "owner1", {
          ENABLE_SANDBOX_CHECKOUT: "false",
        })
      ).json()
    ).status,
    "review_required",
  );
  assert.equal(f.attempts.get("reg1").paid, true);
});
test("valid Stripe webhook is authenticated, persisted and deduplicated end-to-end in handler", async () => {
  const f = fixture();
  await f.call("/create", { provider: "stripe" });
  f.setVerified();
  const body = JSON.stringify({
    id: "evt_fixture_1",
    livemode: false,
    type: "checkout.session.completed",
    data: {
      object: {
        id: "cs_test_foo",
        metadata: { registration_id: "reg1" },
        payment_status: "paid",
      },
    },
  });
  const t = Math.floor(fixed / 1000),
    key = await crypto.subtle.importKey(
      "raw",
      new TextEncoder().encode(env.STRIPE_WEBHOOK_SECRET),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["sign"],
    );
  const sig = Buffer.from(
    await crypto.subtle.sign(
      "HMAC",
      key,
      new TextEncoder().encode(t + "." + body),
    ),
  ).toString("hex");
  const deliver = () =>
    f.handler(
      new Request("https://api.example.test/api/v1/webhooks/stripe", {
        method: "POST",
        body,
        headers: { "stripe-signature": "t=" + t + ",v1=" + sig },
      }),
      env,
    );
  assert.equal((await deliver()).status, 200);
  assert.equal(f.attempts.get("reg1").paid, true);
  assert.equal(f.events.size, 1);
  assert.equal((await deliver()).status, 200);
  assert.equal(f.counts().verifies, 1);
});
test("production Stripe webhook rejects test events and accepts live evidence", async () => {
  const f = fixture(),
    live = {
      ...env,
      PAYMENT_ENV: "production",
      APPWRITE_ENV: "production",
      STRIPE_SECRET_KEY: "sk_live_fixture",
      ENABLE_LIVE_CHECKOUT: "false",
    };
  const r = f.registrations.get("reg1");
  f.attempts.set("reg1", {
    $id: "reg1",
    registrationId: "reg1",
    ownerId: "owner1",
    provider: "stripe",
    providerRef: "cs_live_foo",
    amountMinor: r.quoteMinor,
    currency: "EUR",
    policyVersion: r.policyVersion,
    quoteExpiresAt: r.quoteExpiresAt,
    checkoutExpires: Math.floor(Date.parse(r.quoteExpiresAt) / 1000),
    createdAt: new Date(fixed).toISOString(),
    paid: false,
    reviewRequired: false,
  });
  f.setVerified();
  const sign = async (livemode) => {
    const body = JSON.stringify({
        id: "evt_live_" + livemode,
        livemode,
        type: "checkout.session.completed",
        data: {
          object: {
            id: "cs_live_foo",
            metadata: { registration_id: "reg1" },
            payment_status: "paid",
          },
        },
      }),
      t = Math.floor(fixed / 1000),
      key = await crypto.subtle.importKey(
        "raw",
        new TextEncoder().encode(live.STRIPE_WEBHOOK_SECRET),
        { name: "HMAC", hash: "SHA-256" },
        false,
        ["sign"],
      ),
      sig = Buffer.from(
        await crypto.subtle.sign(
          "HMAC",
          key,
          new TextEncoder().encode(t + "." + body),
        ),
      ).toString("hex");
    return f.handler(
      new Request("https://api.example.test/api/v1/webhooks/stripe", {
        method: "POST",
        body,
        headers: { "stripe-signature": "t=" + t + ",v1=" + sig },
      }),
      live,
    );
  };
  assert.equal((await sign(false)).status, 400);
  assert.equal((await sign(true)).status, 200);
  assert.equal(f.attempts.get("reg1").paid, true);
});
test("v5 affiliation lookup uses canonical private identity mapping and rejects owner mismatch", async () => {
  const vars = {
    ...env,
    APPWRITE_ENDPOINT: "https://appwrite.example.test/v1",
    APPWRITE_DATABASE_ID: "db",
    REGISTRATION_TABLE_ID: "regs",
    PAYMENT_TABLE_ID: "payments",
    IDENTITY_TABLE_ID: "links",
    PAYMENT_EVENT_TABLE_ID: "events",
  };
  const hash = "a".repeat(64);
  let owner = "owner1";
  const s = makeStore(vars, async (url, options) => {
    const u = new URL(url);
    assert.ok(u.pathname.endsWith("/links/rows"));
    const queries = u.searchParams.getAll("queries[]").map(JSON.parse);
    assert.equal(queries[0].values[0], "owner1");
    assert.equal(queries[1].values[0], "orcid");
    return Response.json({
      rows: [
        {
          $id: hash.slice(0, 32),
          subjectHash: hash,
          ownerId: owner,
          provider: "orcid",
          orcidId: "0000-0002-1825-0097",
        },
      ],
    });
  });
  assert.deepEqual(await s.identity("owner1"), {
    orcidVerified: true,
    orcidId: "0000-0002-1825-0097",
  });
  owner = "owner2";
  await assert.rejects(s.identity("owner1"));
});

test("payment worker independently refuses missing or pending student/author requirements despite approved quote", async () => {
  const f = fixture(),
    r = f.registrations.get("reg1");
  r.category = "full-student-author";
  r.studentReview = "APPROVED";
  r.authorReview = "PENDING";
  assert.equal((await f.call("/create", { provider: "stripe" })).status, 409);
  r.authorReview = "APPROVED";
  r.studentReview = "PENDING";
  assert.equal((await f.call("/create", { provider: "stripe" })).status, 409);
  r.studentReview = "APPROVED";
  r.status = "DRAFT";
  assert.equal((await f.call("/create", { provider: "stripe" })).status, 409);
  assert.equal(f.counts().creates, 0);
  r.status = "SUBMITTED";
  assert.equal((await f.call("/create", { provider: "stripe" })).status, 409);
  assert.equal(f.counts().creates, 0);
});
test("author checkout and capture require current imported source; changed source routes settlement to review", async () => {
  const f = fixture(),
    r = f.registrations.get("reg1"),
    flag = { ENABLE_AUTHOR_CHECKOUT: "true" };
  r.category = "full-author";
  r.authorReview = "APPROVED";
  let current = true;
  f.store.authorCurrent = async () => current;
  assert.equal(
    (await f.call("/create", { provider: "paypal" }, "owner1", flag)).status,
    200,
  );
  current = false;
  assert.equal(
    (await (await f.call("/capture", {}, "owner1", flag)).json()).status,
    "review_required",
  );
  assert.equal(f.counts().captures, 0);
  f.setVerified();
  assert.equal(
    (await (await f.call("/refresh", {}, "owner1", flag)).json()).status,
    "review_required",
  );
  assert.equal(f.attempts.get("reg1").paid, true);
});
test("Appwrite author source must be newest complete matched accepted batch", async () => {
  const r = {
      eventId: "camos-2027",
      paperId: "P-1",
      paperBatchId: "batch1",
      paperStatus: "accepted",
      paperImportedAt: expiry,
      contactEmail: "ada@example.test",
    },
    row = {
      eventId: r.eventId,
      paperId: r.paperId,
      batchId: "batch1",
      scientificStatus: "accepted",
      authorEmail: r.contactEmail,
      importedAt: expiry,
    };
  let rows = [row];
  const s = makeStore(
    {
      ...env,
      APPWRITE_ENDPOINT: "https://appwrite.example.test/v1",
      APPWRITE_DATABASE_ID: "db",
      REGISTRATION_TABLE_ID: "reg",
      PAYMENT_TABLE_ID: "payments",
      IDENTITY_TABLE_ID: "links",
      PAYMENT_EVENT_TABLE_ID: "events",
      PAPER_IMPORT_TABLE_ID: "papers",
    },
    async (url, opt) => {
      assert.match(url, /\/tables\/papers\/rows\?/);
      assert.equal(opt.headers["X-Appwrite-Key"], "fixture");
      return Response.json({ rows });
    },
  );
  assert.equal(await s.authorCurrent(r), true);
  rows = [{ ...row, authorEmail: "other@example.test" }];
  assert.equal(await s.authorCurrent(r), false);
  rows = [{ ...row, batchId: "batch2" }, row];
  assert.equal(await s.authorCurrent(r), false);
});

test("HTTP recovery requires owner, terminal provider and fresh quote; creates a distinct attempt", async () => {
  const f = fixture(),
    archive = new Map(),
    leases = [];
  const extra = {
    ENABLE_ATTEMPT_RECOVERY: "true",
    PAYMENT_ARCHIVE_TABLE_ID: "archive",
    IDENTITY_STATE: {
      idFromName: (k) => k,
      get: (k) => ({
        fetch: async (_url, opt) => {
          leases.push({ key: k, op: JSON.parse(opt.body).op });
          return Response.json({ ok: true });
        },
      }),
    },
  };
  f.store.retired = async (k) => archive.get(k);
  f.store.retireAttempt = async (r, a, k, count, stamp) => {
    assert.equal(typeof stamp, "string");
    archive.set(k, {
      ...a,
      eventId: r.eventId,
      retiredAt: stamp,
      terminalUnpaid: true,
    });
    r.paymentRecoveryCount = count;
    f.attempts.delete(r.$id);
  };
  f.providers.confirmUnpaid = async () => "review";
  assert.equal(
    (await f.call("/create", { provider: "stripe" }, "owner1", extra)).status,
    200,
  );
  const old = f.attempts.get("reg1").attemptNonce;
  f.setTime(fixed + 3601000);
  assert.equal((await f.call("/recover", {}, "owner2", extra)).status, 404);
  assert.equal(
    (await f.call("/recover", { amount: 1 }, "owner1", extra)).status,
    400,
  );
  assert.equal((await f.call("/recover", {}, "owner1", extra)).status, 409);
  f.providers.confirmUnpaid = async () => "unpaid";
  assert.deepEqual(
    await (await f.call("/recover", {}, "owner1", extra)).json(),
    { status: "not_started" },
  );
  assert.equal(archive.size, 1);
  assert.equal(f.attempts.size, 0);
  f.registrations.get("reg1").quoteExpiresAt = new Date(
    fixed + 10800000,
  ).toISOString();
  assert.equal(
    (await f.call("/create", { provider: "paypal" }, "owner1", extra)).status,
    200,
  );
  assert.notEqual(f.attempts.get("reg1").attemptNonce, old);
  assert.ok(
    leases.some((x) => x.op === "lease") &&
      leases.some((x) => x.op === "release"),
  );
});
test("PayPal dispute webhook resolves exact capture and freezes payment; repeat deduplicated", async () => {
  const f = fixture(),
    extra = {
      ENABLE_DISPUTE_TRACKING: "true",
      IDENTITY_STATE: {
        idFromName: (k) => k,
        get: () => ({ fetch: async () => Response.json({ ok: true }) }),
      },
    };
  await f.call("/create", { provider: "paypal" }, "owner1", extra);
  f.providers.paypalDispute = async () => ({
    registration: "reg1",
    order: "PAYPALORDER1",
    provider: "paypal",
    ref: "PP-D-CASE1234",
    paymentRef: "CAPTURE12345",
    amountMinor: 40000,
    status: "OPEN",
  });
  f.providers.paypalMatchesCapture = async (a, ref) =>
    assert.equal(ref, "CAPTURE12345");
  let records = 0;
  f.store.recordDispute = async (r, a, key, data) => {
    records++;
    assert.equal(data.registrationId, "reg1");
    r.paymentIncident = true;
    r.paymentApproved = false;
    a.disputeRef = key;
    a.reviewRequired = true;
  };
  const deliver = () =>
    f.handler(
      new Request("https://api.example.test/api/v1/webhooks/paypal", {
        method: "POST",
        body: JSON.stringify({
          id: "WH-DISPUTE-1",
          event_type: "CUSTOMER.DISPUTE.CREATED",
          resource: { dispute_id: "PP-D-CASE1234" },
        }),
      }),
      { ...env, ...extra },
    );
  assert.equal((await deliver()).status, 200);
  assert.equal((await deliver()).status, 200);
  assert.equal(records, 1);
  assert.equal((await (await f.call()).json()).status, "review_required");
});

test("edge rate-limit key trusts only the Cloudflare client IP", async () => {
  const f = fixture(),
    keys = [];
  const extra = {
    EDGE_LIMIT: {
      limit: async ({ key }) => {
        keys.push(key);
        return { success: true };
      },
    },
    ACCOUNT_LIMIT: rate,
  };
  const call = (headers) =>
    f.handler(
      new Request(
        "https://api.example.test/api/v1/registrations/reg1/payment",
        { headers },
      ),
      { ...env, ...extra },
    );
  await call({
    "cf-connecting-ip": "203.0.113.7",
    "x-forwarded-client-ip": "198.51.100.9",
  });
  assert.equal(keys.at(-1), "client:203.0.113.7");
  await call({ "x-forwarded-client-ip": "198.51.100.9" });
  assert.equal(keys.at(-1), "client:unknown");
  await call({ "x-forwarded-client-ip": "2001:db8::1" });
  assert.equal(keys.at(-1), "client:unknown");
  await call({ "x-forwarded-client-ip": "198.51.100.9, 10.0.0.1" });
  assert.equal(keys.at(-1), "client:unknown");
  await call({
    "cf-connecting-ip": "not-an-ip",
    "x-forwarded-client-ip": "198.51.100.9",
  });
  assert.equal(keys.at(-1), "client:unknown");
  await call({});
  assert.equal(keys.at(-1), "client:unknown");
});
test("PayPal dispute webhook freezes payment when ENABLE_DISPUTE_TRACKING is not true", async () => {
  const f = fixture();
  await f.call("/create", { provider: "paypal" });
  f.providers.paypalDispute = async () => ({
    registration: "reg1",
    order: "PAYPALORDER1",
    provider: "paypal",
    ref: "PP-D-CASE1234",
    paymentRef: "CAPTURE12345",
    amountMinor: 40000,
    status: "OPEN",
  });
  f.providers.paypalMatchesCapture = async (a, ref) =>
    assert.equal(ref, "CAPTURE12345");
  let flags = 0,
    records = 0;
  f.store.flagDispute = async (r, a, key) => {
    flags++;
    assert.match(key, /^[a-f0-9]{32}$/);
    r.paymentIncident = true;
    r.paymentApproved = false;
    a.reviewRequired = true;
    a.disputeRef = key;
  };
  f.store.recordDispute = async () => {
    records++;
  };
  const deliver = () =>
    f.handler(
      new Request("https://api.example.test/api/v1/webhooks/paypal", {
        method: "POST",
        body: JSON.stringify({
          id: "WH-DISPUTE-OFF-1",
          event_type: "CUSTOMER.DISPUTE.CREATED",
          resource: { dispute_id: "PP-D-CASE1234" },
        }),
      }),
      env,
    );
  assert.equal((await deliver()).status, 200);
  assert.equal(flags, 1);
  assert.equal(records, 0);
  assert.equal(f.events.size, 1);
  assert.equal([...f.events.values()][0].processed, true);
  assert.equal(f.registrations.get("reg1").paymentIncident, true);
  assert.equal(f.registrations.get("reg1").paymentApproved, false);
  assert.equal(f.attempts.get("reg1").reviewRequired, true);
  assert.ok(f.attempts.get("reg1").disputeRef);
  assert.equal((await deliver()).status, 200);
  assert.equal(flags, 1);
  assert.equal(f.events.size, 1);
});
test("payment history HTTP route does not disclose another account and omits checkout links", async () => {
  const f = fixture();
  f.store.history = async () => [];
  const extra = { PAYMENT_ARCHIVE_TABLE_ID: "archive" };
  assert.equal(
    (await f.call("/history", undefined, "owner2", extra)).status,
    404,
  );
  const d = await (await f.call("/history", undefined, "owner1", extra)).json();
  assert.deepEqual(d.history, []);
  assert.equal(d.current.status, "not_started");
  assert.equal(d.current.checkoutUrl, undefined);
});

test("Stripe dispute events freeze the registration when dispute tracking is disabled", async () => {
  for (const type of [
    "charge.dispute.created",
    "charge.dispute.updated",
    "charge.dispute.closed",
    "charge.dispute.funds_withdrawn",
    "charge.dispute.funds_reinstated",
  ]) {
    const f = fixture();
    await f.call("/create", { provider: "stripe" });
    f.providers.stripeDispute = async () => ({
      registration: "reg1",
      provider: "stripe",
      ref: "du_fixture",
      paymentRef: "pi_fixture",
      amountMinor: 40000,
      status: "OPEN",
    });
    f.providers.stripeMatchesIntent = async (a, ref) => {
      assert.equal(a.providerRef, "cs_test_foo");
      assert.equal(ref, "pi_fixture");
    };
    f.store.flagDispute = async (r, a, key) => {
      r.paymentIncident = true;
      r.paymentApproved = false;
      a.reviewRequired = true;
      a.disputeRef = key;
    };
    const body = JSON.stringify({
      id: "evt_" + type.replaceAll(".", "_"),
      livemode: false,
      type,
      data: { object: { id: "du_fixture" } },
    });
    const t = Math.floor(fixed / 1000),
      key = await crypto.subtle.importKey(
        "raw",
        new TextEncoder().encode(env.STRIPE_WEBHOOK_SECRET),
        { name: "HMAC", hash: "SHA-256" },
        false,
        ["sign"],
      );
    const sig = Buffer.from(
      await crypto.subtle.sign(
        "HMAC",
        key,
        new TextEncoder().encode(t + "." + body),
      ),
    ).toString("hex");
    const deliver = () =>
      f.handler(
        new Request("https://api.example.test/api/v1/webhooks/stripe", {
          method: "POST",
          body,
          headers: { "stripe-signature": `t=${t},v1=${sig}` },
        }),
        env,
      );
    assert.equal((await deliver()).status, 200, type);
    assert.equal(f.registrations.get("reg1").paymentIncident, true);
    assert.equal(f.registrations.get("reg1").paymentApproved, false);
    assert.ok(f.attempts.get("reg1").disputeRef);
    assert.equal((await deliver()).status, 200);
  }
});

test("disputed expired attempt never advertises recovery availability", async () => {
  const f = fixture();
  await f.call("/create", { provider: "stripe" });
  const a = f.attempts.get("reg1");
  a.checkoutExpires = Math.floor(fixed / 1000) - 1;
  a.disputeRef = "dispute1";
  const res = await f.call("", undefined, "owner1", {
    ENABLE_ATTEMPT_RECOVERY: "true",
  });
  assert.equal(res.status, 200);
  assert.notEqual((await res.json()).recoveryAvailable, true);
});

test("idempotency keys bind project, event, provider, registration, attempt and operation", async () => {
  const attempt = { $id: "reg1", provider: "stripe", attemptNonce: "nonce1" };
  const base = await paymentIdempotencyKey(env, attempt, "create");
  const variants = [
    [{ ...env, APPWRITE_PROJECT_ID: "other" }, attempt, "create"],
    [{ ...env, EVENT_ID: "other" }, attempt, "create"],
    [env, { ...attempt, provider: "paypal" }, "create"],
    [env, { ...attempt, $id: "reg2" }, "create"],
    [env, { ...attempt, attemptNonce: "nonce2" }, "create"],
    [env, attempt, "capture"],
  ];
  for (const args of variants)
    assert.notEqual(await paymentIdempotencyKey(...args), base);
  assert.equal(await paymentIdempotencyKey(env, attempt, "create"), base);
});

test("Stripe dispute linked to an archived attempt flags incident and returns conflict", async () => {
  const f = fixture();
  await f.call("/create", { provider: "stripe" });
  f.providers.stripeDispute = async () => ({
    registration: "reg1",
    provider: "stripe",
    ref: "du_old",
    paymentRef: "pi_old",
    amountMinor: 40000,
    status: "OPEN",
  });
  f.providers.stripeMatchesIntent = async (a, ref) => {
    assert.equal(ref, "pi_old");
    if (a.providerRef !== "cs_test_old")
      throw new Fault(409, "provider_reference_mismatch");
  };
  f.store.history = async () => [
    {
      registrationId: "reg1",
      ownerId: "owner1",
      eventId: env.EVENT_ID,
      provider: "stripe",
      providerRef: "cs_test_old",
    },
  ];
  let flagged = 0;
  f.store.flagIncident = async (reg, key) => {
    assert.equal(reg, "reg1");
    assert.match(key, /^[a-f0-9]{32}$/);
    flagged++;
  };
  const body = JSON.stringify({
    id: "evt_archived_dispute",
    livemode: false,
    type: "charge.dispute.created",
    data: { object: { id: "du_old" } },
  });
  const t = Math.floor(fixed / 1000),
    key = await crypto.subtle.importKey(
      "raw",
      new TextEncoder().encode(env.STRIPE_WEBHOOK_SECRET),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["sign"],
    );
  const sig = Buffer.from(
    await crypto.subtle.sign(
      "HMAC",
      key,
      new TextEncoder().encode(t + "." + body),
    ),
  ).toString("hex");
  const res = await f.handler(
    new Request("https://api.example.test/api/v1/webhooks/stripe", {
      method: "POST",
      body,
      headers: { "stripe-signature": `t=${t},v1=${sig}` },
    }),
    { ...env, PAYMENT_ARCHIVE_TABLE_ID: "archive" },
  );
  assert.equal(res.status, 409);
  assert.equal(flagged, 1);
  assert.equal([...f.events.values()][0].processed, false);
});

test("real Appwrite dispute adapter freezes payment and registration in one transaction", async () => {
  const calls = [];
  const settings = {
    ...env,
    APPWRITE_ENDPOINT: "https://appwrite.example.test/v1",
    APPWRITE_DATABASE_ID: "db",
    REGISTRATION_TABLE_ID: "registrations",
    PAYMENT_TABLE_ID: "payments",
    IDENTITY_TABLE_ID: "identities",
    PAYMENT_EVENT_TABLE_ID: "events",
  };
  const fetcher = async (url, options) => {
    calls.push({
      path: new URL(url).pathname,
      method: options.method,
      body: options.body ? JSON.parse(options.body) : null,
    });
    if (
      new URL(url).pathname.endsWith("/transactions") &&
      options.method === "POST"
    )
      return Response.json({ $id: "tx1" });
    return Response.json({ ok: true });
  };
  const store = makeStore(settings, fetcher);
  await store.flagDispute({ $id: "reg1" }, { $id: "reg1" }, "dispute1");
  const patches = calls.filter(
    (c) => c.method === "PATCH" && c.body?.transactionId === "tx1",
  );
  assert.equal(patches.length, 2);
  assert.ok(
    patches.some(
      (c) =>
        c.path.endsWith("/payments/rows/reg1") &&
        c.body.data.reviewRequired === true &&
        c.body.data.disputeRef === "dispute1",
    ),
  );
  assert.ok(
    patches.some(
      (c) =>
        c.path.endsWith("/registrations/rows/reg1") &&
        c.body.data.paymentIncident === true &&
        c.body.data.paymentApproved === false,
    ),
  );
  assert.ok(
    calls.some(
      (c) => c.path.endsWith("/transactions/tx1") && c.body?.commit === true,
    ),
  );
});

test("real Appwrite dispute flag rolls back the payment freeze when the registration write fails", async () => {
  const calls = [];
  const settings = {
    ...env,
    APPWRITE_ENDPOINT: "https://appwrite.example.test/v1",
    APPWRITE_DATABASE_ID: "db",
    REGISTRATION_TABLE_ID: "registrations",
    PAYMENT_TABLE_ID: "payments",
    IDENTITY_TABLE_ID: "identities",
    PAYMENT_EVENT_TABLE_ID: "events",
  };
  const fetcher = async (url, options) => {
    const path = new URL(url).pathname;
    const body = options.body ? JSON.parse(options.body) : null;
    calls.push({ path, method: options.method, body });
    if (path.endsWith("/transactions") && options.method === "POST")
      return Response.json({ $id: "tx1" });
    if (path.endsWith("/registrations/rows/reg1") && options.method === "PATCH")
      return Response.json({ message: "unavailable" }, { status: 503 });
    return Response.json({ ok: true });
  };
  const store = makeStore(settings, fetcher);
  await assert.rejects(
    store.flagDispute({ $id: "reg1" }, { $id: "reg1" }, "dispute1"),
  );
  assert.ok(
    calls.some(
      (c) =>
        c.method === "PATCH" &&
        c.body?.transactionId === "tx1" &&
        c.path.endsWith("/payments/rows/reg1"),
    ),
  );
  assert.ok(
    calls.some(
      (c) =>
        c.method === "PATCH" &&
        c.body?.rollback === true &&
        c.path.endsWith("/transactions/tx1"),
    ),
  );
  assert.equal(
    calls.some((c) => c.method === "PATCH" && c.body?.commit === true),
    false,
  );
});

const disputeFake = () => {
  const rows = new Map();
  const settings = {
    ...env,
    APPWRITE_ENDPOINT: "https://appwrite.example.test/v1",
    APPWRITE_DATABASE_ID: "db",
    DISPUTE_TABLE_ID: "disputes",
    REGISTRATION_TABLE_ID: "registrations",
    PAYMENT_TABLE_ID: "payments",
    IDENTITY_TABLE_ID: "identities",
    PAYMENT_EVENT_TABLE_ID: "events",
  };
  const fetcher = async (url, options) => {
    const u = new URL(url),
      body = options.body ? JSON.parse(options.body) : {},
      m = u.pathname.match(/\/tables\/([^/]+)\/rows(?:\/([^/]+))?$/);
    if (u.pathname.endsWith("/transactions") && options.method === "POST")
      return Response.json({ $id: "tx1" });
    if (u.pathname.endsWith("/transactions/tx1")) return Response.json({});
    if (!m) return Response.json({ ok: true });
    const [, table, rowId] = m;
    const key = table + "/" + rowId;
    if (options.method === "GET" && rowId) {
      return rows.has(key)
        ? Response.json(rows.get(key))
        : Response.json({ message: "not found" }, { status: 404 });
    }
    if (options.method === "POST" && !rowId) {
      if (rows.has(table + "/" + body.rowId))
        return Response.json({ message: "conflict" }, { status: 409 });
      rows.set(table + "/" + body.rowId, { $id: body.rowId, ...body.data });
      return Response.json(rows.get(table + "/" + body.rowId));
    }
    if (options.method === "PATCH" && rowId) {
      const current = rows.get(key) ?? {};
      if (!body.transactionId || true) {
        rows.set(key, { ...current, ...body.data });
      }
      return Response.json(rows.get(key));
    }
    return Response.json({ ok: true });
  };
  return { rows, store: makeStore(settings, fetcher) };
};
const disputeRecord = {
  provider: "stripe",
  providerRef: "dp_1",
  paymentRef: "pi_1",
  amountMinor: 1000,
  currency: "EUR",
  status: "needs_response",
};
const disputeOwner = { $id: "reg1", ownerId: "owner1", eventId: env.EVENT_ID };
const disputeAttempt = {
  $id: "reg1",
  provider: "stripe",
  paymentRef: "pi_1",
  providerRef: "cs_1",
  ownerId: "owner1",
  eventId: env.EVENT_ID,
};

test("real Appwrite dispute adapter creates a dispute once and rejects a repeat with different evidence", async () => {
  const { rows, store } = disputeFake();
  const data = {
    registrationId: "reg1",
    ownerId: "owner1",
    eventId: env.EVENT_ID,
    providerRef: "dp_1",
    paymentRef: "pi_1",
    status: "needs_response",
    amountMinor: 1000,
    checkedAt: "2027-01-01T00:00:00.000Z",
  };
  await store.recordDispute(disputeOwner, disputeAttempt, "d1", data);
  assert.equal(rows.get("disputes/d1").status, "needs_response");
  await store.recordDispute(disputeOwner, disputeAttempt, "d1", data);
  assert.equal(
    [...rows.keys()].filter((k) => k.startsWith("disputes/")).length,
    1,
  );
  await assert.rejects(
    store.recordDispute(disputeOwner, disputeAttempt, "d1", {
      ...data,
      providerRef: "dp_other",
    }),
    (error) =>
      error instanceof Fault && error.code === "dispute_storage_mismatch",
  );
  assert.equal(rows.get("disputes/d1").providerRef, "dp_1");
});

test("real Appwrite dispute adapter clears a prior review when the dispute status changes", async () => {
  const { rows, store } = disputeFake();
  const data = {
    registrationId: "reg1",
    ownerId: "owner1",
    eventId: env.EVENT_ID,
    providerRef: "dp_1",
    paymentRef: "pi_1",
    status: "needs_response",
    amountMinor: 1000,
    checkedAt: "2027-01-01T00:00:00.000Z",
  };
  await store.recordDispute(disputeOwner, disputeAttempt, "d1", data);
  rows.get("disputes/d1").reviewedAt = "2027-01-02T00:00:00.000Z";
  rows.get("disputes/d1").reviewedBy = "staff1";
  rows.get("disputes/d1").reviewedStatus = "needs_response";
  await store.recordDispute(disputeOwner, disputeAttempt, "d1", {
    ...data,
    status: "won",
  });
  assert.equal(rows.get("disputes/d1").status, "won");
  assert.equal(rows.get("disputes/d1").reviewedAt, null);
  assert.equal(rows.get("disputes/d1").reviewedBy, null);
  assert.equal(rows.get("disputes/d1").reviewedStatus, null);
});

test("real Appwrite dispute adapter refuses to record without a distinct dispute table", async () => {
  const { rows, store } = disputeFake();
  const data = {
    registrationId: "reg1",
    ownerId: "owner1",
    eventId: env.EVENT_ID,
    providerRef: "dp_1",
    paymentRef: "pi_1",
    status: "needs_response",
    amountMinor: 1000,
    checkedAt: "2027-01-01T00:00:00.000Z",
  };
  const misconfigured = makeStore(
    {
      ...env,
      APPWRITE_ENDPOINT: "https://appwrite.example.test/v1",
      APPWRITE_DATABASE_ID: "db",
      APPWRITE_PROJECT_ID: "p",
      DISPUTE_TABLE_ID: "registrations",
      REGISTRATION_TABLE_ID: "registrations",
      PAYMENT_TABLE_ID: "payments",
      PAYMENT_EVENT_TABLE_ID: "events",
      IDENTITY_TABLE_ID: "identities",
    },
    async () => Response.json({ ok: true }),
  );
  await assert.rejects(
    misconfigured.recordDispute(disputeOwner, disputeAttempt, "d2", data),
    (error) =>
      error instanceof Fault && error.code === "dispute_config_required",
  );
  assert.equal(rows.has("disputes/d2"), false);
});
