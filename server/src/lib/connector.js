import { Reply } from "../models/Reply.js";
import { closeTasks } from "./replies.js";
import * as store from "./store.js";
import { Outbox } from "../models/Outbox.js";
import * as D from "./desk.js";
import { sendTasks, sendText, waReady } from "./whatsapp.js";
import { applyParsed, handleOwner, listTasks } from "./assistant/owner.js";

/**
 * The three connector actions from the spec. Used by:
 *  - the MERN Desk (through /api/bot/*, signed-in user)
 *  - the claude.ai-hosted Desk (through the MCP endpoint or /api/connector/*)
 */

export async function send_tasks({ phone, name, text, task_codes = [], kind = "other" }) {
  if (!phone) {
    const book = await store.phoneBook();
    phone = book[name];
  }
  return sendTasks({ phone, name, text, taskCodes: task_codes, kind });
}

export async function list_replies({ status = "new", limit = 50 } = {}) {
  const q = status === "all" ? {} : { status };
  const rows = await Reply.find(q).sort({ receivedAt: 1 }).limit(Math.min(200, limit)).lean();
  return {
    replies: rows.map((r) => ({
      reply_id: String(r._id),
      phone: r.phone,
      name: r.name,
      text: r.text,
      received_at: new Date(r.receivedAt).toISOString(),
      quoted_message_id: r.quotedMessageId || "",
      quoted_task_codes: r.quotedTaskCodes,
      last_sent_task_codes: r.lastSentTaskCodes,
      media: r.media,
      status: r.status,
    })),
  };
}

/**
 * acks: [{ reply_id, outcome: "closed"|"review"|"ignored", task_codes: [] }]
 * When the caller is the MERN Desk, "closed" also closes the tasks here (close_here: true).
 */
export async function ack_replies({ acks = [], close_here = false, by = "connector" }) {
  const done = [];
  for (const a of acks) {
    const r = await Reply.findById(a.reply_id);
    if (!r) continue;
    let codes = a.task_codes || [];
    if (close_here && a.outcome === "closed") codes = await closeTasks(codes, r, by);
    r.status = a.outcome;
    r.ackCodes = codes;
    r.ackedAt = new Date();
    r.ackedBy = by;
    await r.save();
    if (a.outcome !== "review") await store.remove("replies", String(r._id)).catch(() => {});
    done.push({ reply_id: a.reply_id, outcome: a.outcome, task_codes: codes });
  }
  return { ok: true, acked: done };
}

/* ---------- AI assistant: the same brain Ankit talks to on WhatsApp ---------- */

/** Natural language: "add a task for Praveen to file GST by Friday", "T95 done", "what is pending with Sachin?" */
export async function assistant({ text }) {
  if (!text) throw Object.assign(new Error("text is required"), { status: 400 });
  return handleOwner(String(text));
}

export const list_tasks = (a = {}) => listTasks(a).then((tasks) => ({ tasks }));

/** add_task({ title, next, who, kind, area, date, priority, contact, amt }) – team tasks go out on WhatsApp when AUTO_SEND is on. */
export const add_task = (a = {}) =>
  applyParsed({ tasks: [{ title: a.title, next: a.next, who: a.who || "Ankit", kind: a.kind, area: a.area, date: a.date, p: a.priority, contact: a.contact, amt: a.amt }] });

/** update_task({ code, status, date, who, next, title, priority, kind, note, hold_till, delete }) */
export const update_task = (a = {}) =>
  a.delete
    ? applyParsed({ deletes: [a.code] })
    : applyParsed({ updates: [{ code: a.code, status: a.status || null, date: a.date || null, who: a.who || null, next: a.next || null, title: a.title || null, p: a.priority || null, kind: a.kind || null, note: a.note || null, hold_till: a.hold_till || null }] });

/** add_event({ title, date, time, type, area, where, notes }) */
export const add_event = (a = {}) => applyParsed({ events: [a] });

/**
 * A message to Ankit's own WhatsApp from the business number (Desk's "Morning brief" / "Evening wrap" buttons).
 * WhatsApp lets the business number write to him only within 24 hours of his last message to it.
 */
export async function to_owner({ text }) {
  if (!text) throw Object.assign(new Error("text is required"), { status: 400 });
  if (!waReady()) return { ok: false, error: "WhatsApp is not set up on the server" };
  const owner = D.ownerPhone(await D.deskConfig());
  if (!owner) return { ok: false, error: "add your own number in People > Your own briefs" };
  try {
    const id = await sendText(owner, String(text));
    const codes = [...new Set(String(text).match(/\b[AT]\d{1,6}\b/g) || [])];
    await Outbox.create({ messageId: id, phone: owner, name: "Ankit", text: String(text).slice(0, 3000), taskCodes: codes, kind: "owner", sentAt: new Date() }).catch(() => {});
    return { ok: true };
  } catch (e) {
    const closed = e.code === 131047 || /24 hours|re-engagement/i.test(e.message);
    return { ok: false, error: closed ? "send any message to the business number first – it can write to you only within 24 hours of your last message" : e.message };
  }
}

/**
 * Ankit answers a message from "Replies to check" (Desk's Today screen → Reply).
 * Goes from the business number; inside the 24-hour window as plain text (they just wrote, so it normally is open).
 */
export async function reply_to({ reply_id, text }) {
  if (!reply_id || !String(text || "").trim()) throw Object.assign(new Error("reply_id and text are required"), { status: 400 });
  const row = await store.get("replies", String(reply_id));
  const r = row ? row.data : await Reply.findById(reply_id).lean().catch(() => null);
  if (!r || !r.phone) throw Object.assign(new Error("message not found"), { status: 404 });
  const res = await sendTasks({ phone: r.phone, name: r.name, text: String(text).trim(), taskCodes: r.codes || r.quotedTaskCodes || [], kind: "other" });
  if (row) await store.update("replies", String(reply_id), { replied: String(text).trim().slice(0, 500), repliedAt: new Date().toISOString() });
  return { ok: true, used_template: res.used_template };
}
