import test from "node:test";
import assert from "node:assert/strict";
import {
  Fault,
  requirementsSatisfied,
  blockingCancellation,
} from "../workers/security/security.mjs";
import {
  requestCancellation,
  decideCancellation,
  recoverRefundReference,
  processCancellation,
  cancellationPolicy,
  runCancellationQueue,
  terminalGuardKey,
  lifecycleStore,
} from "../workers/registration-payment/lifecycle.mjs";
import {
  periodPolicy,
  priceLock,
  discountPrice,
  lockedQuote,
  priceContract,
} from "../workers/identity/pricing.mjs";
import { makeProviders } from "../workers/registration-payment/providers.mjs";
import {
  inspectRoles,
  updateRoles,
  assignableRoles,
} from "../workers/admin/roles.mjs";
import { reason as adminReason } from "../workers/admin/validate.mjs";
import {
  attendancePayment,
  certificateNameHash,
  verifyCertificate,
} from "../workers/admin/attendance.mjs";
import { uploadEvidence, getEvidence } from "../workers/identity/evidence.mjs";
import { drainNotifications } from "../workers/identity/notifications.mjs";
import { purgeSupersededDocuments } from "../workers/identity/retention.mjs";
import { hexDigest } from "../workers/crypto/crypto.mjs";
import { reconcilePayments } from "../workers/registration-payment/index.mjs";
const now = Date.parse("2027-01-10T12:00:00Z"),
  iso = (n) => new Date(n).toISOString();
const env = {
  EVENT_ID: "camos-2027",
  APPWRITE_PROJECT_ID: "sandbox",
  APPWRITE_API_KEY: "fixture",
  APPWRITE_ENV: "sandbox",
  PAYMENT_ENV: "sandbox",
  ENABLE_SANDBOX_CHECKOUT: "true",
  ENABLE_CANCELLATION: "true",
  ENABLE_REFUND_PROCESSOR: "true",
  STRIPE_SECRET_KEY: "sk_test_fixture",
  STRIPE_WEBHOOK_SECRET: "whsec_fixture",
  PAYPAL_CLIENT_ID: "fixture",
  PAYPAL_CLIENT_SECRET: "fixture",
  PAYPAL_MERCHANT_ID: "MERCHANT",
  PAYPAL_WEBHOOK_ID: "webhook",
  CANCELLATION_POLICY_JSON: JSON.stringify({
    version: "p1",
    requestUntil: iso(now + 86400000),
    allowFullRefund: true,
    allowUnpaidCancellation: true,
  }),
};
const deny = (p, status) =>
  assert.rejects(p, (e) => e instanceof Fault && e.status === status);
