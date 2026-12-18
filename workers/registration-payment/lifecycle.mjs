// Durable cancellation/refund workflow. No browser-provided amount or provider reference.
import {
  demand,
  id,
  validAmount,
  providerId,
  Fault,
  blockingCancellation,
  paymentMutationsEnabled,
} from "./security.mjs";
import { privateDb, equal, order, limit } from "../admin/db.mjs";
import { queueStatusNotice } from "../identity/status-notices.mjs";
import { domainKey } from "../identity/crypto.mjs";
import { iso } from "../identity/util.mjs";
const exact = (b, k) =>
  b &&
  typeof b === "object" &&
  !Array.isArray(b) &&
  Object.keys(b).length === k.length &&
  k.every((x) => Object.hasOwn(b, x));
const states = [
  "REQUESTED",
  "APPROVED",
  "READY",
  "PROCESSING",
  "REFUND_PENDING",
  "REFUNDED",
  "PARTIALLY_REFUNDED",
  "CANCELLED_UNPAID",
  "DECLINED",
  "MANUAL_REVIEW",
  "CLOSED",
];
const REFUND_VERIFY_WINDOW = 1800000;
export function cancellationPolicy(env, now) {
  if (env.ENABLE_CANCELLATION !== "true") return null;
  let p;
  try {
    p = JSON.parse(env.CANCELLATION_POLICY_JSON);
  } catch {
    throw new Fault(503, "invalid_cancellation_policy");
  }
  demand(
    (exact(p, [
      "version",
      "requestUntil",
      "allowFullRefund",
      "allowUnpaidCancellation",
    ]) ||
      (exact(p, [
        "version",
        "requestUntil",
        "allowFullRefund",
        "allowUnpaidCancellation",
        "partialRefundBps",
      ]) &&
        Number.isSafeInteger(p.partialRefundBps) &&
        p.partialRefundBps > 0 &&
        p.partialRefundBps < 10000)) &&
      id(p.version) &&
      Number.isFinite(Date.parse(p.requestUntil)) &&
      iso(Date.parse(p.requestUntil)) === p.requestUntil &&
      typeof p.allowFullRefund === "boolean" &&
      typeof p.allowUnpaidCancellation === "boolean",
    503,
    "invalid_cancellation_policy",
  );
  return { ...p, open: now < Date.parse(p.requestUntil) };
}
const auditKey = (reg, event) => domainKey("lifecycle-v1", reg, event);
export const terminalGuardKey = (reg, epoch = null) =>
  auditKey(
    reg,
    epoch
      ? "attendance-or-cancellation:" + epoch
      : "attendance-or-cancellation",
  );
