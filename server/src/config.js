import dotenv from "dotenv";

// Never load the real server/.env while tests run (node --test sets NODE_TEST_CONTEXT in test processes):
// a test must not reach the real WhatsApp number, AI account or database.
if (!process.env.NODE_TEST_CONTEXT && process.env.NODE_ENV !== "test") dotenv.config();

const bool = (v, d = false) => (v === undefined || v === "" ? d : /^(1|true|yes|on)$/i.test(String(v)));
const digits = (v) => String(v || "").replace(/\D/g, "");

export const cfg = {
  port: Number(process.env.PORT || 8080),
  publicUrl: process.env.PUBLIC_URL || "",
  mongoUri: process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/ankitdesk",
  deskPassword: process.env.DESK_PASSWORD || "",
  openAccess: bool(process.env.DESK_OPEN), // testing only: any password signs in. Never set this in production.
  jwtSecret: process.env.JWT_SECRET || "",
  jwtTtl: process.env.JWT_TTL || "30d",
  wa: {
    phoneNumberId: process.env.WA_PHONE_NUMBER_ID || "",
    token: process.env.WA_ACCESS_TOKEN || "",
    verifyToken: process.env.WA_VERIFY_TOKEN || "",
    appSecret: process.env.WA_APP_SECRET || "",
    graph: process.env.WA_GRAPH_VERSION || "v21.0",
    templateName: process.env.WA_TEMPLATE_NAME || "",
    templateLang: process.env.WA_TEMPLATE_LANG || "en",
    // What fills the template's {{1}}, {{2}} … in order: "name" (the person's name), "count" (number of tasks).
    // task_update ("Hello {{1}}. You have a new task update …") takes just: name
    templateParams: (process.env.WA_TEMPLATE_PARAMS || "name,count").split(",").map((x) => x.trim()).filter(Boolean),
  },
  autoClose: bool(process.env.AUTO_CLOSE, true),
  thankYou: bool(process.env.THANK_YOU_REPLY, false),
  connectorToken: process.env.CONNECTOR_TOKEN || "",
  anthropicKey: process.env.ANTHROPIC_API_KEY || "",
  anthropicModel: process.env.ANTHROPIC_MODEL || "claude-sonnet-5-5",

  // ---------- AI assistant on WhatsApp (ported from the Love chatbot) ----------
  assistant: {
    name: process.env.ASSISTANT_NAME || "Love",
    // Ankit's own WhatsApp number. Messages from it are instructions to the assistant, not team replies.
    // If blank, the number saved in Desk (People > "Your number", config.myph) is used.
    ownerPhone: digits(process.env.OWNER_PHONE),
    // OpenAI: needed for voice notes (Whisper). Also used for understanding messages when no Anthropic key is set.
    openaiKey: process.env.OPENAI_API_KEY || "",
    openaiModel: process.env.OPENAI_MODEL || "gpt-4o-mini",
    transcribeModel: process.env.TRANSCRIBE_MODEL || "whisper-1",
    // "anthropic" | "openai" | "" (auto: Anthropic when its key is set, else OpenAI)
    provider: (process.env.AI_PROVIDER || "").toLowerCase(),
    // A task the assistant gives to a team member goes out on WhatsApp at once (Desk shows it as sent).
    autoSend: bool(process.env.AUTO_SEND, true),
    // Done / Working / Remark buttons under a single-task message
    buttons: bool(process.env.TASK_BUTTONS, true),
    // Ankit hears every team update the moment it lands
    notifyOwner: bool(process.env.NOTIFY_OWNER, true),
  },

  // ---------- Hosting ----------
  // On Vercel the server sleeps when idle and work after a response can be cut off, so the webhook
  // finishes its work before answering Meta, and the schedule is driven by Vercel Cron (/api/cron).
  onVercel: Boolean(process.env.VERCEL),
  webhookSync: bool(process.env.WEBHOOK_SYNC, Boolean(process.env.VERCEL)),
  // Secret for /api/cron. Vercel Cron sends it as "Authorization: Bearer <CRON_SECRET>" when the variable is set.
  cronSecret: process.env.CRON_SECRET || "",

  // ---------- Daily schedule (IST) ----------
  schedule: {
    // true = a timer inside the server (always-on hosts). "cron" or false = only /api/cron runs it (Vercel).
    on: bool(process.env.SCHEDULER, !process.env.VERCEL),
    timezone: "Asia/Kolkata",
    workDays: process.env.WORK_DAYS || "mon-sat",
    briefTime: process.env.BRIEF_TIME ?? "09:00", // morning brief to Ankit ("" = off)
    wrapTime: process.env.WRAP_TIME ?? "19:00", // evening wrap to Ankit ("" = off)
    remindTimes: process.env.REMIND_TIMES ?? "12:00", // team reminders, Desk's cadence rules ("" = off)
    eventLeadMin: Number(process.env.EVENT_REMIND_MIN || 15), // calendar items with a time: ping Ankit this many minutes before (0 = off)
  },
};

export function checkConfig() {
  const missing = [];
  if (cfg.openAccess) console.warn("DESK_OPEN=1 – PASSWORD PROTECTION IS OFF: any password signs in. Testing only; remove it before deploying.");
  if (!cfg.deskPassword && !cfg.openAccess) missing.push("DESK_PASSWORD");
  if (!cfg.jwtSecret || cfg.jwtSecret.length < 32) missing.push("JWT_SECRET (32+ characters)");
  if (missing.length) {
    console.error("Missing settings in server/.env: " + missing.join(", "));
    process.exit(1);
  }
  if (!cfg.wa.token || !cfg.wa.phoneNumberId) console.warn("WhatsApp not configured – Desk will fall back to opening WhatsApp on the phone.");
  if (!cfg.wa.appSecret) console.warn("WA_APP_SECRET not set – webhook signatures will NOT be checked. Set it before going live.");
  if (!cfg.anthropicKey && !cfg.assistant.openaiKey) console.warn("No ANTHROPIC_API_KEY or OPENAI_API_KEY – the WhatsApp assistant understands only fixed commands (help, list, T95 done …).");
  if (!cfg.assistant.openaiKey) console.warn("No OPENAI_API_KEY – voice notes cannot be transcribed.");
  if (!cfg.schedule.on && !cfg.cronSecret) console.warn("Schedule runs only from /api/cron, but CRON_SECRET is not set – the brief, wrap and reminders will not run. Set CRON_SECRET.");
}
