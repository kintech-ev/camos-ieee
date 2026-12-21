// Reconcile an Appwrite TablesDB database with the local schema manifest.
// Never prints credentials; mutations require the caller to pass --apply.
import { fileURLToPath } from "node:url";
import { generateSchema } from "./appwrite-schema.mjs";
import {
  describeOperation,
  formatPlan,
  planSchema,
} from "./appwrite-schema-plan.mjs";
import { outbound } from "../workers/security/security.mjs";

const COLUMN_TYPES = new Set([
  "varchar",
  "text",
  "integer",
  "datetime",
  "boolean",
]);
const USAGE =
  "Usage: npm run --silent appwrite:apply [-- --apply] [--confirm-production]\n" +
  "Reads APPWRITE_ENV, APPWRITE_ENDPOINT, APPWRITE_PROJECT_ID, APPWRITE_DATABASE_ID and APPWRITE_API_KEY.\n" +
  "Without --apply it prints the plan and makes no changes.";

export class AppwriteRequestError extends Error {
  constructor(status, message) {
    super(message);
    this.name = "AppwriteRequestError";
    this.status = status;
  }
}

export function createColumnPayload(column) {
  if (!COLUMN_TYPES.has(column.type))
    throw new Error(`unsupported column type: ${column.type}`);
  const payload = {
    key: column.key,
    required: column.required,
    array: column.array,
  };
  if (column.type === "varchar") payload.size = column.size;
  return payload;
}

export function updateColumnPayload(column) {
  if (!COLUMN_TYPES.has(column.type))
    throw new Error(`unsupported column type: ${column.type}`);
  const payload = { required: column.required, default: null };
  if (column.type === "varchar") payload.size = column.size;
  return payload;
}

