import {
  demand,
  id,
  fixedUrl,
  outbound,
  Fault,
} from "../registration-payment/security.mjs";
import { hexDigest } from "./crypto.mjs";
export const linkDigest = (proof) =>
  hexDigest(JSON.stringify([proof.provider, proof.issuer, proof.subject]));
const clean = (v, max) =>
  typeof v === "string" && !/[\u0000-\u001f\u007f]/.test(v)
    ? v.trim().slice(0, max)
    : "";
export function identityStore(env, fetcher = fetch) {
  const u = fixedUrl(env.APPWRITE_ENDPOINT);
  demand(
    u.pathname.replace(/\/$/, "") === "/v1" &&
      id(env.APPWRITE_PROJECT_ID) &&
      id(env.APPWRITE_DATABASE_ID) &&
      id(env.AUTH_LINK_TABLE_ID) &&
      env.AUTH_SESSION_KEY &&
      env.AUTH_ROW_KEY,
    503,
    "auth_config_required",
  );
  const base = u.href.replace(/\/$/, "");
  const call = (path, method = "GET", data, auth = "sessionKey") =>
    outbound(fetcher, base + path, {
      method,
      headers: {
        "X-Appwrite-Project": env.APPWRITE_PROJECT_ID,
        "Content-Type": "application/json",
        Accept: "application/json",
        ...(auth === "sessionKey"
          ? { "X-Appwrite-Key": env.AUTH_SESSION_KEY }
          : auth === "rowKey"
            ? { "X-Appwrite-Key": env.AUTH_ROW_KEY }
            : { "X-Appwrite-Session": auth.session }),
      },
      ...(data === undefined ? {} : { body: JSON.stringify(data) }),
    });
  const checked = (r, status = 503) => {
    demand(r.ok, status, "identity_service_rejected");
    return r.body;
  };
  const rowBase =
    "/tablesdb/" +
    env.APPWRITE_DATABASE_ID +
    "/tables/" +
    env.AUTH_LINK_TABLE_ID +
    "/rows";
  const safeRow = (r, owner) =>
    r &&
    id(r.ownerId) &&
    (!owner || r.ownerId === owner) &&
    ["google", "microsoft", "orcid"].includes(r.provider) &&
    /^[a-f0-9]{64}$/.test(r.subjectHash) &&
    r.$id === r.subjectHash.slice(0, 32);
  async function account(session) {
    demand(
      typeof session === "string" &&
        session.length > 0 &&
        session.length <= 2048,
      401,
      "authentication_required",
    );
    const r = await call("/account", "GET", undefined, { session });
    if (r.status === 401 || r.status === 403)
      throw new Fault(401, "authentication_required");
    const a = checked(r);
    demand(
      id(a.$id) &&
        a.status === true &&
        a.emailVerification === true &&
        a.mfa !== true &&
        typeof a.email === "string",
      403,
      "verified_account_required",
    );
    const sr = await call("/account/sessions/current", "GET", undefined, {
      session,
    });
    if (sr.status === 401 || sr.status === 403 || sr.status === 404)
      throw new Fault(401, "authentication_required");
    const sessionInfo = checked(sr);
    const created = Date.parse(sessionInfo.$createdAt),
      exp = Date.parse(sessionInfo.expire),
      now = Date.now();
    demand(
      sessionInfo.userId === a.$id &&
        Number.isFinite(created) &&
        created <= now + 60000 &&
        now - created <= 12 * 3600000 &&
        exp > now,
      401,
      "session_expired",
    );
    return a;
  }
  async function sessionFromToken(tokenId, secret) {
    demand(
      id(tokenId) &&
        typeof secret === "string" &&
        secret.length > 0 &&
        secret.length <= 1024,
      401,
      "invalid_token",
    );
    const r = await call("/account/sessions/token", "POST", {
      tokenId,
      secret,
    });
    if ([400, 401, 403, 404].includes(r.status))
      throw new Fault(401, "invalid_or_expired_code");
    const s = checked(r);
    demand(
      typeof s.secret === "string" &&
        s.secret.length > 0 &&
        s.secret.length <= 2048 &&
        Number.isFinite(Date.parse(s.expire)),
      502,
      "missing_session_secret",
    );
    return s;
  }
  return {
    account,
    async sendOtp(email) {
      const r = checked(
        await call("/account/tokens/email", "POST", {
          userId: crypto.randomUUID(),
          email,
        }),
      );
      demand(
        id(r.$id) && Number.isFinite(Date.parse(r.expire)),
        502,
        "invalid_otp_response",
      );
      return { tokenId: r.$id, expire: Date.parse(r.expire) };
    },
    async redeemOtp(tokenId, code) {
      return sessionFromToken(tokenId, code);
    },
    async revoke(session) {
      const r = await call("/account/sessions/current", "DELETE", undefined, {
        session,
      });
      if (!r.ok && r.status !== 401 && r.status !== 404)
        throw new Fault(503, "logout_unavailable");
    },
    async mapping(proof) {
      const hash = await linkDigest(proof),
        r = await call(
          rowBase + "/" + hash.slice(0, 32),
          "GET",
          undefined,
          "rowKey",
        );
      if (r.status === 404) return null;
      const row = checked(r);
      demand(
        safeRow(row) &&
          row.subjectHash === hash &&
          row.provider === proof.provider &&
          (proof.provider !== "orcid" || row.orcidId === proof.orcidId),
        409,
        "identity_mapping_conflict",
      );
      return row;
    },
    async link(proof, owner) {
      demand(id(owner), 401, "authentication_required");
      const hash = await linkDigest(proof);
      // Unique (ownerId, provider) index plus deterministic row ID. No overwrite or email-based matching.
      const data = {
        ownerId: owner,
        provider: proof.provider,
        subjectHash: hash,
        orcidId: proof.orcidId || null,
        displayName: clean(proof.name, 128),
      };
      const r = await call(
        rowBase,
        "POST",
        { rowId: hash.slice(0, 32), data, permissions: [] },
        "rowKey",
      );
      if (r.status === 409) {
        const existing = await this.mapping(proof);
        demand(
          existing && existing.ownerId === owner,
          409,
          "identity_already_linked",
        );
        return existing;
      }
      const row = checked(r);
      demand(
        safeRow(row, owner) &&
          row.subjectHash === hash &&
          row.provider === proof.provider,
        502,
        "identity_mapping_mismatch",
      );
      return row;
    },
    async links(owner) {
      demand(id(owner), 401, "authentication_required");
      const qs = new URLSearchParams();
      for (const query of [
        { method: "equal", column: "ownerId", values: [owner] },
        { method: "limit", values: [4] },
      ])
        qs.append("queries[]", JSON.stringify(query));
      const r = checked(
        await call(rowBase + "?" + qs, "GET", undefined, "rowKey"),
      );
      demand(
        Array.isArray(r.rows) &&
          r.rows.length <= 3 &&
          r.rows.every((row) => safeRow(row, owner)) &&
          new Set(r.rows.map((row) => row.provider)).size === r.rows.length,
        502,
        "identity_mapping_mismatch",
      );
      return r.rows;
    },
    async linkedSession(owner) {
      demand(id(owner), 401, "authentication_required");
      const u = checked(await call("/users/" + owner));
      demand(
        u.$id === owner &&
          u.status === true &&
          u.emailVerification === true &&
          u.mfa !== true,
        403,
        "verified_account_required",
      );
      const t = checked(
        await call("/users/" + owner + "/tokens", "POST", {
          length: 64,
          expire: 60,
        }),
      );
      demand(
        id(t.$id) && typeof t.secret === "string" && t.secret.length >= 32,
        502,
        "invalid_custom_token",
      );
      return sessionFromToken(t.$id, t.secret);
    },
    async saveProfile(session, profile) {
      const r = checked(
        await call(
          "/account/prefs",
          "PATCH",
          { prefs: { camosProfile: profile } },
          { session },
        ),
      );
      return r;
    },
    async jwt(session) {
      const r = checked(await call("/account/jwts", "POST", {}, { session }));
      demand(
        typeof r.jwt === "string" && r.jwt.length < 8192,
        502,
        "invalid_jwt",
      );
      return r.jwt;
    },
  };
}
