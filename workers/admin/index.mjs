import {
  Fault,
  demand,
  id,
  fixedUrl,
} from "../registration-payment/security.mjs";
import { IdentityState, durableState } from "../identity/state.mjs";
import { random, keyed } from "../identity/crypto.mjs";
import { staffStore } from "./auth.mjs";
import { adminOperations, adminStore } from "./operations.mjs";
import { createStaffSession, readCookies } from "./session.mjs";
export { IdentityState };
const headers = () =>
  new Headers({
    "Cache-Control": "no-store",
    Pragma: "no-cache",
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "no-referrer",
    "Strict-Transport-Security": "max-age=31536000",
    "Content-Security-Policy":
      "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
    "Permissions-Policy":
      "camera=(), microphone=(), geolocation=(), payment=()",
  });
function json(body, status = 200, cookies = []) {
  const h = headers();
  h.set("Content-Type", "application/json; charset=utf-8");
  for (const c of cookies) h.append("Set-Cookie", c);
  return new Response(JSON.stringify(body), { status, headers: h });
}
export function validateStaffEnvironment(env) {
  if (!["sandbox", "production"].includes(env.APPWRITE_ENV)) return false;
  return (
    env.ADMIN_ENABLED === "true" &&
    typeof env.ADMIN_RATE_SECRET === "string" &&
    env.ADMIN_RATE_SECRET.length >= 32 &&
    typeof env.STAFF_APPWRITE_ENDPOINT === "string" &&
    env.STAFF_APPWRITE_ENDPOINT.length > 0 &&
    typeof env.STAFF_AUTH_KEY === "string" &&
    env.STAFF_AUTH_KEY.length > 0 &&
    id(env.STAFF_APPWRITE_PROJECT_ID) &&
    id(env.APPWRITE_PROJECT_ID) &&
    env.STAFF_APPWRITE_PROJECT_ID !== env.APPWRITE_PROJECT_ID
  );
}
export function createAdminHandler({
  staffFactory = staffStore,
  stateFactory = durableState,
  storeFactory = adminStore,
  operations = adminOperations,
  now = () => Date.now(),
} = {}) {
  return async (req, env) => {
    try {
      const origin = fixedUrl(env.ADMIN_ORIGIN);
      demand(
        origin.origin === env.ADMIN_ORIGIN &&
          origin.origin !== fixedUrl(env.PARTICIPANT_ORIGIN).origin &&
          new URL(req.url).origin === origin.origin,
        403,
        "invalid_origin",
      );
      const path = new URL(req.url).pathname;
      if (!path.startsWith("/api/")) {
        demand(
          ["GET", "HEAD"].includes(req.method) &&
            ["/", "/admin.js", "/admin.css", "/logo.webp"].includes(path),
          404,
          "not_found",
        );
        const a = await env.ASSETS.fetch(
            new Request(new URL(path, origin), { method: req.method }),
          ),
          h = headers();
        h.set(
          "Content-Type",
          a.headers.get("Content-Type") || "application/octet-stream",
        );
        return new Response(a.body, { status: a.status, headers: h });
      }
      demand(validateStaffEnvironment(env), 503, "staff_disabled");
      if (req.headers.has("sec-fetch-site"))
        demand(
          ["same-origin", "none"].includes(req.headers.get("sec-fetch-site")),
          403,
          "origin_denied",
        );
      if (req.headers.has("origin") || req.method !== "GET")
        demand(
          req.headers.get("origin") === origin.origin,
          403,
          "origin_denied",
        );
      const state = stateFactory(env),
        staff = staffFactory(env),
        c = readCookies(req),
        ip = req.headers.get("cf-connecting-ip") || "unknown",
        fresh = () => now();
      const limit = async (k, v, max, window) => {
        const key = await keyed(env.ADMIN_RATE_SECRET, k + ":" + v);
        demand(
          (await state("staff-limit:" + key, "rate", { max, window }, fresh()))
            .ok,
          429,
          "rate_limited",
        );
      };
      await limit("ip", ip, 600, 600000);
      const session = createStaffSession({
        req,
        c,
        state,
        staff,
        limit,
        ip,
        fresh,
        json,
      });
      const { current } = session;
      const handled = await session.handle(path);
      if (handled) return handled;
      const a = await current();
      demand(a, 401, "staff_auth_failed");
      await limit("staff", a.id, 100, 600000);
      let result;
      // Serialize administrative state changes (including imports) by event. The
      // database transaction is still the durable correctness/audit boundary.
      if (
        req.method === "POST" &&
        path.startsWith("/api/admin/") &&
        path !== "/api/admin/papers/preview"
      ) {
        demand(id(env.EVENT_ID), 503, "admin_storage_config_required");
        const lock = "admin-event:" + env.EVENT_ID,
          claim = random();
        demand(
          (
            await state(
              lock,
              "lease",
              { claim, until: fresh() + 600000 },
              fresh(),
            )
          ).ok,
          409,
          "administrative_change_in_progress",
        );
        try {
          result = await operations(req, env, a, fresh(), storeFactory(env));
        } finally {
          await state(lock, "release", { claim }, fresh());
        }
      } else result = await operations(req, env, a, fresh(), storeFactory(env));
      if (result instanceof Response) {
        const h = headers();
        for (const k of ["Content-Disposition", "Content-Type"])
          if (result.headers.has(k)) h.set(k, result.headers.get(k));
        return new Response(result.body, { status: result.status, headers: h });
      }
      return json(result);
    } catch (e) {
      return json(
        { error: e instanceof Fault ? e.code : "staff_unavailable" },
        e instanceof Fault ? e.status : 503,
      );
    }
  };
}
export default { fetch: createAdminHandler() };
