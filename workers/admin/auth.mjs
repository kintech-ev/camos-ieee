// Independent staff identity project. Never trusts a participant cookie, email or client role.
import {
  Fault,
  demand,
  id,
  fixedUrl,
  outbound,
} from "../registration-payment/security.mjs";
export const roleLabels = Object.freeze({
  "camos-registration-manager": ["registrations.read", "registrations.contact"],
  "camos-document-reviewer": ["eligibility.read", "eligibility.review"],
  "camos-scientific-chair": ["papers.read", "papers.import", "papers.review"],
  "camos-finance-manager": [
    "finance.read",
    "finance.quote",
    "finance.hold",
    "finance.refund.review",
    "finance.refund.authorize",
    "finance.reconcile",
  ],
  "camos-privacy-manager": [
    "registrations.read",
    "registrations.contact",
    "privacy.review",
    "privacy.authorize",
  ],
  "camos-role-manager": ["staff.roles.read", "staff.roles.write"],
  "camos-attendance-manager": [
    "registrations.read",
    "attendance.record",
    "certificate.issue",
  ],
  "camos-administrator": ["registrations.read", "settings.read", "audit.read"],
});
export const permissions = (labels) => [
  ...new Set(
    (Array.isArray(labels) ? labels : [])
      .filter((l) => Object.hasOwn(roleLabels, l))
      .flatMap((l) => roleLabels[l]),
  ),
];
const verifiedUser = (u) =>
  u &&
  id(u.$id) &&
  typeof u.email === "string" &&
  u.status === true &&
  u.emailVerification === true &&
  u.mfa === true &&
  permissions(u.labels).length > 0;
