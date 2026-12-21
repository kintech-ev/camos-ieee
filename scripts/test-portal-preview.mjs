// DOM-contract and state transition tests; browser layout is a separate gate.
import vm from "node:vm";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { model, shell } from "../src/portal/preview.mjs";
const source = readFileSync(
  new URL("../src/portal/client.js", import.meta.url),
  "utf8",
);
const styles = readFileSync(
  new URL("../src/styles.css", import.meta.url),
  "utf8",
);
const storage = new Map();
function launch(
  initial = "welcome",
  hash = "",
  data = model((n) => "asset/" + n),
) {
  const handlers = {},
    docHandlers = {},
    focused = [],
    classes = new Set(),
    tables = [];
  let root;
  const attributes = (text) =>
    Object.fromEntries(
      [...text.matchAll(/([\w-]+)="([^"]*)"/g)].map((m) => [m[1], m[2]]),
    );
  const region = (html, open, close) => {
    const start = html.indexOf(open);
    if (start === -1) return "";
    const end = html.indexOf(close, start + open.length);
    return html.slice(start, end === -1 ? html.length : end);
  };
  const tags = (html, names) =>
    [...html.matchAll(/<(a|button|textarea|input|select)\b([^>]*)>/gi)]
      .filter((m) => names.includes(m[1].toLowerCase()))
      .map((m) => ({ tag: m[1].toLowerCase(), attrs: attributes(m[2]) }));
  const element = (label, dataset = {}) => {
    const el = {
      label,
      dataset,
      getClientRects: () => [{}],
      focus() {
        focused.push(label);
        document.activeElement = el;
      },
    };
    return el;
  };
  let cachedHtml = null;
  const cache = new Map();
  const queryAll = (q) => {
    if (root.innerHTML !== cachedHtml) {
      cachedHtml = root.innerHTML;
      cache.clear();
    }
    const key = q.includes(".p-drawer")
      ? "drawer"
      : q.includes("#portal-admin-menu")
        ? "admin"
        : q.includes('[data-act^="detail:"]')
          ? "detail"
          : "other:" + q;
    if (cache.has(key)) return cache.get(key);
    let result = [];
    if (key === "drawer") {
      const html = region(
        root.innerHTML,
        '<section class="p-drawer"',
        "</section>",
      );
      if (html)
        result = tags(html, ["a", "button", "textarea", "input", "select"]).map(
          ({ tag, attrs }) => {
            const act = attrs["data-act"];
            return element(
              act
                ? "drawer:" + act
                : "drawer:" + (attrs.id || attrs.name || tag),
              act ? { act } : {},
            );
          },
        );
    } else if (key === "admin") {
      const html = region(
        root.innerHTML,
        '<aside id="portal-admin-menu"',
        "</aside>",
      );
      if (html)
        result = tags(html, ["a", "button", "textarea", "input", "select"])
          .filter(({ tag, attrs }) => tag !== "a" || attrs.href)
          .map(({ tag, attrs }) => {
            const act = attrs["data-act"];
            const label = (attrs.class || "").includes("p-side-brand")
              ? "sidebar:brand"
              : act
                ? "sidebar:" + act
                : "sidebar:" + tag;
            return element(label, act ? { act } : {});
          });
    } else if (key === "detail") {
      result = tags(root.innerHTML, ["button", "a"])
        .filter(({ attrs }) => (attrs["data-act"] || "").startsWith("detail:"))
        .map(({ attrs }) => {
          const act = attrs["data-act"];
          return element(act, { act });
        });
    }
    cache.set(key, result);
    return result;
  };
  const document = {
    activeElement: null,
    querySelector: (s) =>
      s === "#portal" ? root : { textContent: JSON.stringify(data) },
    addEventListener: (name, cb) => (docHandlers[name] = cb),
  };
  root = {
    dataset: { initial },
    classList: {
      add: (c) => classes.add(c),
      remove: (c) => classes.delete(c),
    },
    innerHTML: "",
    addEventListener: (name, cb) => (handlers[name] = cb),
    querySelector: (q) => {
      assert.ok(!q.includes("+n+"));
      if (q === "#p-table") {
        const el = { innerHTML: "" };
        tables.push(el);
        return el;
      }
      if (q === "#portal-main")
        return root.innerHTML.includes('id="portal-main"') ? element(q) : null;
      if (q === ".p-hamburger")
        return root.innerHTML.includes('class="p-hamburger"')
          ? element(q)
          : null;
      if (q === ".p-drawer")
        return root.innerHTML.includes('class="p-drawer"') ? element(q) : null;
      return q === "#p-reason"
        ? {
            value: "Synthetic review",
            focus() {},
            setCustomValidity() {},
            reportValidity() {},
          }
        : null;
    },
    querySelectorAll: (q) => {
      assert.ok(!q.includes("+n+"));
      return queryAll(q);
    },
  };
  const location = {
    get hash() {
      return hash;
    },
    set hash(v) {
      hash = v.startsWith("#") ? v : "#" + v;
    },
  };
  vm.runInNewContext(source, {
    document,
    location,
    window: { addEventListener() {}, scrollTo() {} },
    sessionStorage: {
      getItem: (k) => storage.get(k),
      setItem: (k, v) => storage.set(k, v),
      removeItem: (k) => storage.delete(k),
    },
    Intl,
    console,
    crypto,
  });
  const click = (a) =>
    handlers.click({
      target: { closest: () => ({ dataset: { act: a } }) },
      preventDefault() {},
    });
  const input = (name, value, scope = "profile", type = "text") =>
    handlers.input({
      target: { dataset: { scope }, name, value, type, checked: value },
    });
  const submit = (id = "p-wizard", elements) =>
    handlers.submit({ preventDefault() {}, target: { id, elements } });
  const has = (s) => assert.ok(root.innerHTML.includes(s), s);
  const lacks = (s) =>
    assert.ok(!root.innerHTML.includes(s), "unexpected " + s);
  const email = (address) => submit("p-email", { email: { value: address } });
  const verify = (wrong = false) => {
    let code = root.innerHTML.match(/class="p-code">(\d{6})</)?.[1];
    assert.ok(code);
    submit("p-verify", {
      code: { value: wrong ? (code === "000000" ? "000001" : "000000") : code },
    });
  };
  return {
    root,
    tables,
    click,
    input,
    submit,
    has,
    lacks,
    email,
    verify,
    search: (value) =>
      handlers.input({ target: { id: "p-search", dataset: {}, value } }),
    change: (name, value) => handlers.change({ target: { name, value } }),
    focused,
    classes,
    activeLabel: () => document.activeElement?.label || null,
    find: (selector, index = 0) => queryAll(selector)[index] || null,
    keydown: (key, options = {}) => {
      let prevented = false;
      docHandlers.keydown({
        key,
        shiftKey: !!options.shiftKey,
        preventDefault() {
          prevented = true;
        },
      });
      return prevented;
    },
  };
}
let t = launch();
t.has("Registration prototype");
t.has("Local prototype entry");
t.lacks("Registration categories");
t.lacks("Fee schedule");
t.click("participant");
t.has("Sign in to");
t.lacks("Elena Marchetti");
t.click("account-create");
t.has("Create your account");
t.has("Send verification code");
t.click("signin:ORCID");
t.has("Participant information");
t.has("Brazil");
t.has("orcid-demo@example.test");
t.has("Suggested by ORCID");
t.has("Example Research University");
t.click("affiliation:Sample Institute of Technology");
t.has("Sample Institute of Technology");
t.input("institution", "Example Research Institute");
t.submit();
t.has("Choose your registration category");
t.has("Full student author");
t.input("category", "student-author", "draft");
t.change("category", "student-author");
t.click("save");
t.has("Registration draft saved");
t.has("step 2");
t.lacks("Elena Marchetti");
t.lacks("Priya Raman");
t.click("logout");
t.has("Sign in to");
t.click("signin:ORCID");
t.has("Registration draft saved");
t.click("register");
t.has("Choose your registration category");
t.has('value="student-author" checked');
t = launch("participant");
t.has("Registration draft saved");
t.click("register");
t.has("Choose your registration category");
t.submit();
t.has("Student evidence");
t.input("paper", "EC-DEMO", "draft");
t.click("doc");
t.has("Sample enrollment certificate attached");
t.submit();
t.has("Billing information");
t.submit();
t.has("Review your registration");
t.input("consent", true, "draft", "checkbox");
t.submit();
t.has("Under review");
t.has("Submitted");
t.click("checkout");
t.has("Checkout is unavailable");
t.lacks("Elena Marchetti");
t.click("logout");
t.email("alex@example.test");
t.has("Check your email");
t.verify(true);
t.has("Incorrect code");
t.verify();
t.has("No registration yet");
t.lacks("EC-DEMO");
t.lacks("Elena Marchetti");
t.click("register");
t.submit();
t.has("Choose your registration category");
t.input("category", "regular", "draft");
t.change("category", "regular");
t.submit();
t.has("Billing information");
t.click("save");
t.has("step 4");
t.click("logout");
t.click("account-create");
t.email("new@example.test");
t.has("Check your email");
t.verify();
t.has("Participant information");
t.has("new@example.test");
t.click("save");
t.has("step 1");
t.lacks("EC-DEMO");
t.click("admin");
t.has("Staff access");
t.lacks("Elena Marchetti");
t.click("staff-enter");
t.has("Registration overview");
t.has("Elena Marchetti");
t.click("admin:registrations");
t.has("Alex Morgan");
t.click("admin:verification");
t.click("detail:DEMO-7");
t.has("Student evidence");
t.click("decision:Approved");
t.has("Sample decision recorded");
t.click("close-detail");
t.click("admin:authors");
t.click("detail:DEMO-7");
t.click("match:Matched");
t.has("Sample decision recorded");
t.click("close-detail");
t.click("import");
t.has("Import preview");
t.click("import-apply");
t.has("Sample scientific status updated");
for (const [tab, title] of [
  ["finance", "Finance"],
  ["reports", "Reports"],
  ["communications", "Communications"],
  ["settings", "Settings"],
  ["administration", "Administration"],
]) {
  t.click("admin:" + tab);
  t.has(title);
}
t.click("staff-exit");
t.click("login");
t.click("signin:ORCID");
t.has("EC-DEMO");
t.lacks("Elena Marchetti");
t.click("checkout");
t.has("Payment method");
t.click("simulate-payment");
t.has("Awaiting payment verification");
t.click("paid:Stripe");
t.has("Confirmed");
t.click("ptab:payments");
t.has("Download sample receipt");
console.log(
  "PASS: separate account creation/login; OTP mismatch and verification; category selection; account-scoped draft/resume after logout and reload; two-account isolation; staff-only sample view; admin decision and checkout.",
);

