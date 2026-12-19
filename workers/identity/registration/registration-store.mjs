import {
  demand,
  id,
  Fault,
  fixedUrl,
  outbound,
} from "../../security/security.mjs";
import { privateDb } from "../../persistence/db.mjs";
import { domainKey } from "../../crypto/crypto.mjs";
import { emptyFields, fields } from "./registration-fields.mjs";

const hash = (...v) => domainKey(...v);
export const registrationId = (env, owner) =>
  hash("registration-v1", env.APPWRITE_PROJECT_ID, env.EVENT_ID, owner);
export const revisionId = (reg, version) => hash("revision-v1", reg, version);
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
export const MAX_VERSION = 200;
export const safeVersion = (v) =>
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
export async function snapshot(store, reg, owner, env) {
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
