#!/usr/bin/env node
/**
 * Ankit Desk – full health check
 * ==============================
 * Checks every function and feature of Ankit Desk and prints PASS / FAIL / WARN / SKIP for each.
 *
 *   npm run check                         (from the project root, or: cd server && node scripts/check-desk.mjs)
 *       SELF-TEST. Starts the real server in-process against a throwaway MongoDB (mongodb-memory-server),
 *       with WhatsApp and the AI faked. Nothing is sent to anyone, no AI credits are used, your real
 *       database is never touched. Tests: server + UI files, login and security, the data API the Desk
 *       screens use (incl. live updates), AI suggestions, sending from Desk, team replies (rules, AI,
 *       buttons, remarks, voice, duplicates, unknown numbers), Ankit's WhatsApp assistant (commands,
 *       add / update / hand over / calendar / delete / chat / memory / voice / swipe-reply / follow-up),
 *       the daily schedule, the REST connector and the MCP connector. Also checks server/.env (as warnings).
 *
 *   npm run check -- --live https://desk.phmgindia.com
 *       LIVE CHECK of the deployed server, READ-ONLY (nothing is created or sent): health, UI, login,
 *       data, owner number, team phone numbers, AI + WhatsApp switched on, webhook verification, MCP and
 *       REST connector, plus whether the keys in server/.env really work: Meta (phone number, template),
 *       OpenAI, Anthropic and MongoDB.
 *
 *   npm run check -- --config             only check server/.env
 *
 * Options:  --mongo <uri>   use this MongoDB for the self-test instead of the in-memory one
 *                           (its database name must contain "test" or "check" – a safety guard)
 *           --env <file>    .env file to read (default: server/.env)
 *           --password <p>  Desk password for --live (default: DESK_PASSWORD from the .env file)
 *           --verbose       print the error stack for failures
 *
 * Exit code 0 = everything passed, 1 = at least one FAIL.
 * Needs: Node 20+, and `npm run setup` done (the self-test uses the server's dev dependency mongodb-memory-server,
 * which downloads a MongoDB binary the first time it runs).
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SERVER = path.resolve(HERE, "..");
const ROOT = path.resolve(SERVER, "..");

/* ------------------------------------------------------------------ CLI */
const argv = process.argv.slice(2);
const opt = (name) => {
  const i = argv.indexOf("--" + name);
  return i >= 0 ? argv[i + 1] || true : undefined;
};
const MODE = opt("live") ? "live" : argv.includes("--config") ? "config" : "self";
const VERBOSE = argv.includes("--verbose");
const ENV_FILE = path.resolve(process.cwd(), typeof opt("env") === "string" ? opt("env") : path.join(SERVER, ".env"));

