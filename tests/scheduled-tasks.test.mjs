import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import {
  scheduledIdentity,
  identityCronTasks,
} from "../workers/identity/index.mjs";
import identityWorker from "../workers/identity/index.mjs";
import {
  scheduledPayments,
  paymentCronTasks,
} from "../workers/registration-payment/index.mjs";
import paymentWorker from "../workers/registration-payment/index.mjs";
import { Fault } from "../workers/security/security.mjs";

const read = (name) => {
  const text = readFileSync(
    fileURLToPath(new URL("../" + name, import.meta.url)),
    "utf8",
  );
  const { config, error } = ts.parseConfigFileTextToJson(name, text);
  if (error)
    throw new Error(ts.flattenDiagnosticMessageText(error.messageText, "\n"));
  return config;
};
const sorted = (list) => [...list].sort();
const isFault = (code) => (error) =>
  error instanceof Fault && error.status === 503 && error.code === code;

test("identity cron triggers match the registered tasks and declare the event id", () => {
  const wrangler = read("wrangler.identity.jsonc");
  assert.deepEqual(
    sorted(wrangler.triggers.crons),
    sorted(Object.keys(identityCronTasks)),
  );
  assert.equal(typeof wrangler.vars.EVENT_ID, "string");
  assert.ok(wrangler.vars.EVENT_ID.length > 0);
  assert.equal(wrangler.vars.APPWRITE_ENV, "sandbox");
});

test("identity sandbox exposes its dedicated workers.dev origin without exposing production", () => {
  const wrangler = read("wrangler.identity.jsonc");
  assert.equal(wrangler.workers_dev, true);
  assert.equal(
    wrangler.vars.AUTH_ORIGIN,
    "https://camos-identity-sandbox.lpds-cb4.workers.dev",
  );
  assert.equal(wrangler.vars.AUTH_ENABLED, "false");
  assert.equal(wrangler.env.production.workers_dev, false);
  assert.equal(wrangler.env.production.vars.AUTH_ENABLED, "false");
});

test("payment cron triggers match the registered tasks and declare the event id", () => {
  const wrangler = read("wrangler.payments.jsonc");
  assert.deepEqual(
    sorted(wrangler.triggers.crons),
    sorted(Object.keys(paymentCronTasks)),
  );
  assert.ok(wrangler.vars.EVENT_ID);
  const production = wrangler.env.production;
  assert.equal(production.name, "camos-registration-payments-production");
  assert.equal(production.vars.PAYMENT_ENV, "production");
  assert.equal(production.vars.APPWRITE_ENV, "production");
  assert.equal(production.vars.ENABLE_LIVE_CHECKOUT, "false");
  assert.equal(production.vars.ENABLE_SANDBOX_CHECKOUT, "false");
  assert.equal(production.observability.enabled, true);
  assert.equal(production.observability.traces.enabled, true);
  assert.deepEqual(
    sorted(production.triggers.crons),
    sorted(Object.keys(paymentCronTasks)),
  );
  const identity = read("wrangler.identity.jsonc").env.production;
  assert.equal(identity.vars.ENABLE_PAYMENT_BRIDGE, "false");
  assert.equal(identity.vars.AUTH_ENABLED, "false");
  assert.equal(
    identity.services.find((x) => x.binding === "PAYMENTS").service,
    production.name,
  );
});

test("scheduledIdentity fails loudly on an unknown task or a missing event id", async () => {
  const now = Date.parse("2027-02-01T10:00:00Z");
  await assert.rejects(
    scheduledIdentity({}, now, "unknown"),
    isFault("unknown_schedule_task"),
  );
  await assert.rejects(
    scheduledIdentity({}, now, undefined),
    isFault("unknown_schedule_task"),
  );
  assert.deepEqual(await scheduledIdentity({}, now, "receipts"), {});
  await assert.rejects(
    scheduledIdentity(
      { ENABLE_RECEIPT_QUEUE: "true", APPWRITE_ENV: "sandbox" },
      now,
      "receipts",
    ),
    isFault("sandbox_only"),
  );
  const leased = {
    IDENTITY_STATE: {
      idFromName: (k) => k,
      get: () => ({ fetch: async () => Response.json({ ok: false }) }),
    },
  };
  assert.deepEqual(
    await scheduledIdentity(
      {
        ...read("wrangler.identity.jsonc").vars,
        ENABLE_RECEIPT_QUEUE: "true",
        ...leased,
      },
      now,
      "receipts",
    ),
    {},
  );
});

