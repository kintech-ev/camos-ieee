import test from "node:test";
import assert from "node:assert/strict";
import { createAuthHandler } from "../workers/identity/index.mjs";
import { IdentityState } from "../workers/identity/state.mjs";
import { identityStore, linkDigest } from "../workers/identity/appwrite.mjs";
import { Fault } from "../workers/security/security.mjs";
import {
  authorizationUrl,
  providerConfig,
  validateIdToken,
  exchangeProvider,
} from "../workers/identity/providers.mjs";
import { b64, random } from "../workers/crypto/crypto.mjs";
const origin = "https://auth.example.test",
  fixed = Date.now(),
  env = {
    AUTH_ORIGIN: origin,
    AUTH_ENABLED: "true",
    APPWRITE_ENV: "sandbox",
    AUTH_RATE_SECRET: "fixture-secret-that-is-longer-than-thirty-two-bytes",
    ORCID_ENV: "sandbox",
    ORCID_CLIENT_ID: "orcid-fixture",
    ORCID_CLIENT_SECRET: "orcid-secret",
    GOOGLE_CLIENT_ID: "google-fixture",
    GOOGLE_CLIENT_SECRET: "google-secret",
    MICROSOFT_CLIENT_ID: "ms-fixture",
    MICROSOFT_CLIENT_SECRET: "ms-secret",
    MICROSOFT_TENANT: "common",
  };
const proof = {
  provider: "orcid",
  issuer: "https://sandbox.orcid.org",
  subject: "0000-0002-1825-0097",
  orcidId: "0000-0002-1825-0097",
  name: "Researcher",
};
function stateFixture() {
  const states = new Map();
  return async (key, op, data, now) => {
    if (!states.has(key)) {
      let value,
        queue = Promise.resolve();
      const storage = {
        get: async () => structuredClone(value),
        put: async (k, v) => {
          value = structuredClone(v);
        },
        delete: async () => {
          value = undefined;
        },
        setAlarm: async () => {},
        transaction(fn) {
          const next = queue.then(() => fn(storage));
          queue = next.catch(() => {});
          return next;
        },
      };
      states.set(key, new IdentityState({ storage }));
    }
    const r = await states.get(key).fetch(
      new Request("https://state.internal", {
        method: "POST",
        body: JSON.stringify({ op, data, now }),
      }),
    );
    return r.json();
  };
}
const cookieFrom = (res, name) => {
  const all = res.headers.getSetCookie();
  const s = all.find((x) => x.startsWith(name + "="));
  return s ? s.split(";")[0] : null;
};
const flowName = "__Host-camos-flow",
  sessionName = "__Host-camos-session";
