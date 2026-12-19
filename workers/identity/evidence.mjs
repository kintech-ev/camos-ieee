import {
  demand,
  id,
  fixedUrl,
  outbound,
  readBounded,
  Fault,
  blockingCancellation,
} from "../security/security.mjs";
import { privateDb } from "../persistence/db.mjs";
import { domainKey } from "../crypto/crypto.mjs";
export const MAX_EVIDENCE = 2 * 1024 * 1024;
export const studentCategory = (c) =>
  ["full-student-author", "student-non-author"].includes(c);
const digest = async (bytes) =>
  Array.from(
    new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)),
    (x) => x.toString(16).padStart(2, "0"),
  ).join("");
export function validatePdf(bytes) {
  demand(
    bytes.length >= 16 &&
      bytes.length <= MAX_EVIDENCE &&
      new TextDecoder().decode(bytes.slice(0, 8)).match(/^%PDF-1\.[0-7]/),
    400,
    "invalid_pdf",
  );
  // Format signature/trailer are not malware certification. Never render untrusted PDF inline.
  demand(
    /%%EOF\s*$/.test(new TextDecoder().decode(bytes.slice(-1024))),
    400,
    "invalid_pdf",
  );
}
export function evidenceStore(
  env,
  fetcher = fetch,
  rowKey = env.DOCUMENT_ROW_KEY,
  fileKey = env.DOCUMENT_FILE_KEY,
) {
  const db = privateDb(env, rowKey, fetcher),
    u = fixedUrl(env.APPWRITE_ENDPOINT),
    bucket = env.DOCUMENT_BUCKET_ID;
  demand(
    id(bucket) && id(env.DOCUMENT_TABLE_ID) && fileKey,
    503,
    "document_config_required",
  );
  const base = u.href.replace(/\/$/, "") + "/storage/buckets/" + bucket;
  const auth = {
    "X-Appwrite-Project": env.APPWRITE_PROJECT_ID,
    "X-Appwrite-Key": fileKey,
  };
  const check = (r) => {
    demand(r.ok, 503, "document_storage_unavailable");
    return r.body;
  };
  async function secureBucket() {
    const b = check(await outbound(fetcher, base, { headers: auth }));
    demand(
      b.$id === bucket &&
        b.enabled === true &&
        b.fileSecurity === true &&
        b.encryption === true &&
        b.antivirus === true &&
        b.transformations === false &&
        Array.isArray(b.$permissions) &&
        b.$permissions.length === 0 &&
        Number.isSafeInteger(b.maximumFileSize) &&
        b.maximumFileSize > 0 &&
        b.maximumFileSize <= MAX_EVIDENCE &&
        Array.isArray(b.allowedFileExtensions) &&
        b.allowedFileExtensions.length === 1 &&
        b.allowedFileExtensions[0] === "pdf",
      503,
      "document_bucket_not_private",
    );
  }
  return {
    get: (reg) => db.get(env.DOCUMENT_TABLE_ID, reg),
    reserve: (reg, data) => db.create(env.DOCUMENT_TABLE_ID, reg, data),
    mark: (reg, data) => db.patch(env.DOCUMENT_TABLE_ID, reg, data),
    async upload(fileId, bytes) {
      demand(id(fileId), 400, "invalid_id");
      await secureBucket();
      const form = new FormData();
      form.append("fileId", fileId);
      form.append(
        "file",
        new Blob([bytes], { type: "application/pdf" }),
        "student-evidence.pdf",
      );
      // Server API key, no permissions supplied: Appwrite server-side default is private. Verify returned ACL.
      const r = await outbound(fetcher, base + "/files", {
        method: "POST",
        headers: auth,
        body: form,
      });
      if (r.status === 409) return false;
      const f = check(r);
      demand(
        f.$id === fileId &&
          f.bucketId === bucket &&
          f.sizeOriginal === bytes.length &&
          f.chunksUploaded === f.chunksTotal &&
          f.encryption === true &&
          Array.isArray(f.$permissions) &&
          f.$permissions.length === 0,
        503,
        "document_storage_mismatch",
      );
      return true;
    },
    async download(fileId) {
      demand(id(fileId), 400, "invalid_id");
      await secureBucket();
      const meta = check(
        await outbound(fetcher, base + "/files/" + fileId, { headers: auth }),
      );
      demand(
        meta.$id === fileId &&
          meta.bucketId === bucket &&
          meta.encryption === true &&
          meta.sizeOriginal > 0 &&
          meta.sizeOriginal <= MAX_EVIDENCE &&
          meta.chunksUploaded === meta.chunksTotal &&
          Array.isArray(meta.$permissions) &&
          meta.$permissions.length === 0,
        503,
        "document_storage_mismatch",
      );
      const r = await fetcher(base + "/files/" + fileId + "/download", {
        headers: auth,
        redirect: "error",
        signal: AbortSignal.timeout(12000),
      });
      demand(r.ok, 503, "document_storage_unavailable");
      const bytes = await readBounded(r, MAX_EVIDENCE);
      demand(
        bytes.length === meta.sizeOriginal,
        503,
        "document_storage_mismatch",
      );
      return bytes;
    },
  };
}
export const evidenceVersion = (r) => r.documentVersion ?? 1;
const evidenceKey = (r) =>
  evidenceVersion(r) === 1
    ? Promise.resolve(r.$id)
    : domainKey("evidence-revision-v2", r.$id, evidenceVersion(r));
