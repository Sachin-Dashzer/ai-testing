// The WhatsApp AI assistant on Desk's data: Ankit's commands and AI instructions change Desk's records,
// team taps / words update tasks, Ankit hears it, the schedule chases on Desk's cadence, connectors reach the same brain.
// Data store in memory, the two MongoDB models stubbed, WhatsApp and the AI faked.
import test from "node:test";
import assert from "node:assert/strict";

process.env.DESK_MEMORY_DB = "1";
process.env.NODE_ENV = "test"; // never load the real server/.env
process.env.DESK_PASSWORD = "x";
process.env.JWT_SECRET = "x".repeat(40);
process.env.AUTO_CLOSE = "true";
process.env.WA_PHONE_NUMBER_ID = "111";
process.env.WA_ACCESS_TOKEN = "tok";
process.env.OWNER_PHONE = "919999900000";
process.env.ANTHROPIC_API_KEY = "test-key"; // AI "configured"; calls go to the fake below

const OWNER = "919999900000";
const PRAVEEN = "918000000001";
const SACHIN = "918000000002";

// --- WhatsApp: record every send instead of calling Meta ---
const sent = [];
let wamid = 0;
globalThis.fetch = async (url, opts) => {
  const body = JSON.parse(opts.body);
  sent.push(body);
  return new Response(JSON.stringify({ messages: [{ id: "wamid.OUT" + ++wamid }] }), { status: 200 });
};
const lastTo = (phone) => [...sent].reverse().find((b) => b.to === phone);
const textOf = (b) => (b.type === "interactive" ? b.interactive.body.text : b.text ? b.text.body : "");

const store = await import("../src/lib/store.js");
const { Reply } = await import("../src/models/Reply.js");
const { Outbox } = await import("../src/models/Outbox.js");
const { setFakeAI } = await import("../src/lib/ai.js");
const { handleOwner } = await import("../src/lib/assistant/owner.js");
const { storeInbound, processReply } = await import("../src/lib/replies.js");
const { ownerMessage } = await import("../src/routes/whatsapp.js");
const { sendReminders } = await import("../src/lib/scheduler.js");
const conn = await import("../src/lib/connector.js");
const D = await import("../src/lib/desk.js");

// --- tiny in-memory stand-ins for the two models ---
const replies = [];
const outbox = [];
const match = (r, f) =>
  Object.entries(f).every(([k, v]) =>
    k === "$or" ? v.some((x) => match(r, x)) : v && typeof v === "object" && "$ne" in v ? JSON.stringify(r[k]) !== JSON.stringify(v.$ne) : r[k] === v
  );
const q = (rows) => {
  const api = {
    sort: (s) => {
      const [k, d] = Object.entries(s)[0];
      rows = [...rows].sort((a, b) => (a[k] > b[k] ? d : a[k] < b[k] ? -d : 0));
      return api;
    },
    limit: (n) => ((rows = rows.slice(0, n)), api),
    lean: async () => rows,
    then: (ok, no) => Promise.resolve(rows).then(ok, no),
  };
  return api;
};
const first = (rows) => {
  const inner = q(rows);
  const api = { sort: (s) => (inner.sort(s), api), lean: async () => (await inner.lean())[0] || null, then: (ok, no) => inner.lean().then((r) => r[0] || null).then(ok, no) };
  return api;
};
let n = 0;
const mk = (o) => {
  const r = { _id: "id" + ++n, status: "new", media: [], quotedTaskCodes: [], lastSentTaskCodes: [], taskCodes: [], buttons: [], createdAt: new Date(Date.now() + n), ...o };
  r.save = async () => r;
  return r;
};
Reply.exists = async (f) => replies.some((r) => match(r, f));
Reply.create = async (o) => (replies.push(mk(o)), replies.at(-1));
Reply.findOne = (f) => first(replies.filter((r) => match(r, f)));
Reply.findById = async (id) => replies.find((r) => r._id === id) || null;
Outbox.create = async (o) => (outbox.push(mk(o)), outbox.at(-1));
Outbox.findOne = (f) => first(outbox.filter((r) => match(r, f)));
Outbox.find = (f) => q(outbox.filter((r) => match(r, f)));
Outbox.findById = (id) => ({ lean: async () => outbox.find((r) => String(r._id) === String(id)) || null });

