import test from "node:test";
import assert from "node:assert/strict";
import {
  Fault,
  requirementsSatisfied,
} from "../workers/registration-payment/security.mjs";
import {
  recoverAttempt,
  retiredReference,
  archiveKey,
  acquireAttemptLease,
} from "../workers/registration-payment/recovery.mjs";
import {
  recordDispute,
  acknowledgeDispute,
} from "../workers/registration-payment/disputes.mjs";
import {
  requestCancellation,
  decideCancellation,
  processCancellation,
  cancellationPolicy,
} from "../workers/registration-payment/lifecycle.mjs";
import { makeProviders } from "../workers/registration-payment/providers.mjs";
import { processAccountDeletion } from "../workers/identity/account-deletion.mjs";
import { requestPrivacy } from "../workers/identity/privacy.mjs";
import { privateDb } from "../workers/admin/db.mjs";
const now = Date.parse("2027-01-10T12:00:00Z"),
  iso = (n) => new Date(n).toISOString();
const env = {
  EVENT_ID: "camos-2027",
  PAYMENT_ENV: "sandbox",
  APPWRITE_ENV: "sandbox",
  APPWRITE_PROJECT_ID: "sandbox",
  APPWRITE_API_KEY: "fixture",
  APPWRITE_DATABASE_ID: "db",
  APPWRITE_ENDPOINT: "https://appwrite.example.test/v1",
  PAYMENT_ARCHIVE_TABLE_ID: "archive",
  STRIPE_SECRET_KEY: "sk_test_fixture",
  STRIPE_WEBHOOK_SECRET: "whsec_fixture",
  PAYPAL_CLIENT_ID: "fixture",
  PAYPAL_CLIENT_SECRET: "fixture",
  PAYPAL_MERCHANT_ID: "MERCHANT12345",
  PAYPAL_WEBHOOK_ID: "webhook",
  RETURN_URL: "https://auth.example.test/",
  ENABLE_ATTEMPT_RECOVERY: "true",
  ENABLE_SANDBOX_CHECKOUT: "true",
};
const deny = (p, status) =>
  assert.rejects(p, (e) => e instanceof Fault && e.status === status);