const actor = (id) => ({ id });
function fixture(paid = true) {
  const r = {
    $id: "reg1",
    ownerId: "owner1",
    eventId: env.EVENT_ID,
    status: "SUBMITTED",
    category: "full-regular",
    studentReview: "NOT_REQUIRED",
    authorReview: "NOT_REQUIRED",
    paymentApproved: true,
    quoteMinor: 40000,
    quoteCurrency: "EUR",
    policyVersion: "fees1",
    quoteExpiresAt: iso(now + 3600000),
    contactEmail: "ada@example.test",
  };
  let a = paid
    ? {
        $id: "reg1",
        registrationId: "reg1",
        ownerId: "owner1",
        paid: true,
        provider: "stripe",
        amountMinor: 40000,
        currency: "EUR",
        providerRef: "cs_test_example",
        paymentRef: "pi_example",
        policyVersion: "fees1",
        quoteExpiresAt: r.quoteExpiresAt,
        lastVerifiedAt: iso(now),
      }
    : null;
  let j = null;
  const audit = [];
  let creates = 0,
    verifies = 0;
  const store = {
    registration: async () => r,
    job: async () => j,
    payment: async () => a,
    request: async (k, data, event) => {
      assert.equal(k, r.$id);
      if (j && !["DECLINED", "CLOSED"].includes(j.state))
        throw new Fault(409, "cancellation_storage_mismatch");
      j = { $id: k, ...data };
      r.cancellationState = "REQUESTED";
      audit.push(event);
    },
    transition: async (k, patch, event) => {
      assert.equal(k, r.$id);
      Object.assign(j, patch);
      r.cancellationState = patch.state === "CLOSED" ? null : patch.state;
      if (blockingCancellation(patch.state)) r.paymentApproved = false;
      audit.push(event);
    },
    update: async (k, patch) => Object.assign(j, patch),
    due: async () => (j ? [j] : []),
  };
  const providers = {
    createFullRefund: async (a) => {
      creates++;
      assert.equal(a.amountMinor, 40000);
      return "re_example";
    },
    verifyFullRefund: async () => {
      verifies++;
      return "succeeded";
    },
    confirmUnpaid: async () => "unpaid",
  };
  return {
    r,
    store,
    providers,
    audit,
    get job() {
      return j;
    },
    get payment() {
      return a;
    },
    set payment(x) {
      a = x;
    },
    counts: () => ({ creates, verifies }),
  };
}
async function approve(f, decision = "approve_refund") {
  await requestCancellation(f.store, f.r, { reason: "Travel issue" }, env, now);
  await decideCancellation(
    f.store,
    f.r,
    { reason: "Reviewed policy", decision },
    actor("staff1"),
    "review-cancellation",
    env,
    now,
  );
  await decideCancellation(
    f.store,
    f.r,
    { reason: "Independent review" },
    actor("staff2"),
    "authorize-cancellation",
    env,
    now,
  );
}
test("admin and cancellation reasons preserve validation and trimming", async () => {
  const invalid = [
    undefined,
    null,
    12345,
    "",
    "    ",
    " abcd ",
    "a".repeat(501),
    " " + "a".repeat(500),
    ...Array.from(
      { length: 32 },
      (_, code) => "valid" + String.fromCharCode(code),
    ),
    "valid\u007f",
  ];
  const isReasonFault = (error) =>
    error instanceof Fault &&
    error.status === 400 &&
    error.code === "reason_required";
  for (const value of invalid) {
    assert.throws(() => adminReason({ reason: value }), isReasonFault);
    const f = fixture();
    await assert.rejects(
      requestCancellation(f.store, f.r, { reason: value }, env, now),
      isReasonFault,
    );
    assert.equal(f.job, null);
  }
  for (const value of ["abcde", "  valid reason  ", "a".repeat(500)]) {
    const expected = value.trim();
    assert.equal(adminReason({ reason: value }), expected);
    const f = fixture();
    assert.deepEqual(
      await requestCancellation(f.store, f.r, { reason: value }, env, now),
      { state: "REQUESTED" },
    );
    assert.equal(f.job.reason, expected);
  }
});
test("cancellation is disabled by default, rejects client-supplied amount, and freezes the quote", async () => {
  const f = fixture();
  assert.equal(
    cancellationPolicy({ ...env, ENABLE_CANCELLATION: "false" }, now),
    null,
  );
  await deny(
    requestCancellation(
      f.store,
      f.r,
      { reason: "Travel issue", amountMinor: 1 },
      env,
      now,
    ),
    400,
  );
  await requestCancellation(f.store, f.r, { reason: "Travel issue" }, env, now);
  f.r.paymentApproved = true;
  assert.equal(requirementsSatisfied(f.r), false);
  await deny(
    requestCancellation(f.store, f.r, { reason: "Again" }, env, now),
    409,
  );
});
test("a declined withdrawal is not a withdrawal: it preserves approval and permits re-request or audited reopen", async () => {
  const f = fixture();
  assert.equal(requirementsSatisfied(f.r), true);
  assert.equal(attendancePayment(f.r, f.payment, now), true);
  await requestCancellation(f.store, f.r, { reason: "Travel issue" }, env, now);
  assert.equal(f.r.cancellationState, "REQUESTED");
  assert.equal(f.r.paymentApproved, true);
  assert.equal(blockingCancellation(f.r.cancellationState), true);
  assert.equal(requirementsSatisfied(f.r), false);
  assert.equal(attendancePayment(f.r, f.payment, now), false);
  await decideCancellation(
    f.store,
    f.r,
    { reason: "Policy does not allow refund", decision: "decline" },
    actor("staff1"),
    "review-cancellation",
    env,
    now,
  );
  assert.equal(f.job.state, "DECLINED");
  assert.equal(f.r.cancellationState, "DECLINED");
  assert.equal(f.r.paymentApproved, true);
  assert.equal(blockingCancellation(f.r.cancellationState), false);
  assert.equal(requirementsSatisfied(f.r), true);
  assert.equal(attendancePayment(f.r, f.payment, now), true);
  assert.deepEqual(
    f.audit.map((x) => x.action),
    ["CANCEL_REQUESTED", "CANCEL_REVIEW"],
  );
  await requestCancellation(
    f.store,
    f.r,
    { reason: "Reconsider withdrawal" },
    env,
    now,
  );
  assert.equal(f.job.state, "REQUESTED");
  assert.equal(f.r.cancellationState, "REQUESTED");
  assert.equal(f.r.paymentApproved, true);
  assert.equal(requirementsSatisfied(f.r), false);
  await decideCancellation(
    f.store,
    f.r,
    { reason: "Second decline", decision: "decline" },
    actor("staff1"),
    "review-cancellation",
    env,
    now,
  );
  assert.equal(f.r.cancellationState, "DECLINED");
  await decideCancellation(
    f.store,
    f.r,
    { reason: "Reopen declined request" },
    actor("staff1"),
    "reopen-cancellation",
    env,
    now,
  );
  assert.equal(f.job.state, "CLOSED");
  assert.equal(f.r.cancellationState, null);
  assert.equal(f.r.paymentApproved, true);
  assert.equal(requirementsSatisfied(f.r), true);
  assert.equal(attendancePayment(f.r, f.payment, now), true);
  assert.equal(f.audit.at(-1).action, "CANCEL_REOPENED");
  await requestCancellation(
    f.store,
    f.r,
    { reason: "Withdraw after reopen" },
    env,
    now,
  );
  assert.equal(f.job.state, "REQUESTED");
  assert.equal(f.r.cancellationState, "REQUESTED");
  const g = fixture();
  await requestCancellation(g.store, g.r, { reason: "Travel issue" }, env, now);
  await deny(
    decideCancellation(
      g.store,
      g.r,
      { reason: "Still requested" },
      actor("staff1"),
      "reopen-cancellation",
      env,
      now,
    ),
    409,
  );
});
test("lifecycle store reuses a declined job row with distinct audit keys and audits reopen", async () => {
  const rows = new Map();
  let seq = 0;
  const snaps = new Map();
  const fetcher = async (url, opt = {}) => {
    const p = new URL(url).pathname;
    if (p.endsWith("/transactions") && opt.method === "POST") {
      const id = "tx" + ++seq;
      snaps.set(id, structuredClone(rows));
      return Response.json({ $id: id });
    }
    if (/\/transactions\/[^/]+$/.test(p) && opt.method === "PATCH") {
      const id = p.split("/").pop(),
        b = JSON.parse(opt.body);
      if (b.rollback) {
        const snap = snaps.get(id);
        for (const k of [...rows.keys()]) if (!snap.has(k)) rows.delete(k);
        for (const [k, v] of snap) rows.set(k, v);
      }
      snaps.delete(id);
      return Response.json({ ok: true });
    }
    if (/\/tables\/[^/]+\/rows\/[^/]+$/.test(p)) {
      const m = p.match(/\/tables\/([^/]+)\/rows\/([^/]+)$/),
        key = m[1] + "/" + m[2];
      if (opt.method === "GET") {
        const row = rows.get(key);
        return row
          ? Response.json(row)
          : Response.json({ error: "not_found" }, { status: 404 });
      }
      if (opt.method === "PATCH") {
        const cur = rows.get(key);
        if (!cur) return Response.json({ error: "not_found" }, { status: 404 });
        const next = { ...cur, ...JSON.parse(opt.body).data };
        rows.set(key, next);
        return Response.json(next);
      }
    }
    if (/\/tables\/[^/]+\/rows$/.test(p) && opt.method === "POST") {
      const m = p.match(/\/tables\/([^/]+)\/rows$/),
        b = JSON.parse(opt.body),
        key = m[1] + "/" + b.rowId;
      if (rows.has(key))
        return Response.json({ error: "conflict" }, { status: 409 });
      const row = { $id: b.rowId, ...b.data };
      rows.set(key, row);
      return Response.json(row);
    }
    assert.fail(opt.method + " " + p);
  };
  const lEnv = {
    ...env,
    APPWRITE_ENDPOINT: "https://appwrite.example.test/v1",
    APPWRITE_DATABASE_ID: "db",
    LIFECYCLE_TABLE_ID: "lifecycle",
    REGISTRATION_TABLE_ID: "registrations",
    PAYMENT_TABLE_ID: "payments",
    ADMIN_AUDIT_TABLE_ID: "audit",
  };
  let reg = {
    $id: "reg1",
    ownerId: "owner1",
    eventId: env.EVENT_ID,
    status: "SUBMITTED",
    paymentApproved: true,
  };
  rows.set("registrations/reg1", reg);
  const store = lifecycleStore(lEnv, "key-fixture", fetcher);
  const reload = async () => (reg = await store.registration("reg1"));
  const audits = () =>
    [...rows.entries()]
      .filter(([k]) => k.startsWith("audit/"))
      .map(([, v]) => v.action);
  await requestCancellation(store, reg, { reason: "Travel issue" }, env, now);
  await reload();
  assert.equal(rows.get("lifecycle/reg1").state, "REQUESTED");
  assert.equal(reg.paymentApproved, true);
  await decideCancellation(
    store,
    reg,
    { reason: "Policy does not allow refund", decision: "decline" },
    actor("staff1"),
    "review-cancellation",
    env,
    now,
  );
  await reload();
  assert.equal(rows.get("lifecycle/reg1").state, "DECLINED");
  assert.equal(reg.paymentApproved, true);
  await requestCancellation(
    store,
    reg,
    { reason: "Reconsider withdrawal" },
    env,
    now,
  );
  await reload();
  assert.equal(rows.get("lifecycle/reg1").state, "REQUESTED");
  assert.equal(rows.get("lifecycle/reg1").decision, null);
  assert.equal(reg.paymentApproved, true);
  await decideCancellation(
    store,
    reg,
    { reason: "Second decline", decision: "decline" },
    actor("staff1"),
    "review-cancellation",
    env,
    now,
  );
  await reload();
  assert.equal(rows.get("lifecycle/reg1").state, "DECLINED");
  await decideCancellation(
    store,
    reg,
    { reason: "Reopen declined request" },
    actor("staff1"),
    "reopen-cancellation",
    env,
    now,
  );
  await reload();
  assert.equal(rows.get("lifecycle/reg1").state, "CLOSED");
  assert.equal(reg.cancellationState, null);
  assert.equal(reg.paymentApproved, true);
  await requestCancellation(
    store,
    reg,
    { reason: "Withdraw after reopen" },
    env,
    now,
  );
  await reload();
  assert.equal(rows.get("lifecycle/reg1").state, "REQUESTED");
  assert.equal(reg.cancellationState, "REQUESTED");
  assert.equal(audits().filter((x) => x === "CANCEL_REVIEW").length, 2);
  assert.equal(audits().filter((x) => x === "CANCEL_REOPENED").length, 1);
  assert.equal(audits().filter((x) => x === "CANCEL_REQUESTED").length, 3);
});
test("refund requires distinct second staff and original full amount; provider evidence controls terminal state", async () => {
  const f = fixture();
  await requestCancellation(f.store, f.r, { reason: "Travel issue" }, env, now);
  await decideCancellation(
    f.store,
    f.r,
    { reason: "Reviewed policy", decision: "approve_refund" },
    actor("staff1"),
    "review-cancellation",
    env,
    now,
  );
  await deny(
    decideCancellation(
      f.store,
      f.r,
      { reason: "Same actor" },
      actor("staff1"),
      "authorize-cancellation",
      env,
      now,
    ),
    409,
  );
  await decideCancellation(
    f.store,
    f.r,
    { reason: "Independent review" },
    actor("staff2"),
    "authorize-cancellation",
    env,
    now,
  );
  await processCancellation({
    store: f.store,
    providers: f.providers,
    env,
    job: f.job,
    now,
  });
  assert.equal(f.job.state, "REFUND_PENDING");
  assert.equal(f.job.refundMinor, 40000);
  assert.deepEqual(f.counts(), { creates: 1, verifies: 0 });
  await processCancellation({
    store: f.store,
    providers: f.providers,
    env,
    job: f.job,
    now: now + 60000,
  });
  assert.equal(f.job.state, "REFUNDED");
  assert.equal(f.payment.paid, true);
  assert.deepEqual(f.counts(), { creates: 1, verifies: 1 });
});
test("disabled live mutations defer refund creation but permit pending refund verification", async () => {
  const live = {
    ...env,
    PAYMENT_ENV: "production",
    APPWRITE_ENV: "production",
    ENABLE_LIVE_CHECKOUT: "false",
  };
  const f = fixture();
  await approve(f);
  await runCancellationQueue({
    store: f.store,
    providers: f.providers,
    env: live,
    now,
  });
  assert.equal(f.job.state, "READY");
  assert.deepEqual(f.counts(), { creates: 0, verifies: 0 });
  await processCancellation({
    store: f.store,
    providers: f.providers,
    env,
    job: f.job,
    now,
  });
  assert.equal(f.job.state, "REFUND_PENDING");
  await runCancellationQueue({
    store: f.store,
    providers: f.providers,
    env: live,
    now: now + 60000,
  });
  assert.equal(f.job.state, "REFUNDED");
  assert.deepEqual(f.counts(), { creates: 1, verifies: 1 });
});
test("processor rejects changed payment binding; manual review instead of external refund", async () => {
  const f = fixture();
  await approve(f);
  f.payment.amountMinor = 100;
  const out = await runCancellationQueue({
    store: f.store,
    providers: f.providers,
    env,
    now,
  });
  assert.equal(out.errors, 1);
  assert.equal(f.job.state, "MANUAL_REVIEW");
  assert.equal(f.counts().creates, 0);
});
test("a lost refund response past retry window cannot produce a second refund", async () => {
  const f = fixture();
  await approve(f);
  f.providers.createFullRefund = async () => {
    throw new Fault(503, "timeout");
  };
  await deny(
    processCancellation({
      store: f.store,
      providers: f.providers,
      env,
      job: f.job,
      now,
    }),
    503,
  );
  assert.equal(f.job.state, "PROCESSING");
  f.providers.createFullRefund = async () => {
    assert.fail("must not retry past window");
  };
  await processCancellation({
    store: f.store,
    providers: f.providers,
    env,
    job: f.job,
    now: now + 601000,
  });
  assert.equal(f.job.state, "MANUAL_REVIEW");
});
test("unpaid cancellation waits for in-flight checkout; late settlement does not confirm unpaid", async () => {
  const f = fixture(false);
  await approve(f, "approve_unpaid");
  await processCancellation({
    store: f.store,
    providers: f.providers,
    env,
    job: f.job,
    now,
  });
  assert.equal(f.job.state, "READY");
  f.payment = fixture().payment;
  await processCancellation({
    store: f.store,
    providers: f.providers,
    env,
    job: f.job,
    now: now + 901000,
  });
  assert.equal(f.job.state, "MANUAL_REVIEW");
  const g = fixture(false);
  await approve(g, "approve_unpaid");
  await processCancellation({
    store: g.store,
    providers: g.providers,
    env,
    job: g.job,
    now: now + 901000,
  });
  assert.equal(g.job.state, "CANCELLED_UNPAID");
});
test("persistent REFUND_PENDING verification failure is bounded, escalates to MANUAL_REVIEW and restores recovery", async () => {
  const f = fixture(),
    r = f.r,
    a = f.payment;
  r.cancellationState = "MANUAL_REVIEW";
  let job = {
    $id: r.$id,
    registrationId: r.$id,
    ownerId: r.ownerId,
    eventId: env.EVENT_ID,
    state: "MANUAL_REVIEW",
    policyVersion: "p1",
    decision: "approve_refund",
    approvedBy: "staff1",
    authorizedBy: "staff2",
    provider: a.provider,
    paymentRef: a.paymentRef,
    providerRef: a.providerRef,
    refundMinor: a.amountMinor,
    requestedAt: iso(now - 3600000),
  };
  const store = {
    registration: async () => r,
    job: async () => job,
    payment: async () => a,
    transition: async (k, patch) => {
      assert.equal(k, r.$id);
      Object.assign(job, patch);
      r.cancellationState = patch.state === "CLOSED" ? null : patch.state;
      if (blockingCancellation(patch.state)) r.paymentApproved = false;
    },
    update: async (k, patch) => Object.assign(job, patch),
    due: async (n) =>
      ["READY", "PROCESSING", "REFUND_PENDING"].includes(job.state) &&
      Date.parse(job.nextActionAt) <= n
        ? [job]
        : [],
  };
  const session = {
    id: a.providerRef,
    livemode: false,
    mode: "payment",
    client_reference_id: a.$id,
    metadata: { registration_id: a.$id },
    currency: "eur",
    amount_total: a.amountMinor,
    payment_intent: a.paymentRef,
  };
  let refundStatus = 404,
    refundFetches = 0;
  const providers = makeProviders(
    { ...env, STRIPE_SECRET_KEY: "sk_test_fixture" },
    async (url) => {
      const p = new URL(url).pathname;
      if (p.includes("/checkout/sessions/")) return Response.json(session);
      if (p === "/v1/refunds/re_typo_x") {
        refundFetches++;
        return refundStatus === 404
          ? Response.json(
              {
                error: {
                  type: "invalid_request_error",
                  code: "resource_missing",
                  message: "No such refund",
                },
              },
              { status: 404 },
            )
          : Response.json({
              id: "re_typo_x",
              payment_intent: a.paymentRef,
              amount: 1,
              currency: "eur",
              metadata: { registration_id: a.$id },
              status: "succeeded",
              charge: "ch_fixture",
            });
      }
      assert.fail(p);
    },
  );
  await recoverRefundReference(
    store,
    r,
    { reason: "Record verified refund id", refundRef: "re_typo_x" },
    { id: "staff3" },
    env,
    now,
  );
  assert.equal(job.state, "REFUND_PENDING");
  assert.equal(job.referenceRecoveryCount, 1);
  let ticks = 0;
  for (; ticks <= 10 && job.state === "REFUND_PENDING"; ticks++) {
    const out = await runCancellationQueue({
      store,
      providers,
      env,
      now: now + ticks * 300000,
    });
    assert.equal(out.errors, 0);
    assert.equal(out.processed, 1);
  }
  assert.equal(job.state, "MANUAL_REVIEW");
  assert.ok(ticks <= 10);
  assert.ok(refundFetches >= 1);
  // The documented recovery action is available again for the recorded reference, still capped at three recoveries.
  await recoverRefundReference(
    store,
    r,
    { reason: "Re-verify the recorded refund id", refundRef: "re_typo_x" },
    { id: "staff3" },
    env,
    now + ticks * 300000,
  );
  assert.equal(job.state, "REFUND_PENDING");
  assert.equal(job.referenceRecoveryCount, 2);
  // Contrast: a provider contract mismatch still escalates immediately in one tick.
  refundStatus = 200;
  await runCancellationQueue({
    store,
    providers,
    env,
    now: now + ticks * 300000,
  });
  assert.equal(job.state, "MANUAL_REVIEW");
});
const cats = [
    "full-author",
    "full-student-author",
    "full-regular",
    "student-non-author",
    "online",
  ],
  fees = Object.fromEntries(cats.map((c) => [c, 40000]));
