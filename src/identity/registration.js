// Registration information is only kept in this page's memory and on the server.
const $ = (id) => document.getElementById(id);
const steps = ["category", "participant", "billing", "review"];
const fieldNames = [
  "name",
  "institution",
  "country",
  "paperId",
  "payerType",
  "payerName",
  "payerEmail",
  "payerCountry",
];
const money = (n) =>
  Number.isSafeInteger(n)
    ? new Intl.NumberFormat("en", {
        style: "currency",
        currency: "EUR",
      }).format(n / 100)
    : "Not yet quoted";
// Provider redirects report only where the participant came from; they never confirm payment.
export const paymentReturnNotice = (search) => {
  const q = new URLSearchParams(search);
  const providerKey = q.get("provider");
  if (
    !["stripe", "paypal"].includes(providerKey) ||
    !q.has("result") ||
    !q.has("registration")
  )
    return null;
  const provider = providerKey === "paypal" ? "PayPal" : "Stripe";
  if (q.get("result") === "returned")
    return `Returned from ${provider}. Check the current registration status; a provider redirect does not confirm payment.`;
  if (q.get("result") === "cancelled")
    return `Checkout with ${provider} was reported cancelled. Check the current registration status before trying again; the provider redirect does not confirm that no payment exists.`;
  return null;
};
export function createRegistrationUI({
  request,
  run,
  view,
  msg,
  profile,
  signout,
  search = "",
}) {
  let saved = null,
    step = 0,
    providerState = null,
    returnNotice = paymentReturnNotice(search),
    returnRegistrationId = new URLSearchParams(search).get("registration");
  const api = (op = "", body) =>
    request("/api/registration" + (op ? "/" + op : ""), body);
  const category = () =>
    document.querySelector('input[name="reg-category"]:checked')?.value || "";
  function clear() {
    $("reg-delete-account").checked = false;
    $("reg-privacy-confirm").checked = false;
    $("reg-payment-history-list").replaceChildren();
    $("reg-payment-history-list").hidden = true;
    saved = null;
    providerState = null;
    step = 0;
    $("registration-form").reset();
    $("reg-categories").replaceChildren();
    $("reg-summary").replaceChildren();
    $("reg-final-summary").replaceChildren();
    $("reg-contact-email").textContent = "";
    $("reg-payment-status").textContent = "";
    $("reg-return-notice").textContent = "";
    $("reg-return-notice").hidden = true;
    $("reg-status").textContent = "";
    $("reg-document-file").value = "";
    $("reg-document-status").textContent = "";
    $("reg-document").hidden = true;
    $("reg-cancellation-reason").value = "";
    $("reg-cancellation").hidden = true;
    $("reg-privacy").hidden = true;
    $("reg-privacy-confirm").checked = false;
    $("reg-price").hidden = true;
    $("reg-reprice-accept").checked = false;
    $("reg-certificate").hidden = true;
    for (const k of [
      "certificate-name",
      "certificate-issuer",
      "certificate-issued",
      "certificate-code",
    ])
      $(k).textContent = "";
    $("reg-accept").checked = false;
  }
  function populate(s) {
    const f = s.fields;
    $("reg-categories").replaceChildren();
    for (const cat of s.catalog.categories) {
      const label = document.createElement("label");
      label.className = "category-option";
      const input = document.createElement("input");
      input.type = "radio";
      input.name = "reg-category";
      input.value = cat.key;
      input.checked = f.category === cat.key;
      input.required = true;
      input.addEventListener("change", conditional);
      const title = document.createElement("span");
      title.className = "category-title";
      title.textContent = cat.label;
      const detail = document.createElement("small");
      detail.textContent =
        (cat.author ? "Author review · " : "") +
        (cat.student ? "Student review · " : "") +
        (cat.feeMinor === null ? "Fee not published" : money(cat.feeMinor));
      label.append(input, title, detail);
      $("reg-categories").append(label);
    }
    for (const n of fieldNames) $("reg-" + n).value = f[n] || "";
    if (!s.version) {
      const p = profile();
      for (const n of ["name", "institution", "country"])
        $("reg-" + n).value = p[n] || "";
      $("reg-payerType").value = "self";
    }
    $("reg-contact-email").textContent = s.contactEmail;
    $("reg-policy-link").removeAttribute("href");
    if (s.catalog.policyUrl) {
      const u = new URL(s.catalog.policyUrl);
      if (u.protocol === "https:" && !u.username && !u.password)
        $("reg-policy-link").href = u.href;
    }
    conditional();
  }
  function conditional() {
    const author = ["full-author", "full-student-author"].includes(category());
    $("reg-paper-box").hidden = !author;
    if (!author) $("reg-paperId").value = "";
    const payer = $("reg-payerType").value,
      other = ["institution", "individual"].includes(payer);
    $("reg-payer-fields").hidden = !other;
    for (const n of ["payerName", "payerEmail", "payerCountry"])
      $("reg-" + n).required = other;
    if (!other)
      for (const n of ["payerName", "payerEmail", "payerCountry"])
        $("reg-" + n).value = "";
  }
  $("reg-payerType").onchange = conditional;
  const collect = () => ({
    category: category(),
    ...Object.fromEntries(
      fieldNames.map((n) => [n, $("reg-" + n).value.trim()]),
    ),
  });
  function clearValidation() {
    const errors = {
      "reg-categories": "reg-category-error",
      "reg-name": "reg-name-error",
      "reg-country": "reg-country-error",
      "reg-paperId": "reg-paperId-error",
      "reg-payerType": "reg-payerType-error",
      "reg-payerName": "reg-payerName-error",
      "reg-payerEmail": "reg-payerEmail-error",
      "reg-payerCountry": "reg-payerCountry-error",
      "reg-accept": "reg-accept-error",
    };
    for (const [id, errorId] of Object.entries(errors)) {
      $(id).removeAttribute("aria-invalid");
      $(errorId).hidden = true;
    }
  }
  function rejectField(id, fallbackMessage) {
    const field = $(id),
      error = $(id === "reg-categories" ? "reg-category-error" : id + "-error");
    field.setAttribute("aria-invalid", "true");
    if (error) error.hidden = false;
    const target =
      id === "reg-categories"
        ? field.querySelector('input[type="radio"]')
        : field;
    target?.focus();
    throw new Error(error?.textContent.trim() || fallbackMessage);
  }
  function summary(box, f) {
    const cat = saved.catalog.categories.find((c) => c.key === f.category);
    const pairs = [
      ["Category", cat?.label || "Not selected"],
      ["Participant", f.name || "Not entered"],
      ["Contact email", saved.contactEmail],
      ["Institution", f.institution || "Not entered"],
      ["Country", f.country || "Not entered"],
      [
        "Payer",
        f.payerType === "self" ? "Participant" : f.payerName || "Not entered",
      ],
    ];
    if (cat?.feeMinor != null && !saved.priceLock)
      pairs.push(["Current fee", money(cat.feeMinor)]);
    if (f.payerType !== "self") {
      pairs.push(
        ["Billing email", f.payerEmail || "Not entered"],
        ["Billing country", f.payerCountry || "Not entered"],
      );
    }
    if (cat?.author) {
      pairs.push(["EasyChair reference", f.paperId || "Not entered"]);
      pairs.push([
        "Author match",
        saved.requirements.author || "Review required",
      ]);
      if (saved.requirements.paperStatus) {
        pairs.push([
          "Scientific status (EasyChair)",
          saved.requirements.paperStatus,
        ]);
        pairs.push([
          "Imported at",
          saved.requirements.paperImportedAt || "Unknown",
        ]);
      }
    }
    if (cat?.student)
      pairs.push([
        "Student evidence",
        saved.requirements.student || "Review required",
      ]);
    box.replaceChildren();
    for (const [label, value] of pairs) {
      const dt = document.createElement("dt"),
        dd = document.createElement("dd");
      dt.textContent = label;
      dd.textContent = value;
      box.append(dt, dd);
    }
  }
  function render() {
    $("reg-editor").hidden = saved.status !== "DRAFT";
    $("reg-submitted").hidden = saved.status !== "SUBMITTED";
    $("reg-status").textContent = saved.version
      ? saved.status === "DRAFT"
        ? "Draft · saved revision " + saved.version
        : "Submitted · " + saved.registrationId
      : "No saved draft yet";
    if (saved.status === "SUBMITTED") {
      summary($("reg-final-summary"), saved.fields);
      receiptStatus();
      documentStatus();
      cancellationStatus();
      privacyStatus();
      pricingStatus();
      certificateStatus();
      payment();
      return;
    }
    for (let i = 0; i < steps.length; i++) {
      const active = i === step;
      $("reg-" + steps[i] + "-step").hidden = !active;
      const li = $("reg-steps").children[i];
      if (active) li.setAttribute("aria-current", "step");
      else li.removeAttribute("aria-current");
      li.classList.toggle("complete", i < step);
    }
    $("reg-back").hidden = step === 0;
    $("reg-next").hidden = step === 3;
    $("reg-submit").hidden = step !== 3 || !saved.catalog.submissionOpen;
    if (step === 3) {
      summary($("reg-summary"), collect());
      $("reg-policy-box").hidden = !saved.catalog.submissionOpen;
      $("reg-policy-copy").textContent = saved.catalog.submissionOpen
        ? "Review the details and accept the published policy before submitting."
        : "Submission is not open. You can save this draft and return later.";
    }
  }
  function privacyStatus() {
    const p = saved.privacy;
    $("reg-privacy").hidden = !p?.available && !p?.state;
    $("reg-privacy-form").hidden = !p?.available;
    $("reg-delete-account-label").hidden = !p?.accountDeletionAvailable;
    $("reg-privacy-status").textContent = p?.state
      ? "Registration data request: " +
        p.state.replaceAll("_", " ") +
        (p.accountDeletionState
          ? " · Account deletion: " +
            p.accountDeletionState.replaceAll("_", " ")
          : "")
      : "You can request review of registration personal data.";
  }
  $("reg-privacy-request").onclick = () =>
    run(async () => {
      if (!$("reg-privacy-confirm").checked)
        throw new Error("Confirm your request.");
      await api("privacy", {
        confirm: true,
        ...(!$("reg-delete-account-label").hidden &&
        $("reg-delete-account").checked
          ? { deleteAccount: true }
          : {}),
      });
      await open();
      msg("Privacy request recorded.");
    });
  function pricingStatus() {
    const p = saved.priceLock;
    $("reg-price").hidden = !p;
    $("reg-reprice-form").hidden =
      !p ||
      !!saved.cancellation?.state ||
      Date.parse(p.expiresAt) > Date.now() ||
      !saved.catalog.submissionOpen ||
      !saved.catalog.periodId;
    const f = saved.catalog.categories.find(
      (c) => c.key === saved.fields.category,
    );
    $("reg-price-status").textContent = p
      ? "Reserved: " +
        money(p.discountedMinor ?? p.baseMinor) +
        " · " +
        p.periodId +
        " · until " +
        p.expiresAt +
        (Date.parse(p.expiresAt) <= Date.now()
          ? " · Current fee: " + money(f?.feeMinor)
          : "")
      : "";
  }
  $("reg-reprice").onclick = () =>
    run(async () => {
      if (!$("reg-reprice-accept").checked)
        throw new Error("Accept the current fee and policy.");
      await api("reprice", {
        periodId: saved.catalog.periodId,
        policyVersion: saved.catalog.policyVersion,
        accepted: true,
      });
      await open();
      msg("Price reservation updated.");
    });
  function certificateStatus() {
    const c = saved.certificate;
    $("reg-certificate").hidden = !c;
    if (c) {
      $("certificate-name").textContent = c.name;
      $("certificate-issuer").textContent = c.issuer;
      $("certificate-issued").textContent = "Issued: " + c.issuedAt;
      $("certificate-code").textContent = c.code;
    }
  }
  $("reg-print-certificate").onclick = () => {
    if (saved?.certificate) window.print();
  };
  function cancellationStatus() {
    const c = saved.cancellation;
    $("reg-cancellation").hidden = !c?.available && !c?.state;
    $("reg-cancellation-form").hidden = !c?.available;
    $("reg-cancellation-status").textContent = c?.state
      ? "Status: " +
        c.state.replaceAll("_", " ") +
        (c.details?.refundMinor
          ? " · Refund amount: " + money(c.details.refundMinor)
          : "")
      : "If you cannot attend, submit a request for the conference team to review.";
  }
  $("reg-cancellation-request").onclick = () =>
    run(async () => {
      const reason = $("reg-cancellation-reason").value.trim();
      if (reason.length < 5)
        throw new Error("Enter a reason for cancellation.");
      await api("cancel", { reason });
      $("reg-cancellation-reason").value = "";
      await open();
      msg("Cancellation requested. New payments are blocked.");
    });
  function documentStatus() {
    const d = saved.document;
    $("reg-document").hidden = !d?.enabled;
    $("reg-document-form").hidden =
      !d?.enabled ||
      saved.requirements.student !== "PENDING" ||
      d.status === "AVAILABLE";
    $("reg-document-status").textContent =
      d?.status === "AVAILABLE"
        ? saved.requirements.student === "REJECTED"
          ? "Evidence rejected. Await an authorized replacement round."
          : "Evidence received. A human reviewer will assess eligibility."
        : d?.status === "PENDING_UPLOAD"
          ? "Upload incomplete. Retry with the same PDF."
          : saved.requirements.student === "REJECTED"
            ? "Review rejected. Contact the conference team."
            : "Upload the requested evidence for review.";
  }
  $("reg-document-upload").onclick = () =>
    run(async () => {
      const file = $("reg-document-file").files?.[0];
      if (
        !file ||
        file.type !== "application/pdf" ||
        file.size > 2 * 1024 * 1024
      )
        throw new Error("Select a PDF no larger than 2 MiB.");
      const r = await fetch("/api/registration/evidence", {
        method: "POST",
        credentials: "same-origin",
        cache: "no-store",
        headers: { "Content-Type": "application/pdf" },
        body: file,
      });
      if (!r.ok)
        throw new Error(
          "Upload failed. Retry the same file or contact the organizing team.",
        );
      $("reg-document-file").value = "";
      saved = await api();
      render();
      msg("Evidence received for review.");
    });
  function receiptStatus() {
    const r = saved.receipt;
    $("reg-receipt").hidden =
      !r.enabled ||
      r.accepted ||
      !!saved.cancellation?.state ||
      ["ERASING", "COMPLETED"].includes(saved.privacy?.state);
    $("reg-receipt-status").textContent = r.accepted
      ? "Submission acknowledgement accepted by email provider." +
        (r.delivery
          ? " Delivery: " + r.delivery.replaceAll("_", " ") + "."
          : "")
      : r.enabled
        ? "An acknowledgement can be sent to your verified contact email."
        : "";
  }
  async function sendReceipt() {
    await api("receipt", {});
    saved.receipt.accepted = true;
    receiptStatus();
  }
  $("reg-receipt").onclick = () => run(sendReceipt);
  function payment() {
    const q = saved.payment,
      a = providerState;
    $("reg-checkout").hidden =
      !q.checkoutAvailable ||
      (!!a && a.status !== "not_started" && a.status !== "awaiting_payment");
    $("reg-stripe").hidden = !!a?.provider && a.provider !== "stripe";
    $("reg-paypal").hidden = !!a?.provider && a.provider !== "paypal";
    $("reg-payment-history").hidden = !q.bridgeEnabled;
    $("reg-recover-payment").hidden =
      !q.bridgeEnabled || a?.recoveryAvailable !== true;
    $("reg-refresh-payment").hidden = !q.bridgeEnabled;
    $("reg-capture").hidden =
      !q.bridgeEnabled ||
      !!saved.cancellation?.state ||
      a?.provider !== "paypal" ||
      a?.status !== "awaiting_payment";
    $("reg-payment-status").textContent = a
      ? (a.status === "refunded"
          ? "Full refund verified by the provider."
          : a.status === "partially_refunded"
            ? "Partial refund verified by the provider."
            : a.status === "paid"
              ? "Payment verified by the provider; attendance confirmation remains separate."
              : a.status === "review_required"
                ? "Payment requires review. Do not retry checkout."
                : "Payment: " + a.status.replaceAll("_", " ")) +
        (a.amountMinor ? " · " + money(a.amountMinor) : "")
      : q.approved
        ? "Approved quote: " +
          money(q.amountMinor) +
          (q.checkoutAvailable
            ? " · checkout available"
            : " · checkout unavailable or quote expired")
        : "Awaiting applicable requirements and approved quote. No payment is available.";
  }
  function stepValid() {
    clearValidation();
    if (step === 0 && !category())
      rejectField("reg-categories", "Choose a registration category.");
    if (step === 1) {
      if (!$("reg-name").value.trim())
        rejectField("reg-name", "Enter your full name.");
      if (!$("reg-country").value.trim())
        rejectField("reg-country", "Enter your country.");
    }
    if (step === 2) {
      const p = $("reg-payerType").value;
      if (!p) rejectField("reg-payerType", "Choose who will pay.");
      if (["institution", "individual"].includes(p)) {
        if (!$("reg-payerName").value.trim())
          rejectField("reg-payerName", "Enter the payer name or organization.");
        if (!$("reg-payerEmail").value.trim())
          rejectField("reg-payerEmail", "Enter a valid billing email.");
        if (!$("reg-payerCountry").value.trim())
          rejectField("reg-payerCountry", "Enter the billing country.");
        if (!$("reg-payerEmail").checkValidity())
          rejectField("reg-payerEmail", "Enter a valid billing email.");
      }
    }
    for (const input of $("reg-" + steps[step] + "-step").querySelectorAll(
      "input:not([type=radio]), select",
    ))
      if (!input.closest("[hidden]") && !input.checkValidity()) {
        const error = $(input.id + "-error");
        if (error) rejectField(input.id, "Check the highlighted field.");
        input.reportValidity();
        throw new Error("Check the highlighted field.");
      }
  }
  function focusStep() {
    $("reg-" + steps[step] + "-step")
      .querySelector("legend")
      .focus();
  }
  async function save() {
    saved = await api("save", { version: saved.version, fields: collect() });
    return saved;
  }
  async function open() {
    const value = await api();
    clear();
    const shouldShowReturnNotice =
      returnNotice && value.registrationId === returnRegistrationId;
    if (shouldShowReturnNotice) {
      $("reg-return-notice").textContent = returnNotice;
      $("reg-return-notice").hidden = false;
    }
    returnNotice = null;
    returnRegistrationId = null;
    saved = value;
    populate(saved);
    view("registration");
    render();
    if (saved.status === "SUBMITTED" && saved.payment.bridgeEnabled) {
      try {
        providerState = await api("payment");
        payment();
      } catch {
        msg("Payment status unavailable. Use refresh to check again.");
      }
    }
  }
  $("registration-form").onsubmit = (e) => e.preventDefault();
  if (returnNotice) {
    history.replaceState(null, "", location.pathname);
  }
  $("reg-next").onclick = () =>
    run(async () => {
      stepValid();
      await save();
      step++;
      render();
      focusStep();
    });
  $("reg-back").onclick = () =>
    run(async () => {
      await save();
      step--;
      render();
      focusStep();
    });
  $("reg-save").onclick = () =>
    run(async () => {
      await save();
      await signout();
      msg("Draft saved. Sign in again to resume your registration.");
    });
  $("reg-reload").onclick = () =>
    run(async () => {
      await open();
      msg("Saved registration loaded.");
    });
  $("reg-submit").onclick = () =>
    run(async () => {
      clearValidation();
      if (!$("reg-accept").checked)
        rejectField("reg-accept", "Accept the registration policies first.");
      saved = await api("submit", {
        version: saved.version,
        policyVersion: saved.catalog.policyVersion,
        accepted: true,
        ...(saved.catalog.periodId ? { periodId: saved.catalog.periodId } : {}),
      });
      render();
      $("reg-status").focus();
      msg("Registration submitted.");
      if (saved.receipt.enabled && !saved.receipt.accepted) {
        try {
          await sendReceipt();
        } catch {
          msg(
            "Registration submitted. Email acknowledgement unavailable; you can retry.",
          );
        }
      }
    });
  const checkout = (provider) =>
    run(async () => {
      const a = await api("payment/create", { provider });
      const u = new URL(a.checkoutUrl),
        paypalHost =
          a.environment === "production"
            ? "www.paypal.com"
            : "www.sandbox.paypal.com";
      if (
        !["sandbox", "production"].includes(a.environment) ||
        u.protocol !== "https:" ||
        u.username ||
        u.password ||
        u.port ||
        u.hostname !==
          (provider === "stripe" ? "checkout.stripe.com" : paypalHost)
      )
        throw new Error("Invalid checkout destination.");
      location.assign(u.href);
    });
  $("reg-stripe").onclick = () => checkout("stripe");
  $("reg-paypal").onclick = () => checkout("paypal");
  $("reg-refresh-payment").onclick = () =>
    run(async () => {
      providerState = await api("payment");
      if (providerState.status !== "not_started")
        providerState = await api("payment/refresh", {});
      payment();
    });
  $("reg-payment-history").onclick = () =>
    run(async () => {
      const d = await api("payment/history");
      const list = $("reg-payment-history-list");
      list.replaceChildren();
      for (const item of d.history) {
        const li = document.createElement("li");
        li.textContent =
          item.provider +
          " · " +
          money(item.amountMinor) +
          " · " +
          item.status.replaceAll("_", " ") +
          " · " +
          new Date(item.retiredAt).toLocaleString();
        list.append(li);
      }
      if (!d.history.length) {
        const li = document.createElement("li");
        li.textContent = "No previous payment attempts.";
        list.append(li);
      }
      list.hidden = false;
    });
  $("reg-recover-payment").onclick = () =>
    run(async () => {
      await api("payment/recover", {});
      await open();
      msg(
        "Expired unpaid checkout retired. Accept a current quote if required before trying again.",
      );
    });
  $("reg-capture").onclick = () =>
    run(async () => {
      providerState = await api("payment/capture", {});
      payment();
    });
  return { clear, open };
}
