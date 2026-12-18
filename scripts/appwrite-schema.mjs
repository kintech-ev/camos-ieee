// Generate a local, credential-free Appwrite schema for a new isolated project.
// Does not connect, modify a cloud project, or write local secrets.
import { fileURLToPath } from "node:url";
import {
  id,
  fixedUrl,
  demand,
} from "../workers/registration-payment/security.mjs";
const col = (key, type, required = true, extra = {}) => ({
  key,
  type,
  required,
  array: false,
  ...extra,
});
const str = (k, size = 36, required = true) =>
  col(k, "varchar", required, { size });
const num = (k, required = true) => col(k, "integer", required);
const date = (k, required = true) => col(k, "datetime", required);
const bool = (k) => col(k, "boolean");
const index = (key, type, columns, orders = columns.map(() => "ASC")) => ({
  key,
  type,
  columns,
  orders,
});
export function generateSchema(env) {
  const mode = env.APPWRITE_ENV;
  const endpoint = fixedUrl(env.APPWRITE_ENDPOINT);
  demand(
    ["sandbox", "production"].includes(mode) &&
      endpoint.pathname.replace(/\/$/, "") === "/v1" &&
      id(env.APPWRITE_PROJECT_ID) &&
      id(env.APPWRITE_DATABASE_ID),
    400,
    "invalid_project_configuration",
  );
  const names = {
    links: env.AUTH_LINK_TABLE_ID || "identity_links",
    reg: env.REGISTRATION_TABLE_ID || "registrations",
    rev: env.REGISTRATION_REVISION_TABLE_ID || "registration_revisions",
    payments: env.PAYMENT_TABLE_ID || "payments",
    events: env.PAYMENT_EVENT_TABLE_ID || "payment_events",
    documents: env.DOCUMENT_TABLE_ID || "student_documents",
    papers: env.PAPER_IMPORT_TABLE_ID || "paper_imports",
    audit: env.ADMIN_AUDIT_TABLE_ID || "admin_audit",
    lifecycle: env.LIFECYCLE_TABLE_ID || "registration_lifecycle",
    certificates: env.CERTIFICATE_TABLE_ID || "certificates",
    privacy: env.PRIVACY_TABLE_ID || "privacy_requests",
    archive: env.PAYMENT_ARCHIVE_TABLE_ID || "payment_attempt_archive",
    disputes: env.DISPUTE_TABLE_ID || "payment_disputes",
    notices: env.STATUS_NOTICE_TABLE_ID || "status_notices",
  };
  demand(
    Object.values(names).every(id) &&
      new Set(Object.values(names)).size === Object.values(names).length,
    400,
    "invalid_table_configuration",
  );
  const table = (key, title, columns, indexes = []) => ({
    $id: names[key],
    $permissions: [],
    databaseId: env.APPWRITE_DATABASE_ID,
    name: title,
    enabled: true,
    rowSecurity: true,
    columns,
    indexes,
  });
  return {
    mode,
    projectId: env.APPWRITE_PROJECT_ID,
    endpoint: endpoint.href.replace(/\/$/, ""),
    tablesDB: [
      { $id: env.APPWRITE_DATABASE_ID, name: "CAMoS " + mode, enabled: true },
    ],
    tables: [
      table(
        "links",
        "Private identity links",
        [
          str("ownerId"),
          str("provider", 16),
          str("subjectHash", 64),
          str("orcidId", 19, false),
          str("displayName", 128, false),
        ],
        [index("owner_provider_unique", "unique", ["ownerId", "provider"])],
      ),
      table(
        "reg",
        "Submitted conference registrations",
        [
          str("ownerId"),
          str("eventId"),
          str("status", 24),
          num("submittedVersion"),
          date("submittedAt"),
          str("contactEmail", 254),
          str("category", 32),
          bool("paymentApproved"),
          str("quoteCurrency", 3),
          num("quoteMinor", false),
          str("policyVersion"),
          str("pricePeriodId", 36, false),
          num("lockedFeeMinor", false),
          date("priceLockedUntil", false),
          str("discountId", 36, false),
          num("discountedFeeMinor", false),
          date("quoteExpiresAt", false),
          str("studentReview", 24),
          num("documentVersion", false),
          str("authorReview", 24),
          str("cancellationState", 24, false),
          num("paymentRecoveryCount", false),
          col("paymentIncident", "boolean", false),
          str("privacyState", 24, false),
          str("accountDeletionState", 24, false),
          date("attendanceAt", false),
          str("certificateId", 32, false),
          date("certificateIssuedAt", false),
          str("certificateIssuer", 128, false),
          date("certificateRevokedAt", false),
          str("paperId", 64, false),
          str("paperStatus", 50, false),
          str("paperBatchId", 32, false),
          date("paperImportedAt", false),
          date("receiptAcceptedAt", false),
          str("receiptProviderId", 128, false),
          date("nextReceiptAt", false),
          date("nextDeliveryCheckAt", false),
          str("receiptDeliveryStatus", 24, false),
        ],
        [
          index("owner_event_unique", "unique", ["ownerId", "eventId"]),
          index("owner_lookup", "key", ["ownerId"]),
          index("event_category", "key", ["eventId", "category"]),
          index("event_receipt", "key", ["eventId", "nextReceiptAt"]),
          index("event_delivery", "key", ["eventId", "nextDeliveryCheckAt"]),
        ],
      ),
      table(
        "rev",
        "Private registration revisions",
        [
          str("registrationId"),
          str("ownerId"),
          str("eventId"),
          num("version"),
          str("status", 24),
          col("fieldsJson", "text"),
          date("savedAt"),
        ],
        [
          index(
            "registration_version_unique",
            "unique",
            ["registrationId", "version"],
            ["ASC", "DESC"],
          ),
          index("owner_registration", "key", ["ownerId", "registrationId"]),
        ],
      ),
      table(
        "payments",
        mode === "sandbox"
          ? "Sandbox payment attempts"
          : "Production payment attempts",
        [
          str("registrationId"),
          str("ownerId"),
          str("eventId", 36, false),
          date("nextReconcileAt", false),
          str("provider", 16),
          str("attemptNonce", 64, false),
          str("disputeRef", 32, false),
          str("currency", 3),
          str("policyVersion"),
          num("amountMinor"),
          num("checkoutExpires"),
          date("quoteExpiresAt"),
          date("createdAt"),
          str("providerRef", 128, false),
          col("checkoutUrl", "text", false),
          bool("paid"),
          bool("reviewRequired"),
          str("paymentRef", 128, false),
          date("paidAt", false),
          date("lastVerifiedAt", false),
        ],
        [index("event_reconcile", "key", ["eventId", "nextReconcileAt"])],
      ),
      table("events", "Authenticated payment event receipts", [
        str("provider", 16),
        str("eventId", 128),
        str("eventType", 100),
        bool("processed"),
        date("receivedAt"),
        date("processedAt", false),
      ]),
      table(
        "documents",
        "Private student evidence metadata",
        [
          str("registrationId"),
          str("ownerId"),
          str("eventId"),
          str("fileId"),
          num("version", false),
          str("sha256", 64),
          num("size"),
          str("status", 24),
          date("createdAt"),
          date("purgedAt", false),
        ],
        [
          index("event_retention", "key", ["eventId", "status", "createdAt"]),
          index("owner_lookup", "key", ["ownerId"]),
        ],
      ),
      table(
        "papers",
        "Authorized EasyChair status imports",
        [
          str("eventId"),
          str("paperId", 64),
          str("scientificStatus", 50),
          str("authorName", 128),
          str("authorEmail", 254),
          str("batchId", 32),
          date("importedAt"),
        ],
        [
          index(
            "event_paper_time",
            "key",
            ["eventId", "paperId", "importedAt"],
            ["ASC", "ASC", "DESC"],
          ),
        ],
      ),
      table(
        "audit",
        "Private administrative audit",
        [
          str("eventId"),
          str("actorId"),
          str("action", 40),
          str("registrationId", 36, false),
          str("reason", 500),
          str("result", 64),
          date("occurredAt"),
        ],
        [index("event_audit", "key", ["eventId"])],
      ),
      table(
        "lifecycle",
        "Private cancellation and refund workflow",
        [
          str("registrationId"),
          str("ownerId"),
          str("eventId"),
          str("state", 24),
          date("requestedAt"),
          str("policyVersion"),
          str("reason", 500),
          date("nextActionAt"),
          str("decision", 24, false),
          str("approvedBy", 36, false),
          str("authorizedBy", 36, false),
          str("provider", 16, false),
          str("paymentRef", 128, false),
          str("providerRef", 128, false),
          num("refundMinor", false),
          str("refundRef", 128, false),
          num("referenceRecoveryCount", false),
          date("startedAt", false),
          date("completedAt", false),
        ],
        [index("event_due", "key", ["eventId", "state", "nextActionAt"])],
      ),
      table("certificates", "Private certificate verification records", [
        str("registrationId"),
        str("eventId"),
        str("nameHash", 64),
        date("issuedAt"),
        str("issuer", 128),
      ]),
      table(
        "privacy",
        "Private registration redaction requests",
        [
          str("registrationId"),
          str("ownerId"),
          str("eventId"),
          str("state", 24),
          str("policyVersion"),
          date("requestedAt"),
          date("notBefore"),
          num("redactedThrough"),
          col("deleteAccountRequested", "boolean", false),
          str("accountDeletionState", 24, false),
          date("accountDeletionAfter", false),
          date("accountDeletedAt", false),
          str("approvedBy", 36, false),
          str("authorizedBy", 36, false),
          date("completedAt", false),
        ],
        [
          index("event_due", "key", ["eventId", "state", "notBefore"]),
          index("account_delete_due", "key", [
            "eventId",
            "state",
            "accountDeletionState",
            "accountDeletionAfter",
          ]),
        ],
      ),
      table(
        "archive",
        "Private terminal unpaid payment attempts",
        [
          str("registrationId"),
          str("ownerId"),
          str("eventId"),
          str("provider", 16),
          str("providerRef", 128),
          num("amountMinor"),
          str("currency", 3),
          str("policyVersion"),
          date("quoteExpiresAt"),
          num("checkoutExpires"),
          date("createdAt"),
          str("attemptNonce", 64, false),
          date("retiredAt"),
          bool("terminalUnpaid"),
        ],
        [index("registration_history", "key", ["eventId", "registrationId"])],
      ),
      table(
        "disputes",
        "Private provider dispute ledger",
        [
          str("registrationId"),
          str("ownerId"),
          str("eventId"),
          str("provider", 16),
          str("providerRef", 128),
          str("paymentRef", 128),
          str("status", 40),
          num("amountMinor"),
          date("dueAt", false),
          date("checkedAt"),
          date("reviewedAt", false),
          str("reviewedBy", 36, false),
          str("reviewedStatus", 40, false),
        ],
        [index("event_registration", "key", ["eventId", "registrationId"])],
      ),
      table(
        "notices",
        "Private transactional status notification outbox",
        [
          str("registrationId"),
          str("ownerId"),
          str("eventId"),
          str("kind", 24),
          str("expected", 128),
          str("version", 128),
          str("state", 24),
          date("createdAt"),
          date("nextAt", false),
          date("acceptedAt", false),
          str("providerId", 128, false),
        ],
        [index("event_notice_due", "key", ["eventId", "state", "nextAt"])],
      ),
    ],
  };
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    process.stdout.write(
      JSON.stringify(generateSchema(process.env), null, 2) + "\n",
    );
  } catch {
    console.error(
      "Set APPWRITE_ENV to sandbox or production, plus APPWRITE_ENDPOINT, APPWRITE_PROJECT_ID and APPWRITE_DATABASE_ID for a new isolated project. No schema was applied.",
    );
    process.exitCode = 1;
  }
}
