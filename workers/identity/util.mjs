import {
  demand,
  id,
  fixedUrl,
  outbound,
} from "../registration-payment/security.mjs";

export const iso = (n) => new Date(n).toISOString();

export const address = (v) =>
  typeof v === "string" &&
  v.length <= 254 &&
  /^[^\s@<>(),;:"\\]+@[^\s@<>(),;:"\\]+\.[^\s@<>(),;:"\\]+$/.test(v) &&
  !/[\u0000-\u001f\u007f]/.test(v);

export function userReader(env, key, fetcher, invalidCode) {
  const base = fixedUrl(env.APPWRITE_ENDPOINT).href.replace(/\/$/, "");
  return async (k) => {
    demand(id(k), 503, invalidCode);
    const r = await outbound(fetcher, base + "/users/" + k, {
      headers: {
        "X-Appwrite-Project": env.APPWRITE_PROJECT_ID,
        "X-Appwrite-Key": key,
      },
    });
    if (r.status === 404) return null;
    demand(r.ok && r.body.$id === k, 503, "notification_identity_unavailable");
    return r.body;
  };
}
