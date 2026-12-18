// Explicit retention for superseded document bytes. Current proof, financial,
// identity, scientific and audit records are never automatically deleted.
import { privateDb, equal, order, limit } from "../admin/db.mjs";
import {
  demand,
  id,
  fixedUrl,
  outbound,
} from "../registration-payment/security.mjs";
import { domainKey } from "./crypto.mjs";
import { iso } from "./util.mjs";
export function retentionStore(env, fetcher = fetch) {
  const db = privateDb(env, env.RETENTION_ROW_KEY, fetcher),
    u = fixedUrl(env.APPWRITE_ENDPOINT),
    bucket = env.DOCUMENT_BUCKET_ID;
  demand(
    id(bucket) &&
      typeof env.RETENTION_FILE_KEY === "string" &&
      env.RETENTION_FILE_KEY &&
      id(env.DOCUMENT_TABLE_ID) &&
      id(env.ADMIN_AUDIT_TABLE_ID),
    503,
    "retention_config_required",
  );
  const auth = {
      "X-Appwrite-Project": env.APPWRITE_PROJECT_ID,
      "X-Appwrite-Key": env.RETENTION_FILE_KEY,
    },
    base = u.href.replace(/\/$/, "") + "/storage/buckets/" + bucket;
  return {
    async list(cutoff, cursor) {
      return db.list(
        env.DOCUMENT_TABLE_ID,
        [
          equal("eventId", env.EVENT_ID),
          {
            method: "equal",
            column: "status",
            values: ["AVAILABLE", "PENDING_UPLOAD", "PURGE_PENDING"],
          },
          {
            method: "lessThanEqual",
            column: "createdAt",
            values: [iso(cutoff)],
          },
          order("$id"),
          ...(cursor ? [{ method: "cursorAfter", values: [cursor] }] : []),
          limit(3),
        ],
        3,
      );
    },
    registration: (k) => db.get(env.REGISTRATION_TABLE_ID, k),
    async intent(k, d, a) {
      await db.transaction(async (tx) => {
        await db.create(env.ADMIN_AUDIT_TABLE_ID, k, a, tx);
        await db.patch(
          env.DOCUMENT_TABLE_ID,
          d,
          { status: "PURGE_PENDING" },
          tx,
        );
      });
    },
    async complete(k, d, a, now) {
      await db.transaction(async (tx) => {
        await db.create(env.ADMIN_AUDIT_TABLE_ID, k, a, tx);
        await db.patch(
          env.DOCUMENT_TABLE_ID,
          d,
          { status: "PURGED", purgedAt: iso(now) },
          tx,
        );
      });
    },
    async remove(d) {
      const b = await outbound(fetcher, base, { headers: auth });
      demand(
        b.ok &&
          b.body.$id === bucket &&
          b.body.fileSecurity === true &&
          Array.isArray(b.body.$permissions) &&
          b.body.$permissions.length === 0,
        503,
        "retention_bucket_mismatch",
      );
      const path = base + "/files/" + d.fileId,
        r = await outbound(fetcher, path, { headers: auth });
      if (r.status === 404) return;
      demand(
        r.ok &&
          r.body.$id === d.fileId &&
          r.body.bucketId === bucket &&
          r.body.sizeOriginal === d.size &&
          Array.isArray(r.body.$permissions) &&
          r.body.$permissions.length === 0,
        503,
        "retention_file_mismatch",
      );
      const x = await outbound(fetcher, path, {
        method: "DELETE",
        headers: auth,
      });
      demand(x.ok || x.status === 404, 503, "retention_delete_failed");
    },
  };
}
export async function purgeSupersededDocuments({
  env,
  store,
  now,
  cursor = null,
}) {
  if (env.ENABLE_DOCUMENT_RETENTION !== "true")
    return { purged: 0, next: null };
  const days = Number(env.SUPERSEDED_DOCUMENT_RETENTION_DAYS);
  demand(
    Number.isSafeInteger(days) && days >= 1 && days <= 3650,
    503,
    "retention_config_required",
  );
  const cutoff = now - days * 86400000,
    rows = await store.list(cutoff, cursor);
  let purged = 0,
    errors = 0;
  for (const d of rows) {
    try {
      if (
        d.eventId !== env.EVENT_ID ||
        !id(d.$id) ||
        !id(d.registrationId) ||
        !id(d.ownerId) ||
        !id(d.fileId) ||
        !Number.isFinite(Date.parse(d.createdAt)) ||
        Date.parse(d.createdAt) > cutoff
      )
        continue;
      const r = await store.registration(d.registrationId),
        v = d.version ?? 1;
      if (
        !r ||
        r.$id !== d.registrationId ||
        r.eventId !== d.eventId ||
        r.ownerId !== d.ownerId ||
        !Number.isSafeInteger(v) ||
        !Number.isSafeInteger(r.documentVersion) ||
        v >= r.documentVersion ||
        v < 1 ||
        v > 5
      )
        continue;
      const expected =
        v === 1 ? r.$id : await domainKey("evidence-revision-v2", r.$id, v);
      const file = await domainKey("evidence-v1", expected, d.sha256);
      demand(
        d.$id === expected &&
          d.fileId === file &&
          /^[a-f0-9]{64}$/.test(d.sha256),
        409,
        "retention_contract_mismatch",
      );
      const ak = (s) => domainKey("purge-doc-v1", d.$id, s);
      const a = (action) => ({
        eventId: d.eventId,
        actorId: "system",
        action,
        registrationId: d.registrationId,
        reason: "Superseded document retention policy",
        result: String(v),
        occurredAt: iso(now),
      });
      if (d.status !== "PURGE_PENDING")
        await store.intent(
          await ak("intent"),
          d.$id,
          a("EVIDENCE_PURGE_INTENT"),
        );
      await store.remove(d);
      await store.complete(
        await ak("complete"),
        d.$id,
        a("EVIDENCE_PURGED"),
        now,
      );
      purged++;
    } catch {
      errors++;
    }
  }
  return { purged, errors, next: rows.length === 3 ? rows[2].$id : null };
}
