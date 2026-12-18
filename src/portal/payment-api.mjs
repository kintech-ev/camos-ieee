// Staging adapter only. Call with a fresh Appwrite Account.createJWT() value.
// Never import into the offline preview, persist a JWT, or pass client pricing.
export function registrationApi({ baseUrl, getJwt, fetcher = fetch }) {
  const base = new URL(baseUrl);
  if (
    base.protocol !== "https:" ||
    base.username ||
    base.password ||
    base.search ||
    base.hash ||
    base.pathname !== "/"
  )
    throw new Error("Invalid API origin");
  async function request(path, body) {
    const jwt = await getJwt();
    if (typeof jwt !== "string" || !jwt) throw new Error("Sign in required");
    const r = await fetcher(new URL(path, base), {
      method: body === undefined ? "GET" : "POST",
      headers: {
        Authorization: "Bearer " + jwt,
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
      },
      credentials: "omit",
      redirect: "error",
      cache: "no-store",
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    if (!r.ok)
      throw new Error("Registration service unavailable or operation rejected");
    return r.json();
  }
  const path = (id) => {
    if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,35}$/.test(id))
      throw new Error("Invalid registration");
    return "/api/v1/registrations/" + id + "/payment";
  };
  return {
    affiliations: () => request("/api/v1/profile/affiliations"),
    status: (id) => request(path(id)),
    create: (id, provider) => {
      if (!["stripe", "paypal"].includes(provider))
        throw new Error("Invalid provider");
      return request(path(id) + "/create", { provider });
    },
    capture: (id) => request(path(id) + "/capture", {}),
    refresh: (id) => request(path(id) + "/refresh", {}),
    recover: (id) => request(path(id) + "/recover", {}),
    history: (id) => request(path(id) + "/history"),
  };
}
