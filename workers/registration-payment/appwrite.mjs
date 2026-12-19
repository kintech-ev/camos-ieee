import { queueStatusNotice } from "../identity/status-notices.mjs";
import { privateDb } from "../persistence/db.mjs";
import {
  demand,
  id,
  fixedUrl,
  outbound,
  Fault,
} from "../security/security.mjs";
export function makeStore(env, fetcher = fetch) {
  const endpoint = fixedUrl(env.APPWRITE_ENDPOINT);
  demand(
    endpoint.pathname.replace(/\/$/, "") === "/v1",
    503,
    "invalid_appwrite_endpoint",
  );
  for (const val of [
    env.APPWRITE_DATABASE_ID,
    env.REGISTRATION_TABLE_ID,
    env.PAYMENT_TABLE_ID,
    env.IDENTITY_TABLE_ID,
    env.PAYMENT_EVENT_TABLE_ID,
  ])
    demand(id(val), 503, "invalid_appwrite_config");
  const base = endpoint.href.replace(/\/$/, "");
  const call = (path, method = "GET", data, jwt) =>
    outbound(fetcher, base + path, {
      method,
      headers: {
        "X-Appwrite-Project": env.APPWRITE_PROJECT_ID,
        ...(jwt
          ? { "X-Appwrite-JWT": jwt }
          : { "X-Appwrite-Key": env.APPWRITE_API_KEY }),
        "Content-Type": "application/json",
      },
      ...(data ? { body: JSON.stringify(data) } : {}),
    });
  const rowPath = (table, row) => {
    demand(id(row), 400, "invalid_id");
    return (
      "/tablesdb/" +
      env.APPWRITE_DATABASE_ID +
      "/tables/" +
      table +
      "/rows/" +
      row
    );
  };
  const get = async (table, row) => {
    const r = await call(rowPath(table, row));
    if (r.status === 404) return null;
    demand(r.ok, 503, "storage_unavailable");
    return r.body;
  };
  return {
    async authenticate(request) {
      const value = request.headers.get("authorization") || "";
      demand(
        /^Bearer [A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(value) &&
          value.length < 8192,
        401,
        "authentication_required",
      );
      const r = await call("/account", "GET", undefined, value.slice(7));
      if (r.status === 401 || r.status === 403)
        throw new Fault(401, "authentication_required");
      demand(r.ok, 503, "identity_unavailable");
      demand(
        id(r.body.$id) &&
          r.body.status === true &&
          r.body.emailVerification === true &&
          r.body.mfa !== true,
        403,
        "verified_account_required",
      );
      return r.body.$id;
    },
    queueNotice: (r, kind, expected, version, now) =>
      queueStatusNotice(
        privateDb(env, env.APPWRITE_API_KEY, fetcher),
        env,
        r,
        kind,
        expected,
        version,
        now,
      ),
    registration: (row) => get(env.REGISTRATION_TABLE_ID, row),
    async dueAttempts(now) {
      const qs = new URLSearchParams();
      for (const q of [
        { method: "equal", column: "eventId", values: [env.EVENT_ID] },
        {
          method: "lessThanEqual",
          column: "nextReconcileAt",
          values: [new Date(now).toISOString()],
        },
        { method: "orderAsc", column: "nextReconcileAt" },
        { method: "limit", values: [3] },
      ])
        qs.append("queries[]", JSON.stringify(q));
      const a = await call(
        "/tablesdb/" +
          env.APPWRITE_DATABASE_ID +
          "/tables/" +
          env.PAYMENT_TABLE_ID +
          "/rows?" +
          qs,
      );
      demand(
        a.ok && Array.isArray(a.body.rows) && a.body.rows.length <= 3,
        503,
        "reconciliation_storage_unavailable",
      );
      return a.body.rows;
    },
    attempt: (row) => get(env.PAYMENT_TABLE_ID, row),
    async recordDispute(r, a, key, data) {
      const db = privateDb(env, env.APPWRITE_API_KEY, fetcher);
      demand(
        id(env.DISPUTE_TABLE_ID) &&
          new Set([
            env.DISPUTE_TABLE_ID,
            env.PAYMENT_TABLE_ID,
            env.REGISTRATION_TABLE_ID,
          ]).size === 3,
        503,
        "dispute_config_required",
      );
      const existing = await db.get(env.DISPUTE_TABLE_ID, key);
      if (existing)
        demand(
          existing.registrationId === r.$id &&
            existing.ownerId === r.ownerId &&
            existing.eventId === r.eventId &&
            existing.providerRef === data.providerRef &&
            existing.paymentRef === data.paymentRef,
          409,
          "dispute_storage_mismatch",
        );
      await db.transaction(async (tx) => {
        if (existing)
          await db.patch(
            env.DISPUTE_TABLE_ID,
            key,
            {
              ...data,
              ...(existing.status !== data.status
                ? { reviewedAt: null, reviewedBy: null, reviewedStatus: null }
                : {}),
            },
            tx,
          );
        else await db.create(env.DISPUTE_TABLE_ID, key, data, tx);
        await db.patch(
          env.PAYMENT_TABLE_ID,
          r.$id,
          { reviewRequired: true, disputeRef: key },
          tx,
        );
        await db.patch(
          env.REGISTRATION_TABLE_ID,
          r.$id,
          { paymentIncident: true, paymentApproved: false },
          tx,
        );
      });
    },
    async history(reg) {
      demand(id(env.PAYMENT_ARCHIVE_TABLE_ID), 503, "archive_config_required");
      const db = privateDb(env, env.APPWRITE_API_KEY, fetcher);
      return db.list(
        env.PAYMENT_ARCHIVE_TABLE_ID,
        [
          { method: "equal", column: "eventId", values: [env.EVENT_ID] },
          { method: "equal", column: "registrationId", values: [reg] },
          { method: "limit", values: [4] },
        ],
        4,
      );
    },
    retired: (row) => get(env.PAYMENT_ARCHIVE_TABLE_ID, row),
    // Minimal adverse-event freeze for a verified provider dispute when the dispute
    // ledger/tracking feature is disabled: no dispute row is required, but payment
    // approval is withdrawn and manual review is flagged.
    async flagDispute(r, a, key) {
      const db = privateDb(env, env.APPWRITE_API_KEY, fetcher);
      await db.transaction(async (tx) => {
        await db.patch(
          env.PAYMENT_TABLE_ID,
          r.$id,
          { reviewRequired: true, ...(key ? { disputeRef: key } : {}) },
          tx,
        );
        await db.patch(
          env.REGISTRATION_TABLE_ID,
          r.$id,
          { paymentIncident: true, paymentApproved: false },
          tx,
        );
      });
    },
    async flagIncident(row, archive) {
      const db = privateDb(env, env.APPWRITE_API_KEY, fetcher);
      await db.transaction(async (tx) => {
        await db.patch(
          env.PAYMENT_ARCHIVE_TABLE_ID,
          archive,
          { terminalUnpaid: false },
          tx,
        );
        await db.patch(
          env.REGISTRATION_TABLE_ID,
          row,
          { paymentIncident: true, paymentApproved: false },
          tx,
        );
      });
    },
    async retireAttempt(r, a, key, count, stamp) {
      const db = privateDb(env, env.APPWRITE_API_KEY, fetcher);
      demand(
        id(env.PAYMENT_ARCHIVE_TABLE_ID) &&
          id(env.ADMIN_AUDIT_TABLE_ID) &&
          new Set([
            env.PAYMENT_ARCHIVE_TABLE_ID,
            env.ADMIN_AUDIT_TABLE_ID,
            env.PAYMENT_TABLE_ID,
            env.REGISTRATION_TABLE_ID,
          ]).size === 4,
        503,
        "archive_config_required",
      );
      const history = {
        registrationId: r.$id,
        ownerId: r.ownerId,
        eventId: r.eventId,
        provider: a.provider,
        providerRef: a.providerRef,
        amountMinor: a.amountMinor,
        currency: a.currency,
        policyVersion: a.policyVersion,
        quoteExpiresAt: a.quoteExpiresAt,
        checkoutExpires: a.checkoutExpires,
        createdAt: a.createdAt,
        attemptNonce: a.attemptNonce ?? null,
        retiredAt: stamp,
        terminalUnpaid: true,
      };
      await db.transaction(async (tx) => {
        await db.create(env.PAYMENT_ARCHIVE_TABLE_ID, key, history, tx);
        await db.create(
          env.ADMIN_AUDIT_TABLE_ID,
          key,
          {
            eventId: r.eventId,
            actorId: r.ownerId,
            action: "PAYMENT_ATTEMPT_RETIRED",
            registrationId: r.$id,
            reason: "Provider confirmed terminal unpaid checkout",
            result: "TERMINAL_UNPAID",
            occurredAt: stamp,
          },
          tx,
        );
        await db.patch(
          env.REGISTRATION_TABLE_ID,
          r.$id,
          { paymentRecoveryCount: count },
          tx,
        );
        await db.delete(env.PAYMENT_TABLE_ID, r.$id, tx);
      });
    },
    async authorCurrent(r) {
      if (
        !id(env.PAPER_IMPORT_TABLE_ID) ||
        !id(r.paperBatchId) ||
        r.paperStatus !== "accepted" ||
        typeof r.paperId !== "string" ||
        !/^[A-Za-z0-9._-]{1,64}$/.test(r.paperId) ||
        typeof r.contactEmail !== "string"
      )
        return false;
      const q = new URLSearchParams();
      for (const query of [
        { method: "equal", column: "eventId", values: [r.eventId] },
        { method: "equal", column: "paperId", values: [r.paperId] },
        { method: "orderDesc", column: "importedAt" },
        { method: "limit", values: [41] },
      ])
        q.append("queries[]", JSON.stringify(query));
      const a = await call(
        "/tablesdb/" +
          env.APPWRITE_DATABASE_ID +
          "/tables/" +
          env.PAPER_IMPORT_TABLE_ID +
          "/rows?" +
          q,
      );
      demand(
        a.ok && Array.isArray(a.body.rows) && a.body.rows.length <= 41,
        503,
        "paper_storage_unavailable",
      );
      const rows = a.body.rows;
      if (!rows.length) return false;
      demand(
        rows.every(
          (x) =>
            x.eventId === r.eventId &&
            x.paperId === r.paperId &&
            Number.isFinite(Date.parse(x.importedAt)),
        ),
        503,
        "paper_storage_mismatch",
      );
      const latest = rows.filter((x) => x.importedAt === rows[0].importedAt);
      return (
        latest.length <= 40 &&
        latest.every(
          (x) =>
            x.batchId === r.paperBatchId &&
            x.scientificStatus === "accepted" &&
            x.importedAt === r.paperImportedAt,
        ) &&
        latest.some((x) => x.authorEmail === r.contactEmail.toLowerCase())
      );
    },
    async identity(owner) {
      demand(id(owner), 400, "invalid_id");
      const qs = new URLSearchParams();
      for (const q of [
        { method: "equal", column: "ownerId", values: [owner] },
        { method: "equal", column: "provider", values: ["orcid"] },
        { method: "limit", values: [2] },
      ])
        qs.append("queries[]", JSON.stringify(q));
      const r = await call(
        "/tablesdb/" +
          env.APPWRITE_DATABASE_ID +
          "/tables/" +
          env.IDENTITY_TABLE_ID +
          "/rows?" +
          qs,
      );
      demand(
        r.ok && Array.isArray(r.body.rows) && r.body.rows.length <= 1,
        503,
        "identity_unavailable",
      );
      const link = r.body.rows[0];
      if (!link) return null;
      demand(
        link.ownerId === owner &&
          link.provider === "orcid" &&
          typeof link.subjectHash === "string" &&
          /^[a-f0-9]{64}$/.test(link.subjectHash) &&
          link.$id === link.subjectHash.slice(0, 32),
        503,
        "identity_mapping_mismatch",
      );
      return { orcidVerified: true, orcidId: link.orcidId };
    },
    event: (row) => get(env.PAYMENT_EVENT_TABLE_ID, row),
    async createEvent(row, data) {
      const r = await call(
        "/tablesdb/" +
          env.APPWRITE_DATABASE_ID +
          "/tables/" +
          env.PAYMENT_EVENT_TABLE_ID +
          "/rows",
        "POST",
        { rowId: row, data, permissions: [] },
      );
      if (r.status === 409) return null;
      demand(r.ok, 503, "event_storage_unavailable");
      return r.body;
    },
    async markEvent(row, data) {
      const r = await call(rowPath(env.PAYMENT_EVENT_TABLE_ID, row), "PATCH", {
        data,
      });
      demand(r.ok, 503, "event_storage_unavailable");
      return r.body;
    },
    async createAttempt(row, data) {
      const r = await call(
        "/tablesdb/" +
          env.APPWRITE_DATABASE_ID +
          "/tables/" +
          env.PAYMENT_TABLE_ID +
          "/rows",
        "POST",
        { rowId: row, data, permissions: [] },
      );
      if (r.status === 409) return null;
      demand(r.ok, 503, "storage_unavailable");
      return r.body;
    },
    async patchAttempt(row, data) {
      const r = await call(rowPath(env.PAYMENT_TABLE_ID, row), "PATCH", {
        data,
      });
      demand(r.ok, 503, "storage_unavailable");
      return r.body;
    },
  };
}
