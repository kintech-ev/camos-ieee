import { demand } from "../registration-payment/security.mjs";
const enc = new TextEncoder(),
  dec = new TextDecoder("utf-8", { fatal: true });
export const b64 = (bytes) =>
  btoa(String.fromCharCode(...bytes))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");
export function unb64(v) {
  demand(
    typeof v === "string" && /^[A-Za-z0-9_-]+$/.test(v) && v.length < 32768,
    401,
    "invalid_token",
  );
  try {
    return Uint8Array.from(
      atob(
        v
          .replaceAll("-", "+")
          .replaceAll("_", "/")
          .padEnd(Math.ceil(v.length / 4) * 4, "="),
      ),
      (x) => x.charCodeAt(0),
    );
  } catch {
    demand(false, 401, "invalid_token");
  }
}
export const random = () => b64(crypto.getRandomValues(new Uint8Array(32)));
export const digest = async (v) =>
  b64(new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(v))));
export const hexDigest = async (v) =>
  Array.from(
    new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(v))),
    (x) => x.toString(16).padStart(2, "0"),
  ).join("");
export const domainKey = async (...parts) =>
  (await hexDigest(JSON.stringify(parts))).slice(0, 32);
export async function keyed(secret, value) {
  const k = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  return b64(
    new Uint8Array(await crypto.subtle.sign("HMAC", k, enc.encode(value))),
  );
}
export function jwtParts(token) {
  demand(
    typeof token === "string" && token.length < 32768,
    401,
    "invalid_token",
  );
  const parts = token.split(".");
  demand(parts.length === 3, 401, "invalid_token");
  try {
    return {
      header: JSON.parse(dec.decode(unb64(parts[0]))),
      claims: JSON.parse(dec.decode(unb64(parts[1]))),
      input: enc.encode(parts[0] + "." + parts[1]),
      sig: unb64(parts[2]),
    };
  } catch {
    demand(false, 401, "invalid_token");
  }
}
export async function verifyRsa(parts, jwk) {
  try {
    const key = await crypto.subtle.importKey(
      "jwk",
      { kty: "RSA", n: jwk.n, e: jwk.e, alg: "RS256", ext: true },
      { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
      false,
      ["verify"],
    );
    return await crypto.subtle.verify(
      "RSASSA-PKCS1-v1_5",
      key,
      parts.sig,
      parts.input,
    );
  } catch {
    return false;
  }
}