export function appwriteAdmin({ manifest, apiKey, fetcher = fetch }) {
  if (typeof apiKey !== "string" || !apiKey.trim())
    throw new Error("APPWRITE_API_KEY is required");
  const databaseId = manifest.tablesDB[0].$id;
  const base = manifest.endpoint.replace(/\/$/, "") + "/tablesdb";
  const enc = encodeURIComponent;

  const call = async (method, path, data, allowNotFound = false) => {
    const result = await outbound(fetcher, base + path, {
      method,
      headers: {
        "X-Appwrite-Project": manifest.projectId,
        "X-Appwrite-Key": apiKey,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      ...(data === undefined ? {} : { body: JSON.stringify(data) }),
    });
    if (result.status === 404 && allowNotFound) return null;
    if (!result.ok) {
      const message =
        typeof result.body?.message === "string"
          ? result.body.message
          : `request failed with status ${result.status}`;
      throw new AppwriteRequestError(result.status, message);
    }
    return result.body;
  };

  const tablePath = (tableId) => `/${enc(databaseId)}/tables/${enc(tableId)}`;

  return {
    databaseId,
    async getDatabase() {
      return call("GET", `/${enc(databaseId)}`, undefined, true);
    },
    async createDatabase(database) {
      return call("POST", "", {
        databaseId: database.$id,
        name: database.name,
        enabled: database.enabled,
      });
    },
    async updateDatabase(changes) {
      return call("PUT", `/${enc(databaseId)}`, changes);
    },
    async getTable(tableId) {
      return call("GET", tablePath(tableId), undefined, true);
    },
    async createTable(table) {
      return call("POST", `/${enc(databaseId)}/tables`, {
        tableId: table.$id,
        name: table.name,
        permissions: table.$permissions,
        rowSecurity: table.rowSecurity,
        enabled: table.enabled,
      });
    },
    async updateTable(tableId, changes) {
      return call("PUT", tablePath(tableId), changes);
    },
    async createColumn(tableId, column) {
      return call(
        "POST",
        `${tablePath(tableId)}/columns/${column.type}`,
        createColumnPayload(column),
      );
    },
    async updateColumn(tableId, column) {
      return call(
        "PATCH",
        `${tablePath(tableId)}/columns/${column.type}/${enc(column.key)}`,
        updateColumnPayload(column),
      );
    },
    async createIndex(tableId, index) {
      return call("POST", `${tablePath(tableId)}/indexes`, {
        key: index.key,
        type: index.type,
        columns: index.columns,
        orders: index.orders,
      });
    },
    async deleteIndex(tableId, key) {
      return call("DELETE", `${tablePath(tableId)}/indexes/${enc(key)}`);
    },
  };
}

export async function readRemote(client, manifest) {
  const database = await client.getDatabase();
  const tables = {};
  if (database)
    for (const table of manifest.tables)
      tables[table.$id] = await client.getTable(table.$id);
  return { database, tables };
}

const defaultSleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function terminalFailure(entity) {
  if (!["failed", "stuck"].includes(entity.status)) return null;
  return `${entity.key} is ${entity.status}${entity.error ? `: ${entity.error}` : ""}`;
}

function pending(entity) {
  return Boolean(entity.status) && entity.status !== "available";
}

async function waitForTable(client, tableId, check, options, label) {
  for (let attempt = 1; attempt <= options.attempts; attempt += 1) {
    const table = await client.getTable(tableId);
    if (!table)
      throw new Error(
        `table ${tableId} disappeared while waiting for ${label}`,
      );
    const result = check(table);
    if (result === true) return table;
    if (result && result.error) throw new Error(result.error);
    if (attempt < options.attempts) await options.sleep(options.delayMs);
  }
  throw new Error(`timed out waiting for ${label}`);
}

export async function executePlan({
  manifest,
  client,
  plan,
  poll = {},
  onOperation,
}) {
  if (plan.conflicts.length)
    throw new Error("cannot apply a plan with unresolved conflicts");
  const options = {
    attempts: poll.attempts ?? 60,
    delayMs: poll.delayMs ?? 1000,
    sleep: poll.sleep ?? defaultSleep,
  };
  const tables = new Map(manifest.tables.map((table) => [table.$id, table]));
  const prepared = new Set();
  const columnsReady = new Set();
  const columnsTouched = new Set();
  const indexesTouched = new Set();

  const prepareColumns = async (tableId) => {
    if (prepared.has(tableId)) return;
    const desired = tables.get(tableId);
    await waitForTable(
      client,
      tableId,
      (remote) => {
        for (const column of desired.columns) {
          const current = (remote.columns ?? []).find(
            (entry) => entry.key === column.key,
          );
          if (!current) continue;
          const problem = terminalFailure(current);
          if (problem) return { error: `${tableId}.${problem}` };
          if (pending(current)) return false;
        }
        return true;
      },
      options,
      `existing columns on ${tableId}`,
    );
    prepared.add(tableId);
  };

  const ensureColumnsAvailable = async (tableId) => {
    if (columnsReady.has(tableId)) return;
    const desired = tables.get(tableId);
    await waitForTable(
      client,
      tableId,
      (remote) => {
        for (const column of desired.columns) {
          const current = (remote.columns ?? []).find(
            (entry) => entry.key === column.key,
          );
          if (!current) return false;
          const problem = terminalFailure(current);
          if (problem) return { error: `${tableId}.${problem}` };
          if (pending(current)) return false;
        }
        return true;
      },
      options,
      `columns on ${tableId}`,
    );
    columnsReady.add(tableId);
  };

  const ensureIndexesAvailable = async (tableId) => {
    const desired = tables.get(tableId);
    await waitForTable(
      client,
      tableId,
      (remote) => {
        for (const index of desired.indexes) {
          const current = (remote.indexes ?? []).find(
            (entry) => entry.key === index.key,
          );
          if (!current) return false;
          const problem = terminalFailure(current);
          if (problem) return { error: `${tableId}.${problem}` };
          if (pending(current)) return false;
        }
        return true;
      },
      options,
      `indexes on ${tableId}`,
    );
  };

  const waitForIndexRemoved = async (tableId, key) => {
    await waitForTable(
      client,
      tableId,
      (remote) => {
        const current = (remote.indexes ?? []).find(
          (entry) => entry.key === key,
        );
        if (!current) return true;
        const problem = terminalFailure(current);
        if (problem) return { error: `${tableId}.${problem}` };
        return false;
      },
      options,
      `removal of index ${tableId}.${key}`,
    );
  };

  let applied = 0;
  for (const op of plan.operations) {
    switch (op.action) {
      case "database.create":
        await client.createDatabase(op.database);
        break;
      case "database.update":
        await client.updateDatabase(op.changes);
        break;
      case "table.create":
        await client.createTable(op.table);
        break;
      case "table.update":
        await client.updateTable(op.tableId, op.changes);
        break;
      case "column.create":
        await prepareColumns(op.tableId);
        await client.createColumn(op.tableId, op.column);
        columnsTouched.add(op.tableId);
        columnsReady.delete(op.tableId);
        break;
      case "column.update":
        await prepareColumns(op.tableId);
        await client.updateColumn(op.tableId, op.column);
        columnsTouched.add(op.tableId);
        columnsReady.delete(op.tableId);
        break;
      case "index.create":
        await ensureColumnsAvailable(op.tableId);
        await client.createIndex(op.tableId, op.index);
        indexesTouched.add(op.tableId);
        break;
      case "index.replace":
        await ensureColumnsAvailable(op.tableId);
        await client.deleteIndex(op.tableId, op.index.key);
        await waitForIndexRemoved(op.tableId, op.index.key);
        await client.createIndex(op.tableId, op.index);
        indexesTouched.add(op.tableId);
        break;
      default:
        throw new Error(`unsupported operation: ${op.action}`);
    }
    applied += 1;
    onOperation?.(op);
  }

  for (const tableId of columnsTouched) await ensureColumnsAvailable(tableId);
  for (const tableId of indexesTouched) await ensureIndexesAvailable(tableId);
  return { operationsApplied: applied };
}

async function main(argv) {
  const args = new Set(argv);
  if (args.has("--help")) {
    console.log(USAGE);
    return 0;
  }
  const known = new Set(["--apply", "--confirm-production", "--help"]);
  const unknown = [...args].filter((arg) => !known.has(arg));
  if (unknown.length) {
    console.error(`Unknown option: ${unknown.join(", ")}\n${USAGE}`);
    return 2;
  }
  const apply = args.has("--apply");
  const confirmProduction = args.has("--confirm-production");

  let manifest;
  try {
    manifest = generateSchema(process.env);
  } catch {
    console.error(
      "Set APPWRITE_ENV to sandbox or production, plus APPWRITE_ENDPOINT, APPWRITE_PROJECT_ID and APPWRITE_DATABASE_ID. No changes were made.",
    );
    return 1;
  }
  if (!process.env.APPWRITE_API_KEY) {
    console.error(
      "Set APPWRITE_API_KEY for the schema administration key. No changes were made.",
    );
    return 1;
  }
  if (apply && manifest.mode === "production" && !confirmProduction) {
    console.error(
      "Applying to a production project requires --confirm-production. No changes were made.",
    );
    return 1;
  }

  const client = appwriteAdmin({
    manifest,
    apiKey: process.env.APPWRITE_API_KEY,
  });
  let mutationsStarted = false;
  try {
    const snapshot = await readRemote(client, manifest);
    const plan = planSchema(manifest, snapshot);
    console.log(formatPlan(plan, { manifest, apply }));
    if (plan.conflicts.length) return 1;
    if (!apply) return 0;
    if (!plan.operations.length) return 0;
    mutationsStarted = true;
    const { operationsApplied } = await executePlan({
      manifest,
      client,
      plan,
      onOperation: (op) => console.log(`  applied: ${describeOperation(op)}`),
    });
    console.log(`Applied ${operationsApplied} change(s).`);
    return 0;
  } catch (error) {
    const detail =
      error instanceof AppwriteRequestError
        ? `Appwrite rejected the request (${error.status}): ${error.message}`
        : error?.message || "unknown error";
    console.error(`Appwrite schema apply failed: ${detail}`);
    if (
      error instanceof AppwriteRequestError &&
      error.status === 401 &&
      /region/i.test(error.message)
    )
      console.error(
        "Check that APPWRITE_ENDPOINT matches the project's Appwrite Cloud region, for example https://nyc.cloud.appwrite.io/v1.",
      );
    if (mutationsStarted)
      console.error(
        "Some changes may already have been applied. Re-run without --apply to inspect remaining drift.",
      );
    else console.error("No changes were made.");
    return 1;
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  process.exitCode = await main(process.argv.slice(2));
}
