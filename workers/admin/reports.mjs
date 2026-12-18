import {
  demand,
  id,
  validAmount,
  providerId,
} from "../registration-payment/security.mjs";
const csvCell = (value) => {
  const s = value == null ? "" : String(value);
  // Spreadsheet applications may interpret strings beginning with control or formula prefixes.
  const safe = /^[\s\u0000-\u001f]*[=+\-@]|^[\t\r\n]/.test(s) ? "'" + s : s;
  return '"' + safe.replaceAll('"', '""') + '"';
};
export const csvEncode = (rows) =>
  rows.map((row) => row.map(csvCell).join(",")).join("\r\n") + "\r\n";
export async function financeReport(store, body, env, actor, now, verify) {
  demand(
    Object.keys(body).length === 2 &&
      (body.cursor === null || id(body.cursor)) &&
      typeof body.reason === "string" &&
      body.reason.trim().length >= 5 &&
      body.reason.length <= 500 &&
      !/[\u0000-\u001f\u007f]/.test(body.reason),
    400,
    "invalid_report_request",
  );
  const cats = [
    "full-author",
    "full-student-author",
    "full-regular",
    "student-non-author",
    "online",
  ];
  const rows = await store.list(cats, body.cursor);
  demand(
    Array.isArray(rows) && rows.length <= 26,
    503,
    "report_storage_mismatch",
  );
  for (const r of rows) await verify(r, env);
  const selected = rows.slice(0, 15),
    data = [
      [
        "registration_id",
        "category",
        "currency",
        "provider",
        "recorded_gross_minor",
        "verified_refund_minor",
        "payment_review_required",
        "cancellation_state",
        "dispute_hold",
        "last_verified_at",
        "fees_minor",
        "net_minor",
      ],
    ];
  const payRows = await Promise.all(selected.map((r) => store.payment(r.$id)));
  const jobs = await Promise.all(
    selected.map((r) =>
      ["REFUNDED", "PARTIALLY_REFUNDED"].includes(r.cancellationState)
        ? store.lifecycle().job(r.$id)
        : null,
    ),
  );
  for (let i = 0; i < selected.length; i++) {
    const r = selected[i],
      a = payRows[i],
      j = jobs[i];
    let gross = "",
      refund = "",
      provider = "",
      verified = "";
    if (a) {
      demand(
        a.$id === r.$id &&
          a.registrationId === r.$id &&
          a.ownerId === r.ownerId &&
          (!a.eventId || a.eventId === r.eventId) &&
          ["stripe", "paypal"].includes(a.provider) &&
          a.currency === "EUR" &&
          validAmount(a.amountMinor),
        503,
        "report_storage_mismatch",
      );
      provider = a.provider;
      if (a.paid === true) {
        demand(
          providerId(a.paymentRef) &&
            Number.isFinite(Date.parse(a.paidAt)) &&
            Number.isFinite(Date.parse(a.lastVerifiedAt)),
          503,
          "report_storage_mismatch",
        );
        gross = a.amountMinor;
        verified = a.lastVerifiedAt;
      }
    }
    if (["REFUNDED", "PARTIALLY_REFUNDED"].includes(r.cancellationState))
      demand(j, 503, "report_storage_mismatch");
    if (j) {
      demand(
        j.state === r.cancellationState &&
          j.registrationId === r.$id &&
          j.ownerId === r.ownerId &&
          j.eventId === r.eventId &&
          a?.paid &&
          j.paymentRef === a.paymentRef &&
          validAmount(j.refundMinor) &&
          j.refundMinor <= a.amountMinor &&
          providerId(j.refundRef),
        503,
        "report_storage_mismatch",
      );
      refund = j.refundMinor;
    }
    data.push([
      r.$id,
      r.category,
      "EUR",
      provider,
      gross,
      refund,
      a?.reviewRequired === true || r.paymentIncident === true ? "yes" : "no",
      r.cancellationState ?? "",
      r.paymentIncident === true ? "yes" : "no",
      verified,
      "",
      "",
    ]);
  }
  // The export is an audited operation; no report is returned if the audit write fails.
  await store.recordReport(actor, body.reason.trim(), selected.length, now);
  return {
    csv: csvEncode(data),
    rows: selected.length,
    next: rows.length > 15 ? selected[14].$id : null,
  };
}
