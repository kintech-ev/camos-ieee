// Participant registration. Append-only version rows and a submitted registration
// are private Appwrite rows. One registration per owner/event in this increment.
import {
  demand,
  id,
  validAmount,
  fixedUrl,
  outbound,
  Fault,
  jsonBody,
  checkoutUrl,
  requirementsSatisfied,
  blockingCancellation,
} from "../registration-payment/security.mjs";
import { privacyPolicy, privacyStore, requestPrivacy } from "./privacy.mjs";
import { periodPolicy, priceLock, priceContract } from "./pricing.mjs";
import { privateDb } from "../admin/db.mjs";
import { hexDigest } from "./crypto.mjs";
import {
  cancellationPolicy,
  cancellationDetails,
  requestCancellation,
  lifecycleStore,
} from "../registration-payment/lifecycle.mjs";
import { sendRegistrationReceipt } from "./receipt.mjs";
import {
  evidenceStatus,
  uploadEvidence,
  studentCategory,
  evidenceStore,
} from "./evidence.mjs";
const CATEGORIES = Object.freeze([
  "full-author",
  "full-student-author",
  "full-regular",
  "student-non-author",
  "online",
]);
const labels = [
  "Full author",
  "Full student author",
  "Full regular",
  "Student (non-author)",
  "Online participation",
];
const keys = (object, expected) =>
  object &&
  typeof object === "object" &&
  !Array.isArray(object) &&
  Object.keys(object).length === expected.length &&
  expected.every((k) => Object.hasOwn(object, k));
const text = (v, max, required = false) => {
  demand(
    typeof v === "string" &&
      v.length <= max &&
      !/[\u0000-\u001f\u007f]/.test(v),
    400,
    "invalid_registration_fields",
  );
  const s = v.trim();
  demand(!required || s, 400, "required_registration_fields");
  return s;
};
const email = (v) => {
  const s = text(v, 254, true);
  demand(
    /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(s),
    400,
    "invalid_billing_email",
  );
  return s;
};
const fieldKeys = [
  "category",
  "name",
  "institution",
  "country",
  "paperId",
  "payerType",
  "payerName",
  "payerEmail",
  "payerCountry",
];
function fields(v, complete = false) {
  demand(keys(v, fieldKeys), 400, "invalid_registration_fields");
  const category = text(v.category, 32);
  demand(!category || CATEGORIES.includes(category), 400, "invalid_category");
  demand(!complete || category, 400, "invalid_category");
  const paperId = text(v.paperId, 64);
  const author = ["full-author", "full-student-author"].includes(category);
  demand(author || !paperId, 400, "unexpected_paper_reference");
  demand(
    !paperId || /^[A-Za-z0-9._-]+$/.test(paperId),
    400,
    "invalid_paper_reference",
  );
  const payerType = text(v.payerType, 16);
  demand(
    ["", "self", "institution", "individual"].includes(payerType) &&
      (!complete || payerType),
    400,
    "invalid_payer_type",
  );
  const payerName = text(v.payerName, 180),
    payerEmail = text(v.payerEmail, 254),
    payerCountry = text(v.payerCountry, 100);
  demand(
    payerType !== "self" || (!payerName && !payerEmail && !payerCountry),
    400,
    "unexpected_payer_fields",
  );
  if (complete && payerType !== "self") {
    text(payerName, 180, true);
    email(payerEmail);
    text(payerCountry, 100, true);
  } else if (payerEmail) email(payerEmail);
  return {
    category,
    name: text(v.name, 128, complete),
    institution: text(v.institution, 180),
    country: text(v.country, 100, complete),
    paperId,
    payerType,
    payerName,
    payerEmail,
    payerCountry,
  };
}
export function registrationPolicy(env, now) {
  demand(id(env.EVENT_ID), 503, "registration_config_required");
  const enabled = env.REGISTRATION_ENABLED === "true";
  let catalog = null;
  if (env.REGISTRATION_CATALOG_JSON) {
    try {
      catalog = JSON.parse(env.REGISTRATION_CATALOG_JSON);
    } catch {
      throw new Fault(503, "invalid_catalog");
    }
    if (Array.isArray(catalog?.periods))
      return periodPolicy(catalog, env, now, enabled);
    demand(
      keys(catalog, [
        "eventId",
        "version",
        "currency",
        "openAt",
        "closeAt",
        "policyUrl",
        "fees",
        "autoQuoteCategories",
      ]) &&
        catalog.eventId === env.EVENT_ID &&
        id(catalog.version) &&
        catalog.currency === "EUR",
      503,
      "invalid_catalog",
    );
    const open = Date.parse(catalog.openAt),
      close = Date.parse(catalog.closeAt);
    demand(
      Number.isFinite(open) &&
        Number.isFinite(close) &&
        open < close &&
        catalog.openAt === new Date(open).toISOString() &&
        catalog.closeAt === new Date(close).toISOString(),
      503,
      "invalid_catalog",
    );
    fixedUrl(catalog.policyUrl);
    demand(
      keys(catalog.fees, CATEGORIES) &&
        CATEGORIES.every((c) => validAmount(catalog.fees[c])) &&
        Array.isArray(catalog.autoQuoteCategories) &&
        new Set(catalog.autoQuoteCategories).size ===
          catalog.autoQuoteCategories.length &&
        catalog.autoQuoteCategories.every((c) =>
          ["full-regular", "online"].includes(c),
        ),
      503,
      "invalid_catalog",
    );
  }
  const open = !!(
    enabled &&
    env.REGISTRATION_SUBMISSION_ENABLED === "true" &&
    catalog &&
    now >= Date.parse(catalog.openAt) &&
    now < Date.parse(catalog.closeAt)
  );
  return { enabled, open, catalog };
}
const hash = async (...v) => (await hexDigest(JSON.stringify(v))).slice(0, 32);
export const registrationId = (env, owner) =>
  hash("registration-v1", env.APPWRITE_PROJECT_ID, env.EVENT_ID, owner);
