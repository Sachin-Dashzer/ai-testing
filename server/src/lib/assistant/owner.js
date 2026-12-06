/**
 * Ankit's assistant: what he says on WhatsApp (or through the connector / MCP) becomes changes in Desk.
 * Ported from the Love chatbot's owner flow (Ai-chatbot-main/lib/bot.js ownerText/ownerCommand/codeCommand),
 * but it reads and writes Desk's own records, so the Desk screens show every change live.
 *
 *   handleOwner(text, { quotedText, contextCodes, stale }) → { reply, codes }
 *
 * Fixed commands are handled without AI (help, list, today, wrap, team, calendar, memory,
 * "T95 done", "done T95 A12", "T95 to Praveen", "T95 date fri", "T95 note …", "1 done" on a list).
 * Anything else goes to the AI, which returns tasks / calendar items / updates / deletes /
 * messages for the team / memories / conversation.
 */
import { cfg } from "../../config.js";
import { aiReady, chatJSON } from "../ai.js";
import * as D from "../desk.js";
import * as store from "../store.js";
import { sendTasks, taskButtons, waReady } from "../whatsapp.js";
import { BUSINESS, CHAT_SYSTEM, OWNER_SYSTEM } from "./prompts.js";

const STATE = ["_assistant", "owner"];
const FOLLOWUP_MS = 10 * 60 * 1000;
const NAME = () => cfg.assistant.name;
const CODE_RE = /^(?:[AT]\d{1,6}|#[a-z0-9]{6,})$/i;
const DONE_WORDS = /^(done|closed?|complete[d]?|finished|ho gaya|ho gya|hogaya|kar diya|ok done)$/i;
const YES = /^(yes|y|haan|han|ha|ok|okay|confirm|delete|kar do|haan delete)\b/i;
// "ok", "thanks", "👍" - he is acknowledging, not asking for anything: nothing to do, nothing to say.
const ACK =
  /^(ok(ay)?|ok(ay)? (sure|thanks?|thank you|ji|done|noted)|k|kk|sure|fine|great|good|nice|cool|noted|got it|alright|thanks?|thank you|thx|ty|tnx|theek hai|thik hai|accha|achha|acha|haan ji|ji|hmm+|👍+|🙏+|👌+|✅|😊)[\s.!]*$/i;

/* ---------- small state (follow-ups, delete confirmation) ---------- */
async function getState() {
  const r = await store.get(...STATE);
  return (r && r.data) || {};
}
const setState = (s) => store.set(...STATE, s);

/* ---------- conversation history (Ankit <-> assistant), so follow-ups are understood ---------- */
const CHAT = "_chat";
const CHAT_KEEP = 200; // stored turns
const CHAT_SHOW = 16; // turns shown to the AI
const CHAT_DAYS = 3; // how far back
export async function chatHistory(limit = CHAT_SHOW) {
  const since = new Date(Date.now() - CHAT_DAYS * 864e5).toISOString();
  return (await store.list(CHAT))
    .map((r) => ({ id: r.id, ...r.data }))
    .filter((x) => String(x.at) >= since)
    .sort((a, b) => String(a.at).localeCompare(String(b.at)))
    .slice(-limit);
}
async function rememberTurn(role, text) {
  if (!text) return;
  await store.add(CHAT, { role, text: String(text).slice(0, 800), at: new Date().toISOString() });
  const all = await store.list(CHAT);
  if (all.length > CHAT_KEEP) for (const r of all.sort((a, b) => String(a.data.at).localeCompare(String(b.data.at))).slice(0, all.length - CHAT_KEEP)) await store.remove(CHAT, r.id);
}
async function clearChat() {
  for (const r of await store.list(CHAT)) await store.remove(CHAT, r.id);
}
const historyText = (h) =>
  h.length ? h.map((x) => `${x.role === "ankit" ? "Ankit" : "You"} (${new Date(x.at).toLocaleString("en-IN", { timeZone: D.TZ, day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}): ${x.text}`).join("\n") : "(no earlier messages)";

/* ---------- memory (facts Ankit asked to keep; ride in every prompt) ---------- */
export async function memories() {
  return (await store.list("_memory")).map((r) => ({ id: r.id, ...r.data })).sort((a, b) => String(a.at).localeCompare(String(b.at)));
}

/* ---------- dates in commands: today, kal, parso, fri, 5 dec, +3 ---------- */
const MON = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const WD = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
export function parseDay(raw, T = D.today()) {
  const t = String(raw || "").toLowerCase().trim();
  if (!t) return "";
  if (D.okDate(t)) return t;
  if (/^(today|aaj|tonight)$/.test(t)) return T;
  if (/^(tomorrow|tmrw|tmr|kal)$/.test(t)) return D.addD(T, 1);
  if (/^(parso|day after( tomorrow)?)$/.test(t)) return D.addD(T, 2);
  if (/^next week$/.test(t)) return D.addD(T, 7);
  let m = t.match(/^\+?(\d{1,3})\s*(d|day|days|din)?$/);
  if (m) return D.addD(T, +m[1]);
  m = t.match(/^(sun|mon|tue|wed|thu|fri|sat)[a-z]*$/);
  if (m) {
    const now = new Date(T + "T12:00:00Z").getUTCDay();
    let k = (WD.indexOf(m[1]) - now + 7) % 7;
    if (k === 0) k = 7;
    return D.addD(T, k);
  }
  m = t.match(/^(\d{1,2})(?:st|nd|rd|th)?\s*(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*$/) || t.match(/^(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s*(\d{1,2})$/);
  if (m) {
    const [d, mo] = /^\d/.test(m[1]) ? [+m[1], MON.indexOf(m[2])] : [+m[2], MON.indexOf(m[1])];
    const y = +T.slice(0, 4);
    let x = `${y}-${String(mo + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    if (x < D.addD(T, -60)) x = `${y + 1}${x.slice(4)}`;
    return D.okDate(x) ? x : "";
  }
  return "";
}

/* ---------- read-only answers ---------- */
function helpText() {
  return `*${NAME()} – Ankit's desk assistant*
Just tell me in words or a voice note, e.g.
• "Praveen to file Sudhir's GST return by Friday, urgent"
• "Call Rajnish tomorrow about EPC data"
• "Hearing for Imran on 3 Dec at 11 am"
• "T95 done" · "T95 to Sachin" · "T95 date fri" · "T95 note spoke to client"
• "Tell Praveen on T95 to send the challan copy too"
• "Remember I don't take calls after 9"

*Commands*
list · today · wrap · team · calendar · memory · forget 2 · clear chat
T95 (details) · T95 done · T95 reopen · T95 delete · T95 urgent · T95 hold mon · T95 send`;
}

function listText(v) {
  const on = v.mine().filter((m) => !m.wait).sort(v.ord);
  const wait = v.M.filter((m) => v.open(m) && !v.isTeam(m) && m.wait);
  const codes = on.map(v.code);
  const tmOpen = v.team();
  const later = v.laterL();
  if (!on.length && !wait.length && !tmOpen.length && !later.length) return { reply: "Nothing open. A clear desk.", codes: [] };
  const L = [];
  if (!on.length) L.push("*On you (0)*", "Nothing on you today.");
  if (on.length) {
    L.push(`*On you (${on.length})*`);
    on.slice(0, 25).forEach((m, i) => L.push(`${i + 1}. ${v.code(m)} ${m.title}${m.p === "P1" ? " ⚡" : ""}${v.dueTag(m)}`));
    if (on.length > 25) L.push(`+${on.length - 25} more in Desk`);
  }
  if (wait.length) L.push("", `*Waiting on others (${wait.length})*`, ...wait.slice(0, 8).map((m) => `${v.code(m)} ${m.title} – ${m.wait}`));
  const tm = [...v.by(v.team(), (m) => m.with)];
  if (tm.length) {
    L.push("", `*With team (${v.team().length})*`);
    tm.forEach(([n, x]) => L.push(`${n}: ` + x.sort(v.ord).slice(0, 6).map((m) => `${v.code(m)} ${m.title.slice(0, 40)}${v.late(m) ? " (late)" : ""}${m.sent === false ? " (not sent)" : ""}`).join(" · ") + (x.length > 6 ? ` +${x.length - 6}` : "")));
  }
  if (later.length) L.push("", `⏳ ${later.length} follow-up${later.length > 1 ? "s" : ""} later · next ${D.fmtD(later[0].date)}`);
  L.push("", "_Reply “1 done” or “T95 done”._");
  return { reply: L.join("\n"), codes };
}

function teamText(v) {
  const g = [...v.by(v.team(), (m) => m.with)];
  if (!g.length) return "Nothing is open with the team.";
  return (
    "*Team*\n" +
    g
      .sort((a, b) => b[1].length - a[1].length)
      .map(([n, x]) => {
        const lt = x.filter(v.late).length,
          ns = x.filter((m) => m.sent === false).length;
        return `• *${n}* – ${x.length} open${lt ? `, ${lt} late` : ""}${ns ? `, ${ns} not sent` : ""}\n   ${x.sort(v.ord).slice(0, 4).map((m) => v.code(m) + " " + m.title.slice(0, 36)).join("\n   ")}`;
      })
      .join("\n")
  );
}

function calendarText(v) {
  const ev = v.E.filter((e) => e.date >= v.T && e.date <= D.addD(v.T, 14)).sort((a, b) => (a.date + (a.time || "")).localeCompare(b.date + (b.time || "")));
  if (!ev.length) return "Nothing on the calendar for the next two weeks.";
  return "*Calendar – next 14 days*\n" + ev.map((e) => `• ${D.fmtW(e.date)}${e.time ? " " + e.time : ""} – ${e.title}${e.where ? " (" + e.where + ")" : ""}`).join("\n");
}

function taskInfo(v, m) {
  const notes = String(m.notes || "").split("\n").filter(Boolean).slice(0, 4);
  return [
    `*${v.code(m)}* ${m.title}${m.status !== "open" ? ` _(${m.status})_` : ""}`,
    m.next ? `→ ${m.next}` : "",
    `${v.isTeam(m) ? "With " + m.with + (m.sent === false ? " (not sent yet)" : "") : "Yours"} · ${v.kindOf(m) === "call" ? "Call" : "Effort"} · ${m.area || "—"} · ${m.p || "P2"}${m.date ? " · due " + D.fmtW(m.date) : ""}${m.hold ? " · on hold till " + D.fmtD(m.hold) : ""}`,
    notes.length ? "\n_" + notes.join("\n") + "_" : "",
  ]
    .filter(Boolean)
    .join("\n");
}

/* ---------- sending a team task on WhatsApp (the chatbot's "every task goes straight out") ---------- */
async function sendToPerson(name, items) {
  const c = await D.deskConfig();
  const team = D.teamOf(c);
  const phone = D.phoneOf(c, name);
  if (!cfg.assistant.autoSend) return "not sent – send it from People";
  if (!waReady()) return "not sent – WhatsApp is not set up on the server; send it from People";
  if (!phone) return `not sent – no WhatsApp number for ${name}; add it in People`;
  const codes = items.map((m) => D.codeOf(m, team));
  try {
    const r = await sendTasks({
      phone,
      name,
      text: D.newTasksText(name, items, team),
      taskCodes: codes,
      kind: "new",
      buttons: items.length === 1 && cfg.assistant.buttons ? taskButtons(codes[0]) : [],
    });
    const T = D.today();
    for (const m of items) await D.patchTask(m, { sent: true, sentAt: T }, `sent to ${name} on WhatsApp (via bot)`);
    return r.used_template ? "sent ✅ (full text goes when they reply)" : "sent ✅";
  } catch (e) {
    return `not sent (${String(e.message).slice(0, 80)}) – send it from People`;
  }
}

async function messagePerson(m, message, team) {
  const c = await D.deskConfig();
  const phone = D.phoneOf(c, m.with);
  const code = D.codeOf(m, team);
  if (!waReady() || !phone) return `could not message ${m.with} (${!phone ? "no number in People" : "WhatsApp not set up"})`;
  try {
    await sendTasks({ phone, name: m.with, text: `${D.hi(m.with)}\n\nRegarding ${D.what(m)} [${code}]:\n${message}\n\nThanks!`, taskCodes: [code], kind: "other" });
    await D.patchTask(m, {}, `Ankit's message sent to ${m.with}: “${message.slice(0, 120)}”`);
    return `message sent to ${m.with} ✅`;
  } catch (e) {
    return `could not message ${m.with} (${String(e.message).slice(0, 60)})`;
  }
}

/* ---------- applying changes ---------- */
const label = (v, m) => `*${v.code(m)}* ${m.title}`;

async function applyUpdate(v, m, u, lines, toSend) {
  const team = v.TEAM;
  const patch = {};
  const notes = [];
  if (u.title) patch.title = String(u.title).slice(0, 140);
  if (u.next) patch.next = String(u.next);
  if (u.p === "P1" || u.p === "P2") patch.p = u.p;
  if (u.kind === "call" || u.kind === "effort") patch.kind = u.kind;
  if (u.area && D.areasOf(v.C).includes(u.area)) patch.area = u.area;
  if (typeof u.contact === "string" && u.contact) patch.contact = u.contact;
  if (D.okDate(u.date)) {
    patch.date = u.date;
    notes.push("new date " + D.fmtD(u.date));
  }
  if (u.who) {
    const who = D.matchName(u.who, team);
    if (who && who !== m.with) {
      patch.with = who;
      patch.sent = !team.includes(who);
      if (team.includes(who)) {
        delete m.sentAt;
        patch.sentAt = "";
      }
      notes.push(who === "Ankit" ? "taken back by Ankit" : "handed to " + who);
    }
  }
  if (u.note) notes.push(String(u.note));
  const status = u.status;
  if (Object.keys(patch).length || (notes.length && status !== "done")) await D.patchTask(m, patch, notes.join("; ") || "updated");
  let what = Object.keys(patch).length || notes.length ? "updated" : "";
  if (status === "done" && m.status === "open") {
    const r = await D.closeTask(m, "done – told on WhatsApp" + (u.note && !Object.keys(patch).length ? " (" + u.note + ")" : ""));
    what = r.rolled ? `done – repeats, next on ${D.fmtD(r.rolled)}` : "closed ✅";
  } else if (status === "open" && m.status !== "open") {
    await D.reopenTask(m);
    what = "reopened";
  } else if (status === "hold") {
    const till = D.okDate(u.hold_till) ? u.hold_till : D.addD(v.T, 2);
    await D.holdTask(m, till, u.note || "");
    what = "on hold till " + D.fmtD(till);
  }
  if (patch.with && team.includes(patch.with)) toSend.push(m);
  if (what) lines.push(`✏️ ${label(v, m)} – ${what}${patch.with && patch.with !== "Ankit" ? " · now with " + patch.with : ""}`);
}

async function apply(parsed, v) {
  const lines = [],
    toSend = [];
  const team = v.TEAM;
  const areas = D.areasOf(v.C);

  for (const t of parsed.tasks || []) {
    if (!t || !t.title) continue;
    const named = String(t.who || "").trim();
    let who = D.matchName(named, team);
    if (!who && named) {
      // Given to somebody who is not in the team yet: add them if he gave a number, otherwise ask for it
      const ph = D.normPhone(t.phone);
      if (ph) {
        who = await D.addPerson(named, ph);
        if (!team.includes(who)) team.push(who);
        v.TEAM = team;
        lines.push(`👤 Added *${who}* (+${ph}) to your team`);
      } else {
        const p = (parsed.newPeople ||= []).find((x) => x.name.toLowerCase() === named.toLowerCase());
        if (p) p.tasks.push(t);
        else parsed.newPeople.push({ name: named, tasks: [t] });
        continue;
      }
    }
    who = who || "Ankit";
    const prev = t.match ? D.byCode(v.M, t.match) : null;
    if (prev && v.open(prev)) {
      // Same as Desk's addAll(): progress on an existing task
      const u = { next: t.next || null, kind: t.kind, date: t.date || null, p: t.p === "P1" ? "P1" : null, note: t.title };
      if (who !== prev.with) u.who = who;
      await applyUpdate(v, prev, u, lines, toSend);
      continue;
    }
    const m = await D.addTask({
      title: t.title,
      next: t.next,
      area: areas.includes(t.area) ? t.area : "",
      with: who,
      kind: t.kind,
      contact: t.contact,
      date: t.date,
      p: t.p,
      amt: t.amt,
    });
    v.M.push(m);
    if (team.includes(who)) toSend.push(m);
    else lines.push(`➕ ${label(v, m)} · yours · ${m.kind === "call" ? "Call" : "Effort"} · ${m.area}${m.date ? " · " + D.fmtW(m.date) : ""}${m.p === "P1" ? " · P1" : ""}`);
  }

  for (const e of parsed.events || []) {
    if (!e || !e.title) continue;
    if (!D.okDate(e.date)) {
      (parsed.unclear ||= []).push(`“${e.title}” – which day?`);
      continue;
    }
    const ev = await D.addEvent(e);
    lines.push(`📅 ${D.fmtW(ev.date)}${ev.time ? " " + ev.time : ""} – ${ev.title} (${ev.type})`);
  }

  for (const u of parsed.updates || []) {
    const m = u && D.byCode(v.M, u.code);
    if (!m) {
      if (u && u.code) lines.push(`⚠️ ${u.code} – no such task`);
      continue;
    }
    await applyUpdate(v, m, u, lines, toSend);
  }

  for (const u of parsed.event_updates || []) {
    const e = u && v.E.find((x) => x.id === u.id);
    if (!e) {
      if (u && u.id) lines.push(`⚠️ No calendar item ${u.id}`);
      continue;
    }
    const patch = {};
    for (const k of ["title", "where", "notes"]) if (typeof u[k] === "string" && u[k]) patch[k] = u[k];
    if (D.okDate(u.date)) patch.date = u.date;
    if (typeof u.time === "string" && /^(\d{2}:\d{2})?$/.test(u.time)) patch.time = u.time;
    if (D.ETYPES.includes(u.type)) patch.type = u.type;
    if (!Object.keys(patch).length) continue;
    await D.patchEvent(e.id, patch);
    Object.assign(e, patch);
    lines.push(`📅 Updated: ${D.fmtW(e.date)}${e.time ? " " + e.time : ""} – ${e.title}`);
  }

  for (const code of parsed.reads || []) {
    const m = D.byCode(v.M, code);
    lines.push(m ? taskInfo(v, m) : `⚠️ ${code} – no such task`);
  }

  const del = [];
  for (const code of parsed.deletes || []) {
    const m = D.byCode(v.M, code);
    if (m) del.push(m);
  }
  const delEv = [];
  for (const id of parsed.event_deletes || []) {
    const e = v.E.find((x) => x.id === id);
    if (e) delEv.push(e);
  }

  for (const r of parsed.replies || []) {
    const m = r && D.byCode(v.M, r.code);
    if (!m || !r.message) continue;
    if (!v.isTeam(m)) {
      await D.patchTask(m, {}, String(r.message));
      lines.push(`✏️ ${label(v, m)} – note added`);
      continue;
    }
    lines.push(`💬 ${label(v, m)} – ${await messagePerson(m, String(r.message), team)}`);
  }

  for (const text of parsed.memories || []) {
    if (!text || typeof text !== "string") continue;
    const have = await memories();
    if (have.some((x) => x.text.toLowerCase() === text.toLowerCase())) continue;
    await store.add("_memory", { text: text.trim(), at: new Date().toISOString() });
    lines.push(`🧠 Noted: ${text.trim()}`);
  }

  // New and handed-over team tasks go out on WhatsApp, one message per person
  for (const [name, items] of v.by(toSend, (m) => m.with)) {
    const res = await sendToPerson(name, items);
    for (const m of items)
      if (!lines.some((l) => l.includes(`*${v.code(m)}*`)))
        lines.push(`➕ ${label(v, m)} · ${name} · ${m.area}${m.date ? " · " + D.fmtW(m.date) : ""}${m.p === "P1" ? " · P1" : ""} – ${res}`);
      else lines.push(`   ↳ ${v.code(m)} ${res}`);
  }
  return { lines, del, delEv, newPeople: parsed.newPeople || [] };
}

/* ---------- conversation ---------- */
async function chatReply(text, v) {
  const mem = (await memories()).map((m) => "- " + m.text).join("\n") || "(nothing)";
  const on = v.mine().sort(v.ord);
  const ctx = [
    `On Ankit (${on.length}): ` + (on.slice(0, 20).map((m) => `${v.code(m)} ${m.title}${v.dueTag(m)}${m.p === "P1" ? " P1" : ""}`).join("; ") || "none"),
    `Waiting on others: ` + (v.M.filter((m) => v.open(m) && !v.isTeam(m) && m.wait).map((m) => `${v.code(m)} ${m.title} (${m.wait})`).join("; ") || "none"),
    `With team: ` + ([...v.by(v.team(), (m) => m.with)].map(([n, x]) => `${n}: ` + x.map((m) => `${v.code(m)} ${m.title}${v.dueTag(m)}${m.sent === false ? " not sent" : ""}`).join(", ")).join(" | ") || "none"),
    `Later: ` + (v.laterL().slice(0, 10).map((m) => `${v.code(m)} ${m.title} ${D.fmtD(m.date)}`).join("; ") || "none"),
    `Calendar next 14 days: ` + (v.E.filter((e) => e.date >= v.T && e.date <= D.addD(v.T, 14)).sort((a, b) => (a.date + (a.time || "")).localeCompare(b.date + (b.time || ""))).map((e) => `${D.fmtW(e.date)} ${e.time || ""} ${e.title}`).join("; ") || "none"),
    `Done today: ` + (v.doneToday().map((m) => v.code(m) + " " + m.title).join("; ") || "none"),
  ].join("\n");
  const sys = CHAT_SYSTEM.replace("{assistant}", NAME()).replace("{now}", nowText(v)).replace("{memory}", mem).replace("{context}", ctx).replace("{history}", historyText(await chatHistory()));
  try {
    const r = await chatJSON(sys, text, { maxTokens: 800 });
    if (r && typeof r.text === "string" && r.text.trim()) return r.text.trim();
  } catch (e) {
    console.error("[assistant] chat failed", e.message);
  }
  return `I am here, Ankit. Tell me a task, a meeting or an update – or send *help*.`;
}

function nowText(v) {
  const c = D.clock();
  return `${D.weekdayName(v.T)} ${D.fmtD(v.T)} ${v.T.slice(0, 4)}, ${c.hm} IST`;
}

const LISTS = ["tasks", "events", "updates", "deletes", "replies", "memories", "unclear", "event_updates", "event_deletes", "reads"];

async function understand(text, v) {
  const team = v.TEAM;
  const open = v.M.filter(v.open)
    .sort(v.ord)
    .slice(0, 250)
    .map((m) => `${v.code(m)} | ${m.title} | ${m.next || "-"} | ${m.area || "-"} | ${v.isTeam(m) ? m.with : "Ankit"} | ${m.date || "-"} | ${m.p || "P2"}`)
    .join("\n");
  const closed = v.M.filter((m) => m.status === "done")
    .sort((a, b) => String(b.updated || "").localeCompare(String(a.updated || "")))
    .slice(0, 25)
    .map((m) => `${v.code(m)} | ${m.title} | ${v.isTeam(m) ? m.with : "Ankit"}`)
    .join("\n");
  const events = v.E.filter((e) => e.date >= D.addD(v.T, -3) && e.date <= D.addD(v.T, 60))
    .sort((a, b) => (a.date + (a.time || "")).localeCompare(b.date + (b.time || "")))
    .slice(0, 120)
    .map((e) => `${e.id} | ${e.date} ${e.time || ""} | ${e.title}${e.where ? " | " + e.where : ""}`)
    .join("\n");
  const mem = (await memories()).map((m) => "- " + m.text).join("\n");
  const hist = historyText(await chatHistory());
  const sys = OWNER_SYSTEM.replace("{assistant}", NAME())
    .replace("{business}", BUSINESS)
    .replace("{now}", nowText(v))
    .replace("{today}", v.T)
    .replace("{weekday}", D.weekdayName(v.T))
    .replace("{team}", JSON.stringify(team))
    .replace("{areas}", JSON.stringify(D.areasOf(v.C)))
    .replace("{etypes}", JSON.stringify(D.ETYPES))
    .replace("{open}", open || "(none)")
    .replace("{closed}", closed || "(none)")
    .replace("{events}", events || "(none)")
    .replace("{memory}", mem || "(nothing yet)")
    .replace("{history}", hist);
  const p = await chatJSON(sys, text, { maxTokens: 3000 });
  for (const k of LISTS) if (!Array.isArray(p[k])) p[k] = [];
  p.chat = p.chat === true;
  return p;
}

/* ---------- fixed commands ---------- */
async function command(text, v, ctxCodes) {
  const t = text.trim();
  const low = t.toLowerCase().replace(/[.!?]+$/, "");
  const c = D.clock();
  if (/^(help|commands|\?|menu)$/.test(low)) return { reply: helpText() };
  if (/^(list|pending|tasks|open|my tasks|all tasks)$/.test(low)) return listText(v);
  if (/^(today|brief|morning|morning brief)$/.test(low)) return { reply: v.brief(c.H, cfg.publicUrl) };
  if (/^(wrap|evening|evening wrap)$/.test(low)) return { reply: v.wrap(c.H, cfg.publicUrl) };
  if (/^(team|people)$/.test(low)) return { reply: teamText(v) };
  if (/^(calendar|schedule|agenda)$/.test(low)) return { reply: calendarText(v) };
  if (/^(memory|memories|what do you remember)$/.test(low)) {
    const mem = await memories();
    return { reply: mem.length ? "*What I keep in mind*\n" + mem.map((m, i) => `${i + 1}. ${m.text}`).join("\n") + "\n_Send “forget 2” to drop one._" : "Nothing yet. Tell me “remember …”." };
  }
  let x = low.match(/^forget\s+(\d{1,3})$/);
  if (x) {
    const mem = await memories();
    const m = mem[+x[1] - 1];
    if (!m) return { reply: `There is no item ${x[1]}. Send *memory* to see the list.` };
    await store.remove("_memory", m.id);
    return { reply: `Forgotten: ${m.text}` };
  }

  const words = t.replace(/[,;]+/g, " ").split(/\s+/).filter(Boolean);
  const isPos = (w) => /^\d{1,2}$/.test(w) && ctxCodes.length && +w >= 1 && +w <= ctxCodes.length;
  const toCode = (w) => (CODE_RE.test(w) ? w.toUpperCase().replace(/^#/, "#") : isPos(w) ? ctxCodes[+w - 1] : null);

  // "T95 done", "T95 T96 done", "done T95 A12", "1 and 3 done" (on a list he was sent)
  const body = words.filter((w) => !/^(and|aur|&)$/i.test(w));
  const lastDone = DONE_WORDS.test(body.slice(-1)[0] || "") || DONE_WORDS.test(body.slice(-2).join(" "));
  const firstDone = DONE_WORDS.test(body[0] || "");
  if (lastDone || firstDone) {
    const rest = firstDone ? body.slice(1) : body.slice(0, DONE_WORDS.test(body.slice(-2).join(" ")) && body.length > 2 ? -2 : -1);
    const codes = rest.map(toCode);
    if (rest.length && codes.every(Boolean)) {
      const lines = [];
      for (const code of codes) {
        const m = D.byCode(v.M, code.startsWith("#") ? code.toLowerCase() : code);
        if (!m) lines.push(`⚠️ ${code} – no such task`);
        else if (m.status !== "open") lines.push(`${label(v, m)} – already ${m.status}`);
        else {
          const r = await D.closeTask(m, "done – told on WhatsApp");
          lines.push(`✅ ${label(v, m)}${r.rolled ? ` – repeats, next ${D.fmtD(r.rolled)}` : ""}`);
        }
      }
      return { reply: lines.join("\n") };
    }
  }

  // "T95 …"
  const code0 = CODE_RE.test(words[0] || "") ? words[0] : null;
  if (!code0) return null;
  const m = D.byCode(v.M, code0.startsWith("#") ? code0.toLowerCase() : code0);
  if (!m) return { reply: `There is no task ${code0.toUpperCase()}.` };
  const verb = (words[1] || "").toLowerCase();
  const arg = words.slice(2).join(" ");
  const rawArg = t.split(/\s+/).slice(2).join(" "); // note / remark text, commas and all
  const lines = [],
    toSend = [];
  if (words.length === 1) return { reply: taskInfo(v, m), codes: [v.code(m)] };
  if (/^(reopen|open)$/.test(verb)) {
    if (m.status === "open") return { reply: `${label(v, m)} is already open.` };
    await D.reopenTask(m);
    return { reply: `↩️ ${label(v, m)} – reopened` };
  }
  if (/^(delete|remove|del|cancel)$/.test(verb)) return askDelete([m], v);
  if (/^(urgent|p1)$/.test(verb)) return (await applyUpdate(v, m, { p: "P1" }, lines, toSend), { reply: lines.join("\n") });
  if (/^p2$/.test(verb)) return (await applyUpdate(v, m, { p: "P2" }, lines, toSend), { reply: lines.join("\n") });
  if (/^(call|effort)$/.test(verb)) return (await applyUpdate(v, m, { kind: verb }, lines, toSend), { reply: lines.join("\n") });
  if (/^(date|by|due|on)$/.test(verb)) {
    const d = parseDay(arg, v.T);
    if (!d) return { reply: `Which date? e.g. “${v.code(m)} date fri” or “${v.code(m)} date 5 dec”.` };
    await applyUpdate(v, m, { date: d }, lines, toSend);
    return { reply: lines.join("\n") };
  }
  if (/^(hold|wait)$/.test(verb)) {
    await applyUpdate(v, m, { status: "hold", hold_till: parseDay(arg, v.T) || null }, lines, toSend);
    return { reply: lines.join("\n") };
  }
  if (/^(note|update|remark)$/.test(verb) && rawArg) {
    await D.patchTask(m, {}, rawArg);
    return { reply: `✏️ ${label(v, m)} – note added` };
  }
  if (/^(to|assign|give)$/.test(verb) && arg) {
    const who = D.matchName(arg, v.TEAM);
    if (!who) return { reply: `Who is “${arg}”? Team: ${v.TEAM.join(", ")}.` };
    await applyUpdate(v, m, { who }, lines, toSend);
    for (const [n, items] of v.by(toSend, (y) => y.with)) lines.push(`   ↳ ${await sendToPerson(n, items)}`);
    return { reply: lines.join("\n") };
  }
  if (/^(send|resend|remind)$/.test(verb)) {
    if (!v.isTeam(m)) return { reply: `${label(v, m)} is yours – nothing to send.` };
    return { reply: `📤 ${label(v, m)} – ${await sendToPerson(m.with, [m])}` };
  }
  return null; // e.g. "T95 ka kya hua" – let the AI read it
}

function askDelete(list, v, events = []) {
  const n = list.length + events.length;
  return {
    reply: `Delete ${n > 1 ? "these" : "this"}?\n${[...list.map((m) => "🗑 " + label(v, m)), ...events.map((e) => `🗑 📅 ${D.fmtW(e.date)}${e.time ? " " + e.time : ""} – ${e.title}`)].join("\n")}\n_Reply *yes* to delete. Anything else keeps ${n > 1 ? "them" : "it"}._`,
    pendingDelete: list.map((m) => m.id),
    pendingEvents: events.map((e) => e.id),
  };
}

/* ---------- entry point ---------- */
/**
 * @param {string} text  what Ankit said (already transcribed if it was a voice note)
 * @param {{quotedText?:string, contextCodes?:string[]}} o  the message he swiped onto, and the task codes it carried in order
 * @returns {Promise<{reply:string, codes?:string[]}>}
 */
export async function handleOwner(text, opts = {}) {
  text = String(text || "").trim();
  const out = await respond(text, opts);
  // Keep the conversation, so the next message can refer back to it ("same for Sachin", "move that to Friday")
  if (text && out.reply && !/^(clear|forget|new) chat$/i.test(text)) {
    await rememberTurn("ankit", text).catch(() => {});
    await rememberTurn("assistant", out.reply).catch(() => {});
  }
  return out;
}

const PERSON_MS = 2 * 60 * 60 * 1000; // how long a "what is X's number?" question stays open

/**
 * One message from Ankit, start to finish. Split out of handleOwner so that every answer can be
 * remembered for the next message (chat memory) without the memory write sitting in the middle of
 * the work. Reads state before the "ok"/"thanks" guard on purpose: an acknowledgement is silent
 * UNLESS a *fresh* delete is waiting, where "ok" means yes – an expired one must not swallow it.
 */
async function respond(text, { quotedText = "", contextCodes = [], stale = false } = {}) {
  if (!text) return { reply: "Please send a text or a voice note." };
  if (/^(clear|forget|new) chat$/i.test(text)) {
    await clearChat();
    return { reply: "Done – I have cleared our chat history. Tasks, calendar and what you asked me to remember are untouched." };
  }
  const state = await getState();
  const fresh = (at) => at && Date.now() - at < FOLLOWUP_MS;
  // ...unless a delete is waiting, where "ok" means yes.
  if (ACK.test(text) && !(state.pendingDelete && fresh(state.pendingDelete.at))) return { reply: "" };
  const v = await D.loadView();

  // Waiting for a new person's number ("Rahul's number?")
  const waitingFor = state.pendingPerson && Date.now() - state.pendingPerson.at < PERSON_MS ? state.pendingPerson : null;
  let stillWaiting = "";
  if (waitingFor) {
    const ph = D.normPhone(text);
    const asks = (t) => t.map((x) => "• " + x.title).join("\n");
    if (ph) {
      const name = await D.addPerson(waitingFor.name, ph);
      await setState({ ...state, pendingPerson: null });
      const v2 = await D.loadView();
      const { lines } = await apply({ tasks: waitingFor.tasks.map((t) => ({ ...t, who: name })) }, v2);
      return { reply: [`Done, Ankit.`, `👤 Added *${name}* (+${ph}) to your team`, ...lines].join("\n") };
    }
    if (/^(me|mine|myself|i will|i'll do it|main karunga|mera|khud)\b/i.test(text)) {
      await setState({ ...state, pendingPerson: null });
      const { lines } = await apply({ tasks: waitingFor.tasks.map((t) => ({ ...t, who: "Ankit" })) }, v);
      return { reply: ["Done, Ankit – kept with you.", ...lines].join("\n") };
    }
    if (/^(cancel|no|skip|leave it|chhodo|rehne do|mat karo)\b/i.test(text)) {
      await setState({ ...state, pendingPerson: null });
      return { reply: `Dropped: ${waitingFor.tasks.map((t) => t.title).join(", ")}.` };
    }
    stillWaiting = `\n\n_Still waiting for ${waitingFor.name}'s number for:_\n${asks(waitingFor.tasks)}`;
  }
  const r = await respondMain(text, v, state, fresh, { quotedText, contextCodes, stale });
  if (stillWaiting && r.reply) r.reply += stillWaiting;
  return r;
}

async function respondMain(text, v, state, fresh, { quotedText, contextCodes, stale }) {

  // A pending delete waits for "yes"
  if (state.pendingDelete && fresh(state.pendingDelete.at)) {
    await setState({ ...state, pendingDelete: null });
    if (YES.test(text)) {
      const lines = [];
      for (const id of state.pendingDelete.ids) {
        const m = v.M.find((x) => x.id === id);
        if (!m) continue;
        await D.deleteTask(m);
        lines.push(`🗑 ${label(v, m)} – deleted`);
      }
      for (const id of state.pendingDelete.events || []) {
        const e = v.E.find((x) => x.id === id);
        if (!e) continue;
        await D.deleteEvent(id);
        lines.push(`🗑 📅 ${e.title} – deleted from the calendar`);
      }
      return { reply: lines.join("\n") || "Already gone." };
    }
    if (/^(no|nahi|cancel|keep|mat karo)\b/i.test(text)) return { reply: "Kept. Nothing was deleted." };
  }

  const ctxCodes = contextCodes.length ? contextCodes : quotedText ? [...new Set(String(quotedText).match(/\b[AT]\d{1,6}\b/g) || [])] : [];
  const cmd = await command(text, v, ctxCodes);
  if (cmd) {
    if (cmd.pendingDelete) await setState({ ...state, pendingDelete: { ids: cmd.pendingDelete, events: [], at: Date.now() } });
    return { reply: cmd.reply, codes: cmd.codes || [] };
  }

  if (!aiReady()) return { reply: "I can only follow fixed commands right now (no AI key on the server). Send *help* for the list." };

  let input = text;
  if (quotedText) input = `(He is replying to this earlier message: ${String(quotedText).slice(0, 1200)})\n${text}`;
  if (state.unclear && fresh(state.unclear.at)) input = `EARLIER (not understood): ${state.unclear.text}\nNOW: ${input}`;

  let parsed;
  try {
    parsed = await understand(input, v);
  } catch (e) {
    console.error("[assistant] parse failed", e.message);
    return { reply: "I could not read that just now. Please send it again in a minute." };
  }

  const nothing = !["tasks", "events", "updates", "deletes", "replies", "memories", "event_updates", "event_deletes", "reads"].some((k) => parsed[k].length);
  if (parsed.chat && nothing) {
    await setState({ ...state, unclear: null });
    // Meta re-delivered an old message: answering an hours-old "kaise ho" helps nobody.
    if (stale) return { reply: "" };
    return { reply: await chatReply(input, v) };
  }

  const { lines, del, delEv, newPeople } = await apply(parsed, v);
  const out = [];
  const onlyReads = parsed.reads.length && lines.every((l) => !/^[➕✏️📅💬🧠👤✅]/u.test(l));
  if (lines.length) out.push(...(onlyReads ? [] : [`Done, Ankit.`]), ...lines);
  let next = { ...state, unclear: null };
  if (del.length || delEv.length) {
    const ask = askDelete(del, v, delEv);
    out.push(ask.reply);
    next.pendingDelete = { ids: ask.pendingDelete, events: ask.pendingEvents, at: Date.now() };
  }
  if (newPeople.length) {
    // One question at a time: the first unknown person
    const p = newPeople[0];
    next.pendingPerson = { name: p.name, tasks: p.tasks, at: Date.now() };
    out.push(
      (out.length ? "\n" : "") +
        `Who is *${p.name}*? They are not in your team yet.\nSend ${p.name}'s WhatsApp number and I will add them and send:\n${p.tasks.map((t) => "• " + t.title).join("\n")}\n_Or reply *me* to keep it yourself, or *cancel*._`
    );
  }
  if (parsed.unclear.length) {
    out.push((out.length ? "\n" : "") + `I could not place this – who is it for, or when?\n• ${parsed.unclear.join("\n• ")}`);
    next.unclear = { text, at: Date.now() };
  }
  await setState(next);
  if (!out.length) return { reply: parsed.chat ? await chatReply(input, v) : `I did not find anything to change. Send *help* to see what I can do.` };
  return { reply: out.join("\n") };
}

/**
 * Structured changes from a connector or MCP client (no AI needed – the caller already knows what it wants).
 * Same shape the AI returns: { tasks, events, updates, deletes, replies, memories }.
 * Deletes here are immediate: the caller asked for them explicitly.
 */
export async function applyParsed(parsed = {}) {
  const v = await D.loadView();
  const p = { ...parsed };
  for (const k of LISTS) if (!Array.isArray(p[k])) p[k] = [];
  const { lines, del, delEv, newPeople } = await apply(p, v);
  for (const m of del) {
    await D.deleteTask(m);
    lines.push(`🗑 ${label(v, m)} – deleted`);
  }
  for (const e of delEv) {
    await D.deleteEvent(e.id);
    lines.push(`🗑 📅 ${e.title} – deleted from the calendar`);
  }
  for (const n of newPeople) lines.push(`⚠️ ${n.name} is not in the team – add a phone number to give them a task`);
  if (p.unclear.length) lines.push(...p.unclear.map((u) => "⚠️ " + u));
  return { ok: true, lines };
}

/** Tasks as plain objects for connectors. */
export async function listTasks({ status = "open", who = "" } = {}) {
  const v = await D.loadView();
  const name = who ? D.matchName(who, v.TEAM) || who : "";
  return v.M.filter((m) => (status === "all" ? true : status === "done" ? m.status === "done" : v.open(m)))
    .filter((m) => !name || (name === "Ankit" ? !v.isTeam(m) : m.with === name))
    .sort(v.ord)
    .map((m) => ({
      code: v.code(m),
      title: m.title,
      next: m.next || "",
      who: v.isTeam(m) ? m.with : "Ankit",
      kind: v.kindOf(m),
      area: m.area || "",
      date: m.date || "",
      priority: m.p || "P2",
      status: m.status,
      late: Boolean(v.late(m)),
      sent: m.sent !== false,
      last_note: String(m.notes || "").split("\n")[0] || "",
    }));
}
