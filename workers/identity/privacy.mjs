// Request/approval and conservative automated redaction of eligible registration data.
// Not a general account-deletion API: external provider, financial, scientific,
// authentication and audit records have independent retention obligations.
import { demand, id, Fault } from "../registration-payment/security.mjs";
import { privateDb, equal, order, limit } from "../admin/db.mjs";
import { domainKey } from "./crypto.mjs";
import { iso } from "./util.mjs";
const key = (r, action) => domainKey("privacy-v1", r, action);
const action = (r, actor, name, result, now) => ({
  eventId: r.eventId,
  actorId: actor,
  action: name,
  registrationId: r.$id,
  reason: "Restricted registration data redaction workflow",
  result,
  occurredAt: iso(now),
});
export function privacyPolicy(env) {
  if (env.ENABLE_PRIVACY_REQUESTS !== "true") return null;
  let p;
  try {
    p = JSON.parse(env.PRIVACY_POLICY_JSON);
  } catch {
    throw new Fault(503, "invalid_privacy_policy");
  }
  demand(
    p &&
      (Object.keys(p).length === 2 ||
        (Object.keys(p).length === 3 &&
          typeof p.allowAccountDeletion === "boolean")) &&
      id(p.version) &&
      Number.isFinite(Date.parse(p.redactionNotBefore)) &&
      iso(Date.parse(p.redactionNotBefore)) === p.redactionNotBefore,
    503,
    "invalid_privacy_policy",
  );
  return p;
}
export function privacyStore(env, secret, fetcher = fetch) {
  const db = privateDb(env, secret, fetcher),
    t = {
      j: env.PRIVACY_TABLE_ID,
      r: env.REGISTRATION_TABLE_ID,
      v: env.REGISTRATION_REVISION_TABLE_ID,
      a: env.ADMIN_AUDIT_TABLE_ID,
      p: env.PAYMENT_TABLE_ID,
    };
  demand(
    Object.values(t).every(id) && new Set(Object.values(t)).size === 5,
    503,
    "privacy_config_required",
  );
  return {
    get: (k) => db.get(t.j, k),
    registration: (k) => db.get(t.r, k),
    payment: (k) => db.get(t.p, k),
    async request(r, data, a) {
      await db.transaction(async (tx) => {
        await db.create(t.j, r, data, tx);
        await db.create(t.a, await key(r, a.action), a, tx);
        await db.patch(t.r, r, { privacyState: data.state }, tx);
      });
    },
    async transition(r, patch, a, regPatch = {}) {
      await db.transaction(async (tx) => {
        await db.create(t.a, await key(r, a.action), a, tx);
        await db.patch(t.j, r, patch, tx);
        await db.patch(t.r, r, { ...regPatch, privacyState: patch.state }, tx);
      });
    },
    due: (now) =>
      db.list(
        t.j,
        [
          equal("eventId", env.EVENT_ID),
          { method: "equal", column: "state", values: ["READY", "ERASING"] },
          { method: "lessThanEqual", column: "notBefore", values: [iso(now)] },
          order("notBefore"),
          limit(1),
        ],
        1,
      ),
    revisions: (r, after) =>
      db.list(
        t.v,
        [
          equal("registrationId", r.$id),
          { method: "greaterThan", column: "version", values: [after] },
          order("version"),
          limit(10),
        ],
        10,
      ),
    async redact(r, rows, through, fieldsJson) {
      await db.transaction(async (tx) => {
        for (const v of rows) await db.patch(t.v, v.$id, { fieldsJson }, tx);
        await db.patch(t.j, r, { redactedThrough: through }, tx);
      });
    },
  };
}
const bound = (j, r) =>
  j &&
  j.$id === r.$id &&
  j.registrationId === r.$id &&
  j.ownerId === r.ownerId &&
  j.eventId === r.eventId &&
  j.state === r.privacyState;
const eligible = async (store, r) =>
  r.cancellationState === "CANCELLED_UNPAID" &&
  !r.attendanceAt &&
  !r.certificateId &&
  !r.paymentRecoveryCount &&
  !r.paymentIncident &&
  ["full-regular", "online"].includes(r.category) &&
  !(await store.payment(r.$id));
