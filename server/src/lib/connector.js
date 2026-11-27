import { Reply } from "../models/Reply.js";
import { closeTasks } from "./replies.js";
import * as store from "./store.js";
import { sendTasks } from "./whatsapp.js";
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

/** add_task({ title, next, who, kind, area, date, priority, contact }) – team tasks go out on WhatsApp when AUTO_SEND is on. */
export const add_task = (a = {}) =>
  applyParsed({ tasks: [{ title: a.title, next: a.next, who: a.who || "Ankit", kind: a.kind, area: a.area, date: a.date, p: a.priority, contact: a.contact }] });

/** update_task({ code, status, date, who, next, title, priority, kind, note, hold_till, delete }) */
export const update_task = (a = {}) =>
  a.delete
    ? applyParsed({ deletes: [a.code] })
    : applyParsed({ updates: [{ code: a.code, status: a.status || null, date: a.date || null, who: a.who || null, next: a.next || null, title: a.title || null, p: a.priority || null, kind: a.kind || null, note: a.note || null, hold_till: a.hold_till || null }] });

/** add_event({ title, date, time, type, area, where, notes }) */
export const add_event = (a = {}) => applyParsed({ events: [a] });
