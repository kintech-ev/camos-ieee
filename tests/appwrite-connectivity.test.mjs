import test from "node:test";
import assert from "node:assert/strict";
import { client, pingAppwrite } from "../scripts/appwrite-client.mjs";

test("the configured client sends one ping to the selected project", async (t) => {
  const fetch = t.mock.method(globalThis, "fetch", async () =>
    Response.json({}),
  );
  t.mock.method(console, "info", () => {});

  await pingAppwrite();

  assert.equal(fetch.mock.callCount(), 1);
  const [url, options] = fetch.mock.calls[0].arguments;
  assert.equal(url.toString(), "https://nyc.cloud.appwrite.io/v1/ping");
  assert.equal(options.headers["X-Appwrite-Project"], "6b2675b55457aa92d386");
  assert.match(console.info.mock.calls[0].arguments[0], /Appwrite.*success/i);
  assert.equal(client.config.project, "6b2675b55457aa92d386");
});

test("a failed ping reports the error without rejecting startup", async (t) => {
  t.mock.method(globalThis, "fetch", async () => {
    throw new Error("network unavailable");
  });
  const warning = t.mock.method(console, "warn", () => {});

  await assert.doesNotReject(pingAppwrite());

  assert.equal(warning.mock.callCount(), 1);
  assert.match(warning.mock.calls[0].arguments[0], /Appwrite.*failed/i);
  assert.match(
    warning.mock.calls[0].arguments[1].message,
    /network unavailable/,
  );
});
