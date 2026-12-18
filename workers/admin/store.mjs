import { demand, id } from "../registration-payment/security.mjs";
import { domainKey, random } from "../identity/crypto.mjs";
import { evidenceStore } from "../identity/evidence.mjs";
import { privacyStore } from "../identity/privacy.mjs";
import { lifecycleStore } from "../registration-payment/lifecycle.mjs";
import { queueStatusNotice } from "../identity/status-notices.mjs";
import { iso } from "../identity/util.mjs";
import { privateDb, equal, order, limit } from "./db.mjs";
import { roleStore } from "./roles.mjs";

const hash = (...x) => domainKey(...x);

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
