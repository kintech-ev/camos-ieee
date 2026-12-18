import {
  demand,
  id,
  validAmount,
  Fault,
  blockingCancellation,
} from "../registration-payment/security.mjs";
import { hexDigest } from "../identity/crypto.mjs";
import { requirementsSatisfied } from "../registration-payment/security.mjs";
import { privateDb } from "./db.mjs";
const stamp = (v) =>
  typeof v === "string" &&
  Number.isFinite(Date.parse(v)) &&
  new Date(Date.parse(v)).toISOString() === v;
export function attendancePolicy(env, now) {
  if (env.ENABLE_ATTENDANCE !== "true") return null;
  let p;
  try {
    p = JSON.parse(env.ATTENDANCE_POLICY_JSON);
  } catch {
    throw new Fault(503, "invalid_attendance_policy");
  }
  demand(
    p &&
      Object.keys(p).length === 5 &&
      id(p.version) &&
      stamp(p.startAt) &&
      stamp(p.endAt) &&
      stamp(p.certificateReleaseAt) &&
      Date.parse(p.startAt) < Date.parse(p.endAt) &&
      Date.parse(p.certificateReleaseAt) >= Date.parse(p.endAt) &&
      typeof p.issuer === "string" &&
      p.issuer.trim() &&
      p.issuer.length <= 128 &&
      !/[\u0000-\u001f\u007f]/.test(p.issuer),
    503,
    "invalid_attendance_policy",
  );
  return {
    ...p,
    checkinOpen: now >= Date.parse(p.startAt) && now < Date.parse(p.endAt),
    certificateOpen: now >= Date.parse(p.certificateReleaseAt),
  };
}
export function attendancePayment(r, a, now) {
  return (
    !blockingCancellation(r.cancellationState) &&
    requirementsSatisfied(r) &&
    r.paymentApproved === true &&
    a &&
    a.$id === r.$id &&
    a.registrationId === r.$id &&
    a.ownerId === r.ownerId &&
    a.paid === true &&
    !a.reviewRequired &&
    validAmount(a.amountMinor) &&
    a.amountMinor === r.quoteMinor &&
    a.currency === "EUR" &&
    a.policyVersion === r.policyVersion &&
    a.quoteExpiresAt === r.quoteExpiresAt &&
    Number.isFinite(Date.parse(a.lastVerifiedAt)) &&
    now - Date.parse(a.lastVerifiedAt) <= 900000 &&
    Date.parse(a.lastVerifiedAt) <= now
  );
}
export const certificateNameHash = (code, name) =>
  hexDigest(
    JSON.stringify([
      "camos-certificate-v1",
      code,
      name.normalize("NFC").trim(),
    ]),
  );
export function certificateStore(env, key, fetcher = fetch) {
  const db = privateDb(env, key, fetcher);
  demand(id(env.CERTIFICATE_TABLE_ID), 503, "certificate_config_required");
  return {
    get: (k) => db.get(env.CERTIFICATE_TABLE_ID, k),
    registration: (k) => db.get(env.REGISTRATION_TABLE_ID, k),
  };
}
export async function verifyCertificate(store, body, env) {
  demand(
    env.ENABLE_CERTIFICATE_VERIFICATION === "true" &&
      Object.keys(body).length === 2 &&
      typeof body.code === "string" &&
      /^[a-f0-9]{32}$/.test(body.code) &&
      typeof body.name === "string" &&
      body.name.length <= 128,
    400,
    "invalid_certificate_request",
  );
  const c = await store.get(body.code);
  if (
    !c ||
    c.eventId !== env.EVENT_ID ||
    c.nameHash !== (await certificateNameHash(body.code, body.name))
  )
    return { valid: false };
  const r = await store.registration(c.registrationId);
  if (
    !r ||
    r.eventId !== env.EVENT_ID ||
    r.certificateId !== body.code ||
    !r.attendanceAt ||
    blockingCancellation(r.cancellationState) ||
    r.certificateRevokedAt
  )
    return { valid: false };
  return {
    valid: true,
    eventId: c.eventId,
    issuedAt: c.issuedAt,
    issuer: c.issuer,
  };
}