export function lifecycleStore(env, key, fetcher = fetch) {
  const db = privateDb(env, key, fetcher),
    t = {
      job: env.LIFECYCLE_TABLE_ID,
      reg: env.REGISTRATION_TABLE_ID,
      pay: env.PAYMENT_TABLE_ID,
      audit: env.ADMIN_AUDIT_TABLE_ID,
    };
  demand(
    Object.values(t).every(id) && new Set(Object.values(t)).size === 4,
    503,
    "lifecycle_config_required",
  );
  return {
    job: (r) => db.get(t.job, r),
    registration: (r) => db.get(t.reg, r),
    payment: (r) => db.get(t.pay, r),
    async request(r, j, a) {
      const existing = await db.get(t.job, r);
      demand(
        !existing ||
          (existing.$id === r &&
            existing.registrationId === r &&
            existing.ownerId === j.ownerId &&
            existing.eventId === j.eventId &&
            ["DECLINED", "CLOSED"].includes(existing.state)),
        409,
        "cancellation_storage_mismatch",
      );
      const guard = await terminalGuardKey(r, existing?.requestedAt ?? null);
      // Each reopened/re-requested cycle gets a distinct timestamp even when the
      // caller clock repeats, so guard and audit keys never collide across cycles.
      const requestedAt = Date.parse(j.requestedAt);
      const nextRequested = iso(
        existing && Number.isFinite(Date.parse(existing.requestedAt))
          ? Math.max(requestedAt, Date.parse(existing.requestedAt) + 1)
          : requestedAt,
      );
      const patch = existing
        ? {
            ...j,
            requestedAt: nextRequested,
            decision: null,
            approvedBy: null,
            authorizedBy: null,
            provider: null,
            paymentRef: null,
            providerRef: null,
            refundMinor: null,
            refundRef: null,
            referenceRecoveryCount: null,
            startedAt: null,
            completedAt: null,
          }
        : j;
      await db.transaction(async (tx) => {
        if (existing) await db.patch(t.job, r, patch, tx);
        else await db.create(t.job, r, patch, tx);
        await db.create(t.audit, guard, a, tx);
        // A pending request blocks through blockingCancellation; preserve the pre-request approval.
        await db.patch(t.reg, r, { cancellationState: "REQUESTED" }, tx);
      });
    },
    async transition(r, patch, a) {
      const current = await db.get(t.job, r),
        epoch = current?.requestedAt ?? "";
      const notice =
        env.ENABLE_STATUS_NOTICES === "true" &&
        [
          "REFUNDED",
          "PARTIALLY_REFUNDED",
          "CANCELLED_UNPAID",
          "DECLINED",
        ].includes(patch.state)
          ? await db.get(t.reg, r)
          : null;
      const blocking = blockingCancellation(patch.state);
      await db.transaction(async (tx) => {
        await db.create(
          t.audit,
          await auditKey(r, a.action + ":" + epoch),
          a,
          tx,
        );
        await db.patch(t.job, r, patch, tx);
        await db.patch(
          t.reg,
          r,
          {
            cancellationState: patch.state === "CLOSED" ? null : patch.state,
            ...(blocking ? { paymentApproved: false } : {}),
          },
          tx,
        );
        if (notice)
          await queueStatusNotice(
            db,
            env,
            notice,
            "cancellation",
            patch.state,
            patch.state,
            Date.parse(a.occurredAt),
            tx,
          );
      });
    },
    async due(now) {
      return db.list(
        t.job,
        [
          equal("eventId", env.EVENT_ID),
          {
            method: "equal",
            column: "state",
            values: ["READY", "PROCESSING", "REFUND_PENDING"],
          },
          {
            method: "lessThanEqual",
            column: "nextActionAt",
            values: [iso(now)],
          },
          order("nextActionAt"),
          limit(1),
        ],
        1,
      );
    },
    update: (r, p) => db.patch(t.job, r, p),
  };
}
function checked(j, r) {
  demand(
    j &&
      r &&
      j.$id === r.$id &&
      j.registrationId === r.$id &&
      j.ownerId === r.ownerId &&
      j.eventId === r.eventId &&
      states.includes(j.state) &&
      r.cancellationState === j.state,
    503,
    "cancellation_storage_mismatch",
  );
  return j;
}
export function cancellationView(j) {
  return j
    ? {
        state: j.state,
        requestedAt: j.requestedAt,
        decision: j.decision ?? null,
        refundMinor: j.refundMinor ?? null,
        currency: "EUR",
      }
    : null;
}
const audit = (r, actor, action, reason, result, now) => ({
  eventId: r.eventId,
  actorId: actor,
  action,
  registrationId: r.$id,
  reason,
  result,
  occurredAt: iso(now),
});
export const refundAmount = (p, a, d) =>
  d === "approve_refund" && p.allowFullRefund
    ? a.amountMinor
    : d === "approve_partial_refund" && p.partialRefundBps
      ? Math.floor((a.amountMinor * p.partialRefundBps) / 10000)
      : 0;
