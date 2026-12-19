"use strict";
import { createRegistrationUI } from "./registration.js";
const $ = (id) => document.getElementById(id),
  sections = ["access", "contact", "otp", "participant", "registration"];
const msg = (text) => {
  $("message").textContent = text || "";
};
function view(id) {
  for (const name of sections) $(name).hidden = name !== id;
}
const errors = {
  registration_disabled: "Registration is not enabled in this environment.",
  registration_changed:
    "Another session changed this registration. Reload the saved version before continuing.",
  submission_closed_or_policy_changed:
    "Submission is closed or the policy changed. Reload the registration.",
  required_registration_fields: "Complete the required registration fields.",
  invalid_registration_fields: "Check your registration fields.",
  invalid_billing_email: "Enter a valid billing email.",
  payment_request_rejected:
    "The payment service could not complete this request. Refresh the status before retrying.",
  quote_not_approved: "Checkout is not currently available.",
  identity_disabled:
    "The staging identity service is disabled. Contact the organization.",
  invalid_or_expired_code:
    "Incorrect or expired code. Try again or start over.",
  rate_limited: "Too many requests. Please wait before trying again.",
  identity_already_linked:
    "This identity cannot be linked to this account. Contact support.",
  sign_out_first: "Sign out before using a different method.",
  verified_account_required: "This account requires further verification.",
  link_expired: "The identity link expired. Start again.",
};
async function request(path, body) {
  const r = await fetch(path, {
    method: body === undefined ? "GET" : "POST",
    credentials: "same-origin",
    cache: "no-store",
    redirect: "error",
    ...(body === undefined
      ? {}
      : {
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }),
  });
  const x = await r.json();
  if (!r.ok)
    throw new Error(
      errors[x.error] ||
        "Unable to complete the request. Please try again or contact support.",
    );
  return x;
}
const api = (path, body) => request("/api/auth/" + path, body);
let busy = false,
  account = null;
async function run(fn) {
  if (busy) return;
  busy = true;
  document.querySelectorAll("button").forEach((b) => (b.disabled = true));
  msg("");
  try {
    await fn();
  } catch (e) {
    msg(e.message || "Unable to complete the request.");
  } finally {
    busy = false;
    document.querySelectorAll("button").forEach((b) => (b.disabled = false));
  }
}
async function load() {
  const a = await api("me");
  if (a.authenticated) {
    account = a;
    $("suggestions").replaceChildren();
    view("participant");
    $("verified-email").textContent = a.email;
    for (const k of ["name", "institution", "country"])
      $(k).value = a.profile[k] || "";
    $("linked").replaceChildren();
    for (const p of a.providers) {
      const el = document.createElement("p");
      el.textContent =
        p.provider.toUpperCase() +
        (p.orcidId ? " · " + p.orcidId : " · Connected");
      $("linked").append(el);
    }
    if (a.providers.some((p) => p.provider === "orcid")) {
      try {
        const data = await api("affiliations");
        const box = $("suggestions");
        box.replaceChildren();
        for (const s of data.suggestions) {
          const button = document.createElement("button");
          button.type = "button";
          button.textContent = "Use " + s.name;
          button.onclick = () => {
            $("institution").value = s.name;
          };
          box.append(button);
        }
        if (!$("institution").value && data.suggestions.length)
          $("institution").value = data.suggestions[0].name;
      } catch {
        msg("ORCID suggestions unavailable. Enter your institution manually.");
      }
    }
    return;
  }
  account = null;
  registration.clear();
  $("profile-form").reset();
  $("suggestions").replaceChildren();
  $("linked").replaceChildren();
  $("verified-email").textContent = "";
  if (a.otpPending) {
    view("otp");
    return;
  }
  if (a.pendingProvider) {
    view("contact");
    $("link-copy").textContent =
      "You authenticated with " +
      a.pendingProvider.toUpperCase() +
      ". Verify an email address to link it to a new or existing CAMoS account. No account is joined solely by a provider email.";
    return;
  }
  view("access");
}
for (const button of document.querySelectorAll("[data-provider]"))
  button.onclick = () =>
    run(async () => {
      const r = await api("oauth/start", { provider: button.dataset.provider });
      const u = new URL(r.authorizationUrl);
      const allowed = {
        orcid: ["https://orcid.org", "https://sandbox.orcid.org"],
        google: ["https://accounts.google.com"],
        microsoft: ["https://login.microsoftonline.com"],
      };
      if (
        !allowed[button.dataset.provider].includes(u.origin) ||
        u.username ||
        u.password
      )
        throw new Error("Unsafe provider redirect");
      location.assign(u.href);
    });
$("login-tab").onclick = () => {
  $("access-title").textContent = "Sign in to CAMoS";
  $("access-copy").textContent =
    "Use your academic identity or a one-time email code.";
  $("login-tab").setAttribute("aria-pressed", "true");
  $("register-tab").setAttribute("aria-pressed", "false");
};
$("register-tab").onclick = () => {
  $("access-title").textContent = "Create your CAMoS account";
  $("access-copy").textContent =
    "Verify an email address to create an account. If this email is already registered, the same account is used.";
  $("login-tab").setAttribute("aria-pressed", "false");
  $("register-tab").setAttribute("aria-pressed", "true");
};
$("email-form").onsubmit = (e) => {
  e.preventDefault();
  run(async () => {
    await api("email/start", { email: $("email").value, link: false });
    view("otp");
  });
};
$("contact-form").onsubmit = (e) => {
  e.preventDefault();
  run(async () => {
    await api("email/start", { email: $("contact-email").value, link: true });
    view("otp");
  });
};
$("otp-form").onsubmit = (e) => {
  e.preventDefault();
  run(async () => {
    const code = $("code").value;
    $("code").value = "";
    await api("email/verify", { code });
    await load();
  });
};
$("profile-form").onsubmit = (e) => {
  e.preventDefault();
  run(async () => {
    await api("profile", {
      name: $("name").value,
      institution: $("institution").value,
      country: $("country").value,
    });
    msg("Profile saved.");
  });
};
for (const b of document.querySelectorAll("[data-cancel]"))
  b.onclick = () =>
    run(async () => {
      await api("logout", {});
      await load();
    });
$("logout").onclick = () =>
  run(async () => {
    await api("logout", {});
    $("profile-form").reset();
    $("suggestions").replaceChildren();
    $("linked").replaceChildren();
    $("verified-email").textContent = "";
    await load();
  });
const initialUrl = new URL(location.href);
const paymentReturn = initialUrl.searchParams.has("registration");
const registration = createRegistrationUI({
  request,
  run,
  view,
  msg,
  profile: () => ({
    name: $("name").value,
    institution: $("institution").value,
    country: $("country").value,
  }),
  signout: async () => {
    await api("logout", {});
    $("profile-form").reset();
    $("suggestions").replaceChildren();
    $("linked").replaceChildren();
    $("verified-email").textContent = "";
    await load();
  },
  search: location.search,
});
$("open-registration").onclick = () => run(() => registration.open());
$("reg-account").onclick = () =>
  run(async () => {
    registration.clear();
    await load();
  });
const error = initialUrl.searchParams.get("status") === "auth-failed";
history.replaceState(null, "", "/");
run(async () => {
  await load();
  if (error) msg("Sign-in did not complete. Please start again.");
  else if (paymentReturn && account) await registration.open();
});
