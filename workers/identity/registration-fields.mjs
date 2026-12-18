import {
  demand,
  id,
  validAmount,
  fixedUrl,
  Fault,
} from "../registration-payment/security.mjs";
import { periodPolicy } from "./pricing.mjs";

export const CATEGORIES = Object.freeze([
  "full-author",
  "full-student-author",
  "full-regular",
  "student-non-author",
  "online",
]);
export const labels = [
  "Full author",
  "Full student author",
  "Full regular",
  "Student (non-author)",
  "Online participation",
];
export const keys = (object, expected) =>
  object &&
  typeof object === "object" &&
  !Array.isArray(object) &&
  Object.keys(object).length === expected.length &&
  expected.every((k) => Object.hasOwn(object, k));
const text = (v, max, required = false) => {
  demand(
    typeof v === "string" &&
      v.length <= max &&
      !/[\u0000-\u001f\u007f]/.test(v),
    400,
    "invalid_registration_fields",
  );
  const s = v.trim();
  demand(!required || s, 400, "required_registration_fields");
  return s;
};
const email = (v) => {
  const s = text(v, 254, true);
  demand(
    /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(s),
    400,
    "invalid_billing_email",
  );
  return s;
};
export const fieldKeys = [
  "category",
  "name",
  "institution",
  "country",
  "paperId",
  "payerType",
  "payerName",
  "payerEmail",
  "payerCountry",
];
export const QUOTE_TTL_MS = 2 * 3600000;
export const QUOTE_LEAD_MS = 31 * 60000;
export function fields(v, complete = false) {
  demand(keys(v, fieldKeys), 400, "invalid_registration_fields");
  const category = text(v.category, 32);
  demand(!category || CATEGORIES.includes(category), 400, "invalid_category");
  demand(!complete || category, 400, "invalid_category");
  const paperId = text(v.paperId, 64);
  const author = ["full-author", "full-student-author"].includes(category);
  demand(author || !paperId, 400, "unexpected_paper_reference");
  demand(
    !paperId || /^[A-Za-z0-9._-]+$/.test(paperId),
    400,
    "invalid_paper_reference",
  );
  const payerType = text(v.payerType, 16);
  demand(
    ["", "self", "institution", "individual"].includes(payerType) &&
      (!complete || payerType),
    400,
    "invalid_payer_type",
  );
  const payerName = text(v.payerName, 180),
    payerEmail = text(v.payerEmail, 254),
    payerCountry = text(v.payerCountry, 100);
  demand(
    payerType !== "self" || (!payerName && !payerEmail && !payerCountry),
    400,
    "unexpected_payer_fields",
  );
  if (complete && payerType !== "self") {
    text(payerName, 180, true);
    email(payerEmail);
    text(payerCountry, 100, true);
  } else if (payerEmail) email(payerEmail);
  return {
    category,
    name: text(v.name, 128, complete),
    institution: text(v.institution, 180),
    country: text(v.country, 100, complete),
    paperId,
    payerType,
    payerName,
    payerEmail,
    payerCountry,
  };
}
export function registrationPolicy(env, now) {
  demand(id(env.EVENT_ID), 503, "registration_config_required");
  const enabled = env.REGISTRATION_ENABLED === "true";
  let catalog = null;
  if (env.REGISTRATION_CATALOG_JSON) {
    try {
      catalog = JSON.parse(env.REGISTRATION_CATALOG_JSON);
    } catch {
      throw new Fault(503, "invalid_catalog");
    }
    if (Array.isArray(catalog?.periods))
      return periodPolicy(catalog, env, now, enabled);
    demand(
      keys(catalog, [
        "eventId",
        "version",
        "currency",
        "openAt",
        "closeAt",
        "policyUrl",
        "fees",
        "autoQuoteCategories",
      ]) &&
        catalog.eventId === env.EVENT_ID &&
        id(catalog.version) &&
        catalog.currency === "EUR",
      503,
      "invalid_catalog",
    );
    const open = Date.parse(catalog.openAt),
      close = Date.parse(catalog.closeAt);
    demand(
      Number.isFinite(open) &&
        Number.isFinite(close) &&
        open < close &&
        catalog.openAt === new Date(open).toISOString() &&
        catalog.closeAt === new Date(close).toISOString(),
      503,
      "invalid_catalog",
    );
    fixedUrl(catalog.policyUrl);
    demand(
      keys(catalog.fees, CATEGORIES) &&
        CATEGORIES.every((c) => validAmount(catalog.fees[c])) &&
        Array.isArray(catalog.autoQuoteCategories) &&
        new Set(catalog.autoQuoteCategories).size ===
          catalog.autoQuoteCategories.length &&
        catalog.autoQuoteCategories.every((c) =>
          ["full-regular", "online"].includes(c),
        ),
      503,
      "invalid_catalog",
    );
  }
  const open = !!(
    enabled &&
    env.REGISTRATION_SUBMISSION_ENABLED === "true" &&
    catalog &&
    now >= Date.parse(catalog.openAt) &&
    now < Date.parse(catalog.closeAt)
  );
  return { enabled, open, catalog };
}
export const emptyFields = () =>
  Object.fromEntries(fieldKeys.map((k) => [k, ""]));
export const publicCatalog = (p) => ({
  enabled: p.enabled,
  submissionOpen: p.open,
  policyVersion: p.catalog?.version ?? null,
  policyUrl: p.catalog?.policyUrl ?? null,
  ...(p.periods
    ? { periodId: p.catalog?.periodId ?? null, periods: p.periods }
    : {}),
  currency: "EUR",
  categories: CATEGORIES.map((key, i) => ({
    key,
    label: labels[i],
    feeMinor: p.catalog?.fees[key] ?? null,
    student: ["full-student-author", "student-non-author"].includes(key),
    author: ["full-author", "full-student-author"].includes(key),
  })),
});
