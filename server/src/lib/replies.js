import { cfg } from "../config.js";
import { Outbox } from "../models/Outbox.js";
import { Reply } from "../models/Reply.js";
import { aiReady, chatJSON, transcribe, voiceReady } from "./ai.js";
import { STATUS_SYSTEM } from "./assistant/prompts.js";
import * as D from "./desk.js";
import { matchReply } from "./matcher.js";
import * as store from "./store.js";
import { downloadMedia, flushPending, sendText, toOwner, waReady } from "./whatsapp.js";

const IST = { timeZone: "Asia/Kolkata", day: "numeric", month: "short" };
const fmtToday = () => new Date().toLocaleDateString("en-IN", IST);
const digits = (p) => String(p || "").replace(/\D/g, "");
const BTN_RE = /^st:([^:]+):(done|working|remark)$/;

/** Who is this number? Looks it up in Desk's phone book (config/main.phones). */
async function nameFor(phone, fallback) {
  const book = await store.phoneBook();
  const hit = Object.entries(book).find(([, v]) => digits(v) === digits(phone));
  return hit ? hit[0] : fallback || phone;
}

/** Task list a reply refers to: the quoted message's codes if they swiped to reply, else the last list sent. */
async function contextFor(phone, quotedId) {
  let quoted = null;
  if (quotedId) quoted = await Outbox.findOne({ $or: [{ messageId: quotedId }, { templateMessageId: quotedId }] }).lean();
  const last = await Outbox.findOne({ phone: digits(phone), taskCodes: { $ne: [] } }).sort({ createdAt: -1 }).lean();
  return { quotedCodes: quoted ? quoted.taskCodes : [], lastCodes: last ? last.taskCodes : [] };
}

/** Text of a WhatsApp message, transcribing a voice note when possible. */
export async function messageText(msg, names = []) {
  let text = "",
    button = "",
    voice = false;
  const media = [];
  if (msg.type === "text") text = msg.text && msg.text.body;
  else if (msg.type === "button") {
    text = msg.button && msg.button.text;
    button = (msg.button && msg.button.payload) || "";
  } else if (msg.type === "interactive") {
    const r = msg.interactive.button_reply || msg.interactive.list_reply || {};
    text = r.title || "";
    button = r.id || "";
  } else if (msg.type === "audio" && voiceReady() && waReady()) {
    try {
      const { bytes, mime } = await downloadMedia(msg.audio.id);
      text = await transcribe(bytes, mime, names);
      voice = true;
    } catch (e) {
      console.error("[voice] transcription failed", e.message);
      media.push("voice note");
    }
  } else if (["document", "image", "audio", "video"].includes(msg.type)) {
    const m = msg[msg.type] || {};
    media.push(m.filename || m.caption || (msg.type === "audio" ? "voice note" : msg.type));
    text = m.caption || "";
  }
  return { text: String(text || "").trim(), button, voice, media };
}

/** Store one inbound WhatsApp message. Returns null if it was a duplicate delivery. */
export async function storeInbound(msg, contactName) {
  const phone = digits(msg.from);
  if (await Reply.exists({ wamid: msg.id })) return null;
  const name = await nameFor(phone, contactName);
  const { text, button, voice, media } = await messageText(msg, [name]);
  const quotedId = msg.context && msg.context.id;
  const { quotedCodes, lastCodes } = await contextFor(phone, quotedId);
  return Reply.create({
    wamid: msg.id,
    phone,
    name,
    text: text || "",
    media,
    voice,
    button,
    receivedAt: msg.timestamp ? new Date(Number(msg.timestamp) * 1000) : new Date(),
    quotedMessageId: quotedId,
    quotedTaskCodes: quotedCodes,
    lastSentTaskCodes: lastCodes,
  });
}

/** Load the tasks behind a list of codes, in order. */
async function tasksFor(codes) {
  const out = [];
  for (const code of codes) {
    const t = await store.findTaskByCode(code);
    if (t) out.push({ code, id: t.id, title: t.data.title, next: t.data.next, open: t.data.status !== "done", data: t.data });
  }
  return out;
}

/** Close tasks in Desk's store with a note in Ankit's format. */
export async function closeTasks(codes, reply, by = "server") {
  const closed = [];
  for (const code of codes) {
    const t = await store.findTaskByCode(code);
    if (!t || t.data.status === "done") continue;
    const quote = reply.text ? ` (“${reply.text.slice(0, 80)}”)` : "";
    const note = `${fmtToday()}: done – confirmed by ${reply.name} on WhatsApp${quote}`;
    await store.update("matters", t.id, {
      status: "done",
      notes: note + (t.data.notes ? "\n" + t.data.notes : ""),
      updated: new Date().toISOString(),
      closedBy: by,
    });
    closed.push(code);
  }
  return closed;
}