function fixture() {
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
    policyVersion: "p1",
    quoteExpiresAt: iso(now + 7200000),
    submittedVersion: 2,
  };
  let a = {
    $id: "reg1",
    registrationId: "reg1",
    ownerId: "owner1",
    eventId: env.EVENT_ID,
    provider: "stripe",
    amountMinor: 40000,
    currency: "EUR",
    policyVersion: "p1",
    quoteExpiresAt: r.quoteExpiresAt,
    checkoutExpires: now / 1000 - 1,
    createdAt: iso(now - 3600000),
    paid: false,
    providerRef: "cs_test_old",
    paymentRef: null,
    reviewRequired: true,
  };
  const archive = new Map();
  let calls = 0;
  const store = {
    registration: async () => r,
    attempt: async () => a,
    retired: async (k) => archive.get(k),
    retireAttempt: async (reg, old, k, count, stamp) => {
      assert.equal(typeof stamp, "string");
      archive.set(k, {
        ...old,
        eventId: reg.eventId,
        retiredAt: stamp,
        terminalUnpaid: true,
      });
      r.paymentRecoveryCount = count;
      a = null;
    },
    flagIncident: async () => {
      r.paymentIncident = true;
      r.paymentApproved = false;
    },
  };
  const providers = {
    confirmUnpaid: async () => {
      calls++;
      return "unpaid";
    },
  };
  return {
    r,
    store,
    providers,
    archive,
    get a() {
      return a;
    },
    set a(x) {
      a = x;
    },
    calls: () => calls,
  };
}
test("recovery needs provider terminal unpaid, expired attempt and exact owner; no archive on uncertainty", async () => {
  const f = fixture();
  f.providers.confirmUnpaid = async () => "review";
  await deny(recoverAttempt(f.store, f.providers, env, f.r, f.a, now), 409);
  assert.equal(f.archive.size, 0);
  f.providers.confirmUnpaid = async () => "unpaid";
  f.a.ownerId = "other";
  await deny(recoverAttempt(f.store, f.providers, env, f.r, f.a, now), 409);
  f.a.ownerId = f.r.ownerId;
  f.a.paid = true;
  await deny(recoverAttempt(f.store, f.providers, env, f.r, f.a, now), 409);
  f.a.paid = false;
  f.a.checkoutExpires = now / 1000 + 100;
  await deny(recoverAttempt(f.store, f.providers, env, f.r, f.a, now), 409);
  f.a.checkoutExpires = now / 1000 - 1;
  f.r.cancellationState = "REQUESTED";
  await deny(recoverAttempt(f.store, f.providers, env, f.r, f.a, now), 409);
  delete f.r.cancellationState;
  assert.deepEqual(
    await recoverAttempt(f.store, f.providers, env, f.r, f.a, now),
    { status: "not_started" },
  );
  assert.equal(f.archive.size, 1);
  assert.equal(f.a, null);
  assert.equal(f.r.paymentRecoveryCount, 1);
});
test("recovery rejects missing provider reference, too many retries, changed record and missing DO", async () => {
  const f = fixture();
  f.a.providerRef = null;
  await deny(recoverAttempt(f.store, f.providers, env, f.r, f.a, now), 409);
  f.a.providerRef = "cs_test_old";
  f.r.paymentRecoveryCount = 3;
  await deny(recoverAttempt(f.store, f.providers, env, f.r, f.a, now), 409);
  delete f.r.paymentRecoveryCount;
  f.providers.confirmUnpaid = async () => {
    f.r.cancellationState = "REQUESTED";
    return "unpaid";
  };
  await deny(recoverAttempt(f.store, f.providers, env, f.r, f.a, now), 409);
  assert.equal(f.archive.size, 0);
  await deny(acquireAttemptLease(env, f.r.$id, now), 503);
});
test("declined cancellation no longer blocks attempt recovery; pending withdrawal still does", async () => {
  const f = fixture();
  f.r.cancellationState = "DECLINED";
  assert.deepEqual(
    await recoverAttempt(f.store, f.providers, env, f.r, f.a, now),
    { status: "not_started" },
  );
  const g = fixture();
  g.r.cancellationState = "REQUESTED";
  await deny(recoverAttempt(g.store, g.providers, env, g.r, g.a, now), 409);
});
test("late archived reference is not confused with new attempt; adverse evidence freezes new quote", async () => {
  const f = fixture();
  await recoverAttempt(f.store, f.providers, env, f.r, f.a, now);
  assert.equal(
    await retiredReference(
      f.store,
      f.providers,
      env,
      "reg1",
      "stripe",
      "cs_test_old",
    ),
    true,
  );
  assert.equal(
    await retiredReference(
      f.store,
      f.providers,
      env,
      "reg1",
      "stripe",
      "cs_test_unknown",
    ),
    false,
  );
  await deny(
    retiredReference(
      f.store,
      f.providers,
      env,
      "reg2",
      "stripe",
      "cs_test_old",
    ),
    409,
  );
  f.providers.confirmUnpaid = async () => "review";
  await deny(
    retiredReference(
      f.store,
      f.providers,
      env,
      "reg1",
      "stripe",
      "cs_test_old",
    ),
    409,
  );
  assert.equal(f.r.paymentIncident, true);
  assert.equal(requirementsSatisfied({ ...f.r, paymentApproved: true }), false);
});
test("replacement payments have different provider idempotency keys; same attempt stable", async () => {
  const a = fixture().a,
    calls = [];
  const s = {
    id: "cs_test_new",
    livemode: false,
    mode: "payment",
    client_reference_id: a.$id,
    metadata: { registration_id: a.$id },
    currency: "eur",
    amount_total: a.amountMinor,
    status: "open",
    url: "https://checkout.stripe.com/c/pay/test",
  };
  const p = makeProviders(env, async (url, opt) => {
    calls.push(opt.headers["Idempotency-Key"]);
    return Response.json({
      ...s,
      metadata: {
        ...s.metadata,
        attempt_nonce: opt.body.get("metadata[attempt_nonce]"),
      },
    });
  });
  const old = { ...a, providerRef: null };
  await p.create(old);
  await p.create({ ...old, attemptNonce: "new-nonce" });
  await p.create({ ...old, attemptNonce: "new-nonce" });
  assert.notEqual(calls[0], calls[1]);
  assert.equal(calls[1], calls[2]);
});
test("partial refunds use server policy amount and two staff; policy changes or dispute block processing", async () => {
  const f = fixture();
  f.a.paid = true;
  f.a.paymentRef = "pi_paid";
  let job;
  const store = {
    registration: async () => f.r,
    payment: async () => f.a,
    job: async () => job,
    request: async (k, d) => {
      job = { $id: k, ...d };
      f.r.cancellationState = job.state;
    },
    transition: async (k, d) => {
      Object.assign(job, d);
      f.r.cancellationState = job.state;
    },
    update: async () => {},
  };
  const e = {
    ...env,
    ENABLE_CANCELLATION: "true",
    CANCELLATION_POLICY_JSON: JSON.stringify({
      version: "p1",
      requestUntil: iso(now + 86400000),
      allowFullRefund: true,
      allowUnpaidCancellation: true,
      partialRefundBps: 2500,
    }),
  };
  await requestCancellation(store, f.r, { reason: "Travel issue" }, e, now);
  await deny(
    decideCancellation(
      store,
      f.r,
      {
        reason: "Review refund",
        decision: "approve_partial_refund",
        amountMinor: 1,
      },
      { id: "staff1" },
      "review-cancellation",
      e,
      now,
    ),
    409,
  );
  await decideCancellation(
    store,
    f.r,
    { reason: "Review refund", decision: "approve_partial_refund" },
    { id: "staff1" },
    "review-cancellation",
    e,
    now,
  );
  assert.equal(job.refundMinor, 10000);
  await deny(
    decideCancellation(
      store,
      f.r,
      { reason: "Same actor" },
      { id: "staff1" },
      "authorize-cancellation",
      e,
      now,
    ),
    409,
  );
  await decideCancellation(
    store,
    f.r,
    { reason: "Second approval" },
    { id: "staff2" },
    "authorize-cancellation",
    e,
    now,
  );
  let refundCalls = 0;
  const providers = {
    createPartialRefund: async (a, n) => {
      assert.equal(n, 10000);
      refundCalls++;
      return "re_partial";
    },
    verifyPartialRefund: async (a, ref, n) => {
      assert.equal(ref, "re_partial");
      assert.equal(n, 10000);
      return "succeeded";
    },
  };
  f.a.disputeRef = "dispute";
  await deny(processCancellation({ store, providers, env: e, job, now }), 409);
  assert.equal(refundCalls, 0);
  delete f.a.disputeRef;
  await processCancellation({ store, providers, env: e, job, now });
  assert.equal(job.state, "REFUND_PENDING");
  await processCancellation({
    store,
    providers,
    env: e,
    job,
    now: now + 60000,
  });
  assert.equal(job.state, "PARTIALLY_REFUNDED");
  assert.equal(refundCalls, 1);
});
test("Stripe partial refund checks exact amount and cumulative original charge refund", async () => {
  const a = { ...fixture().a, paymentRef: "pi_paid", paid: true };
  let partial = 10000,
    refundTotal = 0,
    posted;
  const session = {
    id: a.providerRef,
    livemode: false,
    mode: "payment",
    client_reference_id: a.$id,
    metadata: { registration_id: a.$id },
    currency: "eur",
    amount_total: a.amountMinor,
    status: "complete",
    payment_status: "paid",
    payment_intent: a.paymentRef,
  };
  const charge = {
    id: "ch_fixture",
    payment_intent: a.paymentRef,
    livemode: false,
    paid: true,
    captured: true,
    disputed: false,
    refunded: false,
    amount: a.amountMinor,
    amount_captured: a.amountMinor,
    currency: "eur",
    created: now / 1000,
  };
  const p = makeProviders(env, async (url, opt) => {
    if (url.endsWith("/refunds") && opt.method === "POST") {
      posted = Number(opt.body.get("amount"));
      refundTotal = partial;
      return Response.json({
        id: "re_partial",
        payment_intent: a.paymentRef,
        amount: partial,
        currency: "eur",
        metadata: { registration_id: a.$id },
      });
    }
    if (url.includes("/refunds/"))
      return Response.json({
        id: "re_partial",
        payment_intent: a.paymentRef,
        amount: partial,
        currency: "eur",
        metadata: { registration_id: a.$id },
        status: "succeeded",
        charge: "ch_fixture",
      });
    if (url.includes("/payment_intents/"))
      return Response.json({
        id: a.paymentRef,
        livemode: false,
        status: "succeeded",
        currency: "eur",
        amount: a.amountMinor,
        amount_received: a.amountMinor,
        metadata: { registration_id: a.$id },
        latest_charge: "ch_fixture",
      });
    if (url.includes("/charges/"))
      return Response.json({ ...charge, amount_refunded: refundTotal });
    return Response.json(session);
  });
  assert.equal(await p.createPartialRefund(a, 10000), "re_partial");
  assert.equal(posted, 10000);
  assert.equal(
    await p.verifyPartialRefund(a, "re_partial", 10000),
    "succeeded",
  );
  refundTotal = 11000;
  await deny(p.verifyPartialRefund(a, "re_partial", 10000), 409);
});
test("PayPal partial refund must match original capture and complete single refund amount", async () => {
  const a = {
    ...fixture().a,
    provider: "paypal",
    providerRef: "ORDER123456",
    paymentRef: "CAPTURE12345",
    paid: true,
  };
  let refunded = false,
    extra = false,
    posted;
  const refund = {
    id: "REFUND12345",
    status: "COMPLETED",
    amount: { currency_code: "EUR", value: "100.00" },
    links: [
      {
        rel: "up",
        href:
          "https://api-m.sandbox.paypal.com/v2/payments/captures/" +
          a.paymentRef,
      },
    ],
  };
  const capture = {
    id: a.paymentRef,
    status: "COMPLETED",
    final_capture: true,
    amount: { currency_code: "EUR", value: "400.00" },
    create_time: iso(now),
  };
  const p = makeProviders(env, async (url, opt) => {
    if (url.includes("/oauth2/token"))
      return Response.json({ access_token: "fixture" });
    if (url.endsWith("/refund") && opt.method === "POST") {
      posted = JSON.parse(opt.body).amount.value;
      refunded = true;
      return Response.json(refund);
    }
    if (url.includes("/refunds/")) return Response.json(refund);
    if (url.includes("/captures/"))
      return Response.json({
        ...capture,
        status: refunded ? "PARTIALLY_REFUNDED" : "COMPLETED",
      });
    return Response.json({
      id: a.providerRef,
      intent: "CAPTURE",
      status: "COMPLETED",
      purchase_units: [
        {
          reference_id: a.$id,
          custom_id: a.$id,
          amount: capture.amount,
          payee: { merchant_id: env.PAYPAL_MERCHANT_ID },
          payments: {
            captures: [capture],
            refunds: refunded
              ? [refund, ...(extra ? [{ ...refund, id: "OTHER12345" }] : [])]
              : [],
          },
        },
      ],
    });
  });
  assert.equal(await p.createPartialRefund(a, 10000), refund.id);
  assert.equal(posted, "100.00");
  assert.equal(await p.verifyPartialRefund(a, refund.id, 10000), "succeeded");
  extra = true;
  await deny(p.verifyPartialRefund(a, refund.id, 10000), 409);
});
test("dispute ledger binds owner, payment and amount; acknowledgement is not settlement or refund", async () => {
  const f = fixture();
  f.a.paymentRef = "pi_paid";
  const d = {
    provider: "stripe",
    ref: "du_dispute",
    paymentRef: "pi_paid",
    amountMinor: 20000,
    status: "needs_response",
    dueAt: iso(now + 86400000),
  };
  let saved, ack;
  const store = {
    ...f.store,
    recordDispute: async (r, a, k, data) => {
      saved = { $id: k, ...data };
      r.paymentIncident = true;
    },
    dispute: async () => saved,
    acknowledgeDispute: async (d, p, a) => {
      ack = { p, a };
    },
  };
  await deny(
    recordDispute(store, env, f.a, { ...d, paymentRef: "pi_other" }, now),
    409,
  );
  await deny(
    recordDispute(store, env, f.a, { ...d, amountMinor: 40001 }, now),
    409,
  );
  await recordDispute(store, env, f.a, d, now);
  assert.equal(saved.registrationId, f.r.$id);
  await deny(
    acknowledgeDispute(
      store,
      f.r,
      { id: "staff1" },
      {
        disputeId: saved.$id,
        expectedStatus: "won",
        reason: "Reviewed dispute",
      },
      now,
    ),
    409,
  );
  await acknowledgeDispute(
    store,
    f.r,
    { id: "staff1" },
    {
      disputeId: saved.$id,
      expectedStatus: d.status,
      reason: "Reviewed dispute",
    },
    now,
  );
  assert.equal(ack.p.reviewedStatus, d.status);
  assert.equal(f.r.paymentIncident, true);
});
test("Appwrite archive deletion uses staged transaction operation and private table path", async () => {
  const calls = [];
  const db = privateDb(env, "fixture-secret", async (url, opt) => {
    calls.push({
      url,
      method: opt.method,
      body: opt.body && JSON.parse(opt.body),
    });
    return Response.json({});
  });
  await db.delete("payments", "reg1", "tx1");
  assert.match(calls[0].url, /transactions\/tx1\/operations$/);
  assert.deepEqual(calls[0].body.operations, [
    { action: "delete", databaseId: "db", tableId: "payments", rowId: "reg1" },
  ]);
  await deny(db.delete("payments", "../bad", "tx1"), 400);
});
const privacyEnv = {
  ...env,
  ENABLE_ACCOUNT_DELETION: "true",
  ACCOUNT_PROJECT_DEDICATED: "true",
  ENABLE_PRIVACY_REQUESTS: "true",
  PRIVACY_POLICY_JSON: JSON.stringify({
    version: "privacy1",
    redactionNotBefore: iso(now),
    allowAccountDeletion: true,
  }),
};
function accountFixture() {
  const r = {
    ...fixture().r,
    cancellationState: "CANCELLED_UNPAID",
    privacyState: "COMPLETED",
    accountDeletionState: "REQUESTED",
  };
  const job = {
    $id: r.$id,
    registrationId: r.$id,
    ownerId: r.ownerId,
    eventId: r.eventId,
    policyVersion: "privacy1",
    state: "COMPLETED",
    deleteAccountRequested: true,
    accountDeletionState: "REQUESTED",
    approvedBy: "staff1",
    authorizedBy: "staff2",
    redactedThrough: r.submittedVersion,
    accountDeletionAfter: iso(now),
  };
  let u = { $id: r.ownerId, status: true, mfa: false, labels: [] },
    links = [{ $id: "link1" }],
    disabled = 0,
    deletes = 0,
    other = false;
  const store = {
    registration: async () => r,
    get: async () => job,
    payment: async () => null,
    otherData: async () => other,
    user: async () => u,
    disable: async () => {
      u.status = false;
      disabled++;
    },
    links: async () => links,
    deleteLink: async () => {
      links = [];
    },
    deleteUser: async () => {
      u = null;
      deletes++;
    },
    transition: async (r, j, state, n, extra) => {
      Object.assign(j, extra, { accountDeletionState: state });
      r.accountDeletionState = state;
    },
  };
  return {
    r,
    job,
    store,
    get user() {
      return u;
    },
    set other(v) {
      other = v;
    },
    counts: () => ({ disabled, deletes }),
  };
}
test("account deletion requires explicit opted-in policy, separate approval, no other records and no staff role", async () => {
  const f = accountFixture(),
    run = (e = privacyEnv, n = now) =>
      processAccountDeletion(f.store, f.job, e, n);
  await deny(run({ ...privacyEnv, ENABLE_ACCOUNT_DELETION: "false" }), 409);
  f.job.authorizedBy = "staff1";
  await deny(run(), 409);
  f.job.authorizedBy = "staff2";
  f.other = true;
  await deny(run(), 409);
  f.other = false;
  f.user.labels = ["staff"];
  await deny(run(), 409);
  f.user.labels = [];
  f.r.paymentRecoveryCount = 1;
  await deny(run(), 409);
  f.r.paymentRecoveryCount = 0;
  assert.deepEqual(f.counts(), { disabled: 0, deletes: 0 });
  await run();
  assert.equal(f.job.accountDeletionState, "LOCKED");
  assert.deepEqual(f.counts(), { disabled: 1, deletes: 0 });
  await deny(run(privacyEnv, now + 60000), 409);
  await run(privacyEnv, now + 900000);
  assert.equal(f.job.accountDeletionState, "DELETED");
  assert.deepEqual(f.counts(), { disabled: 1, deletes: 1 });
});
test("privacy request cannot enable account deletion without explicit policy and separately enabled feature", async () => {
  const r = accountFixture().r;
  delete r.privacyState;
  let data;
  const store = {
    request: async (k, d) => {
      data = d;
    },
  };
  await deny(
    requestPrivacy(
      store,
      r,
      { confirm: true, deleteAccount: true },
      { ...privacyEnv, ENABLE_ACCOUNT_DELETION: "false" },
      now,
    ),
    409,
  );
  await requestPrivacy(
    store,
    r,
    { confirm: true, deleteAccount: true },
    privacyEnv,
    now,
  );
  assert.equal(data.deleteAccountRequested, true);
});

