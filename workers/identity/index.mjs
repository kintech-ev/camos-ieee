import {
  Fault,
  demand,
  jsonBody,
  id,
  fixedUrl,
} from "../security/security.mjs";
import { getAffiliations, validOrcid } from "../registration-payment/orcid.mjs";
import { identityStore } from "./appwrite.mjs";
import { durableState, IdentityState } from "./state.mjs";
import { random, keyed } from "../crypto/crypto.mjs";
import {
  providerConfig,
  authorizationUrl,
  exchangeProvider,
} from "./providers.mjs";
import { verifyCertificate, certificateStore } from "../admin/attendance.mjs";
import { drainStatusNotices, statusNoticeStore } from "./status-notices.mjs";
import { runAccountDeletion } from "./account-deletion.mjs";
import { runPrivacyQueue, privacyStore } from "./privacy.mjs";
import { drainNotifications, notificationStore } from "./notifications.mjs";
import { purgeSupersededDocuments, retentionStore } from "./retention.mjs";
import {
  handleRegistration,
  registrationStore,
} from "./registration/registration.mjs";
export { IdentityState };
const FLOW = "__Host-camos-flow",
  SESSION = "__Host-camos-session";
const FLOW_MS = 600000,
  OTP_MS = 300000,
  SESSION_MS = 12 * 3600000;
const providers = ["orcid", "google", "microsoft"];
const validAppwriteEnvironment = (env) =>
  env.APPWRITE_ENV === "sandbox" || env.APPWRITE_ENV === "production";
const clean = (v, max) => {
  demand(
    typeof v === "string" &&
      v.length <= max &&
      !/[\u0000-\u001f\u007f]/.test(v),
    400,
    "invalid_profile",
  );
  return v.trim();
};
const emailInput = (v) => {
  demand(
    typeof v === "string" &&
      v.length <= 254 &&
      /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(v) &&
      !/[\u0000-\u001f\u007f]/.test(v),
    400,
    "invalid_email",
  );
  return v.trim().toLowerCase();
};
const cookie = (name, value, age, sameSite = "Strict") =>
  name +
  "=" +
  encodeURIComponent(value) +
  "; Path=/; Secure; HttpOnly; SameSite=" +
  sameSite +
  "; Max-Age=" +
  Math.max(0, Math.floor(age));
function cookies(req) {
  const out = Object.create(null);
  for (const part of (req.headers.get("cookie") || "").split(";")) {
    const i = part.indexOf("=");
    if (i < 0) continue;
    const k = part.slice(0, i).trim();
    if (k !== FLOW && k !== SESSION) continue;
    demand(!Object.hasOwn(out, k), 400, "duplicate_cookie");
    try {
      out[k] = decodeURIComponent(part.slice(i + 1).trim());
    } catch {
      throw new Fault(400, "invalid_cookie");
    }
  }
  return out;
}
const headers = () =>
  new Headers({
    "Cache-Control": "no-store",
    Pragma: "no-cache",
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Strict-Transport-Security": "max-age=31536000",
    "Referrer-Policy": "no-referrer",
    "Content-Security-Policy":
      "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
    "Permissions-Policy":
      "camera=(), microphone=(), geolocation=(), payment=()",
  });