/** A progress line on a task (working / stuck / remark), shown as the task's latest note in Desk. */
async function noteTask(code, line) {
  const t = await store.findTaskByCode(code);
  if (!t) return false;
  await store.update("matters", t.id, { notes: `${fmtToday()}: ${line}` + (t.data.notes ? "\n" + t.data.notes : ""), updated: new Date().toISOString() });
  return true;
}

/** Put a reply on Desk's "Replies to check" list (collection "replies"). */
async function toReview(reply, candidates, reason) {
  await store.set("replies", String(reply._id), {
    name: reply.name,
    phone: reply.phone,
    text: reply.text,
    media: reply.media,
    at: reply.receivedAt.toISOString(),
    codes: candidates,
    reason,
    status: "review",
  });
}

async function finish(reply, status, codes = []) {
  reply.status = status;
  if (status !== "review") {
    // "review" stays open until Ankit decides in Desk (ack_replies)
    reply.ackCodes = codes;
    reply.ackedAt = new Date();
    reply.ackedBy = "server";
  }
  await reply.save();
}

/** Tell Ankit what the team just said (the chatbot's "every status reaches Ankit as it happens"). */
async function tellOwner(lines) {
  if (!cfg.assistant.notifyOwner || !lines.length) return;
  const owner = D.ownerPhone(await D.deskConfig());
  if (owner) await toOwner(owner, lines.join("\n"), [...new Set(lines.join(" ").match(/\b[AT]\d{1,6}\b/g) || [])]);
}

async function titleOf(code) {
  const t = await store.findTaskByCode(code);
  return t ? `${code} ${t.data.title}` : code;
}

/* --- Remark button: the next message from that person is the remark --- */
const AWAIT = "_await";
async function takeRemark(reply) {
  const w = await store.get(AWAIT, reply.phone);
  if (!w) return null;
  await store.remove(AWAIT, reply.phone);
  if (Date.now() - new Date(w.data.at).getTime() > 12 * 3600 * 1000 || !reply.text) return null;
  return w.data.code;
}

async function onButton(reply) {
  const [, code, action] = BTN_RE.exec(reply.button);
  const t = await store.findTaskByCode(code);
  if (!t) return { outcome: "ignored", codes: [] };
  if (action === "done") {
    const closed = cfg.autoClose ? await closeTasks([code], reply, "server") : [];
    if (!closed.length && t.data.status !== "done") {
      await toReview(reply, [code], "tapped Done");
      await finish(reply, "review", [code]);
      await tellOwner([`*${reply.name}* tapped ✅ Done on ${await titleOf(code)} – check it in Desk.`]);
      return { outcome: "review", codes: [code] };
    }
    await finish(reply, closed.length ? "closed" : "ignored", closed);
    if (closed.length) await tellOwner([`*${reply.name}*: ✅ Done – ${await titleOf(code)}`]);
    if (waReady()) sendText(reply.phone, `Thanks ${reply.name} Ji – ${code} marked done.`).catch(() => {});
    return { outcome: closed.length ? "closed" : "ignored", codes: closed };
  }
  if (action === "working") {
    await noteTask(code, `${reply.name}: working on it (WhatsApp)`);
    await finish(reply, "noted", [code]);
    await tellOwner([`*${reply.name}*: ⏳ Working – ${await titleOf(code)}`]);
    if (waReady()) sendText(reply.phone, `Noted – ${code} in progress. Thanks!`).catch(() => {});
    return { outcome: "noted", codes: [code] };
  }
  // remark
  await store.set(AWAIT, reply.phone, { code, at: new Date().toISOString() });
  await finish(reply, "noted", [code]);
  if (waReady()) sendText(reply.phone, `Please type your remark on ${code} – it goes straight to Ankit.`).catch(() => {});
  return { outcome: "noted", codes: [code] };
}

/** AI reading of a reply the fixed rules could not place. Returns null when it found nothing. */
async function aiStatus(reply, tasks) {
  if (!aiReady() || !reply.text || !tasks.length) return null;
  const listing = tasks.map((t, i) => `${i + 1}. ${t.code} – ${t.title}${t.next ? ": " + t.next : ""}`).join("\n");
  let p;
  try {
    p = await chatJSON(STATUS_SYSTEM.replace("{tasks}", listing), reply.text, { maxTokens: 800 });
  } catch (e) {
    console.error("[reply] AI read failed", e.message);
    return null;
  }
  const known = new Map(tasks.map((t, i) => [t.code, t]));
  const ups = (p.updates || []).filter((u) => u && known.has(u.code) && ["done", "working", "stuck"].includes(u.status));
  return ups.length ? { ups, other: p.other || null } : null;
}

/** Decide what a stored reply means and act on it. Used by the webhook and by tests. */
// The template's own quick-reply ("View tasks") or a plain "ok" right after it: they just asked for the list.
const OPENER = /^(view tasks|view task|show tasks|ok|okay|ok sir|ok ji|yes|haan|ha)[\s.!]*$/i;

