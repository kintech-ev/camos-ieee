import {
  Fault,
  demand,
  id,
  validAmount,
  blockingCancellation,
} from "../security/security.mjs";
import {
  registrationId,
  registrationPolicy,
} from "../identity/registration/registration.mjs";
import { getEvidence, evidenceVersion } from "../identity/evidence.mjs";
import { attendancePolicy } from "./attendance.mjs";
import {
  cancellationDetails,
  cancellationPolicy,
} from "../registration-payment/lifecycle.mjs";
import { authors, cats, scopes } from "./validate.mjs";

export const status = (r) => ({
  registrationId: r.$id,
  category: r.category,
  submittedAt: r.submittedAt,
  studentReview: r.studentReview,
  authorReview: r.authorReview,
  paymentApproved:
    r.paymentApproved === true && !blockingCancellation(r.cancellationState),
  cancellationState: r.cancellationState ?? null,
});

export const verify = async (r, env) => {
  demand(
    r &&
      id(r.$id) &&
      r.eventId === env.EVENT_ID &&
      id(r.ownerId) &&
      r.$id === (await registrationId(env, r.ownerId)) &&
      r.status === "SUBMITTED" &&
      cats.includes(r.category) &&
      Number.isSafeInteger(r.submittedVersion) &&
      r.submittedVersion > 0,
    503,
    "registration_storage_mismatch",
  );
  return r;
};

export async function participantFields(store, r) {
  const v = await store.revision(r);
  demand(
    v &&
      v.registrationId === r.$id &&
      v.ownerId === r.ownerId &&
      v.eventId === r.eventId &&
      v.version === r.submittedVersion &&
      v.status === "SUBMITTED",
    503,
    "registration_storage_mismatch",
  );
  try {
    const f = JSON.parse(v.fieldsJson);
    demand(
      f.category === r.category &&
        typeof f.name === "string" &&
        typeof f.institution === "string" &&
        typeof f.country === "string" &&
        typeof f.paperId === "string",
      503,
      "registration_storage_mismatch",
    );
    return {
      name: f.name,
      institution: f.institution,
      country: f.country,
      paperId: f.paperId,
    };
  } catch {
    throw new Fault(503, "registration_storage_mismatch");
  }
}

export async function payment(store, r, now) {
  const a = await store.payment(r.$id);
  if (!a) return null;
  demand(
    a.$id === r.$id &&
      a.registrationId === r.$id &&
      a.ownerId === r.ownerId &&
      validAmount(a.amountMinor) &&
      a.currency === "EUR" &&
      ["stripe", "paypal"].includes(a.provider),
    503,
    "payment_storage_mismatch",
  );
  return {
    status:
      r.cancellationState === "REFUNDED" && a.paid
        ? "refunded"
        : r.cancellationState === "PARTIALLY_REFUNDED" && a.paid
          ? "partially_refunded"
          : a.reviewRequired ||
              r.paymentApproved !== true ||
              a.amountMinor !== r.quoteMinor
            ? "review_required"
            : a.paid
              ? Number.isFinite(Date.parse(a.lastVerifiedAt)) &&
                now - Date.parse(a.lastVerifiedAt) <= 900000
                ? "paid"
                : "verification_stale"
              : a.providerRef
                ? "awaiting_payment"
                : "initializing",
    provider: a.provider,
    amountMinor: a.amountMinor,
    lastVerifiedAt: a.lastVerifiedAt ?? null,
  };
}

export async function paperMatch(store, r, f, env) {
  if (!f.paperId) return null;
  const rows = await store.paperRows(f.paperId);
  for (const row of rows)
    demand(
      row.eventId === env.EVENT_ID &&
        row.paperId === f.paperId &&
        id(row.batchId) &&
        typeof row.authorEmail === "string" &&
        typeof row.scientificStatus === "string" &&
        Number.isFinite(Date.parse(row.importedAt)),
      503,
      "paper_storage_mismatch",
    );
  if (!rows.length) return null;
  const first = rows[0],
    latest = rows.filter((x) => x.importedAt === first.importedAt);
  // Same-time competing batches are ambiguous. Truncated/contradictory import cannot approve.
  if (
    latest.length > 40 ||
    new Set(latest.map((x) => x.batchId)).size !== 1 ||
    new Set(latest.map((x) => x.scientificStatus)).size !== 1
  )
    return null;
  const matched = latest.some(
    (x) => x.authorEmail === r.contactEmail.toLowerCase(),
  );
  return {
    matched,
    scientificStatus: first.scientificStatus,
    batchId: first.batchId,
    importedAt: first.importedAt,
  };
}

