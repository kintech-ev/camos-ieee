import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  createRegistrationUI,
  paymentReturnNotice,
} from "../src/identity/registration.js";
// DOM contract test; this does not simulate CSS, browser security headers or layout.
const html = readFileSync(
  new URL("../src/identity/index.html", import.meta.url),
  "utf8",
);
const css = readFileSync(
  new URL("../src/identity/auth.css", import.meta.url),
  "utf8",
);
function fixture({ search = "" } = {}) {
  const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map((x) => x[1]);
  assert.equal(new Set(ids).size, ids.length);
  let doc;
  class Element {
    constructor() {
      this.value = "";
      this.hidden = false;
      this.valid = true;
      this.children = [];
      this.attrs = {};
      this.events = {};
      this.checked = false;
      this.textContent = "";
      this.classList = { toggle() {} };
    }
    focus() {
      doc.activeElement = this;
    }
    append(...children) {
      this.children.push(...children);
    }
    replaceChildren(...children) {
      this.children = children;
    }
    setAttribute(k, v) {
      this.attrs[k] = v;
    }
    removeAttribute(k) {
      delete this.attrs[k];
    }
    addEventListener(type, handler) {
      this.events[type] = handler;
    }
    querySelectorAll() {
      return [];
    }
    reportValidity() {
      return true;
    }
    checkValidity() {
      return this.valid;
    }
    closest(selector) {
      if (
        selector === "[hidden]" &&
        this.id === "reg-paperId" &&
        get("reg-paper-box").hidden
      )
        return get("reg-paper-box");
      return null;
    }
    querySelector(selector) {
      if (selector === "legend")
        return (
          this.children.find((child) => child.tagName === "LEGEND") || null
        );
      if (selector === 'input[type="radio"]')
        return (
          this.children
            .map((child) => child.children?.[0])
            .find((child) => child?.type === "radio") || null
        );
      return null;
    }
  }
  const els = Object.fromEntries(ids.map((id) => [id, new Element()]));
  for (const [id, element] of Object.entries(els)) element.id = id;
  const get = (id) => {
    assert.ok(els[id], id);
    return els[id];
  };
  get("reg-steps").children = Array.from({ length: 4 }, () => new Element());
  for (const step of ["category", "participant", "billing", "review"]) {
    const fieldset = get("reg-" + step + "-step");
    const controls = {
      category: ["reg-paperId"],
      participant: ["reg-name", "reg-institution", "reg-country"],
      billing: [
        "reg-payerType",
        "reg-payerName",
        "reg-payerEmail",
        "reg-payerCountry",
      ],
      review: [],
    }[step];
    fieldset.querySelectorAll = (selector) => {
      assert.equal(selector, "input:not([type=radio]), select");
      return controls.map(get);
    };
    const legend = {
      id: "reg-" + step + "-legend",
      focus() {
        doc.activeElement = this;
      },
    };
    fieldset.querySelector = (selector) =>
      selector === "legend" ? legend : null;
  }
  get("registration-form").reset = () => {
    for (const n of [
      "name",
      "institution",
      "country",
      "paperId",
      "payerType",
      "payerName",
      "payerEmail",
      "payerCountry",
    ])
      get("reg-" + n).value = "";
  };
  doc = {
    getElementById: get,
    createElement: () => new Element(),
    querySelector: (q) => {
      assert.equal(q, 'input[name="reg-category"]:checked');
      return (
        get("reg-categories")
          .children.map((x) => x.children[0])
          .find((x) => x.checked) || null
      );
    },
  };
  let state,
    loggedOut = false,
    screen,
    msgText = "",
    calls = [],
    currentOwner = "owner1",
    paymentReply = {
      status: "awaiting_payment",
      environment: "production",
      provider: "stripe",
      amountMinor: 40000,
      currency: "EUR",
      checkoutUrl: "https://checkout.stripe.com/c/pay/fixture",
    };
  const categories = [
    {
      key: "full-regular",
      label: "Full regular",
      feeMinor: 40000,
      author: false,
      student: false,
    },
    {
      key: "full-student-author",
      label: "Full student author",
      feeMinor: 40000,
      author: true,
      student: true,
    },
  ];
  const fresh = () => ({
    registrationId: "sample-" + currentOwner,
    version: 0,
    status: "DRAFT",
    fields: {
      category: "",
      name: "",
      institution: "",
      country: "",
      paperId: "",
      payerType: "",
      payerName: "",
      payerEmail: "",
      payerCountry: "",
    },
    contactEmail: currentOwner + "@example.test",
    catalog: {
      categories,
      policyVersion: "policy1",
      policyUrl: "https://example.test/policy",
      submissionOpen: true,
    },
    requirements: { student: null, author: null },
    receipt: { enabled: false, accepted: false },
    payment: {
      approved: false,
      checkoutAvailable: false,
      bridgeEnabled: false,
    },
  });
  const byOwner = new Map();
  state = fresh();
  byOwner.set(currentOwner, state);
  const req = async (path, body) => {
    calls.push({ path, body });
    if (path.endsWith("/payment/create") || path.endsWith("/payment"))
      return structuredClone(paymentReply);
    if (path.endsWith("/save")) {
      assert.equal(body.version, state.version);
      state = { ...state, version: state.version + 1, fields: body.fields };
    } else if (path.endsWith("/submit")) {
      assert.equal(body.version, state.version);
      assert.equal(body.accepted, true);
      state = { ...state, version: state.version + 1, status: "SUBMITTED" };
    } else assert.equal(path, "/api/registration");
    byOwner.set(currentOwner, state);
    return structuredClone(state);
  };
  globalThis.document = doc;
  const ui = createRegistrationUI({
    request: req,
    run: (fn) => fn(),
    view: (id) => (screen = id),
    msg: (s) => (msgText = s),
    profile: () => ({
      name: "Sample",
      institution: "Example University",
      country: "Brazil",
    }),
    signout: async () => {
      loggedOut = true;
      ui.clear();
    },
    search,
  });
  const choose = (key) => {
    for (const label of get("reg-categories").children) {
      const input = label.children[0];
      input.checked = input.value === key;
      if (input.checked) input.events.change?.();
    }
  };
  return {
    ui,
    get,
    choose,
    calls,
    setPayment: (value) => {
      paymentReply = value;
    },
    submitState: () => {
      state = {
        ...state,
        status: "SUBMITTED",
        payment: {
          ...state.payment,
          approved: true,
          bridgeEnabled: true,
          checkoutAvailable: true,
        },
      };
      byOwner.set(currentOwner, state);
    },
    owner: (id) => {
      currentOwner = id;
      state = byOwner.get(id) || fresh();
    },
    get loggedOut() {
      return loggedOut;
    },
    get screen() {
      return screen;
    },
    get msg() {
      return msgText;
    },
    get focused() {
      return doc.activeElement?.id;
    },
    get focusedType() {
      return doc.activeElement?.type;
    },
  };
}
test("real registration UI step events: save and exit, resume, review then submit", async () => {
  const f = fixture();
  await f.ui.open();
  assert.equal(f.screen, "registration");
  assert.equal(f.get("reg-name").value, "Sample");
  f.choose("full-regular");
  await f.get("reg-next").onclick();
  assert.equal(f.get("reg-participant-step").hidden, false);
  assert.equal(f.focused, "reg-participant-legend");
  f.get("reg-name").value = "Edited participant";
  await f.get("reg-save").onclick();
  assert.equal(f.loggedOut, true);
  assert.equal(f.get("reg-name").value, "");
  await f.ui.open();
  assert.equal(f.get("reg-name").value, "Edited participant");
  assert.equal(f.get("reg-categories").children[0].children[0].checked, true);
  await f.get("reg-next").onclick();
  await f.get("reg-next").onclick();
  assert.equal(f.get("reg-billing-step").hidden, false);
  assert.equal(f.focused, "reg-billing-legend");
  f.get("reg-payerType").value = "self";
  await f.get("reg-next").onclick();
  assert.equal(f.get("reg-review-step").hidden, false);
  assert.equal(f.focused, "reg-review-legend");
  await assert.rejects(f.get("reg-submit").onclick(), /Accept/);
  assert.equal(f.focused, "reg-accept");
  assert.equal(f.get("reg-accept").attrs["aria-invalid"], "true");
  f.get("reg-accept").checked = true;
  await f.get("reg-submit").onclick();
  assert.equal(f.get("reg-submitted").hidden, false);
  assert.equal(f.focused, "reg-status");
  assert.equal(f.get("reg-editor").hidden, true);
  assert.ok(
    f
      .get("reg-final-summary")
      .children.some((e) => e.textContent === "Edited participant"),
  );
  f.owner("owner2");
  await f.ui.open();
  assert.equal(f.get("reg-name").value, "Sample");
  assert.equal(f.get("reg-final-summary").children.length, 0);
  assert.equal(f.get("reg-contact-email").textContent, "owner2@example.test");
  delete globalThis.document;
});

