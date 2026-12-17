import {
  Fault,
  demand,
  id,
  fixedUrl,
  jsonBody,
} from "../registration-payment/security.mjs";
import { IdentityState, durableState } from "../identity/state.mjs";
import { random, keyed } from "../identity/crypto.mjs";
import { staffStore } from "./auth.mjs";
import { adminOperations, adminStore } from "./operations.mjs";
export { IdentityState };
const FLOW = "__Host-camos-staff-flow",
  SESSION = "__Host-camos-staff-session";
const cookie = (name, value, age) =>
  name +
  "=" +
  encodeURIComponent(value) +
  "; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=" +
  Math.max(0, Math.floor(age));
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
function readCookies(req) {
  const c = Object.create(null);
  for (const part of (req.headers.get("cookie") || "").split(";")) {
    const i = part.indexOf("=");
    if (i < 0) continue;
    const k = part.slice(0, i).trim();
    if (![FLOW, SESSION].includes(k)) continue;
    demand(!Object.hasOwn(c, k), 400, "invalid_cookie");
    try {
      c[k] = decodeURIComponent(part.slice(i + 1).trim());
    } catch {
      throw new Fault(400, "invalid_cookie");
    }
  }
  return c;
}
const exact = (b, k) =>
  Object.keys(b).length === k.length && k.every((x) => Object.hasOwn(b, x));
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
      demand(
        env.ADMIN_ENABLED === "true" &&
          env.APPWRITE_ENV === "sandbox" &&
          typeof env.ADMIN_RATE_SECRET === "string" &&
          env.ADMIN_RATE_SECRET.length >= 32 &&
          id(env.STAFF_APPWRITE_PROJECT_ID) &&
          id(env.APPWRITE_PROJECT_ID) &&
          env.STAFF_APPWRITE_PROJECT_ID !== env.APPWRITE_PROJECT_ID,
        503,
        "staff_disabled",
      );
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
      await limit("ip", ip, 120, 600000);
      const flowKey =
        c[FLOW] && /^[A-Za-z0-9_-]{43}$/.test(c[FLOW])
          ? "staff-flow:" + c[FLOW]
          : null;
      const flow = async (op, data = {}) => {
        demand(flowKey, 401, "staff_auth_failed");
        return state(flowKey, op, data, fresh());
      };
      const createFlow = async (data) => {
        const f = random();
        demand(
          (await state("staff-flow:" + f, "new", data, fresh())).ok,
          503,
          "staff_state_unavailable",
        );
        return cookie(FLOW, f, (data.until - fresh()) / 1000);
      };
      async function clearOld() {
        if (!flowKey) return;
        const x = await flow("take", { kind: "staff-mfa" });
        if (x.ok && x.value.secret) {
          try {
            await staff.revoke(x.value.secret);
          } catch {}
        }
        await flow("clear");
      }
      const current = async () => {
        if (!c[SESSION]) return null;
        try {
          return await staff.account(c[SESSION]);
        } catch (e) {
          if (e instanceof Fault && e.status === 401) return null;
          throw e;
        }
      };
      if (path === "/api/staff/me" && req.method === "GET") {
        const a = await current();
        if (a) return json({ authenticated: true, staff: a });
        const f = flowKey ? await flow("read") : null;
        return json(
          {
            authenticated: false,
            step:
              f?.value?.kind === "staff-mfa"
                ? "totp"
                : f?.value?.kind === "staff-otp"
                  ? "email"
                  : "start",
          },
          200,
          c[SESSION] ? [cookie(SESSION, "", 0)] : [],
        );
      }
      if (path === "/api/staff/start" && req.method === "POST") {
        demand(!(await current()), 409, "sign_out_first");
        const b = await jsonBody(req, 1024);
        demand(
          exact(b, ["email"]) &&
            typeof b.email === "string" &&
            b.email.length <= 254 &&
            /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(b.email),
          400,
          "invalid_request",
        );
        const email = b.email.toLowerCase();
        await limit("start-ip", ip, 6, 600000);
        await limit("email", email, 3, 900000);
        await clearOld();
        const t = await staff.begin(email);
        // No indication of account existence. Unknown/disabled staff receive no email.
        const f = await createFlow({
          kind: "staff-otp",
          ...(t || {}),
          attempts: 0,
          until: Math.min(fresh() + 300000, t?.expire ?? Infinity),
        });
        return json({ sent: true }, 200, [f]);
      }
      if (
        ["/api/staff/verify-email", "/api/staff/verify-totp"].includes(path) &&
        req.method === "POST"
      ) {
        demand(!(await current()), 409, "sign_out_first");
        const b = await jsonBody(req, 1024);
        demand(
          exact(b, ["code"]) &&
            typeof b.code === "string" &&
            /^\d{6}$/.test(b.code),
          400,
          "invalid_request",
        );
        await limit("verify-ip", ip, 30, 600000);
        const kind = path.endsWith("verify-email") ? "staff-otp" : "staff-mfa",
          old = await flow("read");
        demand(old.ok && old.value.kind === kind, 401, "staff_auth_failed");
        const claim = random(),
          x = await flow("otp-claim", { claim });
        demand(x.ok && x.value.kind === kind, 401, "staff_auth_failed");
        try {
          if (kind === "staff-otp") {
            demand(x.value.owner && x.value.tokenId, 401, "staff_auth_failed");
            const m = await staff.redeem(x.value, b.code);
            await flow("clear");
            let f;
            try {
              f = await createFlow({
                ...m,
                kind: "staff-mfa",
                attempts: 0,
                until: Math.min(fresh() + 300000, m.expire),
              });
            } catch (e) {
              try {
                await staff.revoke(m.secret);
              } catch {}
              throw e;
            }
            return json({ step: "totp" }, 200, [f]);
          }
          const a = await staff.finish(x.value, b.code);
          await flow("clear");
          return json({ authenticated: true }, 200, [
            cookie(SESSION, x.value.secret, (a.expires - fresh()) / 1000),
            cookie(FLOW, "", 0),
          ]);
        } catch (e) {
          if (kind === "staff-mfa" && x.value.attempts >= 5 && x.value.secret) {
            try {
              await staff.revoke(x.value.secret);
            } catch {}
          }
          await flow("otp-release", { claim });
          throw e;
        }
      }
      if (path === "/api/staff/logout" && req.method === "POST") {
        const b = await jsonBody(req, 1024);
        demand(exact(b, []), 400, "invalid_request");
        if (c[SESSION]) await staff.revoke(c[SESSION]);
        await clearOld();
        return json({ signedOut: true }, 200, [
          cookie(SESSION, "", 0),
          cookie(FLOW, "", 0),
        ]);
      }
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