export async function requestPrivacy(store, r, body, env, now) {
  const p = privacyPolicy(env);
  demand(
    p &&
      r.eventId === env.EVENT_ID &&
      r.status === "SUBMITTED" &&
      !r.privacyState &&
      (Object.keys(body).length === 1 ||
        (Object.keys(body).length === 2 &&
          body.deleteAccount === true &&
          env.ENABLE_ACCOUNT_DELETION === "true" &&
          p.allowAccountDeletion === true)) &&
      body.confirm === true,
    409,
    "privacy_request_unavailable",
  );
  await store.request(
    r.$id,
    {
      registrationId: r.$id,
      ownerId: r.ownerId,
      eventId: r.eventId,
      state: "REQUESTED",
      policyVersion: p.version,
      requestedAt: iso(now),
      notBefore: p.redactionNotBefore,
      redactedThrough: 0,
      ...(body.deleteAccount === true ? { deleteAccountRequested: true } : {}),
    },
    action(
      r,
      r.ownerId,
      "PRIVACY_REQUESTED",
      body.deleteAccount === true ? "ACCOUNT_DELETION_REQUESTED" : "REQUESTED",
      now,
    ),
  );
  return { state: "REQUESTED" };
}
export async function decidePrivacy(store, r, body, actor, op, env, now) {
  demand(
    typeof body.reason === "string" &&
      body.reason.trim().length >= 5 &&
      body.reason.length <= 500 &&
      !/[\u0000-\u001f\u007f]/.test(body.reason),
    400,
    "reason_required",
  );
  const p = privacyPolicy(env),
    j = await store.get(r.$id);
  demand(
    p &&
      bound(j, r) &&
      j.policyVersion === p.version &&
      r.eventId === env.EVENT_ID,
    409,
    "privacy_request_unavailable",
  );
  if (op === "review-privacy") {
    demand(
      Object.keys(body).length === 2 &&
        ["approve", "manual"].includes(body.decision) &&
        j.state === "REQUESTED",
      409,
      "privacy_request_unavailable",
    );
    const state = body.decision === "approve" ? "APPROVED" : "MANUAL_REVIEW";
    if (state === "APPROVED")
      demand(await eligible(store, r), 409, "privacy_manual_review_required");
    await store.transition(
      r.$id,
      { state, approvedBy: actor.id },
      {
        ...action(r, actor.id, "PRIVACY_REVIEW", state, now),
        reason: body.reason.trim(),
      },
    );
    return { state };
  }
  demand(
    op === "authorize-privacy" &&
      Object.keys(body).length === 1 &&
      j.state === "APPROVED" &&
      j.approvedBy !== actor.id &&
      id(j.approvedBy) &&
      (await eligible(store, r)),
    409,
    "independent_authorizer_required",
  );
  await store.transition(
    r.$id,
    { state: "READY", authorizedBy: actor.id },
    {
      ...action(r, actor.id, "PRIVACY_AUTHORIZED", "READY", now),
      reason: body.reason.trim(),
    },
  );
  return { state: "READY" };
}
export async function processPrivacy(store, job, env, now) {
  const p = privacyPolicy(env),
    r = await store.registration(job.registrationId),
    j = r && (await store.get(r.$id));
  demand(
    p &&
      r &&
      bound(j, r) &&
      j.policyVersion === p.version &&
      j.eventId === env.EVENT_ID &&
      ["READY", "ERASING"].includes(j.state) &&
      id(j.approvedBy) &&
      id(j.authorizedBy) &&
      j.approvedBy !== j.authorizedBy &&
      now >= Date.parse(j.notBefore) &&
      now >= Date.parse(p.redactionNotBefore) &&
      (await eligible(store, r)),
    409,
    "privacy_manual_review_required",
  );
  if (j.state === "READY") {
    await store.transition(
      r.$id,
      { state: "ERASING" },
      action(r, "system", "PRIVACY_STARTED", "ERASING", now),
      { nextReceiptAt: null, nextDeliveryCheckAt: null },
    );
  }
  const rows = await store.revisions(r, j.redactedThrough);
  let last = j.redactedThrough;
  for (const v of rows) {
    demand(
      id(v.$id) &&
        v.registrationId === r.$id &&
        v.ownerId === r.ownerId &&
        v.eventId === r.eventId &&
        Number.isSafeInteger(v.version) &&
        v.version === last + 1 &&
        v.version <= r.submittedVersion,
      409,
      "privacy_revision_mismatch",
    );
    last = v.version;
  }
  demand(
    rows.length || last === r.submittedVersion,
    409,
    "privacy_revision_mismatch",
  );
  if (rows.length) {
    const blank = {
      category: r.category,
      name: "Redacted",
      institution: "",
      country: "Redacted",
      paperId: "",
      payerType: "self",
      payerName: "",
      payerEmail: "",
      payerCountry: "",
    };
    await store.redact(r.$id, rows, last, JSON.stringify(blank));
  }
  if (last === r.submittedVersion) {
    await store.transition(
      r.$id,
      {
        state: "COMPLETED",
        completedAt: iso(now),
        ...(j.deleteAccountRequested === true
          ? {
              accountDeletionState: "REQUESTED",
              accountDeletionAfter: iso(now),
            }
          : {}),
      },
      action(r, "system", "PRIVACY_REDACTED", "COMPLETED", now),
      {
        contactEmail: "redacted@example.invalid",
        receiptProviderId: null,
        receiptAcceptedAt: null,
        nextReceiptAt: null,
        nextDeliveryCheckAt: null,
        receiptDeliveryStatus: null,
        paymentApproved: false,
        ...(j.deleteAccountRequested === true
          ? { accountDeletionState: "REQUESTED" }
          : {}),
      },
    );
  }
}
export async function runPrivacyQueue(store, env, now) {
  if (env.ENABLE_PRIVACY_PROCESSOR !== "true" || !privacyPolicy(env))
    return { processed: 0 };
  let processed = 0,
    errors = 0;
  for (const j of await store.due(now)) {
    try {
      await processPrivacy(store, j, env, now);
      processed++;
    } catch (e) {
      errors++;
      if (e instanceof Fault && e.status === 409)
        try {
          const r = await store.registration(j.registrationId),
            current = await store.get(j.registrationId);
          if (
            r &&
            bound(current, r) &&
            ["READY", "ERASING"].includes(current.state)
          )
            await store.transition(
              r.$id,
              { state: "MANUAL_REVIEW" },
              action(
                r,
                "system",
                "PRIVACY_MANUAL_REVIEW",
                "MANUAL_REVIEW",
                now,
              ),
            );
        } catch {}
    }
  }
  return { processed, errors };
}
