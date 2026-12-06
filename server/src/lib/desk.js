/**
 * Desk's own rules, on the server.
 *
 * The Desk UI (client/public/legacy/desk.js) keeps its data in the generic store:
 *   matters (tasks), events (calendar), config/main (team, phones, areas, seq …).
 * Everything here reads and writes those records in exactly the shape the UI writes them,
 * so a task added from WhatsApp is indistinguishable from one added on the Today screen,
 * and every open Desk tab shows it within a second (store → bus → /api/stream).
 *
 * Helpers marked "same as Desk" are ports of the functions with the same name in desk.js.
 */
import * as store from "./store.js";
import { cfg as serverCfg } from "../config.js";

export const TZ = "Asia/Kolkata";
export const DEF_AREAS = ["EPC", "Ryan", "Sudhir", "Other clients", "Litigation", "HoldPoint", "Neha Enterprises", "Minenii", "Firm", "Money", "Personal"];
export const BASE_TEAM = ["Praveen", "Gursimer", "Sachin", "Piyush", "CA Manish", "Vaibhav", "Himanshu", "Pulkit", "Jitender", "Nitin"];
export const ETYPES = ["Reminder", "Hearing", "Visit", "Meeting", "Session", "Deadline", "Call", "Personal"];

/* ---------- dates (IST, same formats as Desk) ---------- */
const pad = (n) => String(n).padStart(2, "0");
export const today = (d = new Date()) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
export function clock(d = new Date()) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", { timeZone: TZ, hour: "2-digit", minute: "2-digit", hourCycle: "h23", weekday: "short" })
      .formatToParts(d)
      .map((x) => [x.type, x.value])
  );
  return { H: +p.hour, M: +p.minute, hm: `${p.hour}:${p.minute}`, weekday: p.weekday.toLowerCase().slice(0, 3) };
}
const at12 = (s) => {
  const [y, m, d] = String(s).split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d, 12));
};
export const okDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ""));
export const addD = (s, n) => {
  const t = at12(s);
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
};
export const addMo = (s) => {
  const t = at12(s);
  const day = t.getUTCDate();
  t.setUTCDate(1);
  t.setUTCMonth(t.getUTCMonth() + 1);
  const last = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 0)).getUTCDate();
  t.setUTCDate(Math.min(day, last));
  return t.toISOString().slice(0, 10);
};
export const days = (s, T = today()) => Math.round((at12(s) - at12(T)) / 864e5);
export const fmtD = (s) => at12(s).toLocaleDateString("en-IN", { timeZone: "UTC", day: "numeric", month: "short" });
export const fmtW = (s) => at12(s).toLocaleDateString("en-IN", { timeZone: "UTC", weekday: "short", day: "numeric", month: "short" });
export const weekdayName = (s) => at12(s).toLocaleDateString("en-IN", { timeZone: "UTC", weekday: "long" });

/* ---------- config, team, phones ---------- */
export const digits = (p) => String(p || "").replace(/\D/g, "");
export async function deskConfig() {
  const c = await store.get("config", "main");
  return (c && c.data) || {};
}
export const teamOf = (c) => [...new Set([...BASE_TEAM, ...((c && c.people) || [])])];
export const areasOf = (c) => (Array.isArray(c.areas) && c.areas.length ? c.areas : DEF_AREAS);
export const phoneOf = (c, name) => digits(((c && c.phones) || {})[name]);
export function nameByPhone(c, phone) {
  const d = digits(phone);
  const hit = Object.entries((c && c.phones) || {}).find(([, v]) => digits(v) && digits(v) === d);
  return hit ? hit[0] : "";
}
/** Ankit's own number: OWNER_PHONE, else the "Your number" saved in Desk. */
export const ownerPhone = (c) => serverCfg.assistant.ownerPhone || digits(c && c.myph);

