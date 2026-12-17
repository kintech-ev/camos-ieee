import {
  Fault,
  demand,
  id,
  validAmount,
  jsonBody,
  readBounded,
  parseJson,
  stripeSignature,
  sandbox,
  checkoutUrl,
  fixedUrl,
  providerId,
  requirementsSatisfied,
  blockingCancellation,
  clientAddress,
} from "./security.mjs";
import { makeStore } from "./appwrite.mjs";
import { makeProviders } from "./providers.mjs";
import { runCancellationQueue, lifecycleStore } from "./lifecycle.mjs";
import { IdentityState, durableState } from "../identity/state.mjs";
import { random } from "../identity/crypto.mjs";
export { IdentityState };
import { recordDispute, disputeKey } from "./disputes.mjs";
import {
  acquireAttemptLease,
  recoverAttempt,
  retiredReference,
  paymentHistory,
  archiveKey,
} from "./recovery.mjs";
import { priceContract } from "../identity/pricing.mjs";
import { getAffiliations } from "./orcid.mjs";
const routePattern =
  /^\/api\/v1\/registrations\/([A-Za-z0-9][A-Za-z0-9._-]{0,35})\/payment(?:\/(create|capture|refresh|recover|history))?$/;
const validQuote = (r, env, now) =>
  r.eventId === env.EVENT_ID &&
  requirementsSatisfied(r) &&
  priceContract(r) &&
  r.paymentApproved === true &&
  r.quoteCurrency === "EUR" &&
  validAmount(r.quoteMinor) &&
  r.policyVersion === env.APPROVED_POLICY_VERSION &&
  Number.isFinite(Date.parse(r.quoteExpiresAt)) &&
  Date.parse(r.quoteExpiresAt) > now;
const response = (body, status = 200, origin) =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
      "X-Frame-Options": "DENY",
      "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'",
      ...(origin
        ? { "Access-Control-Allow-Origin": origin, Vary: "Origin" }
        : {}),
    },
  });
function publicStatus(a, r, env, now) {
  if (!a) return { status: "not_started" };
  if (
    ["REFUNDED", "PARTIALLY_REFUNDED"].includes(r.cancellationState) &&
    a.paid === true
  )
    return {
      status:
        r.cancellationState === "REFUNDED" ? "refunded" : "partially_refunded",
      provider: a.provider,
      amountMinor: a.amountMinor,
      currency: a.currency,
      lastVerifiedAt: a.lastVerifiedAt ?? null,
    };
  const review =
    a.reviewRequired === true ||
    (a.paid === true && !matchesSettlement(r, a, env, Date.parse(a.paidAt))) ||
    (a.paid !== true &&
      (env.ENABLE_SANDBOX_CHECKOUT !== "true" ||
        !validQuote(r, env, now) ||
        r.quoteMinor !== a.amountMinor ||
        r.policyVersion !== a.policyVersion ||
        r.quoteExpiresAt !== a.quoteExpiresAt ||
        now / 1000 >= a.checkoutExpires));
  const fresh =
    Number.isFinite(Date.parse(a.lastVerifiedAt)) &&
    now - Date.parse(a.lastVerifiedAt) <= 900000;
  return {
    provider: a.provider,
    status: review
      ? "review_required"
      : a.paid === true
        ? fresh
          ? "paid"
          : "verification_stale"
        : a.providerRef
          ? "awaiting_payment"
          : "initializing",
    amountMinor: a.amountMinor,
    currency: a.currency,
    lastVerifiedAt: a.lastVerifiedAt ?? null,
    ...(env.ENABLE_ATTEMPT_RECOVERY === "true" &&
    a.paid === false &&
    !!a.providerRef &&
    !a.paymentRef &&
    !a.disputeRef &&
    !blockingCancellation(r.cancellationState) &&
    !r.paymentIncident &&
    (r.paymentRecoveryCount ?? 0) < 3 &&
    a.checkoutExpires * 1000 <= now
      ? { recoveryAvailable: true }
      : {}),
  };
}
// Quote approval must still be current. Expiry is compared with the actual provider payment time, not webhook arrival time.
const matchesSettlement = (r, a, env, paidAt) =>
  r &&
  r.$id === a.$id &&
  r.ownerId === a.ownerId &&
  r.eventId === env.EVENT_ID &&
  requirementsSatisfied(r) &&
  priceContract(r) &&
  r.paymentApproved === true &&
  r.quoteCurrency === a.currency &&
  r.quoteMinor === a.amountMinor &&
  r.policyVersion === a.policyVersion &&
  r.quoteExpiresAt === a.quoteExpiresAt &&
  Date.parse(a.quoteExpiresAt) > paidAt &&
  Number.isSafeInteger(a.checkoutExpires) &&
  a.checkoutExpires * 1000 >= paidAt &&
  Date.parse(a.createdAt) - 1000 <= paidAt;
