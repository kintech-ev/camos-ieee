import {
  conference,
  registration,
  registrationCategories,
  registrationPeriods,
  formatDeadline,
} from "../content-strings.ts";
export function model(asset, options = {}) {
  return {
    conference,
    registration,
    categories: registrationCategories,
    periods: registrationPeriods.map((p) => ({
      ...p,
      deadline: p.until ? formatDeadline(p.until) : conference.dates,
    })),
    logo: asset("camos-logo.png"),
    negativeLogo: asset("camos-footer.webp"),
    photo: asset("split-hero.webp"),
    publicRegistrationUrl: options.publicRegistrationUrl || null,
  };
}
export function shell(data, initial = "welcome") {
  if (
    ![
      "welcome",
      "login",
      "account-create",
      "verify",
      "staff-login",
      "register",
      "participant",
      "admin",
    ].includes(initial)
  )
    throw new Error("Invalid preview route");
  return `<div id="portal" class="portal-app" data-initial="${initial}"></div><script type="application/json" id="portal-data">${JSON.stringify(data).replace(/</g, "\\u003c")}</script>`;
}