const revisionId = (reg, version) => hash("revision-v1", reg, version);
const emptyFields = () => Object.fromEntries(fieldKeys.map((k) => [k, ""]));
const publicCatalog = (p) => ({
  enabled: p.enabled,
  submissionOpen: p.open,
  policyVersion: p.catalog?.version ?? null,
  policyUrl: p.catalog?.policyUrl ?? null,
  ...(p.periods
    ? { periodId: p.catalog?.periodId ?? null, periods: p.periods }
    : {}),
  currency: "EUR",
  categories: CATEGORIES.map((key, i) => ({
    key,
    label: labels[i],
    feeMinor: p.catalog?.fees[key] ?? null,
    student: ["full-student-author", "student-non-author"].includes(key),
    author: ["full-author", "full-student-author"].includes(key),
  })),
});
export function registrationStore(env, fetcher = fetch) {
  const endpoint = fixedUrl(env.APPWRITE_ENDPOINT);
  demand(
    endpoint.pathname.replace(/\/$/, "") === "/v1" &&
      id(env.APPWRITE_PROJECT_ID) &&
      id(env.APPWRITE_DATABASE_ID) &&
      id(env.REGISTRATION_TABLE_ID) &&
      id(env.REGISTRATION_REVISION_TABLE_ID) &&
      env.REGISTRATION_ROW_KEY,
    503,
    "registration_config_required",
  );
  demand(
    env.REGISTRATION_TABLE_ID !== env.REGISTRATION_REVISION_TABLE_ID,
    503,
    "registration_config_required",
  );
  const base = endpoint.href.replace(/\/$/, "") + "/tablesdb";
  const call = (path, method = "GET", data) =>
    outbound(fetcher, base + path, {
      method,
      headers: {
        "X-Appwrite-Project": env.APPWRITE_PROJECT_ID,
        "X-Appwrite-Key": env.REGISTRATION_ROW_KEY,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      ...(data === undefined ? {} : { body: JSON.stringify(data) }),
    });
  const root = (table) =>
    "/" + env.APPWRITE_DATABASE_ID + "/tables/" + table + "/rows";
  const revRoot = root(env.REGISTRATION_REVISION_TABLE_ID),
    regRoot = root(env.REGISTRATION_TABLE_ID);
  const check = (r) => {
    if (r.status === 409) throw new Fault(409, "registration_changed");
    demand(r.ok, 503, "registration_storage_unavailable");
    return r.body;
  };
  const get = async (path) => {
    const r = await call(path);
    if (r.status === 404) return null;
    return check(r);
  };
  return {
    async latest(reg) {
      const qs = new URLSearchParams();
      for (const q of [
        { method: "equal", column: "registrationId", values: [reg] },
        { method: "orderDesc", column: "version" },
        { method: "limit", values: [1] },
      ])
        qs.append("queries[]", JSON.stringify(q));
      const x = check(await call(revRoot + "?" + qs));
      demand(
        Array.isArray(x.rows) && x.rows.length <= 1,
        503,
        "registration_storage_mismatch",
      );
      return x.rows[0] ?? null;
    },
    final: (reg) => get(regRoot + "/" + reg),
    payment: (reg) =>
      privateDb(env, env.REGISTRATION_ROW_KEY, fetcher).get(
        env.PAYMENT_TABLE_ID,
        reg,
      ),
    async reprice(reg, patch, auditKey, audit) {
      const db = privateDb(env, env.REGISTRATION_ROW_KEY, fetcher);
      await db.transaction(async (tx) => {
        await db.create(env.ADMIN_AUDIT_TABLE_ID, auditKey, audit, tx);
        await db.patch(env.REGISTRATION_TABLE_ID, reg, patch, tx);
      });
    },
    async markReceipt(reg, data) {
      return check(await call(regRoot + "/" + reg, "PATCH", { data }));
    },
    async append(row, data) {
      return check(
        await call(revRoot, "POST", { rowId: row, data, permissions: [] }),
      );
    },
    async submit(row, data, reg, record) {
      const tx = check(await call("/transactions", "POST", { ttl: 60 }));
      demand(id(tx.$id), 503, "registration_storage_mismatch");
      const txid = tx.$id;
      try {
        await check(
          await call(revRoot, "POST", {
            rowId: row,
            data,
            permissions: [],
            transactionId: txid,
          }),
        );
        await check(
          await call(regRoot, "POST", {
            rowId: reg,
            data: record,
            permissions: [],
            transactionId: txid,
          }),
        );
        await check(
          await call("/transactions/" + txid, "PATCH", { commit: true }),
        );
      } catch (e) {
        try {
          await call("/transactions/" + txid, "PATCH", { rollback: true });
        } catch {}
        throw e;
      }
    },
  };
}
const MAX_VERSION = 200;
const safeVersion = (v) =>
  Number.isSafeInteger(v) && v >= 0 && v <= MAX_VERSION;
function verifyFinal(r, reg, owner, env) {
  demand(
    r &&
      r.$id === reg &&
      r.ownerId === owner &&
      r.eventId === env.EVENT_ID &&
      r.status === "SUBMITTED" &&
      typeof r.contactEmail === "string" &&
      r.contactEmail.length <= 254 &&
      safeVersion(r.submittedVersion) &&
      r.submittedVersion > 0,
    503,
    "registration_storage_mismatch",
  );
}
async function snapshot(store, reg, owner, env) {
  const [r, final] = await Promise.all([store.latest(reg), store.final(reg)]);
  if (!r) {
    demand(!final, 503, "registration_storage_mismatch");
    return {
      reg,
      version: 0,
      status: "DRAFT",
      fields: emptyFields(),
      final: null,
    };
  }
  demand(
    r.registrationId === reg &&
      r.ownerId === owner &&
      r.eventId === env.EVENT_ID &&
      safeVersion(r.version) &&
      r.version > 0 &&
      r.$id === (await revisionId(reg, r.version)) &&
      ["DRAFT", "SUBMITTED"].includes(r.status),
    503,
    "registration_storage_mismatch",
  );
  let f;
  try {
    f = fields(JSON.parse(r.fieldsJson), r.status === "SUBMITTED");
  } catch {
    throw new Fault(503, "registration_storage_mismatch");
  }
  if (r.status === "SUBMITTED") {
    verifyFinal(final, reg, owner, env);
    demand(
      final.submittedVersion === r.version && final.category === f.category,
      503,
      "registration_storage_mismatch",
    );
  } else demand(!final, 503, "registration_storage_mismatch");
  return { reg, version: r.version, status: r.status, fields: f, final };
}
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
      Date.parse(s.final?.quoteExpiresAt) > now + 1860000 &&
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
    const end = Math.min(now + 7200000, Date.parse(lock.priceLockedUntil));
    const patch = {
      ...lock,
      policyVersion: p.catalog.version,
      paymentApproved: auto && end > now + 1860000,
      quoteMinor: auto ? lock.lockedFeeMinor : null,
      quoteExpiresAt: auto ? new Date(end).toISOString() : null,
    };
    await store.reprice(
      reg,
      patch,
      await hash("reprice-v1", reg, r.priceLockedUntil),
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
            now + 2 * 3600000,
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
  if (pay) {
    demand(
      s.status === "SUBMITTED" &&
        env.ENABLE_PAYMENT_BRIDGE === "true" &&
        env.PAYMENTS?.fetch,
      503,
      "payment_not_enabled",
    );
    const op = pay[1],
      method = op && op !== "history" ? "POST" : "GET";
    demand(req.method === method, 405, "method_not_allowed");
    let body;
    if (method === "POST") {
      body = await jsonBody(req, 1024);
      demand(
        op === "create"
          ? keys(body, ["provider"]) &&
              ["stripe", "paypal"].includes(body.provider)
          : keys(body, []),
        400,
        "invalid_payment_request",
      );
    }
    if (op === "create")
      demand(
        output(s, p, account, env, now).payment.checkoutAvailable,
        409,
        "quote_not_approved",
      );
    // The browser never sees an Appwrite JWT. Only the bound sandbox worker receives it.
    const jwt = await identity.jwt(session);
    // Carry only a sanitized caller address across the binding; the payment Worker
    // still prefers its platform cf-connecting-ip and never trusts this on direct ingress.
    const r = await outbound(
      (url, opt) => env.PAYMENTS.fetch(new Request(url, opt)),
      "https://payment.internal/api/v1/registrations/" +
        reg +
        "/payment" +
        (op ? "/" + op : ""),
      {
        method,
        headers: {
          Origin: env.AUTH_ORIGIN,
          Authorization: "Bearer " + jwt,
          "Content-Type": "application/json",
        },
        ...(method === "POST" ? { body: JSON.stringify(body) } : {}),
      },
      16384,
    );
    if (!r.ok)
      throw new Fault(
        [400, 401, 403, 404, 409, 429, 503].includes(r.status) ? r.status : 502,
        "payment_request_rejected",
      );
    if (op === "history") {
      const b = r.body;
      demand(
        Array.isArray(b.history) &&
          b.history.length <= 3 &&
          b.history.every(
            (x) =>
              ["stripe", "paypal"].includes(x.provider) &&
              x.currency === "EUR" &&
              validAmount(x.amountMinor) &&
              ["terminal_unpaid", "incident"].includes(x.status) &&
              Number.isFinite(Date.parse(x.retiredAt)),
          ),
        502,
        "invalid_payment_response",
      );
      return {
        history: b.history.map((x) => ({
          provider: x.provider,
          currency: x.currency,
          amountMinor: x.amountMinor,
          status: x.status,
          retiredAt: x.retiredAt,
        })),
      };
    }
    const a = r.body;
    demand(
      [
        "not_started",
        "refunded",
        "partially_refunded",
        "review_required",
        "paid",
        "verification_stale",
        "awaiting_payment",
        "initializing",
      ].includes(a.status),
      502,
      "invalid_payment_response",
    );
    const result = { status: a.status };
    if (a.status !== "not_started") {
      demand(
        ["stripe", "paypal"].includes(a.provider) &&
          a.currency === "EUR" &&
          validAmount(a.amountMinor),
        502,
        "invalid_payment_response",
      );
      Object.assign(result, {
        provider: a.provider,
        currency: a.currency,
        amountMinor: a.amountMinor,
        lastVerifiedAt: a.lastVerifiedAt ?? null,
        recoveryAvailable: a.recoveryAvailable === true,
      });
    }
    if (op === "create") {
      demand(a.provider === body.provider, 502, "invalid_payment_response");
      result.checkoutUrl = checkoutUrl(a.checkoutUrl, a.provider);
    }
    return result;
  }
  throw new Fault(404, "not_found");
}
