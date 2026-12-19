import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";
import { adminOperations } from "../workers/admin/operations.mjs";
import { createAdminHandler } from "../workers/admin/index.mjs";
import { permissions, staffStore } from "../workers/admin/auth.mjs";
import { parsePaperCsv } from "../workers/admin/papers.mjs";
import { registrationId } from "../workers/identity/registration/registration.mjs";
import {
  uploadEvidence,
  verifiedEvidenceBytes,
  validatePdf,
  MAX_EVIDENCE,
} from "../workers/identity/evidence.mjs";
import { IdentityState } from "../workers/identity/state.mjs";
const now = Date.parse("2027-02-01T10:00:00Z"),
  iso = (t) => new Date(t).toISOString(),
  json = (x) => Response.json(x);
const origin = "https://staff.example.test",
  ev = {
    ADMIN_ORIGIN: origin,
    PARTICIPANT_ORIGIN: "https://participant.example.test",
    ADMIN_ENABLED: "true",
    APPWRITE_ENV: "sandbox",
    ADMIN_RATE_SECRET: "t".repeat(40),
    APPWRITE_PROJECT_ID: "project",
    STAFF_APPWRITE_PROJECT_ID: "staffproject",
    STAFF_APPWRITE_ENDPOINT: "https://appwrite.example.test/v1",
    STAFF_AUTH_KEY: "fake-test-only",
    EVENT_ID: "camos-2027",
    ADMIN_WRITES_ENABLED: "true",
    DOCUMENTS_ENABLED: "true",
    REGISTRATION_ENABLED: "true",
    REGISTRATION_SUBMISSION_ENABLED: "true",
    ADMIN_AUTHOR_QUOTE_ALLOWED: "true",
    REGISTRATION_CATALOG_JSON: JSON.stringify({
      eventId: "camos-2027",
      version: "policy1",
      currency: "EUR",
      openAt: iso(now - 1000),
      closeAt: iso(now + 86400000),
      policyUrl: "https://example.test/policy",
      fees: {
        "full-author": 40000,
        "full-student-author": 40000,
        "full-regular": 40000,
        "student-non-author": 20000,
        online: 20000,
      },
      autoQuoteCategories: ["full-regular"],
    }),
  };
