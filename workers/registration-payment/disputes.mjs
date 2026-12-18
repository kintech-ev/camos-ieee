// Minimal provider-confirmed dispute ledger; never store buyer messages/evidence.
// An acknowledgement is administrative only, never a provider resolution.
import { demand, id, providerId, validAmount } from "./security.mjs";
import { domainKey } from "../identity/crypto.mjs";
export const disputeKey = (provider, ref) =>
  domainKey("dispute-v1", provider, ref);
const statusOk = (x) => typeof x === "string" && /^[A-Za-z_]{2,40}$/.test(x);
export async function recordDispute(store, env, a, details, now) {
  const r = await store.registration(a.registrationId);
  demand(
    r &&
      r.$id === a.$id &&
      r.ownerId === a.ownerId &&
      r.eventId === env.EVENT_ID &&
      a.provider === details.provider &&
      providerId(details.ref) &&
      providerId(details.paymentRef) &&
      (!a.paymentRef || a.paymentRef === details.paymentRef) &&
      validAmount(details.amountMinor) &&
      details.amountMinor <= a.amountMinor &&
      a.currency === "EUR" &&
      statusOk(details.status) &&
      (!details.dueAt || Number.isFinite(Date.parse(details.dueAt))),
    409,
    "dispute_contract_mismatch",
  );
  const key = await disputeKey(details.provider, details.ref);
  await store.recordDispute(r, a, key, {
    registrationId: r.$id,
    ownerId: r.ownerId,
    eventId: r.eventId,
    provider: details.provider,
    providerRef: details.ref,
    paymentRef: details.paymentRef,
    status: details.status,
    amountMinor: details.amountMinor,
    dueAt: details.dueAt ?? null,
    checkedAt: new Date(now).toISOString(),
  });
}
export async function acknowledgeDispute(store, r, actor, body, now) {
  demand(
    body &&
      Object.keys(body).length === 3 &&
      id(body.disputeId) &&
      typeof body.expectedStatus === "string" &&
      typeof body.reason === "string" &&
      body.reason.trim().length >= 5 &&
      body.reason.length <= 500 &&
      !/[\u0000-\u001f\u007f]/.test(body.reason),
    400,
    "invalid_dispute_acknowledgement",
  );
  const d = await store.dispute(body.disputeId);
  demand(
    d &&
      d.registrationId === r.$id &&
      d.ownerId === r.ownerId &&
      d.eventId === r.eventId &&
      d.status === body.expectedStatus,
    409,
    "dispute_changed",
  );
  const stamp = new Date(now).toISOString();
  await store.acknowledgeDispute(
    d,
    { reviewedAt: stamp, reviewedBy: actor.id, reviewedStatus: d.status },
    {
      eventId: r.eventId,
      actorId: actor.id,
      action: "DISPUTE_ACKNOWLEDGED",
      registrationId: r.$id,
      reason: body.reason.trim(),
      result: d.status,
      occurredAt: stamp,
    },
  );
  return { acknowledged: true };
}
