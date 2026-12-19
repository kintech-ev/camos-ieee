import { demand } from "../security/security.mjs";
import { studentCategory } from "../identity/evidence.mjs";
import { normalizedReason } from "../validation/reason.mjs";

export const cats = [
  "full-author",
  "full-student-author",
  "full-regular",
  "student-non-author",
  "online",
];
export const authors = ["full-author", "full-student-author"];
export const scopes = {
  registration: ["registrations.read", cats],
  eligibility: ["eligibility.read", cats.filter(studentCategory)],
  papers: ["papers.read", authors],
  finance: ["finance.read", cats],
};
export const exact = (b, ks) =>
  Object.keys(b).length === ks.length && ks.every((k) => Object.hasOwn(b, k));
export const permitted = (a, p) =>
  demand(a.permissions.includes(p), 403, "permission_denied");
export const reason = (b) => {
  const value = normalizedReason(b);
  demand(value !== null, 400, "reason_required");
  return value;
};
