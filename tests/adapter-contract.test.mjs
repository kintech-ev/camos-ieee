import test from "node:test";
import assert from "node:assert/strict";
import { adminStore } from "../workers/admin/operations.mjs";
import { roleStore } from "../workers/admin/roles.mjs";
import { certificateStore } from "../workers/admin/attendance.mjs";
import { evidenceStore } from "../workers/identity/evidence.mjs";
import { retentionStore } from "../workers/identity/retention.mjs";
import { privacyStore } from "../workers/identity/privacy.mjs";
import { notificationStore } from "../workers/identity/notifications.mjs";
import { statusNoticeStore } from "../workers/identity/status-notices.mjs";
import { accountDeletionStore } from "../workers/identity/account-deletion.mjs";
import { registrationStore } from "../workers/identity/registration/registration.mjs";
import { identityStore } from "../workers/identity/appwrite.mjs";
import { makeStore } from "../workers/registration-payment/appwrite.mjs";
import { durableState } from "../workers/identity/state.mjs";
import { Fault } from "../workers/security/security.mjs";

const env = {
  APPWRITE_ENDPOINT: "https://appwrite.example.test/v1",
  APPWRITE_ENV: "sandbox",
  APPWRITE_PROJECT_ID: "project",
  APPWRITE_DATABASE_ID: "db",
  APPWRITE_API_KEY: "api-key",
  EVENT_ID: "event",
  REGISTRATION_TABLE_ID: "reg",
  REGISTRATION_REVISION_TABLE_ID: "rev",
  REGISTRATION_ROW_KEY: "reg-row-key",
  ADMIN_AUDIT_TABLE_ID: "audit",
  ADMIN_ROW_KEY: "admin-row-key",
  PAPER_IMPORT_TABLE_ID: "papers",
  PAYMENT_TABLE_ID: "pay",
  IDENTITY_TABLE_ID: "ident",
  PAYMENT_EVENT_TABLE_ID: "evt",
  PAYMENT_ARCHIVE_TABLE_ID: "arc",
  DISPUTE_TABLE_ID: "disp",
  LIFECYCLE_TABLE_ID: "life",
  DOCUMENT_TABLE_ID: "doc",
  DOCUMENT_BUCKET_ID: "bucket",
  DOCUMENT_ROW_KEY: "doc-row-key",
  DOCUMENT_FILE_KEY: "doc-file-key",
  RETENTION_ROW_KEY: "ret-row-key",
  RETENTION_FILE_KEY: "ret-file-key",
  PRIVACY_TABLE_ID: "priv",
  STATUS_NOTICE_TABLE_ID: "notice",
  CERTIFICATE_TABLE_ID: "cert",
  AUTH_LINK_TABLE_ID: "link",
  STAFF_APPWRITE_ENDPOINT: "https://staff.example.test/v1",
  STAFF_APPWRITE_PROJECT_ID: "staff-project",
  STAFF_AUTH_KEY: "staff-key",
  STAFF_ROLE_KEY: "role-key",
  NOTIFICATION_USER_READ_KEY: "notify-read-key",
  ACCOUNT_DELETION_USER_KEY: "delete-user-key",
  ACCOUNT_DELETION_ROW_KEY: "delete-row-key",
  AUTH_SESSION_KEY: "auth-session-key",
  AUTH_ROW_KEY: "auth-row-key",
  ACCOUNT_PROJECT_DEDICATED: "true",
};
const fetcher = async () => Response.json({});
const contracts = [
  [
    "adminStore",
    () => adminStore(env, fetcher),
    {
      privacy: 0,
      disputes: 1,
      dispute: 1,
      acknowledgeDispute: 3,
      roles: 0,
      issueCertificate: 4,
      lifecycle: 0,
      registration: 1,
      payment: 1,
      list: 2,
      revision: 1,
      evidence: 0,
      audit: 1,
      listAudit: 1,
      recordReport: 4,
      record: 2,
      change: 4,
      paperRows: 1,
      import: 3,
    },
  ],
  ["roleStore", () => roleStore(env, fetcher), { get: 1, set: 2 }],
  [
    "certificateStore",
    () => certificateStore(env, "key", fetcher),
    { get: 1, registration: 1 },
  ],
  [
    "evidenceStore",
    () => evidenceStore(env, fetcher),
    { get: 1, reserve: 2, mark: 2, upload: 2, download: 1 },
  ],
  [
    "retentionStore",
    () => retentionStore(env, fetcher),
    { list: 2, registration: 1, intent: 3, complete: 4, remove: 1 },
  ],
  [
    "privacyStore",
    () => privacyStore(env, "secret", fetcher),
    {
      get: 1,
      registration: 1,
      payment: 1,
      request: 3,
      transition: 3,
      due: 1,
      revisions: 2,
      redact: 4,
    },
  ],
  [
    "notificationStore",
    () => notificationStore(env, fetcher),
    { due: 1, dueDelivery: 1, markReceipt: 2, user: 1 },
  ],
  [
    "statusNoticeStore",
    () => statusNoticeStore(env, fetcher),
    { due: 1, registration: 1, payment: 1, patch: 2, user: 1 },
  ],
  [
    "accountDeletionStore",
    () => accountDeletionStore(env, fetcher),
    {
      get: 1,
      registration: 1,
      payment: 1,
      due: 1,
      otherData: 1,
      user: 1,
      disable: 1,
      links: 1,
      deleteLink: 2,
      deleteUser: 1,
      transition: 4,
    },
  ],
  [
    "registrationStore",
    () => registrationStore(env, fetcher),
    {
      latest: 1,
      final: 1,
      payment: 1,
      reprice: 4,
      markReceipt: 2,
      append: 2,
      submit: 4,
    },
  ],
  [
    "identityStore",
    () => identityStore(env, fetcher),
    {
      account: 1,
      sendOtp: 1,
      redeemOtp: 2,
      revoke: 1,
      mapping: 1,
      link: 2,
      links: 1,
      linkedSession: 1,
      saveProfile: 2,
      jwt: 1,
    },
  ],
  [
    "makeStore",
    () => makeStore(env, fetcher),
    {
      authenticate: 1,
      queueNotice: 5,
      registration: 1,
      dueAttempts: 1,
      attempt: 1,
      recordDispute: 4,
      history: 1,
      retired: 1,
      flagDispute: 3,
      flagIncident: 2,
      retireAttempt: 5,
      authorCurrent: 1,
      identity: 1,
      event: 1,
      createEvent: 2,
      markEvent: 2,
      createAttempt: 2,
      patchAttempt: 2,
    },
  ],
];

