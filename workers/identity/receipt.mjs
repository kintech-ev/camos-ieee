// Transactional acknowledgement only. Appwrite+Resend SMTP handles authentication OTP.
import {
  demand,
  id,
  outbound,
  Fault,
} from "../registration-payment/security.mjs";
import { address } from "./util.mjs";
export async function sendRegistrationReceipt({
  env,
  record,
  registrationId,
  account,
  now,
  store,
  fetcher = fetch,
}) {
  demand(
    env.ENABLE_REGISTRATION_EMAIL === "true" &&
      typeof env.RESEND_API_KEY === "string" &&
      env.RESEND_API_KEY.length >= 16 &&
      address(env.RESEND_FROM_EMAIL),
    503,
    "receipt_disabled",
  );
  demand(
    record &&
      record.$id === registrationId &&
      id(registrationId) &&
      record.ownerId === account.$id &&
      record.eventId === env.EVENT_ID &&
      record.status === "SUBMITTED",
    403,
    "receipt_not_authorized",
  );
  // Never send to a payer or user-supplied recipient. Changed account contacts require support.
  demand(
    address(record.contactEmail) &&
      account.emailVerification === true &&
      account.email.toLowerCase() === record.contactEmail.toLowerCase(),
    409,
    "receipt_contact_changed",
  );
  if (record.receiptAcceptedAt && record.receiptProviderId)
    return { accepted: true };
  const submitted = Date.parse(record.submittedAt);
  // Provider idempotency window is 24 hours; refuse uncertain retries after 12 hours.
  demand(
    Number.isFinite(submitted) &&
      now >= submitted &&
      now - submitted < 12 * 3600000,
    409,
    "receipt_retry_window_closed",
  );
  const response = await outbound(
    fetcher,
    "https://api.resend.com/emails",
    {
      method: "POST",
      headers: {
        Authorization: "Bearer " + env.RESEND_API_KEY,
        "Content-Type": "application/json",
        "Idempotency-Key": "camos-registration-receipt-v1/" + registrationId,
      },
      body: JSON.stringify({
        from: "CAMoS 2027 <" + env.RESEND_FROM_EMAIL + ">",
        to: [record.contactEmail],
        subject: "CAMoS 2027 — registration received",
        text:
          "Your conference registration was received.\n\nReference: " +
          registrationId +
          "\n\nThis message acknowledges submission only. Eligibility, payment and attendance confirmation are separate. Sign in to the participant portal to review the current status.\n\nCAMoS 2027",
      }),
    },
    8192,
  );
  if (!response.ok) throw new Fault(503, "receipt_unavailable");
  demand(
    typeof response.body.id === "string" &&
      /^[A-Za-z0-9-]{1,128}$/.test(response.body.id),
    502,
    "invalid_receipt_response",
  );
  await store.markReceipt(registrationId, {
    receiptAcceptedAt: new Date(now).toISOString(),
    receiptProviderId: response.body.id,
    ...(env.ENABLE_RECEIPT_QUEUE === "true"
      ? {
          nextReceiptAt: null,
          receiptDeliveryStatus: "accepted",
          nextDeliveryCheckAt:
            env.ENABLE_RECEIPT_DELIVERY_CHECK === "true"
              ? new Date(now + 300000).toISOString()
              : null,
        }
      : {}),
  });
  return { accepted: true };
}
