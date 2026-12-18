import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRegistrationUI } from "../src/identity/registration.js";
// DOM contract test; this does not simulate CSS, browser security headers or layout.
const html = readFileSync(
  new URL("../src/identity/index.html", import.meta.url),
  "utf8",
);
function fixture() {
  const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map((x) => x[1]);
  assert.equal(new Set(ids).size, ids.length);
  class Element {
    constructor() {
      this.value = "";
      this.hidden = false;
      this.children = [];
      this.attrs = {};
      this.checked = false;
      this.textContent = "";
      this.classList = { toggle() {} };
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
    addEventListener() {}
    querySelectorAll() {
      return [];
    }
    reportValidity() {
      return true;
    }
    checkValidity() {
      return true;
    }
    closest() {
      return null;
    }
  }
  const els = Object.fromEntries(ids.map((id) => [id, new Element()]));
  const get = (id) => {
    assert.ok(els[id], id);
    return els[id];
  };
  get("reg-steps").children = Array.from({ length: 4 }, () => new Element());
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
  const doc = {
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
  });
  const choose = (key) => {
    for (const l of get("reg-categories").children)
      l.children[0].checked = l.children[0].value === key;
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
  f.get("reg-payerType").value = "self";
  await f.get("reg-next").onclick();
  assert.equal(f.get("reg-review-step").hidden, false);
  await assert.rejects(f.get("reg-submit").onclick(), /Accept/);
  f.get("reg-accept").checked = true;
  await f.get("reg-submit").onclick();
  assert.equal(f.get("reg-submitted").hidden, false);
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
