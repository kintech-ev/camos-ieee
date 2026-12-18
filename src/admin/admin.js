const $ = (id) => document.getElementById(id);
let staff = null,
  scope = null,
  cursor = null,
  selected = null,
  batch = null,
  busy = false,
  roleTarget = null,
  reportCursor = null;
const menus = [
  [
    "registration",
    "Registrations",
    "registrations.read",
    "Submitted participant records.",
  ],
  [
    "eligibility",
    "Student evidence",
    "eligibility.read",
    "Review private enrollment evidence.",
  ],
  [
    "papers",
    "EasyChair",
    "papers.read",
    "Match registration authors with authorized scientific records.",
  ],
  [
    "finance",
    "Finance",
    "finance.read",
    "Review payment evidence, authorize a quote or place a hold.",
  ],
  [
    "audit",
    "Audit trail",
    "audit.read",
    "Administrative decisions and document access records.",
  ],
  [
    "roles",
    "Staff roles",
    "staff.roles.read",
    "Manage pre-provisioned operational staff roles.",
  ],
  [
    "settings",
    "Event settings",
    "settings.read",
    "Read the current approved policy and service flags.",
  ],
];
const permission = (p) => staff?.permissions?.includes(p);
const blockingCancellation = (s) => !!s && !["DECLINED", "CLOSED"].includes(s);
const say = (s) => ($("message").textContent = s);
async function api(path, body) {
  const r = await fetch("/api/" + path, {
    credentials: "same-origin",
    cache: "no-store",
    ...(body === undefined
      ? {}
      : {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }),
  });
  const data = await r.json();
  if (!r.ok) {
    if (r.status === 401 && staff) {
      clear();
      showAuth("start");
    }
    throw new Error(data.error || "Request failed");
  }
  return data;
}
function clear() {
  reportCursor = null;
  $("refund-reference").value = "";
  $("report-reason").value = "";
  $("queue-reference").value = "";
  roleTarget = null;
  $("role-name").textContent = "";
  $("role-options").replaceChildren();
  $("role-target").value = "";
  $("role-reason").value = "";
  $("role-edit").hidden = true;
  staff = null;
  scope = null;
  cursor = null;
  selected = null;
  batch = null;
  $("workspace").hidden = true;
  $("logout").hidden = true;
  $("rows").replaceChildren();
  $("details").replaceChildren();
  $("other-data").replaceChildren();
  $("csv").value = "";
  $("preview-result").textContent = "";
  $("reason").value = "";
  $("staff-name").textContent = "";
  $("staff-email").textContent = "";
  $("download").removeAttribute("href");
  $("detail").hidden = true;
  $("email-code").value = "";
  $("totp-code").value = "";
  $("email").value = "";
}
function showAuth(step) {
  $("auth").hidden = false;
  $("start").hidden = step !== "start";
  $("otp").hidden = step !== "email";
  $("totp").hidden = step !== "totp";
  $("restart").hidden = step === "start";
}
function run(fn) {
  return async (e) => {
    e?.preventDefault();
    if (busy) return;
    busy = true;
    say("");
    try {
      await fn();
    } catch (err) {
      say(String(err.message).replaceAll("_", " "));
    } finally {
      busy = false;
    }
  };
}
function cell(tr, v) {
  const td = document.createElement("td");
  td.textContent = v ?? "—";
  tr.append(td);
  return td;
}
function dl(box, vals) {
  box.replaceChildren();
  for (const [k, v] of vals) {
    const a = document.createElement("dt"),
      b = document.createElement("dd");
    a.textContent = k;
    b.textContent =
      typeof v === "object" && v !== null
        ? JSON.stringify(v)
        : String(v ?? "—");
    box.append(a, b);
  }
}
function close() {
  selected = null;
  $("detail").hidden = true;
  $("details").replaceChildren();
  $("reason").value = "";
  $("download").removeAttribute("href");
}
async function open(s, c = null, ref = null) {
  $("queue-reference").value = ref ?? "";
  scope = s;
  cursor = null;
  reportCursor = null;
  $("report-more").hidden = true;
  $("report-reason").value = "";
  $("finance-export").hidden = true;
  close();
  batch = null;
  $("csv").value = "";
  $("preview-result").textContent = "";
  $("commit").disabled = true;
  const m = menus.find((x) => x[0] === s);
  $("page-title").textContent = m[1];
  $("page-description").textContent = m[3];
  for (const el of $("nav").children) {
    if (el.dataset.scope === s) el.setAttribute("aria-current", "page");
    else el.removeAttribute("aria-current");
  }
  const roles = s === "roles",
    other = ["audit", "settings"].includes(s);
  $("roles-panel").hidden = !roles;
  $("role-edit").hidden = true;
  roleTarget = null;
  $("queue").hidden = other || roles;
  $("import").hidden = s !== "papers" || !permission("papers.import");
  $("other").hidden = !other;
  if (roles) return;
  if (other) {
    const data = await api(
      "admin/" + s + (c ? "?cursor=" + encodeURIComponent(c) : ""),
    );
    const entries =
      s === "audit"
        ? data.items.map((x) => [
            x.occurredAt + " · " + x.action,
            [x.registrationId, x.actorId, x.result, x.reason]
              .filter(Boolean)
              .join(" · "),
          ])
        : Object.entries(data);
    dl($("other-data"), entries);
    cursor = data.next ?? null;
    $("other-next").hidden = !cursor;
    return;
  }
  const d = await api(
    "admin/registrations?scope=" +
      s +
      (c ? "&cursor=" + encodeURIComponent(c) : "") +
      (ref ? "&reference=" + encodeURIComponent(ref) : ""),
  );
  $("finance-export").hidden = d.exportAvailable !== true;
  $("rows").replaceChildren();
  for (const r of d.items) {
    const tr = document.createElement("tr");
    for (const v of [
      r.registrationId,
      r.category,
      r.studentReview,
      r.authorReview,
      r.paymentApproved ? "Approved" : "Not approved",
    ])
      cell(tr, v);
    const b = document.createElement("button");
    b.textContent = "Open";
    b.onclick = run(() => detail(r.registrationId));
    cell(tr, "").append(b);
    $("rows").append(tr);
  }
  cursor = d.next;
  $("next").hidden = !cursor;
  $("empty").hidden = d.items.length > 0;
}
async function detail(id) {
  const d = await api(
    "admin/registrations/" + encodeURIComponent(id) + "?scope=" + scope,
  );
  selected = d;
  $("detail").hidden = false;
  $("detail-title").textContent = "Registration " + id;
  dl(
    $("details"),
    Object.entries(d).filter(([k]) => k !== "registrationId"),
  );
  $("download").hidden = !(
    scope === "eligibility" &&
    permission("eligibility.review") &&
    d.evidence?.status === "AVAILABLE"
  );
  if (!$("download").hidden)
    $("download").href =
      "/api/admin/registrations/" + encodeURIComponent(id) + "/document";
  else $("download").removeAttribute("href");
  let choices = [],
    note = "";
  if (scope === "registration") {
    if (d.privacyState === "REQUESTED" && permission("privacy.review"))
      choices.push(
        ["privacy-approve", "Approve eligible registration redaction"],
        ["privacy-manual", "Send privacy request to manual review"],
      );
    if (d.privacyState === "APPROVED" && permission("privacy.authorize"))
      choices.push(["authorize-privacy", "Independently authorize redaction"]);
    if (
      d.attendanceOpen &&
      !d.attendanceAt &&
      !blockingCancellation(d.cancellationState) &&
      permission("attendance.record")
    )
      choices.push(["check-in", "Record attendance"]);
    if (
      d.certificateOpen &&
      d.attendanceAt &&
      !d.certificateId &&
      !blockingCancellation(d.cancellationState) &&
      permission("certificate.issue")
    )
      choices.push(["issue-certificate", "Issue certificate"]);
    if (
      d.certificateId &&
      !d.certificateRevokedAt &&
      permission("certificate.issue")
    )
      choices.push(["revoke-certificate", "Revoke certificate"]);
  }
  if (
    scope === "eligibility" &&
    permission("eligibility.review") &&
    d.studentReview === "PENDING" &&
    d.evidence?.status === "AVAILABLE"
  ) {
    choices = [
      ["APPROVED", "Approve evidence"],
      ["REJECTED", "Reject evidence"],
    ];
    note = "Download and review the evidence before deciding.";
  }
  if (
    scope === "eligibility" &&
    permission("eligibility.review") &&
    d.replacementEnabled &&
    d.documentVersion < 5 &&
    ["REJECTED", "PENDING"].includes(d.studentReview)
  ) {
    choices.push(["request-replacement", "Open replacement round"]);
  }
  if (
    scope === "papers" &&
    permission("papers.review") &&
    (d.authorReview === "PENDING" ||
      (d.paperMatch?.batchId && d.paperMatch.batchId !== d.paperBatchId))
  ) {
    choices = [
      ...(d.paperMatch?.matched
        ? [["APPROVED", "Approve author correspondence"]]
        : []),
      ["REJECTED", "Reject correspondence"],
    ];
    note = "This decision does not modify the scientific status or EasyChair.";
  }
  if (scope === "finance") {
    if (permission("finance.reconcile"))
      for (const dispute of d.disputes ?? [])
        if (dispute.reviewedStatus !== dispute.status)
          choices.push([
            "dispute:" + dispute.disputeId,
            "Acknowledge " +
              dispute.provider +
              " dispute (" +
              dispute.status +
              ")",
          ]);
    const blocked = blockingCancellation(d.cancellation?.state);
    if (d.cancellation) {
      if (
        d.cancellation.state === "REQUESTED" &&
        permission("finance.refund.review")
      )
        choices.push(
          ["approve_refund", "Approve full refund"],
          ["approve_unpaid", "Approve unpaid cancellation"],
          ["decline", "Decline request"],
        );
      if (
        d.cancellation.state === "REQUESTED" &&
        permission("finance.refund.review") &&
        d.cancellation.partialRefundBps
      )
        choices.push([
          "approve_partial_refund",
          "Approve policy partial refund (" +
            d.cancellation.partialRefundBps / 100 +
            "%)",
        ]);
      if (
        d.cancellation.state === "DECLINED" &&
        permission("finance.refund.review")
      )
        choices.push(["reopen-cancellation", "Reopen declined request"]);
      if (
        d.cancellation.referenceRecoveryAvailable &&
        permission("finance.reconcile")
      )
        choices.push([
          "recover-refund-reference",
          "Verify an existing refund reference",
        ]);
      if (
        d.cancellation.state === "APPROVED" &&
        permission("finance.refund.authorize")
      )
        choices.push([
          "authorize-cancellation",
          "Independently authorize cancellation",
        ]);
      note =
        "Refunds require a different second operator and verified provider evidence.";
    }
    if (!blocked && permission("finance.hold") && d.paymentApproved)
      choices.push(["hold", "Place financial hold"]);
    if (!blocked && permission("finance.quote") && d.discounts?.length)
      for (const rule of d.discounts)
        choices.push([
          "discount:" + rule.id,
          "Apply approved discount " +
            rule.id +
            " (" +
            rule.basisPoints / 100 +
            "%)",
        ]);
    if (
      !blocked &&
      permission("finance.quote") &&
      !d.payment &&
      d.quoteRenewable
    )
      choices.push(["quote", "Authorize catalog quote"]);
    note =
      "A hold does not cancel an external checkout or refund a payment. A quote requires approved independent requirements.";
  }
  $("action-note").textContent = note;
  $("action").hidden = !choices.length;
  $("decision").replaceChildren();
  for (const [value, label] of choices) {
    const opt = document.createElement("option");
    opt.value = value;
    opt.textContent = label;
    $("decision").append(opt);
  }
  $("reason").value = "";
  $("refund-reference").value = d.cancellation?.refundReference ?? "";
  referenceField();
}
function referenceField() {
  const show = $("decision").value === "recover-refund-reference";
  $("refund-reference-field").hidden = !show;
  $("refund-reference").required = show;
}
$("decision").onchange = referenceField;
async function enter() {
  const a = await api("staff/me");
  if (!a.authenticated) {
    clear();
    showAuth(a.step);
    return;
  }
  staff = a.staff;
  $("auth").hidden = true;
  $("workspace").hidden = false;
  $("logout").hidden = false;
  $("staff-name").textContent = staff.name || "Staff";
  $("staff-email").textContent = staff.email;
  $("nav").replaceChildren();
  const available = menus.filter((m) => permission(m[2]));
  for (const [s, label] of available) {
    const b = document.createElement("button");
    b.textContent = label;
    b.dataset.scope = s;
    b.onclick = run(() => open(s));
    $("nav").append(b);
  }
  if (available.length) await open(available[0][0]);
  else say("No administrative permissions assigned.");
}
$("start").onsubmit = run(async () => {
  await api("staff/start", { email: $("email").value.trim() });
  $("email").value = "";
  showAuth("email");
  say("If this is an authorized account, a code has been sent.");
});
$("otp").onsubmit = run(async () => {
  await api("staff/verify-email", { code: $("email-code").value });
  $("email-code").value = "";
  showAuth("totp");
});
$("totp").onsubmit = run(async () => {
  await api("staff/verify-totp", { code: $("totp-code").value });
  $("totp-code").value = "";
  await enter();
});
$("restart").onclick = $("logout").onclick = run(async () => {
  await api("staff/logout", {});
  clear();
  showAuth("start");
});
$("queue-search").onsubmit = run(() =>
  open(scope, null, $("queue-reference").value.trim() || null),
);
$("queue-clear").onclick = run(() => open(scope));
$("refresh").onclick = run(() => open(scope));
$("next").onclick = $("other-next").onclick = run(() => open(scope, cursor));
$("close-detail").onclick = close;
$("action").onsubmit = run(async () => {
  if (!selected) return;
  const choice = $("decision").value,
    why = $("reason").value.trim(),
    op =
      scope === "eligibility"
        ? choice === "request-replacement"
          ? choice
          : "review-student"
        : scope === "papers"
          ? "review-author"
          : [
                "approve_refund",
                "approve_partial_refund",
                "approve_unpaid",
                "decline",
              ].includes(choice)
            ? "review-cancellation"
            : choice.startsWith("dispute:")
              ? "acknowledge-dispute"
              : choice.startsWith("discount:")
                ? "discount"
                : choice.startsWith("privacy-")
                  ? "review-privacy"
                  : choice;
  await api(
    "admin/registrations/" +
      encodeURIComponent(selected.registrationId) +
      "/" +
      op,
    op === "recover-refund-reference"
      ? { refundRef: $("refund-reference").value.trim(), reason: why }
      : op === "acknowledge-dispute"
        ? {
            disputeId: choice.slice(8),
            expectedStatus: selected.disputes.find(
              (x) => x.disputeId === choice.slice(8),
            ).status,
            reason: why,
          }
        : op === "review-privacy"
          ? {
              decision: choice === "privacy-approve" ? "approve" : "manual",
              reason: why,
            }
          : op === "authorize-privacy"
            ? { reason: why }
            : {
                reason: why,
                ...(op.startsWith("review-") ? { decision: choice } : {}),
                ...(op === "discount" ? { ruleId: choice.slice(9) } : {}),
                ...(op === "review-student" && selected.replacementEnabled
                  ? { version: selected.documentVersion }
                  : {}),
              },
  );
  await open(scope);
  say("Decision recorded.");
});
async function downloadReport(next = false) {
  const reason = $("report-reason").value.trim();
  if (reason.length < 5) throw new Error("Enter an audit reason.");
  const d = await api("admin/finance-report", {
    cursor: next ? reportCursor : null,
    reason,
  });
  const url = URL.createObjectURL(
    new Blob([d.csv], { type: "text/csv;charset=utf-8" }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = "camos-finance-report.csv";
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  reportCursor = d.next;
  $("report-more").hidden = !reportCursor;
  say("Export created: " + d.rows + " records.");
}
$("finance-export").onsubmit = run(() => downloadReport());
$("report-more").onclick = run(() => downloadReport(true));
$("csv").oninput = () => {
  batch = null;
  $("commit").disabled = true;
  $("preview-result").textContent = "";
};
$("preview").onclick = run(async () => {
  const d = await api("admin/papers/preview", { csv: $("csv").value });
  batch = d.batchId;
  $("preview-result").textContent = d.rows
    .map((r) => [r.paperId, r.status, r.authorName, r.authorEmail].join(" · "))
    .join("\n");
  $("commit").disabled = false;
});
$("commit").onclick = run(async () => {
  if (!batch) return;
  await api("admin/papers/import", { csv: $("csv").value, batchId: batch });
  await open("papers");
  say("Import recorded.");
});
$("role-search").onsubmit = run(async () => {
  roleTarget = await api(
    "admin/staff-roles?staffId=" +
      encodeURIComponent($("role-target").value.trim()),
  );
  $("role-name").textContent = roleTarget.name + " · " + roleTarget.email;
  $("role-options").replaceChildren();
  const legend = document.createElement("legend");
  legend.textContent = "Operational roles";
  $("role-options").append(legend);
  for (const role of roleTarget.assignableRoles) {
    const label = document.createElement("label"),
      c = document.createElement("input");
    c.type = "checkbox";
    c.value = role;
    c.checked = roleTarget.roles.includes(role);
    label.append(c, document.createTextNode(role));
    $("role-options").append(label);
  }
  $("role-edit").hidden = false;
  $("role-reason").value = "";
});
$("role-edit").onsubmit = run(async () => {
  if (!roleTarget) return;
  const roles = [...$("role-options").querySelectorAll("input:checked")].map(
    (x) => x.value,
  );
  await api("admin/staff-roles?staffId=" + encodeURIComponent(roleTarget.id), {
    roles,
    expected: roleTarget.roles,
    reason: $("role-reason").value.trim(),
  });
  $("role-edit").hidden = true;
  roleTarget = null;
  say("Roles updated. Permissions take effect on the next request.");
});
run(enter)();