/** "manish", "CA Manish ji", "praveen" → the exact name Desk uses, or "". "me" → "Ankit". */
export function matchName(raw, names) {
  const n = String(raw || "").trim().toLowerCase().replace(/\s+(ji|sir)$/, "").replace(/^@/, "");
  if (!n) return "";
  if (["ankit", "me", "myself", "self", "mujhe", "main", "i"].includes(n)) return "Ankit";
  const bare = (x) => x.toLowerCase().replace(/^(ca|cs|adv\.?|mr\.?|mrs\.?|ms\.?|dr\.?)\s+/, "");
  return names.find((x) => x.toLowerCase() === n) || names.find((x) => bare(x) === bare(n)) || names.find((x) => bare(x).startsWith(bare(n)) && bare(n).length >= 3) || "";
}

/* ---------- tasks (collection "matters") ---------- */
export async function allTasks() {
  return (await store.list("matters")).map((r) => ({ id: r.id, ...r.data }));
}
export async function allEvents() {
  return (await store.list("events")).map((r) => ({ id: r.id, ...r.data }));
}
export const isOpen = (m) => m.status === "open";
/** Same as Desk's bcode(): T95 (team) / A95 (Ankit) / #<id> for a task without a number. */
export const codeOf = (m, team) => (m.no ? (team.includes(m.with) ? "T" : "A") + m.no : "#" + m.id);
export function byCode(all, code) {
  code = String(code || "").trim().replace(/[.,!?:]+$/, "");
  if (code.startsWith("#")) return all.find((m) => m.id === code.slice(1)) || null;
  const no = Number(code.replace(/^[AT]/i, ""));
  return no ? all.find((m) => Number(m.no) === no) || null : null;
}

const noteLine = (T, text, old) => fmtD(T) + ": " + text + (old ? "\n" + old : "");
const stamp = () => new Date().toISOString();

/** Next task number – Desk's ensureNos() rule: one above the highest number used or reserved. */
async function nextNo() {
  const [c, all] = [await deskConfig(), await allTasks()];
  const n = Math.max(+c.seq || 0, ...all.map((m) => +m.no || 0)) + 1;
  if (await store.get("config", "main")) await store.update("config", "main", { seq: n });
  else await store.set("config", "main", { seq: n });
  return n;
}

/** An unrecognised area on a task that carries a rupee figure is Money, not the fallback area. */
const moneyArea = (c, v) => (Math.round(+v.amt) > 0 ? areasOf(c).find((a) => /^money$/i.test(a)) : "") || "";

/** Adds a task in the exact shape Desk's "Add" (addAll) writes. */
export async function addTask(v, { via = "WhatsApp" } = {}) {
  const c = await deskConfig();
  const team = teamOf(c);
  const T = today();
  const who = team.includes(v.with) ? v.with : "Ankit";
  const m = {
    title: String(v.title || "").trim().slice(0, 140),
    next: String(v.next || ""),
    area: areasOf(c).includes(v.area) ? v.area : moneyArea(c, v) || areasOf(c)[areasOf(c).length - 1],
    amt: Math.round(+v.amt) || 0,
    with: who,
    kind: v.kind === "call" ? "call" : "effort",
    sent: !team.includes(who),
    contact: String(v.contact || ""),
    date: okDate(v.date) ? v.date : "",
    p: v.p === "P1" ? "P1" : "P2",
    recur: "",
    status: "open",
    notes: noteLine(T, "added via " + via),
    updated: stamp(),
    no: await nextNo(),
  };
  if (v.wait) Object.assign(m, { wait: v.wait, next: m.next || "Check with " + v.wait });
  const r = await store.add("matters", m);
  return { id: r.id, ...m };
}

/** Merge fields into a task and put a dated line on top of its notes (Desk's progress log). */
export async function patchTask(m, patch, note) {
  const T = today();
  const p = { ...patch, updated: stamp() };
  if (note) p.notes = noteLine(T, note, m.notes);
  await store.update("matters", m.id, p);
  Object.assign(m, p);
  return m;
}