t.click("reset-preview");
t.has("Registration prototype");
t.has("Local prototype entry");
t.lacks("Registration categories");
t.click("participant");
t.has("Sign in to");
t.click("signin:ORCID");
t.has("Create your account");
t.lacks("EC-DEMO");
console.log("PASS: clear sample records and account data.");

const hostile = '"><img src=x onerror="alert(1)">',
  escaped = "&lt;img src=x onerror=";
t = launch("welcome", hostile);
t.lacks("<img src=x");
t.click("participant");
t.click("signin:ORCID");
t.click("signin:ORCID");
t.input("name", hostile, "profile");
t.input("institution", hostile, "profile");
t.click("save");
t.has(escaped);
t.lacks("<img src=x");
t.submit();
t.input("category", "full-author", "draft");
t.change("category", "full-author");
t.submit();
t.input("paper", hostile, "draft");
t.input("organization", hostile, "draft");
t.click("save");
t.has(escaped);
t.lacks("<img src=x");
t.click("logout");
t.click("admin");
t.click("staff-enter");
t.click("admin:registrations");
t.search(hostile);
assert.ok(
  !t.tables.at(-1).innerHTML.includes("<img src=x"),
  "search text is not injected into the table",
);
t.click("admin:registrations");
t.lacks("<img src=x");
console.log(
  "PASS: hostile text in profile, draft, search and route renders as escaped HTML.",
);

