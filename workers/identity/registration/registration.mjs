// Participant registration. Append-only version rows and a submitted registration
// are private Appwrite rows. One registration per owner/event in this increment.
import {
  demand,
  id,
  validAmount,
  Fault,
  jsonBody,
  requirementsSatisfied,
  blockingCancellation,
} from "../../security/security.mjs";
import { privacyPolicy, privacyStore, requestPrivacy } from "../privacy.mjs";
import { priceLock, priceContract } from "../pricing.mjs";
import {
  cancellationPolicy,
  cancellationDetails,
  requestCancellation,
  lifecycleStore,
} from "../../registration-payment/lifecycle.mjs";
import { sendRegistrationReceipt } from "../receipt.mjs";
import {
  evidenceStatus,
  uploadEvidence,
  studentCategory,
  evidenceStore,
} from "../evidence.mjs";
import {
  keys,
  fields,
  registrationPolicy,
  publicCatalog,
  QUOTE_LEAD_MS,
  QUOTE_TTL_MS,
} from "./registration-fields.mjs";
import { domainKey } from "../../crypto/crypto.mjs";
import {
  MAX_VERSION,
  registrationId,
  registrationStore,
  revisionId,
  safeVersion,
  snapshot,
} from "./registration-store.mjs";
import { handlePaymentBridge } from "./registration-payment.mjs";
export { registrationPolicy, registrationId, registrationStore };
const output = (s, p, account, env, now) => ({
  registrationId: s.reg,
  version: s.version,
  status: s.status,
  fields: s.fields,
  contactEmail: s.final?.contactEmail ?? account.email,
  catalog: publicCatalog(p),
  requirements: {
    student: s.final?.studentReview ?? null,
    author: s.final?.authorReview ?? null,
    paperStatus: s.final?.paperStatus ?? null,
    paperImportedAt: s.final?.paperImportedAt ?? null,
  },
  document: {
    enabled:
      env.DOCUMENTS_ENABLED === "true" &&
      s.status === "SUBMITTED" &&
      studentCategory(s.fields.category),
    status: null,
  },
  receipt: {
    enabled: env.ENABLE_REGISTRATION_EMAIL === "true",
    accepted: !!(s.final?.receiptAcceptedAt && s.final?.receiptProviderId),
    ...(s.final?.receiptDeliveryStatus
      ? { delivery: s.final.receiptDeliveryStatus }
      : {}),
  },
  ...(s.final?.pricePeriodId
    ? {
        priceLock: {
          periodId: s.final.pricePeriodId,
          baseMinor: s.final.lockedFeeMinor,
          discountedMinor: s.final.discountedFeeMinor ?? null,
          expiresAt: s.final.priceLockedUntil,
        },
      }
    : {}),
  payment: {
    bridgeEnabled:
      env.ENABLE_PAYMENT_BRIDGE === "true" && !!env.PAYMENTS?.fetch,
    approved:
      s.final?.paymentApproved === true && requirementsSatisfied(s.final),
    checkoutAvailable:
      s.final?.paymentApproved === true &&
      requirementsSatisfied(s.final) &&
      s.final?.quoteCurrency === "EUR" &&
      priceContract(s.final) &&
      validAmount(s.final?.quoteMinor) &&
      s.final?.policyVersion === p.catalog?.version &&
      Date.parse(s.final?.quoteExpiresAt) > now + QUOTE_LEAD_MS &&
      env.ENABLE_PAYMENT_BRIDGE === "true" &&
      !!env.PAYMENTS?.fetch,
    amountMinor:
      s.final?.paymentApproved === true && requirementsSatisfied(s.final)
        ? s.final.quoteMinor
        : null,
    currency: "EUR",
    expiresAt: s.final?.quoteExpiresAt ?? null,
  },
});
export async function handleRegistration(
  req,
  env,
  account,
  session,
  identity,
  now,
  storeFactory = registrationStore,
  evidenceStoreFactory = evidenceStore,
) {
  const p = registrationPolicy(env, now);
  demand(p.enabled, 503, "registration_disabled");
  demand(
    id(account.$id) &&
      typeof account.email === "string" &&
      account.emailVerification === true,
    403,
    "verified_account_required",
  );
  const reg = await registrationId(env, account.$id),
    store = storeFactory(env),
    path = new URL(req.url).pathname;
  let s = await snapshot(store, reg, account.$id, env);
  if (path === "/api/registration" && req.method === "GET") {
    const result = output(s, p, account, env, now);
    if (s.final) {
      const pp = privacyPolicy(env);
      if (pp || s.final.privacyState)
        result.privacy = {
          available: !!pp && !s.final.privacyState,
          state: s.final.privacyState ?? null,
          accountDeletionAvailable:
            !!pp?.allowAccountDeletion &&
            env.ENABLE_ACCOUNT_DELETION === "true",
          accountDeletionState: s.final.accountDeletionState ?? null,
        };
      if (
        s.final.certificateId &&
        !s.final.certificateRevokedAt &&
        !blockingCancellation(s.final.cancellationState)
      )
        result.certificate = {
          code: s.final.certificateId,
          name: s.fields.name,
          issuedAt: s.final.certificateIssuedAt,
          issuer: s.final.certificateIssuer,
        };
      const cp = cancellationPolicy(env, now);
      if (cp || s.final.cancellationState)
        result.cancellation = {
          available:
            !!cp?.open &&
            !blockingCancellation(s.final.cancellationState) &&
            !s.final.attendanceAt,
          state: s.final.cancellationState ?? null,
        };
      if (s.final.cancellationState)
        result.cancellation.details = await cancellationDetails(
          lifecycleStore(env, env.REGISTRATION_ROW_KEY),
          s.final,
        );
    }
    result.document = await evidenceStatus(env, s.final, evidenceStoreFactory);
    return result;
  }
  if (path === "/api/registration/privacy") {
    demand(
      req.method === "POST" && s.final,
      409,
      "privacy_request_unavailable",
    );
    return requestPrivacy(
      privacyStore(env, env.REGISTRATION_ROW_KEY),
      s.final,
      await jsonBody(req, 1024),
      env,
      now,
    );
  }
  if (path === "/api/registration/reprice") {
    demand(
      req.method === "POST" &&
        s.final &&
        !blockingCancellation(s.final.cancellationState) &&
        p.open &&
        p.catalog.periodId &&
        s.final.pricePeriodId,
      409,
      "repricing_unavailable",
    );
    const b = await jsonBody(req, 1024),
      r = s.final;
    demand(
      keys(b, ["periodId", "policyVersion", "accepted"]) &&
        b.accepted === true &&
        b.periodId === p.catalog.periodId &&
        b.policyVersion === p.catalog.version,
      409,
      "policy_changed",
    );
    demand(
      Date.parse(r.priceLockedUntil) <= now &&
        (!r.quoteMinor || r.paymentApproved === true) &&
        !(await store.payment(reg)),
      409,
      "repricing_unavailable",
    );
    const lock = priceLock(p.catalog, r.category, now);
    const auto =
      p.catalog.autoQuoteCategories.includes(r.category) &&
      requirementsSatisfied(r);
    const end = Math.min(now + QUOTE_TTL_MS, Date.parse(lock.priceLockedUntil));
    const patch = {
      ...lock,
      policyVersion: p.catalog.version,
      paymentApproved: auto && end > now + QUOTE_LEAD_MS,
      quoteMinor: auto ? lock.lockedFeeMinor : null,
      quoteExpiresAt: auto ? new Date(end).toISOString() : null,
    };
    await store.reprice(
      reg,
      patch,
      await domainKey("reprice-v1", reg, r.priceLockedUntil),
      {
        eventId: env.EVENT_ID,
        actorId: account.$id,
        action: "PRICE_REACCEPTED",
        registrationId: reg,
        reason: "Participant accepted current catalog",
        result: p.catalog.periodId,
        occurredAt: new Date(now).toISOString(),
      },
    );
    return { updated: true };
  }
  if (path === "/api/registration/cancel") {
    demand(req.method === "POST" && s.final, 409, "cancellation_unavailable");
    return requestCancellation(
      lifecycleStore(env, env.REGISTRATION_ROW_KEY),
      s.final,
      await jsonBody(req, 2048),
      env,
      now,
    );
  }
  if (path === "/api/registration/evidence") {
    demand(s.status === "SUBMITTED" && s.final, 409, "document_not_allowed");
    return uploadEvidence(req, env, s.final, now, evidenceStoreFactory);
  }
  if (
    path === "/api/registration/save" ||
    path === "/api/registration/submit"
  ) {
    demand(req.method === "POST", 405, "method_not_allowed");
    const submit = path.endsWith("/submit"),
      b = await jsonBody(req, 8192);
    demand(
      keys(
        b,
        submit
          ? p.periods
            ? ["version", "policyVersion", "accepted", "periodId"]
            : ["version", "policyVersion", "accepted"]
          : ["version", "fields"],
      ) && safeVersion(b.version),
      400,
      "invalid_registration_request",
    );
    if (
      submit &&
      s.status === "SUBMITTED" &&
      b.version === s.version - 1 &&
      b.accepted === true &&
      b.policyVersion === s.final.policyVersion
    )
      return output(s, p, account, env, now);
    demand(
      s.status === "DRAFT" &&
        s.version === b.version &&
        s.version < MAX_VERSION,
      409,
      "registration_changed",
    );
    const next = s.version + 1,
      stamp = new Date(now).toISOString(),
      f = fields(submit ? s.fields : b.fields, submit);
    const data = {
      registrationId: reg,
      ownerId: account.$id,
      eventId: env.EVENT_ID,
      version: next,
      status: submit ? "SUBMITTED" : "DRAFT",
      fieldsJson: JSON.stringify(f),
      savedAt: stamp,
    };
    const row = await revisionId(reg, next);
    if (!submit) {
      await store.append(row, data);
      return output({ ...s, version: next, fields: f }, p, account, env, now);
    }
    demand(
      p.open &&
        b.accepted === true &&
        b.policyVersion === p.catalog.version &&
        (!p.catalog.periodId || b.periodId === p.catalog.periodId) &&
        s.version > 0,
      409,
      "submission_closed_or_policy_changed",
    );
    const auto = p.catalog.autoQuoteCategories.includes(f.category);
    const lock = priceLock(p.catalog, f.category, now);
    const expires = auto
      ? new Date(
          Math.min(
            now + QUOTE_TTL_MS,
            Date.parse(lock.priceLockedUntil ?? p.catalog.closeAt),
          ),
        ).toISOString()
      : null;
    const record = {
      ...lock,
      ownerId: account.$id,
      eventId: env.EVENT_ID,
      status: "SUBMITTED",
      submittedVersion: next,
      submittedAt: stamp,
      contactEmail: account.email,
      category: f.category,
      paymentApproved: auto && Date.parse(expires) > now + 1860000,
      quoteCurrency: "EUR",
      quoteMinor: auto ? p.catalog.fees[f.category] : null,
      policyVersion: p.catalog.version,
      quoteExpiresAt: expires,
      receiptAcceptedAt: null,
      receiptProviderId: null,
      ...(env.ENABLE_RECEIPT_QUEUE === "true" &&
      env.ENABLE_REGISTRATION_EMAIL === "true"
        ? { nextReceiptAt: stamp, receiptDeliveryStatus: "queued" }
        : {}),
      paperId: f.paperId || null,
      paperStatus: null,
      paperBatchId: null,
      paperImportedAt: null,
      studentReview: ["full-student-author", "student-non-author"].includes(
        f.category,
      )
        ? "PENDING"
        : "NOT_REQUIRED",
      authorReview: ["full-author", "full-student-author"].includes(f.category)
        ? "PENDING"
        : "NOT_REQUIRED",
    };
    await store.submit(row, data, reg, record);
    return output(
      { reg, version: next, status: "SUBMITTED", fields: f, final: record },
      p,
      account,
      env,
      now,
    );
  }
  if (path === "/api/registration/receipt") {
    demand(
      req.method === "POST" &&
        s.status === "SUBMITTED" &&
        !blockingCancellation(s.final.cancellationState) &&
        !["ERASING", "COMPLETED"].includes(s.final.privacyState),
      409,
      "receipt_not_authorized",
    );
    const b = await jsonBody(req, 1024);
    demand(keys(b, []), 400, "invalid_registration_request");
    return sendRegistrationReceipt({
      env,
      record: s.final,
      registrationId: reg,
      account,
      now,
      store,
    });
  }
  const pay = path.match(
    /^\/api\/registration\/payment(?:\/(create|capture|refresh|recover|history))?$/,
  );
  if (pay)
    return handlePaymentBridge({
      req,
      env,
      s,
      p,
      account,
      session,
      identity,
      reg,
      now,
      output,
      op: pay[1],
    });
  throw new Fault(404, "not_found");
}
