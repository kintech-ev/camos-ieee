// Recover only provably terminal, unpaid checkout attempts. Unknown provider outcomes
// are never treated as safe to retry. The caller holds the payment Worker lease.
import {
  demand,
  id,
  providerId,
  validAmount,
  blockingCancellation,
} from "./security.mjs";
import { hexDigest, random } from "../identity/crypto.mjs";
import { durableState } from "../identity/state.mjs";
export const archiveKey = async (provider, ref) =>
  (
    await hexDigest(JSON.stringify(["retired-payment-v1", provider, ref]))
  ).slice(0, 32);
export async function acquireAttemptLease(env, reg, now) {
  if (!env.IDENTITY_STATE) {
    demand(
      env.ENABLE_ATTEMPT_RECOVERY !== "true" &&
        env.ENABLE_DISPUTE_TRACKING !== "true",
      503,
      "payment_lease_unavailable",
    );
    return async () => {};
  }
  const state = durableState(env),
    key = "payment-attempt:" + env.EVENT_ID + ":" + reg,
    claim = random();
  demand(
    (await state(key, "lease", { claim, until: now + 600000 }, now)).ok,
    503,
    "payment_operation_busy",
  );
  return async () => {
    await state(key, "release", { claim }, Date.now());
  };
}
export async function recoverAttempt(store, providers, env, r, a, now) {
  demand(
    env.ENABLE_ATTEMPT_RECOVERY === "true" &&
      r?.eventId === env.EVENT_ID &&
      r.status === "SUBMITTED" &&
      !blockingCancellation(r.cancellationState) &&
      !r.attendanceAt &&
      !r.certificateId &&
      !r.paymentIncident,
    409,
    "recovery_unavailable",
  );
  const count = r.paymentRecoveryCount ?? 0;
  demand(
    Number.isSafeInteger(count) &&
      count >= 0 &&
      count < 3 &&
      a &&
      a.$id === r.$id &&
      a.registrationId === r.$id &&
      a.ownerId === r.ownerId &&
      (!a.eventId || a.eventId === r.eventId) &&
      ["stripe", "paypal"].includes(a.provider) &&
      validAmount(a.amountMinor) &&
      a.currency === "EUR" &&
      a.paid === false &&
      !a.paymentRef &&
      !a.disputeRef &&
      providerId(a.providerRef) &&
      Number.isSafeInteger(a.checkoutExpires) &&
      a.checkoutExpires * 1000 <= now,
    409,
    "recovery_unavailable",
  );
  demand(
    (await providers.confirmUnpaid(a)) === "unpaid",
    409,
    "terminal_unpaid_not_verified",
  );
  const [latest, current] = await Promise.all([
    store.registration(r.$id),
    store.attempt(r.$id),
  ]);
  demand(
    latest?.ownerId === r.ownerId &&
      latest.eventId === r.eventId &&
      !blockingCancellation(latest.cancellationState) &&
      !latest.attendanceAt &&
      !latest.certificateId &&
      !latest.paymentIncident &&
      (latest.paymentRecoveryCount ?? 0) === count &&
      current?.providerRef === a.providerRef &&
      current.ownerId === a.ownerId &&
      current.paid === false &&
      !current.paymentRef &&
      !current.disputeRef &&
      current.amountMinor === a.amountMinor &&
      current.provider === a.provider,
    409,
    "attempt_changed",
  );
  await store.retireAttempt(
    latest,
    current,
    await archiveKey(a.provider, a.providerRef),
    count + 1,
    new Date(now).toISOString(),
  );
  return { status: "not_started" };
}
export async function retiredReference(
  store,
  providers,
  env,
  registration,
  provider,
  ref,
) {
  if (!id(env.PAYMENT_ARCHIVE_TABLE_ID) || !providerId(ref)) return false;
  const a = await store.retired(await archiveKey(provider, ref));
  if (!a) return false;
  const r = await store.registration(registration);
  demand(
    r &&
      a.registrationId === registration &&
      a.ownerId === r.ownerId &&
      a.eventId === env.EVENT_ID &&
      r.eventId === a.eventId &&
      a.provider === provider &&
      a.providerRef === ref &&
      a.terminalUnpaid === true,
    409,
    "archive_reference_mismatch",
  );
  const terminal = await providers.confirmUnpaid({ ...a, $id: registration });
  if (terminal !== "unpaid") {
    await store.flagIncident(registration, await archiveKey(provider, ref));
    demand(false, 409, "retired_attempt_incident");
  }
  return true;
}

export async function paymentHistory(store, env, r) {
  if (!id(env.PAYMENT_ARCHIVE_TABLE_ID)) {
    demand(!r.paymentRecoveryCount, 503, "archive_config_required");
    return [];
  }
  const rows = await store.history(r.$id);
  demand(
    Array.isArray(rows) &&
      rows.length <= 3 &&
      rows.length === (r.paymentRecoveryCount ?? 0),
    503,
    "archive_history_mismatch",
  );
  const out = [];
  for (const a of rows) {
    demand(
      a.registrationId === r.$id &&
        a.ownerId === r.ownerId &&
        a.eventId === env.EVENT_ID &&
        ["stripe", "paypal"].includes(a.provider) &&
        providerId(a.providerRef) &&
        a.$id === (await archiveKey(a.provider, a.providerRef)) &&
        validAmount(a.amountMinor) &&
        a.currency === "EUR" &&
        Number.isFinite(Date.parse(a.retiredAt)) &&
        typeof a.terminalUnpaid === "boolean",
      503,
      "archive_history_mismatch",
    );
    out.push({
      provider: a.provider,
      currency: "EUR",
      amountMinor: a.amountMinor,
      status: a.terminalUnpaid ? "terminal_unpaid" : "incident",
      retiredAt: a.retiredAt,
    });
  }
  return out.sort((a, b) => b.retiredAt.localeCompare(a.retiredAt));
}
