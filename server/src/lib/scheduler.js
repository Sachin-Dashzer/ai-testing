/**
 * The assistant's day, in IST (from the Love chatbot's scheduler, on Desk's data and Desk's rules):
 *   BRIEF_TIME    morning brief to Ankit   – the same text as Desk's "Morning" brief button
 *   WRAP_TIME     evening wrap to Ankit    – the same text as Desk's "Evening wrap" button
 *   REMIND_TIMES  team reminders           – only people Desk's own cadence says are due (People > "every 2d"),
 *                                            recorded exactly like tapping "Remind" in Desk
 *   EVENT_REMIND_MIN  calendar items with a time: a ping to Ankit that many minutes before
 *
 * A plain one-minute timer (no extra package). Each slot is claimed in the store before it runs,
 * so a restart or a second server never sends the same thing twice.
 */
import { cfg } from "../config.js";
import * as D from "./desk.js";
import * as store from "./store.js";
import { sendTasks, toOwner, waReady } from "./whatsapp.js";

const DAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
const LATE_OK_MIN = 59; // a slot still runs up to this many minutes late (a restart, or a cron that fires every few minutes)

export function workDay(spec, weekday) {
  const set = new Set();
  for (const part of String(spec || "").toLowerCase().split(",")) {
    const [a, b] = part.trim().split("-").map((x) => DAYS.indexOf(x.slice(0, 3)));
    if (a < 0) continue;
    if (b === undefined || b < 0) set.add(DAYS[a]);
    else for (let i = a, n = (b - a + 7) % 7; n >= 0; n--, i = (i + 1) % 7) set.add(DAYS[i]);
  }
  return set.has(weekday);
}

const minutes = (hm) => {
  const m = String(hm || "").trim().match(/^(\d{1,2}):(\d{2})$/);
  return m ? +m[1] * 60 + +m[2] : null;
};

/** Claim a slot once per day. Returns false if it already ran (here or on another server). */
async function claim(key) {
  if (await store.get("_jobs", key)) return false;
  await store.set("_jobs", key, { at: new Date().toISOString() });
  return true;
}

export async function sendBrief(kind = "brief", at = new Date()) {
  const c = await D.deskConfig();
  const owner = D.ownerPhone(c);
  if (!owner) return "no owner number";
  const v = await D.loadView(D.today(at));
  const H = D.clock(at).H;
  const text = kind === "wrap" ? v.wrap(H, cfg.publicUrl) : v.brief(H, cfg.publicUrl);
  await toOwner(owner, text);
  return "sent";
}

/** Team reminders on Desk's cadence – same queue as Desk's "Reminders due" panel. */
export async function sendReminders() {
  if (!waReady()) return [];
  const v = await D.loadView();
  const done = [];
  const T = v.T;
  for (const [n, items] of v.remQueue()) {
    const phone = D.phoneOf(v.C, n);
    if (!phone) continue;
    try {
      await sendTasks({ phone, name: n, text: v.reminderText(n, items), taskCodes: items.map(v.code), kind: "reminder" });
    } catch (e) {
      console.error(`[schedule] reminder to ${n} failed:`, e.message);
      continue;
    }
    // Same record as Desk's logSend(): reminder count, date, history
    for (const m of items) {
      const k = (m.rem || 0) + 1;
      await D.patchTask(m, { sent: true, rem: k, remAt: T }, `reminder ${k} sent on WhatsApp (via bot)`);
    }
    const c = await D.deskConfig();
    const lg = { ...(c.remlog || {}) };
    lg[n] = [T, ...(lg[n] || []).filter((d) => d !== T)].slice(0, 12);
    await store.update("config", "main", { reminded: { ...(c.reminded || {}), [n]: T }, remlog: lg });
    done.push(`${n} (${items.length})`);
  }
  if (done.length && cfg.assistant.notifyOwner) {
    const owner = D.ownerPhone(await D.deskConfig());
    if (owner) await toOwner(owner, `🔔 Reminders sent: ${done.join(", ")}.`);
  }
  return done;
}

/** Calendar items with a time today: ping Ankit shortly before. */
async function eventPings(now) {
  const lead = cfg.schedule.eventLeadMin;
  if (!lead) return;
  const c = await D.deskConfig();
  const owner = D.ownerPhone(c);
  if (!owner) return;
  const T = D.today();
  for (const e of await D.allEvents()) {
    if (e.date !== T || !e.time) continue;
    const left = minutes(e.time) - now;
    if (left < 0 || left > lead) continue;
    if (!(await claim(`${T}|event|${e.id}|${e.time}`))) continue;
    await toOwner(owner, `⏰ In ${left} min – ${e.time} ${e.title}${e.where ? " · " + e.where : ""}`);
  }
}

/** Runs whatever is due now. Called every minute by the in-server timer, or by Vercel Cron through /api/cron. */
export async function tick(at = new Date()) {
  const s = cfg.schedule;
  const ran = [];
  const c = D.clock(at);
  const now = c.H * 60 + c.M;
  const T = D.today(at);
  await eventPings(now).catch((e) => console.error("[schedule] event pings", e.message));
  if (!workDay(s.workDays, c.weekday)) return ran;
  const slots = [
    [s.briefTime, "brief", () => sendBrief("brief", at)],
    [s.wrapTime, "wrap", () => sendBrief("wrap", at)],
    ...String(s.remindTimes || "")
      .split(",")
      .map((t) => [t.trim(), "remind", sendReminders]),
  ];
  for (const [hm, job, fn] of slots) {
    const m = minutes(hm);
    if (m === null || now < m || now - m > LATE_OK_MIN) continue;
    if (!(await claim(`${T}|${job}@${hm.trim()}`))) continue;
    try {
      await fn();
      ran.push(`${job}@${hm.trim()}`);
      console.log(`[schedule] ${job}@${hm} ran`);
    } catch (e) {
      console.error(`[schedule] ${job}@${hm} failed`, e);
      ran.push(`${job}@${hm.trim()} FAILED: ${e.message}`);
    }
  }
  return ran;
}

let timer = null;
export function startScheduler() {
  if (timer) return;
  if (!cfg.schedule.on) return console.log("[schedule] in-server timer off – the day runs from /api/cron (Vercel Cron)");
  const s = cfg.schedule;
  timer = setInterval(() => tick().catch((e) => console.error("[schedule]", e)), 60 * 1000);
  timer.unref();
  console.log(`[schedule] on (${s.workDays}, IST): brief ${s.briefTime || "off"}, wrap ${s.wrapTime || "off"}, team reminders ${s.remindTimes || "off"}, calendar pings ${s.eventLeadMin || "off"} min before`);
}
