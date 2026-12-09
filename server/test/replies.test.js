// Reply flow with the data store in memory and the two MongoDB models stubbed: webhook message → stored → tasks closed / sent to review.
import test from "node:test";
import assert from "node:assert/strict";

process.env.DESK_MEMORY_DB = "1";
process.env.DESK_PASSWORD = "x";
process.env.JWT_SECRET = "x".repeat(40);
process.env.AUTO_CLOSE = "true";
process.env.NODE_ENV = "test";
// Nothing in this test may reach WhatsApp or an AI service, whatever is installed on this machine
for (const k of ["WA_ACCESS_TOKEN", "WA_PHONE_NUMBER_ID", "OWNER_PHONE", "ANTHROPIC_API_KEY", "OPENAI_API_KEY"]) delete process.env[k];
globalThis.fetch = async (url) => {
  throw new Error("test tried to call " + url);
};

const store = await import("../src/lib/store.js");
const { Reply } = await import("../src/models/Reply.js");
const { Outbox } = await import("../src/models/Outbox.js");
const { storeInbound, processReply } = await import("../src/lib/replies.js");

// --- tiny in-memory stand-ins for the two models ---
const replies = [];
const outbox = [
  { messageId: "wamid.LIST1", phone: "918766336592", taskCodes: ["T100", "T101", "T102", "T103"], createdAt: new Date(1) },
  { messageId: "wamid.LIST2", phone: "918766336592", taskCodes: ["T107"], createdAt: new Date(2) },
];
const q = (v) => ({ sort: () => ({ lean: async () => v, limit: () => ({ lean: async () => v }) }), lean: async () => v });
Reply.exists = async ({ wamid }) => replies.some((r) => r.wamid === wamid);
Reply.create = async (o) => { const r = { ...o, _id: "r" + (replies.length + 1), status: "new", save: async () => {} }; replies.push(r); return r; };
Reply.findOne = () => q(null);
Outbox.findOne = (f) => {
  if (f.$or) return q(outbox.find((o) => o.messageId === f.$or[0].messageId) || null);
  return q([...outbox].filter((o) => o.phone === f.phone).sort((a, b) => b.createdAt - a.createdAt)[0] || null);
};
Outbox.find = () => ({ sort: async () => [] });

await store.set("config", "main", { phones: { Shalu: "918766336592" }, people: ["Shalu"] });
for (const [no, title] of [[100, "Collaboration clinic data"], [101, "Incentive data"], [102, "Patient journey data"], [103, "Month-wise P&L"], [107, "Needle consignment order"]])
  await store.set("matters", "k" + no, { no, title, with: "Shalu", status: "open", notes: "25 Nov: added" });

const msg = (id, text, ctx) => ({ id, from: "918766336592", type: "text", text: { body: text }, timestamp: "1795750000", ...(ctx ? { context: { id: ctx } } : {}) });

test("swipe-reply '1 and 3 done' on the 4-task list closes T100 and T102", async () => {
  const r = await storeInbound(msg("w1", "1 and 3 done sir", "wamid.LIST1"));
  assert.equal(r.name, "Shalu");
  const out = await processReply(r);
  assert.deepEqual(out, { outcome: "closed", codes: ["T100", "T102"] });
  const t = await store.get("matters", "k100");
  assert.equal(t.data.status, "done");
  assert.match(t.data.notes, /done – confirmed by Shalu on WhatsApp \(“1 and 3 done sir”\)/);
});

test("plain 'done' without quoting applies to the latest message (one task)", async () => {
  const out = await processReply(await storeInbound(msg("w2", "done")));
  assert.deepEqual(out, { outcome: "closed", codes: ["T107"] });
});

test("unclear reply goes to Replies to check with candidates", async () => {
  const out = await processReply(await storeInbound(msg("w3", "will send P&L tomorrow", "wamid.LIST1")));
  assert.equal(out.outcome, "review");
  const rp = await store.list("replies");
  assert.equal(rp.length, 1);
  assert.deepEqual(rp[0].data.codes, ["T101", "T103"]);
});

test("Partially Done: numbers close those tasks, then one remark lands on the rest", async () => {
  const bulk = { id: "w4", from: "918766336592", type: "interactive", interactive: { button_reply: { id: "bk:LIST1ID:part", title: "Partially Done" } }, timestamp: "1795750000" };
  for (const [no, title] of [[110, "GST filing"], [111, "Vendor agreement"]]) await store.set("matters", "k" + no, { no, title, with: "Shalu", status: "open", notes: "" });
  Outbox.findById = () => ({ lean: () => ({ catch: async () => ({ _id: "LIST1ID", taskCodes: ["T101", "T110", "T111"] }) }) });
  assert.deepEqual((await processReply(await storeInbound(bulk))).outcome, "noted");

  const which = await processReply(await storeInbound(msg("w5", "1 done")));
  assert.deepEqual(which, { outcome: "closed", codes: ["T101"] });

  const remark = await processReply(await storeInbound(msg("w6", "client has not shared the figures, by Friday")));
  assert.deepEqual(remark, { outcome: "noted", codes: ["T110", "T111"] });
  for (const k of ["k110", "k111"]) assert.match((await store.get("matters", k)).data.notes, /client has not shared the figures, by Friday/);
  assert.equal((await store.get("matters", "k110")).data.status, "open");
});

test("same webhook delivered twice is stored once", async () => {
  assert.equal(await storeInbound(msg("w1", "1 and 3 done sir", "wamid.LIST1")), null);
});
