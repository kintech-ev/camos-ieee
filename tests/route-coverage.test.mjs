import test from "node:test";
import assert from "node:assert/strict";
import { createAuthHandler } from "../workers/identity/index.mjs";
import {
  verifyCertificate,
  certificateNameHash,
} from "../workers/admin/attendance.mjs";
import { createAdminHandler } from "../workers/admin/index.mjs";
import { adminOperations } from "../workers/admin/operations.mjs";
import { createHandler as createPaymentHandler } from "../workers/registration-payment/index.mjs";
import { Fault } from "../workers/registration-payment/security.mjs";

const fixed = Date.parse("2027-02-01T10:00:00Z"),
  iso = (t) => new Date(t).toISOString();
const sessionName = "__Host-camos-session";
const identityEnv = {
  AUTH_ORIGIN: "https://auth.example.test",
  AUTH_ENABLED: "true",
  APPWRITE_ENV: "sandbox",
  AUTH_RATE_SECRET: "fixture-secret-that-is-longer-than-thirty-two-bytes",
  EVENT_ID: "event",
  APPWRITE_ENDPOINT: "https://appwrite.example.test/v1",
  APPWRITE_PROJECT_ID: "project",
  APPWRITE_DATABASE_ID: "db",
  CERTIFICATE_TABLE_ID: "cert",
  REGISTRATION_ROW_KEY: "reg-row-key",
};

function identityFixture() {
  let calls = 0,
    affiliations = 0;
  const account = {
    $id: "owner1",
    email: "user@example.test",
    status: true,
    emailVerification: true,
    name: "",
    prefs: {},
  };
  const store = {
    account: async (secret) => {
      calls++;
      if (secret !== "session-one")
        throw new Fault(401, "authentication_required");
      return account;
    },
    sendOtp: async () => {
      calls++;
      return { tokenId: "token-id", expire: fixed + 900000 };
    },
    redeemOtp: async () => {
      calls++;
      return {
        secret: "session-one",
        expire: new Date(fixed + 3600000).toISOString(),
      };
    },
    revoke: async () => {
      calls++;
    },
    mapping: async () => {
      calls++;
      return undefined;
    },
    link: async () => {
      calls++;
      return { ownerId: "owner1", provider: "orcid" };
    },
    linkedSession: async () => {
      calls++;
      return {
        secret: "session-one",
        expire: new Date(fixed + 3600000).toISOString(),
      };
    },
    saveProfile: async () => {
      calls++;
    },
    jwt: async () => {
      calls++;
      return "jwt";
    },
    links: async (owner) => {
      calls++;
      assert.equal(owner, "owner1");
      return [{ provider: "orcid", orcidId: "0000-0002-1825-0097" }];
    },
  };
  const handler = createAuthHandler({
    storeFactory: () => store,
    stateFactory: () => async () => ({ ok: true }),
    affiliationFetcher: async () => {
      affiliations++;
      return [{ name: "Sample University" }];
    },
    now: () => fixed,
  });
  const call = (method, path, cookie = "", body, override = {}) =>
    handler(
      new Request(identityEnv.AUTH_ORIGIN + path, {
        method,
        headers: {
          Origin: identityEnv.AUTH_ORIGIN,
          ...(cookie ? { Cookie: cookie } : {}),
          ...(body ? { "Content-Type": "application/json" } : {}),
          "CF-Connecting-IP": "192.0.2.1",
        },
        ...(body ? { body: JSON.stringify(body) } : undefined),
      }),
      { ...identityEnv, ...override },
    );
  return { call, store, counts: () => ({ calls, affiliations }) };
}

test("identity routes deny unauthenticated requests before touching storage", async () => {
  const f = identityFixture(),
    cookie = sessionName + "=session-one";
  const routes = [
    ["GET", "/api/registration"],
    ["POST", "/api/registration/save"],
    ["POST", "/api/registration/submit"],
    ["POST", "/api/registration/evidence"],
    ["POST", "/api/registration/privacy"],
    ["POST", "/api/registration/reprice"],
    ["POST", "/api/registration/cancel"],
    ["POST", "/api/registration/receipt"],
    ["GET", "/api/registration/payment"],
    ["POST", "/api/registration/payment/create"],
    ["POST", "/api/auth/profile"],
    ["GET", "/api/auth/affiliations"],
  ];
  for (const [method, path] of routes) {
    const res = await f.call(
      method,
      path,
      "",
      method === "POST" ? {} : undefined,
    );
    assert.equal(res.status, 401, `${method} ${path}`);
    const bad = await f.call(
      method,
      path,
      cookie,
      method === "POST" ? {} : undefined,
      { AUTH_ENABLED: "false" },
    );
    assert.equal(
      bad.status,
      503,
      `${method} ${path} fails closed when the service is disabled`,
    );
  }
  assert.equal(f.counts().calls, 0);
});

