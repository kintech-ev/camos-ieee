// Approved, versioned fee windows. No implicit defaults or public coupon input.
import {
  demand,
  id,
  validAmount,
  fixedUrl,
} from "../registration-payment/security.mjs";
const cats = [
  "full-author",
  "full-student-author",
  "full-regular",
  "student-non-author",
  "online",
];
const exact = (o, ks) =>
  o &&
  typeof o === "object" &&
  !Array.isArray(o) &&
  Object.keys(o).length === ks.length &&
  ks.every((k) => Object.hasOwn(o, k));
const date = (v) =>
  typeof v === "string" &&
  Number.isFinite(Date.parse(v)) &&
  new Date(Date.parse(v)).toISOString() === v;
const auto = (v) =>
  Array.isArray(v) &&
  new Set(v).size === v.length &&
  v.every((c) => ["full-regular", "online"].includes(c));
export function periodPolicy(c, env, now, enabled) {
  demand(
    exact(c, [
      "eventId",
      "version",
      "currency",
      "policyUrl",
      "periods",
      "lockMinutes",
      "discounts",
    ]) &&
      c.eventId === env.EVENT_ID &&
      id(c.version) &&
      c.currency === "EUR" &&
      Number.isSafeInteger(c.lockMinutes) &&
      c.lockMinutes >= 31 &&
      c.lockMinutes <= 10080 &&
      Array.isArray(c.periods) &&
      c.periods.length >= 1 &&
      c.periods.length <= 12 &&
      Array.isArray(c.discounts) &&
      c.discounts.length <= 20,
    503,
    "invalid_period_catalog",
  );
  fixedUrl(c.policyUrl);
  const seen = new Set();
  let last = -Infinity;
  for (const p of c.periods) {
    demand(
      exact(p, ["id", "openAt", "closeAt", "fees", "autoQuoteCategories"]) &&
        id(p.id) &&
        !seen.has(p.id) &&
        date(p.openAt) &&
        date(p.closeAt) &&
        Date.parse(p.openAt) >= last &&
        Date.parse(p.closeAt) > Date.parse(p.openAt) &&
        exact(p.fees, cats) &&
        cats.every((k) => validAmount(p.fees[k])) &&
        auto(p.autoQuoteCategories),
      503,
      "invalid_period_catalog",
    );
    seen.add(p.id);
    last = Date.parse(p.closeAt);
  }
  const ds = new Set();
  for (const d of c.discounts) {
    demand(
      exact(d, ["id", "categories", "basisPoints"]) &&
        id(d.id) &&
        !ds.has(d.id) &&
        Array.isArray(d.categories) &&
        d.categories.length >= 1 &&
        new Set(d.categories).size === d.categories.length &&
        d.categories.every((k) => cats.includes(k)) &&
        Number.isSafeInteger(d.basisPoints) &&
        d.basisPoints > 0 &&
        d.basisPoints <= 9000,
      503,
      "invalid_discount_catalog",
    );
    ds.add(d.id);
  }
  const period = c.periods.find(
    (p) => now >= Date.parse(p.openAt) && now < Date.parse(p.closeAt),
  );
  const catalog = period
    ? {
        eventId: c.eventId,
        version: c.version,
        currency: c.currency,
        policyUrl: c.policyUrl,
        periodId: period.id,
        openAt: period.openAt,
        closeAt: period.closeAt,
        fees: period.fees,
        autoQuoteCategories: period.autoQuoteCategories,
        lockMinutes: c.lockMinutes,
        discounts: c.discounts,
      }
    : null;
  return {
    enabled,
    catalog,
    open: !!(
      enabled &&
      catalog &&
      env.REGISTRATION_SUBMISSION_ENABLED === "true"
    ),
    periods: c.periods.map((p) => ({
      id: p.id,
      openAt: p.openAt,
      closeAt: p.closeAt,
      fees: p.fees,
    })),
    policyVersion: c.version,
  };
}
export function priceLock(c, category, now) {
  if (!c.periodId) return {};
  return {
    pricePeriodId: c.periodId,
    lockedFeeMinor: c.fees[category],
    priceLockedUntil: new Date(
      Math.min(now + c.lockMinutes * 60000, Date.parse(c.closeAt)),
    ).toISOString(),
    discountId: null,
    discountedFeeMinor: null,
  };
}
export function discountPrice(c, r, ruleId, now) {
  demand(
    c?.periodId &&
      r.pricePeriodId === c.periodId &&
      r.policyVersion === c.version &&
      r.lockedFeeMinor === c.fees[r.category] &&
      Date.parse(r.priceLockedUntil) > now,
    409,
    "price_lock_expired",
  );
  const d = c.discounts.find(
    (x) => x.id === ruleId && x.categories.includes(r.category),
  );
  demand(d, 409, "discount_not_available");
  const amount = Math.floor(
    (r.lockedFeeMinor * (10000 - d.basisPoints)) / 10000,
  );
  demand(
    validAmount(amount) && amount < r.lockedFeeMinor,
    409,
    "discount_not_available",
  );
  return { discountId: d.id, discountedFeeMinor: amount };
}
export function lockedQuote(c, r, now) {
  if (!c?.periodId) {
    demand(!r.pricePeriodId, 409, "price_lock_expired");
    return { amount: c.fees[r.category], end: Date.parse(c.closeAt) };
  }
  demand(
    r.pricePeriodId === c.periodId &&
      r.policyVersion === c.version &&
      r.lockedFeeMinor === c.fees[r.category] &&
      Date.parse(r.priceLockedUntil) > now,
    409,
    "price_lock_expired",
  );
  if (r.discountId) {
    const d = discountPrice(c, r, r.discountId, now);
    demand(
      r.discountedFeeMinor === d.discountedFeeMinor,
      409,
      "discount_mismatch",
    );
  } else demand(r.discountedFeeMinor == null, 409, "discount_mismatch");
  return {
    amount: r.discountedFeeMinor ?? r.lockedFeeMinor,
    end: Math.min(Date.parse(r.priceLockedUntil), Date.parse(c.closeAt)),
  };
}
export const priceContract = (r) =>
  !r.pricePeriodId ||
  (validAmount(r.lockedFeeMinor) &&
    ((r.discountId &&
      validAmount(r.discountedFeeMinor) &&
      r.discountedFeeMinor < r.lockedFeeMinor) ||
      (!r.discountId && r.discountedFeeMinor == null)) &&
    r.quoteMinor === (r.discountedFeeMinor ?? r.lockedFeeMinor) &&
    Number.isFinite(Date.parse(r.priceLockedUntil)) &&
    Date.parse(r.quoteExpiresAt) <= Date.parse(r.priceLockedUntil));
