import {
  Fault,
  demand,
  id,
  jsonBody,
  validAmount,
  requirementsSatisfied,
  blockingCancellation,
} from "../registration-payment/security.mjs";
import { discountPrice, lockedQuote } from "../identity/pricing.mjs";
import {
  registrationPolicy,
  registrationId,
} from "../identity/registration.mjs";
import { hexDigest, random } from "../identity/crypto.mjs";
import {
  evidenceStore,
  getEvidence,
  verifiedEvidenceBytes,
  studentCategory,
  evidenceVersion,
} from "../identity/evidence.mjs";
import { privateDb, equal, order, limit } from "./db.mjs";
import {
  cancellationDetails,
  cancellationPolicy,
  decideCancellation,
  recoverRefundReference,
  lifecycleStore,
  terminalGuardKey,
} from "../registration-payment/lifecycle.mjs";
import { queueStatusNotice } from "../identity/status-notices.mjs";
import { financeReport } from "./reports.mjs";
import { acknowledgeDispute } from "../registration-payment/disputes.mjs";
import {
  privacyPolicy,
  privacyStore,
  decidePrivacy,
} from "../identity/privacy.mjs";
import { roleStore, inspectRoles, updateRoles } from "./roles.mjs";
import {
  attendancePolicy,
  attendancePayment,
  certificateNameHash,
} from "./attendance.mjs";
import { parsePaperCsv } from "./papers.mjs";
const cats = [
  "full-author",
  "full-student-author",
  "full-regular",
  "student-non-author",
  "online",
];
const authors = ["full-author", "full-student-author"];
const scopes = {
  registration: ["registrations.read", cats],
  eligibility: ["eligibility.read", cats.filter(studentCategory)],
  papers: ["papers.read", authors],
  finance: ["finance.read", cats],
};
const exact = (b, ks) =>
  Object.keys(b).length === ks.length && ks.every((k) => Object.hasOwn(b, k));
const hash = async (...x) => (await hexDigest(JSON.stringify(x))).slice(0, 32);
const permitted = (a, p) =>
  demand(a.permissions.includes(p), 403, "permission_denied");