/** Same as Desk's finish(): a recurring task rolls to its next date, anything else is closed. */
export async function closeTask(m, note = "done") {
  const T = today();
  if (m.recur) {
    const base = m.date && m.date > T ? m.date : T;
    const nd = m.recur === "daily" ? addD(base, 1) : m.recur === "weekly" ? addD(base, 7) : addMo(base);
    await patchTask(m, { date: nd }, note);
    return { rolled: nd };
  }
  await patchTask(m, { status: "done" }, note);
  return { closed: true };
}

export const reopenTask = (m, note = "reopened") => patchTask(m, { status: "open" }, note);
export const holdTask = (m, till, why = "") =>
  patchTask(m, { hold: till, holdWhy: why }, "on hold" + (why ? " – " + why : "") + ", check " + fmtD(till));
export const deleteTask = (m) => store.remove("matters", m.id);

export async function addEvent(v) {
  const c = await deskConfig();
  const e = {
    title: String(v.title || "").trim(),
    date: v.date,
    time: /^\d{2}:\d{2}$/.test(v.time || "") ? v.time : "",
    type: ETYPES.includes(v.type) ? v.type : "Meeting",
    area: areasOf(c).includes(v.area) ? v.area : "",
    where: String(v.where || ""),
    notes: String(v.notes || ""),
    updated: stamp(),
  };
  const r = await store.add("events", e);
  return { id: r.id, ...e };
}

export const patchEvent = (id, patch) => store.update("events", id, { ...patch, updated: stamp() });
export const deleteEvent = (id) => store.remove("events", id);

/** "9876543210", "+91 98765 43210", "098765 43210" → "919876543210"; "" if it is not a usable mobile number. */
export function normPhone(raw) {
  const m = String(raw || "").match(/\+?\d[\d\s-]{8,16}\d/);
  if (!m) return "";
  let d = digits(m[0]);
  if (d.length === 11 && d.startsWith("0")) d = d.slice(1);
  if (d.length === 10) d = "91" + d;
  return d.length >= 11 && d.length <= 15 ? d : "";
}
const titleCase = (n) => String(n).trim().replace(/\s+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());

/** Adds a team member the way Desk does (config.people + config.phones). Returns the name as stored. */
export async function addPerson(name, phone) {
  const c = await deskConfig();
  const n = BASE_TEAM.find((x) => x.toLowerCase() === String(name).trim().toLowerCase()) || titleCase(name);
  const people = BASE_TEAM.includes(n) ? c.people || [] : [...new Set([...(c.people || []), n])];
  const phones = { ...(c.phones || {}), [n]: digits(phone) };
  if (await store.get("config", "main")) await store.update("config", "main", { people, phones });
  else await store.set("config", "main", { people, phones });
  return n;
}

