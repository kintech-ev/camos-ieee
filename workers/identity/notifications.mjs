// Bounded persistent, idempotent acknowledgement queue. No arbitrary messages.
import { privateDb, equal, order, limit } from "../admin/db.mjs";
import {
  id,
  demand,
  outbound,
  Fault,
  blockingCancellation,
} from "../registration-payment/security.mjs";
import { sendRegistrationReceipt } from "./receipt.mjs";
import { iso, userReader } from "./util.mjs";
export function notificationStore(env, fetcher = fetch) {
  const db = privateDb(env, env.REGISTRATION_ROW_KEY, fetcher),
    t = env.REGISTRATION_TABLE_ID;
  demand(
    typeof env.NOTIFICATION_USER_READ_KEY === "string" &&
      env.NOTIFICATION_USER_READ_KEY,
    503,
    "notification_config_required",
  );
  const list = (column, now) =>
    db.list(
      t,
      [
        equal("eventId", env.EVENT_ID),
        { method: "lessThanEqual", column, values: [iso(now)] },
        order(column),
        limit(5),
      ],
      5,
    );
  return {
    due: (now) => list("nextReceiptAt", now),
    dueDelivery: (now) => list("nextDeliveryCheckAt", now),
    markReceipt: (k, p) => db.patch(t, k, p),
    user: userReader(
      env,
      env.NOTIFICATION_USER_READ_KEY,
      fetcher,
      "invalid_user",
    ),
  };
}
export async function drainNotifications({ env, store, now, fetcher = fetch }) {
  if (
    env.ENABLE_RECEIPT_QUEUE !== "true" ||
    env.ENABLE_REGISTRATION_EMAIL !== "true"
  )
    return { sent: 0, errors: 0 };
  let sent = 0,
    errors = 0;
  for (const r of await store.due(now)) {
    if (
      r.eventId !== env.EVENT_ID ||
      !id(r.$id) ||
      !id(r.ownerId) ||
      r.status !== "SUBMITTED"
    )
      continue;
    try {
      if (
        r.receiptAcceptedAt ||
        blockingCancellation(r.cancellationState) ||
        now - Date.parse(r.submittedAt) >= 12 * 3600000
      ) {
        await store.markReceipt(r.$id, {
          nextReceiptAt: null,
          ...(!r.receiptAcceptedAt
            ? { receiptDeliveryStatus: "not_sent" }
            : {}),
        });
        continue;
      }
      const user = await store.user(r.ownerId);
      if (
        !user ||
        user.status !== true ||
        user.emailVerification !== true ||
        typeof user.email !== "string" ||
        user.email.toLowerCase() !== r.contactEmail.toLowerCase()
      ) {
        await store.markReceipt(r.$id, {
          nextReceiptAt: null,
          receiptDeliveryStatus: "contact_changed",
        });
        continue;
      }
      await sendRegistrationReceipt({
        env,
        record: r,
        registrationId: r.$id,
        account: user,
        now,
        store,
        fetcher,
      });
      sent++;
    } catch {
      errors++;
      try {
        await store.markReceipt(r.$id, { nextReceiptAt: iso(now + 300000) });
      } catch {}
    }
  }
  if (env.ENABLE_RECEIPT_DELIVERY_CHECK === "true") {
    demand(
      typeof env.RESEND_READ_KEY === "string" &&
        env.RESEND_READ_KEY.length >= 16,
      503,
      "delivery_config_required",
    );
    for (const r of await store.dueDelivery(now)) {
      if (
        r.eventId !== env.EVENT_ID ||
        !id(r.$id) ||
        !r.receiptAcceptedAt ||
        typeof r.receiptProviderId !== "string" ||
        !/^[A-Za-z0-9-]{1,128}$/.test(r.receiptProviderId)
      )
        continue;
      try {
        const res = await outbound(
          fetcher,
          "https://api.resend.com/emails/" + r.receiptProviderId,
          { headers: { Authorization: "Bearer " + env.RESEND_READ_KEY } },
          8192,
        );
        const b = res.body;
        demand(
          res.ok &&
            b.id === r.receiptProviderId &&
            Array.isArray(b.to) &&
            b.to.length === 1 &&
            b.to[0].toLowerCase() === r.contactEmail.toLowerCase(),
          503,
          "delivery_mismatch",
        );
        const allowed = [
          "sent",
          "delivered",
          "delivery_delayed",
          "bounced",
          "complained",
          "failed",
          "opened",
          "clicked",
          "scheduled",
          "queued",
          "canceled",
          "suppressed",
        ];
        demand(allowed.includes(b.last_event), 503, "delivery_status_unknown");
        const stopped =
          [
            "bounced",
            "complained",
            "failed",
            "canceled",
            "suppressed",
          ].includes(b.last_event) ||
          now - Date.parse(r.receiptAcceptedAt) > 72 * 3600000;
        await store.markReceipt(r.$id, {
          receiptDeliveryStatus: b.last_event,
          nextDeliveryCheckAt: stopped ? null : iso(now + 3600000),
        });
      } catch {
        errors++;
        try {
          await store.markReceipt(r.$id, {
            nextDeliveryCheckAt:
              now - Date.parse(r.receiptAcceptedAt) > 72 * 3600000
                ? null
                : iso(now + 3600000),
          });
        } catch {}
      }
    }
  }
  return { sent, errors };
}
