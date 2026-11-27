import { Router } from "express";
import { cfg } from "../config.js";
import { handleOwner } from "../lib/assistant/owner.js";
import * as D from "../lib/desk.js";
import { messageText, processReply, storeInbound } from "../lib/replies.js";
import * as store from "../lib/store.js";
import { toOwner, validSignature } from "../lib/whatsapp.js";
import { Outbox } from "../models/Outbox.js";

/**
 * Meta WhatsApp Cloud API webhook.
 * In Meta > WhatsApp > Configuration set:
 *   Callback URL: PUBLIC_URL/whatsapp/webhook
 *   Verify token: WA_VERIFY_TOKEN
 *   Subscribe to: messages
 *
 * Messages from Ankit's own number (OWNER_PHONE, or "Your number" in Desk) go to the AI assistant,
 * which adds / updates / closes tasks in Desk. Everyone else is a team member replying about tasks.
 */
const r = Router();

/** Older than this and Meta is re-delivering something from hours ago, not a live message. */
const STALE_MIN = 15;

r.get("/webhook", (req, res) => {
  if (req.query["hub.mode"] === "subscribe" && req.query["hub.verify_token"] === cfg.wa.verifyToken) {
    return res.status(200).send(req.query["hub.challenge"]);
  }
  res.sendStatus(403);
});

/** One message from Ankit: understand it, change Desk, answer him. */
export async function ownerMessage(msg, owner) {
  // One claim, no get-then-set: two concurrent Meta retries cannot both win.
  if (!(await store.claim("_seen", msg.id, { at: new Date().toISOString() }))) return null;
  const ageMin = msg.timestamp ? (Date.now() - Number(msg.timestamp) * 1000) / 60000 : 0;
  const stale = ageMin > STALE_MIN;
  const team = D.teamOf(await D.deskConfig());
  const { text, voice, media } = await messageText(msg, ["Ankit", ...team]);
  if (!text) {
    const why = media.includes("voice note") ? "I could not read that voice note. Please send it again or type it." : "Please send a text or a voice note.";
    await toOwner(owner, why);
    return { reply: why };
  }
  // What he swiped onto, or the list he was just sent (so "1 done" works)
  let quotedText = "",
    contextCodes = [];
  try {
    const qid = msg.context && msg.context.id;
    if (qid) {
      const q = await Outbox.findOne({ messageId: qid }).lean();
      if (q) (quotedText = q.text || ""), (contextCodes = q.taskCodes || []);
    } else {
      const last = await Outbox.findOne({ phone: owner, kind: "owner" }).sort({ createdAt: -1 }).lean();
      if (last && /^\*On you/.test(last.text || "") && Date.now() - new Date(last.createdAt).getTime() < 12 * 3600 * 1000) contextCodes = last.taskCodes || [];
    }
  } catch {
    /* no outbox (demo mode) */
  }
  const out = await handleOwner(text, { quotedText, contextCodes, stale });
  const late = Math.round(ageMin);
  if (!out.reply) {
    // An acknowledgement ("ok", "thanks"), or a late chat message: answering would only start a loop.
    console.log(`[assistant] Ankit: "${text.slice(0, 80)}" → no reply needed (arrived ${late} min late)`);
    return out;
  }
  const reply =
    (voice ? `🎙 _“${text.slice(0, 300)}”_\n\n` : "") +
    (stale ? `_(Your message from ${late} min ago reached me only now.)_\n\n` : "") +
    out.reply;
  await toOwner(owner, reply, out.codes || []);
  console.log(`[assistant] Ankit: "${text.slice(0, 80)}" → ${out.reply.split("\n")[0].slice(0, 80)}`);
  return out;
}

r.post("/webhook", async (req, res) => {
  if (!validSignature(req.rawBody, req.get("x-hub-signature-256"))) return res.sendStatus(401);
  // Always-on server: answer Meta at once and work afterwards.
  // Vercel (WEBHOOK_SYNC): finish the work first – a sleeping function may never run what comes after the response.
  // Duplicate deliveries are ignored either way, so a Meta retry is harmless.
  if (!cfg.webhookSync) res.sendStatus(200);
  try {
    for (const entry of req.body.entry || []) {
      for (const ch of entry.changes || []) {
        const v = ch.value || {};
        const names = Object.fromEntries((v.contacts || []).map((c) => [c.wa_id, c.profile && c.profile.name]));
        for (const msg of v.messages || []) {
          try {
            const owner = D.ownerPhone(await D.deskConfig());
            if (owner && D.digits(msg.from) === owner) {
              await ownerMessage(msg, owner);
              continue;
            }
            const reply = await storeInbound(msg, names[msg.from]);
            if (reply) {
              const out = await processReply(reply);
              console.log(`[reply] ${reply.name}: "${reply.text}" → ${out.outcome} ${out.codes.join(",")}`);
            }
          } catch (e) {
            console.error("[webhook] message failed", msg.id, e);
          }
        }
      }
    }
  } catch (e) {
    console.error("[webhook]", e);
  }
  if (cfg.webhookSync) res.sendStatus(200);
});

export default r;