const actor = (...p) => ({ id: "staff1", permissions: p });
const request = (path, body) =>
  new Request(origin + path, {
    ...(body === undefined
      ? {}
      : {
          method: "POST",
          headers: { Origin: origin, "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }),
  });
const admin = (store, a, path, body, env = ev) =>
  adminOperations(request(path, body), env, a, now, store);
const pdf = new TextEncoder().encode("%PDF-1.7\nTEST PDF\n%%EOF\n");
const csv =
  'paper_id,status,author_name,author_email\nP-1,Accepted,"Smith, Ada",ada@example.test';
const fixture = async (category = "full-student-author") => {
  const key = await registrationId(ev, "participant1"),
    r = {
      $id: key,
      ownerId: "participant1",
      eventId: ev.EVENT_ID,
      status: "SUBMITTED",
      category,
      submittedVersion: 2,
      submittedAt: iso(now),
      contactEmail: "ada@example.test",
      studentReview: category.includes("student") ? "PENDING" : "NOT_REQUIRED",
      authorReview:
        category.includes("author") && category !== "student-non-author"
          ? "PENDING"
          : "NOT_REQUIRED",
      paymentApproved: false,
      quoteMinor: null,
      policyVersion: "policy1",
    };
  let docs = null,
    stored = null,
    attempt = null;
  const audits = new Map(),
    papers = [];
  const evidence = {
    get: async () => docs,
    reserve: async (_, data) => {
      docs = { $id: key, ...data };
    },
    mark: async (_, data) => Object.assign(docs, data),
    upload: async (_, bytes) => {
      stored = bytes;
      return true;
    },
    download: async () => stored,
  };
  const store = {
    registration: async (id) => (id === key ? r : null),
    list: async () => [r],
    revision: async () => ({
      registrationId: key,
      ownerId: r.ownerId,
      eventId: r.eventId,
      version: 2,
      status: "SUBMITTED",
      fieldsJson: JSON.stringify({
        category: r.category,
        name: "Ada",
        institution: "University",
        country: "Croatia",
        paperId: "P-1",
        payerEmail: "private-payer@example.test",
      }),
    }),
    payment: async () => attempt,
    evidence: () => evidence,
    audit: async (k) => audits.get(k),
    record: async (k, a) => {
      audits.set(k, a);
    },
    change: async (k, a, _, patch) => {
      if (audits.has(k)) throw Error("duplicate");
      audits.set(k, a);
      Object.assign(r, patch);
    },
    listAudit: async () => [...audits.values()],
    paperRows: async () => papers,
    import: async (k, a, rows) => {
      audits.set(k, a);
      papers.push(...rows.map((x) => x.data));
    },
  };
  return {
    key,
    r,
    store,
    evidence,
    audits,
    papers,
    failPayment: () =>
      (attempt = {
        $id: key,
        registrationId: key,
        ownerId: r.ownerId,
        provider: "stripe",
        currency: "EUR",
        amountMinor: 40000,
      }),
    tamper: () =>
      (stored = new TextEncoder().encode("%PDF-1.7\nEVIL PDF\n%%EOF\n")),
  };
};
const deny = (promise, status) =>
  assert.rejects(promise, (e) => e.status === status);
const upload = (r, store, bytes = pdf) =>
  uploadEvidence(
    new Request(origin + "/api/registration/evidence", {
      method: "POST",
      headers: { "Content-Type": "application/pdf" },
      body: bytes,
    }),
    ev,
    r,
    now,
    () => store,
  );
test("staff permissions are allowlisted, never inferred from email or arbitrary labels", () => {
  assert.deepEqual(
    permissions([
      "admin",
      "finance.quote",
      "camos-document-reviewer",
      "camos-document-reviewer",
    ]),
    ["eligibility.read", "eligibility.review"],
  );
  assert.ok(
    permissions(["camos-registration-manager"]).includes(
      "registrations.contact",
    ),
  );
  assert.ok(
    permissions(["camos-privacy-manager"]).includes("registrations.contact"),
  );
  for (const role of [
    "camos-attendance-manager",
    "camos-administrator",
    "camos-document-reviewer",
    "camos-finance-manager",
    "camos-scientific-chair",
    "camos-role-manager",
  ])
    assert.ok(!permissions([role]).includes("registrations.contact"), role);
});
test("staff Appwrite session must have actual email and TOTP factors and current authorized staff labels", async () => {
  const user = {
      $id: "staff1",
      email: "staff@example.test",
      status: true,
      emailVerification: true,
      mfa: true,
      labels: ["camos-document-reviewer"],
    },
    session = {
      userId: "staff1",
      factors: ["email", "totp"],
      $createdAt: iso(now - 60000),
      mfaUpdatedAt: iso(now - 30000),
      expire: iso(now + 86400000),
    };
  const store = staffStore(
    ev,
    async (url, opt) => {
      const p = new URL(url).pathname;
      assert.equal(opt.redirect, "error");
      if (p.endsWith("/account")) {
        assert.equal(opt.headers["X-Appwrite-Session"], "session");
        assert.equal(opt.headers["X-Appwrite-Key"], undefined);
        return json(user);
      }
      if (p.endsWith("/sessions/current")) return json(session);
      return json(user);
    },
    () => now,
  );
  assert.deepEqual((await store.account("session")).permissions, [
    "eligibility.read",
    "eligibility.review",
  ]);
  session.factors = ["email"];
  await deny(store.account("session"), 401);
  session.factors = ["email", "totp"];
  user.labels = [];
  await deny(store.account("session"), 401);
  user.labels = ["camos-document-reviewer"];
  session.mfaUpdatedAt = iso(now - 4 * 3600000 - 1);
  await deny(store.account("session"), 401);
});
function staffHttpFixture() {
  const user = {
    $id: "staff1",
    email: "staff@example.test",
    status: true,
    emailVerification: true,
    mfa: true,
    labels: ["camos-administrator", "camos-document-reviewer"],
  };
  const session = {
    userId: user.$id,
    factors: ["email", "totp"],
    $createdAt: iso(now - 60000),
    mfaUpdatedAt: iso(now - 30000),
    expire: iso(now + 600000),
  };
  let userReads = 0;
  const fetcher = async (url) => {
    const path = new URL(url).pathname;
    if (path === "/v1/account") return json({ $id: user.$id });
    if (path === "/v1/account/sessions/current") return json(session);
    if (path === "/v1/users/staff1") {
      userReads++;
      return json(user);
    }
    throw Error(`Unexpected Appwrite path: ${path}`);
  };
  const handler = createAdminHandler({
    staffFactory: (env) => staffStore(env, fetcher, () => now),
    stateFactory: () => async () => ({ ok: true }),
    storeFactory: () => ({}),
    now: () => now,
  });
  const call = (path) =>
    handler(
      new Request(origin + path, {
        headers: { Cookie: "__Host-camos-staff-session=fixture-session" },
      }),
      { ...ev, APPWRITE_ENV: "production" },
    );
  return { user, session, call, userReads: () => userReads };
}
test("production protected requests reject sessions missing either MFA factor", async () => {
  const fixture = staffHttpFixture();
  assert.equal((await fixture.call("/api/admin/settings")).status, 200);
  fixture.session.factors = ["totp"];
  const missingEmail = await fixture.call("/api/admin/settings");
  assert.equal(missingEmail.status, 401);
  assert.deepEqual(await missingEmail.json(), { error: "staff_auth_failed" });
  fixture.session.factors = ["email"];
  const missingTotp = await fixture.call("/api/admin/settings");
  assert.equal(missingTotp.status, 401);
  assert.deepEqual(await missingTotp.json(), { error: "staff_auth_failed" });
});
test("production protected requests enforce a permission revoked after sign-in", async () => {
  const fixture = staffHttpFixture();
  assert.equal((await fixture.call("/api/admin/settings")).status, 200);
  fixture.user.labels = ["camos-document-reviewer"];
  const denied = await fixture.call("/api/admin/settings");
  assert.equal(denied.status, 403);
  assert.deepEqual(await denied.json(), { error: "permission_denied" });
  assert.equal(fixture.userReads(), 2);
  const me = await fixture.call("/api/staff/me");
  const body = await me.json();
  assert.equal(me.status, 200);
  assert.equal(body.authenticated, true);
  assert.ok(body.staff.permissions.includes("eligibility.read"));
  assert.ok(!body.staff.permissions.includes("settings.read"));
});
test("staff origin, disabled flag and unauthorized cookies deny access before storage", async () => {
  let called = 0;
  const h = createAdminHandler({
    staffFactory: () => ({
      account: async () => {
        throw Error("unexpected");
      },
    }),
    stateFactory: () => async () => ({ ok: true }),
    storeFactory: () => {
      called++;
      return {};
    },
    operations: async () => ({ ok: true }),
    now: () => now,
  });
  assert.equal(
    (await h(request("/api/admin/registrations?scope=finance"), ev)).status,
    401,
  );
  assert.equal(
    (
      await h(
        new Request(origin + "/api/staff/start", {
          method: "POST",
          headers: { Origin: "https://evil.example.test" },
        }),
        ev,
      )
    ).status,
    403,
  );
  assert.equal(
    (await h(request("/api/staff/me"), { ...ev, ADMIN_ENABLED: "false" }))
      .status,
    503,
  );
  assert.equal(
    (
      await h(request("/api/staff/me"), {
        ...ev,
        STAFF_APPWRITE_PROJECT_ID: "project",
      })
    ).status,
    503,
  );
  assert.equal(called, 0);
});
test("staff environment and project configuration fail closed without inferring provenance", async () => {
  const h = createAdminHandler({
    staffFactory: () => ({
      account: async () => null,
    }),
    stateFactory: () => async () => ({ ok: true }),
    storeFactory: () => {
      throw Error("storage must not be reached");
    },
    operations: async () => ({ ok: true }),
    now: () => now,
  });
  for (const APPWRITE_ENV of [undefined, "", "staging", "sandbox-production"]) {
    const env = { ...ev, APPWRITE_ENV };
    assert.equal((await h(request("/api/staff/me"), env)).status, 503);
  }
  assert.equal(
    (
      await h(request("/api/staff/me"), {
        ...ev,
        APPWRITE_ENV: "production",
        STAFF_APPWRITE_ENDPOINT: undefined,
      })
    ).status,
    503,
  );
  assert.equal(
    (
      await h(request("/api/staff/me"), {
        ...ev,
        APPWRITE_ENV: "production",
        STAFF_APPWRITE_PROJECT_ID: "project",
      })
    ).status,
    503,
  );
});
test("staff production Wrangler env remains credential-free, inert and distinct", () => {
  const text = readFileSync(
    new URL("../wrangler.admin.jsonc", import.meta.url),
    "utf8",
  );
  const { config, error } = ts.parseConfigFileTextToJson(
    "wrangler.admin.jsonc",
    text,
  );
  assert.equal(error, undefined);
  const production = config.env.production;
  assert.equal(config.vars.APPWRITE_ENV, "sandbox");
  assert.equal(config.env.sandbox, undefined);
  assert.equal(config.observability, undefined);
  assert.equal(production.vars.APPWRITE_ENV, "production");
  assert.equal(config.routes, undefined);
  assert.equal(production.routes, undefined);
  for (const vars of [config.vars, production.vars])
    for (const key of ["STAFF_AUTH_KEY", "STAFF_ROLE_KEY", "ADMIN_RATE_SECRET"])
      assert.equal(vars[key], undefined);
  for (const flag of [
    "ADMIN_ENABLED",
    "ADMIN_WRITES_ENABLED",
    "REGISTRATION_ENABLED",
    "REGISTRATION_SUBMISSION_ENABLED",
  ]) {
    assert.equal(production.vars[flag], "false", flag);
  }
  assert.equal(production.observability?.enabled, true);
  assert.equal(production.observability?.logs?.enabled, true);
  assert.equal(production.observability?.traces?.enabled, true);
});
test("unknown staff identities do not self-provision", async () => {
  let tokenRequests = 0;
  const store = staffStore(
    ev,
    async (url, opt) => {
      if (new URL(url).pathname.endsWith("/users")) {
        return json({ users: [] });
      }
      tokenRequests++;
      return json({});
    },
    () => now,
  );
  assert.equal(await store.begin("unknown@example.test"), null);
  assert.equal(tokenRequests, 0);
});
test("MFA data is not returned to browser, staff cookie only after challenge, one-time state", async () => {
  const map = new Map();
  const state = async (key, op, data, n) => {
    if (!map.has(key)) {
      const box = new Map();
      map.set(
        key,
        new IdentityState({
          storage: {
            transaction: async (fn) =>
              fn({
                get: (k) => box.get(k),
                put: (k, v) => box.set(k, v),
                delete: (k) => box.delete(k),
              }),
            setAlarm: async () => {},
          },
        }),
      );
    }
    return (
      await map.get(key).fetch(
        new Request("https://state.internal", {
          method: "POST",
          body: JSON.stringify({ op, data, now: n }),
        }),
      )
    ).json();
  };
  let codeChecked = false;
  const staff = {
    begin: async () => ({
      owner: "staff1",
      tokenId: "token1",
      expire: now + 300000,
      email: "staff@example.test",
    }),
    redeem: async (_, c) => {
      assert.equal(c, "123456");
      return {
        owner: "staff1",
        email: "staff@example.test",
        secret: "upstream-session",
        challengeId: "challenge1",
        expire: now + 600000,
      };
    },
    finish: async (_, c) => {
      assert.equal(c, "654321");
      codeChecked = true;
      return { expires: now + 600000 };
    },
    account: async () => {
      assert.ok(codeChecked);
      return actor("registrations.read");
    },
    revoke: async () => {},
  };
  const handler = createAdminHandler({
    staffFactory: () => staff,
    stateFactory: () => state,
    storeFactory: () => ({}),
    operations: async () => ({ ok: true }),
    now: () => now,
  });
  const cookieOf = (r) => r.headers.getSetCookie()[0].split(";")[0];
  const post = (path, body, cookie) =>
    handler(
      new Request(origin + path, {
        method: "POST",
        headers: {
          Origin: origin,
          "Content-Type": "application/json",
          ...(cookie ? { Cookie: cookie } : {}),
        },
        body: JSON.stringify(body),
      }),
      ev,
    );
  const begun = await post("/api/staff/start", { email: "staff@example.test" });
  assert.equal(begun.status, 200);
  const flow = cookieOf(begun);
  assert.match(flow, /^__Host-camos-staff-flow=/);
  assert.doesNotMatch(await begun.text(), /token1/);
  const verified = await post(
    "/api/staff/verify-email",
    { code: "123456" },
    flow,
  );
  assert.equal(verified.status, 200);
  assert.doesNotMatch(await verified.text(), /upstream-session/);
  const next = cookieOf(verified);
  assert.match(next, /^__Host-camos-staff-flow=/);
  assert.equal(
    (await post("/api/staff/verify-email", { code: "123456" }, flow)).status,
    401,
  );
  const done = await post("/api/staff/verify-totp", { code: "654321" }, next);
  assert.equal(done.status, 200);
  assert.match(
    done.headers.get("set-cookie"),
    /__Host-camos-staff-session=upstream-session; Path=\/; Secure; HttpOnly; SameSite=Strict/,
  );
  assert.equal(
    (await post("/api/staff/verify-totp", { code: "654321" }, next)).status,
    401,
  );
});
test("list and detail enforce staff scope and validate registration/event", async () => {
  const { key, r, store } = await fixture();
  const path = "/api/admin/registrations";
  await deny(
    admin(store, actor("finance.read"), path + "?scope=registration"),
    403,
  );
  await deny(
    admin(
      store,
      actor("registrations.read"),
      path + "/" + key + "?scope=papers",
    ),
    403,
  );
  const d = await admin(
    store,
    actor("registrations.read"),
    path + "/" + key + "?scope=registration",
  );
  assert.equal(d.name, "Ada");
  assert.equal(d.payerEmail, undefined);
  assert.equal(d.contactEmail, undefined);
  const contact = await admin(
    store,
    actor("registrations.read", "registrations.contact"),
    path + "/" + key + "?scope=registration",
  );
  assert.equal(contact.contactEmail, "ada@example.test");
  const attendance = await admin(
    store,
    actor("registrations.read", "attendance.record", "certificate.issue"),
    path + "/" + key + "?scope=registration",
  );
  assert.equal(attendance.contactEmail, undefined);
  const papers = await admin(
    store,
    actor("papers.read"),
    path + "/" + key + "?scope=papers",
  );
  assert.equal(papers.contactEmail, "ada@example.test");
  r.eventId = "other-event";
  await deny(
    admin(store, actor("registrations.read"), path + "?scope=registration"),
    503,
  );
});
test("CSV rejects malformed rows, duplicate authors, conflicting statuses and excess", () => {
  assert.equal(parsePaperCsv(csv)[0].authorName, "Smith, Ada");
  assert.throws(() =>
    parsePaperCsv(csv + "\nP-1,Accepted,Ada,ada@example.test"),
  );
  assert.throws(() =>
    parsePaperCsv(csv + "\nP-1,Rejected,Other,other@example.test"),
  );
  assert.throws(() =>
    parsePaperCsv(
      "paper_id,status,author_name,author_email\nP-1,Unknown,a,a@b.test",
    ),
  );
  assert.throws(() => parsePaperCsv(csv + '\nP-2,Accepted,"bad,a@b.test'));
});
test("private student evidence: size, type, hash, retry, role and human approval", async () => {
  const { key, r, store, evidence, tamper } = await fixture();
  assert.throws(() => validatePdf(new Uint8Array(MAX_EVIDENCE + 1)));
  assert.throws(() => validatePdf(new TextEncoder().encode("fake PDF")));
  const path = "/api/admin/registrations/" + key;
  await deny(
    admin(store, actor("eligibility.review"), path + "/review-student", {
      decision: "APPROVED",
      reason: "verified enrollment",
    }),
    409,
  );
  await upload(r, evidence);
  await upload(r, evidence);
  assert.equal(
    (await verifiedEvidenceBytes(evidence, r)).bytes.length,
    pdf.length,
  );
  await deny(
    upload(r, evidence, new TextEncoder().encode("%PDF-1.7\nOTHER\n%%EOF\n")),
    409,
  );
  await deny(
    admin(store, actor("registrations.read"), path + "/document"),
    403,
  );
  const d = await admin(store, actor("eligibility.review"), path + "/document");
  assert.match(d.headers.get("Content-Disposition"), /^attachment/);
  assert.equal(d.headers.get("Content-Type"), "application/octet-stream");
  await admin(store, actor("eligibility.review"), path + "/review-student", {
    decision: "APPROVED",
    reason: "verified enrollment",
  });
  assert.equal(r.studentReview, "APPROVED");
  assert.equal(r.paymentApproved, false);
  await deny(upload(r, evidence), 409);
  tamper();
  await deny(verifiedEvidenceBytes(evidence, r), 503);
});
test("author import preview binding; match email; approval does not authorize payment independently", async () => {
  const { key, r, store } = await fixture();
  const path = "/api/admin/registrations/" + key,
    a = actor("papers.import", "papers.review", "papers.read");
  const rev = { decision: "APPROVED", reason: "verified authorship" };
  await deny(admin(store, a, path + "/review-author", rev), 409);
  const p = await admin(store, a, "/api/admin/papers/preview", { csv });
  await deny(
    admin(store, a, "/api/admin/papers/import", { csv, batchId: "wrong" }),
    409,
  );
  await admin(store, a, "/api/admin/papers/import", {
    csv,
    batchId: p.batchId,
  });
  assert.equal(
    (
      await admin(store, a, "/api/admin/papers/import", {
        csv,
        batchId: p.batchId,
      })
    ).duplicate,
    true,
  );
  await admin(store, a, path + "/review-author", rev);
  assert.equal(r.authorReview, "APPROVED");
  assert.equal(r.paperStatus, "accepted");
  assert.equal(r.paymentApproved, false);
  await deny(admin(store, a, path + "/quote", { reason: "wrong role" }), 403);
  await deny(
    admin(store, actor("finance.quote"), path + "/quote", {
      reason: "pending evidence",
    }),
    409,
  );
});
test("finance requires safe catalog and approved requirements; amount injection rejected; hold cannot mark paid", async () => {
  const { key, r, store } = await fixture("student-non-author");
  const path = "/api/admin/registrations/" + key,
    a = actor("finance.quote", "finance.hold");
  r.studentReview = "APPROVED";
  await deny(
    admin(store, a, path + "/quote", { reason: "approved", amountMinor: 1 }),
    400,
  );
  await deny(
    admin(
      store,
      a,
      path + "/quote",
      { reason: "approved" },
      { ...ev, ADMIN_WRITES_ENABLED: "false" },
    ),
    503,
  );
  await admin(store, a, path + "/quote", {
    reason: "verified student eligibility",
  });
  assert.equal(r.quoteMinor, 20000);
  assert.equal(r.paymentApproved, true);
  await admin(store, a, path + "/hold", { reason: "manual financial check" });
  assert.equal(r.paymentApproved, false);
  assert.equal(r.paid, undefined);
  await deny(admin(store, a, path + "/quote", { reason: "bypass hold" }), 409);
});
test("author quote requires accepted status, latest matched import and explicit policy flag", async () => {
  const { key, r, store, papers } = await fixture("full-author");
  const path = "/api/admin/registrations/" + key,
    a = actor("finance.quote");
  r.authorReview = "APPROVED";
  r.paperStatus = "accepted";
  r.paperBatchId = "batch1";
  papers.push({
    eventId: r.eventId,
    paperId: "P-1",
    scientificStatus: "accepted",
    authorEmail: r.contactEmail,
    batchId: "batch1",
    importedAt: iso(now - 1000),
  });
  await deny(
    admin(
      store,
      a,
      path + "/quote",
      { reason: "authorized quote" },
      { ...ev, ADMIN_AUTHOR_QUOTE_ALLOWED: "false" },
    ),
    409,
  );
  papers[0].batchId = "batch2";
  await deny(
    admin(store, a, path + "/quote", { reason: "authorized quote" }),
    409,
  );
  papers[0].batchId = "batch1";
  await admin(store, a, path + "/quote", { reason: "authorized quote" });
  assert.equal(r.quoteMinor, 40000);
});
test("state lease is exclusive, release requires exact claimant and expired lease can be replaced", async () => {
  const box = new Map(),
    state = new IdentityState({
      storage: {
        transaction: async (fn) =>
          fn({
            get: (k) => box.get(k),
            put: (k, v) => box.set(k, v),
            delete: (k) => box.delete(k),
          }),
        setAlarm: async () => {},
      },
    });
  const call = async (op, data, n = now) =>
    (
      await state.fetch(
        new Request("https://state.internal", {
          method: "POST",
          body: JSON.stringify({ op, data, now: n }),
        }),
      )
    ).json();
  assert.equal(
    (await call("lease", { claim: "first", until: now + 1000 })).ok,
    true,
  );
  assert.equal(
    (await call("lease", { claim: "second", until: now + 1000 })).ok,
    false,
  );
  assert.equal((await call("release", { claim: "second" })).ok, false);
  assert.equal(
    (await call("lease", { claim: "second", until: now + 2000 }, now + 1001))
      .ok,
    true,
  );
  assert.equal(
    (await call("release", { claim: "first" }, now + 1001)).ok,
    false,
  );
  assert.equal(
    (await call("release", { claim: "second" }, now + 1001)).ok,
    true,
  );
});
test("renewal limited to expired unused quote; payment attempt precludes renewal", async () => {
  const { key, r, store, failPayment } = await fixture("full-regular");
  const path = "/api/admin/registrations/" + key;
  r.paymentApproved = true;
  r.quoteMinor = 40000;
  r.quoteExpiresAt = iso(now - 1000);
  await admin(store, actor("finance.quote"), path + "/quote", {
    reason: "expired unused quote",
  });
  assert.ok(Date.parse(r.quoteExpiresAt) > now);
  r.quoteExpiresAt = iso(now - 1000);
  failPayment();
  await deny(
    admin(store, actor("finance.quote"), path + "/quote", {
      reason: "expired prior attempt",
    }),
    409,
  );
});

test("exact registration lookup stays within the staff scope and rejects invalid reference", async () => {
  const { key, store } = await fixture("full-regular");
  const base = "/api/admin/registrations?scope=registration&reference=";
  const result = await admin(store, actor("registrations.read"), base + key);
  assert.equal(result.items.length, 1);
  assert.equal(result.items[0].registrationId, key);
  const hidden = await admin(
    store,
    actor("papers.read"),
    "/api/admin/registrations?scope=papers&reference=" + key,
  );
  assert.equal(hidden.items.length, 0);
  await deny(admin(store, actor("registrations.read"), base + "../bad"), 400);
});

test("declined cancellation preserves admin approval and permits check-in; pending withdrawal blocks it", async () => {
  const { key, r, store } = await fixture("student-non-author"),
    path = "/api/admin/registrations/" + key;
  r.studentReview = "APPROVED";
  r.paymentApproved = true;
  r.quoteMinor = 20000;
  r.quoteExpiresAt = iso(now + 3600000);
  const payment = {
    $id: key,
    registrationId: key,
    ownerId: r.ownerId,
    provider: "stripe",
    currency: "EUR",
    amountMinor: 20000,
    policyVersion: r.policyVersion,
    quoteExpiresAt: r.quoteExpiresAt,
    paid: true,
    paymentRef: "pi_x",
    providerRef: "cs_test_x",
    lastVerifiedAt: iso(now),
    reviewRequired: false,
  };
  store.payment = async () => payment;
  store.lifecycle = () => ({
    job: async () => ({ state: "DECLINED", requestedAt: iso(now) }),
  });
  const attEnv = {
    ...ev,
    ENABLE_ATTENDANCE: "true",
    ATTENDANCE_POLICY_JSON: JSON.stringify({
      version: "att1",
      startAt: iso(now - 1000),
      endAt: iso(now + 3600000),
      certificateReleaseAt: iso(now + 7200000),
      issuer: "CAMoS",
    }),
  };
  r.cancellationState = "REQUESTED";
  const pending = await admin(
    store,
    actor("registrations.read"),
    "/api/admin/registrations?scope=registration",
  );
  assert.equal(pending.items[0].paymentApproved, false);
  await deny(
    admin(
      store,
      actor("attendance.record"),
      path + "/check-in",
      { reason: "Check in" },
      attEnv,
    ),
    409,
  );
  r.cancellationState = "DECLINED";
  const declined = await admin(
    store,
    actor("registrations.read"),
    "/api/admin/registrations?scope=registration",
  );
  assert.equal(declined.items[0].paymentApproved, true);
  assert.equal(declined.items[0].cancellationState, "DECLINED");
  await admin(
    store,
    actor("attendance.record"),
    path + "/check-in",
    { reason: "Check in" },
    attEnv,
  );
  assert.equal(r.attendanceAt, iso(now));
});

test("declined unpaid registration remains quotable; pending withdrawal blocks quoting and evidence upload", async () => {
  const { key, r, store } = await fixture("student-non-author");
  r.studentReview = "APPROVED";
  r.paymentApproved = false;
  r.quoteMinor = null;
  const path = "/api/admin/registrations/" + key,
    a = actor("finance.quote");
  r.cancellationState = "REQUESTED";
  await deny(
    admin(store, a, path + "/quote", { reason: "Pending withdrawal" }),
    409,
  );
  r.cancellationState = "DECLINED";
  await admin(store, a, path + "/quote", { reason: "Declined request quote" });
  assert.equal(r.paymentApproved, true);
  assert.equal(r.quoteMinor, 20000);
  const g = await fixture("full-student-author");
  g.r.cancellationState = "REQUESTED";
  await deny(upload(g.r, g.evidence), 409);
  g.r.cancellationState = "DECLINED";
  await upload(g.r, g.evidence);
  assert.equal(
    (await verifiedEvidenceBytes(g.evidence, g.r)).bytes.length,
    pdf.length,
  );
});

test("sensitive operational endpoints reject unauthenticated HTTP requests before accessing storage", async () => {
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
    now: () => now,
  });
  for (const path of [
    "/api/admin/finance-report",
    "/api/admin/registrations/reg1/acknowledge-dispute",
    "/api/admin/registrations/reg1/recover-refund-reference",
    "/api/admin/registrations/reg1/reopen-cancellation",
  ]) {
    const res = await handler(request(path, {}), ev);
    assert.equal(res.status, 401, path);
  }
  assert.equal(storeCalls, 0);
});

test("sensitive admin HTTP endpoints enforce permissions and feature gates", async () => {
  const { key, store } = await fixture();
  const paths = [
    [
      "/api/admin/finance-report",
      { reason: "Review report" },
      "finance.reconcile",
    ],
    [
      `/api/admin/registrations/${key}/acknowledge-dispute`,
      { reason: "Review dispute" },
      "finance.reconcile",
    ],
    [
      `/api/admin/registrations/${key}/recover-refund-reference`,
      { reason: "Review refund" },
      "finance.reconcile",
    ],
    [
      `/api/admin/registrations/${key}/reopen-cancellation`,
      { reason: "Review cancellation" },
      "finance.refund.review",
    ],
  ];
  for (const [path, body, permission] of paths) {
    await deny(admin(store, actor("registrations.read"), path, body), 403);
    if (path.endsWith("/finance-report"))
      await deny(admin(store, actor(permission), path, body), 503);
    if (path.endsWith("/acknowledge-dispute"))
      await deny(admin(store, actor(permission), path, body), 503);
  }
});
