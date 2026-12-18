const $ = (id) => document.getElementById(id);
$("verify").onsubmit = async (e) => {
  e.preventDefault();
  const b = e.currentTarget.querySelector("button");
  b.disabled = true;
  $("result").textContent = "Checking…";
  try {
    const r = await fetch("/api/certificates/verify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        code: $("code").value.trim(),
        name: $("name").value.trim(),
      }),
    });
    const j = await r.json();
    $("result").textContent = r.ok
      ? j.valid
        ? "Valid certificate · " + j.issuer + " · Issued " + j.issuedAt
        : "Certificate not verified. Check the details."
      : "Verification unavailable.";
  } catch {
    $("result").textContent = "Verification unavailable.";
  } finally {
    b.disabled = false;
  }
};