storage.clear();
t = launch("welcome", "#admin");
t.has("Staff access");
t.lacks("Registration overview");
assert.equal(t.root.dataset.view, "staff-login");

const data = model((n) => "asset/" + n);
data.categories = data.categories.map((category, index) =>
  index === 0
    ? { ...category, label: hostile, description: hostile }
    : category,
);
const embedded = shell({ value: "</script><img src=x>" });
assert.ok(!embedded.includes("</script><img"));
assert.ok(embedded.includes("\\u003c/script>\\u003cimg"));
t = launch("welcome", "", data);
t.click("participant");
t.click("account-create");
t.click("signin:ORCID");
t.submit();
assert.equal(t.root.innerHTML.split(escaped).length - 1, 2);
t.lacks("<img src=x");
console.log("PASS: direct admin route and hostile embedded catalog text.");

storage.clear();
t = launch("welcome");
t.has('<main id="portal-main" tabindex="-1"');
t.has('class="skip-link" href="#portal-main" data-act="skip"');
t.click("skip");
assert.equal(t.focused.at(-1), "#portal-main");
t.has('id="portal-nav-toggle"');
t.has('aria-controls="portal-nav"');
t.has('aria-expanded="false"');
t.has('aria-label="Open navigation"');
t.lacks('aria-expanded="true"');
t.click("toggle-menu");
t.has('aria-expanded="true"');
t.has('aria-label="Close navigation"');
assert.ok(t.classes.has("p-mobile-open"));
assert.equal(t.focused.at(-1), ".p-hamburger");
t.keydown("Escape");
t.has('aria-expanded="false"');
t.has('aria-label="Open navigation"');
assert.ok(!t.classes.has("p-mobile-open"));
assert.equal(t.focused.at(-1), ".p-hamburger");
t.click("participant");
t.has('<main id="portal-main" tabindex="-1" class="p-login"');
t.click("skip");
assert.equal(t.focused.at(-1), "#portal-main");
t.click("account-create");
t.click("signin:ORCID");
t.has('<main id="portal-main" tabindex="-1" class="p-workspace p-form-page"');
t.click("skip");
assert.equal(t.focused.at(-1), "#portal-main");
t.click("admin");
t.has('<main id="portal-main" tabindex="-1" class="p-login"');
t.click("staff-enter");
t.has('<main id="portal-main" tabindex="-1" class="p-admin-content"');
t.click("skip");
assert.equal(t.focused.at(-1), "#portal-main");
t.has('aria-controls="portal-admin-menu"');
t.has('aria-expanded="false"');
t.click("toggle-menu");
t.has('aria-expanded="true"');
t.has('aria-label="Close admin menu"');
t.has('class="p-sidebar open"');
assert.equal(t.activeLabel(), "sidebar:brand");
assert.equal(t.keydown("Tab", { shiftKey: true }), true);
assert.equal(t.activeLabel(), "sidebar:staff-exit");
assert.equal(t.keydown("Tab"), true);
assert.equal(t.activeLabel(), "sidebar:brand");
assert.equal(t.keydown("Tab"), false);
t.keydown("Escape");
t.has('aria-expanded="false"');
t.has('aria-label="Open admin menu"');
t.lacks('class="p-sidebar open"');
assert.equal(t.focused.at(-1), ".p-hamburger");
assert.equal(t.activeLabel(), ".p-hamburger");
console.log(
  "PASS: skip link focuses the main landmark on every view; mobile navigation exposes disclosure state, moves focus into the admin menu, traps Tab within it, restores focus after toggling and closes on Escape.",
);

