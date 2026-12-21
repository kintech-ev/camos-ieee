import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { generateSchema } from "../scripts/appwrite-schema.mjs";
import { planSchema, formatPlan } from "../scripts/appwrite-schema-plan.mjs";
import {
  executePlan,
  readRemote,
  appwriteAdmin,
} from "../scripts/appwrite-apply.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const apiKey = "fixture-admin-key-not-real";
const env = {
  APPWRITE_ENV: "sandbox",
  APPWRITE_ENDPOINT: "https://appwrite.example.test/v1",
  APPWRITE_PROJECT_ID: "project",
  APPWRITE_DATABASE_ID: "db",
  APPWRITE_API_KEY: apiKey,
};
const schema = generateSchema(env);
const database = schema.tablesDB[0];

function remoteSnapshotFrom(manifest) {
  return {
    database: { ...manifest.tablesDB[0] },
    tables: Object.fromEntries(
      manifest.tables.map((table) => [
        table.$id,
        {
          $id: table.$id,
          name: table.name,
          enabled: table.enabled,
          rowSecurity: table.rowSecurity,
          $permissions: [...table.$permissions],
          columns: table.columns.map((column) => ({
            key: column.key,
            type: column.type,
            required: column.required,
            array: column.array,
            ...(column.size ? { size: column.size } : {}),
            status: "available",
          })),
          indexes: table.indexes.map((index) => ({
            key: index.key,
            type: index.type,
            columns: [...index.columns],
            orders: [...index.orders],
            status: "available",
          })),
        },
      ]),
    ),
  };
}

function seedState(manifest, mutate) {
  const snapshot = remoteSnapshotFrom(manifest);
  const state = {
    database: snapshot.database,
    tables: new Map(
      Object.entries(snapshot.tables).map(([id, table]) => [
        id,
        {
          ...table,
          columns: table.columns.map((column) => ({ ...column })),
          indexes: table.indexes.map((index) => ({ ...index })),
        },
      ]),
    ),
  };
  mutate?.(state);
  return state;
}

function advance(table) {
  for (const entity of [...table.columns, ...table.indexes]) {
    if (entity.status !== "processing") continue;
    entity.ticksLeft -= 1;
    if (entity.ticksLeft <= 0) {
      entity.status = "available";
      delete entity.ticksLeft;
    }
  }
}

