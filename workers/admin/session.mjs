import { Fault, demand, jsonBody } from "../registration-payment/security.mjs";
import { random } from "../identity/crypto.mjs";
import { exact } from "./validate.mjs";

export const FLOW = "__Host-camos-staff-flow";
export const SESSION = "__Host-camos-staff-session";

export const cookie = (name, value, age) =>
  name +
  "=" +
  encodeURIComponent(value) +
  "; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=" +
  Math.max(0, Math.floor(age));

export function readCookies(req) {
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

export function createStaffSession({
  req,
  c,
  state,
  staff,
  limit,
  ip,
  fresh,
  json,
}) {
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
  async function handle(path) {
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
    return null;
  }
  return { handle, current, clearOld };
}
