// Smoke tests that need no database: login, auth guards, webhook handshake and signature, MCP tool list.
import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";

process.env.NODE_ENV = "test";
process.env.DESK_PASSWORD = "test-password";
process.env.JWT_SECRET = "x".repeat(40);
process.env.WA_VERIFY_TOKEN = "verify-me";
process.env.WA_APP_SECRET = "app-secret";
process.env.CONNECTOR_TOKEN = "c".repeat(40);

const { createApp } = await import("../src/app.js");
const app = createApp();
const srv = app.listen(0);
const base = `http://127.0.0.1:${srv.address().port}`;
test.after(() => srv.close());

test("health", async () => assert.equal((await fetch(base + "/health")).status, 200));

test("login", async () => {
  const bad = await fetch(base + "/api/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ password: "nope" }) });
  assert.equal(bad.status, 401);
  const ok = await fetch(base + "/api/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ password: "test-password" }) });
  assert.equal(ok.status, 200);
  assert.ok((await ok.json()).token);
});

test("data needs login", async () => assert.equal((await fetch(base + "/api/data/matters")).status, 401));
test("connector needs token", async () => assert.equal((await fetch(base + "/api/connector/list_replies")).status, 401));
test("unknown MCP path is hidden", async () => assert.equal((await fetch(base + "/mcp/wrong", { method: "POST" })).status, 404));

test("webhook handshake", async () => {
  const ok = await fetch(base + "/whatsapp/webhook?hub.mode=subscribe&hub.verify_token=verify-me&hub.challenge=42");
  assert.equal(await ok.text(), "42");
  const bad = await fetch(base + "/whatsapp/webhook?hub.mode=subscribe&hub.verify_token=no&hub.challenge=42");
  assert.equal(bad.status, 403);
});

test("webhook rejects bad signature, accepts good one", async () => {
  const body = JSON.stringify({ entry: [] });
  const bad = await fetch(base + "/whatsapp/webhook", { method: "POST", headers: { "content-type": "application/json", "x-hub-signature-256": "sha256=00" }, body });
  assert.equal(bad.status, 401);
  const sig = "sha256=" + crypto.createHmac("sha256", "app-secret").update(body).digest("hex");
  const good = await fetch(base + "/whatsapp/webhook", { method: "POST", headers: { "content-type": "application/json", "x-hub-signature-256": sig }, body });
  assert.equal(good.status, 200);
});

test("MCP lists the bot tools and the Desk assistant tools", async () => {
  const h = { "content-type": "application/json", accept: "application/json, text/event-stream" };
  const url = base + "/mcp/" + "c".repeat(40);
  const init = await fetch(url, { method: "POST", headers: h, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "t", version: "1" } } }) });
  assert.equal(init.status, 200);
  const r = await fetch(url, { method: "POST", headers: h, body: JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/list", params: {} }) });
  const txt = await r.text();
  const json = JSON.parse(txt.startsWith("{") ? txt : txt.split("\n").find((l) => l.startsWith("data:")).slice(5));
  assert.deepEqual(json.result.tools.map((t) => t.name).sort(), ["ack_replies", "add_event", "add_task", "ask_desk", "list_replies", "list_tasks", "send_tasks", "update_task"]);
});