test("authorized affiliation and certificate routes reach their adapters", async () => {
  const f = identityFixture();
  const affiliations = await f.call(
    "GET",
    "/api/auth/affiliations",
    sessionName + "=session-one",
  );
  assert.equal(affiliations.status, 200);
  assert.deepEqual(await affiliations.json(), {
    suggestions: [{ name: "Sample University" }],
  });
  assert.equal(f.counts().affiliations, 1);

  assert.equal((await f.call("GET", "/api/certificates/verify")).status, 405);
  const malformed = await f.call("POST", "/api/certificates/verify", "", {
    code: "short",
    name: "Ada",
  });
  assert.equal(malformed.status, 400);

  const code = "0123456789abcdef0123456789abcdef",
    nameHash = await certificateNameHash(code, "Ada Researcher");
  const cert = {
    eventId: "event",
    registrationId: "reg1",
    nameHash,
    issuedAt: iso(fixed),
    issuer: "Committee",
  };
  const registration = {
    eventId: "event",
    certificateId: code,
    attendanceAt: iso(fixed),
    certificateRevokedAt: null,
  };
  const certEnv = {
    EVENT_ID: "event",
    ENABLE_CERTIFICATE_VERIFICATION: "true",
  };
  const store = {
    get: async (key) => (key === code ? cert : null),
    registration: async () => registration,
  };
  assert.equal(
    (await verifyCertificate(store, { code, name: "Ada Researcher" }, certEnv))
      .valid,
    true,
  );
  assert.equal(
    (await verifyCertificate(store, { code, name: "Other Person" }, certEnv))
      .valid,
    false,
  );
  await assert.rejects(
    verifyCertificate(
      store,
      { code, name: "Ada Researcher" },
      { ...certEnv, ENABLE_CERTIFICATE_VERIFICATION: "false" },
    ),
    (e) => e.status === 400 && e.code === "invalid_certificate_request",
  );
  assert.equal(
    (
      await verifyCertificate(
        {
          ...store,
          registration: async () => ({
            ...registration,
            certificateRevokedAt: iso(fixed),
          }),
        },
        { code, name: "Ada Researcher" },
        certEnv,
      )
    ).valid,
    false,
  );
});

const adminEnv = {
  ADMIN_ORIGIN: "https://admin.example.test",
  PARTICIPANT_ORIGIN: "https://participant.example.test",
  ADMIN_ENABLED: "true",
  APPWRITE_ENV: "sandbox",
  ADMIN_RATE_SECRET: "fixture-secret-that-is-longer-than-thirty-two-bytes",
  STAFF_APPWRITE_PROJECT_ID: "staff-project",
  STAFF_APPWRITE_ENDPOINT: "https://appwrite.example.test/v1",
  STAFF_AUTH_KEY: "fixture-staff-key",
  APPWRITE_PROJECT_ID: "project",
  EVENT_ID: "event",
  CERTIFICATE_TABLE_ID: "cert",
  PAPER_IMPORT_TABLE_ID: "papers",
  ADMIN_AUDIT_TABLE_ID: "audit",
  DISPUTE_TABLE_ID: "dispute",
  PAYMENT_TABLE_ID: "pay",
  REGISTRATION_TABLE_ID: "reg",
  ADMIN_WRITES_ENABLED: "true",
};
const actor = (...permissions) => ({ id: "staff1", permissions });
const adminCall = (method, path, who, store, body, override = {}) =>
  adminOperations(
    new Request(adminEnv.ADMIN_ORIGIN + path, {
      method,
      headers: { ...(body ? { "Content-Type": "application/json" } : {}) },
      ...(body ? { body: JSON.stringify(body) } : undefined),
    }),
    { ...adminEnv, ...override },
    who,
    fixed,
    store,
  );

