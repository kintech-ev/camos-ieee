import {
  demand,
  id,
  fixedUrl,
  outbound,
} from "../registration-payment/security.mjs";
import { random, hexDigest } from "../identity/crypto.mjs";
// High-privilege role managers are provisioned only outside the application.
export const assignableRoles = Object.freeze([
  "camos-registration-manager",
  "camos-document-reviewer",
  "camos-scientific-chair",
  "camos-finance-manager",
  "camos-attendance-manager",
  "camos-privacy-manager",
]);
const protectedRoles = ["camos-role-manager", "camos-administrator"];
const same = (a, b) =>
  JSON.stringify([...a].sort()) === JSON.stringify([...b].sort());
export function roleStore(env, fetcher = fetch) {
  const u = fixedUrl(env.STAFF_APPWRITE_ENDPOINT);
  demand(
    ["sandbox", "production"].includes(env.APPWRITE_ENV) &&
      u.pathname.replace(/\/$/, "") === "/v1" &&
      id(env.STAFF_APPWRITE_PROJECT_ID) &&
      env.STAFF_APPWRITE_PROJECT_ID !== env.APPWRITE_PROJECT_ID &&
      typeof env.STAFF_ROLE_KEY === "string" &&
      env.STAFF_ROLE_KEY &&
      env.STAFF_ROLE_KEY !== env.STAFF_AUTH_KEY,
    503,
    "role_config_required",
  );
  const call = async (k, method = "GET", body) => {
    demand(id(k), 400, "invalid_staff_id");
    const r = await outbound(
      fetcher,
      u.href.replace(/\/$/, "") +
        "/users/" +
        k +
        (method === "PUT" ? "/labels" : ""),
      {
        method,
        headers: {
          "X-Appwrite-Project": env.STAFF_APPWRITE_PROJECT_ID,
          "X-Appwrite-Key": env.STAFF_ROLE_KEY,
          "Content-Type": "application/json",
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
      },
    );
    demand(r.ok, 404, "staff_not_available");
    return r.body;
  };
  return {
    get: (k) => call(k),
    set: (k, labels) => call(k, "PUT", { labels }),
  };
}
function eligible(u, k) {
  return (
    u?.$id === k &&
    u.status === true &&
    u.emailVerification === true &&
    u.mfa === true &&
    Array.isArray(u.labels) &&
    u.labels.every((x) => typeof x === "string") &&
    !u.labels.some((x) => protectedRoles.includes(x))
  );
}
export async function inspectRoles(roles, k, actor) {
  demand(id(k) && k !== actor.id, 403, "protected_staff_account");
  const u = await roles.get(k);
  demand(eligible(u, k), 409, "protected_or_unverified_staff");
  return {
    id: k,
    name: String(u.name ?? "").slice(0, 128),
    email: String(u.email ?? "").slice(0, 254),
    roles: u.labels.filter((x) => assignableRoles.includes(x)),
    assignableRoles,
  };
}
export async function updateRoles({ roles, k, actor, body, env, store, now }) {
  demand(
    Object.keys(body).length === 3 &&
      Array.isArray(body.roles) &&
      Array.isArray(body.expected) &&
      body.roles.length <= assignableRoles.length &&
      body.expected.length <= assignableRoles.length &&
      new Set(body.roles).size === body.roles.length &&
      new Set(body.expected).size === body.expected.length &&
      [...body.roles, ...body.expected].every((x) =>
        assignableRoles.includes(x),
      ) &&
      typeof body.reason === "string" &&
      body.reason.trim().length >= 5 &&
      body.reason.length <= 500 &&
      !/[\u0000-\u001f\u007f]/.test(body.reason),
    400,
    "invalid_role_request",
  );
  const view = await inspectRoles(roles, k, actor);
  demand(
    same(view.roles, body.expected) && !same(view.roles, body.roles),
    409,
    "roles_changed",
  );
  const current = await roles.get(k);
  demand(
    eligible(current, k) &&
      same(
        current.labels.filter((x) => assignableRoles.includes(x)),
        view.roles,
      ),
    409,
    "roles_changed",
  );
  const next = [
    ...current.labels.filter((x) => !assignableRoles.includes(x)),
    ...body.roles,
  ];
  const token = (
    await hexDigest(JSON.stringify(["role-change", k, actor.id, random()]))
  ).slice(0, 32);
  const record = (action, result) => ({
    eventId: env.EVENT_ID,
    actorId: actor.id,
    action,
    registrationId: null,
    reason: ("Staff " + k + " · " + body.reason.trim()).slice(0, 500),
    result,
    occurredAt: new Date(now).toISOString(),
  });
  // The two projects cannot participate in one DB transaction. A durable intent
  // precedes any mutation; an ambiguous outcome must be reconciled, not hidden.
  await store.record(token, record("STAFF_ROLE_INTENT", token));
  const changed = await roles.set(k, next);
  demand(
    changed.$id === k &&
      Array.isArray(changed.labels) &&
      same(changed.labels, next),
    503,
    "role_update_needs_reconciliation",
  );
  await store.record(
    (await hexDigest(JSON.stringify([token, "complete"]))).slice(0, 32),
    record("STAFF_ROLE_CHANGED", token),
  );
  return { updated: true, roles: body.roles };
}
