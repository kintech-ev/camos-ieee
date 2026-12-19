import test from "node:test";
import assert from "node:assert/strict";
import {
  registrationStore,
  registrationPolicy,
  registrationId,
  handleRegistration,
} from "../workers/identity/registration/registration.mjs";
import { Fault } from "../workers/security/security.mjs";
const now = Date.parse("2026-12-16T20:00:00Z"),
  origin = "https://auth.example.test";
const catalog = {
  eventId: "event",
  version: "policy1",
  currency: "EUR",
  openAt: new Date(now - 3600000).toISOString(),
  closeAt: new Date(now + 6 * 3600000).toISOString(),
  policyUrl: "https://event.example.test/policies",
  fees: {
    "full-author": 40000,
    "full-student-author": 40000,
    "full-regular": 40000,
    "student-non-author": 20000,
    online: 20000,
  },
  autoQuoteCategories: ["full-regular"],
};
const env = {
  APPWRITE_ENV: "sandbox",
  APPWRITE_PROJECT_ID: "project",
  APPWRITE_DATABASE_ID: "db",
  APPWRITE_ENDPOINT: "https://appwrite.example.test/v1",
  REGISTRATION_TABLE_ID: "registrations",
  REGISTRATION_REVISION_TABLE_ID: "revisions",
  REGISTRATION_ROW_KEY: "fixture-row",
  AUTH_ORIGIN: origin,
  REGISTRATION_ENABLED: "true",
  REGISTRATION_SUBMISSION_ENABLED: "true",
  EVENT_ID: "event",
  REGISTRATION_CATALOG_JSON: JSON.stringify(catalog),
};
const user = {
    $id: "owner1",
    email: "user@example.test",
    emailVerification: true,
  },
  other = {
    $id: "owner2",
    email: "other@example.test",
    emailVerification: true,
  };