storage.clear();
t = launch("welcome");
t.click("admin");
t.click("staff-enter");
t.has('<b aria-hidden="true">/</b>');
const separatorRule = styles.match(/\.p-admin-top b\s*\{([^}]*)\}/)?.[1] || "";
assert.ok(
  separatorRule.includes("var(--p-muted)"),
  "admin header separator uses the accessible muted token",
);
assert.ok(
  !separatorRule.includes("#9caeba"),
  "admin header separator no longer uses the low-contrast gray",
);
t.click("admin:verification");
t.click("detail:REG-2051");
assert.equal(t.activeLabel(), ".p-drawer");
assert.equal(t.keydown("Tab", { shiftKey: true }), true);
assert.equal(t.activeLabel(), "drawer:decision:Rejected");
assert.equal(t.keydown("Tab"), true);
assert.equal(t.activeLabel(), "drawer:close-detail");
assert.equal(t.keydown("Tab", { shiftKey: true }), true);
assert.equal(t.activeLabel(), "drawer:decision:Rejected");
t.keydown("Escape");
t.lacks('class="p-drawer"');
assert.equal(t.activeLabel(), "detail:REG-2051");
t.click("detail:REG-2051");
assert.equal(t.activeLabel(), ".p-drawer");
assert.equal(t.keydown("Tab"), true);
assert.equal(t.activeLabel(), "drawer:close-detail");
t.click("close-detail");
t.lacks('class="p-drawer"');
assert.equal(t.activeLabel(), "detail:REG-2051");
console.log(
  "PASS: drawer traps immediate and boundary Tab/Shift+Tab, and Escape and close restore focus to the originating trigger; admin separator is decorative and AA contrast.",
);
