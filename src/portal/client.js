(() => {
  "use strict";
  const root = document.querySelector("#portal"),
    d = JSON.parse(document.querySelector("#portal-data").textContent),
    c = d.conference;
  const e = (x) =>
    String(x ?? "").replace(
      /[&<>"']/g,
      (a) =>
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;",
        })[a],
    );
  // Keep the icon renderer inline: this client is embedded as a raw script.
  const ic = (() => {
    const icons = {
      arrow: "M5 12h14m-6-6 6 6-6 6",
      back: "M19 12H5m6-6-6 6 6 6",
      check: "m5 12 4 4L19 6",
      menu: "M4 6h16M4 12h16M4 18h16",
      user: "M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8",
      users:
        "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M22 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8",
      grid: "M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z",
      file: "M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6M8 13h8M8 17h8",
      wallet: "M3 6h18v14H3zM3 6l15-4v4M21 11h-6v5h6",
      chart: "M4 3v18h17M8 16v-4m5 4V8m5 8V5",
      settings:
        "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8M12 2v3m0 14v3M2 12h3m14 0h3M5 5l2 2m10 10 2 2m0-14-2 2M7 17l-2 2",
      shield: "M12 22s8-4 8-12V5l-8-3-8 3v5c0 8 8 12 8 12m-3-11 2 2 4-4",
      mail: "M3 5h18v14H3zM3 5l9 8 9-8",
      clock: "M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20m0-16v6l4 2",
      pin: "M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0m-8-3a3 3 0 1 0 0 6 3 3 0 0 0 0-6",
      calendar: "M3 5h18v16H3zM7 2v6m10-6v6M3 10h18",
      external: "M14 3h7v7m0-7L10 14m7-1v8H3V7h8",
      search: "M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16m6-2 5 5",
      download: "M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5",
      alert: "M12 3 2 21h20L12 3zm0 6v5m0 3h.01",
      close: "m6 6 12 12M6 18 18 6",
      upload: "M12 16V3m-5 5 5-5 5 5M4 17v4h16v-4",
      chevron: "m9 5 7 7-7 7",
      help: "M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20m-3-13a3 3 0 1 1 5 2.3c-1 .8-2 1.2-2 3.7m0 3h.01",
    };
    return (n) =>
      '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">' +
      (icons[n] ? '<path d="' + icons[n] + '"/>' : "") +
      "</svg>";
  })();
  const money = (n) => "€" + n / 100;
  const cat = (id) => d.categories.find((x) => x.id === id) || d.categories[2],
    per = (id) => d.periods.find((x) => x.id === id) || d.periods[0];
  const seed = [
    [
      "REG-2048",
      "Elena Marchetti",
      "elena@example.test",
      "Italy",
      "student-author",
      "superEarlyBird",
      "Attention required",
      "Unpaid",
      "Replacement requested",
      "Divergent",
      "Under review",
      "EC-118",
    ],
    [
      "REG-2044",
      "Priya Raman",
      "priya@example.test",
      "India",
      "author",
      "superEarlyBird",
      "Confirmed",
      "Paid",
      "Not required",
      "Matched",
      "Accepted",
      "EC-207",
    ],
    [
      "REG-2031",
      "Daniel Okafor",
      "daniel@example.test",
      "Nigeria",
      "regular",
      "earlyBird",
      "Confirmed",
      "Paid",
      "Not required",
      "Not required",
      "—",
      "—",
    ],
    [
      "REG-2037",
      "Aisha Khan",
      "aisha@example.test",
      "United Kingdom",
      "author",
      "superEarlyBird",
      "Submitted",
      "Unpaid",
      "Not required",
      "Not found",
      "Not reported",
      "EC-209",
    ],
    [
      "REG-2051",
      "Sofia Lindqvist",
      "sofia@example.test",
      "Sweden",
      "student",
      "superEarlyBird",
      "Submitted",
      "Unpaid",
      "Under review",
      "Not required",
      "—",
      "—",
    ],
    [
      "REG-2053",
      "Lucas Almeida",
      "lucas@example.test",
      "Brazil",
      "online",
      "earlyBird",
      "Submitted",
      "Processing",
      "Not required",
      "Not required",
      "—",
      "—",
    ],
  ].map(
    ([
      id,
      name,
      email,
      country,
      category,
      period,
      status,
      pay,
      doc,
      match,
      scientific,
      paper,
    ]) => ({
      id,
      name,
      email,
      country,
      category,
      period,
      status,
      pay,
      doc,
      match,
      scientific,
      paper,
    }),
  );
  const blankDraft = () => ({
    category: "regular",
    payer: "self",
    paper: "",
    doc: false,
    organization: "",
    billingCountry: "",
    consent: false,
  });
  const sampleProfile = (email, name = "Alex Morgan", country = "Brazil") => ({
    name,
    email,
    country,
    institution:
      email === "orcid-demo@example.test"
        ? "Example Research University"
        : "Example University",
    orcid: "",
  });
  const initialAccounts = Object.fromEntries(
    seed.map((r) => [
      "email:" + r.email,
      {
        profile: sampleProfile(r.email, r.name, r.country),
        draft: blankDraft(),
        step: 0,
        started: false,
        recordId: r.id,
      },
    ]),
  );
  initialAccounts["email:alex@example.test"] = {
    profile: sampleProfile("alex@example.test"),
    draft: blankDraft(),
    step: 0,
    started: false,
    recordId: null,
  };
  const KEY = "camos-preview-v2";
  const clone = (x) => JSON.parse(JSON.stringify(x));
  let restored = {};
  try {
    restored = JSON.parse(sessionStorage.getItem(KEY) || "{}");
  } catch {}
  const state = {
    records: Array.isArray(restored.records) ? restored.records : clone(seed),
    accounts:
      restored.accounts &&
      typeof restored.accounts === "object" &&
      !Array.isArray(restored.accounts)
        ? restored.accounts
        : clone(initialAccounts),
    activeAccount: null,
    staff: false,
    profile: sampleProfile("new@example.test"),
    draft: blankDraft(),
    step: 0,
    started: false,
    record: null,
    adminTab: "overview",
    participantTab: "registration",
    search: "",
    filter: "All statuses",
    detail: null,
    detailTrigger: null,
    notice: "",
    provider: "",
    importPreview: false,
    history: Array.isArray(restored.history) ? restored.history : [],
    mobile: false,
    role: "All operations",
    checkoutProvider: "Stripe",
    checkoutPending: false,
    auth: { email: "", code: "", mode: "login", message: "", challenge: null },
    selectedCategory: null,
  };
  function persist() {
    if (state.activeAccount) {
      state.accounts[state.activeAccount] = {
        profile: { ...state.profile },
        draft: { ...state.draft },
        step: state.step,
        started: state.started,
        recordId: state.record?.id || null,
      };
    }
    try {
      sessionStorage.setItem(
        KEY,
        JSON.stringify({
          accounts: state.accounts,
          records: state.records,
          history: state.history,
          activeAccount: state.activeAccount,
        }),
      );
    } catch {}
  }
  function activate(key) {
    let account = state.accounts[key];
    if (!account) return false;
    state.activeAccount = key;
    state.staff = false;
    state.detail = null;
    state.detailTrigger = null;
    state.profile = { ...account.profile };
    state.draft = { ...account.draft };
    state.step =
      Number.isInteger(account.step) && account.step >= 0 && account.step <= 4
        ? account.step
        : 0;
    state.started = account.started;
    state.record = state.records.find((r) => r.id === account.recordId) || null;
    state.participantTab = "registration";
    state.checkoutPending = false;
    return true;
  }
  function endParticipant() {
    persist();
    state.activeAccount = null;
    state.record = null;
    state.profile = sampleProfile("new@example.test");
    state.draft = blankDraft();
    state.step = 0;
    state.started = false;
    state.checkoutPending = false;
    state.notice = "";
    state.auth = {
      email: "",
      code: "",
      mode: "login",
      message: "",
      challenge: null,
    };
    persist();
  }
  if (restored.activeAccount) activate(restored.activeAccount);
  function completeIdentity(key, profile, mode) {
    if (!state.accounts[key]) {
      if (mode === "login") {
        state.auth.message =
          "No sample account is linked to this sign-in method. Create an account first.";
        route("account-create");
        return;
      }
      state.accounts[key] = {
        profile,
        draft: blankDraft(),
        step: 0,
        started: false,
        recordId: null,
      };
    }
    activate(key);
    if (state.selectedCategory && !state.record && !state.started) {
      state.draft.category = state.selectedCategory;
      state.selectedCategory = null;
    }
    state.auth.challenge = null;
    state.auth.code = "";
    state.auth.message = "";
    persist();
    route(mode === "create" && !state.record ? "register" : "participant");
  }
  const steps = [
    "Participant",
    "Category",
    "Requirements",
    "Billing",
    "Review",
  ];
  const navs = [
    ["overview", "Overview", "grid"],
    ["registrations", "Registrations", "users"],
    ["verification", "Student verification", "file"],
    ["authors", "Authors & EasyChair", "users"],
    ["finance", "Finance", "wallet"],
    ["reports", "Reports", "chart"],
    ["communications", "Communications", "mail"],
    ["settings", "Settings", "settings"],
    ["administration", "Administration", "shield"],
  ];
  const btn = (label, action, kind = "primary", icon = "") =>
    '<button type="button" class="p-btn ' +
    kind +
    '" data-act="' +
    e(action) +
    '">' +
    (icon ? ic(icon) : "") +
    e(label) +
    "</button>";
  const badge = (v) =>
    '<span class="p-status ' +
    (/confirmed|paid$|approved|matched$|accepted|complete/i.test(v) &&
    !/unpaid|not matched/i.test(v)
      ? "positive"
      : /attention|pending|review|divergent|replacement|processing|not found/i.test(
            v,
          )
        ? "warning"
        : "neutral") +
    '"><i></i>' +
    e(v) +
    "</span>";
  const panel = (body, cls = "") =>
    '<section class="p-panel ' + cls + '">' + body + "</section>";
  const field = (
    label,
    key,
    val = "",
    type = "text",
    required = false,
    scope = "profile",
  ) =>
    '<label class="p-field"><span>' +
    e(label) +
    (required ? ' <span class="required">*</span>' : "") +
    '</span><input name="' +
    key +
    '" data-scope="' +
    scope +
    '" type="' +
    type +
    '" value="' +
    e(val) +
    '" ' +
    (required ? "required" : "") +
    ' autocomplete="off"></label>';
  const meta = () =>
    '<div class="p-event-meta"><span>' +
    ic("calendar") +
    e(c.dates) +
    "</span><span>" +
    ic("pin") +
    e(c.location) +
    "</span></div>";
  const logo = (negative = false) =>
    '<img class="p-logo ' +
    (negative ? "p-logo-negative" : "") +
    '" src="' +
    e(negative ? d.negativeLogo : d.logo) +
    '" alt="' +
    e(c.shortName) +
    '">';
  function route(v) {
    persist();
    location.hash = v;
    if (location.hash === "#" + v) render();
  }
  const current = () =>
    location.hash.slice(1) || root.dataset.initial || "welcome";
  const heading = (title, sub, action = "") =>
    '<div class="p-heading"><div><h1 tabindex="-1">' +
    e(title) +
    "</h1><p>" +
    e(sub) +
    "</p></div>" +
    action +
    "</div>";
  const banner = () =>
    '<div class="p-demo">' +
    ic("alert") +
    '<span><strong>Design preview</strong> · Sample data only. Registration and payments are not open. Do not enter real personal data.</span><button type="button" data-act="reset-preview">Clear sample data</button><button type="button" data-act="welcome">Preview home ' +
    ic("arrow") +
    "</button></div>";
  const top = () =>
    '<header class="p-top"><a href="#welcome" aria-label="Preview home">' +
    logo() +
    '</a><button type="button" class="p-hamburger" id="portal-nav-toggle" data-act="toggle-menu" aria-controls="portal-nav" aria-expanded="' +
    state.mobile +
    '" aria-label="' +
    (state.mobile ? "Close navigation" : "Open navigation") +
    '">' +
    ic(state.mobile ? "close" : "menu") +
    '</button><nav id="portal-nav" aria-label="Participant navigation">' +
    (state.activeAccount
      ? '<a href="#participant">My registration</a>' +
        btn("Sign out", "logout", "secondary")
      : '<a href="#account-create">Register</a><a href="#login">Sign in</a>') +
    "</nav></header>";
  function welcome() {
    return (
      top() +
      '<main id="portal-main" tabindex="-1" class="p-public"><section class="p-hero" style="--hero:url(' +
      e(d.photo) +
      ')"><div class="p-hero-content">' +
      meta() +
      "<h1>Registration prototype</h1><p>" +
      e(c.name) +
      '</p><div class="p-actions">' +
      (state.activeAccount
        ? btn("My registration", "participant", "primary", "arrow")
        : btn(
            "Create account & register",
            "account-create",
            "primary",
            "arrow",
          ) + btn("Participant sign in", "login", "light")) +
      "</div><small>" +
      e(d.registration.statusLabel) +
      ". " +
      e(d.registration.paymentNote) +
      '</small></div></section><div class="p-public-body">' +
      panel(
        '<div class="p-section-title"><div><h2>Local prototype entry</h2><p>Synthetic participant and staff flows. No real account, payment, document upload or EasyChair connection is used.</p></div>' +
          badge("Sample data") +
          '</div><div class="p-actions">' +
          btn(
            "Create account & register",
            "account-create",
            "primary",
            "arrow",
          ) +
          btn("Participant sign in", "login", "secondary") +
          btn("Open administration", "staff-login", "secondary", "shield") +
          "</div>" +
          (d.publicRegistrationUrl
            ? '<p><a class="p-link" href="' +
              e(d.publicRegistrationUrl) +
              '">Venue &amp; Registration information ' +
              ic("arrow") +
              "</a></p>"
            : "") +
          '<p class="p-subtle">Conference dates, fees, schedule and registration guidance are published on the public Venue &amp; Registration page. Reset sample data from the banner at any time.</p>',
      ) +
      "</div></main>" +
      footer()
    );
  }
  function footer() {
    return (
      '<footer class="p-footer"><span>' +
      e(c.shortName) +
      " · " +
      e(c.location) +
      "</span><span>Local design preview</span></footer>"
    );
  }
  function providerIcon(p) {
    return p === "ORCID"
      ? '<span class="provider-icon orcid" aria-hidden="true">iD</span>'
      : p === "Google"
        ? '<svg class="provider-icon google-mark" aria-hidden="true" viewBox="0 0 48 48"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.16 5.47-4.66 7.16l7.73 6.02c4.51-4.16 6.97-10.28 6.97-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.28-3.14.76-4.59l-7.98-6.19A24 24 0 0 0 0 24c0 3.87.93 7.53 2.56 10.78z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.91-5.8l-7.73-6.02c-2.15 1.45-4.92 2.32-8.18 2.32-6.26 0-11.57-4.22-13.47-9.91l-7.97 6.19C6.5 42.62 14.62 48 24 48z"/></svg>'
        : '<span class="provider-icon ms" aria-hidden="true"><i></i><i></i><i></i><i></i></span>';
  }
  function authLayout(body) {
    return (
      '<main id="portal-main" tabindex="-1" class="p-login"><section class="p-login-visual" style="--hero:url(' +
      e(d.photo) +
      ')"><div>' +
      logo(true) +
      "</div><div><h1>Join the conference.</h1><p>" +
      e(c.name) +
      "</p>" +
      meta() +
      "</div><small>" +
      e(c.shortName) +
      ' · Participant registration</small></section><section class="p-login-form"><a href="#welcome" class="p-link">' +
      ic("back") +
      ' Back to prototype home</a><div class="p-login-inner">' +
      body +
      "</div><small>Local design preview · No actual account or email service is connected</small></section></main>"
    );
  }
  function login(mode = "login") {
    let create = mode === "create";
    state.auth.mode = mode;
    const message = state.auth.message
      ? '<div class="p-auth-alert" role="alert">' +
        e(state.auth.message) +
        "</div>"
      : "";
    return authLayout(
      '<div class="p-auth-switch"><a href="#login" class="' +
        (!create ? "active" : "") +
        '">Sign in</a><a href="#account-create" class="' +
        (create ? "active" : "") +
        '">Create account</a></div><h1>' +
        (create ? "Create your account" : "Sign in to " + e(c.shortName)) +
        "</h1><p>" +
        (create
          ? "Create a participant account, then complete your conference registration."
          : "Access your own registration, payment status and saved draft.") +
        "</p>" +
        message +
        '<div class="p-provider-list">' +
        ["ORCID", "Google", "Microsoft"]
          .map(
            (p) =>
              '<button class="p-provider" type="button" data-act="signin:' +
              p +
              '">' +
              providerIcon(p) +
              " " +
              (p === "Microsoft"
                ? "Sign in with Microsoft"
                : p === "Google"
                  ? create
                    ? "Sign up with Google"
                    : "Sign in with Google"
                  : "Sign in with ORCID") +
              ic("chevron") +
              "</button>",
          )
          .join("") +
        '</div><div class="p-auth-or"><span>or use your email</span></div><form id="p-email" class="p-email-form"><label class="p-field">Email address<input type="email" name="email" data-scope="auth" autocomplete="email" placeholder="' +
        (create ? "new@example.test" : "alex@example.test") +
        '" value="' +
        e(
          state.auth.email ||
            (create ? "new@example.test" : "alex@example.test"),
        ) +
        '" required></label><button type="submit" class="p-btn primary">' +
        ic("mail") +
        ' Send verification code</button></form><p class="p-login-note">No password needed. For this preview, use an address ending in @example.test; no actual email will be sent.</p><p>' +
        (create
          ? 'Already have an account? <a href="#login">Sign in</a>'
          : 'New to CAMoS? <a href="#account-create">Create your account</a>') +
        "</p>",
    );
  }
  function verify() {
    let ch = state.auth.challenge;
    if (!ch) return login(state.auth.mode);
    return authLayout(
      "<h1>Check your email</h1><p>Enter the six-digit verification code for <strong>" +
        e(ch.email) +
        '</strong>.</p><div class="p-auth-alert">Preview only · The sample code is <strong class="p-code">' +
        e(ch.code) +
        "</strong>. No email was sent.</div>" +
        (state.auth.message
          ? '<div class="p-auth-alert" role="alert">' +
            e(state.auth.message) +
            "</div>"
          : "") +
        '<form id="p-verify" class="p-email-form"><label class="p-field">Verification code<input type="text" id="otp" name="code" data-scope="auth" value="' +
        e(state.auth.code) +
        '" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" autocomplete="one-time-code" placeholder="000000" required></label><button class="p-btn primary" type="submit">Verify & ' +
        (ch.mode === "create" ? "create account" : "sign in") +
        ic("arrow") +
        '</button></form><p class="p-login-note">The sample code expires in 5 minutes and can be used only once.</p><div class="p-actions">' +
        btn("Resend sample code", "resend", "secondary") +
        btn("Change email", "change-email", "plain") +
        "</div>",
    );
  }
  function staffLogin() {
    return authLayout(
      '<h1>Staff access</h1><p>The administrative workspace is intended for authorized conference staff only.</p><div class="p-auth-alert">Staff-only local demonstration. Production access requires a staff role and MFA.</div>' +
        btn("Enter staff demo", "staff-enter", "primary", "shield") +
        '<p class="p-login-note">Participant accounts cannot access administrative records in the actual system.</p>',
    );
  }
  function issueCode(email, mode) {
    const normalized = String(email).trim().toLowerCase();
    if (!/^[a-z0-9._+-]+@example\.test$/.test(normalized)) {
      state.auth.message =
        "Use a fictitious @example.test address in this offline preview.";
      render();
      return;
    }
    let n, code;
    do {
      n = crypto.getRandomValues(new Uint32Array(1))[0];
    } while (n >= 4294800000);
    code = String(100000 + (n % 900000));
    state.auth.email = normalized;
    state.auth.code = "";
    state.auth.message = "";
    state.auth.challenge = {
      email: normalized,
      mode,
      code,
      expires: Date.now() + 300000,
      attempts: 0,
    };
    route("verify");
  }
  function summary() {
    let x = cat(state.draft.category),
      p = d.periods[0];
    return panel(
      '<h3>Registration summary</h3><img class="p-summary-photo" alt="" src="' +
        e(d.photo) +
        '"><strong>' +
        e(c.shortName) +
        "</strong>" +
        meta() +
        "<dl><div><dt>Category</dt><dd>" +
        e(x.label) +
        "</dd></div><div><dt>Period</dt><dd>" +
        e(p.label) +
        '</dd></div></dl><div class="p-total"><span>Proposed total</span><strong>' +
        money(x.fees[p.id]) +
        '</strong></div><p class="p-subtle">Subject to committee approval. No payment will be collected in this preview.</p>',
      "p-summary",
    );
  }
  function wizard() {
    const f = state.profile,
      a = state.draft,
      needsStudent = ["student", "student-author"].includes(a.category),
      needsAuthor = ["author", "student-author"].includes(a.category);
    let body = "";
    if (state.step === 0)
      body =
        '<h2>Participant information</h2><p>Enter the details for your conference registration. Use fictitious information only.</p><div class="p-fields">' +
        field("Full name", "name", f.name, "text", true) +
        '<label class="p-field">Verified contact email<input type="email" value="' +
        e(f.email) +
        '" readonly></label>' +
        field("Country", "country", f.country, "text", true) +
        field("Institution / organization", "institution", f.institution) +
        (state.activeAccount === "provider:ORCID"
          ? '<div class="p-affiliation-note">' +
            ic("file") +
            '<div><strong>Suggested by ORCID (sample)</strong><p>Check or edit your current affiliation. An ORCID record is not proof of enrollment.</p><div class="p-actions">' +
            btn(
              "Use Example Research University",
              "affiliation:Example Research University",
              "plain",
            ) +
            btn(
              "Use Sample Institute of Technology",
              "affiliation:Sample Institute of Technology",
              "plain",
            ) +
            "</div></div></div>"
          : "") +
        (state.activeAccount === "provider:ORCID"
          ? '<label class="p-field">ORCID account<input value="Connected (sample)" readonly></label>'
          : field("ORCID iD (optional, unverified)", "orcid", f.orcid)) +
        "</div>";
    if (state.step === 1)
      body =
        '<h2>Choose your registration category</h2><p>Your selection determines the applicable requirements and proposed fee.</p><div class="p-category-list">' +
        d.categories
          .map(
            (x) =>
              '<label class="p-choice ' +
              (a.category === x.id ? "selected" : "") +
              '"><input type="radio" name="category" data-scope="draft" value="' +
              x.id +
              '" ' +
              (a.category === x.id ? "checked" : "") +
              "><div><strong>" +
              e(x.label) +
              "</strong><small>" +
              e(x.description) +
              "</small></div><b>" +
              money(x.fees.superEarlyBird) +
              "</b></label>",
          )
          .join("") +
        "</div>";
    if (state.step === 2)
      body =
        "<h2>Registration requirements</h2><p>Only information relevant to your selected category is requested.</p>" +
        (!needsAuthor && !needsStudent
          ? '<div class="p-success">' +
            ic("check") +
            " No additional requirements for this category in the preview.</div>"
          : "") +
        (needsAuthor
          ? '<div class="p-requirement"><h3>EasyChair reference</h3><p>Provide a sample submission ID for author verification. This does not submit a paper.</p>' +
            field("Submission ID", "paper", a.paper, "text", false, "draft") +
            "</div>"
          : "") +
        (needsStudent
          ? '<div class="p-requirement"><h3>Student evidence</h3><p>Proof of active enrollment may be required. Use the sample document button; do not upload personal documents.</p><div class="p-upload">' +
            ic(a.doc ? "check" : "upload") +
            "<strong>" +
            (a.doc
              ? "Sample enrollment certificate attached"
              : "Add sample enrollment certificate") +
            "</strong>" +
            btn(
              a.doc ? "Remove sample" : "Attach sample document",
              "doc",
              "secondary",
            ) +
            "</div></div>"
          : "");
    if (state.step === 3)
      body =
        '<h2>Billing information</h2><p>Tell us who will be responsible for payment.</p><div class="p-category-list">' +
        [
          ["self", "I will pay"],
          ["institution", "My institution will pay"],
          ["other", "Another person or organization will pay"],
        ]
          .map(
            ([id, label]) =>
              '<label class="p-choice ' +
              (a.payer === id ? "selected" : "") +
              '"><input type="radio" name="payer" data-scope="draft" value="' +
              id +
              '" ' +
              (a.payer === id ? "checked" : "") +
              "><strong>" +
              label +
              "</strong></label>",
          )
          .join("") +
        '</div><div class="p-fields">' +
        (a.payer !== "self"
          ? field(
              "Payer or organization name",
              "organization",
              a.organization,
              "text",
              true,
              "draft",
            )
          : "") +
        field(
          "Billing country",
          "billingCountry",
          a.billingCountry || f.country,
          "text",
          true,
          "draft",
        ) +
        "</div>";
    if (state.step === 4)
      body =
        "<h2>Review your registration</h2><p>Verify your information before submitting the sample registration.</p>" +
        [
          ["Participant", f.name + " · " + f.email, 0],
          [
            "Country and affiliation",
            f.country + " · " + (f.institution || "Not provided"),
            0,
          ],
          ["Category", cat(a.category).label, 1],
          [
            "Requirements",
            needsAuthor || needsStudent
              ? [
                  needsAuthor
                    ? "EasyChair: " + (a.paper || "Pending reference")
                    : "",
                  needsStudent
                    ? a.doc
                      ? "Sample document attached"
                      : "Document not attached"
                    : "",
                ]
                  .filter(Boolean)
                  .join(" · ")
              : "None in preview",
            2,
          ],
          ["Billing", a.payer === "self" ? f.name : a.organization, 3],
        ]
          .map(
            ([label, val, i]) =>
              '<div class="p-review-row"><div><small>' +
              e(label) +
              "</small><strong>" +
              e(val) +
              '</strong></div><button class="p-link" data-act="step:' +
              i +
              '">Edit</button></div>',
          )
          .join("") +
        '<label class="p-consent"><input type="checkbox" data-scope="draft" name="consent" ' +
        (a.consent ? "checked" : "") +
        " required> I confirm this is fictitious information for the preview.</label>";
    return (
      top() +
      '<main id="portal-main" tabindex="-1" class="p-workspace p-form-page">' +
      heading(
        "Conference registration",
        "Step " +
          (state.step + 1) +
          " of " +
          steps.length +
          " · " +
          steps[state.step],
      ) +
      '<ol class="p-steps">' +
      steps
        .map(
          (s, i) =>
            '<li class="' +
            (i === state.step ? "active" : i < state.step ? "done" : "") +
            '"><span>' +
            (i < state.step ? ic("check") : i + 1) +
            "</span><b>" +
            s +
            "</b></li>",
        )
        .join("") +
      '</ol><div class="p-form-grid"><form id="p-wizard" class="p-panel p-form-panel">' +
      body +
      '<div class="p-form-actions">' +
      btn(
        "Back",
        state.step ? "previous" : "participant",
        "secondary",
        "back",
      ) +
      btn("Save draft & exit", "save", "secondary") +
      '<button type="submit" class="p-btn primary">' +
      (state.step === 4 ? "Submit sample registration" : "Continue") +
      ic("arrow") +
      '</button></div><p class="p-draft-hint">' +
      ic("clock") +
      " Save draft & exit keeps this step and your entered sample details. Resume from My registration.</p></form>" +
      summary() +
      "</div></main>" +
      footer()
    );
  }
  function participant() {
    let r = state.record;
    const sub = state.participantTab;
    return (
      top() +
      '<main id="portal-main" tabindex="-1" class="p-workspace">' +
      heading(
        "My registration",
        state.profile.name + " · " + e(c.shortName),
        !r
          ? btn(
              state.started ? "Resume registration" : "Start registration",
              "register",
              "secondary",
              "arrow",
            )
          : "",
      ) +
      '<nav class="p-tabs" aria-label="Participant sections">' +
      [
        ["registration", "Overview"],
        ["payments", "Payments & receipts"],
        ["profile", "My profile"],
      ]
        .map(
          ([id, label]) =>
            '<button class="' +
            (sub === id ? "active" : "") +
            '" data-act="ptab:' +
            id +
            '">' +
            label +
            "</button>",
        )
        .join("") +
      "</nav>" +
      (sub === "profile"
        ? panel(
            '<h2>My profile</h2><form id="p-profile"><div class="p-fields">' +
              field("Full name", "name", state.profile.name, "text", true) +
              '<label class="p-field">Verified contact email<input type="email" value="' +
              e(state.profile.email) +
              '" readonly></label>' +
              field("Country", "country", state.profile.country) +
              field("Institution", "institution", state.profile.institution) +
              (state.activeAccount === "provider:ORCID"
                ? '<label class="p-field">ORCID account<input value="Connected (sample)" readonly></label>'
                : field(
                    "ORCID iD (optional, unverified)",
                    "orcid",
                    state.profile.orcid,
                  )) +
              '</div><button class="p-btn primary">Save sample profile</button></form>',
          )
        : sub === "payments"
          ? panel(
              "<h2>Payments & receipts</h2>" +
                (!r
                  ? "<p>No registration exists yet.</p>" +
                    btn("Start registration", "register")
                  : '<div class="p-review-row"><div><small>' +
                    e(r.id) +
                    "</small><strong>" +
                    money(cat(r.category).fees[r.period]) +
                    "</strong></div>" +
                    badge(r.pay) +
                    "</div>" +
                    (r.pay === "Paid"
                      ? btn(
                          "Download sample receipt",
                          "receipt",
                          "secondary",
                          "download",
                        )
                      : (r.doc === "Not required" &&
                            r.match === "Not required") ||
                          (["Approved", "Not required"].includes(r.doc) &&
                            ["Matched", "Not required"].includes(r.match))
                        ? btn(
                            "Preview checkout",
                            "checkout",
                            "primary",
                            "wallet",
                          )
                        : "<p>Complete applicable requirements before previewing payment.</p>")),
            )
          : !r
            ? panel(
                '<div class="p-empty">' +
                  ic(state.started ? "clock" : "file") +
                  "<h2>" +
                  (state.started
                    ? "Registration draft saved"
                    : "No registration yet") +
                  "</h2><p>" +
                  (state.started
                    ? "Your draft is saved for this sample account in the current browser tab. Continue from step " +
                      (state.step + 1) +
                      " — " +
                      steps[state.step] +
                      "."
                    : "Start your conference registration. You will only see your own registration and payment information here.") +
                  "</p>" +
                  btn(
                    state.started
                      ? "Resume registration"
                      : "Start registration",
                    "register",
                    "primary",
                    "arrow",
                  ) +
                  "</div>",
              )
            : '<div class="p-participant-grid"><div>' +
              panel(
                '<div class="p-section-title"><div><small>' +
                  e(r.id) +
                  "</small><h2>" +
                  e(cat(r.category).label) +
                  "</h2><p>" +
                  e(per(r.period).label) +
                  " · Proposed tariff</p></div>" +
                  badge(r.status) +
                  '</div><div class="p-total"><span>Registration fee</span><strong>' +
                  money(cat(r.category).fees[r.period]) +
                  "</strong></div>",
              ) +
              panel(
                "<h2>Registration progress</h2>" +
                  [
                    ["Registration submitted", "Complete"],
                    ["Student verification", r.doc],
                    ["Author correspondence", r.match],
                    ["Payment", r.pay],
                  ]
                    .filter((x) => x[1] !== "Not required")
                    .map(
                      ([x, v]) =>
                        '<div class="p-progress-row"><span class="p-progress-icon">' +
                        ic(
                          /complete|approved|matched|paid/i.test(v) &&
                            v !== "Unpaid"
                            ? "check"
                            : "clock",
                        ) +
                        "</span><span>" +
                        x +
                        "</span>" +
                        badge(v) +
                        "</div>",
                    )
                    .join(""),
              ) +
              (r.paper !== "—"
                ? panel(
                    '<h2>Associated submission</h2><dl class="p-detail-list"><div><dt>EasyChair reference</dt><dd>' +
                      e(r.paper) +
                      "</dd></div><div><dt>Scientific status</dt><dd>" +
                      badge(r.scientific) +
                      "</dd></div><div><dt>Registration correspondence</dt><dd>" +
                      badge(r.match) +
                      "</dd></div></dl><small>Sample record. Scientific decisions remain in EasyChair.</small>",
                  )
                : "") +
              "</div><aside>" +
              panel(
                "<h3>Next action</h3>" +
                  (r.pay === "Paid"
                    ? '<div class="p-success">' +
                      ic("check") +
                      " Payment confirmed in sample data.</div>" +
                      btn("View payments", "ptab:payments", "primary")
                    : ["Replacement requested", "Pending", "Rejected"].includes(
                          r.doc,
                        )
                      ? "<p>Please provide an updated sample student document.</p>" +
                        btn(
                          "Attach sample document",
                          "replace-doc",
                          "primary",
                          "upload",
                        )
                      : ["Under review"].includes(r.doc) ||
                          !["Matched", "Not required"].includes(r.match)
                        ? "<p>Awaiting committee review of applicable requirements.</p>"
                        : "<p>Your sample registration can proceed to payment.</p>" +
                          btn(
                            "Preview checkout",
                            "checkout",
                            "primary",
                            "wallet",
                          )),
              ) +
              panel(
                '<h3>Conference details</h3><img class="p-summary-photo" src="' +
                  e(d.photo) +
                  '" alt="">' +
                  meta() +
                  '<a class="p-link" href="' +
                  (d.publicRegistrationUrl
                    ? e(d.publicRegistrationUrl)
                    : "#welcome") +
                  '">' +
                  (d.publicRegistrationUrl
                    ? "Venue &amp; Registration information"
                    : "Prototype home") +
                  " " +
                  ic("arrow") +
                  "</a>",
              ) +
              "</aside></div>") +
      "</main>" +
      footer()
    );
  }
  function checkout() {
    let r = state.record;
    if (
      !r ||
      r.pay === "Paid" ||
      !["Approved", "Not required"].includes(r.doc) ||
      !["Matched", "Not required"].includes(r.match)
    )
      return participant();
    return (
      top() +
      '<main id="portal-main" tabindex="-1" class="p-workspace">' +
      heading(
        "Payment",
        "Review the amount and choose a payment provider. No funds are collected in this preview.",
      ) +
      '<div class="p-form-grid">' +
      panel(
        state.checkoutPending
          ? '<h2>Awaiting payment verification</h2><div class="p-auth-alert">' +
              ic("clock") +
              " Your sample checkout has returned. The registration remains unpaid until a verified provider response is simulated.</div>" +
              btn(
                "Simulate verified provider confirmation",
                "paid:" + state.checkoutProvider,
                "primary",
                "check",
              ) +
              " " +
              btn("Back to registration", "participant", "secondary")
          : '<h2>Payment method</h2><div class="p-payment-methods">' +
              [
                ["Stripe", "Card payment through hosted Stripe Checkout."],
                ["PayPal", "Pay using PayPal-hosted checkout."],
              ]
                .map(
                  ([p, desc]) =>
                    '<button type="button" class="p-payment-choice ' +
                    (p === state.checkoutProvider ? "selected" : "") +
                    '" data-act="choose-provider:' +
                    p +
                    '" aria-pressed="' +
                    (p === state.checkoutProvider) +
                    '"><span class="p-payment-brand ' +
                    p.toLowerCase() +
                    '">' +
                    p +
                    "</span><span><strong>" +
                    p +
                    "</strong><small>" +
                    desc +
                    "</small></span>" +
                    ic(p === state.checkoutProvider ? "check" : "chevron") +
                    "</button>",
                )
                .join("") +
              '</div><div class="p-divider"></div><p class="p-subtle">Payment is processed by the selected provider. CAMoS does not collect card details. Actual availability and exchange rates depend on the approved policy.</p>' +
              btn(
                "Preview " + state.checkoutProvider + " checkout",
                "simulate-payment",
                "primary",
                "external",
              ) +
              " " +
              btn("Back to registration", "participant", "plain", "back"),
      ) +
      panel(
        "<h3>Order summary</h3><p>" +
          e(r.id) +
          " · " +
          e(cat(r.category).label) +
          '</p><div class="p-total"><span>Total (EUR)</span><strong>' +
          money(cat(r.category).fees[r.period]) +
          '</strong></div><p class="p-subtle">Proposed registration fee · Preview only</p>',
      ) +
      "</div></main>"
    );
  }
  const count = (f) => state.records.filter(f).length,
    revenue = () =>
      state.records
        .filter((r) => r.pay === "Paid")
        .reduce((s, r) => s + cat(r.category).fees[r.period], 0);
  const metric = (label, value, icon, sub = "") =>
    panel(
      '<div class="p-metric-head"><span>' +
        label +
        "</span><span>" +
        ic(icon) +
        '</span></div><strong class="p-metric-value">' +
        e(value) +
        "</strong><small>" +
        e(sub) +
        "</small>",
      "p-metric",
    );
  const desktopTable = (rows, mode = "registrations") =>
    '<div class="p-table-scroll" tabindex="0" role="region" aria-label="Scrollable table"><table class="p-data-table"><thead><tr><th scope="col">Participant</th><th scope="col">Category</th>' +
    (mode === "authors"
      ? '<th scope="col">EasyChair ID</th><th scope="col">Scientific status</th><th scope="col">Correspondence</th>'
      : mode === "verification"
        ? '<th scope="col">Document status</th><th scope="col">Registration</th>'
        : mode === "finance"
          ? '<th scope="col">Amount</th><th scope="col">Payment</th>'
          : '<th scope="col">Registration</th><th scope="col">Payment</th><th scope="col">Country</th>') +
    '<th scope="col"><span class="visually-hidden">Action</span></th></tr></thead><tbody>' +
    rows
      .map(
        (r) =>
          '<tr><td><div class="p-person"><span class="p-avatar">' +
          e(
            r.name
              .split(" ")
              .slice(0, 2)
              .map((x) => x[0])
              .join(""),
          ) +
          "</span><div><strong>" +
          e(r.name) +
          "</strong><small>" +
          e(r.id) +
          " · " +
          e(r.email) +
          "</small></div></div></td><td>" +
          e(cat(r.category).label) +
          "</td>" +
          (mode === "authors"
            ? "<td>" +
              e(r.paper) +
              "</td><td>" +
              badge(r.scientific) +
              "</td><td>" +
              badge(r.match) +
              "</td>"
            : mode === "verification"
              ? "<td>" + badge(r.doc) + "</td><td>" + badge(r.status) + "</td>"
              : mode === "finance"
                ? '<td class="p-number">' +
                  money(cat(r.category).fees[r.period]) +
                  "</td><td>" +
                  badge(r.pay) +
                  "</td>"
                : "<td>" +
                  badge(r.status) +
                  "</td><td>" +
                  badge(r.pay) +
                  "</td><td>" +
                  e(r.country) +
                  "</td>") +
          "<td>" +
          btn("View", "detail:" + r.id, "plain", "chevron") +
          "</td></tr>",
      )
      .join("") +
    "</tbody></table></div>" +
    (rows.length
      ? ""
      : '<div class="p-empty"><h3>No matching records</h3><p>Try another search or clear the filter.</p></div>') +
    '<div class="p-table-foot">Showing ' +
    rows.length +
    " of " +
    state.records.length +
    " sample registrations</div>";
  const table = (rows, mode = "registrations") =>
    desktopTable(rows, mode) +
    '<div class="p-mobile-records">' +
    rows
      .map(
        (r) =>
          '<article class="p-mobile-record"><div class="p-person"><span class="p-avatar">' +
          e(
            r.name
              .split(" ")
              .slice(0, 2)
              .map((x) => x[0])
              .join(""),
          ) +
          "</span><div><strong>" +
          e(r.name) +
          "</strong><small>" +
          e(r.id) +
          "</small></div></div><p>" +
          e(cat(r.category).label) +
          '</p><div class="p-mobile-row"><span>' +
          (mode === "authors"
            ? "Correspondence"
            : mode === "verification"
              ? "Document"
              : mode === "finance"
                ? "Payment"
                : "Registration") +
          "</span>" +
          badge(
            mode === "authors"
              ? r.match
              : mode === "verification"
                ? r.doc
                : mode === "finance"
                  ? r.pay
                  : r.status,
          ) +
          '</div><div class="p-mobile-row"><span>' +
          (mode === "authors"
            ? "Scientific status"
            : mode === "finance"
              ? "Amount"
              : "Payment") +
          "</span>" +
          (mode === "finance"
            ? "<strong>" + money(cat(r.category).fees[r.period]) + "</strong>"
            : badge(mode === "authors" ? r.scientific : r.pay)) +
          "</div>" +
          btn("View details", "detail:" + r.id, "secondary", "chevron") +
          "</article>",
      )
      .join("") +
    "</div>";
  const searchBar = () =>
    '<div class="p-toolbar"><label class="p-search">' +
    ic("search") +
    '<input id="p-search" placeholder="Search name, email or ID" value="' +
    e(state.search) +
    '" aria-label="Search registrations"></label><select id="p-filter" aria-label="Filter registration status">' +
    ["All statuses", "Confirmed", "Submitted", "Attention required"]
      .map(
        (s) =>
          "<option " +
          (s === state.filter ? "selected" : "") +
          ">" +
          s +
          "</option>",
      )
      .join("") +
    "</select>" +
    btn("Export sample CSV", "export", "secondary", "download") +
    "</div>";
  function filtered(mode) {
    let list = state.records.filter((r) =>
      mode === "authors"
        ? r.match !== "Not required"
        : mode === "verification"
          ? r.doc !== "Not required"
          : true,
    );
    return list.filter(
      (r) =>
        (state.filter === "All statuses" || r.status === state.filter) &&
        [r.name, r.email, r.id, r.paper, r.country]
          .join(" ")
          .toLowerCase()
          .includes(state.search.toLowerCase()),
    );
  }
  const barChart = () =>
    '<div class="p-chart">' +
    d.categories
      .map((x) => {
        let n = count((r) => r.category === x.id);
        return (
          '<div class="p-bar-row"><span>' +
          e(x.label) +
          '</span><div><i style="width:' +
          Math.round((n / Math.max(1, state.records.length)) * 100) +
          '%"></i></div><b>' +
          n +
          "</b></div>"
        );
      })
      .join("") +
    "</div>";
  const queues = () =>
    [
      [
        "Student evidence",
        count((r) => !["Approved", "Not required"].includes(r.doc)),
        "verification",
      ],
      [
        "Author correspondence",
        count((r) => !["Matched", "Not required"].includes(r.match)),
        "authors",
      ],
      ["Unsettled payments", count((r) => r.pay !== "Paid"), "finance"],
    ]
      .map(
        ([label, n, tab]) =>
          '<button class="p-queue" data-act="admin:' +
          tab +
          '"><span>' +
          label +
          "</span><b>" +
          n +
          "</b>" +
          ic("chevron") +
          "</button>",
      )
      .join("");
  function admin() {
    let tab = state.adminTab;
    let label = navs.find((x) => x[0] === tab)?.[1] || "Overview";
    let content = "";
    if (tab === "overview")
      content =
        heading(
          "Registration overview",
          "Monitor sample registrations and operational queues.",
          btn("View registrations", "admin:registrations", "primary", "arrow"),
        ) +
        '<div class="p-metrics">' +
        metric(
          "Total registrations",
          state.records.length,
          "users",
          "All sample submissions",
        ) +
        metric(
          "Confirmed",
          count((r) => r.status === "Confirmed"),
          "check",
          "Requirements and payment complete",
        ) +
        metric(
          "Needs attention",
          count((r) => r.status !== "Confirmed"),
          "alert",
          "Pending or incomplete",
        ) +
        metric(
          "Received",
          money(revenue()),
          "wallet",
          "Illustrative paid registrations",
        ) +
        '</div><div class="p-admin-grid">' +
        panel(
          '<div class="p-section-title"><h2>Registrations by category</h2><small>All periods</small></div>' +
            barChart(),
        ) +
        panel("<h2>Action required</h2>" + queues()) +
        "</div>" +
        panel(
          '<div class="p-section-title"><h2>Recent registrations</h2>' +
            btn("View all", "admin:registrations", "plain", "arrow") +
            "</div>" +
            table(state.records.slice(0, 5)),
        );
    if (["registrations", "verification", "authors", "finance"].includes(tab)) {
      const sub = {
        registrations:
          "Search registration records and review participant details.",
        verification: "Review sample student documents and record decisions.",
        authors:
          "Compare conference registrations with authorized EasyChair information.",
        finance: "Track sample payments, settlement and exceptions.",
      }[tab];
      content = heading(
        label,
        sub,
        tab === "authors"
          ? btn("Import sample export", "import", "primary", "upload")
          : "",
      );
      if (tab === "finance")
        content +=
          '<div class="p-metrics">' +
          metric("Received", money(revenue()), "wallet") +
          metric(
            "Awaiting settlement",
            money(
              state.records
                .filter((r) => r.pay !== "Paid")
                .reduce((s, r) => s + cat(r.category).fees[r.period], 0),
            ),
            "clock",
          ) +
          metric(
            "Processing",
            count((r) => r.pay === "Processing"),
            "clock",
          ) +
          metric(
            "Paid registrations",
            count((r) => r.pay === "Paid"),
            "check",
          ) +
          "</div>";
      if (tab === "authors")
        content +=
          '<div class="p-inline-info">' +
          ic("file") +
          "<span><strong>Sample EasyChair snapshot</strong> · Scientific status and registration correspondence are independent.</span></div>";
      if (tab === "authors" && state.importPreview)
        content += panel(
          '<div class="p-section-title"><h2>Import preview</h2>' +
            badge("Sample export") +
            '</div><p>Preview a fictitious authorized export. No actual file or EasyChair connection is used.</p><div class="p-table-scroll" tabindex="0" role="region" aria-label="Scrollable table"><table><thead><tr><th scope="col">Submission</th><th scope="col">Scientific status</th><th scope="col">Result</th></tr></thead><tbody><tr><td>EC-209</td><td>Accepted</td><td>' +
            badge("Update") +
            "</td></tr></tbody></table></div>" +
            btn("Apply sample update", "import-apply", "primary") +
            " " +
            btn("Cancel", "import", "secondary"),
        );
      content += panel(
        searchBar() +
          '<div id="p-table">' +
          table(filtered(tab), tab) +
          "</div>",
      );
    }
    if (tab === "reports")
      content =
        heading(
          "Reports",
          "Explore the sample dataset.",
          btn("Export CSV", "export", "primary", "download"),
        ) +
        '<div class="p-admin-grid">' +
        panel("<h2>Registrations by category</h2>" + barChart()) +
        panel(
          "<h2>Participants by country</h2>" +
            [...new Set(state.records.map((r) => r.country))]
              .map(
                (x) =>
                  '<div class="p-review-row"><span>' +
                  e(x) +
                  "</span><strong>" +
                  count((r) => r.country === x) +
                  "</strong></div>",
              )
              .join(""),
        ) +
        "</div>";
    if (tab === "communications")
      content =
        heading(
          "Communications",
          "Preview messages and local activity; no email is sent.",
        ) +
        panel(
          "<h2>Notification templates</h2>" +
            [
              "Registration submitted",
              "Student document replacement requested",
              "Payment confirmed",
            ]
              .map(
                (x) =>
                  '<div class="p-review-row"><div><strong>' +
                  x +
                  "</strong><small>Transactional · preview only</small></div>" +
                  btn("Preview", "message:" + x, "secondary") +
                  "</div>",
              )
              .join(""),
        );
    if (tab === "settings")
      content =
        heading(
          "Settings",
          "Review the proposed registration catalogue and gateway configuration.",
        ) +
        panel(
          '<div class="p-section-title"><h2>Proposed fee catalogue</h2>' +
            badge("Approval pending") +
            '</div><div class="p-table-scroll" tabindex="0" role="region" aria-label="Scrollable table"><table><thead><tr><th scope="col">Category</th>' +
            d.periods
              .map((p) => '<th scope="col">' + e(p.label) + "</th>")
              .join("") +
            "</tr></thead><tbody>" +
            d.categories
              .map(
                (x) =>
                  '<tr><th scope="col">' +
                  e(x.label) +
                  "</th>" +
                  d.periods
                    .map((p) => "<td>" + money(x.fees[p.id]) + "</td>")
                    .join("") +
                  "</tr>",
              )
              .join("") +
            '</tbody></table></div><p class="p-subtle">Catalogue editing and publishing require approved policy and backend integration.</p>',
        ) +
        panel(
          "<h2>Payment providers</h2>" +
            ["Stripe", "PayPal"]
              .map(
                (x) =>
                  '<div class="p-review-row"><strong>' +
                  x +
                  "</strong>" +
                  badge("Not connected") +
                  "</div>",
              )
              .join(""),
        );
    if (tab === "administration")
      content =
        heading(
          "Administration",
          "Review sample staff permissions and activity.",
        ) +
        panel(
          "<h2>Staff roles</h2>" +
            [
              "Registration manager",
              "Document reviewer",
              "Scientific chair",
              "Financial manager",
              "Administrator",
            ]
              .map(
                (x) =>
                  '<div class="p-review-row"><strong>' +
                  x +
                  "</strong><small>Permission policy pending integration</small></div>",
              )
              .join(""),
        ) +
        panel(
          "<h2>Local audit trail</h2>" +
            (state.history.length
              ? state.history
                  .map((x) => '<p class="p-review-row">' + e(x) + "</p>")
                  .join("")
              : "<p>No sample decisions recorded yet.</p>"),
        );
    return (
      '<div class="p-admin"><aside id="portal-admin-menu" class="p-sidebar ' +
      (state.mobile ? "open" : "") +
      '"><a href="#welcome" class="p-side-brand">' +
      logo(true) +
      '<span>Administration</span></a><div class="p-side-edition"><span class="p-edition-mark">' +
      ic("calendar") +
      "</span><div><strong>" +
      e(c.shortName) +
      "</strong><small>" +
      e(c.location) +
      '</small></div></div><nav aria-label="Administration">' +
      navs
        .map(
          ([id, l, i]) =>
            '<button class="' +
            (tab === id ? "active" : "") +
            '" data-act="admin:' +
            id +
            '">' +
            ic(i) +
            e(l) +
            "</button>",
        )
        .join("") +
      '</nav><div class="p-side-bottom"><button data-act="staff-exit">' +
      ic("back") +
      ' Exit staff preview</button><span>Local design preview</span></div></aside><div class="p-admin-main"><header class="p-admin-top"><button type="button" class="p-hamburger" id="portal-admin-nav-toggle" data-act="toggle-menu" aria-controls="portal-admin-menu" aria-expanded="' +
      state.mobile +
      '" aria-label="' +
      (state.mobile ? "Close admin menu" : "Open admin menu") +
      '">' +
      ic(state.mobile ? "close" : "menu") +
      '</button><span>Administration <b aria-hidden="true">/</b> ' +
      e(label) +
      '</span><div class="p-admin-user"><span class="p-avatar">AC</span><div><strong>CAMoS staff</strong><small>Demo access</small></div></div></header><main id="portal-main" tabindex="-1" class="p-admin-content">' +
      content +
      "</main></div></div>" +
      (state.detail ? detail() : "")
    );
  }
  function detail() {
    let r = state.records.find((x) => x.id === state.detail);
    if (!r) return "";
    let t = state.adminTab;
    let extra = "";
    if (t === "verification")
      extra =
        '<div class="p-doc-preview"><small>Sample document · not uploaded</small><h3>NORTHBRIDGE INSTITUTE</h3><p>Certificate of enrollment</p><p>This fictional certificate illustrates the document review layout.</p><strong>' +
        e(r.name) +
        '</strong></div><h3>Review decision</h3><label class="p-field">Reason (sample)<textarea id="p-reason" rows="3" placeholder="Explain the decision"></textarea></label><div class="p-actions">' +
        btn("Approve", "decision:Approved", "primary", "check") +
        btn(
          "Request replacement",
          "decision:Replacement requested",
          "secondary",
        ) +
        btn("Reject", "decision:Rejected", "danger") +
        "</div>";
    if (t === "authors")
      extra =
        '<h3>EasyChair correspondence</h3><dl class="p-detail-list"><div><dt>Submission</dt><dd>' +
        e(r.paper) +
        "</dd></div><div><dt>Scientific status</dt><dd>" +
        badge(r.scientific) +
        "</dd></div><div><dt>Match</dt><dd>" +
        badge(r.match) +
        '</dd></div></dl><label class="p-field">Reason (sample)<textarea id="p-reason" rows="3" placeholder="Explain the match"></textarea></label><div class="p-actions">' +
        btn("Mark matched", "match:Matched") +
        btn("Mark divergent", "match:Divergent", "secondary") +
        btn("Not found", "match:Not found", "secondary") +
        "</div>";
    if (t === "finance")
      extra =
        '<h3>Payment detail</h3><div class="p-total"><span>Proposed fee</span><strong>' +
        money(cat(r.category).fees[r.period]) +
        "</strong></div>" +
        badge(r.pay) +
        "<p>Sample financial record. No provider connection or live reconciliation.</p>" +
        (r.pay === "Paid"
          ? btn("Simulate refund request", "refund", "secondary")
          : btn("Simulate verified settlement", "settle", "primary"));
    return (
      '<div class="p-overlay" data-act="close-detail"></div><section class="p-drawer" role="dialog" aria-modal="true" aria-label="Registration detail" tabindex="-1"><div class="p-section-title"><div><small>' +
      e(r.id) +
      "</small><h2>" +
      e(r.name) +
      '</h2></div><button class="p-icon-btn" data-act="close-detail" aria-label="Close detail">' +
      ic("close") +
      "</button></div>" +
      badge(r.status) +
      '<dl class="p-detail-list"><div><dt>Email</dt><dd>' +
      e(r.email) +
      "</dd></div><div><dt>Country</dt><dd>" +
      e(r.country) +
      "</dd></div><div><dt>Category</dt><dd>" +
      e(cat(r.category).label) +
      "</dd></div><div><dt>Payment</dt><dd>" +
      badge(r.pay) +
      "</dd></div><div><dt>Student evidence</dt><dd>" +
      badge(r.doc) +
      "</dd></div><div><dt>Author match</dt><dd>" +
      badge(r.match) +
      "</dd></div></dl>" +
      extra +
      "</section>"
    );
  }
  function updateStatus(r) {
    r.status =
      r.pay === "Paid" &&
      ["Approved", "Not required"].includes(r.doc) &&
      ["Matched", "Not required"].includes(r.match)
        ? "Confirmed"
        : r.doc === "Replacement requested" ||
            r.match === "Divergent" ||
            r.doc === "Rejected"
          ? "Attention required"
          : "Submitted";
  }
  function notice(msg) {
    state.notice = msg;
    render();
  }
  function download(name, content, type = "text/plain") {
    let url = URL.createObjectURL(new Blob([content], { type }));
    let a = document.createElement("a");
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  function render() {
    let v = current();
    if (
      ["register", "participant", "checkout"].includes(v) &&
      !state.activeAccount
    )
      v = "login";
    if (v === "admin" && !state.staff) v = "staff-login";
    if (v === "register" && state.record) v = "participant";
    if (v === "register" && !state.started) {
      state.started = true;
      persist();
    }
    root.innerHTML =
      '<a class="skip-link" href="#portal-main" data-act="skip">Skip to content</a>' +
      banner() +
      (v === "admin"
        ? admin()
        : v === "staff-login"
          ? staffLogin()
          : v === "login"
            ? login()
            : v === "account-create"
              ? login("create")
              : v === "verify"
                ? verify()
                : v === "register"
                  ? wizard()
                  : v === "participant"
                    ? participant()
                    : v === "checkout"
                      ? checkout()
                      : welcome()) +
      (state.notice
        ? '<div class="p-toast" role="status">' +
          ic("check") +
          "<span>" +
          e(state.notice) +
          '</span><button data-act="dismiss" aria-label="Dismiss">' +
          ic("close") +
          "</button></div>"
        : "");
    root.dataset.view = v;
    if (state.mobile && v !== "admin") root.classList.add("p-mobile-open");
    else root.classList.remove("p-mobile-open");
  }
  const drawerControls = () =>
    [
      ...root.querySelectorAll(
        ".p-drawer a[href],.p-drawer button,.p-drawer textarea,.p-drawer input,.p-drawer select",
      ),
    ].filter((el) => !el.disabled);
  const adminMenuControls = () =>
    [
      ...root.querySelectorAll(
        "#portal-admin-menu a[href],#portal-admin-menu button,#portal-admin-menu input,#portal-admin-menu select,#portal-admin-menu textarea",
      ),
    ].filter((el) => !el.disabled);
  function trapFocus(ev, controls) {
    if (!controls.length) return;
    let index = controls.indexOf(document.activeElement);
    let target =
      index === -1
        ? ev.shiftKey
          ? controls.at(-1)
          : controls[0]
        : ev.shiftKey && index === 0
          ? controls.at(-1)
          : !ev.shiftKey && index === controls.length - 1
            ? controls[0]
            : null;
    if (!target) return;
    ev.preventDefault();
    target.focus();
  }
  function closeDetail() {
    let trigger = state.detailTrigger;
    state.detail = null;
    state.detailTrigger = null;
    render();
    if (!trigger) return;
    let matches = [...root.querySelectorAll('[data-act^="detail:"]')].filter(
      (el) => el.dataset.act === trigger,
    );
    let target =
      matches.find(
        (el) =>
          typeof el.getClientRects !== "function" ||
          el.getClientRects().length > 0,
      ) || matches[0];
    target?.focus();
  }
  function action(act) {
    let [a, ...rest] = act.split(":"),
      v = rest.join(":");
    let r = state.records.find((x) => x.id === state.detail);
    if (
      [
        "detail",
        "decision",
        "match",
        "refund",
        "settle",
        "import",
        "import-apply",
        "export",
        "message",
        "close-detail",
      ].includes(a) &&
      !state.staff
    )
      return;
    if (
      [
        "step",
        "previous",
        "doc",
        "affiliation",
        "choose-provider",
        "simulate-payment",
        "save",
        "ptab",
        "replace-doc",
        "paid",
        "receipt",
      ].includes(a) &&
      !state.activeAccount
    )
      return;
    switch (a) {
      case "welcome":
      case "login":
      case "account-create":
      case "staff-login":
      case "register":
      case "participant":
      case "admin":
      case "checkout":
        if (
          a === "checkout" &&
          (!state.record ||
            !["Approved", "Not required"].includes(state.record.doc) ||
            !["Matched", "Not required"].includes(state.record.match) ||
            state.record.pay === "Paid")
        ) {
          notice("Checkout is unavailable for this registration.");
          break;
        }
        if (a === "welcome") {
          state.auth.message = "";
        }
        if (a === "admin" && v && state.staff) {
          state.adminTab = v;
          state.search = "";
          state.filter = "All statuses";
          state.detail = null;
          state.detailTrigger = null;
        }
        state.mobile = false;
        state.notice = "";
        route(a);
        break;
      case "category":
        if (state.activeAccount && !state.record) {
          state.draft.category = v;
          route("register");
        } else {
          state.selectedCategory = v;
          route("account-create");
        }
        break;
      case "signin": {
        if (!["ORCID", "Google", "Microsoft"].includes(v)) break;
        let key = "provider:" + v;
        completeIdentity(
          key,
          sampleProfile(v.toLowerCase() + "-demo@example.test"),
          state.auth.mode,
        );
        break;
      }
      case "reset-preview":
        endParticipant();
        state.accounts = clone(initialAccounts);
        state.records = clone(seed);
        state.history = [];
        state.staff = false;
        state.detail = null;
        state.detailTrigger = null;
        state.selectedCategory = null;
        state.importPreview = false;
        state.checkoutProvider = "Stripe";
        state.search = "";
        state.filter = "All statuses";
        state.adminTab = "overview";
        state.mobile = false;
        try {
          sessionStorage.removeItem(KEY);
        } catch {}
        route("welcome");
        break;
      case "logout":
        endParticipant();
        route("login");
        break;
      case "staff-enter":
        endParticipant();
        state.staff = true;
        state.adminTab = "overview";
        route("admin");
        break;
      case "staff-exit":
        state.staff = false;
        state.detail = null;
        state.detailTrigger = null;
        route("welcome");
        break;
      case "resend":
        if (state.auth.challenge) {
          issueCode(state.auth.challenge.email, state.auth.challenge.mode);
        }
        break;
      case "change-email": {
        let mode = state.auth.challenge?.mode || state.auth.mode;
        state.auth.challenge = null;
        state.auth.code = "";
        state.auth.message = "";
        route(mode === "create" ? "account-create" : "login");
        break;
      }
      case "previous":
        state.step = Math.max(0, state.step - 1);
        if (
          state.step === 2 &&
          !["author", "student-author", "student"].includes(
            state.draft.category,
          )
        )
          state.step = 1;
        render();
        break;
      case "step":
        if (/^([0-4])$/.test(v)) {
          state.step = Number(v);
          render();
        }
        break;
      case "affiliation":
        if (
          state.activeAccount === "provider:ORCID" &&
          [
            "Example Research University",
            "Sample Institute of Technology",
          ].includes(v)
        ) {
          state.profile.institution = v;
          persist();
          render();
        }
        break;
      case "doc":
        state.draft.doc = !state.draft.doc;
        render();
        break;
      case "save":
        state.started = true;
        persist();
        state.notice =
          "Draft saved. Resume your registration from this account.";
        route("participant");
        break;
      case "ptab":
        state.participantTab = v;
        render();
        break;

      case "replace-doc":
        state.record.doc = "Under review";
        updateStatus(state.record);
        notice("Sample replacement submitted.");
        break;
      case "choose-provider":
        if (!state.checkoutPending && ["Stripe", "PayPal"].includes(v)) {
          state.checkoutProvider = v;
          render();
        }
        break;
      case "simulate-payment":
        if (state.record) {
          state.checkoutPending = true;
          state.record.pay = "Processing";
          persist();
          render();
        }
        break;
      case "paid":
        if (
          state.checkoutPending &&
          v === state.checkoutProvider &&
          state.record &&
          state.record.pay !== "Paid" &&
          ["Approved", "Not required"].includes(state.record.doc) &&
          ["Matched", "Not required"].includes(state.record.match)
        ) {
          state.checkoutPending = false;
          state.record.pay = "Paid";
          updateStatus(state.record);
          state.participantTab = "registration";
          state.notice =
            "Sample payment confirmed via " + v + ". No funds collected.";
          route("participant");
        } else notice("Complete applicable requirements first.");
        break;
      case "receipt":
        if (state.record?.pay === "Paid")
          download(
            "sample-receipt.txt",
            "CAMoS DESIGN PREVIEW — NOT A VALID RECEIPT\n" +
              state.record.id +
              "\n" +
              money(cat(state.record.category).fees[state.record.period]),
          );
        break;
      case "detail":
        state.detail = v;
        state.detailTrigger = act;
        render();
        root.querySelector(".p-drawer")?.focus();
        break;
      case "close-detail":
        closeDetail();
        break;
      case "decision":
      case "match":
        if (r) {
          let reason = root.querySelector("#p-reason")?.value.trim();
          if (!reason) {
            root.querySelector("#p-reason").focus();
            root
              .querySelector("#p-reason")
              .setCustomValidity("Enter a sample reason");
            root.querySelector("#p-reason").reportValidity();
            return;
          }
          if (a === "decision") r.doc = v;
          else r.match = v;
          updateStatus(r);
          state.history.push(r.id + " · " + v + " · " + reason);
          notice("Sample decision recorded.");
        }
        break;
      case "refund":
        if (r) {
          r.pay = "Refund requested";
          updateStatus(r);
          state.history.push(r.id + " · Sample refund requested");
          notice("Sample refund request recorded.");
        }
        break;
      case "settle":
        if (r) {
          r.pay = "Paid";
          updateStatus(r);
          state.history.push(r.id + " · Sample settlement recorded");
          notice("Sample settlement recorded.");
        }
        break;
      case "import":
        state.importPreview = !state.importPreview;
        render();
        break;
      case "import-apply": {
        let item = state.records.find((x) => x.paper === "EC-209");
        if (item) item.scientific = "Accepted";
        state.importPreview = false;
        notice("Sample scientific status updated; correspondence unchanged.");
        break;
      }
      case "export":
        download(
          "camos-sample-registrations.csv",
          "id,name,category,status,payment\n" +
            filtered(state.adminTab)
              .map((r) =>
                [r.id, r.name, r.category, r.status, r.pay]
                  .map(
                    (v) =>
                      '"' +
                      String(v)
                        .replace(
                          /^(?:[\s\u0000-\u001f]*[=+@-]|[\t\r\n])/,
                          "'$&",
                        )
                        .replace(/"/g, '""') +
                      '"',
                  )
                  .join(","),
              )
              .join("\n"),
          "text/csv",
        );
        break;
      case "message":
        notice("Template preview: " + v + ". No email sent.");
        break;
      case "toggle-menu":
        state.mobile = !state.mobile;
        render();
        if (state.mobile && root.dataset.view === "admin")
          adminMenuControls()[0]?.focus();
        else root.querySelector(".p-hamburger")?.focus();
        break;
      case "skip":
        root.querySelector("#portal-main")?.focus();
        break;
      case "dismiss":
        state.notice = "";
        render();
        break;
    }
  }
  root.addEventListener("click", (ev) => {
    let b = ev.target.closest("[data-act]");
    if (b) {
      ev.preventDefault();
      action(b.dataset.act);
      persist();
    }
  });
  root.addEventListener("input", (ev) => {
    let t = ev.target;
    if (t.id === "p-search") {
      state.search = t.value;
      root.querySelector("#p-table").innerHTML = table(
        filtered(state.adminTab),
        state.adminTab,
      );
      return;
    }
    if (t.id === "p-reason") t.setCustomValidity("");
    if (
      t.dataset.scope &&
      ["profile", "draft", "auth"].includes(t.dataset.scope) &&
      Object.hasOwn(state[t.dataset.scope], t.name) &&
      !["challenge", "mode", "message", "email"].includes(t.name)
    ) {
      state[t.dataset.scope][t.name] =
        t.type === "checkbox" ? t.checked : String(t.value).slice(0, 250);
      if (t.dataset.scope !== "auth") persist();
    }
  });
  root.addEventListener("change", (ev) => {
    let t = ev.target;
    if (t.id === "p-filter") {
      state.filter = t.value;
      root.querySelector("#p-table").innerHTML = table(
        filtered(state.adminTab),
        state.adminTab,
      );
    }
    if (t.name === "category" || t.name === "payer") {
      let n = t.name,
        v = t.value;
      render();
      root.querySelector('input[name="' + n + '"][value="' + v + '"]')?.focus();
    }
  });
  root.addEventListener("submit", (ev) => {
    ev.preventDefault();
    if (ev.target.id === "p-email") {
      let email =
        ev.target.elements?.email?.value ||
        state.auth.email ||
        (state.auth.mode === "create"
          ? "new@example.test"
          : "alex@example.test");
      issueCode(email, state.auth.mode);
      return;
    }
    if (ev.target.id === "p-verify") {
      let ch = state.auth.challenge,
        code = String(ev.target.elements?.code?.value || state.auth.code);
      if (!ch || Date.now() > ch.expires || ch.attempts >= 5) {
        state.auth.message =
          "Sample code expired or too many attempts. Resend to continue.";
        render();
        return;
      }
      if (code !== ch.code) {
        ch.attempts++;
        state.auth.message = "Incorrect code. Please try again.";
        render();
        return;
      }
      state.auth.challenge = null;
      state.auth.code = "";
      completeIdentity("email:" + ch.email, sampleProfile(ch.email), ch.mode);
      return;
    }
    if (!state.activeAccount) return;
    if (ev.target.id === "p-profile") {
      persist();
      notice("Sample profile updated.");
      return;
    }
    if (ev.target.id !== "p-wizard" || state.record) return;
    if (state.step === 3 && !state.draft.billingCountry)
      state.draft.billingCountry = state.profile.country;
    if (state.step < 4) {
      state.step++;
      if (
        state.step === 2 &&
        !["author", "student-author", "student"].includes(state.draft.category)
      )
        state.step = 3;
      persist();
      render();
      root
        .querySelector(".p-form-panel h2")
        ?.scrollIntoView({ block: "nearest" });
      return;
    }
    let a = state.draft,
      f = state.profile,
      doc = ["student", "student-author"].includes(a.category)
        ? a.doc
          ? "Under review"
          : "Pending"
        : "Not required",
      match = ["author", "student-author"].includes(a.category)
        ? "Pending"
        : "Not required";
    let r = {
      id: "DEMO-" + (state.records.length + 1),
      name: f.name,
      email: f.email,
      country: f.country,
      category: a.category,
      period: d.periods[0].id,
      status: "Submitted",
      pay: "Unpaid",
      doc,
      match,
      scientific: match === "Not required" ? "—" : "Not reported",
      paper: match === "Not required" ? "—" : a.paper || "Pending reference",
    };
    state.records.unshift(r);
    state.record = r;
    state.started = false;
    state.participantTab = "registration";
    state.step = 0;
    persist();
    state.notice = "Sample registration submitted.";
    route("participant");
  });
  window.addEventListener("hashchange", () => {
    state.mobile = false;
    render();
    window.scrollTo(0, 0);
  });
  document.addEventListener("keydown", (ev) => {
    if (ev.key === "Escape" && state.mobile) {
      state.mobile = false;
      render();
      root.querySelector(".p-hamburger")?.focus();
      return;
    }
    if (state.mobile && root.dataset.view === "admin" && ev.key === "Tab") {
      trapFocus(ev, adminMenuControls());
      return;
    }
    if (!state.detail) return;
    if (ev.key === "Escape") {
      closeDetail();
      return;
    }
    if (ev.key === "Tab") trapFocus(ev, drawerControls());
  });
  render();
})();