const fields = {
  category: "full-regular",
  name: "Sample Researcher",
  institution: "Example University",
  country: "Brazil",
  paperId: "",
  payerType: "self",
  payerName: "",
  payerEmail: "",
  payerCountry: "",
};
function fixture() {
  const rows = new Map(),
    finals = new Map(),
    calls = [];
  const store = {
    latest: async (reg) =>
      structuredClone(
        [...rows.values()]
          .filter((x) => x.registrationId === reg)
          .sort((a, b) => b.version - a.version)[0] || null,
      ),
    final: async (reg) => structuredClone(finals.get(reg) || null),
    append: async (row, data) => {
      if (rows.has(row)) throw new Fault(409, "registration_changed");
      rows.set(row, { $id: row, ...structuredClone(data) });
    },
    submit: async (row, data, reg, record) => {
      if (rows.has(row) || finals.has(reg))
        throw new Fault(409, "registration_changed");
      rows.set(row, { $id: row, ...structuredClone(data) });
      finals.set(reg, { $id: reg, ...structuredClone(record) });
    },
  };
  const identity = {
    jwt: async (session) => {
      assert.equal(session, "server-session");
      return "test.jwt.secret";
    },
  };
  const call = (
    op = "",
    body,
    account = user,
    overrides = {},
    time = now,
    headers = {},
  ) =>
    handleRegistration(
      new Request(origin + "/api/registration" + (op ? "/" + op : ""), {
        method: body === undefined ? "GET" : "POST",
        headers: {
          ...(body === undefined ? {} : { "Content-Type": "application/json" }),
          ...headers,
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      }),
      { ...env, ...overrides },
      account,
      "server-session",
      identity,
      time,
      () => store,
    );
  return { rows, finals, store, call, calls };
}
const fault = (status, code) => (e) =>
  e instanceof Fault && e.status === status && e.code === code;
test("configuration has no fee or submit default; catalog is validated and only approved policy opens submission", async () => {
  const p = registrationPolicy(
    { ...env, REGISTRATION_CATALOG_JSON: undefined },
    now,
  );
  assert.equal(p.catalog, null);
  assert.equal(p.open, false);
  assert.equal(registrationPolicy(env, now).open, true);
  assert.equal(registrationPolicy(env, now + 7 * 3600000).open, false);
  for (const c of [
    { ...catalog, autoQuoteCategories: ["full-student-author"] },
    { ...catalog, fees: { ...catalog.fees, online: -1 } },
    { ...catalog, eventId: "other" },
  ])
    assert.throws(
      () =>
        registrationPolicy(
          { ...env, REGISTRATION_CATALOG_JSON: JSON.stringify(c) },
          now,
        ),
      fault(503, "invalid_catalog"),
    );
});
test("private server-side draft persists, resumes and isolates two accounts", async () => {
  const f = fixture(),
    a = await f.call();
  assert.equal(a.version, 0);
  const saved = await f.call("save", { version: 0, fields });
  assert.equal(saved.version, 1);
  const again = await f.call();
  assert.deepEqual(again.fields, fields);
  const b = await f.call("", undefined, other);
  assert.equal(b.version, 0);
  assert.notEqual(a.registrationId, b.registrationId);
  assert.equal(b.fields.name, "");
  assert.equal(
    (
      await f.call(
        "save",
        { version: 0, fields: { ...fields, name: "Other" } },
        other,
      )
    ).fields.name,
    "Other",
  );
  assert.equal((await f.call()).fields.name, fields.name);
  assert.notEqual(
    await registrationId(env, user.$id),
    await registrationId({ ...env, EVENT_ID: "other" }, user.$id),
  );
});
test("owner cannot set amount, owner, eligibility, status, quote, or extra fields", async () => {
  const f = fixture();
  for (const extra of [
    { ownerId: "owner2" },
    { amountMinor: 1 },
    { paymentApproved: true },
    { status: "CONFIRMED" },
    { quoteMinor: 1 },
    { studentReview: "APPROVED" },
  ])
    await assert.rejects(
      f.call("save", { version: 0, fields: { ...fields, ...extra } }),
      fault(400, "invalid_registration_fields"),
    );
  await assert.rejects(
    f.call("save", { version: 0, fields, ownerId: "owner2" }),
    fault(400, "invalid_registration_request"),
  );
  await assert.rejects(
    f.call("", undefined, { ...user, emailVerification: false }),
    fault(403, "verified_account_required"),
  );
  assert.equal(f.rows.size, 0);
});
test("concurrent writes cannot overwrite same version; stale revision fails", async () => {
  const f = fixture(),
    xs = await Promise.allSettled([
      f.call("save", { version: 0, fields }),
      f.call("save", { version: 0, fields: { ...fields, name: "Different" } }),
    ]);
  assert.equal(xs.filter((x) => x.status === "fulfilled").length, 1);
  assert.equal(
    xs.find((x) => x.status === "rejected").reason.code,
    "registration_changed",
  );
  assert.equal((await f.call()).version, 1);
  await assert.rejects(
    f.call("save", { version: 0, fields }),
    fault(409, "registration_changed"),
  );
});
test("only valid submitted revision creates server-derived quote and immutable registration", async () => {
  const f = fixture();
  await f.call("save", { version: 0, fields });
  await assert.rejects(
    f.call("submit", { version: 1, policyVersion: "old", accepted: true }),
    fault(409, "submission_closed_or_policy_changed"),
  );
  await assert.rejects(
    f.call("submit", { version: 1, policyVersion: "policy1", accepted: false }),
    fault(409, "submission_closed_or_policy_changed"),
  );
  const a = await f.call("submit", {
    version: 1,
    policyVersion: "policy1",
    accepted: true,
  });
  assert.equal(a.status, "SUBMITTED");
  assert.equal(a.payment.amountMinor, 40000);
  assert.equal(a.payment.approved, true);
  assert.equal(a.payment.checkoutAvailable, false);
  assert.equal(f.finals.size, 1);
  assert.equal(f.finals.values().next().value.ownerId, user.$id);
  assert.deepEqual(
    await f.call("submit", {
      version: 1,
      policyVersion: "policy1",
      accepted: true,
    }),
    await f.call(),
  );
  await assert.rejects(
    f.call("save", { version: 2, fields: { ...fields, category: "online" } }),
    fault(409, "registration_changed"),
  );
});
test("student and author requirements never approve payment from participant data", async () => {
  for (const category of [
    "full-author",
    "full-student-author",
    "student-non-author",
    "online",
  ]) {
    const f = fixture();
    await f.call("save", {
      version: 0,
      fields: {
        ...fields,
        category,
        ...(category.includes("author") && category !== "student-non-author"
          ? { paperId: "paper-1" }
          : {}),
      },
    });
    const a = await f.call("submit", {
      version: 1,
      policyVersion: "policy1",
      accepted: true,
    });
    assert.equal(a.payment.approved, false);
    assert.equal(a.payment.amountMinor, null);
    const r = f.finals.values().next().value;
    assert.equal(
      r.studentReview,
      category.includes("student") ? "PENDING" : "NOT_REQUIRED",
    );
    assert.equal(
      r.authorReview,
      ["full-author", "full-student-author"].includes(category)
        ? "PENDING"
        : "NOT_REQUIRED",
    );
  }
});
test("partial draft allowed but incomplete or forged payer fields cannot submit", async () => {
  const f = fixture();
  await f.call("save", {
    version: 0,
    fields: {
      ...fields,
      payerType: "institution",
      payerName: "",
      payerEmail: "",
      payerCountry: "",
    },
  });
  await assert.rejects(
    f.call("submit", { version: 1, policyVersion: "policy1", accepted: true }),
    fault(400, "required_registration_fields"),
  );
  await assert.rejects(
    f.call("save", {
      version: 1,
      fields: { ...fields, payerEmail: "hidden@example.test" },
    }),
    fault(400, "unexpected_payer_fields"),
  );
  await assert.rejects(
    f.call("save", { version: 1, fields: { ...fields, paperId: "other-id" } }),
    fault(400, "unexpected_paper_reference"),
  );
  await assert.rejects(
    f.call("save", {
      version: 1,
      fields: { ...fields, payerType: "institution", payerEmail: "bad" },
    }),
    fault(400, "invalid_billing_email"),
  );
});
test("submission versus stale save race yields exactly one accepted version", async () => {
  const f = fixture();
  await f.call("save", { version: 0, fields });
  const xs = await Promise.allSettled([
    f.call("submit", { version: 1, policyVersion: "policy1", accepted: true }),
    f.call("save", { version: 1, fields: { ...fields, name: "Later" } }),
  ]);
  assert.equal(xs.filter((x) => x.status === "fulfilled").length, 1);
  const a = await f.call();
  assert.equal(a.version, 2);
  assert.equal(f.finals.size, a.status === "SUBMITTED" ? 1 : 0);
});
test("disabled gate and closing time fail closed without preventing draft save", async () => {
  const f = fixture();
  await assert.rejects(
    f.call("", undefined, user, { REGISTRATION_ENABLED: "false" }),
    fault(503, "registration_disabled"),
  );
  await f.call("save", { version: 0, fields });
  await assert.rejects(
    f.call(
      "submit",
      { version: 1, policyVersion: "policy1", accepted: true },
      user,
      { REGISTRATION_SUBMISSION_ENABLED: "false" },
    ),
    fault(409, "submission_closed_or_policy_changed"),
  );
  await assert.rejects(
    f.call(
      "submit",
      { version: 1, policyVersion: "policy1", accepted: true },
      user,
      {},
      now + 7 * 3600000,
    ),
    fault(409, "submission_closed_or_policy_changed"),
  );
  assert.equal(f.finals.size, 0);
});
test("cross-owner or corrupt storage rows are rejected, not disclosed", async () => {
  const f = fixture();
  await f.call("save", { version: 0, fields });
  f.rows.values().next().value.ownerId = "owner2";
  await assert.rejects(f.call(), fault(503, "registration_storage_mismatch"));
});
test("payment bridge binds registration from account, never returns JWT or unexpected data", async () => {
  const f = fixture(),
    calls = [];
  await f.call("save", { version: 0, fields });
  await f.call("submit", {
    version: 1,
    policyVersion: "policy1",
    accepted: true,
  });
  const binding = {
    fetch: async (req) => {
      calls.push(req);
      return Response.json({
        status: "awaiting_payment",
        environment: "sandbox",
        provider: "stripe",
        amountMinor: 40000,
        currency: "EUR",
        checkoutUrl: "https://checkout.stripe.com/c/pay/fixture",
        secret: "not-for-client",
      });
    },
  };
  const e = { ENABLE_PAYMENT_BRIDGE: "true", PAYMENTS: binding };
  await assert.rejects(
    f.call(
      "payment/create",
      { provider: "stripe", registrationId: "other" },
      user,
      e,
    ),
    fault(400, "invalid_payment_request"),
  );
  const a = await f.call("payment/create", { provider: "stripe" }, user, e);
  assert.equal(a.checkoutUrl, "https://checkout.stripe.com/c/pay/fixture");
  assert.equal(a.secret, undefined);
  assert.equal(a.jwt, undefined);
  assert.equal(calls[0].headers.get("authorization"), "Bearer test.jwt.secret");
  assert.equal(calls[0].headers.get("origin"), origin);
  assert.equal(
    new URL(calls[0].url).pathname,
    "/api/v1/registrations/" +
      (await registrationId(env, user.$id)) +
      "/payment/create",
  );
  await assert.rejects(
    f.call("payment/create", { provider: "stripe" }, other, e),
    fault(503, "payment_not_enabled"),
  );
  await assert.rejects(
    f.call("payment/create", { provider: "stripe" }, user, {
      ...e,
      PAYMENTS: {
        fetch: async () =>
          Response.json({
            status: "awaiting_payment",
            environment: "sandbox",
            provider: "stripe",
            amountMinor: 40000,
            currency: "EUR",
            checkoutUrl: "https://evil.test/",
          }),
      },
    }),
    fault(502, "invalid_checkout_url"),
  );
  await assert.rejects(
    f.call("payment/create", { provider: "stripe" }, user, {
      ...e,
      PAYMENTS: {
        fetch: async () =>
          Response.json({
            status: "awaiting_payment",
            environment: "production",
            provider: "stripe",
            amountMinor: 40000,
            currency: "EUR",
            checkoutUrl: "https://checkout.stripe.com/c/pay/fixture",
          }),
      },
    }),
    fault(502, "invalid_payment_environment"),
  );
  await assert.rejects(
    f.call(
      "payment/create",
      { provider: "stripe" },
      user,
      e,
      now + 2 * 3600000,
    ),
    fault(409, "quote_not_approved"),
  );
});
test("payment bridge forwards only the validated platform client address", async () => {
  const f = fixture(),
    seen = [];
  await f.call("save", { version: 0, fields });
  await f.call("submit", {
    version: 1,
    policyVersion: "policy1",
    accepted: true,
  });
  const binding = {
    fetch: async (req) => {
      seen.push(req);
      return Response.json({
        status: "awaiting_payment",
        environment: "sandbox",
        provider: "stripe",
        amountMinor: 40000,
        currency: "EUR",
        checkoutUrl: "https://checkout.stripe.com/c/pay/fixture",
      });
    },
  };
  const e = { ENABLE_PAYMENT_BRIDGE: "true", PAYMENTS: binding };
  const call = (headers) =>
    f.call("payment/create", { provider: "stripe" }, user, e, now, headers);
  await call({ "cf-connecting-ip": "203.0.113.7" });
  assert.equal(seen.at(-1).headers.get("x-camos-client-ip"), "203.0.113.7");
  await call({ "cf-connecting-ip": "2001:db8::1" });
  assert.equal(seen.at(-1).headers.get("x-camos-client-ip"), "2001:db8::1");
  await call({ "cf-connecting-ip": "203.0.113.7, 10.0.0.1" });
  assert.equal(seen.at(-1).headers.get("x-camos-client-ip"), null);
  await call({ "cf-connecting-ip": "evil.example.test" });
  assert.equal(seen.at(-1).headers.get("x-camos-client-ip"), null);
  await call({ "x-forwarded-client-ip": "198.51.100.9" });
  assert.equal(seen.at(-1).headers.get("x-camos-client-ip"), null);
  await call({});
  assert.equal(seen.at(-1).headers.get("x-camos-client-ip"), null);
  assert.ok(seen.every((req) => !req.headers.has("x-forwarded-client-ip")));
  assert.ok(seen.every((req) => !req.headers.has("cookie")));
});
test("Appwrite adapter stages both rows in one transaction, private ACLs and rollback on failure", async () => {
  const calls = [];
  let fail = false;
  const store = registrationStore(env, async (url, opt) => {
    const x = {
      url,
      method: opt.method,
      body: opt.body ? JSON.parse(opt.body) : null,
      headers: opt.headers,
    };
    calls.push(x);
    if (url.endsWith("/transactions")) return Response.json({ $id: "tx1" });
    if (fail && url.endsWith("/registrations/rows"))
      return Response.json({ type: "conflict" }, { status: 409 });
    return Response.json({});
  });
  await store.submit("rev1", { version: 1 }, "reg1", { ownerId: "owner1" });
  assert.deepEqual(
    calls.map((x) => x.method),
    ["POST", "POST", "POST", "PATCH"],
  );
  assert.deepEqual(calls[1].body, {
    rowId: "rev1",
    data: { version: 1 },
    permissions: [],
    transactionId: "tx1",
  });
  assert.equal(calls[2].body.transactionId, "tx1");
  assert.deepEqual(calls[3].body, { commit: true });
  assert.ok(calls.every((c) => c.headers["X-Appwrite-Key"] === "fixture-row"));
  fail = true;
  await assert.rejects(
    store.submit("rev1", { version: 1 }, "reg1", { ownerId: "owner1" }),
    fault(409, "registration_changed"),
  );
  assert.deepEqual(calls.at(-1).body, { rollback: true });
});
import { sendRegistrationReceipt } from "../workers/identity/receipt.mjs";
test("Resend receipt is idempotent, fixed recipient and fixed template, no provider token exposed", async () => {
  const reg = "registration-fixture",
    record = {
      $id: reg,
      ownerId: user.$id,
      eventId: "event",
      status: "SUBMITTED",
      contactEmail: user.email,
      submittedAt: new Date(now).toISOString(),
    },
    calls = [];
  const e = {
    ...env,
    ENABLE_REGISTRATION_EMAIL: "true",
    RESEND_API_KEY: "fixture-mail-key-not-real",
    RESEND_FROM_EMAIL: "noreply@example.test",
  };
  const store = {
    markReceipt: async (id, data) => {
      assert.equal(id, reg);
      Object.assign(record, data);
    },
  };
  const fetcher = async (url, opt) => {
    calls.push({ url, opt });
    return Response.json({ id: "provider-message-id" });
  };
  const input = {
    env: e,
    record,
    registrationId: reg,
    account: user,
    now,
    store,
    fetcher,
  };
  assert.deepEqual(await sendRegistrationReceipt(input), { accepted: true });
  assert.equal(calls[0].url, "https://api.resend.com/emails");
  assert.equal(
    calls[0].opt.headers["Idempotency-Key"],
    "camos-registration-receipt-v1/" + reg,
  );
  assert.deepEqual(JSON.parse(calls[0].opt.body).to, [user.email]);
  assert.match(
    JSON.parse(calls[0].opt.body).text,
    /acknowledges submission only/,
  );
  assert.deepEqual(await sendRegistrationReceipt(input), { accepted: true });
  assert.equal(calls.length, 1);
  await assert.rejects(
    sendRegistrationReceipt({ ...input, account: other }),
    fault(403, "receipt_not_authorized"),
  );
  await assert.rejects(
    sendRegistrationReceipt({
      ...input,
      account: { ...user, email: other.email },
    }),
    fault(409, "receipt_contact_changed"),
  );
  assert.equal(calls.length, 1);
});
test("ambiguous Resend responses permit bounded same-key retry, not a new send outside window", async () => {
  const reg = "registration-fixture",
    record = {
      $id: reg,
      ownerId: user.$id,
      eventId: "event",
      status: "SUBMITTED",
      contactEmail: user.email,
      submittedAt: new Date(now).toISOString(),
    },
    keys = [];
  const e = {
    ...env,
    ENABLE_REGISTRATION_EMAIL: "true",
    RESEND_API_KEY: "fixture-mail-key-not-real",
    RESEND_FROM_EMAIL: "noreply@example.test",
  };
  const store = {
    markReceipt: async () => {
      throw new Fault(503, "storage unavailable");
    },
  };
  const input = {
    env: e,
    record,
    registrationId: reg,
    account: user,
    now,
    store,
    fetcher: async (url, opt) => {
      keys.push(opt.headers["Idempotency-Key"]);
      return Response.json({ id: "provider-message-id" });
    },
  };
  await assert.rejects(sendRegistrationReceipt(input));
  await assert.rejects(sendRegistrationReceipt({ ...input, now: now + 1000 }));
  assert.equal(keys[0], keys[1]);
  await assert.rejects(
    sendRegistrationReceipt({ ...input, now: now + 12 * 3600000 }),
    fault(409, "receipt_retry_window_closed"),
  );
  assert.equal(keys.length, 2);
  await assert.rejects(
    sendRegistrationReceipt({
      ...input,
      env: { ...e, RESEND_FROM_EMAIL: "bad\r\nBcc:a@b.test" },
    }),
    fault(503, "receipt_disabled"),
  );
});
import { generateSchema } from "../scripts/appwrite-schema.mjs";
test("generated Appwrite schema contains private ACLs, required indexes, nullable quote and receipt columns, no secret", () => {
  const schema = generateSchema(env);
  assert.equal(schema.projectId, "project");
  assert.equal(schema.tables.length, 14);
  for (const t of schema.tables) {
    assert.deepEqual(t.$permissions, []);
    assert.equal(t.rowSecurity, true);
  }
  const reg = schema.tables.find((t) => t.$id === "registrations"),
    rev = schema.tables.find((t) => t.$id === "revisions"),
    link = schema.tables[0];
  assert.deepEqual(link.indexes[0].columns, ["ownerId", "provider"]);
  assert.equal(link.indexes[0].type, "unique");
  assert.deepEqual(rev.indexes[0].columns, ["registrationId", "version"]);
  assert.equal(
    reg.columns.find((c) => c.key === "quoteExpiresAt").required,
    false,
  );
  assert.equal(
    reg.columns.find((c) => c.key === "receiptProviderId").required,
    false,
  );
  assert.equal(
    JSON.stringify(schema).includes(env.REGISTRATION_ROW_KEY),
    false,
  );
  assert.throws(() =>
    generateSchema({ ...env, REGISTRATION_REVISION_TABLE_ID: "registrations" }),
  );
  const production = generateSchema({
    ...env,
    APPWRITE_ENV: "production",
    APPWRITE_API_KEY: "must-not-appear",
    STRIPE_SECRET_KEY: "must-not-appear",
  });
  assert.equal(production.mode, "production");
  assert.equal(production.tablesDB[0].name, "CAMoS production");
  assert.equal(JSON.stringify(production).includes("must-not-appear"), false);
  assert.throws(() => generateSchema({ ...env, APPWRITE_ENV: "live" }));
});
