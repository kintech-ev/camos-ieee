import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { readFileSync } from "node:fs";

const source = readFileSync(
  new URL("../src/admin/admin.js", import.meta.url),
  "utf8",
);

function createElement(tag) {
  return {
    tagName: String(tag).toUpperCase(),
    textContent: "",
    value: "",
    hidden: false,
    disabled: false,
    required: false,
    checked: false,
    type: "",
    href: "",
    download: "",
    dataset: {},
    children: [],
    childNodes: [],
    attributes: {},
    append(...nodes) {
      for (const node of nodes) {
        this.children.push(node);
        this.childNodes.push(node);
      }
    },
    replaceChildren(...nodes) {
      this.children = [];
      this.childNodes = [];
      this.append(...nodes);
    },
    querySelectorAll(selector) {
      if (selector !== "input:checked") return [];
      const found = [];
      const walk = (node) => {
        for (const child of node.children || []) {
          if (child.tagName === "INPUT" && child.checked) found.push(child);
          walk(child);
        }
      };
      walk(this);
      return found;
    },
    setAttribute(name, value) {
      this.attributes[name] = String(value);
    },
    removeAttribute(name) {
      delete this.attributes[name];
    },
    getAttribute(name) {
      return Object.hasOwn(this.attributes, name)
        ? this.attributes[name]
        : null;
    },
    remove() {},
    click() {
      return this.onclick?.({ preventDefault() {} });
    },
    set innerHTML(_) {
      throw new Error("admin.js must not assign innerHTML");
    },
    get innerHTML() {
      throw new Error("admin.js must not read innerHTML");
    },
  };
}

function launch(handler) {
  const elements = new Map();
  const byId = (id) => {
    if (!elements.has(id)) elements.set(id, createElement("div"));
    return elements.get(id);
  };
  const requests = [];
  const fetch = async (url, options = {}) => {
    requests.push({
      url,
      method: options.method || "GET",
      body: options.body ? JSON.parse(options.body) : undefined,
    });
    const reply = await handler(url, options);
    return {
      ok: reply.status >= 200 && reply.status < 300,
      status: reply.status,
      json: async () => reply.body,
    };
  };
  const document = {
    getElementById: byId,
    createElement,
    createTextNode: (text) => ({ textContent: String(text) }),
    body: createElement("body"),
  };
  const context = {
    document,
    fetch,
    URL: { createObjectURL: () => "blob:fixture", revokeObjectURL() {} },
    Blob: class {
      constructor(parts) {
        this.parts = parts;
      }
    },
    setTimeout: (fn) => {
      fn();
      return 0;
    },
    console,
    encodeURIComponent,
  };
  vm.runInNewContext(source, context, { filename: "admin.js" });
  const settle = async () => {
    for (let i = 0; i < 6; i++)
      await new Promise((resolve) => setImmediate(resolve));
  };
  const el = (id) => byId(id);
  const submit = async (id) => {
    await el(id).onsubmit?.({ preventDefault() {} });
    await settle();
  };
  return { el, submit, requests, settle };
}

test("unauthenticated load shows the start form and no workspace", async () => {
  const ui = launch((url) => {
    if (url === "/api/staff/me")
      return { status: 200, body: { authenticated: false, step: "start" } };
    throw new Error("unexpected " + url);
  });
  await ui.settle();
  assert.equal(ui.el("auth").hidden, false);
  assert.equal(ui.el("start").hidden, false);
  assert.equal(ui.el("otp").hidden, true);
  assert.equal(ui.el("totp").hidden, true);
  assert.equal(ui.el("restart").hidden, true);
  assert.equal(ui.el("workspace").hidden, true);
  assert.equal(ui.el("nav").children.length, 0);
});

test("sign-in reveals only permitted menus and renders rows as text", async () => {
  let authenticated = false;
  const row = {
    registrationId: "reg-1",
    category: "full-author",
    studentReview: "NOT_REQUIRED",
    authorReview: "PENDING",
    paymentApproved: false,
    name: '"><img src=x onerror=alert(1)>',
  };
  const ui = launch((url, options) => {
    if (url === "/api/staff/me") {
      return authenticated
        ? {
            status: 200,
            body: {
              authenticated: true,
              staff: {
                id: "staff1",
                name: "Ada",
                email: "ada@example.test",
                permissions: ["registrations.read"],
              },
            },
          }
        : { status: 200, body: { authenticated: false, step: "start" } };
    }
    if (url === "/api/staff/start" && options.method === "POST") {
      assert.deepEqual(JSON.parse(options.body), { email: "ada@example.test" });
      return { status: 200, body: { sent: true } };
    }
    if (url === "/api/staff/verify-email")
      return { status: 200, body: { step: "totp" } };
    if (url === "/api/staff/verify-totp") {
      authenticated = true;
      return { status: 200, body: { authenticated: true } };
    }
    if (url === "/api/admin/registrations?scope=registration")
      return { status: 200, body: { items: [row], next: null } };
    throw new Error("unexpected " + url + " " + (options.method || "GET"));
  });
  await ui.settle();
  ui.el("email").value = "ada@example.test";
  await ui.submit("start");
  assert.equal(ui.el("otp").hidden, false);
  assert.equal(ui.el("start").hidden, true);
  ui.el("email-code").value = "123456";
  await ui.submit("otp");
  assert.equal(ui.el("totp").hidden, false);
  ui.el("totp-code").value = "654321";
  await ui.submit("totp");

  assert.equal(ui.el("auth").hidden, true);
  assert.equal(ui.el("workspace").hidden, false);
  assert.equal(ui.el("staff-name").textContent, "Ada");
  assert.deepEqual(
    ui.el("nav").children.map((b) => b.textContent),
    ["Registrations"],
  );
  assert.equal(ui.el("nav").children[0].dataset.scope, "registration");

  const rows = ui.el("rows");
  assert.equal(rows.children.length, 1);
  const cells = rows.children[0].children;
  assert.equal(cells[0].textContent, "reg-1");
  assert.equal(cells[4].textContent, "Not approved");
  assert.equal(cells[5].children[0].textContent, "Open");
  assert.ok(
    ui.requests.some(
      (r) => r.url === "/api/admin/registrations?scope=registration",
    ),
  );
});

