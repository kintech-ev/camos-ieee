// Internal-only Durable Object: atomic flow transitions and global rate limits.
export class IdentityState {
  constructor(ctx) {
    this.ctx = ctx;
  }
  async fetch(req) {
    const { op, data = {}, now } = await req.json();
    if (!Number.isSafeInteger(now))
      return Response.json({ ok: false }, { status: 400 });
    const result = await this.ctx.storage.transaction(async (tx) => {
      const old = await tx.get("state");
      if (op === "rate") {
        const s =
          old && old.until > now ? old : { count: 0, until: now + data.window };
        if (s.count >= data.max) return { ok: false };
        s.count++;
        await tx.put("state", s);
        return { ok: true, until: s.until };
      }
      const active = old && old.until > now ? old : null;
      if (op === "lease") {
        if (
          active ||
          typeof data.claim !== "string" ||
          !Number.isSafeInteger(data.until) ||
          data.until <= now ||
          data.until > now + 600000
        )
          return { ok: false };
        await tx.put("state", {
          kind: "lease",
          claim: data.claim,
          until: data.until,
        });
        return { ok: true, until: data.until };
      }
      if (op === "release") {
        if (!active || active.kind !== "lease" || active.claim !== data.claim)
          return { ok: false };
        await tx.delete("state");
        return { ok: true };
      }
      if (op === "new") {
        if (active) return { ok: false };
        await tx.put("state", data);
        return { ok: true, until: data.until };
      }
      if (op === "read") return { ok: !!active, value: active };
      if (op === "clear") {
        await tx.delete("state");
        return { ok: true };
      }
      if (op === "take") {
        if (
          !active ||
          active.kind !== data.kind ||
          (data.state !== undefined && active.state !== data.state) ||
          (data.provider !== undefined && active.provider !== data.provider)
        )
          return { ok: false };
        await tx.delete("state");
        return { ok: true, value: active };
      }
      if (op === "otp-claim") {
        if (
          !active ||
          !["otp", "staff-otp", "staff-mfa"].includes(active.kind) ||
          active.busy ||
          active.attempts >= 5
        )
          return { ok: false };
        active.attempts++;
        active.busy = data.claim;
        await tx.put("state", active);
        return { ok: true, value: active };
      }
      if (op === "otp-release") {
        if (
          !active ||
          !["otp", "staff-otp", "staff-mfa"].includes(active.kind) ||
          active.busy !== data.claim
        )
          return { ok: false };
        if (active.attempts >= 5) await tx.delete("state");
        else {
          delete active.busy;
          await tx.put("state", active);
        }
        return { ok: true };
      }
      return { ok: false };
    });
    if (result.until) await this.ctx.storage.setAlarm(result.until + 1000);
    return Response.json(result);
  }
  async alarm() {
    const until = await this.ctx.storage.transaction(async (tx) => {
      const s = await tx.get("state");
      if (s && s.until > Date.now()) return s.until;
      await tx.delete("state");
      return null;
    });
    if (until) await this.ctx.storage.setAlarm(until + 1000);
  }
}
export function durableState(env) {
  return async (key, op, data = {}, now = Date.now()) => {
    const stub = env.IDENTITY_STATE.get(env.IDENTITY_STATE.idFromName(key));
    const res = await stub.fetch("https://state.internal/operation", {
      method: "POST",
      body: JSON.stringify({ op, data, now }),
    });
    if (!res.ok) throw new Error("state_unavailable");
    return res.json();
  };
}