export function staffStore(env, fetcher = fetch, now = () => Date.now()) {
  const url = fixedUrl(env.STAFF_APPWRITE_ENDPOINT);
  demand(
    ["sandbox", "production"].includes(env.APPWRITE_ENV) &&
      url.pathname.replace(/\/$/, "") === "/v1" &&
      id(env.STAFF_APPWRITE_PROJECT_ID) &&
      id(env.APPWRITE_PROJECT_ID) &&
      env.STAFF_APPWRITE_PROJECT_ID !== env.APPWRITE_PROJECT_ID &&
      env.STAFF_AUTH_KEY,
    503,
    "staff_config_required",
  );
  const base = url.href.replace(/\/$/, "");
  const call = (path, method = "GET", data, session = null) =>
    outbound(fetcher, base + path, {
      method,
      headers: {
        "X-Appwrite-Project": env.STAFF_APPWRITE_PROJECT_ID,
        ...(session
          ? { "X-Appwrite-Session": session }
          : { "X-Appwrite-Key": env.STAFF_AUTH_KEY }),
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      ...(data === undefined ? {} : { body: JSON.stringify(data) }),
    });
  const check = (r) => {
    if ([400, 401, 403, 404].includes(r.status))
      throw new Fault(401, "staff_auth_failed");
    demand(r.ok, 503, "staff_identity_unavailable");
    return r.body;
  };
  return {
    async begin(email) {
      const q = new URLSearchParams();
      q.append(
        "queries[]",
        JSON.stringify({ method: "equal", column: "email", values: [email] }),
      );
      q.append("queries[]", JSON.stringify({ method: "limit", values: [2] }));
      const r = await call("/users?" + q);
      demand(
        r.ok && Array.isArray(r.body.users),
        503,
        "staff_identity_unavailable",
      );
      const u = r.body.users.length === 1 ? r.body.users[0] : null;
      // No unauthorized staff signup. Only pre-provisioned, labelled and MFA-enabled accounts.
      if (!verifiedUser(u) || u.email.toLowerCase() !== email) return null;
      const t = check(
        await call("/account/tokens/email", "POST", { userId: u.$id, email }),
      );
      demand(
        id(t.$id) && Number.isFinite(Date.parse(t.expire)),
        502,
        "invalid_staff_token",
      );
      return {
        owner: u.$id,
        email,
        tokenId: t.$id,
        expire: Date.parse(t.expire),
      };
    },
    async redeem(flow, code) {
      demand(id(flow.owner) && id(flow.tokenId), 401, "staff_auth_failed");
      const s = check(
        await call("/account/sessions/token", "POST", {
          tokenId: flow.tokenId,
          secret: code,
        }),
      );
      demand(
        typeof s.secret === "string" &&
          s.secret.length > 0 &&
          s.secret.length <= 2048,
        502,
        "invalid_staff_session",
      );
      try {
        demand(s.userId === flow.owner, 401, "staff_auth_failed");
        const u = check(await call("/users/" + flow.owner));
        demand(
          verifiedUser(u) &&
            u.$id === flow.owner &&
            u.email.toLowerCase() === flow.email,
          401,
          "staff_auth_failed",
        );
        const challenge = check(
          await call(
            "/account/mfa/challenges",
            "POST",
            { factor: "totp" },
            s.secret,
          ),
        );
        demand(
          id(challenge.$id) &&
            Number.isFinite(Date.parse(s.expire)) &&
            Date.parse(s.expire) > now(),
          502,
          "invalid_staff_challenge",
        );
        return {
          secret: s.secret,
          owner: flow.owner,
          email: flow.email,
          challengeId: challenge.$id,
          expire: Date.parse(s.expire),
        };
      } catch (e) {
        try {
          await this.revoke(s.secret);
        } catch {}
        throw e;
      }
    },
    async finish(flow, code) {
      demand(
        id(flow.challengeId) && typeof flow.secret === "string",
        401,
        "staff_auth_failed",
      );
      await check(
        await call(
          "/account/mfa/challenges",
          "PUT",
          { challengeId: flow.challengeId, otp: code },
          flow.secret,
        ),
      );
      const a = await this.account(flow.secret);
      demand(
        a.id === flow.owner && a.email.toLowerCase() === flow.email,
        401,
        "staff_auth_failed",
      );
      return a;
    },
    async account(session) {
      demand(
        typeof session === "string" &&
          session.length > 0 &&
          session.length <= 2048,
        401,
        "staff_auth_failed",
      );
      const a = check(await call("/account", "GET", undefined, session));
      demand(id(a.$id), 401, "staff_auth_failed");
      const s = check(
        await call("/account/sessions/current", "GET", undefined, session),
      );
      const u = check(await call("/users/" + a.$id));
      const n = now(),
        created = Date.parse(s.$createdAt),
        mfa = Date.parse(s.mfaUpdatedAt);
      // Current session must contain email AND TOTP factors and recent MFA. Never accept merely enrolled MFA.
      demand(
        verifiedUser(u) &&
          u.$id === a.$id &&
          s.userId === a.$id &&
          Array.isArray(s.factors) &&
          s.factors.includes("email") &&
          s.factors.includes("totp") &&
          Number.isFinite(created) &&
          created <= n &&
          n - created <= 4 * 3600000 &&
          Number.isFinite(mfa) &&
          mfa >= created &&
          mfa <= n &&
          n - mfa <= 4 * 3600000 &&
          Date.parse(s.expire) > n,
        401,
        "staff_auth_failed",
      );
      return {
        id: u.$id,
        email: u.email,
        name: typeof u.name === "string" ? u.name.slice(0, 128) : "",
        permissions: permissions(u.labels),
        expires: Math.min(
          Date.parse(s.expire),
          created + 4 * 3600000,
          mfa + 4 * 3600000,
        ),
      };
    },
    async revoke(session) {
      const r = await call(
        "/account/sessions/current",
        "DELETE",
        undefined,
        session,
      );
      demand(
        r.ok || [401, 404].includes(r.status),
        503,
        "staff_logout_unavailable",
      );
    },
  };
}