export async function details(store, env, actor, now, r, s) {
  demand(scopes[s][1].includes(r.category), 404, "not_found");
  const d = status(r);
  if (s === "registration") {
    d.privacyState = r.privacyState ?? null;
    d.accountDeletionState = r.accountDeletionState ?? null;
    if (
      r.privacyState &&
      env.ENABLE_PRIVACY_REQUESTS === "true" &&
      actor.permissions.includes("privacy.review")
    ) {
      const j = await store.privacy().get(r.$id);
      d.accountDeletionRequested = j?.deleteAccountRequested === true;
    }
    d.attendanceAt = r.attendanceAt ?? null;
    d.certificateId = r.certificateId ?? null;
    d.certificateRevokedAt = r.certificateRevokedAt ?? null;
    const ap = attendancePolicy(env, now);
    d.attendanceOpen = !!ap?.checkinOpen;
    d.certificateOpen = !!ap?.certificateOpen;
  }
  if (s === "registration" || s === "papers") {
    const f = await participantFields(store, r);
    Object.assign(d, {
      name: f.name,
      institution: f.institution,
      country: f.country,
    });
    // The papers scope matches author correspondence; the registration scope
    // needs an explicit participant-contact capability (attendance roles do not).
    if (s === "papers" || actor.permissions.includes("registrations.contact"))
      d.contactEmail = r.contactEmail;
    if (s === "papers") {
      d.paperId = f.paperId;
      d.paperStatus = r.paperStatus ?? null;
      d.paperImportedAt = r.paperImportedAt ?? null;
      d.paperBatchId = r.paperBatchId ?? null;
      d.paperMatch = await paperMatch(store, r, f, env);
    }
  }
  if (s === "eligibility" && env.DOCUMENTS_ENABLED === "true") {
    const e = await getEvidence(store.evidence(), r);
    d.evidence = e
      ? { status: e.status, size: e.size, version: evidenceVersion(r) }
      : null;
    d.documentVersion = evidenceVersion(r);
    d.replacementEnabled = env.ENABLE_EVIDENCE_REPLACEMENT === "true";
  }
  if (s === "finance") {
    d.paymentIncident = r.paymentIncident === true;
    if (env.ENABLE_DISPUTE_TRACKING === "true")
      d.disputes = await store.disputes(r);
    let financial = r;
    if (authors.includes(r.category) && r.paymentApproved) {
      const match = await paperMatch(
        store,
        r,
        await participantFields(store, r),
        env,
      );
      if (
        env.ADMIN_AUTHOR_QUOTE_ALLOWED !== "true" ||
        !match?.matched ||
        match.batchId !== r.paperBatchId ||
        match.scientificStatus !== "accepted"
      )
        financial = { ...r, paymentApproved: false };
    }
    d.payment = await payment(store, financial, now);
    d.quoteMinor = r.quoteMinor ?? null;
    d.quoteExpiresAt = r.quoteExpiresAt ?? null;
    d.quoteRenewable =
      r.quoteMinor === null ||
      (r.paymentApproved === true && Date.parse(r.quoteExpiresAt) <= now);
    d.policyVersion = r.policyVersion;
    d.priceLock = r.pricePeriodId
      ? {
          periodId: r.pricePeriodId,
          baseMinor: r.lockedFeeMinor,
          discountedMinor: r.discountedFeeMinor ?? null,
          expiresAt: r.priceLockedUntil,
        }
      : null;
    if (
      r.pricePeriodId &&
      !r.discountId &&
      !r.paymentApproved &&
      r.quoteMinor == null &&
      !d.payment
    ) {
      const p = registrationPolicy(env, now);
      d.discounts = (p.catalog?.discounts ?? []).filter((x) =>
        x.categories.includes(r.category),
      );
    }
    if (r.cancellationState) {
      d.cancellation = await cancellationDetails(store.lifecycle(), r, true);
      d.cancellation.partialRefundBps =
        cancellationPolicy(env, now)?.partialRefundBps ?? null;
    }
  }
  return d;
}