test("enabled identity schedules validate explicit Appwrite mode and event before leasing", async () => {
  const now = Date.parse("2027-02-01T10:00:00Z");
  const tasks = {
    receipts: "ENABLE_RECEIPT_QUEUE",
    retention: "ENABLE_DOCUMENT_RETENTION",
    privacy: "ENABLE_PRIVACY_PROCESSOR",
    accounts: "ENABLE_ACCOUNT_DELETION",
    notices: "ENABLE_STATUS_NOTICES",
  };
  let leases = 0;
  const state = {
    idFromName: (k) => k,
    get: () => ({
      fetch: async () => {
        leases++;
        return Response.json({ ok: false });
      },
    }),
  };
  for (const [task, flag] of Object.entries(tasks)) {
    const vars = { [flag]: "true", EVENT_ID: "event", IDENTITY_STATE: state };
    for (const mode of ["sandbox", "production"]) {
      const before = leases;
      assert.deepEqual(
        await scheduledIdentity({ ...vars, APPWRITE_ENV: mode }, now, task),
        {},
      );
      assert.equal(leases, before + 1, `${task}: ${mode}`);
    }
    for (const mode of [
      undefined,
      null,
      "",
      "staging",
      "Production",
      " production ",
    ]) {
      const before = leases;
      await assert.rejects(
        scheduledIdentity({ ...vars, APPWRITE_ENV: mode }, now, task),
        isFault("sandbox_only"),
      );
      assert.equal(leases, before);
    }
    for (const event of [undefined, "", "invalid event"]) {
      const before = leases;
      await assert.rejects(
        scheduledIdentity(
          { ...vars, APPWRITE_ENV: "production", EVENT_ID: event },
          now,
          task,
        ),
        isFault("sandbox_only"),
      );
      assert.equal(leases, before);
    }
  }
});

test("receipt schedule runs and releases its lease in either Appwrite mode", async () => {
  const operations = [];
  const state = {
    idFromName: (k) => k,
    get: () => ({
      fetch: async (url, opt) => {
        operations.push(JSON.parse(opt.body).op);
        return Response.json({ ok: true });
      },
    }),
  };
  const vars = {
    EVENT_ID: "event",
    ENABLE_RECEIPT_QUEUE: "true",
    ENABLE_REGISTRATION_EMAIL: "false",
    APPWRITE_ENDPOINT: "https://appwrite.example.test/v1",
    APPWRITE_PROJECT_ID: "project",
    APPWRITE_DATABASE_ID: "db",
    REGISTRATION_ROW_KEY: "row-fixture",
    NOTIFICATION_USER_READ_KEY: "user-fixture",
    IDENTITY_STATE: state,
  };
  for (const mode of ["sandbox", "production"]) {
    assert.deepEqual(
      await scheduledIdentity(
        { ...vars, APPWRITE_ENV: mode },
        Date.now(),
        "receipts",
      ),
      { notifications: { sent: 0, errors: 0 } },
    );
  }
  assert.deepEqual(operations, ["lease", "release", "lease", "release"]);
});

test("scheduledPayments fails loudly on an unknown task and stays silent when disabled", async () => {
  const now = Date.parse("2027-02-01T10:00:00Z");
  await assert.rejects(
    scheduledPayments({}, now, "unknown"),
    isFault("unknown_schedule_task"),
  );
  await assert.rejects(
    scheduledPayments({}, now, undefined),
    isFault("unknown_schedule_task"),
  );
  assert.deepEqual(await scheduledPayments({}, now, "refund"), {
    processed: 0,
  });
  assert.deepEqual(await scheduledPayments({}, now, "reconciliation"), {
    processed: 0,
  });
  await assert.rejects(
    scheduledPayments({ ENABLE_REFUND_PROCESSOR: "true" }, now, "refund"),
    isFault("invalid_payment_environment"),
  );
});

test("scheduled handlers dispatch declared crons and reject undeclared ones", async () => {
  const dispatch = (worker, cron) => {
    let pending;
    worker.scheduled(
      { cron },
      { ENABLE_RECEIPT_QUEUE: "false", ENABLE_REFUND_PROCESSOR: "false" },
      {
        waitUntil: (p) => {
          pending = p;
        },
      },
    );
    return pending;
  };
  await assert.rejects(
    dispatch(identityWorker, "0 0 * * *"),
    isFault("unknown_schedule_task"),
  );
  await assert.rejects(
    dispatch(paymentWorker, "0 0 * * *"),
    isFault("unknown_schedule_task"),
  );
  assert.deepEqual(await dispatch(identityWorker, "*/5 * * * *"), {});
  assert.deepEqual(await dispatch(paymentWorker, "*/5 * * * *"), {
    processed: 0,
  });
});