import { recoverRefundReference } from "../workers/registration-payment/lifecycle.mjs";
test("manual refund reference recovery is read only, binds prior dual approval and exact provider result", async () => {
  const f = fixture();
  f.a.paid = true;
  f.a.paymentRef = "pi_paid";
  f.r.cancellationState = "MANUAL_REVIEW";
  const job = {
    $id: f.r.$id,
    registrationId: f.r.$id,
    ownerId: f.r.ownerId,
    eventId: f.r.eventId,
    state: "MANUAL_REVIEW",
    policyVersion: "p1",
    decision: "approve_refund",
    approvedBy: "staff1",
    authorizedBy: "staff2",
    provider: f.a.provider,
    paymentRef: f.a.paymentRef,
    providerRef: f.a.providerRef,
    refundMinor: f.a.amountMinor,
  };
  const e = {
    ...env,
    ENABLE_CANCELLATION: "true",
    CANCELLATION_POLICY_JSON: JSON.stringify({
      version: "p1",
      requestUntil: iso(now + 86400000),
      allowFullRefund: true,
      allowUnpaidCancellation: true,
    }),
  };
  const store = {
    registration: async () => f.r,
    payment: async () => f.a,
    job: async () => job,
    transition: async (k, d) => {
      Object.assign(job, d);
      f.r.cancellationState = job.state;
    },
    update: async () => {},
  };
  await deny(
    recoverRefundReference(
      store,
      f.r,
      { reason: "Review existing refund", refundRef: "pi_not_a_refund" },
      { id: "staff3" },
      e,
      now,
    ),
    409,
  );
  await recoverRefundReference(
    store,
    f.r,
    { reason: "Review existing refund", refundRef: "re_recovered" },
    { id: "staff3" },
    e,
    now,
  );
  assert.equal(job.state, "REFUND_PENDING");
  await processCancellation({
    store,
    providers: {
      createFullRefund: async () =>
        assert.fail("must not issue any new payment"),
      verifyFullRefund: async (a, ref) => {
        assert.equal(ref, "re_recovered");
        return "succeeded";
      },
    },
    env: e,
    job,
    now,
  });
  assert.equal(job.state, "REFUNDED");
});