function fakeAppwrite(initialState) {
  const state = initialState;
  const calls = [];
  const json = (body, status = 200) => Response.json(body, { status });
  const notFound = () => json({ message: "not found" }, 404);
  const conflict = (message) => json({ message }, 409);

  const fetcher = async (url, options = {}) => {
    const parsed = new URL(url);
    const method = options.method ?? "GET";
    const body = options.body ? JSON.parse(options.body) : undefined;
    assert.equal(options.headers["X-Appwrite-Project"], "project");
    assert.equal(options.headers["X-Appwrite-Key"], apiKey);
    assert.equal(url.includes(apiKey), false);
    assert.equal(options.body?.includes(apiKey) ?? false, false);
    calls.push({ method, path: parsed.pathname, body });

    const parts = parsed.pathname.split("/").filter(Boolean);
    const start = parts.indexOf("tablesdb");
    assert.ok(start >= 0);
    const rest = parts.slice(start + 1);

    if (rest.length === 0 && method === "POST") {
      state.database = {
        $id: body.databaseId,
        name: body.name,
        enabled: body.enabled,
      };
      return json(state.database, 201);
    }
    if (rest.length === 1 && rest[0] === "db" && method === "GET") {
      return state.database ? json(state.database) : notFound();
    }
    if (rest.length === 1 && rest[0] === "db" && method === "PUT") {
      state.database = { ...state.database, ...body };
      return json(state.database);
    }

    const tableId = rest[2];
    if (rest[1] === "tables") {
      if (rest.length === 2 && method === "POST") {
        if (state.tables.has(body.tableId))
          return conflict("table already exists");
        const table = {
          $id: body.tableId,
          name: body.name,
          enabled: body.enabled,
          rowSecurity: body.rowSecurity,
          $permissions: body.permissions,
          columns: [],
          indexes: [],
        };
        state.tables.set(body.tableId, table);
        return json(table, 201);
      }
      const table = state.tables.get(tableId);
      if (!table) return notFound();
      if (rest.length === 3 && method === "GET") {
        advance(table);
        return json(table);
      }
      if (rest.length === 3 && method === "PUT") {
        Object.assign(table, body);
        return json(table);
      }
      if (rest[3] === "columns" && method === "POST") {
        const type = rest[4];
        assert.ok(
          ["varchar", "text", "integer", "datetime", "boolean"].includes(type),
        );
        assert.equal(
          table.columns.some((column) => column.key === body.key),
          false,
        );
        assert.equal(body.required, Boolean(body.required));
        assert.equal(body.array, false);
        assert.equal("default" in body, false);
        if (type === "varchar") assert.ok(Number.isInteger(body.size));
        else assert.equal("size" in body, false);
        table.columns.push({
          key: body.key,
          type,
          required: body.required,
          array: body.array,
          ...(type === "varchar" ? { size: body.size } : {}),
          status: "processing",
          ticksLeft: 2,
        });
        return json({ key: body.key, type }, 201);
      }
      if (rest[3] === "columns" && method === "PATCH") {
        const type = rest[4];
        const key = rest[5];
        const column = table.columns.find((entry) => entry.key === key);
        if (!column) return notFound();
        assert.equal(column.type, type);
        assert.equal(typeof body.required, "boolean");
        assert.ok("default" in body);
        column.required = body.required;
        if (type === "varchar") column.size = body.size;
        column.status = "processing";
        column.ticksLeft = 2;
        return json(column);
      }
      if (rest[3] === "indexes" && method === "POST") {
        assert.equal(
          table.indexes.some((index) => index.key === body.key),
          false,
        );
        for (const key of body.columns) {
          const column = table.columns.find((entry) => entry.key === key);
          assert.ok(column, `index column ${key} exists`);
          assert.equal(column.status, "available");
        }
        assert.ok(Array.isArray(body.orders));
        table.indexes.push({
          key: body.key,
          type: body.type,
          columns: body.columns,
          orders: body.orders,
          status: "processing",
          ticksLeft: 2,
        });
        return json({ key: body.key }, 201);
      }
      if (rest[3] === "indexes" && method === "DELETE") {
        const key = rest[4];
        const index = table.indexes.findIndex((entry) => entry.key === key);
        if (index < 0) return notFound();
        table.indexes.splice(index, 1);
        return new Response(null, { status: 204 });
      }
    }
    return json({ message: "unhandled route" }, 500);
  };

  return { state, calls, fetcher };
}

const poll = { attempts: 5, delayMs: 0, sleep: async () => {} };

test("plan creates a database, 14 tables, columns and indexes for an empty project", () => {
  const plan = planSchema(schema, { database: null, tables: {} });
  assert.deepEqual(plan.conflicts, []);
  assert.equal(plan.operations[0].action, "database.create");
  assert.equal(
    plan.operations.filter((op) => op.action === "table.create").length,
    14,
  );
  const columns = schema.tables.reduce(
    (sum, table) => sum + table.columns.length,
    0,
  );
  const indexes = schema.tables.reduce(
    (sum, table) => sum + table.indexes.length,
    0,
  );
  assert.equal(
    plan.operations.filter((op) => op.action === "column.create").length,
    columns,
  );
  assert.equal(
    plan.operations.filter((op) => op.action === "index.create").length,
    indexes,
  );
  for (const table of schema.tables) {
    const ops = plan.operations.filter(
      (op) => op.tableId === table.$id || op.databaseId === database.$id,
    );
    const lastColumn = ops
      .map((op, index) => (op.action === "column.create" ? index : -1))
      .reduce((max, index) => Math.max(max, index), -1);
    const firstIndex = ops.findIndex(
      (op) => op.action === "index.create" && op.tableId === table.$id,
    );
    if (firstIndex >= 0) assert.ok(lastColumn < firstIndex);
  }
});