test("registration validation identifies and focuses invalid fields", async () => {
  const f = fixture();
  await f.ui.open();
  f.choose("full-regular");
  await f.get("reg-next").onclick();
  f.get("reg-name").value = "";
  f.get("reg-country").value = "";

  await assert.rejects(f.get("reg-next").onclick(), /Enter your full name/);
  assert.equal(f.focused, "reg-name");
  assert.equal(f.get("reg-name").attrs["aria-invalid"], "true");
  assert.equal(f.get("reg-name-error").hidden, false);
  assert.equal(f.get("reg-country-error").hidden, true);

  f.get("reg-name").value = "Sample Participant";
  f.get("reg-country").value = "Brazil";
  await f.get("reg-next").onclick();
  f.get("reg-payerType").value = "institution";
  f.get("reg-payerType").onchange();
  assert.equal(f.get("reg-payerName").required, true);
  assert.equal(f.get("reg-payerEmail").required, true);
  assert.equal(f.get("reg-payerCountry").required, true);
  await assert.rejects(
    f.get("reg-next").onclick(),
    /payer name or organization/,
  );
  assert.equal(f.focused, "reg-payerName");
  assert.equal(f.get("reg-payerName").attrs["aria-invalid"], "true");
  assert.equal(f.get("reg-payerName-error").hidden, false);
  await f.get("reg-back").onclick();
  assert.equal(f.focused, "reg-participant-legend");
  delete globalThis.document;
});

