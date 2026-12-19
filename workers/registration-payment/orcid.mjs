import { demand, outbound, assertUpstream } from "../security/security.mjs";
export const validOrcid = (v) => {
  if (typeof v !== "string" || !/^\d{4}-\d{4}-\d{4}-\d{3}[\dX]$/.test(v))
    return false;
  const digits = v.replaceAll("-", "");
  let total = 0;
  for (const n of digits.slice(0, 15)) total = (total + Number(n)) * 2;
  const check = (12 - (total % 11)) % 11;
  return digits[15] === (check === 10 ? "X" : String(check));
};
function dateValue(d) {
  const y = Number(d?.year?.value || 0),
    m = Number(d?.month?.value || 1),
    day = Number(d?.day?.value || 1);
  return y * 10000 + m * 100 + day;
}
export function parseAffiliations(records, now = new Date()) {
  const today =
      now.getUTCFullYear() * 10000 +
      (now.getUTCMonth() + 1) * 100 +
      now.getUTCDate(),
    result = [];
  for (const [kind, data] of Object.entries(records))
    for (const group of Array.isArray(data?.["affiliation-group"])
      ? data["affiliation-group"]
      : [])
      for (const entry of Array.isArray(group?.summaries)
        ? group.summaries
        : []) {
        const a =
          entry?.[
            kind === "employment" ? "employment-summary" : "education-summary"
          ];
        if (!a || a.visibility !== "PUBLIC") continue;
        const raw = a.organization?.name;
        if (typeof raw !== "string") continue;
        const name = raw.trim().slice(0, 180);
        if (!name || /[\u0000-\u001f\u007f]/.test(name)) continue;
        const start = dateValue(a["start-date"]),
          end = a["end-date"] ? dateValue(a["end-date"]) : 0;
        if (start > today || (end && end < today)) continue; // suggestions only, never evidence of current status
        result.push({ name, kind, start });
      }
  result.sort((a, b) => b.start - a.start || a.name.localeCompare(b.name));
  return result
    .filter((x, i) => result.findIndex((y) => y.name === x.name) === i)
    .slice(0, 10)
    .map(({ name, kind }) => ({ name, kind, source: "ORCID public record" }));
}
export async function getAffiliations(identity, env, fetcher = fetch) {
  if (
    !identity ||
    identity.orcidVerified !== true ||
    !validOrcid(identity.orcidId)
  )
    return [];
  if (!env.ORCID_CLIENT_ID || !env.ORCID_CLIENT_SECRET) return [];
  demand(
    ["sandbox", "public"].includes(env.ORCID_ENV),
    503,
    "invalid_orcid_config",
  );
  const mode = env.ORCID_ENV,
    tokenHost =
      mode === "sandbox" ? "https://sandbox.orcid.org" : "https://orcid.org",
    apiHost =
      mode === "sandbox"
        ? "https://pub.sandbox.orcid.org"
        : "https://pub.orcid.org";
  const token = assertUpstream(
    await outbound(fetcher, tokenHost + "/oauth/token", {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({
        client_id: env.ORCID_CLIENT_ID,
        client_secret: env.ORCID_CLIENT_SECRET,
        grant_type: "client_credentials",
        scope: "/read-public",
      }),
    }),
  );
  demand(
    typeof token.access_token === "string" && token.access_token.length < 8192,
    502,
    "invalid_provider_response",
  );
  const read = (kind) =>
    outbound(fetcher, apiHost + "/v3.0/" + identity.orcidId + "/" + kind, {
      headers: {
        Accept: "application/vnd.orcid+json",
        Authorization: "Bearer " + token.access_token,
      },
    });
  const [emp, edu] = await Promise.all([
    read("employments"),
    read("educations"),
  ]);
  return parseAffiliations({
    employment: emp.ok ? emp.body : null,
    education: edu.ok ? edu.body : null,
  });
}