export async function processReply(reply) {
  const released = await flushPending(reply.phone).catch(() => 0);
  if ((reply.button && !BTN_RE.test(reply.button)) || (released && OPENER.test(reply.text || ""))) {
    // Tapping "View tasks" (or answering "ok") opens the 24-hour window; the waiting task list was just sent.
    await finish(reply, "ignored");
    return { outcome: "ignored", codes: [] };
  }

  if (reply.button && BTN_RE.test(reply.button)) return onButton(reply);

  const remarkOn = await takeRemark(reply);
  if (remarkOn) {
    await noteTask(remarkOn, `remark from ${reply.name}: ${reply.text}`);
    await finish(reply, "noted", [remarkOn]);
    await tellOwner([`*${reply.name}* – remark on ${await titleOf(remarkOn)}:\n“${reply.text}”`]);
    if (waReady()) sendText(reply.phone, "Thanks – sent to Ankit.").catch(() => {});
    return { outcome: "noted", codes: [remarkOn] };
  }

  const codes = reply.quotedTaskCodes.length ? reply.quotedTaskCodes : reply.lastSentTaskCodes;
  const tasks = await tasksFor(codes);
  const res = matchReply(reply.text, tasks);
  if (res.kind === "closed" && cfg.autoClose) {
    const closed = await closeTasks(res.codes, reply, "server");
    await finish(reply, "closed", closed);
    if (cfg.thankYou && waReady() && closed.length) {
      sendText(reply.phone, `Thanks ${reply.name} Ji – noted ${closed.length} done.`).catch(() => {});
    }
    if (closed.length) await tellOwner([`*${reply.name}* (“${reply.text.slice(0, 80)}”):`, ...(await Promise.all(closed.map(async (c) => `✅ Done – ${await titleOf(c)}`)))]);
    return { outcome: "closed", codes: closed };
  }
  if (res.kind === "ignored") {
    await finish(reply, "ignored");
    return { outcome: "ignored", codes: [] };
  }

  // The rules could not tell – let the AI read it against the same list (or all their open tasks)
  let pool = tasks.filter((t) => t.open);
  if (!pool.length) {
    const all = await D.allTasks();
    const team = D.teamOf(await D.deskConfig());
    pool = all.filter((m) => m.status === "open" && m.with === reply.name).map((m) => ({ code: D.codeOf(m, team), id: m.id, title: m.title, next: m.next, open: true }));
  }
  const ai = await aiStatus(reply, pool);
  if (ai) {
    const closedNow = [],
      noted = [],
      told = [];
    for (const u of ai.ups) {
      const title = await titleOf(u.code);
      if (u.status === "done" && cfg.autoClose) {
        const c = await closeTasks([u.code], reply, "server");
        if (c.length) closedNow.push(u.code), told.push(`✅ Done – ${title}${u.note ? `\n   _${u.note}_` : ""}`);
      } else if (u.status === "done") {
        noted.push(u.code);
        told.push(`✅ Says done (check in Desk) – ${title}`);
      } else if (u.status === "working") {
        await noteTask(u.code, `${reply.name}: working${u.note ? " – " + u.note : ""} (WhatsApp)`);
        noted.push(u.code);
        told.push(`⏳ Working – ${title}${u.note ? `\n   _${u.note}_` : ""}`);
      } else {
        const on = u.stuck_on === "ankit" ? "waiting on Ankit" : "waiting on others";
        await noteTask(u.code, `${reply.name}: stuck, ${on}${u.note ? " – " + u.note : ""} (WhatsApp)`);
        noted.push(u.code);
        told.push(`🚧 Stuck, ${on} – ${title}${u.note ? `\n   _${u.note}_` : ""}`);
      }
    }
    if (ai.other) told.push(`💬 ${ai.other}`);
    const needsLook = !cfg.autoClose && ai.ups.some((u) => u.status === "done");
    if (needsLook) await toReview(reply, ai.ups.filter((u) => u.status === "done").map((u) => u.code), "says done");
    await finish(reply, needsLook ? "review" : closedNow.length ? "closed" : "noted", [...closedNow, ...noted]);
    await tellOwner([`*${reply.name}* has replied${reply.voice ? " (voice)" : ""}: “${reply.text.slice(0, 120)}”`, ...told]);
    if (waReady()) sendText(reply.phone, "Updated – thank you.").catch(() => {});
    return { outcome: closedNow.length ? "closed" : "noted", codes: [...closedNow, ...noted] };
  }

  // Leave it for Ankit, with the tasks it most likely refers to
  const candidates = res.codes.length ? res.codes : tasks.filter((t) => t.open).map((t) => t.code);
  await toReview(reply, candidates, res.reason);
  await finish(reply, "review", []);
  await tellOwner([`*${reply.name}* wrote${reply.voice ? " (voice)" : ""}: “${(reply.text || reply.media.join(", ")).slice(0, 160)}” – it is in Replies to check.`]);
  return { outcome: "review", codes: candidates };
}
