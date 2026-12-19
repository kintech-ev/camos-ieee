// Transactional status outbox, fixed templates only; no arbitrary recipients or content.
import { privateDb, equal, order, limit } from "../persistence/db.mjs";
import {
  demand,
  id,
  providerId,
  validAmount,
  requirementsSatisfied,
  outbound,
  blockingCancellation,
} from "../security/security.mjs";
import { domainKey } from "../crypto/crypto.mjs";
import { iso, address, userReader } from "./util.mjs";
const kinds = [
  "payment_verified",
  "cancellation",
  "student_review",
  "author_review",
];
const keyFor = (reg, kind, version) =>
  domainKey("status-notice-v1", reg, kind, version);
export async function queueStatusNotice(
  db,
  env,
  r,
  kind,
  expected,
  version,
  now,
  tx,
) {
  if (env.ENABLE_STATUS_NOTICES !== "true") return;
  demand(
    id(env.STATUS_NOTICE_TABLE_ID) &&
      r &&
      id(r.$id) &&
      id(r.ownerId) &&
      r.eventId === env.EVENT_ID &&
      kinds.includes(kind) &&
      typeof expected === "string" &&
      expected.length <= 128 &&
      typeof version === "string" &&
      version.length <= 128,
    503,
    "notice_config_required",
  );
  const key = await keyFor(r.$id, kind, version),
    existing = await db.get(env.STATUS_NOTICE_TABLE_ID, key);
  if (existing) {
    demand(
      existing.registrationId === r.$id &&
        existing.ownerId === r.ownerId &&
        existing.eventId === r.eventId &&
        existing.kind === kind &&
        existing.expected === expected &&
        existing.version === version,
      409,
      "notice_storage_mismatch",
    );
    return;
  }
  await db.create(
    env.STATUS_NOTICE_TABLE_ID,
    key,
    {
      registrationId: r.$id,
      ownerId: r.ownerId,
      eventId: r.eventId,
      kind,
      expected,
      version,
      state: "PENDING",
      createdAt: iso(now),
      nextAt: iso(now),
    },
    tx,
  );
}
export function statusNoticeStore(env, fetcher = fetch) {
  const db = privateDb(env, env.REGISTRATION_ROW_KEY, fetcher),
    t = env.STATUS_NOTICE_TABLE_ID;
  demand(
    id(t) &&
      id(env.REGISTRATION_TABLE_ID) &&
      id(env.PAYMENT_TABLE_ID) &&
      new Set([t, env.REGISTRATION_TABLE_ID, env.PAYMENT_TABLE_ID]).size ===
        3 &&
      env.NOTIFICATION_USER_READ_KEY,
    503,
    "notice_config_required",
  );
  return {
    due: (now) =>
      db.list(
        t,
        [
          equal("eventId", env.EVENT_ID),
          equal("state", "PENDING"),
          { method: "lessThanEqual", column: "nextAt", values: [iso(now)] },
          order("nextAt"),
          limit(3),
        ],
        3,
      ),
    registration: (k) => db.get(env.REGISTRATION_TABLE_ID, k),
    payment: (k) => db.get(env.PAYMENT_TABLE_ID, k),
    patch: (k, p) => db.patch(t, k, p),
    user: userReader(
      env,
      env.NOTIFICATION_USER_READ_KEY,
      fetcher,
      "invalid_owner",
    ),
  };
}
export async function noticeContent(store, j, r, now) {
  if (j.kind === "payment_verified") {
    const a = await store.payment(r.$id);
    if (
      !a ||
      a.$id !== r.$id ||
      a.registrationId !== r.$id ||
      a.ownerId !== r.ownerId ||
      a.paymentRef !== j.expected ||
      !providerId(a.paymentRef) ||
      a.paid !== true ||
      a.reviewRequired ||
      blockingCancellation(r.cancellationState) ||
      r.paymentIncident ||
      r.paymentApproved !== true ||
      !requirementsSatisfied(r) ||
      a.amountMinor !== r.quoteMinor ||
      a.policyVersion !== r.policyVersion ||
      a.quoteExpiresAt !== r.quoteExpiresAt ||
      !validAmount(a.amountMinor) ||
      a.currency !== "EUR" ||
      !Number.isFinite(Date.parse(a.lastVerifiedAt)) ||
      Date.parse(a.lastVerifiedAt) > now
    )
      return null;
    // Stale provider evidence is not presented as a current verified payment.
    if (now - Date.parse(a.lastVerifiedAt) > 900000) return { wait: true };
    return {
      subject: "CAMoS 2027 — payment verified",
      text:
        "A payment of EUR " +
        (a.amountMinor / 100).toFixed(2) +
        " was verified for your conference registration. This is a payment acknowledgement, not a tax invoice or attendance certificate.",
    };
  }
  if (j.kind === "cancellation") {
    if (
      r.cancellationState !== j.expected ||
      ![
        "REFUNDED",
        "PARTIALLY_REFUNDED",
        "CANCELLED_UNPAID",
        "DECLINED",
      ].includes(j.expected)
    )
      return null;
    return {
      subject: "CAMoS 2027 — cancellation update",
      text: "The status of your cancellation request has changed. Sign in to review the current decision and financial status.",
    };
  }
  if (blockingCancellation(r.cancellationState)) return null;
  if (
    j.kind === "student_review" &&
    j.expected === r.studentReview + ":" + (r.documentVersion ?? 1)
  )
    return {
      subject: "CAMoS 2027 — registration update",
      text: "A student eligibility update is available. Sign in to review the current requirements.",
    };
  if (
    j.kind === "author_review" &&
    j.expected === r.authorReview + ":" + (r.paperBatchId ?? "none")
  )
    return {
      subject: "CAMoS 2027 — registration update",
      text: "An author correspondence update is available. Sign in to review the current requirements. Scientific decisions remain in EasyChair.",
    };
  return null;
}
export async function drainStatusNotices({ env, store, now, fetcher = fetch }) {
  if (env.ENABLE_STATUS_NOTICES !== "true") return { sent: 0, errors: 0 };
  demand(
    env.RESEND_API_KEY?.length >= 16 && address(env.RESEND_FROM_EMAIL),
    503,
    "notice_config_required",
  );
  let sent = 0,
    errors = 0;
  for (const j of await store.due(now)) {
    if (
      j.eventId !== env.EVENT_ID ||
      !id(j.registrationId) ||
      !id(j.ownerId) ||
      !kinds.includes(j.kind) ||
      typeof j.version !== "string" ||
      j.$id !== (await keyFor(j.registrationId, j.kind, j.version)) ||
      j.state !== "PENDING"
    )
      continue;
    try {
      const age = now - Date.parse(j.createdAt);
      if (!Number.isFinite(age) || age < 0 || age >= 12 * 3600000) {
        await store.patch(j.$id, { state: "EXPIRED", nextAt: null });
        continue;
      }
      const r = await store.registration(j.registrationId);
      if (
        !r ||
        r.$id !== j.registrationId ||
        r.eventId !== j.eventId ||
        r.ownerId !== j.ownerId ||
        r.status !== "SUBMITTED" ||
        ["ERASING", "COMPLETED"].includes(r.privacyState)
      ) {
        await store.patch(j.$id, { state: "SUPPRESSED", nextAt: null });
        continue;
      }
      const message = await noticeContent(store, j, r, now);
      if (!message) {
        await store.patch(j.$id, { state: "SUPPRESSED", nextAt: null });
        continue;
      }
      if (message.wait) {
        await store.patch(j.$id, { nextAt: iso(now + 300000) });
        continue;
      }
      const u = await store.user(r.ownerId);
      if (
        !u ||
        u.$id !== r.ownerId ||
        u.status !== true ||
        u.emailVerification !== true ||
        !address(u.email) ||
        !address(r.contactEmail) ||
        u.email.toLowerCase() !== r.contactEmail.toLowerCase()
      ) {
        await store.patch(j.$id, { state: "SUPPRESSED", nextAt: null });
        continue;
      }
      const res = await outbound(
        fetcher,
        "https://api.resend.com/emails",
        {
          method: "POST",
          headers: {
            Authorization: "Bearer " + env.RESEND_API_KEY,
            "Content-Type": "application/json",
            "Idempotency-Key": "camos-status-notice-v1/" + j.$id,
          },
          body: JSON.stringify({
            from: "CAMoS 2027 <" + env.RESEND_FROM_EMAIL + ">",
            to: [r.contactEmail],
            subject: message.subject,
            text:
              message.text +
              "\n\nReference: " +
              r.$id +
              "\n\nSign in to the participant portal to review your registration.",
          }),
        },
        8192,
      );
      demand(
        res.ok &&
          typeof res.body.id === "string" &&
          /^[A-Za-z0-9-]{1,128}$/.test(res.body.id),
        503,
        "notice_delivery_unavailable",
      );
      await store.patch(j.$id, {
        state: "ACCEPTED",
        acceptedAt: iso(now),
        providerId: res.body.id,
        nextAt: null,
      });
      sent++;
    } catch {
      errors++;
      try {
        await store.patch(j.$id, { nextAt: iso(now + 300000) });
      } catch {}
    }
  }
  return { sent, errors };
}
