import crypto from "node:crypto";
import { cfg } from "../config.js";
import { Outbox } from "../models/Outbox.js";
import { Reply } from "../models/Reply.js";

export const waReady = () => Boolean(cfg.wa.token && cfg.wa.phoneNumberId);
const digits = (p) => String(p || "").replace(/\D/g, "");

async function graph(body) {
  const url = `https://graph.facebook.com/${cfg.wa.graph}/${cfg.wa.phoneNumberId}/messages`;
  const r = await fetch(url, {
    method: "POST",
    headers: { Authorization: `Bearer ${cfg.wa.token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ messaging_product: "whatsapp", ...body }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) {
    const msg = (j.error && (j.error.error_user_msg || j.error.message)) || `WhatsApp error ${r.status}`;
    const e = new Error(msg);
    e.code = j.error && j.error.code;
    throw e;
  }
  return j.messages && j.messages[0] && j.messages[0].id;
}

export const sendText = async (phone, text) => {
  // WhatsApp caps a text at 4096 characters; long briefs go in parts, the last part's id is returned
  let id;
  for (let i = 0; i < text.length || i === 0; i += 4000) id = await graph({ to: digits(phone), type: "text", text: { body: text.slice(i, i + 4000), preview_url: false } });
  return id;
};

/** Up to three tappable reply buttons under a message (only inside the 24-hour window). Body max 1024 characters. */
export const sendButtons = (phone, body, buttons) =>
  graph({
    to: digits(phone),
    type: "interactive",
    interactive: {
      type: "button",
      body: { text: String(body).slice(0, 1024) },
      action: { buttons: buttons.slice(0, 3).map((b) => ({ type: "reply", reply: { id: b.id, title: String(b.title).slice(0, 20) } })) },
    },
  });

/** Text, or text with buttons. A body too long for buttons (1024) goes as text, with the buttons in a short message after it. */
async function sendBody(phone, text, buttons) {
  if (!buttons || !buttons.length) return sendText(phone, text);
  if (text.length <= 1024) return sendButtons(phone, text, buttons);
  const id = await sendText(phone, text);
  await sendButtons(phone, "Tap to update all of the above:", buttons);
  return id;
}

/** All Done / Partially Done / Not Done under a message with several tasks. The id carries the outbox row. */
export const bulkButtons = (rowId) => [
  { id: `bk:${rowId}:all`, title: "All Done" },
  { id: `bk:${rowId}:part`, title: "Partially Done" },
  { id: `bk:${rowId}:none`, title: "Not Done" },
];

/** Voice notes and files sent to the business number. */
export async function downloadMedia(mediaId) {
  const h = { Authorization: `Bearer ${cfg.wa.token}` };
  const meta = await (await fetch(`https://graph.facebook.com/${cfg.wa.graph}/${mediaId}`, { headers: h })).json();
  if (!meta.url) throw new Error("media not found");
  const r = await fetch(meta.url, { headers: h });
  if (!r.ok) throw new Error(`media download failed ${r.status}`);
  return { bytes: Buffer.from(await r.arrayBuffer()), mime: meta.mime_type || "audio/ogg" };
}

/** Done / Working / Remark buttons for one task. The id carries the task code, e.g. "st:T95:done". */
export const taskButtons = (code) => [
  { id: `st:${code}:done`, title: "✅ Done" },
  { id: `st:${code}:working`, title: "⏳ Working" },
  { id: `st:${code}:remark`, title: "✍️ Remark" },
];

export const sendTemplate = (phone, params) =>
  graph({
    to: digits(phone),
    type: "template",
    template: {
      name: cfg.wa.templateName,
      language: { code: cfg.wa.templateLang },
      components: params.length ? [{ type: "body", parameters: params.map((p) => ({ type: "text", text: String(p).replace(/\s+/g, " ").slice(0, 60) || "-" })) }] : [],
    },
  });

/** True if the person wrote to the business number in the last 24 hours (free-form messages allowed). */
export async function windowOpen(phone) {
  const last = await Reply.findOne({ phone: digits(phone) }).sort({ receivedAt: -1 }).lean();
  return Boolean(last && Date.now() - new Date(last.receivedAt).getTime() < 23.5 * 3600 * 1000);
}

/**
 * Send a task message. Inside the 24-hour window: the full text goes at once.
 * Outside it: the approved template goes first; the full text is sent automatically when they reply.
 */
export async function sendTasks({ phone, name, text, taskCodes = [], kind = "other", buttons = [] }) {
  phone = digits(phone);
  if (!waReady()) throw Object.assign(new Error("WhatsApp is not configured on the server"), { code: "not_configured" });
  if (!phone) throw Object.assign(new Error("No phone number"), { code: "no_phone" });
  const row = await Outbox.create({ phone, name, text, taskCodes, kind, buttons });
  // Every message about tasks carries its buttons - a reminder or a follow-up as much as a new task.
  // One task: Done / Working / Remark. Several in one message: All Done / Partially Done / Not Done.
  if (!buttons.length && taskCodes.length && cfg.assistant.buttons)
    row.buttons = taskCodes.length > 1 ? bulkButtons(String(row._id)) : taskButtons(taskCodes[0]);
  try {
    if (await windowOpen(phone)) {
      row.messageId = await sendBody(phone, text, row.buttons);
      row.sentAt = new Date();
    } else {
      if (!cfg.wa.templateName) throw Object.assign(new Error("24-hour window closed and no template configured (WA_TEMPLATE_NAME)"), { code: "no_template" });
      const val = { name: name || "", count: String(Math.max(1, taskCodes.length)) };
      row.templateMessageId = await sendTemplate(phone, cfg.wa.templateParams.map((k) => (k in val ? val[k] : "")));
      row.usedTemplate = true;
      row.pending = true;
    }
    await row.save();
    return { ok: true, message_id: row.messageId || row.templateMessageId, sent_at: (row.sentAt || new Date()).toISOString(), used_template: row.usedTemplate, pending_full_text: row.pending };
  } catch (e) {
    row.error = e.message;
    await row.save();
    throw e;
  }
}

/** After someone replies, send any task lists that were waiting for the 24-hour window. */
export async function flushPending(phone) {
  const waiting = await Outbox.find({ phone: digits(phone), pending: true }).sort({ createdAt: 1 });
  for (const row of waiting) {
    try {
      row.messageId = await sendBody(phone, row.text, row.buttons);
      row.sentAt = new Date();
      row.pending = false;
      await row.save();
    } catch (e) {
      row.error = e.message;
      await row.save();
    }
  }
  return waiting.length;
}

/**
 * A message to Ankit from the assistant. Kept in the outbox so that when he swipes to reply
 * ("this one done"), the quoted message tells the assistant which tasks he means.
 * Never throws: a reply that cannot be delivered must not break the action that was taken.
 */
export async function toOwner(phone, text, taskCodes = []) {
  if (!waReady() || !digits(phone) || !text) return null;
  try {
    const id = await sendText(phone, text);
    await Outbox.create({ messageId: id, phone: digits(phone), name: "Ankit", text: String(text).slice(0, 3000), taskCodes, kind: "owner", sentAt: new Date() }).catch(() => {});
    return id;
  } catch (e) {
    console.error("[assistant] could not message Ankit:", e.message);
    return null;
  }
}

/** Checks Meta's X-Hub-Signature-256 header against the raw body. */
export function validSignature(rawBody, header) {
  if (!cfg.wa.appSecret) return true; // not configured – warned at startup
  if (!header || !rawBody) return false;
  const expected = "sha256=" + crypto.createHmac("sha256", cfg.wa.appSecret).update(rawBody).digest("hex");
  const a = Buffer.from(expected);
  const b = Buffer.from(String(header));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
