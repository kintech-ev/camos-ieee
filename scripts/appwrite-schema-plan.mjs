// Pure diff between a schema manifest and the remote Appwrite snapshot.
// Conflicts are reported instead of applied destructively.
const TERMINAL_STATUSES = new Set(["failed", "stuck", "deleting"]);

const normalizeType = (type) => (type === "string" ? "varchar" : type);
const normalizeOrders = (orders) => orders.map((o) => String(o).toUpperCase());
const sameList = (a, b) =>
  a.length === b.length && a.every((value, index) => value === b[index]);

function tableChanges(desired, remote) {
  const changes = {};
  if (remote.name !== desired.name) changes.name = desired.name;
  if (!sameList(remote.$permissions ?? [], desired.$permissions))
    changes.permissions = desired.$permissions;
  if (Boolean(remote.rowSecurity) !== Boolean(desired.rowSecurity))
    changes.rowSecurity = desired.rowSecurity;
  if (Boolean(remote.enabled) !== Boolean(desired.enabled))
    changes.enabled = desired.enabled;
  return changes;
}

function columnChanges(desired, remote) {
  const changes = {};
  if (Boolean(remote.required) !== Boolean(desired.required))
    changes.required = desired.required;
  if (desired.type === "varchar" && Number(remote.size) !== desired.size)
    changes.size = desired.size;
  return changes;
}

function indexMatches(desired, remote) {
  if (String(remote.type).toLowerCase() !== desired.type) return false;
  if (!sameList(remote.columns ?? [], desired.columns)) return false;
  if (!Array.isArray(remote.orders)) return true;
  return sameList(
    normalizeOrders(remote.orders),
    normalizeOrders(desired.orders),
  );
}

function statusFailure(entity) {
  if (!TERMINAL_STATUSES.has(entity.status)) return null;
  return `${entity.key} is ${entity.status}${entity.error ? `: ${entity.error}` : ""}`;
}

function planTable(table, remote, plan) {
  if (!remote) {
    plan.operations.push({
      action: "table.create",
      tableId: table.$id,
      table: {
        $id: table.$id,
        name: table.name,
        $permissions: table.$permissions,
        rowSecurity: table.rowSecurity,
        enabled: table.enabled,
      },
    });
    for (const column of table.columns)
      plan.operations.push({
        action: "column.create",
        tableId: table.$id,
        column,
      });
    for (const index of table.indexes)
      plan.operations.push({
        action: "index.create",
        tableId: table.$id,
        index,
      });
    return;
  }

  const changes = tableChanges(table, remote);
  if (Object.keys(changes).length)
    plan.operations.push({
      action: "table.update",
      tableId: table.$id,
      changes,
    });

  const remoteColumns = new Map(
    (remote.columns ?? []).map((column) => [column.key, column]),
  );
  const desiredColumns = new Set(table.columns.map((column) => column.key));
  for (const column of table.columns) {
    const current = remoteColumns.get(column.key);
    if (!current) {
      plan.operations.push({
        action: "column.create",
        tableId: table.$id,
        column,
      });
      continue;
    }
    const problem = statusFailure(current);
    if (problem) {
      plan.conflicts.push(`${table.$id}.${problem}`);
      continue;
    }
    if (
      normalizeType(current.type) !== column.type ||
      Boolean(current.array) !== Boolean(column.array)
    ) {
      plan.conflicts.push(
        `${table.$id}.${column.key}: existing ${current.type}${current.array ? "[]" : ""} column cannot become ${column.type}${column.array ? "[]" : ""} without a manual migration`,
      );
      continue;
    }
    const drift = columnChanges(column, current);
    if (Object.keys(drift).length)
      plan.operations.push({
        action: "column.update",
        tableId: table.$id,
        column,
        changes: drift,
      });
  }
  for (const key of remoteColumns.keys())
    if (!desiredColumns.has(key))
      plan.warnings.push(
        `${table.$id}.${key}: remote column is not in the manifest (left unchanged)`,
      );

  const remoteIndexes = new Map(
    (remote.indexes ?? []).map((index) => [index.key, index]),
  );
  const desiredIndexes = new Set(table.indexes.map((index) => index.key));
  for (const index of table.indexes) {
    const current = remoteIndexes.get(index.key);
    if (!current) {
      plan.operations.push({
        action: "index.create",
        tableId: table.$id,
        index,
      });
      continue;
    }
    const problem = statusFailure(current);
    if (problem) {
      plan.conflicts.push(`${table.$id}.${problem}`);
      continue;
    }
    if (!indexMatches(index, current))
      plan.operations.push({
        action: "index.replace",
        tableId: table.$id,
        index,
      });
  }
  for (const key of remoteIndexes.keys())
    if (!desiredIndexes.has(key))
      plan.warnings.push(
        `${table.$id}.${key}: remote index is not in the manifest (left unchanged)`,
      );
}

export function planSchema(manifest, remote) {
  const plan = { operations: [], warnings: [], conflicts: [] };
  const database = manifest.tablesDB[0];
  const current = remote?.database ?? null;
  if (!current) {
    plan.operations.push({
      action: "database.create",
      databaseId: database.$id,
      database,
    });
  } else {
    const changes = {};
    if (current.name !== database.name) changes.name = database.name;
    if (Boolean(current.enabled) !== Boolean(database.enabled))
      changes.enabled = database.enabled;
    if (Object.keys(changes).length)
      plan.operations.push({
        action: "database.update",
        databaseId: database.$id,
        changes,
      });
  }

  for (const table of manifest.tables)
    planTable(table, remote?.tables?.[table.$id] ?? null, plan);
  return plan;
}

export function describeOperation(op) {
  switch (op.action) {
    case "database.create":
      return `create database ${op.databaseId} (${op.database.name})`;
    case "database.update":
      return `update database ${op.databaseId}: ${Object.keys(op.changes).join(", ")}`;
    case "table.create":
      return `create table ${op.tableId} (${op.table.name})`;
    case "table.update":
      return `update table ${op.tableId}: ${Object.keys(op.changes).join(", ")}`;
    case "column.create": {
      const size = op.column.type === "varchar" ? `(${op.column.size})` : "";
      const required = op.column.required ? "required" : "nullable";
      return `create column ${op.tableId}.${op.column.key} ${op.column.type}${size} ${required}`;
    }
    case "column.update":
      return `update column ${op.tableId}.${op.column.key}: ${Object.keys(op.changes).join(", ")}`;
    case "index.create":
      return `create index ${op.tableId}.${op.index.key} (${op.index.type}: ${op.index.columns.join(", ")})`;
    case "index.replace":
      return `replace index ${op.tableId}.${op.index.key} (${op.index.type}: ${op.index.columns.join(", ")})`;
    default:
      return op.action;
  }
}

export function hasChanges(plan) {
  return plan.operations.length > 0;
}

export function formatPlan(plan, { manifest, apply }) {
  const lines = [
    `${apply ? "Applying" : "Plan for"} ${manifest.mode} project ${manifest.projectId} database ${manifest.tablesDB[0].$id}`,
  ];
  if (!plan.operations.length) lines.push("No changes.");
  for (const op of plan.operations) lines.push(`  ${describeOperation(op)}`);
  for (const warning of plan.warnings) lines.push(`  warning: ${warning}`);
  for (const conflict of plan.conflicts) lines.push(`  conflict: ${conflict}`);
  if (plan.conflicts.length)
    lines.push("Resolve conflicts before applying. No changes were made.");
  else if (!apply && plan.operations.length)
    lines.push("Dry run only. Re-run with --apply to make these changes.");
  return lines.join("\n");
}