import { paymentHistory } from "../workers/registration-payment/recovery.mjs";
import { csvEncode, financeReport } from "../workers/admin/reports.mjs";
import {
  queueStatusNotice,
  drainStatusNotices,
} from "../workers/identity/status-notices.mjs";
test("history exposes only own retired attempts, excludes provider references, fails on inconsistent count", async () => {
  const f = fixture();
  f.r.paymentRecoveryCount = 1;
  const a = {
    ...f.a,
    $id: await archiveKey(f.a.provider, f.a.providerRef),
    retiredAt: iso(now),
    terminalUnpaid: true,
  };
  const store = { history: async () => [a] };
  const h = await paymentHistory(store, env, f.r);
  assert.deepEqual(h, [
    {
      provider: "stripe",
      currency: "EUR",
      amountMinor: 40000,
      status: "terminal_unpaid",
      retiredAt: iso(now),
    },
  ]);
  a.ownerId = "other";
  await deny(paymentHistory(store, env, f.r), 503);
  a.ownerId = f.r.ownerId;
  f.r.paymentRecoveryCount = 2;
  await deny(paymentHistory(store, env, f.r), 503);
});
test("finance report omits PII, escapes spreadsheet formulas, audits before delivery and does not invent fees", async () => {
  const f = fixture();
  f.r.contactEmail = "sensitive@example.test";
  f.r.cancellationState = "PARTIALLY_REFUNDED";
  Object.assign(f.a, {
    paid: true,
    paymentRef: "pi_paid",
    paidAt: iso(now),
    lastVerifiedAt: iso(now),
  });
  let audited = false;
  const j = {
    state: f.r.cancellationState,
    registrationId: f.r.$id,
    ownerId: f.r.ownerId,
    eventId: f.r.eventId,
    paymentRef: f.a.paymentRef,
    refundMinor: 10000,
    refundRef: "re_partial",
  };
  const store = {
    list: async () => [f.r],
    payment: async () => f.a,
    lifecycle: () => ({ job: async () => j }),
    recordReport: async () => {
      audited = true;
    },
  };
  const res = await financeReport(
    store,
    { cursor: null, reason: "Finance review" },
    env,
    { id: "staff1" },
    now,
    async (r) => assert.equal(r.eventId, env.EVENT_ID),
  );
  assert.equal(audited, true);
  assert.match(res.csv, /"40000","10000"/);
  assert.ok(!res.csv.includes("sensitive@example.test"));
  assert.ok(res.csv.endsWith(',"",""\r\n'));
  assert.equal(
    csvEncode([["=SUM(1+1)", 'hello, "name"']]),
    '"\'=SUM(1+1)","hello, ""name"""\r\n',
  );
  j.refundMinor = 50000;
  await deny(
    financeReport(
      store,
      { cursor: null, reason: "Finance review" },
      env,
      { id: "staff1" },
      now,
      async () => {},
    ),
    503,
  );
});
test("status outbox binds verified contact and settlement, deduplicates, suppresses stale or foreign notice", async () => {
  const f = fixture();
  f.r.contactEmail = "ada@example.test";
  Object.assign(f.a, {
    paid: true,
    paymentRef: "pi_paid",
    lastVerifiedAt: iso(now),
    reviewRequired: false,
  });
  const vars = {
    ...env,
    ENABLE_STATUS_NOTICES: "true",
    STATUS_NOTICE_TABLE_ID: "notices",
    RESEND_API_KEY: "fixture-not-a-key-123456",
    RESEND_FROM_EMAIL: "register@example.test",
  };
  const rows = new Map(),
    db = {
      get: async (t, k) => rows.get(k),
      create: async (t, k, d) => rows.set(k, { $id: k, ...d }),
    };
  await queueStatusNotice(
    db,
    vars,
    f.r,
    "payment_verified",
    f.a.paymentRef,
    f.a.paymentRef,
    now,
  );
  await queueStatusNotice(
    db,
    vars,
    f.r,
    "payment_verified",
    f.a.paymentRef,
    f.a.paymentRef,
    now,
  );
  assert.equal(rows.size, 1);
  let u = {
      $id: f.r.ownerId,
      status: true,
      emailVerification: true,
      email: "wrong@example.test",
    },
    calls = 0;
  const store = {
    due: async () => [...rows.values()],
    registration: async () => f.r,
    payment: async () => f.a,
    user: async () => u,
    patch: async (k, p) => Object.assign(rows.get(k), p),
  };
  const send = (n = now) =>
    drainStatusNotices({
      env: vars,
      store,
      now: n,
      fetcher: async (url, opt) => {
        calls++;
        assert.equal(url, "https://api.resend.com/emails");
        const b = JSON.parse(opt.body);
        assert.deepEqual(b.to, ["ada@example.test"]);
        assert.match(b.text, /EUR 400\.00/);
        assert.match(b.text, /not a tax invoice/);
        assert.match(
          opt.headers["Idempotency-Key"],
          /^camos-status-notice-v1\//,
        );
        return Response.json({ id: "fixture-email" });
      },
    });
  await send();
  assert.equal(calls, 0);
  const j = [...rows.values()][0];
  assert.equal(j.state, "SUPPRESSED");
  j.state = "PENDING";
  u.email = f.r.contactEmail;
  await send(now + 901000);
  assert.equal(calls, 0);
  assert.equal(j.state, "PENDING");
  f.a.lastVerifiedAt = iso(now + 901000);
  await send(now + 901000);
  assert.equal(calls, 1);
  assert.equal(j.state, "ACCEPTED");
  await send(now + 901000);
  assert.equal(calls, 1);
});
test("Stripe dispute comes from fixed first-party endpoints and exact charge intent, not event fields", async () => {
  const a = fixture().a;
  let intent = "pi_paid",
    mismatch = false;
  const p = makeProviders(env, async (url) => {
    if (url.includes("/disputes/"))
      return Response.json({
        id: "du_dispute",
        livemode: false,
        payment_intent: intent,
        charge: "ch_paid",
        amount: 10000,
        currency: "eur",
        status: "needs_response",
        evidence_details: { due_by: now / 1000 + 86400 },
        customer_email: "secret@example.test",
      });
    if (url.includes("/charges/"))
      return Response.json({
        id: "ch_paid",
        livemode: false,
        payment_intent: mismatch ? "pi_wrong" : intent,
        amount: a.amountMinor,
        currency: "eur",
      });
    if (url.includes("/payment_intents/"))
      return Response.json({
        id: intent,
        livemode: false,
        metadata: { registration_id: "reg1" },
      });
    assert.fail(url);
  });
  const d = await p.stripeDispute("du_dispute");
  assert.equal(d.registration, "reg1");
  assert.equal(d.paymentRef, intent);
  assert.equal(d.amountMinor, 10000);
  assert.equal(d.customer_email, undefined);
  mismatch = true;
  await deny(p.stripeDispute("du_dispute"), 409);
});
test("Stripe dispute and charge must match the configured mode", async () => {
  for (const mode of ["sandbox", "production"]) {
    const live = mode === "production",
      vars = {
        ...env,
        APPWRITE_ENV: mode,
        PAYMENT_ENV: mode,
        STRIPE_SECRET_KEY: live ? "sk_live_fixture" : "sk_test_fixture",
      };
    const dispute = {
      id: "du_dispute",
      livemode: live,
      payment_intent: "pi_paid",
      charge: "ch_paid",
      amount: 10000,
      currency: "eur",
      status: "needs_response",
    };
    const charge = {
      id: "ch_paid",
      livemode: live,
      payment_intent: "pi_paid",
      amount: 40000,
      currency: "eur",
    };
    const p = makeProviders(vars, async (url) =>
      Response.json(
        url.includes("/disputes/")
          ? dispute
          : url.includes("/charges/")
            ? charge
            : {
                id: "pi_paid",
                livemode: live,
                metadata: { registration_id: "reg1" },
              },
      ),
    );
    assert.equal((await p.stripeDispute("du_dispute")).registration, "reg1");
    dispute.livemode = !live;
    await deny(p.stripeDispute("du_dispute"), 409);
    dispute.livemode = live;
    charge.livemode = !live;
    await deny(p.stripeDispute("du_dispute"), 409);
  }
});
test("replacement provider metadata is bound to its nonce, not only original registration and amount", async () => {
  const a = { ...fixture().a, providerRef: null, attemptNonce: "new-nonce" },
    s = {
      id: "cs_test_old",
      livemode: false,
      mode: "payment",
      client_reference_id: a.$id,
      metadata: { registration_id: a.$id, attempt_nonce: "old-nonce" },
      currency: "eur",
      amount_total: a.amountMinor,
      status: "open",
      url: "https://checkout.stripe.com/c/pay/test",
    };
  const p = makeProviders(env, async () => Response.json(s));
  await deny(p.create(a), 409);
  const unit = {
    reference_id: a.$id,
    custom_id: a.$id + ".old-nonce",
    amount: { currency_code: "EUR", value: "400.00" },
    payee: { merchant_id: env.PAYPAL_MERCHANT_ID },
  };
  const pp = makeProviders(env, async (url) =>
    Response.json(
      url.includes("/oauth2/token")
        ? { access_token: "fixture" }
        : {
            id: "ORDER12345",
            intent: "CAPTURE",
            purchase_units: [unit],
            links: [
              {
                rel: "approve",
                href: "https://www.sandbox.paypal.com/checkoutnow?token=ORDER12345",
              },
            ],
          },
    ),
  );
  await deny(pp.create({ ...a, provider: "paypal" }), 409);
});
