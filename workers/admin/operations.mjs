import {
  Fault,
  demand,
  id,
  jsonBody,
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
  getEvidence,
  verifiedEvidenceBytes,
  studentCategory,
  evidenceVersion,
} from "../identity/evidence.mjs";
import {
  decideCancellation,
  recoverRefundReference,
  terminalGuardKey,
} from "../registration-payment/lifecycle.mjs";
import { financeReport } from "./reports.mjs";
import { acknowledgeDispute } from "../registration-payment/disputes.mjs";
import { privacyPolicy, decidePrivacy } from "../identity/privacy.mjs";
import { inspectRoles, updateRoles } from "./roles.mjs";
import {
  attendancePolicy,
  attendancePayment,
  certificateNameHash,
} from "./attendance.mjs";
import { parsePaperCsv } from "./papers.mjs";
import { iso } from "../identity/util.mjs";
import { authors, cats, exact, permitted, reason, scopes } from "./validate.mjs";
import {
  details as projectDetails,
  participantFields,
  paperMatch,
  payment,
  status,
  verify,
} from "./projections.mjs";
const hash = async (...x) => (await hexDigest(JSON.stringify(x))).slice(0, 32);
export { adminStore } from "./store.mjs";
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
  const details = (r, s) => projectDetails(store, env, actor, now, r, s);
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
      const lifecycle = await store.lifecycle().job(k);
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
