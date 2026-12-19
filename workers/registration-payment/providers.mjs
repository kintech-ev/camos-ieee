import {
  demand,
  providerId,
  asDecimal,
  checkoutUrl,
  returnUrl,
  outbound,
  assertUpstream,
  paymentEnvironment,
} from "../security/security.mjs";
const stripeBase = "https://api.stripe.com/v1";
const stripeId = (v, contract) =>
  providerId(v) && v.startsWith(contract.stripeSessionPrefix);
const piId = (v) => providerId(v) && v.startsWith("pi_");
export async function paymentIdempotencyKey(env, attempt, operation) {
  const scope = [
    env.PAYMENT_ENV === "sandbox" ? "camos-sandbox-v4" : "camos-production-v1",
    env.APPWRITE_PROJECT_ID,
    env.EVENT_ID,
    attempt.provider,
    attempt.$id,
  ];
  if (attempt.attemptNonce) scope.push(attempt.attemptNonce);
  scope.push(operation);
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(JSON.stringify(scope)),
  );
  return Array.from(new Uint8Array(digest).slice(0, 16), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
}
const keyFor = paymentIdempotencyKey;
const providerCustomId = (a) =>
  a.attemptNonce ? a.$id + "." + a.attemptNonce : a.$id;
const nonceMatches = (metadata, a) =>
  !a.attemptNonce || metadata?.attempt_nonce === a.attemptNonce;
const validPayPalId = (v) =>
  typeof v === "string" && /^[A-Z0-9]{8,40}$/.test(v);