test("registration validation focuses missing categories and invalid paper references", async () => {
  const f = fixture();
  await f.ui.open();
  await assert.rejects(
    f.get("reg-next").onclick(),
    /Choose a registration category/,
  );
  assert.equal(f.get("reg-categories").attrs["aria-invalid"], "true");
  assert.equal(f.get("reg-category-error").hidden, false);
  assert.equal(f.focusedType, "radio");

  f.choose("full-student-author");
  f.get("reg-paperId").value = "invalid paper reference";
  f.get("reg-paperId").valid = false;
  await assert.rejects(
    f.get("reg-next").onclick(),
    /Check the highlighted field/,
  );
  assert.equal(f.get("reg-paperId").attrs["aria-invalid"], "true");
  assert.equal(f.get("reg-paperId-error").hidden, false);
  assert.equal(f.focused, "reg-paperId");
  delete globalThis.document;
});

test("billing validation focuses malformed email and missing country", async () => {
  const f = fixture();
  await f.ui.open();
  f.choose("full-regular");
  await f.get("reg-next").onclick();
  f.get("reg-name").value = "Sample Participant";
  f.get("reg-country").value = "Brazil";
  await f.get("reg-next").onclick();
  f.get("reg-payerType").value = "institution";
  f.get("reg-payerType").onchange();
  f.get("reg-payerName").value = "Example University";
  f.get("reg-payerEmail").value = "invalid email";
  f.get("reg-payerEmail").valid = false;
  f.get("reg-payerCountry").value = "Brazil";

  await assert.rejects(f.get("reg-next").onclick(), /valid billing email/);
  assert.equal(f.get("reg-payerEmail").attrs["aria-invalid"], "true");
  assert.equal(f.get("reg-payerEmail-error").hidden, false);
  assert.equal(f.focused, "reg-payerEmail");

  f.get("reg-payerEmail").value = "valid@example.test";
  f.get("reg-payerEmail").valid = true;
  f.get("reg-payerCountry").value = "";
  await assert.rejects(
    f.get("reg-next").onclick(),
    /Enter the billing country/,
  );
  assert.equal(f.get("reg-payerCountry").attrs["aria-invalid"], "true");
  assert.equal(f.get("reg-payerCountry-error").hidden, false);
  assert.equal(f.focused, "reg-payerCountry");
  delete globalThis.document;
});

test("registration required fields have accessible semantics and contact email is not a label", () => {
  assert.match(html, /id="reg-name"[^>]*required/);
  assert.match(html, /id="reg-country"[^>]*required/);
  assert.match(html, /id="reg-payerType"[^>]*required/);
  assert.match(html, /id="reg-name"[^>]*autocomplete="name"/);
  assert.match(html, /id="reg-name"[^>]*aria-describedby="reg-name-error"/);
  assert.match(
    html,
    /id="reg-payerEmail"[^>]*aria-describedby="reg-payerEmail-error"/,
  );
  assert.match(html, /<p[^>]*>Verified contact email<\/p>/);
  assert.doesNotMatch(html, /<label>Verified contact email<\/label>/);
});