test("plan is empty when remote state already matches the manifest", () => {
  const plan = planSchema(schema, remoteSnapshotFrom(schema));
  assert.deepEqual(plan.operations, []);
  assert.deepEqual(plan.warnings, []);
  assert.deepEqual(plan.conflicts, []);
  assert.match(
    formatPlan(plan, { manifest: schema, apply: false }),
    /No changes/,
  );
});

test("plan reports additive updates, replacements, warnings and destructive conflicts", () => {
  const snapshot = remoteSnapshotFrom(schema);
  snapshot.database.name = "Old name";
  const registrations = snapshot.tables.registrations;
  registrations.name = "Old table";
  registrations.rowSecurity = false;
  registrations.$permissions = ['read("any")'];
  const links = snapshot.tables.identity_links;
  links.columns = links.columns.filter((c) => c.key !== "orcidId");
  links.columns.push({
    key: "legacyExtra",
    type: "varchar",
    required: false,
    array: false,
    size: 10,
    status: "available",
  });
  links.indexes = [];
  const payments = snapshot.tables.payments;
  const amount = payments.columns.find((c) => c.key === "amountMinor");
  amount.required = false;
  const providerRef = payments.columns.find((c) => c.key === "providerRef");
  providerRef.type = "text";
  const quoteCurrency = payments.columns.find((c) => c.key === "currency");
  quoteCurrency.size = 10;
  const revisions = snapshot.tables.registration_revisions;
  revisions.indexes[0].columns = ["registrationId"];
  revisions.indexes.push({
    key: "legacy_index",
    type: "key",
    columns: ["ownerId"],
    orders: ["ASC"],
    status: "available",
  });

  const plan = planSchema(schema, snapshot);
  assert.ok(plan.operations.some((op) => op.action === "database.update"));
  const tableUpdate = plan.operations.find(
    (op) => op.action === "table.update" && op.tableId === "registrations",
  );
  assert.deepEqual(Object.keys(tableUpdate.changes).sort(), [
    "name",
    "permissions",
    "rowSecurity",
  ]);
  assert.ok(
    plan.operations.some(
      (op) =>
        op.action === "column.create" &&
        op.tableId === "identity_links" &&
        op.column.key === "orcidId",
    ),
  );
  assert.ok(
    plan.operations.some(
      (op) => op.action === "index.create" && op.tableId === "identity_links",
    ),
  );
  assert.ok(
    plan.operations.some(
      (op) =>
        op.action === "column.update" &&
        op.tableId === "payments" &&
        op.column.key === "amountMinor" &&
        op.changes.required === true,
    ),
  );
  assert.ok(
    plan.operations.some(
      (op) =>
        op.action === "column.update" &&
        op.column.key === "currency" &&
        op.changes.size === 3,
    ),
  );
  assert.ok(
    plan.operations.some(
      (op) =>
        op.action === "index.replace" &&
        op.tableId === "registration_revisions",
    ),
  );
  assert.ok(
    plan.conflicts.some((message) => message.includes("payments.providerRef")),
  );
  assert.ok(
    plan.warnings.some((message) =>
      message.includes("identity_links.legacyExtra"),
    ),
  );
  assert.ok(
    plan.warnings.some((message) =>
      message.includes("registration_revisions.legacy_index"),
    ),
  );
  assert.match(
    formatPlan(plan, { manifest: schema, apply: false }),
    /Resolve conflicts before applying/,
  );
});