/* ---------- message wording (same as Desk) ---------- */
export const ji = (n) => {
  n = String(n || "").trim();
  if (!n) return "";
  if (/\s(ji)$/i.test(n)) return n.replace(/\s(ji)$/i, " Ji");
  if (/\b(sir|ma'?am|madam|bhaiya|didi)$/i.test(n)) return n;
  return n.replace(/^(CA|CS|Adv\.?|Mr\.?|Mrs\.?|Ms\.?|Dr\.?)\s+/i, "") + " Ji";
};
export const hi = (n) => "Hi" + (n ? " " + ji(n) : "") + ",";
const wds = (t) => String(t || "").toLowerCase().match(/[a-z₹0-9]{4,}/g) || [];
export const what = (m) => {
  const t = String(m.title || ""),
    n = String(m.next || "");
  if (!n || n === t) return t;
  const tw = new Set(wds(t));
  return wds(n).some((w) => tw.has(w)) ? n : t + ": " + n.charAt(0).toLowerCase() + n.slice(1);
};
const lc = (x) => x.charAt(0).toLowerCase() + x.slice(1);
export const taskLine = (m) => what(m) + (m.date ? ", by " + fmtW(m.date) : "") + (m.p === "P1" ? " (a bit urgent)" : "");
const nl = (arr, f, o = 0) => arr.map((m, i) => i + 1 + o + ". " + f(m)).join("\n\n");

/** The message a team member gets for new tasks – Desk's waLink() wording, with the task codes so replies match. */
export function newTasksText(n, items, team) {
  if (items.length > 1)
    return (
      hi(n) +
      " hope you're doing well.\n\nCould you please take these up when you get a chance:\n\n" +
      nl(items, (m) => taskLine(m) + " [" + codeOf(m, team) + "]") +
      "\n\nWhen one is done, just reply with its number and “done” (e.g. “1 done”).\n\nDo let me know once they're done, or if you need anything from my side. Thanks!"
    );
  const one = items[0],
    w = what(one);
  const verb = /^(finalise|finalize|file|prepare|share|send|get|collect|follow|coordinate|complete|pay|confirm|draft|check|ask|take|arrange|submit|review|update|deposit|recover|make)\b/i.test(w);
  return (
    hi(n) +
    " hope you're doing well.\n\n" +
    (verb ? "Could you please " + lc(taskLine(one)) : "Could you please take this up – " + taskLine(one)) +
    "? [" +
    codeOf(one, team) +
    "]\n\nDo let me know once it's done, or if you need anything from my side. Thanks!"
  );
}

/* ---------- views (same rules as Desk's Today / People screens) ---------- */
export class View {
  constructor(M, E, C, T = today()) {
    this.M = M;
    this.E = E;
    this.C = C;
    this.T = T;
    this.TEAM = teamOf(C);
  }
  isTeam = (m) => this.TEAM.includes(m.with);
  open = (m) => m.status === "open";
  kindOf = (m) => (m.kind === "call" ? "call" : "effort");
  late = (m) => this.open(m) && !m.hold && m.date && m.date < this.T;
  later = (m) => this.open(m) && !this.isTeam(m) && !!m.date && m.date > this.T;
  isGrowth = (m) => /^growth$/i.test(String(m.area || "").trim());
  mine = (k) =>
    this.M.filter((m) => this.open(m) && !this.isTeam(m) && !this.later(m) && !this.isGrowth(m) && !/potential/i.test(m.area || "") && (!k || this.kindOf(m) === k));
  team = () => this.M.filter((m) => this.open(m) && this.isTeam(m));
  laterL = () => this.M.filter(this.later).sort((a, b) => a.date.localeCompare(b.date));
  ord = (a, b) =>
    this.late(b) - this.late(a) ||
    (a.p === "P1" ? 0 : 1) - (b.p === "P1" ? 0 : 1) ||
    String(a.date || "9999").localeCompare(String(b.date || "9999")) ||
    String(a.title).localeCompare(String(b.title));
  code = (m) => codeOf(m, this.TEAM);
  shortCode = (m) => (m.no ? this.code(m) : "");
  dueTag = (m) =>
    m.date ? (this.late(m) ? " · " + -days(m.date, this.T) + " day" + (-days(m.date, this.T) > 1 ? "s" : "") + " late" : m.date === this.T ? " · due today" : " · due " + fmtD(m.date)) : "";
  cl = (m) => (this.shortCode(m) ? this.shortCode(m) + " " : "") + m.title + (m.next && m.next !== m.title && !this.isTeam(m) ? " → " + m.next : "");
  updToday = (m) => String(m.notes || "").startsWith(fmtD(this.T) + ":");
  doneToday = () => this.M.filter((m) => m.status === "done" && String(m.updated || "").slice(0, 10) === this.T);
  top3 = () => {
    const f = this.M.filter((m) => this.open(m) && m.focus && m.focus <= this.T && !this.isTeam(m));
    return (f.length ? f : this.mine().filter((m) => m.p === "P1").sort(this.ord)).slice(0, 3);
  };
  whoFor = (m) => {
    if (m.contact) return String(m.contact).split(/[,/&]| and /)[0].trim();
    const t = String(m.title || "").toLowerCase();
    return [...new Set([...this.TEAM, ...Object.keys(this.C.phones || {})])].find((n) => t.includes(String(n).toLowerCase())) || "";
  };
  by = (arr, f) => {
    const g = new Map();
    arr.forEach((x) => {
      const k = f(x) || "—";
      if (!g.has(k)) g.set(k, []);
      g.get(k).push(x);
    });
    return g;
  };
  // Reminder cadence – same as Desk's remDue()/remQueue()
  since = (d) => (d ? -days(String(d).slice(0, 10), this.T) : 99);
  cad = (n) => +((this.C.cadence || {})[n] || 2);
  lastAct = (m) => m.remAt || m.sentAt || String(m.updated || "").slice(0, 10) || this.T;
  remDue = (m) =>
    this.isTeam(m) &&
    this.open(m) &&
    m.sent !== false &&
    !this.updToday(m) &&
    (m.date ? m.date <= this.T : true) &&
    this.since(this.lastAct(m)) >= this.cad(m.with) &&
    (m.date && m.date <= this.T ? !m.remAt || this.since(m.remAt) >= Math.min(this.cad(m.with), 1) : true);
  remQueue = () => [...this.by(this.team().filter(this.remDue), (m) => m.with)];

  greet(H) {
    return H < 12 ? "Good morning" : H < 17 ? "Good afternoon" : "Good evening";
  }

  /** Same as Desk's msgBrief() – the morning brief. */
  brief(H, link) {
    const T = this.T;
    const t3 = this.top3(),
      ids = new Set(t3.map((m) => m.id));
    const L = [`${this.greet(H)}, Ankit – ${fmtW(T)}`];
    if (t3.length) L.push("", "⭐ *TOP 3*", ...t3.map((m) => this.cl(m) + this.dueTag(m)));
    const ev = this.E.filter((e) => e.date === T).sort((a, b) => (a.time || "").localeCompare(b.time || ""));
    if (ev.length) L.push("", "📅 *TODAY*", ...ev.map((e) => (e.time ? e.time + " " : "") + e.title + (e.where ? " – " + e.where : "")));
    const C = this.mine("call").filter((m) => !ids.has(m.id)).sort(this.ord),
      F = this.mine("effort").filter((m) => !ids.has(m.id)).sort(this.ord);
    if (C.length) {
      L.push("", `📞 *CALLS (${C.length})*`);
      C.slice(0, 8).forEach((m) => {
        let n = this.whoFor(m);
        if (n && String(m.title).toLowerCase().includes(n.toLowerCase())) n = "";
        L.push(`${this.shortCode(m) ? this.shortCode(m) + " " : ""}${n ? n + " – " : ""}${m.title}${m.area && !String(m.title).includes(m.area) ? " (" + m.area + ")" : ""}${this.dueTag(m)}`);
      });
      if (C.length > 8) L.push(`+${C.length - 8} more in Desk`);
    }
    if (F.length) {
      L.push("", `✍️ *EFFORT (${F.length})*`);
      F.slice(0, 5).forEach((m) => L.push(this.cl(m) + this.dueTag(m)));
      if (F.length > 5) L.push(`+${F.length - 5} more in Desk`);
    }
    const tm = this.team().filter((m) => m.date && m.date <= T);
    if (tm.length) {
      L.push("", "👥 *TEAM – DUE OR LATE*");
      [...this.by(tm, (m) => m.with)].forEach(([n, x]) =>
        L.push(`${n} – ` + x.sort(this.ord).map((m) => this.code(m) + (this.late(m) ? " (" + -days(m.date, T) + "d late)" : "")).join(", "))
      );
    }
    const ch = this.team().filter((m) => m.date && days(m.date, T) <= -2);
    if (ch.length) L.push("", "⚠️ *CHASE*", ...ch.slice(0, 5).map((m) => `${m.with} – ${this.cl(m)}${this.dueTag(m)}`));
    const lt = this.laterL().filter((m) => m.date === addD(T, 1));
    if (lt.length) L.push("", `⏳ Back tomorrow: ${lt.map(this.code).join(", ")}`);
    L.push("", "Reply here: “T95 done” · “T95 date fri” · or just tell me what to add." + (link ? "\nDesk: " + link : ""));
    return L.join("\n");
  }

  /** Same as Desk's msgWrap() – the evening wrap. */
  wrap(H, link) {
    const T = this.T;
    const d = this.doneToday();
    const L = [`${this.greet(H)}, Ankit – ${fmtW(T)}`, ""];
    L.push(d.length ? `✅ *DONE TODAY: ${d.length}* – ${d.map((m) => this.shortCode(m) || m.title).join(", ")}` : "Nothing closed today.");
    const still = [...this.top3(), ...this.mine("call").filter((m) => m.date && m.date <= T)].filter((m, i, a) => a.findIndex((x) => x.id === m.id) === i);
    if (still.length) {
      L.push("", "⏳ *STILL OPEN FROM TODAY*", ...still.slice(0, 8).map((m) => this.cl(m) + this.dueTag(m)));
      if (still.length > 8) L.push(`+${still.length - 8} more`);
    }
    const tp = [...this.by(this.team().concat(d.filter(this.isTeam)), (m) => m.with)];
    const silent = [],
      lines = [];
    tp.forEach(([n, x]) => {
      const c = x.filter((m) => m.status === "done").length,
        u = x.filter((m) => this.open(m) && this.updToday(m)).length,
        due = x.filter((m) => this.open(m) && m.date && m.date <= T && !this.updToday(m));
      if (c || u) lines.push(`${n} – ${c ? c + " closed" : ""}${c && u ? ", " : ""}${u ? u + " updated" : ""}`);
      if (due.length) silent.push(`${n} (${due.map(this.code).join(", ")})`);
    });
    if (lines.length || silent.length) {
      L.push("", "👥 *TEAM TODAY*", ...lines);
      if (silent.length) L.push("No update: " + silent.join(", "));
    }
    const tmr = addD(T, 1),
      ev = this.E.filter((e) => e.date === tmr).sort((a, b) => (a.time || "").localeCompare(b.time || ""));
    const tb = this.M.filter((m) => this.open(m) && !this.isTeam(m) && m.date === tmr);
    if (ev.length || tb.length) L.push("", "➡️ *TOMORROW FIRST*", ...ev.slice(0, 3).map((e) => (e.time ? e.time + " " : "") + e.title), ...tb.slice(0, 3).map(this.cl));
    if (link) L.push("", "Desk: " + link);
    return L.join("\n");
  }

  /** The follow-up a team member gets – Desk's mixedLink() wording for tasks already sent. */
  reminderText(n, items) {
    const again = items.some((m) => (m.rem || 0) >= 1),
      p1 = items.length > 1;
    const lead = again
      ? p1
        ? "Just following up again on these – could you let me know where they stand?"
        : "Just following up again on this – could you let me know where it stands?"
      : p1
        ? "Just wanted to check how these are going:"
        : "Just wanted to check how this is going:";
    const dueTxt = (m) => (m.date ? (this.late(m) ? " – was due " + fmtD(m.date) : " – due " + fmtD(m.date)) : "");
    return (
      hi(n) +
      " hope all is well.\n\n" +
      lead +
      "\n\n" +
      nl(items.sort(this.ord), (m) => what(m) + dueTxt(m) + " [" + this.code(m) + "]") +
      "\n\nA quick update, or a date by when we can expect " +
      (p1 ? "these" : "it") +
      ", would really help. You can reply like “1 done, 2 working”. Thanks!"
    );
  }
}

export async function loadView(T = today()) {
  return new View(await allTasks(), await allEvents(), await deskConfig(), T);
}