const safeReason = (b) => {
  demand(
    typeof b.reason === "string" &&
      b.reason.trim().length >= 5 &&
      b.reason.length <= 500 &&
      !/[\u0000-\u001f\u007f]/.test(b.reason),
    400,
    "reason_required",
  );
  return b.reason.trim();
};
export async function requestCancellation(store, r, b, env, now) {
  const p = cancellationPolicy(env, now);
  demand(
    p?.open &&
      r.status === "SUBMITTED" &&
      !r.attendanceAt &&
      (!r.cancellationState || r.cancellationState === "DECLINED") &&
      r.eventId === env.EVENT_ID,
    409,
    "cancellation_unavailable",
  );
  demand(exact(b, ["reason"]), 400, "invalid_request");
  const why = safeReason(b);
  await store.request(
    r.$id,
    {
      registrationId: r.$id,
      ownerId: r.ownerId,
      eventId: r.eventId,
      state: "REQUESTED",
      requestedAt: iso(now),
      policyVersion: p.version,
      reason: why,
      nextActionAt: iso(now),
    },
    audit(
      r,
      r.ownerId,
      "CANCEL_REQUESTED",
      "Participant initiated withdrawal",
      "REQUESTED",
      now,
    ),
  );
  return { state: "REQUESTED" };
}
export async function cancellationDetails(store, r, staff = false) {
  if (!r.cancellationState) return null;
  const j = checked(await store.job(r.$id), r);
  return {
    ...cancellationView(j),
    ...(staff
      ? {
          reason: j.reason,
          approvedBy: j.approvedBy ?? null,
          authorizedBy: j.authorizedBy ?? null,
          referenceRecoveryAvailable:
            j.state === "MANUAL_REVIEW" &&
            ["approve_refund", "approve_partial_refund"].includes(j.decision) &&
            (j.referenceRecoveryCount ?? 0) < 3,
          refundReference: j.refundRef ?? null,
        }
      : {}),
  };
}
function boundPayment(a, r) {
  return (
    a &&
    a.$id === r.$id &&
    a.registrationId === r.$id &&
    a.ownerId === r.ownerId &&
    validAmount(a.amountMinor) &&
    a.currency === "EUR" &&
    ["stripe", "paypal"].includes(a.provider)
  );
}
export async function decideCancellation(store, r, b, actor, op, env, now) {
  const p = cancellationPolicy(env, now);
  demand(
    p && r.eventId === env.EVENT_ID && !r.attendanceAt,
    409,
    "cancellation_unavailable",
  );
  const j = checked(await store.job(r.$id), r);
  const why = safeReason(b);
  if (op === "reopen-cancellation") {
    // A declined request returned the registration to normal service; reopening
    // is audited and never touches irreversible refund approvals.
    demand(
      exact(b, ["reason"]) && j.state === "DECLINED",
      409,
      "cancellation_reopen_unavailable",
    );
    await store.transition(
      r.$id,
      { state: "CLOSED", nextActionAt: iso(now) },
      audit(r, actor.id, "CANCEL_REOPENED", why, "CLOSED", now),
    );
    return { state: "CLOSED" };
  }
  demand(j.policyVersion === p.version, 409, "cancellation_policy_changed");
  if (op === "review-cancellation") {
    demand(
      exact(b, ["reason", "decision"]) &&
        j.state === "REQUESTED" &&
        [
          "approve_refund",
          "approve_partial_refund",
          "approve_unpaid",
          "decline",
        ].includes(b.decision),
      409,
      "cancellation_review_unavailable",
    );
    const d = b.decision;
    let patch = {
      decision: d,
      state: d === "decline" ? "DECLINED" : "APPROVED",
      approvedBy: actor.id,
      nextActionAt: iso(now),
    };
    if (d !== "decline") {
      const a = await store.payment(r.$id);
      if (a) demand(boundPayment(a, r), 503, "payment_storage_mismatch");
      if (["approve_refund", "approve_partial_refund"].includes(d)) {
        demand(
          a?.paid === true &&
            providerId(a.paymentRef) &&
            providerId(a.providerRef) &&
            validAmount(a.amountMinor),
          409,
          "verified_payment_required",
        );
        const amount = refundAmount(p, a, d);
        demand(
          validAmount(amount) &&
            amount <= a.amountMinor &&
            (d !== "approve_partial_refund" || amount < a.amountMinor),
          409,
          "refund_not_allowed",
        );
        Object.assign(patch, {
          provider: a.provider,
          paymentRef: a.paymentRef,
          providerRef: a.providerRef,
          refundMinor: amount,
        });
      } else
        demand(
          p.allowUnpaidCancellation && (!a || a.paid !== true),
          409,
          "unpaid_cancel_not_available",
        );
    }
    await store.transition(
      r.$id,
      patch,
      audit(r, actor.id, "CANCEL_REVIEW", why, patch.state, now),
    );
    return { state: patch.state };
  }
  demand(
    op === "authorize-cancellation" &&
      exact(b, ["reason"]) &&
      j.state === "APPROVED" &&
      j.approvedBy !== actor.id &&
      id(j.approvedBy),
    409,
    "independent_authorizer_required",
  );
  demand(
    (j.decision === "approve_refund" && p.allowFullRefund) ||
      (j.decision === "approve_partial_refund" && p.partialRefundBps > 0) ||
      (j.decision === "approve_unpaid" && p.allowUnpaidCancellation),
    409,
    "cancellation_policy_changed",
  );
  await store.transition(
    r.$id,
    { state: "READY", authorizedBy: actor.id, nextActionAt: iso(now) },
    audit(r, actor.id, "CANCEL_AUTHORIZED", why, "READY", now),
  );
  return { state: "READY" };
}
export async function recoverRefundReference(store, r, b, actor, env, now) {
  const p = cancellationPolicy(env, now),
    j = checked(await store.job(r.$id), r),
    a = await store.payment(r.$id),
    why = safeReason(b),
    count = j.referenceRecoveryCount ?? 0;
  demand(
    exact(b, ["reason", "refundRef"]) &&
      p &&
      j.policyVersion === p.version &&
      j.state === "MANUAL_REVIEW" &&
      ["approve_refund", "approve_partial_refund"].includes(j.decision) &&
      id(j.approvedBy) &&
      id(j.authorizedBy) &&
      j.approvedBy !== j.authorizedBy &&
      r.eventId === env.EVENT_ID &&
      !r.attendanceAt &&
      !r.paymentIncident &&
      boundPayment(a, r) &&
      a.paid === true &&
      a.paymentRef === j.paymentRef &&
      a.providerRef === j.providerRef &&
      a.provider === j.provider &&
      validAmount(j.refundMinor) &&
      refundAmount(p, a, j.decision) === j.refundMinor &&
      !a.disputeRef &&
      Number.isSafeInteger(count) &&
      count >= 0 &&
      count < 3 &&
      providerId(b.refundRef) &&
      (!j.refundRef || j.refundRef === b.refundRef) &&
      (a.provider === "stripe"
        ? b.refundRef.startsWith("re_")
        : /^[A-Z0-9]{8,40}$/.test(b.refundRef)),
    409,
    "refund_reference_recovery_unavailable",
  );
  // Original approval authorizes the amount; a recovered reference only enables read-only verification.
  await store.transition(
    r.$id,
    {
      state: "REFUND_PENDING",
      refundRef: b.refundRef,
      referenceRecoveryCount: count + 1,
      startedAt: iso(now),
      nextActionAt: iso(now),
    },
    audit(
      r,
      actor.id,
      "REFUND_REFERENCE_RECOVERY_" + (count + 1),
      why,
      "REFUND_PENDING",
      now,
    ),
  );
  return { state: "REFUND_PENDING" };
}
export async function processCancellation({ store, providers, env, job, now }) {
  const r = await store.registration(job.registrationId),
    j = checked(await store.job(job.registrationId), r);
  if (!["READY", "PROCESSING", "REFUND_PENDING"].includes(j.state)) return;
  const p = cancellationPolicy(env, now);
  demand(
    p &&
      j.eventId === env.EVENT_ID &&
      j.policyVersion === p.version &&
      id(j.approvedBy) &&
      id(j.authorizedBy) &&
      j.approvedBy !== j.authorizedBy &&
      !r.attendanceAt,
    409,
    "cancellation_policy_changed",
  );
  const transition = async (state, patch = {}) => {
    await store.transition(
      r.$id,
      { state, ...patch },
      audit(
        r,
        "system",
        state === "PROCESSING"
          ? "CANCEL_PROCESSING"
          : state === "REFUND_PENDING"
            ? "REFUND_REFERENCE_RECORDED"
            : "CANCEL_" +
              state +
              (j.referenceRecoveryCount ? "_R" + j.referenceRecoveryCount : ""),
        "Provider reconciliation",
        state,
        now,
      ),
    );
  };
  const a = await store.payment(r.$id);
  if (a) demand(boundPayment(a, r), 503, "payment_storage_mismatch");
  if (j.decision === "approve_unpaid") {
    demand(
      p.allowUnpaidCancellation && j.state === "READY",
      409,
      "cancellation_policy_changed",
    );
    // No provider call can precede a durable attempt. Allow in-flight requests to finish first.
    if (now - Date.parse(j.requestedAt) < 900000) {
      await store.update(r.$id, { nextActionAt: iso(now + 900000) });
      return;
    }
    if (!a) {
      await transition("CANCELLED_UNPAID");
      return;
    }
    if (a.paid || !a.providerRef) {
      await transition("MANUAL_REVIEW");
      return;
    }
    const result = await providers.confirmUnpaid(a);
    await transition(
      result === "unpaid" ? "CANCELLED_UNPAID" : "MANUAL_REVIEW",
    );
    return;
  }
  demand(
    ["approve_refund", "approve_partial_refund"].includes(j.decision) &&
      boundPayment(a, r) &&
      a.paid === true &&
      a.paymentRef === j.paymentRef &&
      a.providerRef === j.providerRef &&
      a.provider === j.provider &&
      validAmount(j.refundMinor) &&
      refundAmount(p, a, j.decision) === j.refundMinor &&
      j.refundMinor <= a.amountMinor &&
      !a.disputeRef &&
      !r.paymentIncident,
    409,
    "refund_contract_changed",
  );
  const partial = j.decision === "approve_partial_refund";
  if (j.state !== "REFUND_PENDING" && !paymentMutationsEnabled(env)) {
    await store.update(r.$id, { nextActionAt: iso(now + 300000) });
    return;
  }
  if (j.state === "READY") {
    // Persist BEFORE initiating any provider refund. Stable idempotency key is scoped to the original attempt.
    await transition("PROCESSING", {
      startedAt: iso(now),
      nextActionAt: iso(now),
    });
  }
  const current = await store.job(r.$id);
  if (current.state === "PROCESSING") {
    if (
      !Number.isFinite(Date.parse(current.startedAt)) ||
      now - Date.parse(current.startedAt) > 600000
    ) {
      await transition("MANUAL_REVIEW");
      return;
    }
    // First-party recheck confirms original capture; refund execution refuses mismatches.
    const ref = partial
      ? await providers.createPartialRefund(a, j.refundMinor)
      : await providers.createFullRefund(a);
    demand(providerId(ref), 502, "refund_reference_invalid");
    await transition("REFUND_PENDING", {
      refundRef: ref,
      nextActionAt: iso(now + 60000),
    });
    return;
  }
  if (current.state === "REFUND_PENDING") {
    demand(providerId(current.refundRef), 409, "refund_reference_invalid");
    const since = Number.isFinite(Date.parse(current.startedAt))
      ? Date.parse(current.startedAt)
      : null;
    if (since === null) {
      await store.update(r.$id, {
        startedAt: iso(now),
        nextActionAt: iso(now + 300000),
      });
      return;
    }
    let result;
    try {
      result = partial
        ? await providers.verifyPartialRefund(
            a,
            current.refundRef,
            j.refundMinor,
          )
        : await providers.verifyFullRefund(a, current.refundRef);
    } catch (e) {
      // Provider contract mismatch still escalates immediately.
      if (e instanceof Fault && e.status === 409) {
        await transition("MANUAL_REVIEW");
        return;
      }
      // A verification failure that persists beyond the bounded window is a review
      // outcome, never an indefinite retry: staff regain the documented recovery path.
      if (now - since >= REFUND_VERIFY_WINDOW) {
        await transition("MANUAL_REVIEW");
        return;
      }
      await store.update(r.$id, { nextActionAt: iso(now + 300000) });
      return;
    }
    if (result === "succeeded")
      await transition(partial ? "PARTIALLY_REFUNDED" : "REFUNDED", {
        completedAt: iso(now),
      });
    else if (result === "failed") await transition("MANUAL_REVIEW");
    else await store.update(r.$id, { nextActionAt: iso(now + 300000) });
  }
}
export async function runCancellationQueue({
  store,
  providers,
  env,
  now,
  acquire = async () => async () => {},
}) {
  if (env.ENABLE_REFUND_PROCESSOR !== "true" || !cancellationPolicy(env, now))
    return { processed: 0 };
  const jobs = await store.due(now);
  let processed = 0,
    errors = 0;
  for (const job of jobs) {
    let release = async () => {};
    try {
      release = await acquire(job.registrationId);
      await processCancellation({ store, providers, env, job, now });
      processed++;
    } catch (e) {
      errors++;
      try {
        const r = await store.registration(job.registrationId),
          j = await store.job(job.registrationId);
        const due =
          j &&
          ["READY", "PROCESSING", "REFUND_PENDING"].includes(j.state) &&
          r?.cancellationState === j.state;
        if (due && e instanceof Fault && e.status === 409) {
          await store.transition(
            r.$id,
            { state: "MANUAL_REVIEW" },
            audit(
              r,
              "system",
              "CANCEL_MANUAL_REVIEW" +
                (j.referenceRecoveryCount
                  ? "_R" + j.referenceRecoveryCount
                  : ""),
              "Contract no longer satisfied",
              "MANUAL_REVIEW",
              now,
            ),
          );
        } else if (due) {
          const since = Number.isFinite(Date.parse(j.startedAt))
            ? Date.parse(j.startedAt)
            : Number.isFinite(Date.parse(j.requestedAt))
              ? Date.parse(j.requestedAt)
              : now;
          if (now - since >= REFUND_VERIFY_WINDOW)
            await store.transition(
              r.$id,
              { state: "MANUAL_REVIEW" },
              audit(
                r,
                "system",
                "CANCEL_MANUAL_REVIEW" +
                  (j.referenceRecoveryCount
                    ? "_R" + j.referenceRecoveryCount
                    : ""),
                "Repeated verification failure",
                "MANUAL_REVIEW",
                now,
              ),
            );
          else
            await store.update(job.registrationId, {
              nextActionAt: iso(now + 300000),
            });
        } else
          await store.update(job.registrationId, {
            nextActionAt: iso(now + 60000),
          });
      } catch {}
    } finally {
      try {
        await release();
      } catch {}
    }
  }
  return { processed, errors };
}
