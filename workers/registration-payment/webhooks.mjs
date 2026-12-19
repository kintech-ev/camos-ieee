import {
  Fault,
  demand,
  id,
  readBounded,
  parseJson,
  stripeSignature,
  providerId,
  paymentEnvironment,
} from "../security/security.mjs";
import { acquireAttemptLease, archiveKey } from "./recovery.mjs";
import { recordDispute, disputeKey } from "./disputes.mjs";

export async function handleProviderWebhook({
  req,
  env,
  u,
  store,
  providers,
  now,
  verify,
  processEvent,
  match,
  setRelease,
  response,
}) {
  demand(req.method === "POST", 405, "method_not_allowed");
  const raw = await readBounded(req, 262144),
    provider = u.pathname.endsWith("stripe") ? "stripe" : "paypal";
  if (provider === "stripe") {
    demand(
      await stripeSignature(
        raw,
        req.headers.get("stripe-signature"),
        env.STRIPE_WEBHOOK_SECRET,
        now(),
      ),
      401,
      "invalid_webhook_signature",
    );
    const event = parseJson(raw);
    demand(
      event.livemode === paymentEnvironment(env).stripeLivemode,
      400,
      "payment_mode_event_required",
    );
    const disputeEvent = [
      "charge.dispute.created",
      "charge.dispute.updated",
      "charge.dispute.closed",
      "charge.dispute.funds_withdrawn",
      "charge.dispute.funds_reinstated",
    ].includes(event.type);
    const supported = [
      "checkout.session.completed",
      "checkout.session.async_payment_succeeded",
      "charge.refunded",
      ...(disputeEvent ? [event.type] : []),
    ];
    if (supported.includes(event.type))
      await processEvent(provider, event, event.type, async () => {
        if (disputeEvent) {
          const d = await providers.stripeDispute(event.data?.object?.id);
          demand(id(d.registration), 503, "reconciliation_required");
          setRelease(await acquireAttemptLease(env, d.registration, now()));
          const a = await store.attempt(d.registration);
          let currentMatches = false;
          if (a?.provider === "stripe") {
            try {
              await providers.stripeMatchesIntent(a, d.paymentRef);
              currentMatches = true;
            } catch (error) {
              if (!(error instanceof Fault) || error.status !== 409)
                throw error;
            }
          }
          if (!currentMatches) {
            demand(
              id(env.PAYMENT_ARCHIVE_TABLE_ID) &&
                typeof store.history === "function",
              503,
              "dispute_reconciliation_required",
            );
            const history = await store.history(d.registration);
            demand(
              Array.isArray(history) && history.length <= 4,
              503,
              "dispute_reconciliation_required",
            );
            for (const archived of history) {
              if (
                archived.provider !== "stripe" ||
                archived.registrationId !== d.registration ||
                archived.eventId !== env.EVENT_ID
              )
                continue;
              try {
                await providers.stripeMatchesIntent(
                  { ...archived, $id: d.registration },
                  d.paymentRef,
                );
              } catch (error) {
                if (error instanceof Fault && error.status === 409) continue;
                throw error;
              }
              const registration = await store.registration(d.registration);
              demand(
                registration &&
                  registration.ownerId === archived.ownerId &&
                  registration.eventId === env.EVENT_ID,
                409,
                "archive_reference_mismatch",
              );
              await store.flagIncident(
                d.registration,
                await archiveKey("stripe", archived.providerRef),
              );
              throw new Fault(409, "disputed_retired_attempt");
            }
            throw new Fault(503, "dispute_reconciliation_required");
          }
          if (env.ENABLE_DISPUTE_TRACKING === "true") {
            await recordDispute(store, env, a, d, now());
            return;
          }
          const r = await store.registration(a.registrationId);
          demand(
            r &&
              r.$id === a.$id &&
              r.ownerId === a.ownerId &&
              r.eventId === env.EVENT_ID &&
              a.currency === "EUR" &&
              providerId(d.paymentRef) &&
              (!a.paymentRef || a.paymentRef === d.paymentRef),
            409,
            "dispute_contract_mismatch",
          );
          const key = await disputeKey("stripe", d.ref);
          demand(
            typeof store.flagDispute === "function",
            503,
            "dispute_store_unavailable",
          );
          await store.flagDispute(r, a, key);
        } else if (
          [
            "checkout.session.completed",
            "checkout.session.async_payment_succeeded",
          ].includes(event.type)
        ) {
          const session = event.data?.object;
          const a = await match(
            session?.metadata?.registration_id,
            "stripe",
            session?.id,
          );
          if (a) {
            const settled = await verify(a);
            if (
              event.type === "checkout.session.async_payment_succeeded" ||
              session?.payment_status === "paid"
            )
              demand(settled.paid === true, 503, "paid_evidence_pending");
          }
        } else {
          const ref = await providers.stripeEventPaymentRef(event);
          const reg = await providers.stripePaymentRegistration(ref);
          demand(id(reg), 503, "reconciliation_required");
          setRelease(await acquireAttemptLease(env, reg, now()));
          const a = await store.attempt(reg);
          if (!a) throw new Fault(503, "attempt_not_ready");
          if (a) {
            demand(
              a.provider === "stripe" &&
                (!a.paymentRef || a.paymentRef === ref),
              409,
              "provider_reference_mismatch",
            );
            await providers.stripeMatchesIntent(a, ref);
            await store.patchAttempt(reg, { reviewRequired: true });
          }
        }
      });
  } else {
    const event = parseJson(raw);
    await providers.paypalWebhook(event, req.headers);
    const disputeEvent = [
      "CUSTOMER.DISPUTE.CREATED",
      "CUSTOMER.DISPUTE.UPDATED",
      "CUSTOMER.DISPUTE.RESOLVED",
    ].includes(event.event_type);
    const supported = [
      "PAYMENT.CAPTURE.COMPLETED",
      "PAYMENT.CAPTURE.REFUNDED",
      "PAYMENT.CAPTURE.REVERSED",
      "PAYMENT.CAPTURE.DENIED",
      "PAYMENT.CAPTURE.DECLINED",
      ...(disputeEvent ? [event.event_type] : []),
    ];
    if (supported.includes(event.event_type))
      await processEvent(provider, event, event.event_type, async () => {
        if (disputeEvent) {
          const d = await providers.paypalDispute(event.resource?.dispute_id);
          const a = await match(d.registration, "paypal", d.order);
          demand(a, 409, "disputed_retired_attempt");
          await providers.paypalMatchesCapture(a, d.paymentRef);
          if (env.ENABLE_DISPUTE_TRACKING === "true") {
            await recordDispute(store, env, a, d, now());
            return;
          }
          // A verified dispute is never discarded just because tracking is disabled. Freeze the
          // attempt and registration for review after resolving the first-party dispute/capture/order.
          const r = await store.registration(a.registrationId);
          demand(
            r &&
              r.$id === a.$id &&
              r.ownerId === a.ownerId &&
              r.eventId === env.EVENT_ID &&
              a.provider === "paypal" &&
              a.currency === "EUR" &&
              providerId(d.paymentRef) &&
              (!a.paymentRef || a.paymentRef === d.paymentRef),
            409,
            "dispute_contract_mismatch",
          );
          const key = await disputeKey("paypal", d.ref);
          if (typeof store.flagDispute === "function")
            await store.flagDispute(r, a, key);
          else await store.patchAttempt(a.$id, { reviewRequired: true });
          return;
        }
        const order =
          event.resource?.supplementary_data?.related_ids?.order_id ||
          (await providers.paypalEventOrder(event));
        demand(order, 503, "capture_reconciliation_required");
        const reg = await providers.paypalOrderRegistration(order);
        const a = await match(reg, "paypal", order);
        if (a) {
          if (event.event_type === "PAYMENT.CAPTURE.COMPLETED") {
            const settled = await verify(a);
            demand(settled.paid === true, 503, "paid_evidence_pending");
          } else await store.patchAttempt(reg, { reviewRequired: true });
        }
      });
  }
  return response({ received: true });
}