test("executePlan creates the full schema over the TablesDB REST contract", async () => {
  const fake = fakeAppwrite({ database: null, tables: new Map() });
  const client = appwriteAdmin({
    manifest: schema,
    apiKey,
    fetcher: fake.fetcher,
  });
  const snapshot = await readRemote(client, schema);
  const plan = planSchema(schema, snapshot);
  assert.deepEqual(plan.conflicts, []);
  const result = await executePlan({
    manifest: schema,
    client,
    plan,
    poll,
  });
  assert.equal(result.operationsApplied, plan.operations.length);
  assert.equal(fake.state.tables.size, 14);
  assert.equal(fake.state.database.name, "CAMoS sandbox");
  for (const table of schema.tables) {
    const remote = fake.state.tables.get(table.$id);
    assert.equal(remote.columns.length, table.columns.length);
    assert.ok(remote.columns.every((column) => column.status === "available"));
    assert.equal(remote.indexes.length, table.indexes.length);
    assert.ok(remote.indexes.every((index) => index.status === "available"));
  }
  assert.equal(
    fake.calls.some(
      (call) =>
        call.path.endsWith("/columns/varchar") &&
        call.body.key === "contactEmail" &&
        call.body.size === 254,
    ),
    true,
  );
  const secondPlan = planSchema(schema, await readRemote(client, schema));
  assert.deepEqual(secondPlan.operations, []);
});

test("executePlan updates column drift and replaces mismatched indexes", async () => {
  const state = seedState(schema, (current) => {
    const links = current.tables.get("identity_links");
    const orcid = links.columns.find((c) => c.key === "orcidId");
    orcid.required = true;
    const reg = current.tables.get("registrations");
    const email = reg.columns.find((c) => c.key === "contactEmail");
    email.size = 200;
    reg.indexes[0].columns = ["ownerId"];
  });
  const fake = fakeAppwrite(state);
  const client = appwriteAdmin({
    manifest: schema,
    apiKey,
    fetcher: fake.fetcher,
  });
  const plan = planSchema(schema, await readRemote(client, schema));
  assert.deepEqual(plan.conflicts, []);
  assert.ok(plan.operations.some((op) => op.action === "column.update"));
  assert.ok(plan.operations.some((op) => op.action === "index.replace"));
  await executePlan({ manifest: schema, client, plan, poll });

  const link = fake.state.tables.get("identity_links");
  assert.equal(link.columns.find((c) => c.key === "orcidId").required, false);
  const reg = fake.state.tables.get("registrations");
  assert.equal(reg.columns.find((c) => c.key === "contactEmail").size, 254);
  assert.deepEqual(
    reg.indexes.find((index) => index.key === "owner_event_unique").columns,
    ["ownerId", "eventId"],
  );
  const patch = fake.calls.find((call) => call.method === "PATCH");
  assert.deepEqual(patch.body, { required: false, default: null, size: 19 });
  const indexCalls = fake.calls
    .filter((call) => call.path.includes("/indexes"))
    .map((call) => call.method);
  assert.deepEqual(indexCalls, ["DELETE", "POST"]);
});

test("CLI refuses to act without an API key or production confirmation", () => {
  const baseEnv = {
    PATH: process.env.PATH,
    APPWRITE_ENV: "sandbox",
    APPWRITE_ENDPOINT: "https://appwrite.example.test/v1",
    APPWRITE_PROJECT_ID: "project",
    APPWRITE_DATABASE_ID: "db",
  };
  const run = (args, extra = {}) =>
    spawnSync(process.execPath, ["scripts/appwrite-apply.mjs", ...args], {
      cwd: root,
      encoding: "utf8",
      env: { ...baseEnv, ...extra },
    });

  const noKey = run(["--apply"]);
  assert.equal(noKey.status, 1);
  assert.match(noKey.stderr, /APPWRITE_API_KEY/);
  assert.equal(noKey.stdout, "");

  const production = run(["--apply"], {
    APPWRITE_ENV: "production",
    APPWRITE_API_KEY: apiKey,
  });
  assert.equal(production.status, 1);
  assert.match(production.stderr, /--confirm-production/);
  assert.equal(production.stdout, "");

  const unknown = run(["--bogus"]);
  assert.equal(unknown.status, 2);
  assert.match(unknown.stderr, /Unknown option/);

  const help = run(["--help"], { APPWRITE_API_KEY: apiKey });
  assert.equal(help.status, 0);
  assert.match(help.stdout, /appwrite:apply/);
});