test("provider sign-in buttons use brand labels and decorative logos", () => {
  const providers = [
    ...html.matchAll(
      /<button[^>]*data-provider="([^"]+)"[^>]*>([\s\S]*?)<\/button>/g,
    ),
  ];
  assert.deepEqual(
    providers.map((match) => match[1]),
    ["orcid", "google", "microsoft"],
  );
  const labels = Object.fromEntries(
    providers.map((match) => [
      match[1],
      match[2]
        .replace(/<[^>]*>/g, " ")
        .replace(/\s+/g, " ")
        .trim(),
    ]),
  );
  assert.deepEqual(labels, {
    orcid: "Sign in with ORCID iD",
    google: "Continue with Google",
    microsoft: "Sign in with Microsoft",
  });
  for (const [, , body] of providers)
    assert.match(body, /<svg[^>]*aria-hidden="true"[^>]*focusable="false"/);
});

test("provider sign-in buttons share typography and icon sizing", () => {
  const providerStyles = css.slice(
    css.indexOf(".provider-button"),
    css.indexOf(".separator"),
  );
  assert.match(providerStyles, /font-family:\s*inherit;/);
  assert.match(providerStyles, /font-size:\s*15px;/);
  assert.match(providerStyles, /font-weight:\s*600;/);
  assert.match(providerStyles, /width:\s*22px;/);
  assert.match(providerStyles, /height:\s*22px;/);
  assert.equal(
    (providerStyles.match(/font-(?:family|size|weight):/g) || []).length,
    3,
  );
});

test("sign-in screen uses an accessible segmented control and form-first layout", () => {
  const script = readFileSync(
    new URL("../src/identity/auth.js", import.meta.url),
    "utf8",
  );
  assert.match(html, /role="tablist"[^>]*aria-label="Account access"/);
  assert.match(
    html,
    /id="login-tab"[^>]*role="tab"[^>]*aria-selected="true"[^>]*aria-controls="access-panel"/,
  );
  assert.match(
    html,
    /id="register-tab"[^>]*role="tab"[^>]*aria-selected="false"[^>]*aria-controls="access-panel"/,
  );
  assert.match(
    html,
    /id="access-panel"[^>]*role="tabpanel"[^>]*aria-labelledby="login-tab"/,
  );
  assert.doesNotMatch(html, /id="access-switch"/);
  assert.match(script, /\$\("access-panel"\)\.setAttribute\(/);
  assert.match(script, /ArrowRight/);
  assert.match(html, /id="email"[^>]*aria-describedby="email-help"/);
  assert.match(
    html,
    /id="email-help"[^>]*>[\s\S]*?six-digit verification code[\s\S]*?No password/,
  );
  assert.match(
    script,
    /Creating an account is separate from conference registration/,
  );
  assert.match(
    css,
    /grid-template-columns:\s*minmax\(0,\s*45fr\)\s*minmax\(0,\s*55fr\);/,
  );
  assert.match(css, /\.workspace\s*\{[^}]*order:\s*-1;/);
  assert.match(css, /\.environment\s*\{[^}]*border-top:/);
  assert.match(css, /\.environment\s*\{[^}]*color:\s*var\(--muted\)/);
  assert.doesNotMatch(css, /\.auth-switch/);
  assert.match(
    css,
    /@font-face\s*\{[^}]*font-family:\s*"Inter"[^}]*src:\s*url\("\/inter-variable\.ttf"\)/,
  );
  assert.match(css, /font-family:\s*Inter,/);
});