export function validEvidence(d, r, key = r.$id) {
  return (
    d &&
    d.$id === key &&
    (d.version ?? 1) === evidenceVersion(r) &&
    d.registrationId === r.$id &&
    d.ownerId === r.ownerId &&
    d.eventId === r.eventId &&
    id(d.fileId) &&
    /^[a-f0-9]{64}$/.test(d.sha256) &&
    Number.isSafeInteger(d.size) &&
    d.size > 0 &&
    d.size <= MAX_EVIDENCE &&
    ["PENDING_UPLOAD", "AVAILABLE"].includes(d.status)
  );
}
export async function getEvidence(store, r) {
  const key = await evidenceKey(r),
    d = await store.get(key);
  demand(!d || validEvidence(d, r, key), 503, "document_storage_mismatch");
  return d;
}
export async function evidenceStatus(env, r, storeFactory = evidenceStore) {
  if (env.DOCUMENTS_ENABLED !== "true" || !r || !studentCategory(r.category))
    return { enabled: false, status: null };
  const d = await getEvidence(storeFactory(env), r);
  return {
    enabled: true,
    status: d?.status ?? "NOT_UPLOADED",
    version: evidenceVersion(r),
  };
}
export async function uploadEvidence(
  req,
  env,
  r,
  now,
  storeFactory = evidenceStore,
) {
  demand(
    env.DOCUMENTS_ENABLED === "true" &&
      r.status === "SUBMITTED" &&
      !blockingCancellation(r.cancellationState) &&
      studentCategory(r.category) &&
      r.studentReview === "PENDING",
    409,
    "document_not_allowed",
  );
  demand(
    req.method === "POST" &&
      req.headers.get("content-type") === "application/pdf",
    415,
    "pdf_required",
  );
  const bytes = await readBounded(req, MAX_EVIDENCE);
  validatePdf(bytes);
  const key = await evidenceKey(r),
    sha256 = await digest(bytes),
    fileId = await domainKey("evidence-v1", key, sha256),
    store = storeFactory(env);
  const data = {
    registrationId: r.$id,
    ...(evidenceVersion(r) > 1 ? { version: evidenceVersion(r) } : {}),
    ownerId: r.ownerId,
    eventId: r.eventId,
    fileId,
    sha256,
    size: bytes.length,
    status: "PENDING_UPLOAD",
    createdAt: new Date(now).toISOString(),
  };
  let d = await getEvidence(store, r);
  if (!d) {
    try {
      await store.reserve(key, data);
    } catch (e) {
      if (!(e instanceof Fault && e.status === 409)) throw e;
    }
    d = await getEvidence(store, r);
  }
  demand(
    d && d.fileId === fileId && d.sha256 === sha256 && d.size === bytes.length,
    409,
    "document_already_reserved",
  );
  if (d.status === "AVAILABLE") return { uploaded: true };
  const uploaded = await store.upload(fileId, bytes);
  if (!uploaded) {
    const stored = await store.download(fileId);
    demand(
      stored.length === bytes.length && (await digest(stored)) === sha256,
      503,
      "document_storage_mismatch",
    );
  }
  await store.mark(key, { status: "AVAILABLE" });
  return { uploaded: true };
}
export async function verifiedEvidenceBytes(store, r) {
  const d = await getEvidence(store, r);
  demand(d && d.status === "AVAILABLE", 404, "document_unavailable");
  const bytes = await store.download(d.fileId);
  demand(
    bytes.length === d.size && (await digest(bytes)) === d.sha256,
    503,
    "document_storage_mismatch",
  );
  return { d, bytes };
}