export function makeProviders(env, fetcher = fetch) {
  const contract = paymentEnvironment(env);
  const paypalBase = contract.paypalApiBase;
  const stripe = async (path, method = "GET", params, key) =>
    assertUpstream(
      await outbound(fetcher, stripeBase + path, {
        method,
        headers: {
          Authorization: "Bearer " + env.STRIPE_SECRET_KEY,
          ...(params
            ? { "Content-Type": "application/x-www-form-urlencoded" }
            : {}),
          ...(key ? { "Idempotency-Key": key } : {}),
        },
        ...(params ? { body: new URLSearchParams(params) } : {}),
      }),
    );
  const token = async () => {
    const r = assertUpstream(
      await outbound(fetcher, paypalBase + "/v1/oauth2/token", {
        method: "POST",
        headers: {
          Authorization:
            "Basic " +
            btoa(env.PAYPAL_CLIENT_ID + ":" + env.PAYPAL_CLIENT_SECRET),
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: "grant_type=client_credentials",
      }),
    );
    demand(
      typeof r.access_token === "string" && r.access_token.length < 8192,
      502,
      "invalid_provider_response",
    );
    return r.access_token;
  };
  const paypal = async (path, method = "GET", data, key) =>
    assertUpstream(
      await outbound(fetcher, paypalBase + path, {
        method,
        headers: {
          Authorization: "Bearer " + (await token()),
          "Content-Type": "application/json",
          ...(key ? { "PayPal-Request-Id": key } : {}),
          Prefer: "return=representation",
        },
        ...(data ? { body: JSON.stringify(data) } : {}),
      }),
    );
  const stripeContract = (s, a) => {
    demand(
      stripeId(s.id, contract) &&
        s.livemode === contract.stripeLivemode &&
        s.mode === "payment" &&
        s.client_reference_id === a.$id &&
        s.metadata?.registration_id === a.$id &&
        nonceMatches(s.metadata, a) &&
        s.currency === "eur" &&
        s.amount_total === a.amountMinor,
      409,
      "provider_contract_mismatch",
    );
    if (a.providerRef)
      demand(s.id === a.providerRef, 409, "provider_reference_mismatch");
  };
  const paypalContract = (o, a) => {
    const p = o.purchase_units?.[0];
    demand(
      validPayPalId(o.id) &&
        (!a.providerRef || o.id === a.providerRef) &&
        o.intent === "CAPTURE" &&
        o.purchase_units?.length === 1 &&
        p?.reference_id === a.$id &&
        p?.custom_id === providerCustomId(a) &&
        p?.amount?.currency_code === "EUR" &&
        p?.amount?.value === asDecimal(a.amountMinor) &&
        p?.payee?.merchant_id === env.PAYPAL_MERCHANT_ID,
      409,
      "provider_contract_mismatch",
    );
    return p;
  };
  return {
    async create(a) {
      if (a.provider === "stripe") {
        const s = await stripe(
          "/checkout/sessions",
          "POST",
          {
            mode: "payment",
            "payment_method_types[0]": "card",
            "line_items[0][quantity]": "1",
            "line_items[0][price_data][currency]": "eur",
            "line_items[0][price_data][unit_amount]": String(a.amountMinor),
            "line_items[0][price_data][product_data][name]":
              "CAMoS conference registration",
            client_reference_id: a.$id,
            "metadata[registration_id]": a.$id,
            "payment_intent_data[metadata][registration_id]": a.$id,
            ...(a.attemptNonce
              ? {
                  "metadata[attempt_nonce]": a.attemptNonce,
                  "payment_intent_data[metadata][attempt_nonce]":
                    a.attemptNonce,
                }
              : {}),
            success_url: returnUrl(env, a.$id, "stripe", "returned"),
            cancel_url: returnUrl(env, a.$id, "stripe", "cancelled"),
            allow_promotion_codes: "false",
            expires_at: String(a.checkoutExpires),
          },
          await keyFor(env, a, "create"),
        );
        stripeContract(s, a);
        demand(s.status === "open", 409, "checkout_not_open");
        return {
          providerRef: s.id,
          checkoutUrl: checkoutUrl(s.url, "stripe", contract.mode),
        };
      }
      const o = await paypal(
        "/v2/checkout/orders",
        "POST",
        {
          intent: "CAPTURE",
          purchase_units: [
            {
              reference_id: a.$id,
              custom_id: providerCustomId(a),
              description: "CAMoS conference registration",
              amount: { currency_code: "EUR", value: asDecimal(a.amountMinor) },
            },
          ],
          payment_source: {
            paypal: {
              experience_context: {
                shipping_preference: "NO_SHIPPING",
                user_action: "PAY_NOW",
                return_url: returnUrl(env, a.$id, "paypal", "returned"),
                cancel_url: returnUrl(env, a.$id, "paypal", "cancelled"),
              },
            },
          },
        },
        await keyFor(env, a, "create"),
      );
      demand(validPayPalId(o.id), 502, "invalid_provider_response");
      const full = await paypal("/v2/checkout/orders/" + o.id);
      paypalContract(full, a);
      const link =
        o.links?.find((x) => ["approve", "payer-action"].includes(x.rel))
          ?.href ||
        full.links?.find((x) => ["approve", "payer-action"].includes(x.rel))
          ?.href;
      return {
        providerRef: o.id,
        checkoutUrl: checkoutUrl(link, "paypal", contract.mode),
      };
    },
    async expire(a) {
      demand(
        a.provider === "stripe" && stripeId(a.providerRef, contract),
        409,
        "invalid_provider_reference",
      );
      const session = await stripe("/checkout/sessions/" + a.providerRef);
      stripeContract(session, a);
      if (session.status === "open") {
        const expired = await stripe(
          "/checkout/sessions/" + a.providerRef + "/expire",
          "POST",
          {},
          await keyFor(env, a, "expire"),
        );
        stripeContract(expired, a);
        demand(expired.status === "expired", 409, "expiry_unconfirmed");
      }
    },
    async verify(a) {
      if (a.provider === "stripe") {
        demand(
          stripeId(a.providerRef, contract),
          409,
          "invalid_provider_reference",
        );
        const s = await stripe("/checkout/sessions/" + a.providerRef);
        stripeContract(s, a);
        if (s.payment_status !== "paid" || s.status !== "complete") return null;
        demand(piId(s.payment_intent), 409, "invalid_provider_reference");
        const pi = await stripe("/payment_intents/" + s.payment_intent);
        demand(
          pi.id === s.payment_intent &&
            pi.livemode === contract.stripeLivemode &&
            pi.status === "succeeded" &&
            pi.currency === "eur" &&
            pi.amount === a.amountMinor &&
            pi.amount_received === a.amountMinor &&
            pi.metadata?.registration_id === a.$id &&
            nonceMatches(pi.metadata, a),
          409,
          "provider_contract_mismatch",
        );
        demand(
          providerId(pi.latest_charge) && pi.latest_charge.startsWith("ch_"),
          409,
          "invalid_charge_reference",
        );
        const charge = await stripe("/charges/" + pi.latest_charge);
        demand(
          charge.id === pi.latest_charge &&
            charge.payment_intent === pi.id &&
            charge.livemode === contract.stripeLivemode &&
            charge.paid === true &&
            charge.captured === true &&
            charge.disputed === false &&
            charge.refunded === false &&
            charge.amount_refunded === 0 &&
            charge.amount === a.amountMinor &&
            charge.amount_captured === a.amountMinor &&
            charge.currency === "eur" &&
            Number.isSafeInteger(charge.created),
          409,
          "charge_mismatch",
        );
        return {
          paymentRef: pi.id,
          paidAt: new Date(charge.created * 1000).toISOString(),
        };
      }
      demand(validPayPalId(a.providerRef), 409, "invalid_provider_reference");
      const o = await paypal("/v2/checkout/orders/" + a.providerRef);
      const p = paypalContract(o, a);
      if (o.status !== "COMPLETED") return null;
      const captures = p.payments?.captures;
      demand(
        Array.isArray(captures) && captures.length === 1,
        409,
        "capture_mismatch",
      );
      const cap = captures[0];
      demand(
        validPayPalId(cap.id) &&
          cap.status === "COMPLETED" &&
          cap.final_capture === true &&
          cap.amount?.currency_code === "EUR" &&
          cap.amount?.value === asDecimal(a.amountMinor),
        409,
        "capture_mismatch",
      );
      const liveCap = await paypal("/v2/payments/captures/" + cap.id);
      demand(
        liveCap.id === cap.id &&
          liveCap.status === "COMPLETED" &&
          liveCap.amount?.currency_code === "EUR" &&
          liveCap.amount?.value === asDecimal(a.amountMinor),
        409,
        "capture_mismatch",
      );
      demand(
        Number.isFinite(Date.parse(cap.create_time)),
        409,
        "capture_timestamp_missing",
      );
      return {
        paymentRef: cap.id,
        paidAt: new Date(cap.create_time).toISOString(),
      };
    },
    async capture(a, authorize = async () => {}) {
      demand(
        a.provider === "paypal" && validPayPalId(a.providerRef),
        409,
        "invalid_provider_reference",
      );
      const o = await paypal("/v2/checkout/orders/" + a.providerRef);
      paypalContract(o, a);
      if (o.status === "COMPLETED") return;
      demand(o.status === "APPROVED", 409, "paypal_not_approved");
      await authorize();
      await paypal(
        "/v2/checkout/orders/" + a.providerRef + "/capture",
        "POST",
        {},
        await keyFor(env, a, "capture"),
      );
    },
    async confirmUnpaid(a) {
      if (a.provider === "stripe") {
        await this.expire(a);
        const s = await stripe("/checkout/sessions/" + a.providerRef);
        stripeContract(s, a);
        if (s.status !== "expired" || s.payment_status !== "unpaid")
          return "review";
        if (s.payment_intent) {
          demand(piId(s.payment_intent), 409, "invalid_provider_reference");
          const p = await stripe("/payment_intents/" + s.payment_intent);
          if (
            p.id !== s.payment_intent ||
            p.livemode !== contract.stripeLivemode ||
            p.status !== "canceled" ||
            p.amount_received !== 0 ||
            p.metadata?.registration_id !== a.$id ||
            !nonceMatches(p.metadata, a)
          )
            return "review";
        }
        return "unpaid";
      }
      demand(validPayPalId(a.providerRef), 409, "invalid_provider_reference");
      const o = await paypal("/v2/checkout/orders/" + a.providerRef);
      const p = paypalContract(o, a);
      return o.status === "VOIDED" && !p.payments?.captures?.length
        ? "unpaid"
        : "review";
    },
    async createFullRefund(a) {
      return this.createRefund(a, a.amountMinor);
    },
    async createPartialRefund(a, amount) {
      demand(
        Number.isSafeInteger(amount) && amount > 0 && amount < a.amountMinor,
        409,
        "invalid_refund_amount",
      );
      return this.createRefund(a, amount);
    },
    async createRefund(a, amount) {
      demand(
        Number.isSafeInteger(amount) && amount > 0 && amount <= a.amountMinor,
        409,
        "invalid_refund_amount",
      );
      // Re-fetch exact original successful charge/capture, not a client or staff-supplied amount.
      const e = await this.verify(a);
      demand(e?.paymentRef === a.paymentRef, 409, "refund_payment_mismatch");
      if (a.provider === "stripe") {
        demand(piId(a.paymentRef), 409, "invalid_provider_reference");
        const r = await stripe(
          "/refunds",
          "POST",
          {
            payment_intent: a.paymentRef,
            amount: String(amount),
            "metadata[registration_id]": a.$id,
          },
          await keyFor(
            env,
            a,
            amount === a.amountMinor
              ? "full-refund-v1"
              : "partial-refund-v1:" + amount,
          ),
        );
        demand(
          providerId(r.id) &&
            r.id.startsWith("re_") &&
            r.payment_intent === a.paymentRef &&
            r.amount === amount &&
            r.currency === "eur" &&
            r.metadata?.registration_id === a.$id,
          409,
          "refund_contract_mismatch",
        );
        return r.id;
      }
      demand(validPayPalId(a.paymentRef), 409, "invalid_provider_reference");
      const r = await paypal(
        "/v2/payments/captures/" + a.paymentRef + "/refund",
        "POST",
        { amount: { currency_code: "EUR", value: asDecimal(amount) } },
        await keyFor(
          env,
          a,
          amount === a.amountMinor
            ? "full-refund-v1"
            : "partial-refund-v1:" + amount,
        ),
      );
      demand(
        validPayPalId(r.id) &&
          r.amount?.currency_code === "EUR" &&
          r.amount?.value === asDecimal(amount),
        409,
        "refund_contract_mismatch",
      );
      return r.id;
    },
    async verifyFullRefund(a, ref) {
      return this.verifyRefund(a, ref, a.amountMinor);
    },
    async verifyPartialRefund(a, ref, amount) {
      demand(
        Number.isSafeInteger(amount) && amount > 0 && amount < a.amountMinor,
        409,
        "invalid_refund_amount",
      );
      return this.verifyRefund(a, ref, amount);
    },
    async verifyRefund(a, ref, amount) {
      demand(
        Number.isSafeInteger(amount) && amount > 0 && amount <= a.amountMinor,
        409,
        "invalid_refund_amount",
      );
      if (a.provider === "stripe") {
        demand(
          providerId(ref) && ref.startsWith("re_") && piId(a.paymentRef),
          409,
          "refund_reference_invalid",
        );
        const s = await stripe("/checkout/sessions/" + a.providerRef);
        stripeContract(s, a);
        demand(
          s.payment_intent === a.paymentRef,
          409,
          "refund_payment_mismatch",
        );
        const r = await stripe("/refunds/" + ref);
        demand(
          r.id === ref &&
            r.payment_intent === a.paymentRef &&
            r.amount === amount &&
            r.currency === "eur" &&
            r.metadata?.registration_id === a.$id,
          409,
          "refund_contract_mismatch",
        );
        if (["failed", "canceled"].includes(r.status)) return "failed";
        if (r.status !== "succeeded") return "pending";
        demand(
          providerId(r.charge) && r.charge.startsWith("ch_"),
          409,
          "refund_charge_mismatch",
        );
        const c = await stripe("/charges/" + r.charge);
        demand(
          c.id === r.charge &&
            c.livemode === contract.stripeLivemode &&
            c.payment_intent === a.paymentRef &&
            c.currency === "eur" &&
            c.amount === a.amountMinor &&
            c.amount_refunded === amount &&
            c.refunded === (amount === a.amountMinor) &&
            !c.disputed,
          409,
          "refund_charge_mismatch",
        );
        return "succeeded";
      }
      demand(
        validPayPalId(ref) &&
          validPayPalId(a.paymentRef) &&
          validPayPalId(a.providerRef),
        409,
        "refund_reference_invalid",
      );
      const o = await paypal("/v2/checkout/orders/" + a.providerRef),
        p = paypalContract(o, a);
      demand(
        p.payments?.captures?.length === 1 &&
          p.payments.captures[0].id === a.paymentRef,
        409,
        "refund_payment_mismatch",
      );
      const r = await paypal("/v2/payments/refunds/" + ref);
      demand(
        r.id === ref &&
          r.amount?.currency_code === "EUR" &&
          r.amount?.value === asDecimal(amount),
        409,
        "refund_contract_mismatch",
      );
      const link = r.links?.find((l) => l.rel === "up")?.href;
      let u;
      try {
        u = new URL(link);
      } catch {
        demand(false, 409, "refund_capture_binding_missing");
      }
      demand(
        u.protocol === "https:" &&
          !u.username &&
          !u.password &&
          !u.port &&
          !u.search &&
          !u.hash &&
          contract.paypalApiHosts.includes(u.hostname) &&
          u.pathname === "/v2/payments/captures/" + a.paymentRef,
        409,
        "refund_capture_binding_missing",
      );
      if (["FAILED", "CANCELLED"].includes(r.status)) return "failed";
      if (r.status !== "COMPLETED") return "pending";
      const c = await paypal("/v2/payments/captures/" + a.paymentRef);
      if (amount < a.amountMinor) {
        const refunds = p.payments?.refunds;
        demand(
          Array.isArray(refunds) &&
            refunds.length === 1 &&
            refunds[0].id === ref &&
            refunds[0].status === "COMPLETED" &&
            refunds[0].amount?.currency_code === "EUR" &&
            refunds[0].amount?.value === asDecimal(amount),
          409,
          "refund_total_mismatch",
        );
      }
      demand(
        c.id === a.paymentRef &&
          c.amount?.currency_code === "EUR" &&
          c.amount?.value === asDecimal(a.amountMinor) &&
          c.status ===
            (amount === a.amountMinor ? "REFUNDED" : "PARTIALLY_REFUNDED"),
        409,
        "refund_capture_mismatch",
      );
      return "succeeded";
    },
    async paypalWebhook(event, headers) {
      const names = [
        "auth-algo",
        "cert-url",
        "transmission-id",
        "transmission-sig",
        "transmission-time",
      ];
      const values = Object.fromEntries(
        names.map((k) => [k.replaceAll("-", "_"), headers.get("paypal-" + k)]),
      );
      demand(
        names.every(
          (k) =>
            typeof headers.get("paypal-" + k) === "string" &&
            headers.get("paypal-" + k).length <= 4096,
        ),
        400,
        "invalid_webhook_headers",
      );
      demand(
        values.auth_algo === "SHA256withRSA" &&
          Number.isFinite(Date.parse(values.transmission_time)),
        400,
        "invalid_webhook_headers",
      );
      // Postback to PayPal, never fetch an attacker-controlled cert URL.
      let cert;
      try {
        cert = new URL(values.cert_url);
      } catch {
        demand(false, 400, "invalid_webhook_headers");
      }
      demand(
        cert.protocol === "https:" &&
          !cert.username &&
          !cert.password &&
          !cert.port &&
          contract.paypalApiHosts.includes(cert.hostname) &&
          cert.pathname.startsWith("/v1/notifications/certs/"),
        400,
        "invalid_webhook_headers",
      );
      const v = await paypal(
        "/v1/notifications/verify-webhook-signature",
        "POST",
        { ...values, webhook_id: env.PAYPAL_WEBHOOK_ID, webhook_event: event },
      );
      demand(
        v.verification_status === "SUCCESS",
        401,
        "invalid_webhook_signature",
      );
    },
    async stripeDispute(ref) {
      demand(
        providerId(ref) && ref.startsWith("du_"),
        400,
        "invalid_dispute_reference",
      );
      const d = await stripe("/disputes/" + ref);
      demand(
        d.id === ref &&
          d.livemode === contract.stripeLivemode &&
          d.currency === "eur" &&
          Number.isSafeInteger(d.amount) &&
          d.amount > 0 &&
          providerId(d.charge) &&
          d.charge.startsWith("ch_"),
        409,
        "dispute_contract_mismatch",
      );
      const c = await stripe("/charges/" + d.charge);
      demand(
        c.id === d.charge &&
          c.livemode === contract.stripeLivemode &&
          piId(c.payment_intent) &&
          (!d.payment_intent || c.payment_intent === d.payment_intent) &&
          c.currency === "eur" &&
          c.amount >= d.amount,
        409,
        "dispute_contract_mismatch",
      );
      const registration = await this.stripePaymentRegistration(
        c.payment_intent,
      );
      const due = d.evidence_details?.due_by;
      return {
        registration,
        provider: "stripe",
        ref,
        paymentRef: c.payment_intent,
        amountMinor: d.amount,
        status: d.status,
        dueAt:
          Number.isSafeInteger(due) && due > 0
            ? new Date(due * 1000).toISOString()
            : null,
      };
    },
    async paypalDispute(ref) {
      demand(
        typeof ref === "string" && /^PP-[A-Z0-9-]{4,90}$/.test(ref),
        400,
        "invalid_dispute_reference",
      );
      const d = await paypal("/v1/customer/disputes/" + ref);
      const tx = d.disputed_transactions;
      demand(
        d.dispute_id === ref &&
          Array.isArray(tx) &&
          tx.length === 1 &&
          validPayPalId(tx[0].seller_transaction_id) &&
          d.dispute_amount?.currency_code === "EUR" &&
          typeof d.dispute_amount?.value === "string" &&
          /^\d{1,6}\.\d{2}$/.test(d.dispute_amount.value),
        409,
        "dispute_contract_mismatch",
      );
      const paymentRef = tx[0].seller_transaction_id,
        cap = await paypal("/v2/payments/captures/" + paymentRef);
      const order = cap.supplementary_data?.related_ids?.order_id;
      demand(
        cap.id === paymentRef &&
          validPayPalId(order) &&
          cap.amount?.currency_code === "EUR",
        409,
        "dispute_contract_mismatch",
      );
      const registration = await this.paypalOrderRegistration(order);
      const due = d.seller_response_due_date;
      return {
        registration,
        order,
        provider: "paypal",
        ref,
        paymentRef,
        amountMinor: Number(d.dispute_amount.value.replace(".", "")),
        status: d.status,
        dueAt:
          typeof due === "string" && Number.isFinite(Date.parse(due))
            ? new Date(due).toISOString()
            : null,
      };
    },
    async paypalMatchesCapture(a, ref) {
      const o = await paypal("/v2/checkout/orders/" + a.providerRef);
      const p = paypalContract(o, a);
      demand(
        p.payments?.captures?.length === 1 && p.payments.captures[0].id === ref,
        409,
        "provider_reference_mismatch",
      );
    },
    async stripeEventPaymentRef(event) {
      const resource = event.data?.object || {};
      if (piId(resource.payment_intent)) return resource.payment_intent;
      const charge =
        event.type === "charge.refunded" ? resource.id : resource.charge;
      demand(
        providerId(charge) && charge.startsWith("ch_"),
        503,
        "charge_reconciliation_required",
      );
      const c = await stripe("/charges/" + charge);
      demand(
        c.id === charge &&
          c.livemode === contract.stripeLivemode &&
          piId(c.payment_intent),
        409,
        "charge_mismatch",
      );
      return c.payment_intent;
    },
    async stripeMatchesIntent(a, ref) {
      demand(
        stripeId(a.providerRef, contract) && piId(ref),
        503,
        "binding_not_ready",
      );
      const session = await stripe("/checkout/sessions/" + a.providerRef);
      stripeContract(session, a);
      demand(
        session.payment_intent === ref,
        409,
        "provider_reference_mismatch",
      );
    },
    async stripePaymentRegistration(ref) {
      demand(piId(ref), 400, "invalid_provider_reference");
      const pi = await stripe("/payment_intents/" + ref);
      demand(
        pi.id === ref && pi.livemode === contract.stripeLivemode,
        409,
        "provider_reference_mismatch",
      );
      return pi.metadata?.registration_id;
    },
    async paypalEventOrder(event) {
      // Optional related IDs are not guaranteed in refunds. Resolve only known first-party resources by validated IDs, never arbitrary links.
      const resource = event.resource || {},
        related = resource.supplementary_data?.related_ids || {};
      let capture = related.capture_id;
      if (
        !capture &&
        event.event_type === "PAYMENT.CAPTURE.REFUNDED" &&
        validPayPalId(resource.id)
      ) {
        const refund = await paypal("/v2/payments/refunds/" + resource.id);
        demand(refund.id === resource.id, 409, "refund_reference_mismatch");
        if (refund.supplementary_data?.related_ids?.order_id)
          return refund.supplementary_data.related_ids.order_id;
        capture = refund.supplementary_data?.related_ids?.capture_id;
        if (!capture) {
          const link = refund.links?.find((l) => l.rel === "up")?.href;
          try {
            const u = new URL(link);
            const m = u.pathname.match(
              /^\/v2\/payments\/captures\/([A-Z0-9]{8,40})$/,
            );
            if (
              u.protocol === "https:" &&
              !u.username &&
              !u.password &&
              !u.port &&
              !u.search &&
              !u.hash &&
              contract.paypalApiHosts.includes(u.hostname) &&
              m
            )
              capture = m[1];
          } catch {}
        }
      }
      if (!capture && event.event_type !== "PAYMENT.CAPTURE.REFUNDED")
        capture = resource.id;
      if (!validPayPalId(capture)) return null;
      const c = await paypal("/v2/payments/captures/" + capture);
      demand(c.id === capture, 409, "capture_reference_mismatch");
      return c.supplementary_data?.related_ids?.order_id || null;
    },
    async paypalOrderRegistration(orderId) {
      demand(validPayPalId(orderId), 400, "invalid_provider_reference");
      const o = await paypal("/v2/checkout/orders/" + orderId);
      demand(o.id === orderId, 409, "provider_reference_mismatch");
      return o.purchase_units?.[0]?.reference_id;
    },
  };
}
