// Restricted deletion of a CAMoS participant account after approved redaction.
// Never deletes staff, external provider accounts, financial history or audit.
import {
  demand,
  id,
  fixedUrl,
  outbound,
  Fault,
} from "../security/security.mjs";
import { privateDb, equal, limit } from "../persistence/db.mjs";
import { domainKey } from "../crypto/crypto.mjs";
import { privacyPolicy } from "./privacy.mjs";
import { iso } from "./util.mjs";
const auditKey = (r, what) => domainKey("account-deletion-v1", r, what);
const boundLink = (x, owner) =>
  x &&
  x.ownerId === owner &&
  ["google", "microsoft", "orcid"].includes(x.provider) &&
  /^[a-f0-9]{64}$/.test(x.subjectHash) &&
  x.$id === x.subjectHash.slice(0, 32);
export function accountDeletionStore(env, fetcher = fetch) {
  const secret = env.ACCOUNT_DELETION_USER_KEY,
    rowSecret = env.ACCOUNT_DELETION_ROW_KEY,
    endpoint = fixedUrl(env.APPWRITE_ENDPOINT);
  demand(
    env.APPWRITE_ENV === "sandbox" &&
      env.ACCOUNT_PROJECT_DEDICATED === "true" &&
      id(env.APPWRITE_PROJECT_ID) &&
      endpoint.pathname.replace(/\/$/, "") === "/v1" &&
      secret &&
      rowSecret &&
      secret !== rowSecret &&
      secret !== env.AUTH_SESSION_KEY &&
      secret !== env.NOTIFICATION_USER_READ_KEY &&
      id(env.STAFF_APPWRITE_PROJECT_ID) &&
      env.APPWRITE_PROJECT_ID !== env.STAFF_APPWRITE_PROJECT_ID,
    503,
    "account_deletion_config_required",
  );
  const db = privateDb(env, rowSecret, fetcher),
    t = {
      r: env.REGISTRATION_TABLE_ID,
      j: env.PRIVACY_TABLE_ID,
      v: env.REGISTRATION_REVISION_TABLE_ID,
      p: env.PAYMENT_TABLE_ID,
      d: env.DOCUMENT_TABLE_ID,
      l: env.AUTH_LINK_TABLE_ID,
      a: env.ADMIN_AUDIT_TABLE_ID,
      c: env.LIFECYCLE_TABLE_ID,
    };
  demand(
    Object.values(t).every(id) &&
      new Set(Object.values(t)).size === Object.values(t).length,
    503,
    "account_deletion_config_required",
  );
  const call = (owner, suffix = "", method = "GET", data) => {
    demand(id(owner), 400, "invalid_owner");
    return outbound(
      fetcher,
      endpoint.href.replace(/\/$/, "") + "/users/" + owner + suffix,
      {
        method,
        headers: {
          "X-Appwrite-Project": env.APPWRITE_PROJECT_ID,
          "X-Appwrite-Key": secret,
          "Content-Type": "application/json",
        },
        ...(data ? { body: JSON.stringify(data) } : {}),
      },
    );
  };
  const check = (res) => {
    demand(res.ok, 503, "account_deletion_upstream_unavailable");
    return res.body;
  };
  return {
    get: (k) => db.get(t.j, k),
    registration: (k) => db.get(t.r, k),
    payment: (k) => db.get(t.p, k),
    due: (now) =>
      db.list(
        t.j,
        [
          equal("eventId", env.EVENT_ID),
          equal("state", "COMPLETED"),
          {
            method: "equal",
            column: "accountDeletionState",
            values: ["REQUESTED", "LOCKED"],
          },
          {
            method: "lessThanEqual",
            column: "accountDeletionAfter",
            values: [iso(now)],
          },
          limit(1),
        ],
        1,
      ),
    async otherData(r) {
      const owner = equal("ownerId", r.ownerId);
      const [regs, revs, docs] = await Promise.all([
        db.list(t.r, [owner, limit(2)], 2),
        db.list(
          t.v,
          [
            owner,
            { method: "notEqual", column: "registrationId", values: [r.$id] },
            limit(1),
          ],
          1,
        ),
        db.list(t.d, [owner, limit(1)], 1),
      ]);
      return (
        regs.length !== 1 ||
        regs[0].$id !== r.$id ||
        regs[0].ownerId !== r.ownerId ||
        regs[0].eventId !== r.eventId ||
        revs.length > 0 ||
        docs.length > 0
      );
    },
    async user(owner) {
      const res = await call(owner);
      if (res.status === 404) return null;
      return check(res);
    },
    async disable(owner) {
      check(await call(owner, "/status", "PATCH", { status: false }));
      check(await call(owner, "/sessions", "DELETE"));
    },
    async links(owner) {
      const rows = await db.list(t.l, [equal("ownerId", owner), limit(4)], 4);
      demand(
        rows.length <= 3 && rows.every((x) => boundLink(x, owner)),
        409,
        "identity_mapping_mismatch",
      );
      return rows;
    },
    async deleteLink(owner, row) {
      const current = await db.get(t.l, row.$id);
      if (!current) return;
      demand(
        boundLink(current, owner) && current.subjectHash === row.subjectHash,
        409,
        "identity_mapping_mismatch",
      );
      await db.delete(t.l, row.$id);
    },
    async deleteUser(owner) {
      const res = await call(owner, "", "DELETE");
      if (res.status !== 404) check(res);
    },
    async transition(r, j, state, now, extra = {}) {
      await db.transaction(async (tx) => {
        await db.create(
          t.a,
          await auditKey(r.$id, state),
          {
            eventId: r.eventId,
            actorId: "system",
            action: "ACCOUNT_DELETION_" + state,
            registrationId: r.$id,
            reason: "Approved restricted participant account deletion",
            result: state,
            occurredAt: iso(now),
          },
          tx,
        );
        await db.patch(
          t.j,
          r.$id,
          { accountDeletionState: state, ...extra },
          tx,
        );
        await db.patch(t.r, r.$id, { accountDeletionState: state }, tx);
        if (state === "DELETED")
          await db.patch(t.c, r.$id, { reason: "Redacted" }, tx);
      });
    },
  };
}
export async function processAccountDeletion(store, job, env, now) {
  const policy = privacyPolicy(env),
    r = await store.registration(job.registrationId),
    j = r && (await store.get(r.$id));
  demand(
    env.ENABLE_ACCOUNT_DELETION === "true" &&
      env.ACCOUNT_PROJECT_DEDICATED === "true" &&
      policy?.allowAccountDeletion === true &&
      r &&
      j &&
      j.$id === r.$id &&
      j.ownerId === r.ownerId &&
      j.eventId === r.eventId &&
      r.eventId === env.EVENT_ID &&
      j.policyVersion === policy.version &&
      j.state === "COMPLETED" &&
      r.privacyState === "COMPLETED" &&
      j.deleteAccountRequested === true &&
      j.accountDeletionState === r.accountDeletionState &&
      ["REQUESTED", "LOCKED"].includes(j.accountDeletionState) &&
      id(j.approvedBy) &&
      id(j.authorizedBy) &&
      j.approvedBy !== j.authorizedBy &&
      j.redactedThrough === r.submittedVersion &&
      now >= Date.parse(j.accountDeletionAfter) &&
      now >= Date.parse(policy.redactionNotBefore) &&
      r.cancellationState === "CANCELLED_UNPAID" &&
      !r.attendanceAt &&
      !r.certificateId &&
      !r.paymentIncident &&
      !r.paymentRecoveryCount &&
      ["full-regular", "online"].includes(r.category) &&
      !(await store.payment(r.$id)) &&
      !(await store.otherData(r)),
    409,
    "account_deletion_manual_review",
  );
  const u = await store.user(r.ownerId);
  if (u)
    demand(
      u.$id === r.ownerId &&
        u.mfa === false &&
        Array.isArray(u.labels) &&
        u.labels.length === 0 &&
        typeof u.status === "boolean",
      409,
      "account_deletion_manual_review",
    );
  if (j.accountDeletionState === "REQUESTED") {
    // The approved intent is durable before disabling. Retry is safe if disable succeeded but response was lost.
    demand(u, 409, "account_deletion_manual_review");
    await store.disable(r.ownerId);
    const check = await store.user(r.ownerId);
    demand(
      check?.$id === r.ownerId && check.status === false,
      409,
      "account_disable_unconfirmed",
    );
    await store.transition(r, j, "LOCKED", now, {
      accountDeletionAfter: iso(now + 900000),
    });
    return;
  }
  // Delay after disabling to drain in-flight sessions and pending identity callbacks.
  demand(!u || u.status === false, 409, "account_disable_unconfirmed");
  for (const l of await store.links(r.ownerId))
    await store.deleteLink(r.ownerId, l);
  if (u) await store.deleteUser(r.ownerId);
  demand(
    !(await store.user(r.ownerId)) && !(await store.links(r.ownerId)).length,
    503,
    "account_deletion_unconfirmed",
  );
  await store.transition(r, j, "DELETED", now, { accountDeletedAt: iso(now) });
}
export async function runAccountDeletion(
  env,
  now,
  storeFactory = accountDeletionStore,
) {
  if (
    env.ENABLE_ACCOUNT_DELETION !== "true" ||
    !privacyPolicy(env)?.allowAccountDeletion
  )
    return { processed: 0 };
  const store = storeFactory(env);
  let processed = 0,
    errors = 0;
  for (const j of await store.due(now)) {
    try {
      await processAccountDeletion(store, j, env, now);
      processed++;
    } catch (e) {
      errors++;
      if (e instanceof Fault && e.status === 409)
        try {
          const r = await store.registration(j.registrationId),
            current = await store.get(j.registrationId);
          if (
            r &&
            current &&
            r.ownerId === j.ownerId &&
            r.eventId === env.EVENT_ID &&
            current.accountDeletionState === r.accountDeletionState &&
            ["REQUESTED", "LOCKED"].includes(current.accountDeletionState)
          )
            await store.transition(r, current, "MANUAL_REVIEW", now);
        } catch {}
    }
  }
  return { processed, errors };
}
