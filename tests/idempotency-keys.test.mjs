import test from "node:test";
import assert from "node:assert/strict";
import { disputeKey } from "../workers/registration-payment/disputes.mjs";
import { archiveKey } from "../workers/registration-payment/recovery.mjs";
import { certificateNameHash } from "../workers/admin/attendance.mjs";
import { registrationId } from "../workers/identity/registration/registration.mjs";
import { uploadEvidence } from "../workers/identity/evidence.mjs";
import { purgeSupersededDocuments } from "../workers/identity/retention.mjs";
import { hexDigest } from "../workers/crypto/crypto.mjs";

const now = Date.parse("2027-02-01T10:00:00Z");
const sha = "9ee34f84cf10ffbda82edd84be5ffa3047b90f9fc262433df95fed337572f8c0";
const evidenceKeyV2 = "69fe618c9dbcdb7a0e9766334d0816fc";
const evidenceFile = "9b711fd1f58458199ad45e3b1951d847";

test("deterministic domain keys keep their golden values", async () => {
  assert.equal(
    await disputeKey("stripe", "pi_123"),
    "f4b8e186f0caa4accfda3d8231599603",
  );
  assert.equal(
    await archiveKey("stripe", "cs_test_123"),
    "6652c50ec46ebed0b5ce9ac22bdb6735",
  );
  assert.equal(
    await certificateNameHash(
      "0123456789abcdef0123456789abcdef",
      "Ada Researcher",
    ),
    "24019f0139459d324d124c5ef52bc30f3bf205030f3021bea8ece4d9667a7080",
  );
  assert.equal(
    await registrationId(
      { APPWRITE_PROJECT_ID: "project", EVENT_ID: "event" },
      "owner1",
    ),
    "189333baa0e0e84f4eab1b8746de9282",
  );
  assert.equal(
    (
      await hexDigest(JSON.stringify(["evidence-revision-v2", "reg1", 2]))
    ).slice(0, 32),
    evidenceKeyV2,
  );
  assert.equal(
    (
      await hexDigest(JSON.stringify(["evidence-v1", evidenceKeyV2, sha]))
    ).slice(0, 32),
    evidenceFile,
  );
  assert.equal(
    (
      await hexDigest(
        JSON.stringify(["status-notice-v1", "reg1", "payment_verified", 2]),
      )
    ).slice(0, 32),
    "bfc8100dcb8343c400f88bd2a057ee2e",
  );
  assert.equal(
    (
      await hexDigest(JSON.stringify(["lifecycle-v1", "reg1", "refund_paid"]))
    ).slice(0, 32),
    "e9af78ee1e1d86120c69ce243f8f5b79",
  );
  assert.equal(
    (
      await hexDigest(
        JSON.stringify(["privacy-v1", "reg1", "PRIVACY_REQUESTED"]),
      )
    ).slice(0, 32),
    "a55e9c82047dc0040d80109bbc340b6c",
  );
  assert.equal(
    (
      await hexDigest(JSON.stringify(["account-deletion-v1", "reg1", "lock"]))
    ).slice(0, 32),
    "401292ae5a9a77e22d9e5826142006d1",
  );
  assert.equal(
    (
      await hexDigest(JSON.stringify(["purge-doc-v1", evidenceKeyV2, "intent"]))
    ).slice(0, 32),
    "5828adaab9ed7e891e0cfcc8707439e9",
  );
});

test("evidence rows written by uploadEvidence are accepted by the retention purge", async () => {
  const r = {
    $id: "reg1",
    ownerId: "owner1",
    eventId: "event",
    status: "SUBMITTED",
    category: "full-student-author",
    studentReview: "PENDING",
    documentVersion: 2,
    submittedAt: new Date(now).toISOString(),
  };
  const rows = new Map(),
    events = [];
  const store = {
    get: async (key) => rows.get(key),
    reserve: async (key, data) => {
      rows.set(key, { ...data, $id: key });
    },
    upload: async () => ({ uploaded: true }),
    mark: async (key, patch) => {
      rows.set(key, { ...rows.get(key), ...patch });
    },
    download: async () => new Uint8Array(),
  };
  const pdf = new TextEncoder().encode("%PDF-1.7\nTEST PDF\n%%EOF\n");
  const request = new Request(
    "https://auth.example.test/api/registration/evidence",
    {
      method: "POST",
      headers: { "content-type": "application/pdf" },
      body: pdf,
    },
  );
  const result = await uploadEvidence(
    request,
    { DOCUMENTS_ENABLED: "true", EVENT_ID: "event" },
    r,
    now,
    () => store,
  );
  assert.deepEqual(result, { uploaded: true });
  const row = rows.get(evidenceKeyV2);
  assert.ok(row, "evidence row uses the versioned revision key");
  assert.equal(row.fileId, evidenceFile);
  assert.equal(row.status, "AVAILABLE");

  const retention = {
    list: async () => [
      { ...row, createdAt: new Date(now - 40 * 86400000).toISOString() },
    ],
    registration: async (id) =>
      id === r.$id ? { ...r, documentVersion: 3 } : null,
    intent: async (key, d, a) => {
      events.push({ type: "intent", key });
    },
    remove: async (d) => {
      events.push({ type: "remove", key: d.$id });
    },
    complete: async (key) => {
      events.push({ type: "complete", key });
    },
  };
  const purged = await purgeSupersededDocuments({
    env: {
      ENABLE_DOCUMENT_RETENTION: "true",
      SUPERSEDED_DOCUMENT_RETENTION_DAYS: "30",
      EVENT_ID: "event",
    },
    store: retention,
    now,
  });
  assert.deepEqual(purged, { purged: 1, errors: 0, next: null });
  assert.deepEqual(
    events.map((e) => e.type),
    ["intent", "remove", "complete"],
  );
  assert.equal(events[0].key, "5828adaab9ed7e891e0cfcc8707439e9");

  const drifted = await purgeSupersededDocuments({
    env: {
      ENABLE_DOCUMENT_RETENTION: "true",
      SUPERSEDED_DOCUMENT_RETENTION_DAYS: "30",
      EVENT_ID: "event",
    },
    store: {
      ...retention,
      list: async () => [
        {
          ...row,
          fileId: "0".repeat(32),
          createdAt: new Date(now - 40 * 86400000).toISOString(),
        },
      ],
    },
    now,
  });
  assert.deepEqual(drifted, { purged: 0, errors: 1, next: null });
});