const catalog = {
  eventId: env.EVENT_ID,
  version: "catalog1",
  currency: "EUR",
  policyUrl: "https://event.example.test/policy",
  lockMinutes: 120,
  periods: [
    {
      id: "early",
      openAt: iso(now - 1000),
      closeAt: iso(now + 3600000),
      fees,
      autoQuoteCategories: [],
    },
    {
      id: "late",
      openAt: iso(now + 3600000),
      closeAt: iso(now + 7200000),
      fees: Object.fromEntries(cats.map((c) => [c, 50000])),
      autoQuoteCategories: [],
    },
  ],
  discounts: [
    {
      id: "approved-discount",
      categories: ["full-regular"],
      basisPoints: 2500,
    },
  ],
};
test("fee windows cannot overlap, lock expires on period boundary; discounts are strict and integer-valued", () => {
  const opts = { ...env, REGISTRATION_SUBMISSION_ENABLED: "true" },
    p = periodPolicy(catalog, opts, now, true),
    r = {
      category: "full-regular",
      policyVersion: p.catalog.version,
      ...priceLock(p.catalog, "full-regular", now),
    };
  assert.equal(p.catalog.periodId, "early");
  assert.equal(r.priceLockedUntil, iso(now + 3600000));
  assert.equal(lockedQuote(p.catalog, r, now).amount, 40000);
  Object.assign(r, discountPrice(p.catalog, r, "approved-discount", now));
  assert.equal(lockedQuote(p.catalog, r, now).amount, 30000);
  assert.equal(
    priceContract({ ...r, quoteMinor: 30000, quoteExpiresAt: iso(now + 1000) }),
    true,
  );
  assert.equal(
    priceContract({ ...r, quoteMinor: 1, quoteExpiresAt: iso(now + 1000) }),
    false,
  );
  assert.throws(() =>
    lockedQuote(
      periodPolicy(catalog, opts, now + 3600000, true).catalog,
      r,
      now + 3600000,
    ),
  );
  const bad = structuredClone(catalog);
  bad.periods[1].openAt = iso(now);
  assert.throws(() => periodPolicy(bad, opts, now, true));
});
test("role manager cannot alter own or protected staff, arbitrary labels, or stale expected roles", async () => {
  const u = {
      $id: "staff3",
      status: true,
      emailVerification: true,
      mfa: true,
      email: "staff@example.test",
      labels: ["outside", "camos-registration-manager"],
    },
    events = [];
  const roles = {
      get: async () => u,
      set: async (k, labels) => {
        u.labels = labels;
        return u;
      },
    },
    store = { record: async (k, a) => events.push(a) };
  await deny(inspectRoles(roles, "staff3", actor("staff3")), 403);
  u.labels.push("camos-administrator");
  await deny(inspectRoles(roles, "staff3", actor("staff1")), 409);
  u.labels.pop();
  const run = (body) =>
    updateRoles({
      roles,
      k: "staff3",
      actor: actor("staff1"),
      body,
      env,
      store,
      now,
    });
  await deny(
    run({
      roles: ["camos-role-manager"],
      expected: ["camos-registration-manager"],
      reason: "Approved change",
    }),
    400,
  );
  await deny(run({ roles: [], expected: [], reason: "Approved change" }), 409);
  await run({
    roles: ["camos-document-reviewer"],
    expected: ["camos-registration-manager"],
    reason: "Approved change",
  });
  assert.deepEqual(u.labels, ["outside", "camos-document-reviewer"]);
  assert.deepEqual(
    events.map((x) => x.action),
    ["STAFF_ROLE_INTENT", "STAFF_ROLE_CHANGED"],
  );
});
test("attendance requires fresh matching paid evidence; verification binds name, event, active certificate", async () => {
  const f = fixture();
  assert.equal(attendancePayment(f.r, f.payment, now), true);
  assert.equal(attendancePayment(f.r, f.payment, now + 901000), false);
  f.r.cancellationState = "REQUESTED";
  assert.equal(attendancePayment(f.r, f.payment, now), false);
  f.r.cancellationState = "DECLINED";
  assert.equal(attendancePayment(f.r, f.payment, now), true);
  delete f.r.cancellationState;
  const code = "0123456789abcdef0123456789abcdef";
  f.r.certificateId = code;
  f.r.attendanceAt = iso(now);
  const cert = {
    eventId: env.EVENT_ID,
    registrationId: f.r.$id,
    nameHash: await certificateNameHash(code, "Ada Researcher"),
    issuedAt: iso(now),
    issuer: "Committee",
  };
  const store = { get: async () => cert, registration: async () => f.r },
    e = { ...env, ENABLE_CERTIFICATE_VERIFICATION: "true" };
  assert.equal(
    (await verifyCertificate(store, { code, name: "Ada Researcher" }, e)).valid,
    true,
  );
  f.r.cancellationState = "DECLINED";
  assert.equal(
    (await verifyCertificate(store, { code, name: "Ada Researcher" }, e)).valid,
    true,
  );
  f.r.cancellationState = "REQUESTED";
  assert.equal(
    (await verifyCertificate(store, { code, name: "Ada Researcher" }, e)).valid,
    false,
  );
  delete f.r.cancellationState;
  assert.equal(
    (await verifyCertificate(store, { code, name: "Other Name" }, e)).valid,
    false,
  );
  f.r.certificateRevokedAt = iso(now);
  assert.equal(
    (await verifyCertificate(store, { code, name: "Ada Researcher" }, e)).valid,
    false,
  );
});
test("versioned proof isolates previous bytes; replacement cannot overwrite previous revision", async () => {
  const f = fixture(false),
    r = f.r;
  r.category = "full-student-author";
  r.studentReview = "PENDING";
  r.documentVersion = 1;
  const rows = new Map(),
    files = new Map();
  const st = {
    get: async (k) => rows.get(k),
    reserve: async (k, d) => rows.set(k, { $id: k, ...d }),
    mark: async (k, d) => Object.assign(rows.get(k), d),
    upload: async (k, b) => {
      files.set(k, b);
      return true;
    },
    download: async (k) => files.get(k),
  };
  const pdf = (x) =>
    new Request("https://example.test", {
      method: "POST",
      headers: { "Content-Type": "application/pdf" },
      body: "%PDF-1.7\n" + x + "\n%%EOF",
    });
  await uploadEvidence(
    pdf("old file"),
    { DOCUMENTS_ENABLED: "true" },
    r,
    now,
    () => st,
  );
  const old = await getEvidence(st, r);
  r.documentVersion = 2;
  assert.equal(await getEvidence(st, r), undefined);
  await uploadEvidence(
    pdf("new file"),
    { DOCUMENTS_ENABLED: "true" },
    r,
    now,
    () => st,
  );
  assert.equal(rows.size, 2);
  assert.notEqual((await getEvidence(st, r)).fileId, old.fileId);
});
test("notification queue never sends to changed or unverified contact and uses persistent receipt idempotency", async () => {
  const f = fixture(),
    r = f.r;
  r.submittedAt = iso(now - 1000);
  const updates = [];
  let sent = 0;
  const opts = {
    ...env,
    ENABLE_RECEIPT_QUEUE: "true",
    ENABLE_REGISTRATION_EMAIL: "true",
    RESEND_API_KEY: "fixture-key-not-secret",
    RESEND_FROM_EMAIL: "event@example.test",
  };
  const store = {
    due: async () => [r],
    user: async () => ({
      $id: r.ownerId,
      status: true,
      emailVerification: true,
      email: "different@example.test",
    }),
    markReceipt: async (k, p) => {
      updates.push(p);
      Object.assign(r, p);
    },
  };
  const fetcher = async () => {
    sent++;
    return Response.json({ id: "email-fixture" });
  };
  await drainNotifications({ env: opts, store, now, fetcher });
  assert.equal(sent, 0);
  assert.equal(r.receiptDeliveryStatus, "contact_changed");
  store.user = async () => ({
    $id: r.ownerId,
    status: true,
    emailVerification: true,
    email: r.contactEmail,
  });
  await drainNotifications({
    env: opts,
    store,
    now,
    fetcher: async (url, o) => {
      assert.equal(
        o.headers["Idempotency-Key"],
        "camos-registration-receipt-v1/" + r.$id,
      );
      return fetcher();
    },
  });
  assert.equal(sent, 1);
  assert.ok(r.receiptAcceptedAt);
});
test("retention only purges verified superseded document, never current or foreign proof", async () => {
  const f = fixture(),
    r = f.r;
  r.documentVersion = 2;
  const sha256 = "a".repeat(64),
    fileId = (
      await hexDigest(JSON.stringify(["evidence-v1", r.$id, sha256]))
    ).slice(0, 32);
  const old = {
      $id: r.$id,
      registrationId: r.$id,
      ownerId: r.ownerId,
      eventId: env.EVENT_ID,
      fileId,
      sha256,
      version: 1,
      status: "AVAILABLE",
      createdAt: iso(now - 86400000 * 3),
    },
    current = { ...old, version: 2 },
    foreign = { ...old, ownerId: "other" };
  let removed = 0,
    events = [];
  const store = {
    list: async () => [current, foreign, old],
    registration: async () => r,
    intent: async () => events.push("intent"),
    remove: async (d) => {
      assert.equal(d, old);
      removed++;
    },
    complete: async () => events.push("complete"),
  };
  const x = await purgeSupersededDocuments({
    env: {
      ...env,
      ENABLE_DOCUMENT_RETENTION: "true",
      SUPERSEDED_DOCUMENT_RETENTION_DAYS: "2",
    },
    store,
    now,
  });
  assert.equal(x.purged, 1);
  assert.equal(removed, 1);
  assert.deepEqual(events, ["intent", "complete"]);
});
test("reconciliation is disabled by default and never touches foreign-event rows", async () => {
  let changed = 0;
  const store = {
    dueAttempts: async () => [
      {
        $id: "other",
        eventId: "other-event",
        ownerId: "o",
        registrationId: "other",
      },
    ],
    patchAttempt: async () => changed++,
  };
  assert.equal((await reconcilePayments(store, {}, env, now)).processed, 0);
  const x = await reconcilePayments(
    store,
    {},
    {
      ...env,
      ENABLE_PAYMENT_RECONCILIATION: "true",
      RECONCILIATION_UNTIL: iso(now + 1000),
    },
    now,
  );
  assert.equal(x.errors, 1);
  assert.equal(changed, 0);
});
test("Stripe full refund adapter binds payment intent, amount, original charge and idempotency", async () => {
  const a = fixture().payment,
    session = {
      id: a.providerRef,
      livemode: false,
      mode: "payment",
      client_reference_id: a.$id,
      metadata: { registration_id: a.$id },
      currency: "eur",
      amount_total: a.amountMinor,
      payment_status: "paid",
      status: "complete",
      payment_intent: a.paymentRef,
    };
  const intent = {
    id: a.paymentRef,
    livemode: false,
    status: "succeeded",
    currency: "eur",
    amount: a.amountMinor,
    amount_received: a.amountMinor,
    metadata: { registration_id: a.$id },
    latest_charge: "ch_example",
  };
  let refunded = false,
    posts = 0,
    keys = [];
  const refund = {
    id: "re_example",
    payment_intent: a.paymentRef,
    amount: a.amountMinor,
    currency: "eur",
    metadata: { registration_id: a.$id },
    charge: "ch_example",
    status: "succeeded",
  };
  const fetcher = async (url, opt) => {
    const p = new URL(url).pathname;
    assert.equal(new URL(url).hostname, "api.stripe.com");
    if (p.includes("/checkout/sessions/")) return Response.json(session);
    if (p.includes("/payment_intents/")) return Response.json(intent);
    if (p.includes("/charges/"))
      return Response.json({
        id: "ch_example",
        payment_intent: a.paymentRef,
        livemode: false,
        paid: true,
        captured: true,
        disputed: false,
        refunded,
        amount_refunded: refunded ? a.amountMinor : 0,
        amount: a.amountMinor,
        amount_captured: a.amountMinor,
        currency: "eur",
        created: Math.floor(now / 1000),
      });
    if (p === "/v1/refunds" && opt.method === "POST") {
      posts++;
      keys.push(opt.headers["Idempotency-Key"]);
      assert.equal(opt.body.get("amount"), "40000");
      assert.equal(opt.body.get("payment_intent"), a.paymentRef);
      refunded = true;
      return Response.json(refund);
    }
    if (p === "/v1/refunds/re_example") return Response.json(refund);
    assert.fail(p);
  };
  const p = makeProviders(
    { ...env, STRIPE_SECRET_KEY: "sk_test_fixture" },
    fetcher,
  );
  assert.equal(await p.createFullRefund(a), "re_example");
  assert.equal(await p.verifyFullRefund(a, "re_example"), "succeeded");
  assert.equal(posts, 1);
  assert.match(keys[0], /^[a-f0-9]{32}$/);
  refund.amount = 1;
  await deny(p.verifyFullRefund(a, "re_example"), 409);
  await deny(p.createFullRefund(a), 409);
  assert.equal(posts, 1);
});
test("Stripe refund mode is established from the original session and charge in both environments", async () => {
  for (const mode of ["sandbox", "production"]) {
    const live = mode === "production",
      a = {
        ...fixture().payment,
        providerRef: live ? "cs_live_example" : "cs_test_example",
      };
    const vars = {
      ...env,
      APPWRITE_ENV: mode,
      PAYMENT_ENV: mode,
      STRIPE_SECRET_KEY: live ? "sk_live_fixture" : "sk_test_fixture",
    };
    const session = {
      id: a.providerRef,
      livemode: live,
      mode: "payment",
      client_reference_id: a.$id,
      metadata: { registration_id: a.$id },
      currency: "eur",
      amount_total: a.amountMinor,
      payment_status: "paid",
      status: "complete",
      payment_intent: a.paymentRef,
    };
    const intent = {
      id: a.paymentRef,
      livemode: live,
      status: "succeeded",
      currency: "eur",
      amount: a.amountMinor,
      amount_received: a.amountMinor,
      metadata: { registration_id: a.$id },
      latest_charge: "ch_example",
    };
    let chargeMode = live,
      refunded = false,
      posts = 0;
    const refund = {
      id: "re_example",
      payment_intent: a.paymentRef,
      amount: a.amountMinor,
      currency: "eur",
      metadata: { registration_id: a.$id },
      charge: "ch_example",
      status: "succeeded",
    };
    const provider = makeProviders(vars, async (url, opt) => {
      const path = new URL(url).pathname;
      if (path.includes("/checkout/sessions/")) return Response.json(session);
      if (path.includes("/payment_intents/")) return Response.json(intent);
      if (path.includes("/charges/"))
        return Response.json({
          id: "ch_example",
          payment_intent: a.paymentRef,
          livemode: chargeMode,
          paid: true,
          captured: true,
          disputed: false,
          refunded,
          amount_refunded: refunded ? a.amountMinor : 0,
          amount: a.amountMinor,
          amount_captured: a.amountMinor,
          currency: "eur",
          created: Math.floor(now / 1000),
        });
      if (path === "/v1/refunds" && opt.method === "POST") {
        posts++;
        refunded = true;
        return Response.json(refund);
      }
      if (path === "/v1/refunds/re_example") return Response.json(refund);
      assert.fail(path);
    });
    chargeMode = !live;
    await deny(provider.createFullRefund(a), 409);
    assert.equal(posts, 0);
    chargeMode = live;
    assert.equal(await provider.createFullRefund(a), "re_example");
    assert.equal(await provider.verifyFullRefund(a, "re_example"), "succeeded");
    chargeMode = !live;
    await deny(provider.verifyFullRefund(a, "re_example"), 409);
  }
});
test("PayPal full refund verifies original capture relationship, rejects spoofed refund link", async () => {
  const a = {
    ...fixture().payment,
    provider: "paypal",
    providerRef: "ORDER1234",
    paymentRef: "CAPTURE1234",
  };
  const amount = { currency_code: "EUR", value: "400.00" },
    o = {
      id: a.providerRef,
      intent: "CAPTURE",
      status: "COMPLETED",
      purchase_units: [
        {
          reference_id: a.$id,
          custom_id: a.$id,
          amount,
          payee: { merchant_id: "MERCHANT" },
          payments: {
            captures: [
              {
                id: a.paymentRef,
                status: "COMPLETED",
                final_capture: true,
                amount,
                create_time: iso(now),
              },
            ],
          },
        },
      ],
    };
  let refunded = false,
    posts = 0;
  const ref = {
    id: "REFUND1234",
    status: "COMPLETED",
    amount,
    links: [
      {
        rel: "up",
        href:
          "https://api-m.sandbox.paypal.com/v2/payments/captures/" +
          a.paymentRef,
      },
    ],
  };
  const fetcher = async (url, opt) => {
    const p = new URL(url).pathname;
    assert.equal(new URL(url).hostname, "api-m.sandbox.paypal.com");
    if (p === "/v1/oauth2/token")
      return Response.json({ access_token: "fixture-token" });
    if (p === "/v2/checkout/orders/" + a.providerRef) return Response.json(o);
    if (p === "/v2/payments/captures/" + a.paymentRef)
      return Response.json({
        id: a.paymentRef,
        status: refunded ? "REFUNDED" : "COMPLETED",
        amount,
      });
    if (p === "/v2/payments/captures/" + a.paymentRef + "/refund") {
      assert.equal(opt.method, "POST");
      assert.match(opt.headers["PayPal-Request-Id"], /^[a-f0-9]{32}$/);
      assert.deepEqual(JSON.parse(opt.body), { amount });
      refunded = true;
      posts++;
      return Response.json(ref);
    }
    if (p === "/v2/payments/refunds/" + ref.id) return Response.json(ref);
    assert.fail(p);
  };
  const p = makeProviders(
    {
      ...env,
      PAYPAL_CLIENT_ID: "fixture",
      PAYPAL_CLIENT_SECRET: "fixture",
      PAYPAL_MERCHANT_ID: "MERCHANT",
    },
    fetcher,
  );
  assert.equal(await p.createFullRefund(a), ref.id);
  assert.equal(await p.verifyFullRefund(a, ref.id), "succeeded");
  ref.links[0].href =
    "https://evil.example/v2/payments/captures/" + a.paymentRef;
  await deny(p.verifyFullRefund(a, ref.id), 409);
  assert.equal(posts, 1);
});
import {
  requestPrivacy,
  decidePrivacy,
  processPrivacy,
} from "../workers/identity/privacy.mjs";
test("privacy decisions validate reasons before accessing storage", async () => {
  const invalid = [
    undefined,
    null,
    12345,
    "",
    "    ",
    " abcd ",
    "a".repeat(501),
    " " + "a".repeat(500),
    ...Array.from(
      { length: 32 },
      (_, code) => "valid" + String.fromCharCode(code),
    ),
    "valid\u007f",
  ];
  const store = {
    get: async () => assert.fail("invalid reasons must not access storage"),
  };
  for (const reason of invalid) {
    for (const op of ["review-privacy", "authorize-privacy"]) {
      await assert.rejects(
        decidePrivacy(store, {}, { reason }, actor("staff1"), op, env, now),
        (error) =>
          error instanceof Fault &&
          error.status === 400 &&
          error.code === "reason_required",
      );
    }
  }
});
test("privacy review and authorization audit trimmed reasons", async () => {
  const e = {
    ...env,
    ENABLE_PRIVACY_REQUESTS: "true",
    PRIVACY_POLICY_JSON: JSON.stringify({
      version: "privacy1",
      redactionNotBefore: iso(now),
    }),
  };
  for (const reason of ["abcde", "  valid reason  ", "a".repeat(500)]) {
    for (const op of ["review-privacy", "authorize-privacy"]) {
      const { r } = fixture(false);
      r.cancellationState = "CANCELLED_UNPAID";
      r.privacyState = op === "review-privacy" ? "REQUESTED" : "APPROVED";
      const job = {
        $id: r.$id,
        registrationId: r.$id,
        ownerId: r.ownerId,
        eventId: r.eventId,
        state: r.privacyState,
        policyVersion: "privacy1",
        approvedBy: "staff1",
      };
      let audited;
      const store = {
        get: async () => job,
        payment: async () => null,
        transition: async (_id, _patch, event) => {
          audited = event.reason;
        },
      };
      const body =
        op === "review-privacy" ? { decision: "approve", reason } : { reason };
      const result = await decidePrivacy(
        store,
        r,
        body,
        actor("staff2"),
        op,
        e,
        now,
      );
      assert.equal(
        result.state,
        op === "review-privacy" ? "APPROVED" : "READY",
      );
      assert.equal(audited, reason.trim());
    }
  }
});
test("privacy redaction is limited to approved unpaid nonauthor registration, requires two staff, redacts all revisions", async () => {
  const f = fixture(false),
    r = f.r;
  r.cancellationState = "CANCELLED_UNPAID";
  r.submittedVersion = 2;
  let j,
    redacted = [];
  const e = {
    ...env,
    ENABLE_PRIVACY_REQUESTS: "true",
    PRIVACY_POLICY_JSON: JSON.stringify({
      version: "privacy1",
      redactionNotBefore: iso(now),
    }),
  };
  const store = {
    get: async () => j,
    registration: async () => r,
    payment: async () => f.payment,
    request: async (k, data) => {
      j = { $id: k, ...data };
      r.privacyState = j.state;
    },
    transition: async (k, p, a, rp) => {
      Object.assign(j, p);
      Object.assign(r, rp, { privacyState: j.state });
    },
    revisions: async (_, after) =>
      [1, 2]
        .filter((x) => x > after)
        .map((x) => ({
          $id: "rev" + x,
          version: x,
          registrationId: r.$id,
          ownerId: r.ownerId,
          eventId: r.eventId,
        })),
    redact: async (_, rows, through, fields) => {
      redacted = rows.map((v) => ({
        v: v.version,
        fields: JSON.parse(fields),
      }));
      j.redactedThrough = through;
    },
  };
  await requestPrivacy(store, r, { confirm: true }, e, now);
  f.payment = fixture().payment;
  await deny(
    decidePrivacy(
      store,
      r,
      { decision: "approve", reason: "Reviewed request" },
      actor("staff1"),
      "review-privacy",
      e,
      now,
    ),
    409,
  );
  f.payment = null;
  await decidePrivacy(
    store,
    r,
    { decision: "approve", reason: "Reviewed request" },
    actor("staff1"),
    "review-privacy",
    e,
    now,
  );
  await deny(
    decidePrivacy(
      store,
      r,
      { reason: "Independent review" },
      actor("staff1"),
      "authorize-privacy",
      e,
      now,
    ),
    409,
  );
  await decidePrivacy(
    store,
    r,
    { reason: "Independent review" },
    actor("staff2"),
    "authorize-privacy",
    e,
    now,
  );
  await processPrivacy(store, j, e, now);
  assert.equal(r.privacyState, "COMPLETED");
  assert.equal(r.contactEmail, "redacted@example.invalid");
  assert.equal(redacted.length, 2);
  assert.ok(
    redacted.every((v) => v.fields.name === "Redacted" && !v.fields.payerEmail),
  );
});