test("admin routes deny unauthenticated requests before touching storage", async () => {
  let storeCalls = 0;
  const handler = createAdminHandler({
    staffFactory: () => ({
      account: async () => {
        throw Error("unexpected account");
      },
    }),
    stateFactory: () => async () => ({ ok: true }),
    storeFactory: () => {
      storeCalls++;
      return {};
    },
    now: () => fixed,
  });
  const routes = [
    ["GET", "/api/admin/registrations?scope=registration"],
    ["GET", "/api/admin/registrations/reg1?scope=registration"],
    ["GET", "/api/admin/registrations/reg1/document"],
    ["GET", "/api/admin/audit"],
    ["GET", "/api/admin/settings"],
    ["GET", "/api/admin/staff-roles?staffId=staff2"],
    ["POST", "/api/admin/staff-roles?staffId=staff2"],
    ["POST", "/api/admin/papers/import"],
    ["POST", "/api/admin/finance-report"],
  ];
  for (const [method, path] of routes) {
    const res = await handler(
      new Request(adminEnv.ADMIN_ORIGIN + path, {
        method,
        headers: {
          ...(method === "POST"
            ? {
                Origin: adminEnv.ADMIN_ORIGIN,
                "Content-Type": "application/json",
              }
            : {}),
        },
        ...(method === "POST" ? { body: "{}" } : undefined),
      }),
      adminEnv,
    );
    assert.equal(res.status, 401, `${method} ${path}`);
  }
  assert.equal(storeCalls, 0);
});

test("authorized staff-role, audit and settings routes enforce permissions", async () => {
  const roleUser = {
    $id: "staff2",
    name: "Ada",
    email: "ada@example.test",
    status: true,
    emailVerification: true,
    mfa: true,
    labels: ["camos-document-reviewer"],
  };
  const setCalls = [];
  const rolesStore = {
    record: async () => {},
    roles: () => ({
      get: async (k) => (k === "staff2" ? roleUser : null),
      set: async (k, labels) => {
        setCalls.push({ k, labels });
        roleUser.labels = labels;
        return roleUser;
      },
    }),
  };
  const roleEnv = { ENABLE_STAFF_ROLE_MANAGEMENT: "true" };
  const inspect = await adminCall(
    "GET",
    "/api/admin/staff-roles?staffId=staff2",
    actor("staff.roles.read"),
    rolesStore,
    undefined,
    roleEnv,
  );
  assert.equal(inspect.id, "staff2");
  assert.deepEqual(inspect.roles, ["camos-document-reviewer"]);
  await adminCall(
    "POST",
    "/api/admin/staff-roles?staffId=staff2",
    actor("staff.roles.write"),
    rolesStore,
    {
      roles: ["camos-scientific-chair"],
      expected: ["camos-document-reviewer"],
      reason: "Updated assignment",
    },
    roleEnv,
  );
  assert.deepEqual(setCalls, [
    { k: "staff2", labels: ["camos-scientific-chair"] },
  ]);
  await assert.rejects(
    adminCall(
      "GET",
      "/api/admin/staff-roles?staffId=staff2",
      actor("registrations.read"),
      rolesStore,
      undefined,
      roleEnv,
    ),
    (e) => e.status === 403,
  );

  const auditRow = {
    eventId: "event",
    $id: "audit1",
    action: "STUDENT_REVIEW",
    actorId: "staff1",
    registrationId: "reg1",
    reason: "Verified",
    result: "APPROVED",
    occurredAt: iso(fixed),
  };
  const auditStore = {
    listAudit: async (cursor) => {
      assert.equal(cursor, null);
      return [auditRow];
    },
  };
  const audit = await adminCall(
    "GET",
    "/api/admin/audit",
    actor("audit.read"),
    auditStore,
  );
  assert.equal(audit.items.length, 1);
  assert.equal(audit.items[0].action, "STUDENT_REVIEW");
  await assert.rejects(
    adminCall(
      "GET",
      "/api/admin/audit",
      actor("registrations.read"),
      auditStore,
    ),
    (e) => e.status === 403,
  );

  const settings = await adminCall(
    "GET",
    "/api/admin/settings",
    actor("settings.read"),
    {},
  );
  assert.equal(settings.eventId, "event");
  assert.equal(settings.writesEnabled, true);
  await assert.rejects(
    adminCall("GET", "/api/admin/settings", actor("registrations.read"), {}),
    (e) => e.status === 403,
  );
});