/* ------------------------------------------------------------------ output */
const C = process.stdout.isTTY ? { g: "\x1b[32m", r: "\x1b[31m", y: "\x1b[33m", d: "\x1b[2m", b: "\x1b[1m", x: "\x1b[0m" } : { g: "", r: "", y: "", d: "", b: "", x: "" };
const results = [];
let section = "";
const head = (s) => {
  section = s;
  console.log(`\n${C.b}${s}${C.x}`);
};
class Skip extends Error {}
class Warn extends Error {}
const skip = (why) => {
  throw new Skip(why);
};
const warn = (why) => {
  throw new Warn(why);
};
async function check(name, fn) {
  const t = Date.now();
  let status = "PASS",
    info = "";
  try {
    const r = await fn();
    if (typeof r === "string") info = r;
  } catch (e) {
    if (e instanceof Skip) (status = "SKIP"), (info = e.message);
    else if (e instanceof Warn) (status = "WARN"), (info = e.message);
    else {
      status = "FAIL";
      info = e.message;
      if (VERBOSE) info += "\n" + e.stack;
    }
  }
  const col = { PASS: C.g, FAIL: C.r, WARN: C.y, SKIP: C.d }[status];
  console.log(`  ${col}${status.padEnd(4)}${C.x} ${name}${info ? `${C.d} – ${info}${C.x}` : ""}${C.d} (${Date.now() - t} ms)${C.x}`);
  results.push({ section, name, status, info });
  return status === "PASS";
}
const ok = (cond, msg) => {
  if (!cond) throw new Error(msg);
};
const eq = (a, b, msg) => {
  if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${msg}: expected ${JSON.stringify(b)}, got ${JSON.stringify(a)}`);
};
const has = (text, part, msg) => ok(String(text || "").includes(part), `${msg}: “${part}” not found in “${String(text || "").slice(0, 160)}”`);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function waitFor(fn, what, ms = 5000) {
  const end = Date.now() + ms;
  let last;
  while (Date.now() < end) {
    last = await fn();
    if (last) return last;
    await sleep(50);
  }
  throw new Error("timed out waiting for " + what);
}

/* ------------------------------------------------------------------ .env */
function readEnv(file) {
  if (!fs.existsSync(file)) return null;
  const out = {};
  for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (!m) continue;
    let v = m[2];
    if (/^(['"]).*\1$/.test(v)) v = v.slice(1, -1);
    else v = v.replace(/\s+#.*$/, "");
    out[m[1]] = v;
  }
  return out;
}

async function configChecks(env, { strict }) {
  head("Settings (server/.env)");
  const bad = strict ? (m) => { throw new Error(m); } : warn;
  if (!env) {
    await check("server/.env exists", () => (strict ? bad(`not found: ${ENV_FILE} – copy server/.env.example`) : skip(`not found: ${ENV_FILE}`)));
    return;
  }
  const v = (k) => String(env[k] || "").trim();
  const placeholder = (k) => /change-this|example|xxxx|EAAG\.\.\.|^123456789012345$/i.test(v(k));
  const isOn = (k, d) => (v(k) === "" ? d : /^(1|true|yes|on)$/i.test(v(k)));
  await check("DESK_PASSWORD is set (not the example)", () => (!v("DESK_PASSWORD") || placeholder("DESK_PASSWORD") ? bad("set a real password") : v("DESK_PASSWORD").length < 8 ? bad("use at least 8 characters") : ""));
  await check("JWT_SECRET has 32+ random characters", () => (v("JWT_SECRET").length < 32 || placeholder("JWT_SECRET") ? bad("needs 32+ random characters") : ""));
  await check("MONGODB_URI looks like a MongoDB address", () => (!/^mongodb(\+srv)?:\/\//.test(v("MONGODB_URI")) || /USER:PASSWORD|xxxxx/.test(v("MONGODB_URI")) ? bad("set your Atlas connection string") : ""));
  await check("PUBLIC_URL is an https address", () => (!/^https:\/\/[^/]+/.test(v("PUBLIC_URL")) || /example\.com/.test(v("PUBLIC_URL")) ? bad("Meta needs https; set your real address") : ""));
  const waAny = ["WA_PHONE_NUMBER_ID", "WA_ACCESS_TOKEN"].some((k) => v(k) && !placeholder(k));
  await check("WhatsApp: phone number ID + access token", () => (!waAny ? bad("WhatsApp is off – Desk falls back to opening WhatsApp on the phone") : !/^\d{10,20}$/.test(v("WA_PHONE_NUMBER_ID")) ? bad("WA_PHONE_NUMBER_ID should be digits only") : v("WA_ACCESS_TOKEN").length < 50 ? bad("WA_ACCESS_TOKEN looks too short") : ""));
  await check("WhatsApp: verify token set", () => (!v("WA_VERIFY_TOKEN") || placeholder("WA_VERIFY_TOKEN") ? bad("set WA_VERIFY_TOKEN and enter the same word in Meta") : ""));
  await check("WhatsApp: app secret set (webhook signatures checked)", () => (!v("WA_APP_SECRET") || placeholder("WA_APP_SECRET") ? bad("without it anyone could post fake replies to the webhook") : ""));
  await check("WhatsApp: template for the closed 24-hour window", () => (!v("WA_TEMPLATE_NAME") ? bad("WA_TEMPLATE_NAME empty – first messages to someone who has not written in 24 h will fail") : ""));
  await check("AI key present (Anthropic or OpenAI)", () => (!v("ANTHROPIC_API_KEY") && !v("OPENAI_API_KEY") ? bad("no AI key – the assistant only understands fixed commands") : ""));
  await check("OpenAI key present (voice notes)", () => (!v("OPENAI_API_KEY") ? bad("voice notes cannot be transcribed without OPENAI_API_KEY") : !/^sk-/.test(v("OPENAI_API_KEY")) ? bad("OPENAI_API_KEY should start with sk-") : ""));
  await check("Anthropic key format", () => (!v("ANTHROPIC_API_KEY") ? skip("not set") : !/^sk-ant-/.test(v("ANTHROPIC_API_KEY")) ? bad("ANTHROPIC_API_KEY should start with sk-ant-") : ""));
  await check("AI_PROVIDER matches the keys", () => {
    const p = v("AI_PROVIDER").toLowerCase();
    if (!p) return "automatic";
    if (!["anthropic", "openai"].includes(p)) bad("use anthropic, openai or leave blank");
    if (p === "anthropic" && !v("ANTHROPIC_API_KEY")) bad("AI_PROVIDER=anthropic but no ANTHROPIC_API_KEY");
    if (p === "openai" && !v("OPENAI_API_KEY")) bad("AI_PROVIDER=openai but no OPENAI_API_KEY");
  });
  await check("OWNER_PHONE (Ankit's own number) format", () => (!v("OWNER_PHONE") ? skip("blank – Desk's People > “Your number” is used; the live check confirms it is saved") : !/^\d{11,15}$/.test(v("OWNER_PHONE").replace(/\D/g, "")) ? bad("country code + number, digits only, e.g. 919876543210") : ""));
  await check("CONNECTOR_TOKEN for MCP / REST", () => (!v("CONNECTOR_TOKEN") ? skip("not set – the claude.ai connector and REST API are off") : placeholder("CONNECTOR_TOKEN") || v("CONNECTOR_TOKEN").length < 24 ? bad("use a long random token (24+ characters)") : ""));
  await check("Schedule times are HH:MM", () => {
    const wrong = ["BRIEF_TIME", "WRAP_TIME", "REMIND_TIMES"].flatMap((k) => v(k).split(",").map((t) => t.trim()).filter((t) => t && !/^([01]?\d|2[0-3]):[0-5]\d$/.test(t)).map((t) => `${k}=${t}`));
    if (wrong.length) bad("not a time: " + wrong.join(", "));
  });
  await check("WORK_DAYS is valid", () => {
    const w = v("WORK_DAYS") || "mon-sat";
    if (!/^(mon|tue|wed|thu|fri|sat|sun)[a-z]*(\s*[-,]\s*(mon|tue|wed|thu|fri|sat|sun)[a-z]*)*$/i.test(w)) bad(`“${w}” – use e.g. mon-sat or mon,wed,fri`);
  });
  await check("AUTO_CLOSE / AUTO_SEND / NOTIFY_OWNER", () => `auto-close ${isOn("AUTO_CLOSE", true) ? "on" : "off"}, auto-send ${isOn("AUTO_SEND", true) ? "on" : "off"}, notify Ankit ${isOn("NOTIFY_OWNER", true) ? "on" : "off"}`);
}

/* ================================================================== SELF-TEST */
async function selfTest() {
  const env = readEnv(ENV_FILE);
  await configChecks(env, { strict: false });

  /* ---- isolated settings, set before any server module loads ---- */
  const OWNER = "919999900000",
    PRAVEEN = "918000000001",
    SACHIN = "918000000002",
    STRANGER = "917000000009";
  const APP_SECRET = "check-app-secret",
    VERIFY = "check-verify",
    CONNECTOR = "c".repeat(40),
    PASSWORD = "check-password";
  Object.assign(process.env, {
    DOTENV_CONFIG_PATH: path.join(SERVER, ".env.does-not-exist"), // never load the real server/.env here
    NODE_ENV: "test",
    DESK_PASSWORD: PASSWORD,
    JWT_SECRET: "j".repeat(48),
    PUBLIC_URL: "https://desk.check.local",
    WA_PHONE_NUMBER_ID: "100000000000001",
    WA_ACCESS_TOKEN: "check-token",
    WA_VERIFY_TOKEN: VERIFY,
    WA_APP_SECRET: APP_SECRET,
    WA_GRAPH_VERSION: "v21.0",
    WA_TEMPLATE_NAME: "task_notice",
    WA_TEMPLATE_LANG: "en",
    AUTO_CLOSE: "true",
    THANK_YOU_REPLY: "false",
    CONNECTOR_TOKEN: CONNECTOR,
    ANTHROPIC_API_KEY: "check-anthropic",
    OPENAI_API_KEY: "check-openai",
    AI_PROVIDER: "",
    ASSISTANT_NAME: "Love",
    OWNER_PHONE: OWNER,
    AUTO_SEND: "true",
    TASK_BUTTONS: "true",
    NOTIFY_OWNER: "true",
    SCHEDULER: "false",
    WORK_DAYS: "sun-sat",
    BRIEF_TIME: "09:00",
    WRAP_TIME: "19:00",
    REMIND_TIMES: "12:00",
    EVENT_REMIND_MIN: "15",
    CRON_SECRET: "check-cron-secret",
    WEBHOOK_SYNC: "false",
  });
  delete process.env.DESK_MEMORY_DB;

  /* ---- throwaway MongoDB ---- */
  head("Test database");
  let mongod = null,
    mongoose,
    uri = typeof opt("mongo") === "string" ? opt("mongo") : "";
  const dbOk = await check("start a throwaway MongoDB", async () => {
    try {
      mongoose = (await import("mongoose")).default;
    } catch {
      throw new Error("server packages are not installed – run `npm run setup` in the project folder first");
    }
    if (uri) {
      const name = (uri.split("?")[0].split("/").pop() || "").toLowerCase();
      if (!/test|check/.test(name)) throw new Error(`refusing to use “${name || "(no database name)"}” – the database name must contain “test” or “check” so your real data is never touched`);
    } else {
      let MMS;
      try {
        ({ MongoMemoryServer: MMS } = await import("mongodb-memory-server"));
      } catch {
        throw new Error("mongodb-memory-server not installed – run `npm run setup` (or `npm --prefix server install`), or pass --mongo <uri of a test database>");
      }
      mongod = await MMS.create();
      uri = mongod.getUri("desk_check");
    }
    await mongoose.connect(uri);
    await mongoose.connection.db.dropDatabase();
    return uri.replace(/\/\/[^@]*@/, "//***@");
  });
  if (!dbOk) return;

  /* ---- fake WhatsApp (Meta Graph API) and media; everything else goes to the real network ---- */
  const realFetch = globalThis.fetch.bind(globalThis);
  const wa = []; // every message the server tried to send
  let waFail = false,
    wamid = 0;
  globalThis.fetch = async (url, o = {}) => {
    const u = String(url);
    if (u.startsWith("https://graph.facebook.com/")) {
      if (!o.body) return new Response(JSON.stringify({ url: "https://media.check.local/voice.ogg", mime_type: "audio/ogg" }), { status: 200 });
      const body = JSON.parse(o.body);
      wa.push(body);
      if (waFail) return new Response(JSON.stringify({ error: { message: "check: forced failure" } }), { status: 400 });
      return new Response(JSON.stringify({ messages: [{ id: "wamid.CHECK" + ++wamid }] }), { status: 200 });
    }
    if (u === "https://media.check.local/voice.ogg") return new Response(new Uint8Array([1, 2, 3]), { status: 200 });
    if (/api\.(anthropic|openai)\.com/.test(u)) throw new Error("check: a real AI call was attempted – the fake AI should have answered");
    return realFetch(url, o);
  };
  const msgText = (b) => (b.type === "interactive" ? b.interactive.body.text : b.type === "text" ? b.text.body : b.type === "template" ? `[template ${b.template.name}]` : "");
  const lastTo = (to) => [...wa].reverse().find((b) => b.to === to);
  const waSince = (n, to) => wa.slice(n).filter((b) => !to || b.to === to);

  /* ---- load the server ---- */
  const S = {};
  head("Server modules");
  const loaded = await check("load the server code", async () => {
    S.app = (await import(pathTo("src/app.js"))).createApp;
    S.store = await import(pathTo("src/lib/store.js"));
    S.D = await import(pathTo("src/lib/desk.js"));
    S.ai = await import(pathTo("src/lib/ai.js"));
    S.sched = await import(pathTo("src/lib/scheduler.js"));
    S.owner = await import(pathTo("src/lib/assistant/owner.js"));
    S.matcher = await import(pathTo("src/lib/matcher.js"));
  });
  if (!loaded) return cleanup();

  /* ---- fake AI: answers by what the prompt is for ---- */
  const AI = { owner: null, status: { updates: [], other: null }, chat: "Here is your day.", sample: { items: [{ title: "Check sample" }] }, prompts: [] };
  const fakeAI = async (system, user) => {
    AI.prompts.push({ system, user });
    if (system.includes("A team member of Ankit's")) return AI.status;
    if (system.includes("Facts you may use")) return { text: AI.chat };
    if (system.includes("the assistant that runs Ankit's task desk")) return AI.owner || { chat: true };
    return AI.sample;
  };
  fakeAI.transcribe = async () => AI.voice || "list";
  S.ai.setFakeAI(fakeAI);
  const EMPTY = { chat: false, tasks: [], events: [], updates: [], deletes: [], replies: [], memories: [], unclear: [] };

  /* ---- start HTTP ---- */
  const srv = S.app().listen(0);
  await new Promise((r) => srv.once("listening", r));
  const base = `http://127.0.0.1:${srv.address().port}`;
  const http = async (p, { method = "GET", body, token, headers = {} } = {}) => {
    const r = await realFetch(base + p, {
      method,
      headers: { ...(body !== undefined ? { "content-type": "application/json" } : {}), ...(token ? { authorization: "Bearer " + token } : {}), ...headers },
      body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
    });
    const text = await r.text();
    let json = null;
    try {
      json = JSON.parse(text);
    } catch {}
    return { status: r.status, headers: r.headers, text, json };
  };
  const sign = (raw) => "sha256=" + crypto.createHmac("sha256", APP_SECRET).update(raw).digest("hex");
  let inId = 0;
  const hook = async (...messages) => {
    const raw = JSON.stringify({ object: "whatsapp_business_account", entry: [{ id: "1", changes: [{ field: "messages", value: { messaging_product: "whatsapp", contacts: [], messages } }] }] });
    return (await realFetch(base + "/whatsapp/webhook", { method: "POST", headers: { "content-type": "application/json", "x-hub-signature-256": sign(raw) }, body: raw })).status;
  };
  const ts = () => String(Math.floor(Date.now() / 1000));
  const text = (from, body, ctx) => ({ id: "wamid.IN" + ++inId, from, timestamp: ts(), type: "text", text: { body }, ...(ctx ? { context: { id: ctx } } : {}) });
  const tap = (from, id) => ({ id: "wamid.IN" + ++inId, from, timestamp: ts(), type: "interactive", interactive: { type: "button_reply", button_reply: { id, title: id.split(":").pop() } } });
  const voice = (from) => ({ id: "wamid.IN" + ++inId, from, timestamp: ts(), type: "audio", audio: { id: "media" + inId, mime_type: "audio/ogg" } });
  const photo = (from) => ({ id: "wamid.IN" + ++inId, from, timestamp: ts(), type: "image", image: { id: "img" + inId, caption: "" } });
  const T = S.D.today();
  const task = async (no) => (await S.D.allTasks()).find((m) => Number(m.no) === no);
  const toOwnerAfter = async (n, part, what) => waitFor(() => waSince(n, OWNER).find((b) => msgText(b).includes(part)), what || `a WhatsApp to Ankit containing “${part}”`);

  /* ---- seed Desk data the way the UI stores it ---- */
  await S.store.set("config", "main", { phones: { Praveen: PRAVEEN, Sachin: SACHIN }, seq: 99, people: [] });
  const seed = (key, d) => S.store.set("matters", key, { status: "open", sent: true, notes: "20 Nov: added", p: "P2", kind: "effort", area: "Firm", next: "", updated: new Date().toISOString(), ...d });
  await seed("m95", { no: 95, title: "Sudhir – GST return Oct", next: "File GSTR-3B for October", with: "Praveen", area: "Sudhir" });
  await seed("m96", { no: 96, title: "Ryan – TDS challan", next: "Share the TDS challan copy", with: "Praveen", area: "Ryan" });
  await seed("m97", { no: 97, title: "EPC – stock statement", next: "Prepare the stock statement for EPC", with: "Praveen", area: "EPC" });
  await seed("m12", { no: 12, title: "Call Rajnish – EPC data", with: "Ankit", area: "EPC", kind: "call", p: "P1" });
  await seed("m13", { no: 13, title: "Explore – recover fee", with: "Ankit", area: "Money", kind: "call" });

  let token = "";

  /* ================= Server & UI ================= */
  head("Server & Desk screens");
  await check("GET /health answers", async () => eq((await http("/health")).json, { ok: true }, "/health"));
  await check("security headers (Content-Security-Policy)", async () => has((await http("/health")).headers.get("content-security-policy"), "default-src 'self'", "CSP header"));
  await check("Desk UI files are in the project", async () => {
    for (const f of ["client/public/legacy/desk.js", "client/public/legacy/desk.css", "client/public/legacy/desk-body.html", "client/src/shim/claudeShim.js", "client/src/DeskHost.jsx", "client/src/Login.jsx"]) ok(fs.existsSync(path.join(ROOT, f)) && fs.statSync(path.join(ROOT, f)).size > 0, f + " missing or empty");
    has(fs.readFileSync(path.join(ROOT, "client/public/legacy/desk.js"), "utf8"), 'claude.use("db")', "desk.js");
  });
  const built = fs.existsSync(path.join(ROOT, "client/dist/index.html"));
  await check("built app is served at /", async () => {
    if (!built) skip("client not built – run `npm run build`, then check again");
    const r = await http("/");
    eq(r.status, 200, "GET /");
    has(r.text, 'id="root"', "index.html");
  });
  await check("Desk screen files are served (/legacy/*)", async () => {
    if (!built) skip("client not built – run `npm run build`");
    for (const f of ["desk.js", "desk.css", "desk-body.html"]) eq((await http("/legacy/" + f)).status, 200, "/legacy/" + f);
    has((await http("/legacy/desk-body.html")).text, 'id="tabs"', "desk-body.html");
  });
  await check("unknown page falls back to the app (deep links work)", async () => {
    if (!built) skip("client not built");
    has((await http("/some/deep/link")).text, 'id="root"', "fallback");
  });

  /* ================= Login & security ================= */
  head("Login & security");
  await check("wrong password is refused", async () => eq((await http("/api/login", { method: "POST", body: { password: "nope" } })).status, 401, "status"));
  await check("right password signs in", async () => {
    const r = await http("/api/login", { method: "POST", body: { password: PASSWORD } });
    eq(r.status, 200, "status");
    ok(r.json && r.json.token, "no token");
    token = r.json.token;
  });
  await check("Desk data needs sign-in", async () => {
    eq((await http("/api/data/matters")).status, 401, "no token");
    eq((await http("/api/data/matters", { token: "forged.token.value" })).status, 401, "forged token");
  });
  await check("AI and bot routes need sign-in", async () => {
    eq((await http("/api/ai/status")).status, 401, "/api/ai/status");
    eq((await http("/api/bot/status")).status, 401, "/api/bot/status");
  });
  await check("REST connector needs CONNECTOR_TOKEN", async () => {
    eq((await http("/api/connector/tasks")).status, 401, "no token");
    eq((await http("/api/connector/tasks", { token: "wrong" })).status, 401, "wrong token");
    eq((await http("/api/connector/tasks", { token: CONNECTOR })).status, 200, "right token");
  });
  await check("MCP hides itself behind its token", async () => {
    eq((await http("/mcp/wrong", { method: "POST", body: {} })).status, 404, "wrong token");
    eq((await http("/mcp/" + CONNECTOR)).status, 405, "GET on MCP");
  });
  await check("webhook verification handshake (Meta)", async () => {
    eq((await http(`/whatsapp/webhook?hub.mode=subscribe&hub.verify_token=${VERIFY}&hub.challenge=4242`)).text, "4242", "challenge echo");
    eq((await http(`/whatsapp/webhook?hub.mode=subscribe&hub.verify_token=wrong&hub.challenge=4242`)).status, 403, "wrong verify token");
  });
  await check("webhook refuses unsigned / forged calls", async () => {
    const raw = JSON.stringify({ entry: [] });
    eq((await realFetch(base + "/whatsapp/webhook", { method: "POST", headers: { "content-type": "application/json", "x-hub-signature-256": "sha256=00" }, body: raw })).status, 401, "bad signature");
    eq((await realFetch(base + "/whatsapp/webhook", { method: "POST", headers: { "content-type": "application/json" }, body: raw })).status, 401, "no signature");
    eq((await realFetch(base + "/whatsapp/webhook", { method: "POST", headers: { "content-type": "application/json", "x-hub-signature-256": sign(raw) }, body: raw })).status, 200, "good signature");
  });

  /* ================= Data API (what the screens use) ================= */
  head("Desk data API (used by every screen)");
  await check("unknown collection is refused", async () => eq((await http("/api/data/secrets", { token })).status, 404, "status"));
  let newId = "";
  await check("add a record (Add button)", async () => {
    const r = await http("/api/data/events", { method: "POST", token, body: { title: "Check event", date: T, time: "", type: "Meeting" } });
    eq(r.status, 201, "status");
    ok(r.json.id, "no id");
    newId = r.json.id;
  });
  await check("list records (screen load)", async () => ok((await http("/api/data/events", { token })).json.docs.some((d) => d.id === newId), "added record not in list"));
  await check("read one record", async () => eq((await http(`/api/data/events/${newId}`, { token })).json.data.title, "Check event", "title"));
  await check("update fields (doc.update)", async () => {
    eq((await http(`/api/data/events/${newId}`, { method: "PATCH", token, body: { where: "Office" } })).status, 200, "PATCH");
    const d = (await http(`/api/data/events/${newId}`, { token })).json.data;
    eq([d.title, d.where], ["Check event", "Office"], "merged fields");
  });
  await check("replace a record (doc.set)", async () => {
    await http(`/api/data/events/${newId}`, { method: "PUT", token, body: { title: "Replaced", date: T } });
    const d = (await http(`/api/data/events/${newId}`, { token })).json.data;
    eq([d.title, d.where], ["Replaced", undefined], "replaced");
  });
  await check("delete a record", async () => {
    eq((await http(`/api/data/events/${newId}`, { method: "DELETE", token })).status, 200, "DELETE");
    eq((await http(`/api/data/events/${newId}`, { token })).json.exists, false, "still exists");
  });
  await check("update of a missing record says not found", async () => eq((await http(`/api/data/events/nope`, { method: "PATCH", token, body: { a: 1 } })).status, 404, "status"));
  await check("live updates reach open screens (/api/stream)", async () => {
    const ctrl = new AbortController();
    const r = await realFetch(`${base}/api/stream?token=${encodeURIComponent(token)}`, { signal: ctrl.signal });
    eq(r.status, 200, "stream status");
    const reader = r.body.getReader();
    const dec = new TextDecoder();
    let buf = "",
      mark = Infinity;
    const got = (async () => {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) return false;
        buf += dec.decode(value);
        if (buf.length > mark && buf.slice(mark).includes('"coll":"posts"')) return true;
      }
    })().catch(() => false);
    await sleep(300); // let the reconnect refresh burst pass
    mark = buf.length;
    await http("/api/data/posts", { method: "POST", token, body: { title: "live" } });
    const yes = await Promise.race([got, sleep(3000).then(() => false)]);
    ctrl.abort();
    ok(yes, "no change event within 3 s");
  });
  await check("a change made on another server instance still reaches open screens", async () => {
    const ctrl = new AbortController();
    const r = await realFetch(`${base}/api/stream?token=${encodeURIComponent(token)}`, { signal: ctrl.signal });
    const reader = r.body.getReader();
    const dec = new TextDecoder();
    let buf = "",
      mark = Infinity;
    const got = (async () => {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) return false;
        buf += dec.decode(value);
        if (buf.length > mark && buf.slice(mark).includes('"coll":"netppl"')) return true;
      }
    })().catch(() => false);
    await sleep(3500); // first database poll takes its baseline
    mark = buf.length;
    // written straight to the database, the way another instance would – this instance's bus never hears it
    const { Doc } = await import(pathTo("src/models/Doc.js"));
    await Doc.create({ coll: "netppl", key: "other-instance", data: { name: "From elsewhere" } });
    const yes = await Promise.race([got, sleep(8000).then(() => false)]);
    ctrl.abort();
    ok(yes, "no change event within 8 s");
  });
  await check("stream refuses without sign-in", async () => eq((await http("/api/stream")).status, 401, "status"));

  /* ================= AI suggestions in Desk ================= */
  head("AI inside Desk (Organize, Top 3)");
  await check("AI is reported as on", async () => eq((await http("/api/ai/status", { token })).json, { ai: true }, "status"));
  await check("AI JSON answer for Desk", async () => eq((await http("/api/ai/json", { method: "POST", token, body: { prompt: "Split: call Rajnish" } })).json.result, AI.sample, "result"));
  await check("empty AI prompt is refused", async () => eq((await http("/api/ai/json", { method: "POST", token, body: { prompt: "" } })).status, 400, "status"));

  /* ================= Sending from Desk ================= */
  head("WhatsApp – sending from Desk (Send / Remind buttons)");
  await check("bot is reported as on", async () => eq((await http("/api/bot/status", { token })).json, { whatsapp: true }, "status"));
  let n0 = wa.length;
  await check("closed 24-hour window → approved template first", async () => {
    const r = await http("/api/bot/send_tasks", { method: "POST", token, body: { name: "Praveen", text: "Hi Praveen Ji,\n\n1. File GSTR-3B for October [T95]\n2. Share the TDS challan copy [T96]", task_codes: ["T95", "T96"], kind: "new" } });
    ok(r.json && r.json.ok, "send failed: " + r.text);
    eq([r.json.used_template, r.json.pending_full_text], [true, true], "template / pending");
    const b = lastTo(PRAVEEN);
    eq(b && b.type, "template", "message type");
    eq(b.template.name, "task_notice", "template name");
  });
  await check("their reply opens the window → full list goes automatically", async () => {
    AI.status = { updates: [], other: null };
    n0 = wa.length;
    await hook(text(PRAVEEN, "ok"));
    await waitFor(() => waSince(n0, PRAVEEN).find((b) => msgText(b).includes("[T95]")), "the held list to be released");
  });
  await check("send with no phone number is refused cleanly", async () => {
    const r = await http("/api/bot/send_tasks", { method: "POST", token, body: { name: "Nobody", text: "x", task_codes: [] } });
    eq(r.status, 400, "status");
    has(r.json.error, "No phone", "error");
  });
  await check("a reply with no task in it goes to “Replies to check”", async () => {
    const rows = await waitFor(async () => (await http("/api/data/replies", { token })).json.docs.find((d) => d.data.text === "ok"), "the “ok” reply in Replies to check");
    ok(rows.data.status === "review", "status");
  });
  await check("Ankit clears it from Desk (ack_replies)", async () => {
    const row = (await http("/api/data/replies", { token })).json.docs.find((d) => d.data.text === "ok");
    const r = await http("/api/bot/ack_replies", { method: "POST", token, body: { acks: [{ reply_id: row.id, outcome: "ignored", task_codes: [] }] } });
    ok(r.json.ok, "ack failed");
    ok(!(await http("/api/data/replies", { token })).json.docs.some((d) => d.id === row.id), "still listed");
  });

  /* ================= Team replies ================= */
  head("WhatsApp – team replies");
  await check("rules: “1 done” closes the first task of the list", async () => {
    n0 = wa.length;
    await hook(text(PRAVEEN, "1 done sir"));
    const m = await waitFor(async () => ((await task(95)).status === "done" ? task(95) : null), "T95 to close");
    has(m.notes, "done – confirmed by Praveen on WhatsApp (“1 done sir”)", "note");
    await toOwnerAfter(n0, "✅ Done – T95", "Ankit to hear that T95 is done");
  });
  await check("rules unit: positions, codes, all done, amounts and dates ignored", () => {
    const L = [{ code: "T1", title: "GST data", open: true }, { code: "T2", title: "Bank statement", open: true }, { code: "T3", title: "Rent deed", open: true }];
    eq(S.matcher.matchReply("1 and 3 done", L).codes, ["T1", "T3"], "positions");
    eq(S.matcher.matchReply("T2 done", L).codes, ["T2"], "code");
    eq(S.matcher.matchReply("sab ho gaya", L).codes, ["T1", "T2", "T3"], "all done");
    eq(S.matcher.matchReply("paid ₹2,500 on 3 dec", L).kind, "review", "amount/date not read as positions");
    eq(S.matcher.matchReply("will send tomorrow", L).kind, "review", "unfinished");
  });
  await check("AI reads what the rules cannot (working / stuck)", async () => {
    AI.status = { updates: [{ code: "T96", status: "working", stuck_on: null, note: "will share by tomorrow" }], other: null };
    n0 = wa.length;
    await hook(text(PRAVEEN, "challan wala kal tak bhej dunga"));
    const m = await waitFor(async () => (/Praveen: working – will share by tomorrow/.test((await task(96)).notes) ? task(96) : null), "a working note on T96");
    eq(m.status, "open", "still open");
    await toOwnerAfter(n0, "⏳ Working – T96", "Ankit to hear about T96");
  });
  await check("AI: stuck waiting on Ankit", async () => {
    AI.status = { updates: [{ code: "T96", status: "stuck", stuck_on: "ankit", note: "needs approval" }], other: null };
    n0 = wa.length;
    await hook(text(PRAVEEN, "sir ka approval chahiye"));
    await waitFor(async () => /stuck, waiting on Ankit – needs approval/.test((await task(96)).notes), "a stuck note on T96");
    await toOwnerAfter(n0, "🚧 Stuck, waiting on Ankit", "Ankit to hear about the block");
  });
  await check("Done button closes the task", async () => {
    await hook(tap(PRAVEEN, "st:T96:done"));
    await waitFor(async () => (await task(96)).status === "done", "T96 to close");
    await waitFor(() => lastTo(PRAVEEN) && msgText(lastTo(PRAVEEN)).includes("T96 marked done"), "a thank-you to Praveen");
  });
  await check("Working button adds a progress line", async () => {
    await hook(tap(PRAVEEN, "st:T97:working"));
    await waitFor(async () => /Praveen: working on it \(WhatsApp\)/.test((await task(97)).notes), "a working line on T97");
  });
  await check("Remark button takes the next message as a remark", async () => {
    await hook(tap(PRAVEEN, "st:T97:remark"));
    await waitFor(() => msgText(lastTo(PRAVEEN) || {}).includes("Please type your remark on T97"), "the remark prompt");
    n0 = wa.length;
    await hook(text(PRAVEEN, "Client will send stock data on Monday"));
    await waitFor(async () => /remark from Praveen: Client will send stock data on Monday/.test((await task(97)).notes), "the remark on T97");
    await toOwnerAfter(n0, "remark on T97", "Ankit to get the remark");
  });
  await check("voice note from the team is transcribed and matched", async () => {
    await S.store.update("matters", "m97", { status: "open" });
    await http("/api/bot/send_tasks", { method: "POST", token, body: { name: "Praveen", text: "Prepare the stock statement [T97]", task_codes: ["T97"] } });
    AI.voice = "ho gaya";
    await hook(voice(PRAVEEN));
    const m = await waitFor(async () => ((await task(97)).status === "done" ? task(97) : null), "T97 to close from the voice note");
    has(m.notes, "(“ho gaya”)", "note quotes the transcript");
  });
  await check("the same webhook delivered twice counts once", async () => {
    await S.store.update("matters", "m96", { status: "open", notes: "reset" });
    const msg = tap(PRAVEEN, "st:T96:working");
    await hook(msg);
    await waitFor(async () => /working on it/.test((await task(96)).notes), "first delivery");
    await hook(msg);
    await sleep(400);
    eq(((await task(96)).notes.match(/working on it/g) || []).length, 1, "working lines");
  });
  await check("a photo / file goes to “Replies to check”", async () => {
    await hook(photo(PRAVEEN));
    await waitFor(async () => (await http("/api/data/replies", { token })).json.docs.some((d) => d.data.reason === "no text (file or photo)" || (d.data.media || []).length), "the photo in Replies to check");
  });
  await check("an unknown number never changes tasks", async () => {
    const before = JSON.stringify(await S.D.allTasks());
    await hook(text(STRANGER, "all done"));
    await waitFor(async () => (await http("/api/data/replies", { token })).json.docs.some((d) => d.data.phone === STRANGER), "the stranger's message in Replies to check");
    eq(JSON.stringify(await S.D.allTasks()), before, "tasks changed");
  });

  /* ================= Ankit's assistant ================= */
  head("WhatsApp – Ankit's AI assistant");
  const ask = async (body, part, extra) => {
    const n = wa.length;
    await hook(extra ? extra : text(OWNER, body));
    return msgText(await toOwnerAfter(n, part, `Ankit's reply containing “${part}”`));
  };
  await check("help", async () => void (await ask("help", "desk assistant")));
  await check("list – numbered, with codes", async () => {
    const r = await ask("list", "*On you (");
    has(r, "1. A12 Call Rajnish – EPC data ⚡", "list line");
  });
  await check("“1 done” on the list he was sent", async () => {
    await ask("1 done", "✅ *A12*");
    eq((await task(12)).status, "done", "A12 status");
  });
  await check("task code commands: details, reopen, urgent, date, note, hold", async () => {
    has(await ask("A12 reopen", "reopened"), "A12", "reopen");
    has(await ask("A13", "*A13* Explore – recover fee"), "Yours", "details");
    await ask("A13 urgent", "updated");
    eq((await task(13)).p, "P1", "priority");
    await ask("A13 date " + S.D.addD(T, 3), "updated");
    eq((await task(13)).date, S.D.addD(T, 3), "date");
    await ask("A13 note spoke to Explore, paying Friday", "note added");
    has((await task(13)).notes, "spoke to Explore, paying Friday", "note");
    await ask("A13 hold " + S.D.addD(T, 2), "on hold");
    eq((await task(13)).hold, S.D.addD(T, 2), "hold");
  });
  await check("“done A12 A13” closes several", async () => {
    await ask("done A12 A13", "✅");
    eq([(await task(12)).status, (await task(13)).status], ["done", "done"], "statuses");
  });
  let newNo = 0;
  await check("AI: new team task – numbered, filed like Desk, sent with buttons", async () => {
    AI.owner = { ...EMPTY, tasks: [{ who: "praveen", kind: "effort", title: "Areeb – GST registration", next: "File GST registration for Areeb with the rent deed and PAN", area: "Other clients", contact: "Areeb", date: S.D.addD(T, 2), p: "P1", match: "" }] };
    const n = wa.length;
    const r = await ask("Praveen ko bolo Areeb ka GST registration file kare, parso tak, urgent", "Done, Ankit.");
    const m = (await S.D.allTasks()).find((x) => x.title === "Areeb – GST registration");
    ok(m, "task not created");
    newNo = m.no;
    ok(m.no > 99, "numbered after config seq");
    eq([m.with, m.area, m.p, m.date, m.status, m.sent, m.sentAt], ["Praveen", "Other clients", "P1", S.D.addD(T, 2), "open", true, T], "fields");
    has(m.notes, "added via WhatsApp", "notes");
    const b = waSince(n, PRAVEEN).at(-1);
    eq(b && b.type, "interactive", "message with buttons");
    eq(b.interactive.action.buttons.map((x) => x.reply.id), [`st:T${m.no}:done`, `st:T${m.no}:working`, `st:T${m.no}:remark`], "buttons");
    has(msgText(b), `[T${m.no}]`, "task code in message");
    has(r, `*T${m.no}*`, "reply names the code");
  });
  await check("AI: own task + calendar item + memory in one message", async () => {
    AI.owner = {
      ...EMPTY,
      tasks: [{ who: "Ankit", kind: "call", title: "Lalit ji – EPC agreement", next: "Call Lalit ji about the EPC agreement", area: "EPC", contact: "Lalit ji", date: S.D.addD(T, 1), p: "P2", match: "" }],
      events: [{ title: "Imran – CAT hearing", date: S.D.addD(T, 5), time: "11:00", type: "Hearing", area: "Litigation", where: "CAT Delhi", notes: "" }],
      memories: ["Does not take calls after 9 PM"],
    };
    const r = await ask("kal Lalit ji ko call, Imran ki hearing 5 din baad 11 baje CAT Delhi, remember no calls after 9", "Done, Ankit.");
    const m = (await S.D.allTasks()).find((x) => x.title === "Lalit ji – EPC agreement");
    eq([m.with, m.kind, m.sent], ["Ankit", "call", true], "own task");
    const e = (await S.D.allEvents()).find((x) => x.title === "Imran – CAT hearing");
    eq([e.date, e.time, e.type], [S.D.addD(T, 5), "11:00", "Hearing"], "event");
    has(r, "🧠 Noted: Does not take calls after 9 PM", "memory");
  });
  await check("memory and forget", async () => {
    has(await ask("memory", "What I keep in mind"), "Does not take calls after 9 PM", "memory list");
    await ask("forget 1", "Forgotten");
  });
  await check("AI: hand over + new date + progress note", async () => {
    // Sachin writes first, so the 24-hour window is open and the task goes as a full message
    await hook(text(SACHIN, "hello sir"));
    await waitFor(async () => (await http("/api/data/replies", { token })).json.docs.some((d) => d.data.phone === SACHIN), "Sachin's hello to be stored");
    AI.owner = { ...EMPTY, updates: [{ code: `T${newNo}`, who: "Sachin", date: S.D.addD(T, 4), note: "Praveen on leave" }] };
    const n = wa.length;
    await ask(`T${newNo} Sachin karega, 4 din baad`, "now with Sachin");
    const m = await task(newNo);
    eq([m.with, m.date], ["Sachin", S.D.addD(T, 4)], "fields");
    has(m.notes, "handed to Sachin", "note");
    ok(waSince(n, SACHIN).length, "not sent to Sachin");
  });
  await check("AI: message to a team member about a task", async () => {
    AI.owner = { ...EMPTY, replies: [{ code: `T${newNo}`, message: "Please also attach the electricity bill." }] };
    const n = wa.length;
    await ask("Sachin ko bolo bijli ka bill bhi lagaye", "message sent to Sachin");
    has(msgText(waSince(n, SACHIN).at(-1)), "Please also attach the electricity bill.", "message");
  });
  await check("delete asks first, then deletes on “yes”", async () => {
    has(await ask(`T${newNo} delete`, "Delete this?"), `*T${newNo}*`, "confirmation");
    ok(await task(newNo), "deleted before yes");
    await ask("yes", "deleted");
    eq(await task(newNo), undefined, "still there");
  });
  await check("“no” keeps it", async () => {
    await ask("A13 delete", "Delete this?");
    await ask("no", "Kept");
    ok(await task(13), "deleted anyway");
  });
  await check("conversation is answered from Desk's data", async () => {
    AI.owner = { ...EMPTY, chat: true };
    AI.chat = "You have two items today.";
    await ask("kya pending hai?", "You have two items today.");
    has(AI.prompts.at(-1).system, "With team:", "chat prompt carries the desk");
  });
  await check("unclear instruction is followed up", async () => {
    AI.owner = { ...EMPTY, unclear: ["send the notice reply"] };
    await ask("send the notice reply", "who is it for");
    AI.owner = { ...EMPTY, chat: true };
    await ask("mere liye", "You have two items");
    has(AI.prompts.find((p) => p.user.startsWith("EARLIER (not understood): send the notice reply")) ? "y" : "", "y", "follow-up combined with the earlier message");
  });
  await check("voice note from Ankit is transcribed", async () => {
    AI.voice = "list";
    has(await ask(null, "🎙", voice(OWNER)), "*On you", "voice reply");
  });
  await check("swipe-reply passes the quoted message to the AI", async () => {
    const quoted = [...wa].reverse().find((b) => b.to === OWNER && /\*A\d+\*/.test(msgText(b)));
    ok(quoted, "no earlier message to quote");
    const outRow = await (await import(pathTo("src/models/Outbox.js"))).Outbox.findOne({ phone: OWNER, kind: "owner", text: msgText(quoted) }).lean();
    ok(outRow && outRow.messageId, "bot message to Ankit not kept for swipe-replies");
    AI.owner = { ...EMPTY, chat: true };
    await ask(null, "You have two items", text(OWNER, "iska kya hua?", outRow.messageId));
    has(AI.prompts.at(-1).user, "(He is replying to this earlier message:", "quoted text in prompt");
  });
  await check("a failed WhatsApp send is reported, task kept as not sent", async () => {
    AI.owner = { ...EMPTY, tasks: [{ who: "Praveen", kind: "effort", title: "Check – failure path", next: "Do the check", area: "Firm", contact: "", date: "", p: "P2", match: "" }] };
    waFail = true;
    const n = wa.length;
    await hook(text(OWNER, "Praveen check failure"));
    await waitFor(() => waSince(n, PRAVEEN).length, "a send attempt to Praveen");
    await sleep(300);
    waFail = false;
    const m = (await S.D.allTasks()).find((x) => x.title === "Check – failure path");
    ok(m, "task lost");
    eq(m.sent, false, "marked sent although it failed");
    ok(waSince(n, PRAVEEN).length, "no send was attempted");
  });

  /* ================= Schedule ================= */
  head("Daily schedule");
  await check("morning brief to Ankit", async () => {
    const n = wa.length;
    eq(await S.sched.sendBrief("brief"), "sent", "result");
    has(msgText(waSince(n, OWNER).at(-1)), "Ankit –", "brief text");
  });
  await check("evening wrap to Ankit", async () => {
    const n = wa.length;
    await S.sched.sendBrief("wrap");
    const t = msgText(waSince(n, OWNER).at(-1));
    ok(/DONE TODAY|Nothing closed today/.test(t), "wrap text: " + t.slice(0, 80));
  });
  await check("team reminders follow Desk's cadence, once a day", async () => {
    const old = S.D.addD(T, -3);
    await seed("m98", { no: 98, title: "Ryan – TDS return Q2", next: "File the Q2 TDS return", with: "Praveen", area: "Ryan", date: S.D.addD(T, -1), sentAt: old, updated: old + "T10:00:00.000Z", notes: "earlier: sent" });
    const done = await S.sched.sendReminders();
    ok(done.some((x) => x.startsWith("Praveen")), "Praveen not reminded: " + JSON.stringify(done));
    has(msgText(lastTo(PRAVEEN) || {}), "[T98]", "reminder text");
    const m = await task(98);
    eq([m.rem, m.remAt], [1, T], "recorded like Desk's Remind");
    eq((await S.store.get("config", "main")).data.reminded.Praveen, T, "config.reminded");
    eq(await S.sched.sendReminders(), [], "second round the same day");
  });
  await check("calendar ping before a timed item, once", async () => {
    const now = new Date();
    if (S.D.today(new Date(now.getTime() + 10 * 60000)) !== S.D.today(now)) skip("too close to midnight – run again later");
    const c = S.D.clock(new Date(now.getTime() + 10 * 60000));
    await S.store.set("events", "pingme", { title: "Bank call (check)", date: S.D.today(new Date(now.getTime() + 10 * 60000)), time: c.hm, type: "Call" });
    const n = wa.length;
    await S.sched.tick(now);
    await S.sched.tick(now);
    eq(waSince(n, OWNER).filter((b) => msgText(b).includes("Bank call (check)")).length, 1, "pings");
  });
  await check("/api/cron needs CRON_SECRET", async () => {
    eq((await http("/api/cron")).status, 401, "no secret");
    eq((await http("/api/cron", { token: "wrong" })).status, 401, "wrong secret");
  });
  await check("/api/cron runs the schedule (Vercel Cron)", async () => {
    const r = await http("/api/cron", { token: "check-cron-secret" });
    eq(r.status, 200, "status");
    ok(r.json.ok && Array.isArray(r.json.ran), "answer: " + r.text.slice(0, 120));
    eq((await http("/api/cron?token=check-cron-secret")).status, 200, "?token= form");
  });
  await check("work days", () => {
    eq([S.sched.workDay("mon-sat", "sun"), S.sched.workDay("mon-sat", "wed"), S.sched.workDay("sat-mon", "sun"), S.sched.workDay("mon,thu", "thu")], [false, true, true, true], "workDay");
  });

  /* ================= Connectors ================= */
  head("REST connector & MCP (Claude / other apps)");
  const rest = (p, body) => http("/api/connector" + p, { method: body === undefined ? "GET" : "POST", token: CONNECTOR, body });
  await check("REST assistant (plain words)", async () => has((await rest("/assistant", { text: "help" })).json.reply, "desk assistant", "reply"));
  await check("REST list tasks (filter by person)", async () => {
    const t = (await rest("/tasks?status=open&who=Praveen")).json.tasks;
    ok(Array.isArray(t) && t.length && t.every((x) => x.who === "Praveen"), "tasks: " + JSON.stringify(t).slice(0, 120));
  });
  let rc = "";
  await check("REST add task", async () => {
    const r = await rest("/add_task", { title: "Firm – renew DSC", who: "Ankit", kind: "effort", area: "Firm", priority: "P1" });
    rc = (r.json.lines[0].match(/\*(A\d+)\*/) || [])[1];
    ok(rc, "no code in " + JSON.stringify(r.json));
  });
  await check("REST update task (close)", async () => has((await rest("/update_task", { code: rc, status: "done" })).json.lines[0], "closed", "line"));
  await check("REST add calendar item", async () => has((await rest("/add_event", { title: "GST council call", date: S.D.addD(T, 1), time: "15:00", type: "Call" })).json.lines[0], "GST council call", "line"));
  await check("REST list / ack replies", async () => {
    const r = await rest("/list_replies?status=review");
    ok(Array.isArray(r.json.replies), "replies list");
    if (r.json.replies.length) ok((await rest("/ack_replies", { acks: [{ reply_id: r.json.replies[0].reply_id, outcome: "ignored" }] })).json.ok, "ack");
  });
  const mcp = async (id, method, params) => {
    const r = await realFetch(`${base}/mcp/${CONNECTOR}`, { method: "POST", headers: { "content-type": "application/json", accept: "application/json, text/event-stream" }, body: JSON.stringify({ jsonrpc: "2.0", id, method, params }) });
    const t = await r.text();
    const line = t.trim().startsWith("{") ? t : (t.split("\n").find((l) => l.startsWith("data:")) || "").slice(5);
    return JSON.parse(line);
  };
  await check("MCP initialize", async () => ok((await mcp(1, "initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "check", version: "1" } })).result, "no result"));
  await check("MCP lists all 8 tools", async () => eq((await mcp(2, "tools/list", {})).result.tools.map((t) => t.name).sort(), ["ack_replies", "add_event", "add_task", "ask_desk", "list_replies", "list_tasks", "send_tasks", "update_task"], "tools"));
  await check("MCP ask_desk works", async () => has((await mcp(3, "tools/call", { name: "ask_desk", arguments: { text: "list" } })).result.content[0].text, "On you", "ask_desk"));
  await check("MCP list_tasks works", async () => ok(JSON.parse((await mcp(4, "tools/call", { name: "list_tasks", arguments: { status: "open" } })).result.content[0].text).tasks.length, "no tasks"));

  /* ================= Desk records stay valid for the screens ================= */
  head("Records written by the assistant are valid for Desk");
  await check("every task has the fields the screens read", async () => {
    const need = ["title", "with", "status", "area", "notes", "updated"];
    const bad = (await S.D.allTasks()).filter((m) => need.some((k) => m[k] === undefined) || !["open", "done"].includes(m.status));
    ok(!bad.length, "incomplete: " + bad.map((m) => m.title).join(", "));
  });
  await check("task numbers are unique", async () => {
    const nos = (await S.D.allTasks()).map((m) => m.no).filter(Boolean);
    eq(nos.length, new Set(nos).size, "duplicate numbers");
  });
  await check("config/main still holds phones and the number sequence", async () => {
    const c = (await S.store.get("config", "main")).data;
    ok(c.phones && c.phones.Praveen && c.seq >= 100, JSON.stringify(c).slice(0, 120));
  });

  await new Promise((r) => srv.close(r));
  await cleanup();

  async function cleanup() {
    try {
      if (mongoose && mongoose.connection.readyState === 1) {
        if (!mongod) await mongoose.connection.db.dropDatabase();
        await mongoose.disconnect();
      }
      if (mongod) await mongod.stop();
    } catch {}
  }
}

const pathTo = (p) => pathToFileURL(path.join(SERVER, p)).href;

/* ================================================================== LIVE */
async function liveCheck(url) {
  const env = readEnv(ENV_FILE) || {};
  await configChecks(readEnv(ENV_FILE), { strict: true });
  const base = String(url).replace(/\/+$/, "");
  const get = async (p, o = {}) => {
    const r = await fetch(base + p, o);
    const text = await r.text();
    let json = null;
    try {
      json = JSON.parse(text);
    } catch {}
    return { status: r.status, text, json, headers: r.headers };
  };
  let token = "",
    cfgMain = null;

  head(`Live server – ${base} (read-only)`);
  await check("reachable over https", async () => {
    ok(base.startsWith("https://"), "use the https address – Meta will not call http");
    eq((await get("/health")).json, { ok: true }, "/health");
  });
  await check("Desk app loads", async () => has((await get("/")).text, 'id="root"', "index.html – was `npm run build` run on the server?"));
  await check("Desk screen files load", async () => {
    for (const f of ["desk.js", "desk.css", "desk-body.html"]) eq((await get("/legacy/" + f)).status, 200, "/legacy/" + f);
  });
  await check("security headers", async () => has((await get("/health")).headers.get("content-security-policy"), "default-src 'self'", "CSP"));
  await check("sign in", async () => {
    const pw = typeof opt("password") === "string" ? opt("password") : env.DESK_PASSWORD;
    if (!pw) skip("no password – pass --password or set DESK_PASSWORD in the .env file");
    const r = await get("/api/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ password: pw }) });
    if (r.status === 429) throw new Error("too many attempts – wait 15 minutes");
    eq(r.status, 200, "login (is DESK_PASSWORD on the server the same as in this .env?)");
    token = r.json.token;
  });
  const auth = () => ({ headers: { authorization: "Bearer " + token } });
  await check("data is readable", async () => {
    if (!token) skip("not signed in");
    const r = await get("/api/data/matters", auth());
    eq(r.status, 200, "status");
    const open = r.json.docs.filter((d) => d.data.status === "open").length;
    return `${r.json.docs.length} tasks (${open} open)`;
  });
  await check("Desk settings saved (config/main)", async () => {
    if (!token) skip("not signed in");
    const r = await get("/api/data/config/main", auth());
    if (!r.json.exists) warn("no settings yet – open Desk once, or import your data");
    cfgMain = r.json.data;
  });
  await check("Ankit's own number is known (assistant)", async () => {
    if (!token) skip("not signed in");
    const own = String(env.OWNER_PHONE || "").replace(/\D/g, "") || String((cfgMain || {}).myph || "").replace(/\D/g, "");
    if (!own) throw new Error("set OWNER_PHONE on the server or save “Your number” in Desk > People – otherwise Ankit's messages are treated as team replies");
    return "…" + own.slice(-4);
  });
  await check("team phone numbers", async () => {
    if (!token) skip("not signed in");
    const phones = (cfgMain && cfgMain.phones) || {};
    const r = await get("/api/data/matters", auth());
    const withTasks = [...new Set(r.json.docs.filter((d) => d.data.status === "open").map((d) => d.data.with).filter((w) => w && w !== "Ankit"))];
    const missing = withTasks.filter((n) => !String(phones[n] || "").replace(/\D/g, ""));
    const wrong = Object.entries(phones).filter(([, v]) => !/^\d{11,15}$/.test(String(v).replace(/\D/g, ""))).map(([k]) => k);
    if (missing.length || wrong.length) warn([missing.length ? "no number: " + missing.join(", ") : "", wrong.length ? "check format: " + wrong.join(", ") : ""].filter(Boolean).join(" · "));
    return `${Object.keys(phones).length} numbers saved`;
  });
  await check("AI switched on in the server", async () => {
    if (!token) skip("not signed in");
    if (!(await get("/api/ai/status", auth())).json.ai) throw new Error("no AI key on the server");
  });
  await check("WhatsApp switched on in the server", async () => {
    if (!token) skip("not signed in");
    if (!(await get("/api/bot/status", auth())).json.whatsapp) throw new Error("WA_PHONE_NUMBER_ID / WA_ACCESS_TOKEN not set on the server");
  });
  await check("webhook verification answers Meta", async () => {
    if (!env.WA_VERIFY_TOKEN) skip("no WA_VERIFY_TOKEN in the .env file");
    const r = await get(`/whatsapp/webhook?hub.mode=subscribe&hub.verify_token=${encodeURIComponent(env.WA_VERIFY_TOKEN)}&hub.challenge=check123`);
    eq(r.text, "check123", "challenge (is WA_VERIFY_TOKEN on the server the same as in this .env?)");
  });
  await check("webhook rejects forged calls", async () => {
    const r = await get("/whatsapp/webhook", { method: "POST", headers: { "content-type": "application/json", "x-hub-signature-256": "sha256=00" }, body: "{}" });
    if (r.status === 200) throw new Error("accepted a forged call – set WA_APP_SECRET on the server");
    eq(r.status, 401, "status");
  });
  await check("/api/cron is locked (Vercel Cron needs CRON_SECRET)", async () => {
    const r = await get("/api/cron");
    if (r.status === 404) throw new Error("/api/cron not found – the server is running old code");
    eq(r.status, 401, "status without secret");
    if (!env.CRON_SECRET && /^cron|false$/i.test(env.SCHEDULER || "")) throw new Error("SCHEDULER is cron but CRON_SECRET is empty – the brief, wrap and reminders will never run");
  });
  await check("MCP connector answers", async () => {
    if (!env.CONNECTOR_TOKEN) skip("no CONNECTOR_TOKEN");
    const h = { "content-type": "application/json", accept: "application/json, text/event-stream" };
    const r = await fetch(`${base}/mcp/${env.CONNECTOR_TOKEN}`, { method: "POST", headers: h, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }) });
    const t = await r.text();
    const j = JSON.parse(t.trim().startsWith("{") ? t : (t.split("\n").find((l) => l.startsWith("data:")) || "").slice(5));
    return j.result.tools.length + " tools";
  });
  await check("REST connector answers", async () => {
    if (!env.CONNECTOR_TOKEN) skip("no CONNECTOR_TOKEN");
    const r = await get("/api/connector/tasks?status=open", { headers: { authorization: "Bearer " + env.CONNECTOR_TOKEN } });
    eq(r.status, 200, "status");
    return r.json.tasks.length + " open tasks";
  });

  head("Keys in server/.env actually work");
  await check("Meta: access token + phone number", async () => {
    if (!env.WA_ACCESS_TOKEN || !env.WA_PHONE_NUMBER_ID) skip("WhatsApp not configured");
    const v = env.WA_GRAPH_VERSION || "v21.0";
    const r = await fetch(`https://graph.facebook.com/${v}/${env.WA_PHONE_NUMBER_ID}?fields=display_phone_number,verified_name,quality_rating,code_verification_status`, { headers: { authorization: "Bearer " + env.WA_ACCESS_TOKEN } });
    const j = await r.json();
    if (!r.ok) throw new Error((j.error && j.error.message) || "status " + r.status);
    return `${j.display_phone_number} “${j.verified_name}” quality ${j.quality_rating || "?"}`;
  });
  await check("Meta: template approved", async () => {
    if (!env.WA_TEMPLATE_NAME) skip("no WA_TEMPLATE_NAME");
    if (!env.WA_WABA_ID) skip("add WA_WABA_ID (WhatsApp Business Account ID) to the .env file to check the template");
    const v = env.WA_GRAPH_VERSION || "v21.0";
    const r = await fetch(`https://graph.facebook.com/${v}/${env.WA_WABA_ID}/message_templates?name=${encodeURIComponent(env.WA_TEMPLATE_NAME)}&fields=name,status,language`, { headers: { authorization: "Bearer " + env.WA_ACCESS_TOKEN } });
    const j = await r.json();
    if (!r.ok) throw new Error((j.error && j.error.message) || "status " + r.status);
    const t = (j.data || []).find((x) => x.name === env.WA_TEMPLATE_NAME && (!env.WA_TEMPLATE_LANG || x.language === env.WA_TEMPLATE_LANG || x.language.startsWith(env.WA_TEMPLATE_LANG)));
    if (!t) throw new Error(`template “${env.WA_TEMPLATE_NAME}” (${env.WA_TEMPLATE_LANG || "en"}) not found`);
    if (t.status !== "APPROVED") throw new Error(`status is ${t.status}`);
    return "APPROVED";
  });
  await check("OpenAI key (voice notes)", async () => {
    if (!env.OPENAI_API_KEY) skip("not set");
    const model = env.TRANSCRIBE_MODEL || "whisper-1";
    const r = await fetch("https://api.openai.com/v1/models/" + model, { headers: { authorization: "Bearer " + env.OPENAI_API_KEY } });
    if (!r.ok) throw new Error(`status ${r.status} ${(await r.text()).slice(0, 120)}`);
    return model + " available";
  });
  await check("Anthropic key", async () => {
    if (!env.ANTHROPIC_API_KEY) skip("not set");
    const r = await fetch("https://api.anthropic.com/v1/models", { headers: { "x-api-key": env.ANTHROPIC_API_KEY, "anthropic-version": "2023-06-01" } });
    if (!r.ok) throw new Error(`status ${r.status} ${(await r.text()).slice(0, 120)}`);
    const want = env.ANTHROPIC_MODEL || "claude-sonnet-5-5";
    const ids = ((await r.json()).data || []).map((m) => m.id);
    if (ids.length && !ids.some((id) => id.startsWith(want))) warn(`key works, but model “${want}” is not in your list`);
    return "key works";
  });
  await check("MongoDB connection (read-only)", async () => {
    if (!env.MONGODB_URI) skip("not set");
    let mongoose;
    try {
      mongoose = (await import("mongoose")).default;
    } catch {
      skip("mongoose not installed here – run `npm run setup`");
    }
    const conn = await mongoose.createConnection(env.MONGODB_URI, { serverSelectionTimeoutMS: 8000 }).asPromise();
    try {
      await conn.db.admin().ping();
      const n = await conn.db.collection("docs").countDocuments({ coll: "matters" });
      return `connected – ${n} task records`;
    } finally {
      await conn.close();
    }
  });
}

/* ================================================================== run */
const started = Date.now();
console.log(`${C.b}Ankit Desk – health check${C.x}  ${C.d}(${MODE === "self" ? "self-test, nothing real is touched" : MODE === "live" ? "live, read-only" : "settings only"})${C.x}`);
try {
  if (MODE === "self") await selfTest();
  else if (MODE === "live") await liveCheck(opt("live"));
  else await configChecks(readEnv(ENV_FILE), { strict: true });
} catch (e) {
  results.push({ section: "run", name: "check script", status: "FAIL", info: e.message });
  console.error(`${C.r}The check itself stopped:${C.x}`, VERBOSE ? e : e.message);
}
const count = (s) => results.filter((r) => r.status === s).length;
console.log(`\n${C.b}Summary${C.x}  ${C.g}${count("PASS")} passed${C.x} · ${count("FAIL") ? C.r : ""}${count("FAIL")} failed${C.x} · ${C.y}${count("WARN")} warnings${C.x} · ${C.d}${count("SKIP")} skipped${C.x}  ${C.d}(${((Date.now() - started) / 1000).toFixed(1)} s)${C.x}`);
if (count("FAIL")) {
  console.log(`\n${C.r}${C.b}Failed:${C.x}`);
  for (const r of results.filter((x) => x.status === "FAIL")) console.log(`  • [${r.section}] ${r.name} – ${r.info.split("\n")[0]}`);
}
if (count("WARN")) {
  console.log(`\n${C.y}${C.b}Warnings:${C.x}`);
  for (const r of results.filter((x) => x.status === "WARN")) console.log(`  • [${r.section}] ${r.name} – ${r.info}`);
}
console.log(count("FAIL") ? `\n${C.r}Something needs fixing.${C.x} Run with --verbose for details.` : `\n${C.g}${C.b}Everything checked is working.${C.x}`);
process.exit(count("FAIL") ? 1 : 0);
