// Private Appwrite TablesDB adapter. All paths are constructed from validated identifiers.
import {
  demand,
  id,
  fixedUrl,
  outbound,
  Fault,
} from "../registration-payment/security.mjs";
export const equal = (column, value) => ({
  method: "equal",
  column,
  values: [value],
});
export const order = (column, desc = false) => ({
  method: desc ? "orderDesc" : "orderAsc",
  column,
});
export const limit = (n) => ({ method: "limit", values: [n] });
export function privateDb(env, key, fetcher = fetch) {
  const u = fixedUrl(env.APPWRITE_ENDPOINT);
  demand(
    u.pathname.replace(/\/$/, "") === "/v1" &&
      id(env.APPWRITE_PROJECT_ID) &&
      id(env.APPWRITE_DATABASE_ID) &&
      typeof key === "string" &&
      key,
    503,
    "storage_config_required",
  );
  const base = u.href.replace(/\/$/, "") + "/tablesdb";
  const call = (path, method = "GET", data) =>
    outbound(fetcher, base + path, {
      method,
      headers: {
        "X-Appwrite-Project": env.APPWRITE_PROJECT_ID,
        "X-Appwrite-Key": key,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      ...(data === undefined ? {} : { body: JSON.stringify(data) }),
    });
  const root = (t) => {
    demand(id(t), 503, "invalid_table_config");
    return "/" + env.APPWRITE_DATABASE_ID + "/tables/" + t + "/rows";
  };
  const path = (t, r) => {
    demand(id(r), 400, "invalid_id");
    return root(t) + "/" + r;
  };
  const check = (r) => {
    if (r.status === 409) throw new Fault(409, "storage_conflict");
    demand(r.ok, 503, "storage_unavailable");
    return r.body;
  };
  const db = {
    async get(t, r) {
      const x = await call(path(t, r));
      if (x.status === 404) return null;
      return check(x);
    },
    async list(t, queries, max) {
      const qs = new URLSearchParams();
      for (const q of queries) qs.append("queries[]", JSON.stringify(q));
      const a = check(await call(root(t) + "?" + qs));
      demand(
        Array.isArray(a.rows) && a.rows.length <= max,
        503,
        "storage_mismatch",
      );
      return a.rows;
    },
    async create(t, r, data, tx) {
      return check(
        await call(root(t), "POST", {
          rowId: r,
          data,
          permissions: [],
          ...(tx ? { transactionId: tx } : {}),
        }),
      );
    },
    async delete(t, r, tx) {
      const row = path(t, r);
      if (tx) {
        demand(id(tx), 503, "storage_mismatch");
        return check(
          await call("/transactions/" + tx + "/operations", "POST", {
            operations: [
              {
                action: "delete",
                databaseId: env.APPWRITE_DATABASE_ID,
                tableId: t,
                rowId: r,
              },
            ],
          }),
        );
      }
      return check(await call(row, "DELETE"));
    },
    async patch(t, r, data, tx) {
      return check(
        await call(path(t, r), "PATCH", {
          data,
          ...(tx ? { transactionId: tx } : {}),
        }),
      );
    },
    async transaction(work) {
      const tx = check(await call("/transactions", "POST", { ttl: 60 }));
      demand(id(tx.$id), 503, "storage_mismatch");
      try {
        await work(tx.$id);
        await check(
          await call("/transactions/" + tx.$id, "PATCH", { commit: true }),
        );
      } catch (e) {
        try {
          await call("/transactions/" + tx.$id, "PATCH", { rollback: true });
        } catch {}
        throw e;
      }
    },
  };
  return db;
}