test("registration focus indicator has at least 3:1 contrast on light surfaces", () => {
  const focusColor = css.match(/--focus:\s*(#[\da-f]{6})/i)?.[1];
  assert.ok(focusColor);
  assert.match(css, /outline:\s*3px solid var\(--focus\)/);
  const luminance = (hex) => {
    const [r, g, b] = hex.match(/[\da-f]{2}/gi).map((value) => {
      const channel = parseInt(value, 16) / 255;
      return channel <= 0.04045
        ? channel / 12.92
        : ((channel + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  for (const background of ["#ffffff", "#eef4f8", "#eaf4fa"]) {
    const contrast =
      (Math.max(luminance(focusColor), luminance(background)) + 0.05) /
      (Math.min(luminance(focusColor), luminance(background)) + 0.05);
    assert.ok(
      contrast >= 3,
      `${focusColor} against ${background}: ${contrast}`,
    );
  }
});
test("registration UI accepts only checkout hosts for the returned payment environment", async () => {
  const f = fixture(),
    redirects = [];
  globalThis.location = { assign: (url) => redirects.push(url) };
  await f.get("reg-stripe").onclick();
  assert.equal(redirects[0], "https://checkout.stripe.com/c/pay/fixture");
  f.setPayment({
    status: "awaiting_payment",
    environment: "production",
    provider: "paypal",
    amountMinor: 40000,
    currency: "EUR",
    checkoutUrl: "https://www.paypal.com/checkoutnow?token=fixture",
  });
  await f.get("reg-paypal").onclick();
  assert.equal(
    redirects[1],
    "https://www.paypal.com/checkoutnow?token=fixture",
  );
  f.setPayment({
    status: "awaiting_payment",
    environment: "sandbox",
    provider: "paypal",
    amountMinor: 40000,
    currency: "EUR",
    checkoutUrl: "https://www.paypal.com/checkoutnow?token=cross-mode",
  });
  await assert.rejects(
    f.get("reg-paypal").onclick(),
    /Invalid checkout destination/,
  );
  assert.equal(redirects.length, 2);
  delete globalThis.location;
  delete globalThis.document;
});
test("registration UI reports provider verification without sandbox or attendance claims", async () => {
  const f = fixture();
  f.submitState();
  f.setPayment({
    status: "paid",
    environment: "production",
    provider: "stripe",
    amountMinor: 40000,
    currency: "EUR",
    lastVerifiedAt: new Date().toISOString(),
  });
  await f.ui.open();
  assert.equal(
    f.get("reg-payment-status").textContent,
    "Payment verified by the provider; attendance confirmation remains separate. · €400.00",
  );
  assert.doesNotMatch(
    f.get("reg-payment-status").textContent,
    /sandbox|attendance confirmed/i,
  );
  delete globalThis.document;
});

test("provider return notice never claims payment and ignores unknown outcomes", () => {
  const returned = paymentReturnNotice(
    "?registration=r1&provider=stripe&result=returned",
  );
  const cancelled = paymentReturnNotice(
    "?registration=r1&provider=paypal&result=cancelled",
  );
  assert.match(returned, /redirect does not confirm payment/);
  assert.match(cancelled, /does not confirm that no payment exists/);
  assert.doesNotMatch(
    returned + cancelled,
    /payment (?:is|was) (?:confirmed|recorded)/i,
  );
  assert.equal(
    paymentReturnNotice("?registration=r1&provider=stripe&result=paid"),
    null,
  );
  assert.equal(paymentReturnNotice("?provider=stripe&result=returned"), null);
  assert.equal(
    paymentReturnNotice("?registration=r1&provider=other&result=returned"),
    null,
  );
});

test("clearing registration state removes stale provider return notices", () => {
  const f = fixture();
  const notice = f.get("reg-return-notice");
  notice.textContent = "Stale checkout notice";
  notice.hidden = false;

  f.ui.clear();

  assert.equal(notice.textContent, "");
  assert.equal(notice.hidden, true);
  delete globalThis.document;
});

test("registration displays a provider return notice after loading and consumes it", async () => {
  globalThis.history = { replaceState: () => {} };
  globalThis.location = { pathname: "/participant" };
  const f = fixture({
    search: "?registration=sample-owner1&provider=paypal&result=returned",
  });

  await f.ui.open();

  const notice = f.get("reg-return-notice");
  assert.equal(notice.hidden, false);
  assert.match(notice.textContent, /redirect does not confirm payment/);

  await f.ui.open();
  assert.equal(notice.hidden, true);
  assert.equal(notice.textContent, "");
  delete globalThis.history;
  delete globalThis.location;
  delete globalThis.document;
});

test("provider return notice is not shown for another registration", async () => {
  globalThis.history = { replaceState: () => {} };
  globalThis.location = { pathname: "/participant" };
  const f = fixture({
    search: "?registration=sample-owner1&provider=paypal&result=returned",
  });
  f.owner("owner2");

  await f.ui.open();

  const notice = f.get("reg-return-notice");
  assert.equal(notice.hidden, true);
  assert.equal(notice.textContent, "");
  f.owner("owner1");
  await f.ui.open();
  assert.equal(notice.hidden, true);
  assert.equal(notice.textContent, "");
  delete globalThis.history;
  delete globalThis.location;
  delete globalThis.document;
});
