import {
  demand,
  outbound,
  assertUpstream,
  fixedUrl,
} from "../registration-payment/security.mjs";
import { validOrcid } from "../registration-payment/orcid.mjs";
import { digest, jwtParts, verifyRsa } from "./crypto.mjs";
const tenantPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const text = (v, max = 200) =>
  typeof v === "string" && !/[\u0000-\u001f\u007f]/.test(v)
    ? v.trim().slice(0, max)
    : "";
const credential = (v) =>
  typeof v === "string" &&
  v.trim().length > 0 &&
  !/[\u0000-\u001f\u007f]/.test(v);
export function providerConfig(provider, env) {
  demand(
    ["sandbox", "production"].includes(env.APPWRITE_ENV),
    503,
    "invalid_identity_environment",
  );
  const id = env[provider.toUpperCase() + "_CLIENT_ID"],
    secret = env[provider.toUpperCase() + "_CLIENT_SECRET"];
  demand(credential(id) && credential(secret), 503, "provider_unavailable");
  demand(
    env.APPWRITE_ENV !== "production" ||
      (typeof env.AUTH_ORIGIN === "string" &&
        env.AUTH_ORIGIN.startsWith("https://")),
    503,
    "invalid_auth_origin",
  );
  const origin = fixedUrl(env.AUTH_ORIGIN);
  demand(
    origin.origin === env.AUTH_ORIGIN &&
      origin.pathname === "/" &&
      (env.APPWRITE_ENV !== "production" || origin.protocol === "https:"),
    503,
    "invalid_auth_origin",
  );
  const redirect = origin.origin + "/api/auth/callback/" + provider;
  if (provider === "orcid") {
    demand(
      (env.APPWRITE_ENV === "sandbox" &&
        ["sandbox", "public"].includes(env.ORCID_ENV)) ||
        (env.APPWRITE_ENV === "production" && env.ORCID_ENV === "public"),
      503,
      "invalid_orcid_config",
    );
    const host =
      env.ORCID_ENV === "sandbox"
        ? "https://sandbox.orcid.org"
        : "https://orcid.org";
    return {
      provider,
      id,
      secret,
      redirect,
      authorize: host + "/oauth/authorize",
      token: host + "/oauth/token",
      scope: "/authenticate",
      issuer: host,
    };
  }
  if (provider === "google")
    return {
      provider,
      id,
      secret,
      redirect,
      authorize: "https://accounts.google.com/o/oauth2/v2/auth",
      token: "https://oauth2.googleapis.com/token",
      keys: "https://www.googleapis.com/oauth2/v3/certs",
      scope: "openid profile",
    };
  demand(provider === "microsoft", 400, "unsupported_provider");
  const tenant = env.MICROSOFT_TENANT;
  demand(
    tenant === "common" ||
      tenant === "organizations" ||
      tenant === "consumers" ||
      tenantPattern.test(tenant || ""),
    503,
    "invalid_microsoft_tenant",
  );
  const root = "https://login.microsoftonline.com/" + tenant;
  return {
    provider,
    id,
    secret,
    redirect,
    authorize: root + "/oauth2/v2.0/authorize",
    token: root + "/oauth2/v2.0/token",
    keys: root + "/discovery/v2.0/keys",
    scope: "openid profile",
    tenant,
  };
}
export async function authorizationUrl(cfg, flow) {
  const u = new URL(cfg.authorize);
  const q = {
    client_id: cfg.id,
    response_type: "code",
    redirect_uri: cfg.redirect,
    scope: cfg.scope,
    state: flow.state,
  };
  if (cfg.provider !== "orcid")
    Object.assign(q, {
      nonce: flow.nonce,
      code_challenge: await digest(flow.verifier),
      code_challenge_method: "S256",
      prompt: "select_account",
    });
  for (const [key, value] of Object.entries(q)) u.searchParams.set(key, value);
  return u.href;
}
export async function validateIdToken(
  token,
  cfg,
  nonce,
  fetcher = fetch,
  now = Date.now(),
) {
  const p = jwtParts(token),
    h = p.header,
    c = p.claims;
  demand(
    h &&
      c &&
      h.alg === "RS256" &&
      typeof h.kid === "string" &&
      h.kid.length <= 128 &&
      !h.crit &&
      !h.jku &&
      !h.jwk &&
      !h.x5u,
    401,
    "invalid_token",
  );
  const secs = Math.floor(now / 1000);
  demand(
    c.aud === cfg.id &&
      (!c.azp || c.azp === cfg.id) &&
      c.nonce === nonce &&
      typeof c.sub === "string" &&
      c.sub.length > 0 &&
      c.sub.length <= 255 &&
      Number.isInteger(c.exp) &&
      c.exp > secs &&
      Number.isInteger(c.iat) &&
      c.iat <= secs + 60 &&
      c.iat >= secs - 900 &&
      (!("nbf" in c) || (Number.isInteger(c.nbf) && c.nbf <= secs + 60)),
    401,
    "invalid_token_claims",
  );
  let issuer;
  if (cfg.provider === "google") {
    demand(
      ["https://accounts.google.com", "accounts.google.com"].includes(c.iss),
      401,
      "invalid_issuer",
    );
    issuer = "https://accounts.google.com";
  } else {
    demand(
      typeof c.tid === "string" &&
        tenantPattern.test(c.tid) &&
        c.iss === "https://login.microsoftonline.com/" + c.tid + "/v2.0",
      401,
      "invalid_issuer",
    );
    if (tenantPattern.test(cfg.tenant))
      demand(c.tid === cfg.tenant, 401, "invalid_tenant");
    if (cfg.tenant === "organizations")
      demand(
        c.tid !== "9188040d-6c67-4c5b-b112-36a304b66dad",
        401,
        "invalid_tenant",
      );
    if (cfg.tenant === "consumers")
      demand(
        c.tid === "9188040d-6c67-4c5b-b112-36a304b66dad",
        401,
        "invalid_tenant",
      );
    issuer = c.iss;
  }
  const jwks = assertUpstream(
    await outbound(fetcher, cfg.keys, {
      headers: { Accept: "application/json" },
    }),
  );
  demand(Array.isArray(jwks.keys), 502, "invalid_jwks");
  const keys = jwks.keys.filter(
    (k) =>
      k?.kid === h.kid &&
      k.kty === "RSA" &&
      (!k.alg || k.alg === "RS256") &&
      (!k.use || k.use === "sig") &&
      (cfg.provider !== "microsoft" ||
        k.issuer === issuer ||
        k.issuer?.replace("{tenantid}", c.tid) === issuer),
  );
  demand(
    keys.length === 1 && (await verifyRsa(p, keys[0])),
    401,
    "invalid_signature",
  );
  return {
    provider: cfg.provider,
    issuer,
    subject: c.sub,
    name: text(c.name, 128),
    orcidId: null,
  };
}
export async function exchangeProvider(
  cfg,
  flow,
  code,
  fetcher = fetch,
  now = Date.now(),
) {
  demand(
    typeof code === "string" &&
      code.length > 0 &&
      code.length <= 4096 &&
      !/[\u0000-\u001f\u007f]/.test(code),
    400,
    "invalid_callback",
  );
  const form = {
    client_id: cfg.id,
    client_secret: cfg.secret,
    grant_type: "authorization_code",
    code,
    redirect_uri: cfg.redirect,
  };
  if (cfg.provider !== "orcid") form.code_verifier = flow.verifier;
  const token = assertUpstream(
    await outbound(fetcher, cfg.token, {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams(form),
    }),
  );
  if (cfg.provider === "orcid") {
    demand(
      validOrcid(token.orcid) &&
        typeof token.access_token === "string" &&
        token.access_token.length > 0 &&
        String(token.scope || "")
          .split(/\s+/)
          .includes("/authenticate"),
      401,
      "invalid_orcid_identity",
    );
    return {
      provider: "orcid",
      issuer: cfg.issuer,
      subject: token.orcid,
      orcidId: token.orcid,
      name: text(token.name, 128),
    };
  }
  return validateIdToken(token.id_token, cfg, flow.nonce, fetcher, now);
}