const iso = (n) => new Date(n).toISOString();
const reason = (b) => {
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
const status = (r) => ({
  registrationId: r.$id,
  category: r.category,
  submittedAt: r.submittedAt,
  studentReview: r.studentReview,
  authorReview: r.authorReview,
  paymentApproved:
    r.paymentApproved === true && !blockingCancellation(r.cancellationState),
  cancellationState: r.cancellationState ?? null,
});
const verify = async (r, env) => {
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
export function adminStore(env, fetcher = fetch) {
  const db = privateDb(env, env.ADMIN_ROW_KEY, fetcher),
    t = {
      reg: env.REGISTRATION_TABLE_ID,
      rev: env.REGISTRATION_REVISION_TABLE_ID,
      audit: env.ADMIN_AUDIT_TABLE_ID,
      papers: env.PAPER_IMPORT_TABLE_ID,
      pay: env.PAYMENT_TABLE_ID,
    };
  demand(
    Object.values(t).every(id) &&
      new Set(Object.values(t)).size === Object.values(t).length,
    503,
    "admin_storage_config_required",
  );
  return {
    privacy: () => privacyStore(env, env.ADMIN_ROW_KEY, fetcher),
    async disputes(r) {
      demand(id(env.DISPUTE_TABLE_ID), 503, "dispute_config_required");
      const rows = await db.list(
        env.DISPUTE_TABLE_ID,
        [
          equal("registrationId", r.$id),
          equal("eventId", r.eventId),
          limit(11),
        ],
        11,
      );
      demand(
        rows.length <= 10 &&
          rows.every(
            (d) =>
              d.ownerId === r.ownerId &&
              d.registrationId === r.$id &&
              d.eventId === r.eventId,
          ),
        503,
        "dispute_storage_mismatch",
      );
      return rows.map((d) => ({
        disputeId: d.$id,
        provider: d.provider,
        providerRef: d.providerRef,
        status: d.status,
        amountMinor: d.amountMinor,
        dueAt: d.dueAt,
        checkedAt: d.checkedAt,
        reviewedStatus: d.reviewedStatus ?? null,
        reviewedAt: d.reviewedAt ?? null,
      }));
    },
    dispute: (k) => db.get(env.DISPUTE_TABLE_ID, k),
    async acknowledgeDispute(d, patch, a) {
      await db.transaction(async (tx) => {
        await db.create(
          t.audit,
          await hash("dispute-ack", d.$id, random()),
          a,
          tx,
        );
        await db.patch(env.DISPUTE_TABLE_ID, d.$id, patch, tx);
      });
    },
    roles: () => roleStore(env, fetcher),
    async issueCertificate(k, a, r, cert) {
      demand(id(env.CERTIFICATE_TABLE_ID), 503, "certificate_config_required");
      await db.transaction(async (tx) => {
        await db.create(t.audit, k, a, tx);
        await db.create(env.CERTIFICATE_TABLE_ID, cert.code, cert.data, tx);
        await db.patch(
          t.reg,
          r,
          {
            certificateId: cert.code,
            certificateIssuedAt: cert.data.issuedAt,
            certificateIssuer: cert.data.issuer,
          },
          tx,
        );
      });
    },
    lifecycle: () => lifecycleStore(env, env.ADMIN_ROW_KEY, fetcher),
    registration: (r) => db.get(t.reg, r),
    payment: (r) => db.get(t.pay, r),
    list: (categories, cursor) =>
      db.list(
        t.reg,
        [
          equal("eventId", env.EVENT_ID),
          { method: "equal", column: "category", values: categories },
          order("$id"),
          ...(cursor ? [{ method: "cursorAfter", values: [cursor] }] : []),
          limit(26),
        ],
        26,
      ),
    async revision(r) {
      const rev = await db.list(
        t.rev,
        [
          equal("registrationId", r.$id),
          equal("version", r.submittedVersion),
          limit(2),
        ],
        2,
      );
      demand(rev.length === 1, 503, "registration_storage_mismatch");
      return rev[0];
    },
    evidence: () =>
      evidenceStore(env, fetcher, env.ADMIN_ROW_KEY, env.ADMIN_FILE_KEY),
    audit: (r) => db.get(t.audit, r),
    listAudit: (cursor) =>
      db.list(
        t.audit,
        [
          equal("eventId", env.EVENT_ID),
          order("$id"),
          ...(cursor ? [{ method: "cursorAfter", values: [cursor] }] : []),
          limit(26),
        ],
        26,
      ),
    async recordReport(actor, reason, count, now) {
      await db.create(
        t.audit,
        await hash("finance-report", actor.id, random()),
        {
          eventId: env.EVENT_ID,
          actorId: actor.id,
          action: "FINANCE_REPORT_EXPORTED",
          registrationId: null,
          reason,
          result: String(count) + " rows",
          occurredAt: iso(now),
        },
      );
    },
    record: (k, data) => db.create(t.audit, k, data),
    async change(k, data, r, patch) {
      const notice =
        env.ENABLE_STATUS_NOTICES === "true" &&
        ["STUDENT_REVIEW", "STUDENT_REPLACEMENT", "AUTHOR_REVIEW"].includes(
          data.action,
        )
          ? await db.get(t.reg, r)
          : null;
      await db.transaction(async (tx) => {
        await db.create(t.audit, k, data, tx);
        await db.patch(t.reg, r, patch, tx);
        if (notice) {
          const next = { ...notice, ...patch },
            student = data.action.startsWith("STUDENT_");
          await queueStatusNotice(
            db,
            env,
            notice,
            student ? "student_review" : "author_review",
            student
              ? next.studentReview + ":" + (next.documentVersion ?? 1)
              : next.authorReview + ":" + (next.paperBatchId ?? "none"),
            k,
            Date.parse(data.occurredAt),
            tx,
          );
        }
      });
    },
    paperRows: (paper) =>
      db.list(
        t.papers,
        [
          equal("eventId", env.EVENT_ID),
          equal("paperId", paper),
          order("importedAt", true),
          limit(41),
        ],
        41,
      ),
    async import(k, a, rows) {
      await db.transaction(async (tx) => {
        await db.create(t.audit, k, a, tx);
        for (const row of rows) await db.create(t.papers, row.id, row.data, tx);
      });
    },
  };
}
async function participantFields(store, r) {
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
async function payment(store, r, now) {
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
async function paperMatch(store, r, f, env) {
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
export async function adminOperations(req, env, actor, now, store) {
  const u = new URL(req.url),
    path = u.pathname;
  const scope = () => {
    const s = u.searchParams.get("scope");
    demand(Object.hasOwn(scopes, s), 400, "invalid_scope");
    permitted(actor, scopes[s][0]);
    return s;
  };
  const cursor = () => {
    const c = u.searchParams.get("cursor");
    demand(c === null || id(c), 400, "invalid_cursor");
    return c;
  };
  const write = () =>
    demand(env.ADMIN_WRITES_ENABLED === "true", 503, "admin_writes_disabled");
  const audit = (action, registration, reason, result) => ({
    eventId: env.EVENT_ID,
    actorId: actor.id,
    action,
    registrationId: registration,
    reason,
    result,
    occurredAt: iso(now),
  });
  async function registration(k) {
    const r = await store.registration(k);
    demand(r && r.eventId === env.EVENT_ID, 404, "not_found");
    return verify(r, env);
  }
  async function details(r, s) {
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
        contactEmail: r.contactEmail,
      });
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
  if (path === "/api/admin/staff-roles") {
    permitted(
      actor,
      req.method === "GET" ? "staff.roles.read" : "staff.roles.write",
    );
    demand(
      env.ENABLE_STAFF_ROLE_MANAGEMENT === "true",
      503,
      "staff_roles_disabled",
    );
    const k = u.searchParams.get("staffId");
    demand(id(k), 400, "invalid_staff_id");
    if (req.method === "GET") return inspectRoles(store.roles(), k, actor);
    demand(req.method === "POST", 405, "method_not_allowed");
    write();
    return updateRoles({
      roles: store.roles(),
      k,
      actor,
      body: await jsonBody(req, 4096),
      env,
      store,
      now,
    });
  }
  if (path === "/api/admin/registrations" && req.method === "GET") {
    const s = scope(),
      ref = u.searchParams.get("reference"),
      c = cursor();
    demand(ref === null || (id(ref) && c === null), 400, "invalid_reference");
    let rows;
    if (ref) {
      const r = await store.registration(ref);
      rows =
        r && r.eventId === env.EVENT_ID && scopes[s][1].includes(r.category)
          ? [r]
          : [];
    } else rows = await store.list(scopes[s][1], c);
    for (const r of rows) {
      await verify(r, env);
      demand(
        scopes[s][1].includes(r.category),
        503,
        "registration_storage_mismatch",
      );
    }
    return {
      items: rows.slice(0, 25).map(status),
      next: rows.length > 25 ? rows[24].$id : null,
      ...(s === "finance" &&
      env.ENABLE_FINANCE_EXPORT === "true" &&
      actor.permissions.includes("finance.reconcile")
        ? { exportAvailable: true }
        : {}),
    };
  }
  if (path === "/api/admin/audit" && req.method === "GET") {
    permitted(actor, "audit.read");
    const rows = await store.listAudit(cursor());
    for (const r of rows)
      demand(
        r.eventId === env.EVENT_ID && id(r.$id),
        503,
        "audit_storage_mismatch",
      );
    return {
      items: rows
        .slice(0, 25)
        .map((r) => ({
          action: r.action,
          actorId: r.actorId,
          registrationId: r.registrationId,
          reason: r.reason,
          result: r.result,
          occurredAt: r.occurredAt,
        })),
      next: rows.length > 25 ? rows[24].$id : null,
    };
  }
  if (path === "/api/admin/finance-report" && req.method === "POST") {
    permitted(actor, "finance.reconcile");
    demand(
      env.ENABLE_FINANCE_EXPORT === "true",
      503,
      "finance_export_disabled",
    );
    return financeReport(
      store,
      await jsonBody(req, 2048),
      env,
      actor,
      now,
      verify,
    );
  }
  if (path === "/api/admin/settings" && req.method === "GET") {
    permitted(actor, "settings.read");
    const p = registrationPolicy(env, now);
    return {
      eventId: env.EVENT_ID,
      submissionOpen: p.open,
      catalog: p.catalog,
      writesEnabled: env.ADMIN_WRITES_ENABLED === "true",
      documentsEnabled: env.DOCUMENTS_ENABLED === "true",
      authorQuoteEnabled: env.ADMIN_AUTHOR_QUOTE_ALLOWED === "true",
    };
  }
  if (
    ["/api/admin/papers/preview", "/api/admin/papers/import"].includes(path) &&
    req.method === "POST"
  ) {
    permitted(actor, "papers.import");
    const b = await jsonBody(req, 70000),
      commit = path.endsWith("/import");
    demand(
      exact(b, commit ? ["csv", "batchId"] : ["csv"]),
      400,
      "invalid_request",
    );
    const rows = parsePaperCsv(b.csv);
    rows.sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
    const batchId = await hash("paper-import", env.EVENT_ID, rows);
    if (!commit) return { batchId, rows };
    write();
    demand(b.batchId === batchId, 409, "preview_changed");
    const k = await hash("import-audit", batchId);
    if (await store.audit(k))
      return { imported: true, batchId, duplicate: true };
    const records = [];
    for (const r of rows)
      records.push({
        id: await hash(batchId, r.paperId, r.authorEmail),
        data: {
          eventId: env.EVENT_ID,
          paperId: r.paperId,
          scientificStatus: r.status.toLowerCase(),
          authorName: r.authorName,
          authorEmail: r.authorEmail,
          batchId,
          importedAt: iso(now),
        },
      });
    await store.import(
      k,
      audit("PAPERS_IMPORTED", null, "Authorized EasyChair export", batchId),
      records,
    );
    return { imported: true, batchId };
  }
  const m = path.match(
    /^\/api\/admin\/registrations\/([A-Za-z0-9][A-Za-z0-9._-]{0,35})(?:\/(document|review-student|review-author|request-replacement|quote|hold|discount|review-cancellation|authorize-cancellation|reopen-cancellation|recover-refund-reference|check-in|issue-certificate|revoke-certificate|review-privacy|authorize-privacy|acknowledge-dispute))?$/,
  );
  demand(m, 404, "not_found");
  const [, k, op] = m;
  if (!op && req.method === "GET") {
    const s = scope();
    return details(await registration(k), s);
  }
  if (op === "document" && req.method === "GET") {
    permitted(actor, "eligibility.review");
    demand(env.DOCUMENTS_ENABLED === "true", 503, "documents_disabled");
    const r = await registration(k);
    demand(studentCategory(r.category), 404, "not_found");
    const { bytes } = await verifiedEvidenceBytes(store.evidence(), r);
    await store.record(
      await hash("download", k, random()),
      audit("EVIDENCE_DOWNLOADED", k, "Restricted human review", "DOWNLOAD"),
    );
    return new Response(bytes, {
      headers: {
        "Content-Type": "application/octet-stream",
        "Content-Disposition": 'attachment; filename="student-evidence.pdf"',
      },
    });
  }
  demand(req.method === "POST", 405, "method_not_allowed");
  if (op === "acknowledge-dispute") {
    permitted(actor, "finance.reconcile");
    write();
    demand(
      env.ENABLE_DISPUTE_TRACKING === "true",
      503,
      "dispute_config_required",
    );
    return acknowledgeDispute(
      store,
      await registration(k),
      actor,
      await jsonBody(req, 2048),
      now,
    );
  }
  if (op === "recover-refund-reference") {
    permitted(actor, "finance.reconcile");
    write();
    return recoverRefundReference(
      store.lifecycle(),
      await registration(k),
      await jsonBody(req, 2048),
      actor,
      env,
      now,
    );
  }
  if (
    [
      "review-cancellation",
      "authorize-cancellation",
      "reopen-cancellation",
    ].includes(op)
  ) {
    permitted(
      actor,
      op === "authorize-cancellation"
        ? "finance.refund.authorize"
        : "finance.refund.review",
    );
    write();
    return decideCancellation(
      store.lifecycle(),
      await registration(k),
      await jsonBody(req, 2048),
      actor,
      op,
      env,
      now,
    );
  }
  if (["review-privacy", "authorize-privacy"].includes(op)) {
    permitted(
      actor,
      op === "review-privacy" ? "privacy.review" : "privacy.authorize",
    );
    write();
    return decidePrivacy(
      store.privacy(),
      await registration(k),
      await jsonBody(req, 1024),
      actor,
      op,
      env,
      now,
    );
  }
  if (["check-in", "issue-certificate", "revoke-certificate"].includes(op)) {
    permitted(
      actor,
      op === "check-in" ? "attendance.record" : "certificate.issue",
    );
    write();
    const ap = attendancePolicy(env, now);
    demand(ap, 503, "attendance_disabled");
    const b = await jsonBody(req, 2048);
    demand(exact(b, ["reason"]), 400, "invalid_request");
    const why = reason(b),
      r = await registration(k);
    if (op === "revoke-certificate") {
      demand(
        r.certificateId && !r.certificateRevokedAt,
        409,
        "certificate_not_available",
      );
      await store.change(
        await hash("CERT_REVOKE", k),
        audit("CERT_REVOKED", k, why, "REVOKED"),
        k,
        { certificateRevokedAt: iso(now) },
      );
      return { updated: true };
    }
    demand(
      attendancePayment(r, await store.payment(k), now),
      409,
      "verified_payment_required",
    );
    if (authors.includes(r.category)) {
      const f = await participantFields(store, r),
        m = await paperMatch(store, r, f, env);
      demand(
        m?.matched &&
          m.scientificStatus === "accepted" &&
          m.batchId === r.paperBatchId,
        409,
        "author_review_stale",
      );
    }
    if (op === "check-in") {
      demand(ap.checkinOpen && !r.attendanceAt, 409, "checkin_not_available");
      const lifecycle =
        typeof store.lifecycle === "function"
          ? await store.lifecycle().job(k)
          : null;
      await store.change(
        await terminalGuardKey(k, lifecycle?.requestedAt ?? null),
        audit("ATTENDANCE_RECORDED", k, why, "PRESENT"),
        k,
        { attendanceAt: iso(now) },
      );
      return { updated: true };
    }
    demand(
      ap.certificateOpen && r.attendanceAt && !r.certificateId,
      409,
      "certificate_not_available",
    );
    const f = await participantFields(store, r),
      code = await hash("certificate", k, random());
    await store.issueCertificate(
      await hash("CERT_ISSUE", k),
      audit("CERT_ISSUED", k, why, "ISSUED"),
      k,
      {
        code,
        data: {
          registrationId: k,
          eventId: r.eventId,
          nameHash: await certificateNameHash(code, f.name),
          issuedAt: iso(now),
          issuer: ap.issuer,
        },
      },
    );
    return { updated: true };
  }
  const need = {
    "review-student": "eligibility.review",
    "request-replacement": "eligibility.review",
    "review-author": "papers.review",
    quote: "finance.quote",
    discount: "finance.quote",
    hold: "finance.hold",
  }[op];
  demand(need, 404, "not_found");
  permitted(actor, need);
  write();
  const b = await jsonBody(req, 2048);
  demand(
    exact(
      b,
      op === "discount"
        ? ["ruleId", "reason"]
        : op === "review-student" && env.ENABLE_EVIDENCE_REPLACEMENT === "true"
          ? ["decision", "reason", "version"]
          : op.startsWith("review-")
            ? ["decision", "reason"]
            : ["reason"],
    ),
    400,
    "invalid_request",
  );
  const why = reason(b),
    r = await registration(k);
  demand(
    !blockingCancellation(r.cancellationState),
    409,
    "registration_withdrawal_pending",
  );
  let patch, action, result;
  if (op === "request-replacement") {
    demand(
      env.ENABLE_EVIDENCE_REPLACEMENT === "true" &&
        env.DOCUMENTS_ENABLED === "true" &&
        studentCategory(r.category) &&
        evidenceVersion(r) < 5 &&
        !r.paymentApproved &&
        !(await store.payment(k)),
      409,
      "replacement_unavailable",
    );
    const e = await getEvidence(store.evidence(), r);
    demand(
      r.studentReview === "REJECTED" ||
        (r.studentReview === "PENDING" &&
          e?.status === "PENDING_UPLOAD" &&
          now - Date.parse(e.createdAt) > 900000),
      409,
      "replacement_unavailable",
    );
    patch = {
      documentVersion: evidenceVersion(r) + 1,
      studentReview: "PENDING",
    };
    action = "STUDENT_REPLACEMENT";
    result = "PENDING";
  } else if (op === "review-student") {
    if (env.ENABLE_EVIDENCE_REPLACEMENT === "true")
      demand(b.version === evidenceVersion(r), 409, "evidence_version_changed");
    demand(
      studentCategory(r.category) &&
        r.studentReview === "PENDING" &&
        ["APPROVED", "REJECTED"].includes(b.decision) &&
        env.DOCUMENTS_ENABLED === "true",
      409,
      "review_not_available",
    );
    const e = await getEvidence(store.evidence(), r);
    demand(e?.status === "AVAILABLE", 409, "evidence_required");
    await verifiedEvidenceBytes(store.evidence(), r);
    patch = { studentReview: b.decision };
    action = "STUDENT_REVIEW";
    result = b.decision;
  } else if (op === "review-author") {
    demand(
      authors.includes(r.category) &&
        ["APPROVED", "REJECTED"].includes(b.decision),
      409,
      "review_not_available",
    );
    const f = await participantFields(store, r),
      match = await paperMatch(store, r, f, env);
    demand(
      b.decision !== "APPROVED" || match?.matched,
      409,
      "author_match_required",
    );
    demand(
      r.authorReview === "PENDING" ||
        (match?.batchId && match.batchId !== r.paperBatchId),
      409,
      "review_not_available",
    );
    patch = {
      authorReview: b.decision,
      paperId: f.paperId || null,
      paperStatus: match?.matched ? match.scientificStatus : null,
      paperBatchId: match?.batchId ?? null,
      paperImportedAt: match?.matched ? match.importedAt : null,
    };
    if (r.paymentApproved === true) patch.paymentApproved = false;
    action = "AUTHOR_REVIEW";
    result = b.decision;
  } else if (op === "discount") {
    const p = registrationPolicy(env, now);
    demand(
      p.open &&
        !r.discountId &&
        !r.paymentApproved &&
        r.quoteMinor == null &&
        requirementsSatisfied(r) &&
        !(await store.payment(k)),
      409,
      "discount_not_available",
    );
    patch = discountPrice(p.catalog, r, b.ruleId, now);
    action = "DISCOUNT_APPROVED";
    result = patch.discountId;
  } else if (op === "quote") {
    const p = registrationPolicy(env, now);
    const renewable =
      r.quoteMinor === null ||
      (r.paymentApproved === true &&
        Number.isFinite(Date.parse(r.quoteExpiresAt)) &&
        Date.parse(r.quoteExpiresAt) <= now);
    demand(
      p.open &&
        r.policyVersion === p.catalog.version &&
        requirementsSatisfied(r) &&
        renewable &&
        !(await store.payment(k)),
      409,
      "quote_not_available",
    );
    demand(
      !(await store.audit(await hash("PAYMENT_HOLD", k, "once"))),
      409,
      "hold_not_available",
    );
    if (authors.includes(r.category)) {
      demand(
        env.ADMIN_AUTHOR_QUOTE_ALLOWED === "true" &&
          r.paperStatus === "accepted",
        409,
        "author_quote_policy_required",
      );
      const f = await participantFields(store, r),
        match = await paperMatch(store, r, f, env);
      demand(
        match?.matched &&
          match.scientificStatus === "accepted" &&
          match.batchId === r.paperBatchId,
        409,
        "author_review_stale",
      );
    }
    const locked = lockedQuote(p.catalog, r, now);
    const expires = Math.min(now + 7200000, locked.end);
    demand(expires > now + 1860000, 409, "quote_window_closed");
    patch = {
      paymentApproved: true,
      quoteMinor: locked.amount,
      quoteCurrency: "EUR",
      quoteExpiresAt: iso(expires),
    };
    action = "QUOTE_APPROVED";
    result = "APPROVED";
  } else {
    demand(r.paymentApproved === true, 409, "hold_not_available");
    patch = { paymentApproved: false };
    action = "PAYMENT_HOLD";
    result = "HELD";
  }
  await store.change(
    await hash(
      action,
      k,
      op === "review-author"
        ? (patch.paperBatchId ?? "no-match")
        : ["review-student", "request-replacement"].includes(op)
          ? String(evidenceVersion(r))
          : op === "quote"
            ? (r.quoteExpiresAt ?? r.priceLockedUntil ?? "first")
            : op === "discount"
              ? r.priceLockedUntil
              : "once",
    ),
    audit(action, k, why, result),
    k,
    patch,
  );
  return { updated: true, result };
}