const paymentEnv = {
  PAYMENT_ENV: "sandbox",
  APPWRITE_ENV: "sandbox",
  STRIPE_SECRET_KEY: "sk_test_fixture",
  STRIPE_WEBHOOK_SECRET: "whsec_fixture",
  PAYPAL_CLIENT_ID: "id",
  PAYPAL_CLIENT_SECRET: "secret",
  PAYPAL_MERCHANT_ID: "merchant",
  PAYPAL_WEBHOOK_ID: "webhook",
  APPWRITE_API_KEY: "api-key",
  APPWRITE_PROJECT_ID: "project",
  PARTICIPANT_ORIGIN: "https://participant.example.test",
  EVENT_ID: "event",
  ACCOUNT_LIMIT: { limit: async () => ({ success: true }) },
};

test("payment routes deny unauthenticated requests and keep per-client edge buckets", async () => {
  const edgeKeys = [];
  const env = {
    ...paymentEnv,
    EDGE_LIMIT: {
      limit: async ({ key }) => {
        edgeKeys.push(key);
        return { success: true };
      },
    },
  };
  let participantAuthenticated = false;
  const handler = createPaymentHandler({
    storeFactory: () => ({
      authenticate: async (request) => {
        if (!participantAuthenticated)
          throw new Fault(401, "authentication_required");
        assert.match(request.headers.get("authorization") || "", /^Bearer /);
        return "owner1";
      },
      identity: async () => [
        { orcidVerified: true, orcidId: "0000-0002-1825-0097" },
      ],
    }),
    affiliationFetcher: async () => [{ name: "Sample University" }],
  });
  const call = (method, path, headers = {}, body) =>
    handler(
      new Request(paymentEnv.PARTICIPANT_ORIGIN + path, { method, headers }),
      env,
    );
  for (const path of [
    "/api/v1/registrations/reg1/payment",
    "/api/v1/profile/affiliations",
  ]) {
    const res = await call("GET", path);
    assert.equal(res.status, 401, path);
  }
  assert.deepEqual(edgeKeys, ["client:unknown", "client:unknown"]);
  edgeKeys.length = 0;
  await call("GET", "/api/v1/registrations/reg1/payment", {
    "X-Camos-Client-IP": "198.51.100.7",
  });
  await call("GET", "/api/v1/registrations/reg1/payment", {
    "CF-Connecting-IP": "203.0.113.9",
    "X-Camos-Client-IP": "198.51.100.7",
  });
  await call("GET", "/api/v1/registrations/reg1/payment", {
    "X-Camos-Client-IP": "not-an-address",
  });
  assert.deepEqual(edgeKeys, [
    "client:198.51.100.7",
    "client:203.0.113.9",
    "client:unknown",
  ]);
  participantAuthenticated = true;
  const affiliations = await call("GET", "/api/v1/profile/affiliations", {
    Authorization: "Bearer a.b.c",
  });
  assert.equal(affiliations.status, 200);
  assert.deepEqual(await affiliations.json(), {
    suggestions: [{ name: "Sample University" }],
  });
});

test("payment webhook and origin guards reject unverified requests", async () => {
  const env = {
    ...paymentEnv,
    EDGE_LIMIT: { limit: async () => ({ success: true }) },
  };
  const handler = createPaymentHandler({ storeFactory: () => ({}) });
  const stripe = await handler(
    new Request(paymentEnv.PARTICIPANT_ORIGIN + "/api/v1/webhooks/stripe", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{}",
    }),
    env,
  );
  assert.equal(stripe.status, 401);
  const paypal = await handler(
    new Request(paymentEnv.PARTICIPANT_ORIGIN + "/api/v1/webhooks/paypal", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{}",
    }),
    env,
  );
  assert.ok(
    [400, 401].includes(paypal.status),
    `unexpected paypal webhook status ${paypal.status}`,
  );
  const crossOrigin = await handler(
    new Request(
      paymentEnv.PARTICIPANT_ORIGIN +
        "/api/v1/registrations/reg1/payment/create",
      { method: "POST", headers: { Origin: "https://evil.test" }, body: "{}" },
    ),
    env,
  );
  assert.equal(crossOrigin.status, 403);
});