test("a 401 on an open request clears state and returns to sign-in", async () => {
  let expired = false;
  const ui = launch((url) => {
    if (url === "/api/staff/me") {
      return expired
        ? { status: 200, body: { authenticated: false, step: "start" } }
        : {
            status: 200,
            body: {
              authenticated: true,
              staff: {
                id: "staff1",
                name: "Ada",
                email: "ada@example.test",
                permissions: ["registrations.read"],
              },
            },
          };
    }
    if (url.startsWith("/api/admin/registrations")) {
      expired = true;
      return { status: 401, body: { error: "staff_auth_failed" } };
    }
    throw new Error("unexpected " + url);
  });
  await ui.settle();
  await ui.el("refresh").onclick({ preventDefault() {} });
  await ui.settle();
  assert.equal(ui.el("workspace").hidden, true);
  assert.equal(ui.el("auth").hidden, false);
  assert.equal(ui.el("start").hidden, false);
  assert.equal(ui.el("rows").children.length, 0);
});

test("detail drawer offers only permitted actions and role panel lists assignable roles", async () => {
  const detail = {
    registrationId: "reg-1",
    category: "student-non-author",
    studentReview: "PENDING",
    authorReview: "NOT_REQUIRED",
    paymentApproved: false,
    attendanceOpen: true,
    attendanceAt: null,
    certificateOpen: false,
    cancellationState: null,
    evidence: { status: "AVAILABLE" },
  };
  const ui = launch((url, options) => {
    if (url === "/api/staff/me")
      return {
        status: 200,
        body: {
          authenticated: true,
          staff: {
            id: "staff1",
            name: "Ada",
            email: "ada@example.test",
            permissions: [
              "registrations.read",
              "attendance.record",
              "staff.roles.read",
              "staff.roles.write",
            ],
          },
        },
      };
    if (url === "/api/admin/registrations?scope=registration")
      return { status: 200, body: { items: [detail], next: null } };
    if (url === "/api/admin/registrations/reg-1?scope=registration")
      return { status: 200, body: detail };
    if (
      url === "/api/admin/staff-roles?staffId=staff2" &&
      options.method === "POST"
    ) {
      return {
        status: 200,
        body: { id: "staff2", roles: JSON.parse(options.body).roles },
      };
    }
    if (url === "/api/admin/staff-roles?staffId=staff2")
      return {
        status: 200,
        body: {
          id: "staff2",
          name: "Grace",
          email: "grace@example.test",
          roles: ["camos-document-reviewer"],
          assignableRoles: [
            "camos-document-reviewer",
            "camos-attendance-manager",
          ],
        },
      };
    throw new Error("unexpected " + url + " " + (options.method || "GET"));
  });
  await ui.settle();
  const openButton = ui.el("rows").children[0].children[5].children[0];
  await openButton.onclick({ preventDefault() {} });
  await ui.settle();
  assert.equal(ui.el("detail").hidden, false);
  assert.equal(ui.el("detail-title").textContent, "Registration reg-1");
  const optionsList = ui.el("decision").children.map((o) => o.value);
  assert.deepEqual(optionsList, ["check-in"]);
  assert.equal(ui.el("download").hidden, true);
  assert.equal(ui.el("action").hidden, false);

  assert.deepEqual(
    ui.el("nav").children.map((b) => b.dataset.scope),
    ["registration", "roles"],
  );
  ui.el("nav").children[1].onclick({ preventDefault() {} });
  await ui.settle();
  assert.equal(ui.el("roles-panel").hidden, false);
  assert.equal(ui.el("page-title").textContent, "Staff roles");
  ui.el("role-target").value = "staff2";
  await ui.submit("role-search");
  assert.equal(ui.el("role-edit").hidden, false);
  assert.equal(ui.el("role-options").children.length, 3);
  const checkboxes = ui
    .el("role-options")
    .children.slice(1)
    .map((label) => label.children[0]);
  assert.deepEqual(
    checkboxes.map((c) => c.value),
    ["camos-document-reviewer", "camos-attendance-manager"],
  );
  assert.deepEqual(
    checkboxes.map((c) => c.checked),
    [true, false],
  );
  checkboxes[1].checked = true;
  ui.el("role-reason").value = "Updated assignment";
  await ui.submit("role-edit");
  const posted = ui.requests.find(
    (r) =>
      r.method === "POST" && r.url === "/api/admin/staff-roles?staffId=staff2",
  );
  assert.deepEqual(posted.body, {
    roles: ["camos-document-reviewer", "camos-attendance-manager"],
    expected: ["camos-document-reviewer"],
    reason: "Updated assignment",
  });
  assert.equal(ui.el("role-edit").hidden, true);
});