// --- AI: answer by what the prompt is for ---
let ownerAnswer = {},
  statusAnswer = {},
  chatAnswer = "";
const prompts = [];
setFakeAI(async (system, user) => {
  prompts.push({ system, user });
  if (system.includes("A team member of Ankit's")) return statusAnswer;
  if (system.includes("Facts you may use")) return { text: chatAnswer };
  return ownerAnswer;
});

// --- Desk data, as the UI stores it ---
const T = D.today();
await store.set("config", "main", { phones: { Praveen: PRAVEEN, Sachin: SACHIN }, seq: 94 });
await store.set("matters", "k95", { no: 95, title: "Sudhir – GST return Oct", next: "File GSTR-3B", with: "Praveen", area: "Sudhir", kind: "effort", status: "open", sent: true, notes: "20 Nov: added", p: "P2" });
await store.set("matters", "k12", { no: 12, title: "Call Rajnish – EPC data", with: "Ankit", area: "EPC", kind: "call", status: "open", sent: true, notes: "", p: "P1" });
// Team member has written in the last 24 h, so free-form messages and buttons are allowed
replies.push(mk({ wamid: "old1", phone: PRAVEEN, name: "Praveen", receivedAt: new Date(), status: "closed" }));
replies.push(mk({ wamid: "old2", phone: SACHIN, name: "Sachin", receivedAt: new Date(), status: "closed" }));

const task = async (no) => (await D.allTasks()).find((m) => m.no === no);
const empty = { chat: false, tasks: [], events: [], updates: [], deletes: [], replies: [], memories: [], unclear: [] };

test("commands work without AI: list, details, T12 done", async () => {
  const l = await handleOwner("list");
  assert.match(l.reply, /\*On you \(1\)\*/);
  assert.match(l.reply, /1\. A12 Call Rajnish – EPC data ⚡/);
  assert.match(l.reply, /Praveen: T95 Sudhir – GST return Oct/);
  assert.deepEqual(l.codes, ["A12"]);
  assert.match((await handleOwner("T95")).reply, /\*T95\* Sudhir – GST return Oct\n→ File GSTR-3B\nWith Praveen/);
  // "1 done" on the list he was sent
  const r = await handleOwner("1 done", { contextCodes: l.codes });
  assert.match(r.reply, /✅ \*A12\* Call Rajnish/);
  const m = await task(12);
  assert.equal(m.status, "done");
  assert.match(m.notes, new RegExp("^" + D.fmtD(T) + ": done – told on WhatsApp"));
  assert.equal(prompts.length, 0, "no AI call for fixed commands");
  assert.match((await handleOwner("A12 reopen")).reply, /reopened/);
});