const eventKey = async (provider, eventId) =>
  Array.from(
    new Uint8Array(
      await crypto.subtle.digest(
        "SHA-256",
        new TextEncoder().encode(provider + ":" + eventId),
      ),
    ),
  )
    .slice(0, 16)
    .map((x) => x.toString(16).padStart(2, "0"))
    .join("");
export const currentRegistration = async (store, env, key) => {
  const r = await store.registration(key);
  if (
    r?.paymentApproved &&
    ["full-author", "full-student-author"].includes(r.category)
  ) {
    const current =
      env.ENABLE_AUTHOR_CHECKOUT === "true" &&
      typeof store.authorCurrent === "function" &&
      (await store.authorCurrent(r));
    if (!current) return { ...r, paymentApproved: false };
  }
  return r;
};
export async function verifySettlement(
  store,
  providers,
  env,
  a,
  clock = Date.now,
) {
  demand(
    ["stripe", "paypal"].includes(a.provider) &&
      validAmount(a.amountMinor) &&
      a.currency === "EUR" &&
      a.registrationId === a.$id,
    409,
    "attempt_contract_mismatch",
  );
  if (!a.providerRef) return a;
  let evidence;
  try {
    evidence = await providers.verify(a);
  } catch (err) {
    // A successful payment can subsequently be refunded, disputed or otherwise fail its contract.
    // Preserve prior evidence and mark a mismatch for human review; transient provider outages are retried.
    if (err instanceof Fault && err.status === 409)
      return store.patchAttempt(a.$id, { reviewRequired: true });
    throw err;
  }
  if (!evidence)
    return a.paid === true
      ? store.patchAttempt(a.$id, { reviewRequired: true })
      : a;
  const paidAt = Date.parse(evidence.paidAt);
  demand(
    providerId(evidence.paymentRef) &&
      Number.isFinite(paidAt) &&
      paidAt <= clock() + 300000,
    502,
    "invalid_settlement_evidence",
  );
  // Re-read after the provider round trip. Record verified receipt even if registration approval was revoked.
  // Never clear review, or overwrite a different previously recorded payment.
  const [current, registration] = await Promise.all([
    store.attempt(a.$id),
    currentRegistration(store, env, a.$id),
  ]);
  demand(
    current &&
      current.providerRef === a.providerRef &&
      current.ownerId === a.ownerId &&
      current.amountMinor === a.amountMinor &&
      current.currency === a.currency,
    409,
    "attempt_changed",
  );
  if (current.paymentRef && current.paymentRef !== evidence.paymentRef)
    return store.patchAttempt(a.$id, { reviewRequired: true });
  const review =
    !matchesSettlement(registration, current, env, paidAt) ||
    (current.paid !== true && env.ENABLE_SANDBOX_CHECKOUT !== "true");
  const settled = await store.patchAttempt(a.$id, {
    paid: true,
    paymentRef: evidence.paymentRef,
    paidAt: evidence.paidAt,
    lastVerifiedAt: new Date(clock()).toISOString(),
    ...(review ? { reviewRequired: true } : {}),
  });
  if (
    env.ENABLE_STATUS_NOTICES === "true" &&
    !settled.reviewRequired &&
    !review
  )
    await store.queueNotice(
      registration,
      "payment_verified",
      evidence.paymentRef,
      current.attemptNonce ?? evidence.paymentRef,
      clock(),
    );
  return settled;
}
export function createHandler({
  storeFactory = makeStore,
  providerFactory = makeProviders,
  affiliationFetcher = getAffiliations,
  now = () => Date.now(),
} = {}) {
  return async function handle(req, env) {
    let origin,
      release = async () => {};
    try {
      const u = new URL(req.url),
        allowed = fixedUrl(env.PARTICIPANT_ORIGIN).origin;
      if (req.headers.has("origin")) {
        demand(req.headers.get("origin") === allowed, 403, "origin_denied");
        origin = allowed;
      }
      const hook =
        u.pathname === "/api/v1/webhooks/stripe" ||
        u.pathname === "/api/v1/webhooks/paypal";
      if (req.method === "OPTIONS" && !hook) {
        demand(origin, 403, "origin_denied");
        return new Response(null, {
          status: 204,
          headers: {
            "Access-Control-Allow-Origin": origin,
            "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
            "Access-Control-Allow-Headers": "authorization, content-type",
            "Access-Control-Max-Age": "300",
            Vary: "Origin",
          },
        });
      }
      sandbox(env);
      demand(
        env.EDGE_LIMIT?.limit && env.ACCOUNT_LIMIT?.limit,
        503,
        "rate_limit_config_required",
      );
      // Only Cloudflare's platform header is trusted. Service-binding calls without it
      // share a conservative rate-limit bucket; client-supplied forwarding is ignored.
      const ip =
        clientAddress(req.headers.get("cf-connecting-ip")) || "unknown";
      demand(
        (await env.EDGE_LIMIT.limit({ key: (hook ? "hook:" : "client:") + ip }))
          .success,
        429,
        "rate_limited",
      );
      const store = storeFactory(env),
        providers = providerFactory(env);
      // Author quotes remain conditional on the latest authorized import. A changed or
      // unavailable source cannot silently release checkout; verified payments remain
      // recorded but are routed to review.
      const quotedRegistration = (key) => currentRegistration(store, env, key);
      const verify = (a) => verifySettlement(store, providers, env, a, now);
      // Authentic events have a deterministic, durable receipt before processing. A crash leaves the event pending.
      // Duplicate processing may occur concurrently, but attempt updates never clear review or erase evidence.
      const processEvent = async (provider, event, type, work) => {
        demand(
          providerId(event.id) &&
            typeof type === "string" &&
            type.length <= 100,
          400,
          "invalid_event",
        );
        const k = await eventKey(provider, event.id);
        let receipt = await store.event(k);
        if (!receipt) {
          receipt = await store.createEvent(k, {
            provider,
            eventId: event.id,
            eventType: type,
            processed: false,
            receivedAt: new Date(now()).toISOString(),
          });
          if (!receipt) receipt = await store.event(k);
        }
        demand(
          receipt &&
            receipt.eventId === event.id &&
            receipt.provider === provider &&
            receipt.eventType === type,
          503,
          "event_receipt_conflict",
        );
        if (receipt.processed === true) return;
        await work();
        await store.markEvent(k, {
          processed: true,
          processedAt: new Date(now()).toISOString(),
        });
      };
      const match = async (registration, provider, ref) => {
        demand(id(registration), 400, "invalid_registration_reference");
        release = await acquireAttemptLease(env, registration, now());
        const a = await store.attempt(registration);
        if (
          (!a || a.providerRef !== ref || a.provider !== provider) &&
          (await retiredReference(
            store,
            providers,
            env,
            registration,
            provider,
            ref,
          ))
        )
          return null;
        if (!a) throw new Fault(503, "attempt_not_ready");
        demand(a.provider === provider, 409, "provider_mismatch");
        demand(a.providerRef, 503, "binding_not_ready");
        demand(a.providerRef === ref, 409, "provider_reference_mismatch");
        return a;
      };
      if (hook) {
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
          demand(event.livemode === false, 400, "sandbox_event_required");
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
                release = await acquireAttemptLease(env, d.registration, now());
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
                      if (error instanceof Fault && error.status === 409)
                        continue;
                      throw error;
                    }
                    const registration = await store.registration(
                      d.registration,
                    );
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
                release = await acquireAttemptLease(env, reg, now());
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
                const d = await providers.paypalDispute(
                  event.resource?.dispute_id,
                );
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
      const participant = await store.authenticate(req);
      demand(id(participant), 401, "authentication_required");
      demand(
        (await env.ACCOUNT_LIMIT.limit({ key: participant })).success,
        429,
        "rate_limited",
      );
      if (u.pathname === "/api/v1/profile/affiliations") {
        demand(req.method === "GET", 405, "method_not_allowed");
        const identities = await store.identity(participant);
        return response(
          { suggestions: await affiliationFetcher(identities, env) },
          200,
          origin,
        );
      }
      const m = u.pathname.match(routePattern);
      demand(m, 404, "not_found");
      const [, regId, op] = m;
      let r = await quotedRegistration(regId);
      // No distinction between missing and another participant's registration.
      demand(
        r &&
          r.$id === regId &&
          r.ownerId === participant &&
          r.eventId === env.EVENT_ID,
        404,
        "not_found",
      );
      if (op) {
        release = await acquireAttemptLease(env, regId, now());
        r = await quotedRegistration(regId);
        demand(
          r &&
            r.$id === regId &&
            r.ownerId === participant &&
            r.eventId === env.EVENT_ID,
          404,
          "not_found",
        );
      }
      let a = await store.attempt(regId);
      if (a)
        demand(
          a.$id === regId &&
            a.ownerId === participant &&
            a.registrationId === regId &&
            ["stripe", "paypal"].includes(a.provider) &&
            a.currency === "EUR" &&
            validAmount(a.amountMinor),
          409,
          "attempt_contract_mismatch",
        );
      if (!op) {
        demand(req.method === "GET", 405, "method_not_allowed");
        return response(publicStatus(a, r, env, now()), 200, origin);
      }
      if (op === "history") {
        demand(req.method === "GET", 405, "method_not_allowed");
        return response(
          {
            history: await paymentHistory(store, env, r),
            current: publicStatus(a, r, env, now()),
          },
          200,
          origin,
        );
      }
      demand(req.method === "POST", 405, "method_not_allowed");
      if (op === "recover") {
        const body = await jsonBody(req);
        demand(Object.keys(body).length === 0, 400, "invalid_request");
        return response(
          await recoverAttempt(store, providers, env, r, a, now()),
          200,
          origin,
        );
      }
      if (op === "create") {
        demand(
          env.ENABLE_SANDBOX_CHECKOUT === "true" &&
            typeof env.APPROVED_POLICY_VERSION === "string" &&
            env.APPROVED_POLICY_VERSION.length > 0,
          503,
          "checkout_disabled",
        );
        const b = await jsonBody(req);
        demand(
          Object.keys(b).length === 1 &&
            ["stripe", "paypal"].includes(b.provider),
          400,
          "invalid_request",
        );
        if (!a) {
          const n = now();
          demand(validQuote(r, env, n), 409, "quote_not_approved");
          // Stripe requires at least 30 min until session expiry. Never issue a checkout outliving the quote.
          const exp = Math.min(
            Math.floor(Date.parse(r.quoteExpiresAt) / 1000),
            Math.floor(n / 1000) + 3600,
          );
          demand(
            exp >= Math.floor(n / 1000) + 1860,
            409,
            "quote_expires_too_soon",
          );
          a = await store.createAttempt(regId, {
            registrationId: regId,
            ownerId: participant,
            provider: b.provider,
            ...(env.ENABLE_ATTEMPT_RECOVERY === "true" || r.paymentRecoveryCount
              ? { attemptNonce: random() }
              : {}),
            amountMinor: r.quoteMinor,
            currency: "EUR",
            policyVersion: r.policyVersion,
            quoteExpiresAt: r.quoteExpiresAt,
            checkoutExpires: exp,
            createdAt: new Date(n).toISOString(),
            ...(env.ENABLE_PAYMENT_RECONCILIATION === "true"
              ? {
                  eventId: env.EVENT_ID,
                  nextReconcileAt: new Date(n + 300000).toISOString(),
                }
              : {}),
            providerRef: null,
            checkoutUrl: null,
            paid: false,
            reviewRequired: false,
            paymentRef: null,
            paidAt: null,
            lastVerifiedAt: null,
          });
          if (!a) a = await store.attempt(regId);
        }
        demand(
          a &&
            a.ownerId === participant &&
            a.registrationId === regId &&
            a.provider === b.provider,
          409,
          "existing_attempt_requires_reconciliation",
        );
        demand(
          a.paid !== true && a.reviewRequired !== true,
          409,
          "already_paid_or_review",
        );
        if (
          !validQuote(r, env, now()) ||
          r.quoteMinor !== a.amountMinor ||
          r.policyVersion !== a.policyVersion ||
          r.quoteExpiresAt !== a.quoteExpiresAt ||
          now() / 1000 >= a.checkoutExpires
        ) {
          await store.patchAttempt(regId, { reviewRequired: true });
          if (a.provider === "stripe" && a.providerRef)
            await providers.expire(a);
          throw new Fault(409, "quote_changed_or_expired");
        }
        // Stable idempotency within a conservative retry window. Outside it, require explicit reconciliation.
        if (!a.providerRef) {
          demand(
            now() - Date.parse(a.createdAt) < 300000,
            409,
            "creation_requires_reconciliation",
          );
          const current = await quotedRegistration(regId);
          demand(
            current &&
              current.ownerId === participant &&
              validQuote(current, env, now()) &&
              current.quoteMinor === a.amountMinor &&
              current.policyVersion === a.policyVersion &&
              current.quoteExpiresAt === a.quoteExpiresAt,
            409,
            "quote_changed_or_expired",
          );
          const created = await providers.create(a);
          a = await store.patchAttempt(regId, created);
        }
        const latest = await quotedRegistration(regId);
        if (
          !latest ||
          latest.ownerId !== participant ||
          !validQuote(latest, env, now()) ||
          latest.quoteMinor !== a.amountMinor ||
          latest.policyVersion !== a.policyVersion ||
          latest.quoteExpiresAt !== a.quoteExpiresAt
        ) {
          await store.patchAttempt(regId, { reviewRequired: true });
          if (a.provider === "stripe" && a.providerRef)
            await providers.expire(a);
          throw new Fault(409, "quote_changed_or_expired");
        }
        demand(
          a.paid !== true && a.reviewRequired !== true,
          409,
          "already_paid_or_review",
        );
        return response(
          {
            ...publicStatus(a, latest, env, now()),
            checkoutUrl: checkoutUrl(a.checkoutUrl, a.provider),
          },
          200,
          origin,
        );
      }
      demand(a, 409, "payment_not_started");
      const body = await jsonBody(req);
      demand(Object.keys(body).length === 0, 400, "invalid_request");
      if (op === "capture") {
        demand(a.provider === "paypal", 409, "invalid_provider");
        if (
          env.ENABLE_SANDBOX_CHECKOUT === "true" &&
          !a.paid &&
          !a.reviewRequired &&
          now() / 1000 < a.checkoutExpires &&
          validQuote(r, env, now()) &&
          r.quoteMinor === a.amountMinor &&
          r.policyVersion === a.policyVersion &&
          r.quoteExpiresAt === a.quoteExpiresAt
        ) {
          await providers.capture(a, async () => {
            const [latest, registration] = await Promise.all([
              store.attempt(regId),
              quotedRegistration(regId),
            ]);
            demand(
              latest &&
                latest.ownerId === participant &&
                latest.providerRef === a.providerRef &&
                !latest.paid &&
                !latest.reviewRequired &&
                registration &&
                registration.ownerId === participant &&
                validQuote(registration, env, now()) &&
                registration.quoteMinor === a.amountMinor &&
                registration.policyVersion === a.policyVersion &&
                registration.quoteExpiresAt === a.quoteExpiresAt &&
                now() / 1000 < a.checkoutExpires,
              409,
              "capture_approval_changed",
            );
          });
        }
      }
      a = await verify(a);
      if (
        a.providerRef &&
        !a.paid &&
        (env.ENABLE_SANDBOX_CHECKOUT !== "true" ||
          !validQuote(r, env, now()) ||
          r.quoteMinor !== a.amountMinor ||
          r.policyVersion !== a.policyVersion ||
          r.quoteExpiresAt !== a.quoteExpiresAt ||
          now() / 1000 >= a.checkoutExpires)
      ) {
        if (!a.reviewRequired)
          a = await store.patchAttempt(regId, { reviewRequired: true });
        if (a.provider === "stripe") await providers.expire(a);
      }
      return response(
        publicStatus(a, await quotedRegistration(regId), env, now()),
        200,
        origin,
      );
    } catch (err) {
      return response(
        { error: err instanceof Fault ? err.code : "internal_error" },
        err instanceof Fault ? err.status : 500,
        origin,
      );
    } finally {
      try {
        await release();
      } catch {}
    }
  };
}
export async function reconcilePayments(store, providers, env, now) {
  if (env.ENABLE_PAYMENT_RECONCILIATION !== "true") return { processed: 0 };
  const until = Date.parse(env.RECONCILIATION_UNTIL);
  demand(Number.isFinite(until), 503, "reconciliation_config_required");
  if (now >= until) return { processed: 0 };
  const rows = await store.dueAttempts(now);
  let processed = 0,
    errors = 0;
  for (const a of rows) {
    let release = async () => {},
      acquired = false;
    try {
      release = await acquireAttemptLease(env, a.$id, Date.now());
      acquired = true;
      demand(
        a.eventId === env.EVENT_ID &&
          a.registrationId === a.$id &&
          id(a.ownerId),
        409,
        "attempt_contract_mismatch",
      );
      const r = await currentRegistration(store, env, a.$id);
      demand(
        r && r.ownerId === a.ownerId && r.eventId === env.EVENT_ID,
        409,
        "attempt_contract_mismatch",
      );
      const active = await store.attempt(a.$id);
      if (
        !active ||
        active.providerRef !== a.providerRef ||
        active.attemptNonce !== a.attemptNonce
      )
        continue;
      if (
        ["REFUNDED", "PARTIALLY_REFUNDED", "CANCELLED_UNPAID"].includes(
          r.cancellationState,
        )
      ) {
        await store.patchAttempt(a.$id, { nextReconcileAt: null });
        continue;
      }
      if (a.providerRef)
        await verifySettlement(store, providers, env, a, () => now);
      else if (now - Date.parse(a.createdAt) > 300000)
        await store.patchAttempt(a.$id, { reviewRequired: true });
      await store.patchAttempt(a.$id, {
        nextReconcileAt: new Date(now + 900000).toISOString(),
      });
      processed++;
    } catch {
      errors++;
      if (acquired && a.eventId === env.EVENT_ID && id(a.$id))
        try {
          const current = await store.attempt(a.$id);
          if (
            current?.providerRef === a.providerRef &&
            current?.attemptNonce === a.attemptNonce &&
            current?.ownerId === a.ownerId
          )
            await store.patchAttempt(a.$id, {
              nextReconcileAt: new Date(now + 300000).toISOString(),
            });
        } catch {}
    } finally {
      try {
        await release();
      } catch {}
    }
  }
  return { processed, errors };
}
export async function scheduledPayments(env, now = Date.now(), task) {
  const enabled =
    task === "refund"
      ? env.ENABLE_REFUND_PROCESSOR === "true"
      : task === "reconciliation"
        ? env.ENABLE_PAYMENT_RECONCILIATION === "true"
        : false;
  if (!enabled) return { processed: 0 };
  sandbox(env);
  const state = durableState(env),
    key = "payment-cron:" + env.EVENT_ID + ":" + task,
    claim = random();
  if (!(await state(key, "lease", { claim, until: now + 600000 }, now)).ok)
    return { processed: 0 };
  try {
    const providers = makeProviders(env);
    if (task === "refund")
      return {
        cancellation: await runCancellationQueue({
          store: lifecycleStore(env, env.APPWRITE_API_KEY),
          providers,
          env,
          now,
          acquire: (k) => acquireAttemptLease(env, k, Date.now()),
        }),
      };
    return {
      reconciliation: await reconcilePayments(
        makeStore(env),
        providers,
        env,
        now,
      ),
    };
  } finally {
    await state(key, "release", { claim }, Date.now());
  }
}
export default {
  fetch: createHandler(),
  scheduled(event, env, ctx) {
    ctx.waitUntil(
      scheduledPayments(
        env,
        Date.now(),
        event.cron === "*/5 * * * *"
          ? "reconciliation"
          : event.cron === "1-59/5 * * * *"
            ? "refund"
            : null,
      ),
    );
  },
};