function json(body, status = 200, set = []) {
  const h = headers();
  h.set("Content-Type", "application/json; charset=utf-8");
  for (const c of set) h.append("Set-Cookie", c);
  return new Response(JSON.stringify(body), { status, headers: h });
}
function redirect(location, set = []) {
  const h = headers();
  h.set("Location", location);
  for (const c of set) h.append("Set-Cookie", c);
  return new Response(null, { status: 303, headers: h });
}
const exact = (body, keys) => {
  demand(
    Object.keys(body).length === keys.length &&
      keys.every((k) => Object.hasOwn(body, k)),
    400,
    "invalid_request",
  );
};
const profileOf = (a) => {
  const p = a.prefs?.camosProfile;
  return {
    name:
      typeof p?.name === "string"
        ? p.name.slice(0, 128)
        : String(a.name || "").slice(0, 128),
    institution:
      typeof p?.institution === "string" ? p.institution.slice(0, 180) : "",
    country: typeof p?.country === "string" ? p.country.slice(0, 100) : "",
  };
};
export function createAuthHandler({
  storeFactory = identityStore,
  stateFactory = durableState,
  providerExchange = exchangeProvider,
  affiliationFetcher = getAffiliations,
  registrationStoreFactory = registrationStore,
  now = () => Date.now(),
} = {}) {
  return async (req, env) => {
    let callback = false;
    try {
      const origin = fixedUrl(env.AUTH_ORIGIN);
      demand(
        origin.origin === env.AUTH_ORIGIN &&
          origin.pathname === "/" &&
          new URL(req.url).origin === origin.origin,
        403,
        "invalid_origin",
      );
      const url = new URL(req.url),
        path = url.pathname;
      if (!path.startsWith("/api/")) {
        demand(
          req.method === "GET" || req.method === "HEAD",
          405,
          "method_not_allowed",
        );
        demand(
          path === "/" ||
            [
              "/auth.js",
              "/registration.js",
              "/auth.css",
              "/verify.html",
              "/verify.js",
              "/logo.webp",
              "/photo.webp",
            ].includes(path),
          404,
          "not_found",
        );
        const asset = await env.ASSETS.fetch(
          new Request(new URL(path, origin), { method: req.method }),
        );
        const h = headers();
        h.set(
          "Content-Type",
          asset.headers.get("Content-Type") || "application/octet-stream",
        );
        return new Response(asset.body, { status: asset.status, headers: h });
      }
      demand(
        env.AUTH_ENABLED === "true" &&
          validAppwriteEnvironment(env) &&
          typeof env.AUTH_RATE_SECRET === "string" &&
          env.AUTH_RATE_SECRET.length >= 32,
        503,
        "identity_disabled",
      );
      const store = storeFactory(env),
        state = stateFactory(env),
        c = cookies(req);
      const flowId = c[FLOW];
      const flowKey =
        flowId && /^[A-Za-z0-9_-]{43}$/.test(flowId) ? "flow:" + flowId : null;
      const flowCookie = (f, ttl = FLOW_MS) =>
        cookie(FLOW, f, ttl / 1000, "Lax");
      const clearFlow = () => cookie(FLOW, "", 0, "Lax");
      const clearSession = () => cookie(SESSION, "", 0);
      const useFlow = async (op, data = {}) => {
        demand(flowKey, 400, "flow_expired");
        return state(flowKey, op, data, now());
      };
      const newFlow = async (data) => {
        const f = random();
        demand(
          (await state("flow:" + f, "new", data, now())).ok,
          503,
          "state_unavailable",
        );
        return f;
      };
      const limit = async (kind, value, max, window) => {
        const k = await keyed(env.AUTH_RATE_SECRET, kind + ":" + value);
        demand(
          (
            await state(
              "limit:" + kind + ":" + k,
              "rate",
              { max, window },
              now(),
            )
          ).ok,
          429,
          "rate_limited",
        );
      };
      const ip = req.headers.get("cf-connecting-ip") || "unknown";
      await limit("ip", ip, 2400, 600000);
      const existing = async () => {
        if (!c[SESSION]) return null;
        try {
          return await store.account(c[SESSION]);
        } catch (e) {
          if (e instanceof Fault && e.status === 401) return null;
          throw e;
        }
      };
      const authenticated = async () => {
        const a = await existing();
        demand(a, 401, "authentication_required");
        return a;
      };
      const establish = async (s, expectedOwner, expectedEmail) => {
        try {
          const a = await store.account(s.secret);
          demand(
            (!expectedOwner || a.$id === expectedOwner) &&
              (!expectedEmail || a.email.toLowerCase() === expectedEmail) &&
              a.mfa !== true,
            403,
            "identity_mismatch",
          );
          demand(Date.parse(s.expire) > now(), 401, "session_expired");
          return a;
        } catch (e) {
          try {
            await store.revoke(s.secret);
          } catch {}
          throw e;
        }
      };
      const sessionCookie = (s) =>
        cookie(
          SESSION,
          s.secret,
          Math.min(SESSION_MS, Date.parse(s.expire) - now()) / 1000,
        );
      const cb = path.match(
        /^\/api\/auth\/callback\/(orcid|google|microsoft)$/,
      );
      if (cb) {
        callback = true;
        demand(!(await existing()), 409, "sign_out_first");
        demand(
          req.method === "GET" && url.searchParams.getAll("state").length === 1,
          400,
          "invalid_callback",
        );
        const st = url.searchParams.get("state");
        demand(st && /^[A-Za-z0-9_-]{43}$/.test(st), 400, "invalid_callback");
        const f = await useFlow("take", {
          kind: "oauth",
          provider: cb[1],
          state: st,
        });
        demand(f.ok, 400, "invalid_callback");
        demand(
          !url.searchParams.has("error") &&
            url.searchParams.getAll("code").length === 1,
          400,
          "invalid_callback",
        );
        const proof = await providerExchange(
          providerConfig(cb[1], env),
          f.value,
          url.searchParams.get("code"),
          fetch,
          now(),
        );
        demand(proof.provider === cb[1], 401, "identity_mismatch");
        const link = await store.mapping(proof);
        if (link) {
          const s = await store.linkedSession(link.ownerId);
          await establish(s, link.ownerId);
          return redirect("/?status=signed-in", [
            sessionCookie(s),
            clearFlow(),
          ]);
        }
        const next = await newFlow({
          kind: "link",
          proof,
          until: now() + FLOW_MS,
        });
        return redirect("/?status=verify-contact", [flowCookie(next)]);
      }
      // All browser requests, including read APIs, reject cross-origin origins; mutations require exact Origin.
      if (req.headers.has("origin"))
        demand(
          req.headers.get("origin") === origin.origin,
          403,
          "origin_denied",
        );
      if (req.method === "POST" || req.method === "PATCH")
        demand(
          req.headers.get("origin") === origin.origin,
          403,
          "origin_denied",
        );
      if (path === "/api/certificates/verify") {
        demand(req.method === "POST", 405, "method_not_allowed");
        await limit("certificate-verify", ip, 15, 600000);
        return json(
          await verifyCertificate(
            certificateStore(env, env.REGISTRATION_ROW_KEY),
            await jsonBody(req, 1024),
            env,
          ),
        );
      }
      if (
        path === "/api/registration" ||
        path.startsWith("/api/registration/")
      ) {
        const a = await authenticated();
        await limit("registration", a.$id, 60, 600000);
        if (path === "/api/registration/evidence")
          await limit("evidence", a.$id, 5, 3600000);
        return json(
          await handleRegistration(
            req,
            env,
            a,
            c[SESSION],
            store,
            now(),
            registrationStoreFactory,
          ),
        );
      }
      if (path === "/api/auth/me" && req.method === "GET") {
        const a = await existing();
        let pending = null;
        if (!a && flowKey) {
          const f = await useFlow("read");
          if (f.ok && f.value.kind === "link") pending = f.value.proof.provider;
          if (f.ok && f.value.kind === "otp")
            return json({
              authenticated: false,
              pendingProvider: f.value.proof?.provider || null,
              otpPending: true,
            });
        }
        if (!a)
          return json(
            { authenticated: false, pendingProvider: pending },
            200,
            c[SESSION] ? [clearSession()] : [],
          );
        const links = await store.links(a.$id),
          profile = profileOf(a);
        if (!profile.name)
          profile.name = links.find((l) => l.displayName)?.displayName || "";
        return json({
          authenticated: true,
          email: a.email,
          profile,
          providers: links.map((l) => ({
            provider: l.provider,
            orcidId: l.provider === "orcid" ? l.orcidId : null,
            displayName: l.displayName,
          })),
        });
      }
      if (path === "/api/auth/oauth/start" && req.method === "POST") {
        const b = await jsonBody(req, 2048);
        exact(b, ["provider"]);
        demand(providers.includes(b.provider), 400, "unsupported_provider");
        demand(!(await existing()), 409, "sign_out_first");
        await limit("oauth", ip, 12, 600000);
        const cfg = providerConfig(b.provider, env);
        if (flowKey) await useFlow("clear");
        const data = {
          kind: "oauth",
          provider: b.provider,
          state: random(),
          nonce: random(),
          verifier: random(),
          until: now() + FLOW_MS,
        };
        const f = await newFlow(data);
        return json(
          { authorizationUrl: await authorizationUrl(cfg, data) },
          200,
          [flowCookie(f)],
        );
      }
      if (path === "/api/auth/email/start" && req.method === "POST") {
        const b = await jsonBody(req, 2048);
        exact(b, ["email", "link"]);
        const email = emailInput(b.email);
        demand(
          typeof b.link === "boolean" && !(await existing()),
          409,
          "sign_out_first",
        );
        await limit("email-ip", ip, 8, 600000);
        await limit("email", email, 3, 900000);
        let proof = null;
        if (b.link) {
          const f = await useFlow("take", { kind: "link" });
          demand(f.ok, 400, "link_expired");
          proof = f.value.proof;
        } else if (flowKey) await useFlow("clear");
        const t = await store.sendOtp(email);
        const expiry = Math.min(now() + OTP_MS, t.expire);
        demand(expiry > now(), 503, "otp_unavailable");
        const f = await newFlow({
          kind: "otp",
          tokenId: t.tokenId,
          email,
          proof,
          attempts: 0,
          until: expiry,
        });
        return json({ sent: true }, 200, [flowCookie(f, expiry - now())]);
      }
      if (path === "/api/auth/email/verify" && req.method === "POST") {
        const b = await jsonBody(req, 2048);
        exact(b, ["code"]);
        demand(
          typeof b.code === "string" && /^\d{6}$/.test(b.code),
          400,
          "invalid_code",
        );
        demand(!(await existing()), 409, "sign_out_first");
        await limit("verify-ip", ip, 30, 600000);
        const claim = random(),
          f = await useFlow("otp-claim", { claim });
        demand(f.ok, 401, "invalid_or_expired_code");
        let s;
        try {
          s = await store.redeemOtp(f.value.tokenId, b.code);
        } catch (e) {
          if (e instanceof Fault && e.status === 401)
            await useFlow("otp-release", { claim });
          else await useFlow("clear");
          throw e;
        }
        try {
          const a = await establish(s, null, f.value.email);
          if (f.value.proof) await store.link(f.value.proof, a.$id);
          await useFlow("clear");
          return json({ authenticated: true }, 200, [
            sessionCookie(s),
            clearFlow(),
          ]);
        } catch (e) {
          try {
            await store.revoke(s.secret);
          } catch {}
          await useFlow("clear");
          throw e;
        }
      }
      if (path === "/api/auth/logout" && req.method === "POST") {
        const b = await jsonBody(req, 2048);
        exact(b, []);
        if (c[SESSION]) await store.revoke(c[SESSION]);
        if (flowKey) await useFlow("clear");
        return json({ signedOut: true }, 200, [clearSession(), clearFlow()]);
      }
      if (path === "/api/auth/profile" && req.method === "POST") {
        const account = await authenticated();
        await limit("profile", account.$id, 30, 600000);
        const b = await jsonBody(req, 4096);
        exact(b, ["name", "institution", "country"]);
        const profile = {
          name: clean(b.name, 128),
          institution: clean(b.institution, 180),
          country: clean(b.country, 100),
        };
        demand(profile.name && profile.country, 400, "invalid_profile");
        await store.saveProfile(c[SESSION], profile);
        return json({ profile });
      }
      if (path === "/api/auth/affiliations" && req.method === "GET") {
        const a = await authenticated();
        await limit("affiliation", a.$id, 5, 600000);
        const l = (await store.links(a.$id)).find(
          (x) => x.provider === "orcid",
        );
        return json({
          suggestions:
            l && validOrcid(l.orcidId)
              ? await affiliationFetcher(
                  { orcidVerified: true, orcidId: l.orcidId },
                  env,
                )
              : [],
        });
      }
      if (path === "/api/auth/payment-jwt")
        throw new Fault(503, "payment_not_enabled");
      throw new Fault(404, "not_found");
    } catch (e) {
      if (callback) return redirect("/?status=auth-failed");
      return json(
        { error: e instanceof Fault ? e.code : "identity_unavailable" },
        e instanceof Fault ? e.status : 503,
      );
    }
  };
}
export const identityCronTasks = {
  "*/5 * * * *": "receipts",
  "1-59/10 * * * *": "retention",
  "2-59/10 * * * *": "privacy",
  "3-59/10 * * * *": "accounts",
  "4-59/5 * * * *": "notices",
};
export async function scheduledIdentity(env, now = Date.now(), task) {
  const enabled = {
    receipts: env.ENABLE_RECEIPT_QUEUE === "true",
    retention: env.ENABLE_DOCUMENT_RETENTION === "true",
    privacy: env.ENABLE_PRIVACY_PROCESSOR === "true",
    accounts: env.ENABLE_ACCOUNT_DELETION === "true",
    notices: env.ENABLE_STATUS_NOTICES === "true",
  };
  demand(Object.hasOwn(enabled, task ?? ""), 503, "unknown_schedule_task");
  if (!enabled[task]) return {};
  demand(
    validAppwriteEnvironment(env) && id(env.EVENT_ID),
    503,
    "sandbox_only",
  );
  const state = durableState(env),
    key = "identity-cron:" + env.EVENT_ID,
    claim = random();
  // Serialize privacy, account deletion and outbound notices even across cron triggers.
  if (!(await state(key, "lease", { claim, until: now + 600000 }, now)).ok)
    return {};
  try {
    if (task === "receipts")
      return {
        notifications: await drainNotifications({
          env,
          store: notificationStore(env),
          now,
        }),
      };
    if (task === "retention") {
      const cursorKey = "retention-cursor:" + env.EVENT_ID,
        previous = await state(cursorKey, "read", {}, now);
      const retention = await purgeSupersededDocuments({
        env,
        store: retentionStore(env),
        now,
        cursor: previous?.value?.cursor ?? null,
      });
      await state(cursorKey, "clear", {}, now);
      if (retention.next)
        await state(
          cursorKey,
          "new",
          {
            kind: "retention-cursor",
            cursor: retention.next,
            until: now + 86400000,
          },
          now,
        );
      return { retention };
    }
    if (task === "privacy")
      return {
        privacy: await runPrivacyQueue(
          privacyStore(env, env.RETENTION_ROW_KEY),
          env,
          now,
        ),
      };
    if (task === "accounts")
      return { accountDeletion: await runAccountDeletion(env, now) };
    if (task === "notices")
      return {
        notices: await drainStatusNotices({
          env,
          store: statusNoticeStore(env),
          now,
        }),
      };
    return {};
  } finally {
    await state(key, "release", { claim }, Date.now());
  }
}
export default {
  fetch: createAuthHandler(),
  scheduled(event, env, ctx) {
    ctx.waitUntil(
      scheduledIdentity(env, Date.now(), identityCronTasks[event.cron]),
    );
  },
};