test("AI: a task for Praveen is added the Desk way and sent to him with Done / Working / Remark", async () => {
  ownerAnswer = { ...empty, tasks: [{ who: "praveen", kind: "effort", title: "Areeb – GST registration", next: "File GST registration for Areeb with the rent deed and PAN", area: "Other clients", contact: "Areeb", date: D.addD(T, 2), p: "P1", match: "" }] };
  const r = await handleOwner("Praveen ko bolo Areeb ka GST registration file kare, rent deed aur PAN ke saath, parso tak, urgent");
  const m = (await D.allTasks()).find((x) => x.title === "Areeb – GST registration");
  assert.ok(m, "task created");
  assert.equal(m.no, 96, "numbered after config seq / highest number");
  assert.equal(m.with, "Praveen");
  assert.equal(m.p, "P1");
  assert.equal(m.sent, true, "sent by the bot");
  assert.equal(m.sentAt, T);
  assert.match(m.notes, /sent to Praveen on WhatsApp \(via bot\)\n.*added via WhatsApp/);
  assert.equal((await store.get("config", "main")).data.seq, 96);
  const msg = lastTo(PRAVEEN);
  assert.equal(msg.type, "interactive");
  assert.match(textOf(msg), /^Hi Praveen Ji, hope you're doing well\.\n\nCould you please file GST registration for Areeb with the rent deed and PAN, by .* \(a bit urgent\)\? \[T96\]/);
  assert.deepEqual(msg.interactive.action.buttons.map((b) => b.reply.id), ["st:T96:done", "st:T96:working", "st:T96:remark"]);
  assert.match(r.reply, /Done, Ankit\.\n➕ \*T96\* Areeb – GST registration · Praveen · Other clients .* – sent ✅/);
  assert.deepEqual(outbox.at(-1).taskCodes, ["T96"]);
});

test("AI: updates, a hand-over, a calendar item and a memory in one message", async () => {
  ownerAnswer = {
    ...empty,
    updates: [
      { code: "T95", status: null, date: D.addD(T, 3), who: null, next: null, title: null, p: "P1", note: "client sent the purchase register" },
      { code: "A12", status: null, who: "Sachin", next: "Call Rajnish and get the EPC data in Excel" },
    ],
    events: [{ title: "Imran – CAT hearing", date: D.addD(T, 5), time: "11:00", type: "Hearing", area: "Litigation", where: "CAT Delhi", notes: "" }],
    memories: ["Does not take calls after 9 PM"],
  };
  const r = await handleOwner("T95 ki date 3 din baad, urgent, client ne purchase register bhej diya. A12 Sachin karega. Imran ki hearing 5 din baad 11 baje CAT Delhi. Remember I don't take calls after 9");
  const t95 = await task(95);
  assert.equal(t95.date, D.addD(T, 3));
  assert.equal(t95.p, "P1");
  assert.match(t95.notes, /new date .*; client sent the purchase register/);
  const a12 = await task(12);
  assert.equal(a12.with, "Sachin");
  assert.equal(a12.sent, true, "handed-over task went to Sachin");
  assert.match(textOf(lastTo(SACHIN)), /Call Rajnish and get the EPC data in Excel.*\[T12\]/s);
  const ev = (await D.allEvents()).find((e) => e.title === "Imran – CAT hearing");
  assert.equal(ev.time, "11:00");
  assert.equal(ev.type, "Hearing");
  assert.match(r.reply, /📅 .* 11:00 – Imran – CAT hearing \(Hearing\)/);
  assert.match(r.reply, /🧠 Noted: Does not take calls after 9 PM/);
  // remembered facts ride in the next prompt
  ownerAnswer = { ...empty, chat: true };
  chatAnswer = "You have one task on you.";
  await handleOwner("kya pending hai?");
  assert.ok(prompts.some((p) => p.system.includes("Does not take calls after 9 PM")));
});

test("conversation is answered from Desk's data; delete asks first; unclear is followed up", async () => {
  ownerAnswer = { ...empty, chat: true };
  chatAnswer = "*On you*\n• nothing urgent.";
  assert.equal((await handleOwner("good morning")).reply, "*On you*\n• nothing urgent.");
  assert.match(prompts.at(-1).system, /With team: .*T95 Sudhir – GST return Oct/);

  const ask = await handleOwner("T95 delete");
  assert.match(ask.reply, /Delete this\?\n🗑 \*T95\*/);
  assert.ok(await task(95), "not deleted yet");
  assert.match((await handleOwner("yes")).reply, /deleted/);
  assert.equal(await task(95), undefined);

  ownerAnswer = { ...empty, unclear: ["send the notice reply"] };
  assert.match((await handleOwner("send the notice reply")).reply, /who is it for, or when\?/);
  ownerAnswer = { ...empty, tasks: [{ who: "Ankit", kind: "effort", title: "Notice reply – send", next: "Send the notice reply", area: "Litigation", contact: "", date: "", p: "P2", match: "" }] };
  await handleOwner("mere liye");
  assert.match(prompts.at(-1).user, /^EARLIER \(not understood\): send the notice reply\nNOW: mere liye/);
});

test("team: a Done tap closes the task and Ankit hears it at once", async () => {
  const r = await storeInbound({ id: "in1", from: PRAVEEN, type: "interactive", interactive: { type: "button_reply", button_reply: { id: "st:T96:done", title: "✅ Done" } } });
  const out = await processReply(r);
  assert.deepEqual(out, { outcome: "closed", codes: ["T96"] });
  assert.equal((await task(96)).status, "done");
  assert.match(textOf(lastTo(OWNER)), /\*Praveen\*: ✅ Done – T96 Areeb – GST registration/);
});

test("team: words the rules cannot place are read by AI – working / stuck notes land on the task", async () => {
  const t = await D.addTask({ title: "HoldPoint – boom barrier quote", next: "Get the boom barrier quote from Galaxy", with: "Sachin", area: "HoldPoint" });
  outbox.push(mk({ messageId: "wamid.S1", phone: SACHIN, taskCodes: ["T12", "T" + t.no] }));
  statusAnswer = { updates: [{ code: "T12", status: "working", stuck_on: null, note: "will share by tomorrow" }, { code: "T" + t.no, status: "stuck", stuck_on: "ankit", note: "needs approval of the rate" }], other: null };
  const out = await processReply(await storeInbound({ id: "in2", from: SACHIN, type: "text", text: { body: "Rajnish wala kal tak, quote ke liye sir ka approval chahiye" } }));
  assert.equal(out.outcome, "noted");
  assert.match((await task(12)).notes, /Sachin: working – will share by tomorrow \(WhatsApp\)/);
  assert.match((await task(t.no)).notes, /Sachin: stuck, waiting on Ankit – needs approval of the rate/);
  assert.match(textOf(lastTo(OWNER)), /⏳ Working – T12[\s\S]*🚧 Stuck, waiting on Ankit/);
  assert.equal((await store.list("replies")).length, 0, "nothing left for Replies to check");
});

test("team: Remark tap takes the next message as a remark for Ankit", async () => {
  await processReply(await storeInbound({ id: "in3", from: SACHIN, type: "interactive", interactive: { button_reply: { id: "st:T12:remark", title: "✍️ Remark" } } }));
  assert.match(textOf(lastTo(SACHIN)), /Please type your remark on T12/);
  const out = await processReply(await storeInbound({ id: "in4", from: SACHIN, type: "text", text: { body: "Rajnish is travelling till Monday" } }));
  assert.deepEqual(out, { outcome: "noted", codes: ["T12"] });
  assert.match((await task(12)).notes, /remark from Sachin: Rajnish is travelling till Monday/);
  assert.match(textOf(lastTo(OWNER)), /remark on T12/);
});

test("schedule: reminders follow Desk's cadence and are recorded like Desk's Remind button", async () => {
  const t = await D.addTask({ title: "Ryan – TDS return Q2", next: "File the Q2 TDS return", with: "Praveen", area: "Ryan", date: D.addD(T, -1) });
  await D.patchTask(t, { sent: true, sentAt: D.addD(T, -3), updated: D.addD(T, -3) + "T10:00:00.000Z" });
  await store.update("matters", t.id, { notes: "earlier: sent", updated: D.addD(T, -3) + "T10:00:00.000Z" });
  const done = await sendReminders();
  assert.deepEqual(done, ["Praveen (1)"]);
  // a reminder carries Done / Working / Remark, exactly like the message that first gave him the task
  assert.equal(lastTo(PRAVEEN).type, "interactive", "the reminder went out as plain text, with nothing to tap");
  assert.deepEqual(lastTo(PRAVEEN).interactive.action.buttons.map((b) => b.reply.id), [`st:T${t.no}:done`, `st:T${t.no}:working`, `st:T${t.no}:remark`]);
  assert.match(textOf(lastTo(PRAVEEN)), /Just wanted to check how this is going:\n\n1\. File the Q2 TDS return – was due .* \[T\d+\]/);
  const m = (await D.allTasks()).find((x) => x.id === t.id);
  assert.equal(m.rem, 1);
  assert.equal(m.remAt, T);
  const c = (await store.get("config", "main")).data;
  assert.equal(c.reminded.Praveen, T);
  assert.deepEqual(c.remlog.Praveen, [T]);
  assert.deepEqual(await sendReminders(), [], "not again the same day");
});

test("connectors and MCP reach the same brain", async () => {
  const a = await conn.add_task({ title: "Firm – renew DSC", who: "Ankit", kind: "effort", area: "Firm", priority: "P1" });
  assert.match(a.lines[0], /➕ \*A\d+\* Firm – renew DSC · yours/);
  const code = a.lines[0].match(/\*(A\d+)\*/)[1];
  const u = await conn.update_task({ code, status: "done" });
  assert.match(u.lines[0], /closed ✅/);
  const { tasks } = await conn.list_tasks({ status: "open", who: "Sachin" });
  assert.ok(tasks.every((x) => x.who === "Sachin") && tasks.length >= 1);
  const said = await conn.assistant({ text: "help" });
  assert.match(said.reply, /Ankit's desk assistant/);
});

// What Desk's own screens now use: the Add form posts here, so a task handed to someone
// carries its code and leaves on WhatsApp without a second tap in People.
test("a task assigned on a Desk screen gets its code and goes out at once", async () => {
  const r = await conn.add_task({ title: "Share the Ryan MIS pack", who: "Praveen", kind: "effort", area: "Ryan" });
  const line = r.lines.join("\n");
  const code = (line.match(/\*(T\d+)\*/) || [])[1];
  assert.ok(code, "no task code in " + line);
  assert.match(line, /sent ✅/);
  const m = (await D.allTasks()).find((x) => x.title === "Share the Ryan MIS pack");
  assert.ok(m.no > 0, "task has no number – a reply could not name it");
  assert.equal(m.sent, true, "still waiting to be sent from People");
  assert.ok(textOf(lastTo(PRAVEEN)).includes("[" + code + "]"), "the code is not in the message he gets");
});

test("acknowledgements get no answer and never reach the AI", async () => {
  const before = prompts.length;
  for (const t of ["Ok sure", "ok", "thanks", "Thank you!", "👍", "theek hai", "noted"]) {
    assert.equal((await handleOwner(t)).reply, "", `answered “${t}”`);
  }
  assert.equal(prompts.length, before, "an acknowledgement reached the AI");
});

test("a late message: chat is dropped, a real instruction is still carried out", async () => {
  ownerAnswer = { ...empty, chat: true };
  chatAnswer = "Good evening, Ankit.";
  assert.equal((await handleOwner("Hii", { stale: true })).reply, "", "answered a stale greeting");

  ownerAnswer = { ...empty, tasks: [{ who: "Ankit", kind: "call", title: "Call the bank", next: "", area: "Money", contact: "", date: "", p: "P2", match: "" }] };
  const r = await handleOwner("call the bank", { stale: true });
  assert.match(r.reply, /Call the bank/, "a late instruction lost its answer");
  assert.ok((await D.allTasks()).some((x) => x.title === "Call the bank"), "a late instruction was not carried out");
});

test("the same Meta delivery three times over answers once", async () => {
  const before = sent.length;
  const msg = { id: "wamid.DUP1", from: OWNER, type: "text", text: { body: "help" }, timestamp: String(Math.floor(Date.now() / 1000)) };
  await Promise.all([ownerMessage(msg, OWNER), ownerMessage(msg, OWNER), ownerMessage(msg, OWNER)]);
  const answers = sent.slice(before).filter((b) => b.to === OWNER);
  assert.equal(answers.length, 1, "a duplicate delivery was answered again");
  assert.match(textOf(answers[0]), /desk assistant/);
});

test("Morning brief / Evening wrap buttons: sent to Ankit's own WhatsApp; 24-hour rule explained", async () => {
  const n = sent.length;
  const r = await conn.to_owner({ text: "Good morning, Ankit – A12 Call Rajnish" });
  assert.equal(r.ok, true);
  assert.equal(sent.slice(n).filter((b) => b.to === OWNER).length, 1);
  const keep = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify({ error: { message: "Re-engagement message", code: 131047 } }), { status: 400 });
  const r2 = await conn.to_owner({ text: "Evening wrap" });
  globalThis.fetch = keep;
  assert.equal(r2.ok, false);
  assert.match(r2.error, /24 hours/);
});

test("closed 24-hour window: task_update template with just the name; tapping View tasks releases the list quietly", async () => {
  const { cfg } = await import("../src/config.js");
  const { sendTasks } = await import("../src/lib/whatsapp.js");
  Object.assign(cfg.wa, { templateName: "task_update", templateLang: "en", templateParams: ["name"] });
  const GURSIMER = "918000000003";
  const r = await sendTasks({ phone: GURSIMER, name: "Gursimer", text: "Hi Gursimer Ji,\n\n1. File the TDS return [T120]", taskCodes: ["T120"], kind: "new" });
  assert.equal(r.used_template, true);
  const tpl = lastTo(GURSIMER);
  assert.equal(tpl.type, "template");
  assert.equal(tpl.template.name, "task_update");
  assert.deepEqual(tpl.template.components[0].parameters, [{ type: "text", text: "Gursimer" }]);
  const nOwner = sent.filter((b) => b.to === OWNER).length;
  const out = await processReply(await storeInbound({ id: "in-vt1", from: GURSIMER, type: "button", button: { text: "View tasks", payload: "View tasks" } }));
  assert.equal(out.outcome, "ignored");
  assert.match(textOf(lastTo(GURSIMER)), /File the TDS return \[T120\]/, "full list released");
  assert.equal(sent.filter((b) => b.to === OWNER).length, nOwner, "Ankit not pinged for the tap");
  assert.ok(!(await store.list("replies")).some((x) => x.data.phone === GURSIMER), "not in Replies to check");
});


/* ======================= Dec 2026 features ======================= */
const alertsOf = async () => (await store.list("alerts")).map((r) => r.data);

test("1 · in-app notifications: team updates land in the alerts collection Desk shows under the bell", async () => {
  const before = (await alertsOf()).length;
  const t = await D.addTask({ title: "Bell – check", next: "Do the bell check", with: "Praveen", area: "Firm" });
  await processReply(await storeInbound({ id: "al1", from: PRAVEEN, type: "interactive", interactive: { button_reply: { id: `st:T${t.no}:done`, title: "Done" } } }));
  const a = (await alertsOf()).slice(before);
  assert.ok(a.some((x) => x.kind === "done" && x.who === "Praveen" && x.codes.includes("T" + t.no) && x.read === false), JSON.stringify(a));
});

test("2 · several tasks in one message get All Done / Partially Done / Not Done", async () => {
  const mk3 = async (tag) => {
    const xs = [];
    for (const n of [1, 2, 3]) xs.push(await D.addTask({ title: `${tag} ${n}`, next: `Do ${tag} ${n}`, with: "Praveen", area: "Firm" }));
    return xs;
  };
  const { sendTasks } = await import("../src/lib/whatsapp.js");
  const send = async (xs) => {
    const codes = xs.map((m) => "T" + m.no);
    await sendTasks({ phone: PRAVEEN, name: "Praveen", text: "Hi Praveen Ji,\n\n" + xs.map((m, i) => `${i + 1}. ${m.next} [T${m.no}]`).join("\n"), taskCodes: codes, kind: "new" });
    const b = lastTo(PRAVEEN);
    assert.equal(b.type, "interactive", "buttons under the list");
    const ids = b.interactive.action.buttons.map((x) => x.reply.id);
    assert.deepEqual(b.interactive.action.buttons.map((x) => x.reply.title), ["All Done", "Partially Done", "Not Done"]);
    return ids;
  };
  // All Done
  let xs = await mk3("Bulk-all");
  let ids = await send(xs);
  await processReply(await storeInbound({ id: "bk1", from: PRAVEEN, type: "interactive", interactive: { button_reply: { id: ids[0], title: "All Done" } } }));
  for (const m of xs) assert.equal((await task(m.no)).status, "done");
  // Partially Done → "1 and 3"
  xs = await mk3("Bulk-part");
  ids = await send(xs);
  await processReply(await storeInbound({ id: "bk2", from: PRAVEEN, type: "interactive", interactive: { button_reply: { id: ids[1], title: "Partially Done" } } }));
  assert.match(textOf(lastTo(PRAVEEN)), /Which ones are done\?[\s\S]*1\. Bulk-part 1/);
  await processReply(await storeInbound({ id: "bk3", from: PRAVEEN, type: "text", text: { body: "1 and 3" } }));
  assert.deepEqual([await task(xs[0].no), await task(xs[1].no), await task(xs[2].no)].map((m) => m.status), ["done", "open", "done"]);
  assert.match((await task(xs[1].no)).notes, /not done yet/);
  assert.ok((await alertsOf()).some((a) => a.title === "Praveen – 2 of 3 done"));
  // Not Done → reason
  xs = await mk3("Bulk-none");
  ids = await send(xs);
  await processReply(await storeInbound({ id: "bk4", from: PRAVEEN, type: "interactive", interactive: { button_reply: { id: ids[2], title: "Not Done" } } }));
  assert.match(textOf(lastTo(PRAVEEN)), /What is holding them up/);
  await processReply(await storeInbound({ id: "bk5", from: PRAVEEN, type: "text", text: { body: "Waiting for client data, by Monday" } }));
  for (const m of xs) {
    const t = await task(m.no);
    assert.equal(t.status, "open");
    assert.match(t.notes, /Praveen: Waiting for client data, by Monday/);
  }
});

test("3 · the assistant edits and deletes calendar items, and shows tasks by code", async () => {
  const ev = await D.addEvent({ title: "Bank meeting", date: D.addD(T, 2), time: "11:00", type: "Meeting" });
  ownerAnswer = { ...empty, event_updates: [{ id: ev.id, date: D.addD(T, 3), time: "15:00" }] };
  assert.match((await handleOwner("bank meeting ko parso ke baad 3 baje kar do")).reply, /📅 Updated: .* 15:00 – Bank meeting/);
  const e2 = (await D.allEvents()).find((x) => x.id === ev.id);
  assert.deepEqual([e2.date, e2.time], [D.addD(T, 3), "15:00"]);
  ownerAnswer = { ...empty, event_deletes: [ev.id] };
  assert.match((await handleOwner("bank meeting cancel")).reply, /Delete this\?[\s\S]*Bank meeting/);
  assert.match((await handleOwner("yes")).reply, /deleted from the calendar/);
  assert.equal((await D.allEvents()).some((x) => x.id === ev.id), false);
  const any = (await D.allTasks()).find((m) => m.no && m.status === "open");
  ownerAnswer = { ...empty, reads: ["T" + any.no] };
  assert.match((await handleOwner(`T${any.no} ka status batao`)).reply, new RegExp(`\\*T${any.no}\\* ${any.title.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`));
});

test("4 · conversation history reaches the AI; “clear chat” wipes it", async () => {
  ownerAnswer = { ...empty, chat: true };
  chatAnswer = "Noted the context.";
  await handleOwner("Rajnish ka data aa gaya kya?");
  await handleOwner("aur Lalit ji ka?");
  const last = prompts.at(-1).system;
  assert.match(last, /Ankit \(.*\): Rajnish ka data aa gaya kya\?/, "earlier message in the prompt");
  assert.match(last, /You \(.*\): Noted the context\./, "earlier answer in the prompt");
  assert.match((await handleOwner("clear chat")).reply, /cleared our chat history/);
  ownerAnswer = { ...empty, chat: true };
  await handleOwner("kuch naya?");
  assert.match(prompts.at(-1).system, /\(no earlier messages\)/);
});

test("5 · a task for someone not in the team: asks for the number, adds them, sends the task", async () => {
  ownerAnswer = { ...empty, tasks: [{ who: "Rahul", phone: "", kind: "effort", title: "Neha Ent – GST reconciliation", next: "Reconcile GSTR-2B for Neha Enterprises for November", area: "Neha Enterprises", contact: "", date: "", p: "P2", match: "" }] };
  const ask = await handleOwner("Rahul ko Neha Enterprises ka November GST reconciliation de do");
  assert.match(ask.reply, /Who is \*Rahul\*\? They are not in your team yet/);
  assert.equal((await D.allTasks()).some((m) => m.title === "Neha Ent – GST reconciliation"), false, "not created before the number");
  const n = sent.length;
  const r = await handleOwner("98765 43210");
  assert.match(r.reply, /👤 Added \*Rahul\* \(\+919876543210\) to your team/);
  const c = (await store.get("config", "main")).data;
  assert.ok(c.people.includes("Rahul"));
  assert.equal(c.phones.Rahul, "919876543210");
  const m = (await D.allTasks()).find((x) => x.title === "Neha Ent – GST reconciliation");
  assert.equal(m.with, "Rahul");
  assert.ok(sent.slice(n).some((b) => b.to === "919876543210"), "task sent to Rahul");
  // number given in the same message: added at once
  ownerAnswer = { ...empty, tasks: [{ who: "Rohit Verma", phone: "9811122233", kind: "call", title: "Rohit – vendor KYC", next: "Collect vendor KYC forms", area: "Firm", contact: "", date: "", p: "P2", match: "" }] };
  assert.match((await handleOwner("Rohit Verma 9811122233 ko vendor KYC collect karne ko bolo")).reply, /Added \*Rohit Verma\* \(\+919811122233\)/);
  // "me" keeps it with Ankit
  ownerAnswer = { ...empty, tasks: [{ who: "Kabir", phone: "", kind: "call", title: "Kabir – intro call", next: "Call Kabir", area: "Firm", contact: "", date: "", p: "P2", match: "" }] };
  await handleOwner("Kabir ko intro call ka task de do");
  assert.match((await handleOwner("me")).reply, /kept with you/);
  assert.equal((await D.allTasks()).find((x) => x.title === "Kabir – intro call").with, "Ankit");
});

test("6 · Reply from Desk's Replies to check goes to that person from the business number", async () => {
  await store.set("replies", "rp-x1", { name: "Sachin", phone: SACHIN, text: "Need the login for the portal", at: new Date().toISOString(), codes: [], status: "review" });
  const r = await conn.reply_to({ reply_id: "rp-x1", text: "Sent on email, please check." });
  assert.equal(r.ok, true);
  assert.equal(textOf(lastTo(SACHIN)), "Sent on email, please check.");
  assert.equal((await store.get("replies", "rp-x1")).data.replied, "Sent on email, please check.");
});

test("7 · A money command lands in Money with its amount, not in the fallback area", async () => {
  // Model names the area: stored as given, amount carried through
  ownerAnswer = { ...empty, tasks: [{ who: "Ankit", phone: "", kind: "call", title: "Recover Explore – audit fee", next: "Call Explore for the pending audit fee", area: "Money", contact: "Explore", date: "", p: "P2", amt: 40000, match: "" }] };
  await handleOwner("Explore se 40,000 rupees audit fee recover karna hai");
  const rec = (await D.allTasks()).find((x) => x.title === "Recover Explore – audit fee");
  assert.equal(rec.area, "Money", "money task is filed under Money");
  assert.equal(rec.amt, 40000, "amount stored, so Money shows the figure");

  // Model gives no usable area but there is a rupee figure: Money, never the fallback ("Personal")
  ownerAnswer = { ...empty, tasks: [{ who: "Ankit", phone: "", kind: "effort", title: "Pay Himanshu – site advance", next: "Transfer the site advance to Himanshu", area: "", contact: "Himanshu", date: "", p: "P2", amt: 25000, match: "" }] };
  await handleOwner("Himanshu ko 25k site advance pay karna hai");
  const pay = (await D.allTasks()).find((x) => x.title === "Pay Himanshu – site advance");
  assert.equal(pay.area, "Money");
  assert.equal(pay.amt, 25000);

  // No figure and no area: unchanged behaviour, the fallback area
  ownerAnswer = { ...empty, tasks: [{ who: "Ankit", phone: "", kind: "effort", title: "Renew office insurance", next: "Renew the office insurance", area: "", contact: "", date: "", p: "P2", match: "" }] };
  await handleOwner("office insurance renew karna hai");
  const other = (await D.allTasks()).find((x) => x.title === "Renew office insurance");
  assert.equal(other.area, "Personal");
  assert.equal(other.amt, 0);
});