test("every production store factory exposes the contract its callers depend on", () => {
  for (const [name, create, expected] of contracts) {
    const store = create();
    assert.deepEqual(
      Object.fromEntries(
        Object.entries(store)
          .filter(([, v]) => typeof v === "function")
          .map(([k, v]) => [k, v.length]),
      ),
      expected,
      `${name} method arity`,
    );
  }
});

test("attempt retirement keeps the five-argument contract that stamps retiredAt", () => {
  assert.equal(makeStore(env, fetcher).retireAttempt.length, 5);
  assert.equal(
    makeStore(env, fetcher).retireAttempt.toString().includes("stamp"),
    true,
  );
});

test("each factory fails closed with its documented code when storage configuration is incomplete", () => {
  const cases = [
    [
      "adminStore",
      () => adminStore({ ...env, REGISTRATION_TABLE_ID: undefined }, fetcher),
      "admin_storage_config_required",
    ],
    [
      "roleStore",
      () => roleStore({ ...env, STAFF_ROLE_KEY: undefined }, fetcher),
      "role_config_required",
    ],
    [
      "certificateStore",
      () =>
        certificateStore(
          { ...env, CERTIFICATE_TABLE_ID: undefined },
          "key",
          fetcher,
        ),
      "certificate_config_required",
    ],
    [
      "evidenceStore",
      () => evidenceStore({ ...env, DOCUMENT_BUCKET_ID: undefined }, fetcher),
      "document_config_required",
    ],
    [
      "retentionStore",
      () => retentionStore({ ...env, RETENTION_FILE_KEY: undefined }, fetcher),
      "retention_config_required",
    ],
    [
      "privacyStore",
      () =>
        privacyStore(
          { ...env, PRIVACY_TABLE_ID: undefined },
          "secret",
          fetcher,
        ),
      "privacy_config_required",
    ],
    [
      "notificationStore",
      () =>
        notificationStore(
          { ...env, NOTIFICATION_USER_READ_KEY: undefined },
          fetcher,
        ),
      "notification_config_required",
    ],
    [
      "statusNoticeStore",
      () =>
        statusNoticeStore(
          { ...env, STATUS_NOTICE_TABLE_ID: undefined },
          fetcher,
        ),
      "notice_config_required",
    ],
    [
      "accountDeletionStore",
      () =>
        accountDeletionStore(
          { ...env, ACCOUNT_PROJECT_DEDICATED: "false" },
          fetcher,
        ),
      "account_deletion_config_required",
    ],
    [
      "registrationStore",
      () =>
        registrationStore(
          { ...env, REGISTRATION_REVISION_TABLE_ID: undefined },
          fetcher,
        ),
      "registration_config_required",
    ],
    [
      "identityStore",
      () => identityStore({ ...env, AUTH_LINK_TABLE_ID: undefined }, fetcher),
      "auth_config_required",
    ],
    [
      "makeStore",
      () => makeStore({ ...env, PAYMENT_EVENT_TABLE_ID: undefined }, fetcher),
      "invalid_appwrite_config",
    ],
  ];
  for (const [name, create, code] of cases) {
    assert.throws(
      create,
      (error) =>
        error instanceof Fault && error.status === 503 && error.code === code,
      `${name} rejects incomplete configuration with ${code}`,
    );
  }
});

test("durableState forwards the state operation to the Durable Object stub", async () => {
  const calls = [];
  const stub = {
    fetch: async (url, init) => {
      calls.push({ url, body: JSON.parse(init.body), method: init.method });
      return Response.json({ ok: true, value: { count: 1 } });
    },
  };
  const state = durableState({
    IDENTITY_STATE: {
      idFromName: (name) => {
        calls.push({ name });
        return "id-" + name;
      },
      get: (id) => {
        calls.push({ id });
        return stub;
      },
    },
  });
  const result = await state(
    "flow:abc",
    "rate",
    { max: 3, window: 60000 },
    1000,
  );
  assert.deepEqual(result, { ok: true, value: { count: 1 } });
  assert.equal(calls[0].name, "flow:abc");
  assert.equal(calls[1].id, "id-flow:abc");
  assert.equal(calls[2].url, "https://state.internal/operation");
  assert.deepEqual(calls[2].body, {
    op: "rate",
    data: { max: 3, window: 60000 },
    now: 1000,
  });
});