function fixture() {
  let time = fixed,
    sent = 0,
    linked = 0,
    redeemed = 0,
    exchanged = 0,
    revoked = 0,
    custom = 0;
  const accounts = new Map([
    [
      "session-one",
      {
        $id: "owner1",
        email: "user@example.test",
        status: true,
        emailVerification: true,
        name: "",
        prefs: {},
      },
    ],
    [
      "session-two",
      {
        $id: "owner2",
        email: "other@example.test",
        status: true,
        emailVerification: true,
        name: "Other",
        prefs: {},
      },
    ],
  ]);
  const mapping = new Map(),
    state = stateFixture();
  let tokenEmail = "user@example.test";
  const store = {
    account: async (secret) => {
      const a = accounts.get(secret);
      if (!a) throw new Fault(401, "authentication_required");
      return a;
    },
    sendOtp: async (email) => {
      sent++;
      tokenEmail = email;
      return { tokenId: "token-id", expire: time + 900000 };
    },
    redeemOtp: async (id, code) => {
      redeemed++;
      assert.equal(id, "token-id");
      if (code !== "123456") throw new Fault(401, "invalid_or_expired_code");
      return {
        secret:
          tokenEmail === "other@example.test" ? "session-two" : "session-one",
        expire: new Date(time + 3600000).toISOString(),
      };
    },
    revoke: async (secret) => {
      revoked++;
      accounts.delete(secret);
    },
    mapping: async (p) => mapping.get(p.subject),
    link: async (p, owner) => {
      if (mapping.has(p.subject) && mapping.get(p.subject).ownerId !== owner)
        throw new Fault(409, "identity_already_linked");
      linked++;
      mapping.set(p.subject, {
        ownerId: owner,
        provider: p.provider,
        orcidId: p.orcidId,
        displayName: p.name,
      });
    },
    links: async (owner) =>
      [...mapping.values()].filter((x) => x.ownerId === owner),
    linkedSession: async (owner) => {
      custom++;
      return {
        secret: owner === "owner1" ? "session-one" : "session-two",
        expire: new Date(time + 3600000).toISOString(),
      };
    },
    saveProfile: async (secret, p) => {
      accounts.get(secret).prefs.camosProfile = p;
    },
    jwt: async () => "fixture.jwt.secret",
  };
  const handler = createAuthHandler({
    storeFactory: () => store,
    stateFactory: () => state,
    providerExchange: async (cfg) => {
      exchanged++;
      return { ...proof, provider: cfg.provider };
    },
    affiliationFetcher: async () => [{ name: "Sample University" }],
    now: () => time,
  });
  const call = (path, body, ck = "", originHeader = origin, override = {}) =>
    handler(
      new Request(origin + path, {
        method: body === undefined ? "GET" : "POST",
        headers: {
          ...(originHeader === null ? {} : { Origin: originHeader }),
          ...(ck ? { Cookie: ck } : {}),
          ...(body === undefined ? {} : { "Content-Type": "application/json" }),
          "CF-Connecting-IP": "192.0.2.1",
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      }),
      { ...env, ...override },
    );
  const start = async (provider = "orcid") => {
    const r = await call("/api/auth/oauth/start", { provider });
    assert.equal(r.status, 200);
    const data = await r.json();
    return {
      cookie: cookieFrom(r, flowName),
      state: new URL(data.authorizationUrl).searchParams.get("state"),
    };
  };
  const callback = (s, ck, provider = "orcid") =>
    call(
      "/api/auth/callback/" + provider + "?state=" + s + "&code=fixture-code",
      undefined,
      ck,
      null,
    );
  return {
    call,
    start,
    callback,
    store,
    mapping,
    state,
    accounts,
    setTime: (n) => (time = n),
    counts: () => ({ sent, linked, redeemed, exchanged, revoked, custom }),
  };
}
test("disabled service, exact Origin, strict bodies and no cross-origin mutation", async () => {
  const f = fixture();
  assert.equal(
    (
      await f.call("/api/auth/me", undefined, "", origin, {
        AUTH_ENABLED: "false",
      })
    ).status,
    503,
  );
  assert.equal(
    (
      await f.call(
        "/api/auth/email/start",
        { email: "user@example.test", link: false },
        "",
        "https://evil.test",
      )
    ).status,
    403,
  );
  assert.equal(
    (
      await f.call(
        "/api/auth/email/start",
        { email: "user@example.test", link: false },
        "",
        null,
      )
    ).status,
    403,
  );
  assert.equal(
    (
      await f.call("/api/auth/email/start", {
        email: "user@example.test",
        link: false,
        ownerId: "owner2",
      })
    ).status,
    400,
  );
  assert.equal(f.counts().sent, 0);
});
test("sandbox loopback HTTP origin is exact while production and non-loopback HTTP stay rejected", async () => {
  const local = "http://localhost:8788";
  const localEnv = { ...env, AUTH_ORIGIN: local };
  for (const p of ["google", "microsoft", "orcid"])
    assert.equal(
      providerConfig(p, localEnv).redirect,
      local + "/api/auth/callback/" + p,
    );
  assert.equal(
    providerConfig("google", {
      ...localEnv,
      AUTH_ORIGIN: "http://127.0.0.1:8788",
    }).redirect,
    "http://127.0.0.1:8788/api/auth/callback/google",
  );
  assert.equal(
    providerConfig("google", {
      ...localEnv,
      AUTH_ORIGIN: "http://[::1]:8788",
    }).redirect,
    "http://[::1]:8788/api/auth/callback/google",
  );
  for (const [mode, authOrigin] of [
    ["production", local],
    ["sandbox", "http://auth.example.test"],
    ["sandbox", "http://localhost.evil.test:8788"],
    ["sandbox", "http://user@localhost:8788"],
    ["sandbox", "http://localhost:8788/"],
  ])
    assert.throws(
      () =>
        providerConfig("google", {
          ...env,
          APPWRITE_ENV: mode,
          AUTH_ORIGIN: authOrigin,
        }),
      /invalid_auth_origin/,
    );

  const assets = {
    fetch: async (req) =>
      new Response("asset:" + new URL(req.url).pathname, {
        headers: { "Content-Type": "text/html; charset=utf-8" },
      }),
  };
  const handler = createAuthHandler();
  const served = await handler(new Request(local + "/"), {
    ...localEnv,
    ASSETS: assets,
  });
  assert.equal(served.status, 200);
  assert.equal(await served.text(), "asset:/");
  assert.equal(served.headers.get("Content-Type"), "text/html; charset=utf-8");
  assert.match(
    served.headers.get("Content-Security-Policy"),
    /font-src 'self'/,
  );
  const font = await handler(new Request(local + "/inter-variable.ttf"), {
    ...localEnv,
    ASSETS: assets,
  });
  assert.equal(font.status, 200);
  assert.equal(await font.text(), "asset:/inter-variable.ttf");
  const unlisted = await handler(new Request(local + "/OFL.txt"), {
    ...localEnv,
    ASSETS: assets,
  });
  assert.equal(unlisted.status, 404);
  const wrongHost = await handler(new Request("http://localhost:9999/"), {
    ...localEnv,
    ASSETS: assets,
  });
  assert.equal(wrongHost.status, 403);
  assert.equal((await wrongHost.json()).error, "invalid_origin");
  const production = await handler(new Request(local + "/"), {
    ...localEnv,
    APPWRITE_ENV: "production",
    ASSETS: assets,
  });
  assert.equal(production.status, 503);
  assert.equal((await production.json()).error, "invalid_auth_origin");
});
test("Appwrite sessions authenticate only in explicit sandbox or production mode", async () => {
  const calls = [],
    state = stateFixture();
  let verified = true;
  const vars = {
    ...env,
    APPWRITE_ENDPOINT: "https://appwrite.example.test/v1",
    APPWRITE_PROJECT_ID: "project",
    APPWRITE_DATABASE_ID: "db",
    AUTH_LINK_TABLE_ID: "links",
    AUTH_ROW_KEY: "row-fixture",
    AUTH_SESSION_KEY: "session-fixture",
  };
  const fetcher = async (url, opt) => {
    calls.push({ url, opt });
    if (url.endsWith("/account"))
      return Response.json({
        $id: "owner1",
        email: "user@example.test",
        emailVerification: verified,
        status: true,
      });
    if (url.endsWith("/account/sessions/current"))
      return Response.json({
        userId: "owner1",
        $createdAt: new Date().toISOString(),
        expire: new Date(Date.now() + 3600000).toISOString(),
      });
    return Response.json({ rows: [] });
  };
  const handler = createAuthHandler({
    storeFactory: (e) => identityStore(e, fetcher),
    stateFactory: () => state,
  });
  const request = () =>
    new Request(origin + "/api/auth/me", {
      headers: { Cookie: sessionName + "=session-one" },
    });
  for (const mode of ["sandbox", "production"]) {
    const response = await handler(request(), { ...vars, APPWRITE_ENV: mode });
    assert.equal(response.status, 200, mode);
    assert.equal((await response.json()).authenticated, true, mode);
  }
  assert.equal(calls.filter((x) => x.url.endsWith("/account")).length, 2);
  for (const mode of [
    undefined,
    null,
    "",
    "staging",
    "Production",
    " production ",
  ]) {
    const before = calls.length,
      response = await handler(request(), { ...vars, APPWRITE_ENV: mode });
    assert.equal(response.status, 503, String(mode));
    assert.deepEqual(await response.json(), { error: "identity_disabled" });
    assert.equal(calls.length, before);
  }
  for (const override of [
    { AUTH_ENABLED: "false" },
    { AUTH_RATE_SECRET: "short" },
  ]) {
    const before = calls.length,
      response = await handler(request(), {
        ...vars,
        APPWRITE_ENV: "production",
        ...override,
      });
    assert.equal(response.status, 503);
    assert.equal(calls.length, before);
  }
  const missingConfig = await handler(request(), {
    ...vars,
    APPWRITE_ENV: "production",
    AUTH_ROW_KEY: "",
  });
  assert.equal(missingConfig.status, 503);
  assert.deepEqual(await missingConfig.json(), {
    error: "auth_config_required",
  });
  verified = false;
  const unverified = await handler(request(), {
    ...vars,
    APPWRITE_ENV: "production",
  });
  assert.equal(unverified.status, 403);
  assert.deepEqual(await unverified.json(), {
    error: "verified_account_required",
  });
});
test("passwordless OTP uses server-side token ID; secure cookie; logout revokes session", async () => {
  const f = fixture();
  const r = await f.call("/api/auth/email/start", {
    email: "user@example.test",
    link: false,
  });
  assert.deepEqual(await r.json(), { sent: true });
  assert.ok(r.headers.getSetCookie()[0].includes("HttpOnly; SameSite=Lax"));
  const ck = cookieFrom(r, flowName);
  const fail = await f.call("/api/auth/email/verify", { code: "111111" }, ck);
  assert.equal(fail.status, 401);
  const done = await f.call("/api/auth/email/verify", { code: "123456" }, ck);
  assert.equal(done.status, 200);
  assert.deepEqual(await done.json(), { authenticated: true });
  assert.ok(
    done.headers
      .getSetCookie()
      .find((x) => x.startsWith(sessionName))
      .includes("Secure; HttpOnly; SameSite=Strict"),
  );
  const session = cookieFrom(done, sessionName);
  assert.equal((await f.call("/api/auth/me", undefined, session)).status, 200);
  assert.equal(
    (await f.call("/api/auth/email/verify", { code: "123456" }, ck)).status,
    401,
  );
  assert.equal((await f.call("/api/auth/logout", {}, session)).status, 200);
  assert.equal(
    (await (await f.call("/api/auth/me", undefined, session)).json())
      .authenticated,
    false,
  );
});
test("five invalid codes exhaust flow; code cannot be guessed indefinitely", async () => {
  const f = fixture();
  const r = await f.call("/api/auth/email/start", {
    email: "user@example.test",
    link: false,
  });
  const ck = cookieFrom(r, flowName);
  for (let i = 0; i < 5; i++)
    assert.equal(
      (await f.call("/api/auth/email/verify", { code: "111111" }, ck)).status,
      401,
    );
  assert.equal(
    (await f.call("/api/auth/email/verify", { code: "123456" }, ck)).status,
    401,
  );
  assert.equal(f.counts().redeemed, 5);
});
test("concurrent OTP redemption is claimed once", async () => {
  const f = fixture();
  const r = await f.call("/api/auth/email/start", {
    email: "user@example.test",
    link: false,
  });
  const ck = cookieFrom(r, flowName);
  const rs = await Promise.all([
    f.call("/api/auth/email/verify", { code: "123456" }, ck),
    f.call("/api/auth/email/verify", { code: "123456" }, ck),
  ]);
  assert.deepEqual(rs.map((x) => x.status).sort(), [200, 401]);
  assert.equal(f.counts().redeemed, 1);
});
test("expired OTP, per-email rate limit and duplicate cookie rejected", async () => {
  const f = fixture();
  const r = await f.call("/api/auth/email/start", {
    email: "user@example.test",
    link: false,
  });
  const ck = cookieFrom(r, flowName);
  f.setTime(fixed + 301000);
  assert.equal(
    (await f.call("/api/auth/email/verify", { code: "123456" }, ck)).status,
    401,
  );
  for (let i = 0; i < 2; i++)
    assert.equal(
      (
        await f.call("/api/auth/email/start", {
          email: "USER@example.test",
          link: false,
        })
      ).status,
      200,
    );
  assert.equal(
    (
      await f.call("/api/auth/email/start", {
        email: "user@example.test",
        link: false,
      })
    ).status,
    429,
  );
  assert.equal(
    (await f.call("/api/auth/me", undefined, ck + "; " + ck)).status,
    400,
  );
});
test("OAuth callback state is browser-bound, provider-bound, expiring and single-use", async () => {
  const f = fixture();
  const s = await f.start();
  assert.equal(
    (await f.callback(s.state, "")).headers.get("Location"),
    "/?status=auth-failed",
  );
  assert.equal(
    (await f.callback(random(), s.cookie)).headers.get("Location"),
    "/?status=auth-failed",
  );
  assert.equal(
    (await f.callback(s.state, s.cookie, "google")).headers.get("Location"),
    "/?status=auth-failed",
  );
  assert.equal(f.counts().exchanged, 0);
  const a = await f.callback(s.state, s.cookie);
  assert.equal(a.headers.get("Location"), "/?status=verify-contact");
  assert.equal(
    (await f.callback(s.state, s.cookie)).headers.get("Location"),
    "/?status=auth-failed",
  );
  assert.equal(f.counts().exchanged, 1);
  const next = await f.start();
  f.setTime(fixed + 601000);
  assert.equal(
    (await f.callback(next.state, next.cookie)).headers.get("Location"),
    "/?status=auth-failed",
  );
});
test("first OAuth login requires explicit email proof; later login uses trusted mapping", async () => {
  const f = fixture();
  const s = await f.start();
  const cb = await f.callback(s.state, s.cookie);
  const linkC = cookieFrom(cb, flowName);
  assert.equal(f.counts().linked, 0);
  assert.equal(
    (await (await f.call("/api/auth/me", undefined, linkC)).json())
      .pendingProvider,
    "orcid",
  );
  assert.equal(
    (
      await f.call("/api/auth/email/start", {
        email: "user@example.test",
        link: true,
      })
    ).status,
    400,
  );
  const p = await f.call(
    "/api/auth/email/start",
    { email: "user@example.test", link: true },
    linkC,
  );
  const verify = await f.call(
    "/api/auth/email/verify",
    { code: "123456" },
    cookieFrom(p, flowName),
  );
  assert.equal(verify.status, 200);
  assert.equal(f.counts().linked, 1);
  const me = await (
    await f.call("/api/auth/me", undefined, cookieFrom(verify, sessionName))
  ).json();
  assert.equal(me.providers[0].orcidId, proof.orcidId);
  assert.equal(me.profile.name, "Researcher");
  const second = await f.start();
  const logged = await f.callback(second.state, second.cookie);
  assert.equal(logged.headers.get("Location"), "/?status=signed-in");
  assert.equal(f.counts().custom, 1);
});
test("Google and Microsoft sign-in require verified contact before linking and reuse its owner", async () => {
  for (const provider of ["google", "microsoft"]) {
    const f = fixture();
    const started = await f.start(provider);
    const pending = await f.callback(started.state, started.cookie, provider);
    assert.equal(pending.headers.get("Location"), "/?status=verify-contact");
    assert.equal(f.mapping.size, 0);

    const email = await f.call(
      "/api/auth/email/start",
      { email: "user@example.test", link: true },
      cookieFrom(pending, flowName),
    );
    const verified = await f.call(
      "/api/auth/email/verify",
      { code: "123456" },
      cookieFrom(email, flowName),
    );
    assert.equal(verified.status, 200);
    assert.equal(f.mapping.get(proof.subject).ownerId, "owner1");
    assert.equal(f.mapping.get(proof.subject).provider, provider);

    const repeat = await f.start(provider);
    const signedIn = await f.callback(repeat.state, repeat.cookie, provider);
    assert.equal(signedIn.headers.get("Location"), "/?status=signed-in");
    assert.equal(
      cookieFrom(signedIn, sessionName),
      `${sessionName}=session-one`,
    );
  }
});
test("conflicting external identity link is refused and new session revoked", async () => {
  const f = fixture();
  const s = await f.start();
  const cb = await f.callback(s.state, s.cookie);
  f.mapping.set(proof.subject, { ownerId: "owner2", provider: "orcid" });
  const p = await f.call(
    "/api/auth/email/start",
    { email: "user@example.test", link: true },
    cookieFrom(cb, flowName),
  );
  const done = await f.call(
    "/api/auth/email/verify",
    { code: "123456" },
    cookieFrom(p, flowName),
  );
  assert.equal(done.status, 409);
  assert.equal(cookieFrom(done, sessionName), null);
  assert.equal(f.counts().revoked, 1);
});
test("profile update ownership, immutable identity fields, and disabled JWT issuance", async () => {
  const f = fixture();
  const ck = sessionName + "=session-one";
  assert.equal(
    (
      await f.call(
        "/api/auth/profile",
        { name: "A", institution: "B", country: "C", ownerId: "owner2" },
        ck,
      )
    ).status,
    400,
  );
  assert.equal(
    (
      await f.call(
        "/api/auth/profile",
        { name: "A", institution: "B", country: "C" },
        ck,
      )
    ).status,
    200,
  );
  assert.equal(f.accounts.get("session-one").prefs.camosProfile.name, "A");
  assert.equal(f.accounts.get("session-two").prefs.camosProfile, undefined);
  assert.equal(
    (
      await f.call("/api/auth/profile", {
        name: "A",
        institution: "B",
        country: "C",
      })
    ).status,
    401,
  );
  assert.equal((await f.call("/api/auth/payment-jwt", {}, ck)).status, 503);
});
test("authorization URLs use fixed redirect, state, nonce and PKCE for OIDC", async () => {
  for (const p of ["google", "microsoft", "orcid"]) {
    const cfg = providerConfig(p, env);
    const u = new URL(
      await authorizationUrl(cfg, {
        state: random(),
        nonce: random(),
        verifier: random(),
      }),
    );
    assert.equal(
      u.searchParams.get("redirect_uri"),
      origin + "/api/auth/callback/" + p,
    );
    assert.equal(u.searchParams.get("response_type"), "code");
    assert.equal(
      u.searchParams.get("code_challenge_method"),
      p === "orcid" ? null : "S256",
    );
    assert.equal(u.searchParams.has("client_secret"), false);
  }
});
test("production provider fixtures reject cross-mode, incomplete and insecure callback settings", () => {
  const production = {
    ...env,
    APPWRITE_ENV: "production",
    ORCID_ENV: "public",
  };
  // These values are fixtures only; production provenance requires external qualification.
  for (const p of ["google", "microsoft", "orcid"])
    assert.doesNotThrow(() => providerConfig(p, production));

  const sandboxPublic = providerConfig("orcid", {
    ...env,
    APPWRITE_ENV: "sandbox",
    ORCID_ENV: "public",
  });
  assert.equal(sandboxPublic.issuer, "https://orcid.org");

  assert.throws(
    () =>
      providerConfig("orcid", {
        ...production,
        ORCID_ENV: "sandbox",
      }),
    /invalid_orcid_config/,
  );
  assert.throws(
    () =>
      providerConfig("google", {
        ...production,
        GOOGLE_CLIENT_SECRET: "",
      }),
    /provider_unavailable/,
  );
  assert.throws(
    () =>
      providerConfig("google", {
        ...production,
        AUTH_ORIGIN: "http://auth.example.test",
      }),
    /invalid_auth_origin/,
  );
});
test("provider credentials reject whitespace and control characters without modifying valid values", () => {
  const valid = providerConfig("google", env);
  assert.equal(valid.id, "google-fixture");
  assert.equal(valid.secret, "google-secret");

  for (const p of ["google", "microsoft", "orcid"]) {
    const idKey = p.toUpperCase() + "_CLIENT_ID",
      secretKey = p.toUpperCase() + "_CLIENT_SECRET";
    assert.throws(
      () => providerConfig(p, { ...env, [idKey]: "   " }),
      /provider_unavailable/,
    );
    assert.throws(
      () => providerConfig(p, { ...env, [secretKey]: "\n\t" }),
      /provider_unavailable/,
    );
    assert.throws(
      () =>
        providerConfig(p, {
          ...env,
          [idKey]: "fixture\u0000id",
        }),
      /provider_unavailable/,
    );
  }

  assert.throws(
    () => providerConfig("microsoft", { ...env, MICROSOFT_TENANT: "invalid" }),
    /invalid_microsoft_tenant/,
  );
  for (const mode of [undefined, "", "staging", "Public"]) {
    assert.throws(
      () => providerConfig("orcid", { ...env, ORCID_ENV: mode }),
      /invalid_orcid_config/,
    );
  }

  const sandboxPublic = providerConfig("orcid", {
    ...env,
    ORCID_ENV: "public",
  });
  assert.equal(sandboxPublic.issuer, "https://orcid.org");
});
const rsa = await crypto.subtle.generateKey(
  {
    name: "RSASSA-PKCS1-v1_5",
    modulusLength: 2048,
    publicExponent: new Uint8Array([1, 0, 1]),
    hash: "SHA-256",
  },
  true,
  ["sign", "verify"],
);
const pub = await crypto.subtle.exportKey("jwk", rsa.publicKey);
const tenant = "12345678-abcd-1234-abcd-123456abcdef",
  nonce = "fixture-nonce",
  sec = Math.floor(fixed / 1000);
async function sign(claims, head = { alg: "RS256", kid: "fixture-key" }) {
  const enc = new TextEncoder(),
    body =
      b64(enc.encode(JSON.stringify(head))) +
      "." +
      b64(enc.encode(JSON.stringify(claims)));
  const sig = await crypto.subtle.sign(
    "RSASSA-PKCS1-v1_5",
    rsa.privateKey,
    enc.encode(body),
  );
  return body + "." + b64(new Uint8Array(sig));
}
test("Google validates actual RSA signatures, issuer, audience, nonce and expiry", async () => {
  const cfg = providerConfig("google", env),
    claims = {
      iss: "https://accounts.google.com",
      aud: cfg.id,
      sub: "stable-sub",
      nonce,
      iat: sec,
      exp: sec + 300,
      name: "Tester",
    };
  const fetcher = async (url) => {
    assert.equal(url, cfg.keys);
    return Response.json({
      keys: [{ ...pub, kid: "fixture-key", use: "sig", alg: "RS256" }],
    });
  };
  assert.equal(
    (await validateIdToken(await sign(claims), cfg, nonce, fetcher, fixed))
      .subject,
    "stable-sub",
  );
  for (const bad of [
    { aud: "other" },
    { nonce: "wrong" },
    { iss: "https://evil.test" },
    { exp: sec - 1 },
    { iat: sec - 2000 },
  ])
    await assert.rejects(
      validateIdToken(
        await sign({ ...claims, ...bad }),
        cfg,
        nonce,
        fetcher,
        fixed,
      ),
    );
  const valid = await sign(claims);
  await assert.rejects(
    validateIdToken(valid.slice(0, -4) + "AAAA", cfg, nonce, fetcher, fixed),
  );
  await assert.rejects(
    validateIdToken(
      await sign(claims, { alg: "none", kid: "fixture-key" }),
      cfg,
      nonce,
      fetcher,
      fixed,
    ),
  );
});
test("Microsoft validates tenant and signing-key issuer, not email identity", async () => {
  const cfg = providerConfig("microsoft", env),
    claims = {
      iss: "https://login.microsoftonline.com/" + tenant + "/v2.0",
      tid: tenant,
      aud: cfg.id,
      sub: "same-sub",
      nonce,
      iat: sec,
      exp: sec + 300,
    };
  const fetcher = async () =>
    Response.json({
      keys: [
        {
          ...pub,
          kid: "fixture-key",
          issuer: "https://login.microsoftonline.com/{tenantid}/v2.0",
        },
      ],
    });
  assert.equal(
    (await validateIdToken(await sign(claims), cfg, nonce, fetcher, fixed))
      .issuer,
    claims.iss,
  );
  await assert.rejects(
    validateIdToken(
      await sign({ ...claims, tid: "bad" }),
      cfg,
      nonce,
      fetcher,
      fixed,
    ),
  );
  await assert.rejects(
    validateIdToken(
      await sign(claims),
      cfg,
      nonce,
      async () =>
        Response.json({
          keys: [{ ...pub, kid: "fixture-key", issuer: "https://evil.test" }],
        }),
      fixed,
    ),
  );
});
test("ORCID authenticated iD from code exchange only; invalid checksum rejected", async () => {
  const cfg = providerConfig("orcid", env),
    flow = {};
  const p = await exchangeProvider(
    cfg,
    flow,
    "code",
    async (url, opt) => {
      assert.equal(url, cfg.token);
      assert.equal(opt.body.get("redirect_uri"), cfg.redirect);
      return Response.json({
        orcid: proof.orcidId,
        scope: "/authenticate",
        access_token: "fixture",
        name: "Researcher",
      });
    },
    fixed,
  );
  assert.equal(p.orcidId, proof.orcidId);
  await assert.rejects(
    exchangeProvider(
      cfg,
      flow,
      "code",
      async () =>
        Response.json({
          orcid: "0000-0002-1825-0098",
          scope: "/authenticate",
          access_token: "fixture",
        }),
      fixed,
    ),
  );
});
test("Appwrite adapter: secret never sent to client; current API tokenId, session identity, scoped private link, 204 logout", async () => {
  const calls = [],
    vars = {
      ...env,
      APPWRITE_ENDPOINT: "https://appwrite.example.test/v1",
      APPWRITE_PROJECT_ID: "project",
      APPWRITE_DATABASE_ID: "db",
      AUTH_LINK_TABLE_ID: "links",
      AUTH_ROW_KEY: "row-fixture",
      AUTH_SESSION_KEY: "session-fixture",
    };
  const hash = await linkDigest(proof);
  const store = identityStore(vars, async (url, opt) => {
    calls.push({ url, opt });
    if (url.endsWith("/account/tokens/email"))
      return Response.json({
        $id: "token1",
        secret: "must-not-return",
        expire: new Date(fixed + 900000).toISOString(),
      });
    if (url.endsWith("/account/sessions/token"))
      return Response.json({
        secret: "session-secret",
        expire: new Date(fixed + 3600000).toISOString(),
      });
    if (url.endsWith("/account/sessions/current"))
      return opt.method === "DELETE"
        ? new Response(null, { status: 204 })
        : Response.json({
            userId: "owner1",
            $createdAt: new Date(fixed).toISOString(),
            expire: new Date(fixed + 3600000).toISOString(),
          });
    if (url.endsWith("/account"))
      return Response.json({
        $id: "owner1",
        email: "user@example.test",
        emailVerification: true,
        status: true,
      });
    return Response.json({
      $id: hash.slice(0, 32),
      ownerId: "owner1",
      provider: "orcid",
      subjectHash: hash,
      orcidId: proof.orcidId,
    });
  });
  assert.deepEqual(await store.sendOtp("user@example.test"), {
    tokenId: "token1",
    expire: fixed + 900000,
  });
  await store.redeemOtp("token1", "123456");
  assert.deepEqual(JSON.parse(calls.at(-1).opt.body), {
    tokenId: "token1",
    secret: "123456",
  });
  assert.equal((await store.account("session-secret")).$id, "owner1");
  assert.equal(
    calls.at(-1).opt.headers["X-Appwrite-Session"],
    "session-secret",
  );
  assert.equal(calls.at(-1).opt.headers["X-Appwrite-Key"], undefined);
  await store.link(proof, "owner1");
  assert.equal(calls.at(-1).opt.headers["X-Appwrite-Key"], "row-fixture");
  assert.deepEqual(JSON.parse(calls.at(-1).opt.body).permissions, []);
  await store.revoke("session-secret");
});
test("custom Appwrite token minted only for active verified non-MFA linked account", async () => {
  const calls = [],
    vars = {
      ...env,
      APPWRITE_ENDPOINT: "https://appwrite.example.test/v1",
      APPWRITE_PROJECT_ID: "project",
      APPWRITE_DATABASE_ID: "db",
      AUTH_LINK_TABLE_ID: "links",
      AUTH_ROW_KEY: "row-fixture",
      AUTH_SESSION_KEY: "session-fixture",
    };
  let account = {
    $id: "owner1",
    status: true,
    emailVerification: true,
    mfa: false,
  };
  const store = identityStore(vars, async (url, opt) => {
    calls.push({ url, opt });
    if (url.endsWith("/users/owner1")) return Response.json(account);
    if (url.endsWith("/users/owner1/tokens"))
      return Response.json({ $id: "token2", secret: "x".repeat(64) });
    return Response.json({
      secret: "session-secret",
      expire: new Date(fixed + 3600000).toISOString(),
    });
  });
  await store.linkedSession("owner1");
  assert.deepEqual(JSON.parse(calls[1].opt.body), { length: 64, expire: 60 });
  assert.equal(JSON.parse(calls[2].opt.body).tokenId, "token2");
  account.mfa = true;
  const before = calls.length;
  await assert.rejects(store.linkedSession("owner1"));
  assert.equal(calls.length, before + 1);
  account.mfa = false;
  account.emailVerification = false;
  await assert.rejects(store.linkedSession("owner1"));
});
test("Appwrite mapping rejects wrong owner on row conflict; no implicit email matching", async () => {
  const vars = {
    ...env,
    APPWRITE_ENDPOINT: "https://appwrite.example.test/v1",
    APPWRITE_PROJECT_ID: "project",
    APPWRITE_DATABASE_ID: "db",
    AUTH_LINK_TABLE_ID: "links",
    AUTH_ROW_KEY: "row-fixture",
    AUTH_SESSION_KEY: "session-fixture",
  };
  const hash = await linkDigest(proof);
  const store = identityStore(vars, async (url, opt) =>
    opt.method === "POST"
      ? Response.json({ error: "conflict" }, { status: 409 })
      : Response.json({
          $id: hash.slice(0, 32),
          ownerId: "owner2",
          provider: "orcid",
          subjectHash: hash,
          orcidId: proof.orcidId,
        }),
  );
  await assert.rejects(store.link(proof, "owner1"));
  assert.equal((await store.link(proof, "owner2")).ownerId, "owner2");
});
test("first login refuses account email mismatch and revokes created session", async () => {
  const f = fixture();
  const r = await f.call("/api/auth/email/start", {
    email: "user@example.test",
    link: false,
  });
  f.accounts.get("session-one").email = "wrong@example.test";
  const result = await f.call(
    "/api/auth/email/verify",
    { code: "123456" },
    cookieFrom(r, flowName),
  );
  assert.equal(result.status, 403);
  assert.equal(cookieFrom(result, sessionName), null);
  assert.ok(f.counts().revoked >= 1);
});
test("registration routes require a verified Appwrite session, exact origin; browser JWT stays disabled even with old flag", async () => {
  const f = fixture(),
    ck = sessionName + "=session-one";
  assert.equal((await f.call("/api/registration")).status, 401);
  assert.equal(
    (
      await f.call(
        "/api/registration/save",
        { version: 0, fields: {} },
        ck,
        "https://evil.test",
      )
    ).status,
    403,
  );
  assert.equal(
    (
      await f.call("/api/registration", undefined, ck, origin, {
        EVENT_ID: "event",
        REGISTRATION_ENABLED: "false",
      })
    ).status,
    503,
  );
  assert.equal(
    (
      await f.call("/api/auth/payment-jwt", {}, ck, origin, {
        ENABLE_PAYMENT_JWT: "true",
      })
    ).status,
    503,
  );
});