function rateState() {
  const buckets = new Map();
  return async (key, op, data, now) => {
    if (op !== "rate") return { ok: true };
    const s =
      buckets.get(key) && buckets.get(key).until > now
        ? buckets.get(key)
        : { count: 0, until: now + data.window };
    if (s.count >= data.max) return { ok: false };
    s.count++;
    buckets.set(key, s);
    return { ok: true, until: s.until };
  };
}

test("identity shared-address ceiling admits a campus NAT while the profile bucket binds", async () => {
  const shared = rateState();
  const handler = createAuthHandler({
    storeFactory: () => ({}),
    stateFactory: () => shared,
    affiliationFetcher: async () => [],
    now: () => fixed,
  });
  const me = () =>
    handler(
      new Request(identityEnv.AUTH_ORIGIN + "/api/auth/me", {
        headers: { "CF-Connecting-IP": "192.0.2.50" },
      }),
      identityEnv,
    );
  for (let i = 0; i < 2400; i++)
    assert.equal((await me()).status, 200, `shared-address request ${i + 1}`);
  assert.equal(
    (await me()).status,
    429,
    "shared-address ceiling rejects the 2401st request",
  );

  let writes = 0;
  const store = {
    account: async () => ({
      $id: "owner1",
      email: "user@example.test",
      status: true,
      emailVerification: true,
      prefs: {},
    }),
    saveProfile: async () => {
      writes++;
    },
  };
  const writesState = rateState();
  const writesHandler = createAuthHandler({
    storeFactory: () => store,
    stateFactory: () => writesState,
    now: () => fixed,
  });
  const profile = () =>
    writesHandler(
      new Request(identityEnv.AUTH_ORIGIN + "/api/auth/profile", {
        method: "POST",
        headers: {
          Origin: identityEnv.AUTH_ORIGIN,
          "Content-Type": "application/json",
          Cookie: sessionName + "=session-one",
          "CF-Connecting-IP": "192.0.2.51",
        },
        body: JSON.stringify({ name: "A", institution: "B", country: "C" }),
      }),
      identityEnv,
    );
  for (let i = 0; i < 30; i++)
    assert.equal((await profile()).status, 200, `profile request ${i + 1}`);
  assert.equal((await profile()).status, 429);
  assert.equal(writes, 30);
});

test("admin shared-address ceiling admits a shared office while the per-staff bucket binds", async () => {
  const meState = rateState();
  const meHandler = createAdminHandler({
    staffFactory: () => ({
      account: async () => {
        throw new Fault(401, "staff_auth_failed");
      },
    }),
    stateFactory: () => meState,
    storeFactory: () => ({}),
    operations: async () => ({ ok: true }),
    now: () => fixed,
  });
  const me = () =>
    meHandler(
      new Request(adminEnv.ADMIN_ORIGIN + "/api/staff/me", {
        headers: { "CF-Connecting-IP": "192.0.2.60" },
      }),
      adminEnv,
    );
  for (let i = 0; i < 600; i++)
    assert.equal((await me()).status, 200, `shared-address request ${i + 1}`);
  assert.equal(
    (await me()).status,
    429,
    "shared-address ceiling rejects the 601st request",
  );

  const staff = { id: "staff1", permissions: ["settings.read"] };
  const staffState = rateState();
  const staffHandler = createAdminHandler({
    staffFactory: () => ({ account: async () => staff }),
    stateFactory: () => staffState,
    storeFactory: () => ({}),
    operations: async () => ({ ok: true }),
    now: () => fixed,
  });
  const op = () =>
    staffHandler(
      new Request(adminEnv.ADMIN_ORIGIN + "/api/admin/settings", {
        headers: {
          Cookie: "__Host-camos-staff-session=session-one",
          "CF-Connecting-IP": "192.0.2.61",
        },
      }),
      adminEnv,
    );
  for (let i = 0; i < 100; i++)
    assert.equal((await op()).status, 200, `staff request ${i + 1}`);
  assert.equal(
    (await op()).status,
    429,
    "per-staff bucket rejects the 101st request",
  );
});
