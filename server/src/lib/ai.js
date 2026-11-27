import { cfg } from "../config.js";

/**
 * One place for every AI call on the server:
 *  - chatJSON: understanding messages (Anthropic Claude or OpenAI, whichever key is set)
 *  - transcribe: voice notes (OpenAI Whisper – Anthropic has no speech-to-text)
 * Used by Desk's AI suggestions (/api/ai/json) and by the WhatsApp assistant.
 */

export function provider() {
  const p = cfg.assistant.provider;
  if (p === "anthropic" && cfg.anthropicKey) return "anthropic";
  if (p === "openai" && cfg.assistant.openaiKey) return "openai";
  if (cfg.anthropicKey) return "anthropic";
  if (cfg.assistant.openaiKey) return "openai";
  return "";
}
export const aiReady = () => Boolean(provider());
export const voiceReady = () => Boolean(cfg.assistant.openaiKey);

/** Pulls the first JSON object out of a model answer. */
export function extractJson(text) {
  const t = String(text || "").replace(/^```(?:json)?\s*|\s*```$/g, "").trim();
  try {
    return JSON.parse(t);
  } catch {
    const m = t.match(/\{[\s\S]*\}/);
    if (!m) throw Object.assign(new Error("AI did not return JSON"), { code: "bad_json" });
    return JSON.parse(m[0]);
  }
}

async function anthropic(system, user, maxTokens) {
  const r = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": cfg.anthropicKey, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({ model: cfg.anthropicModel, max_tokens: maxTokens, system, messages: [{ role: "user", content: user }] }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error((j.error && j.error.message) || `Anthropic error ${r.status}`), { code: "ai_error" });
  return (j.content || []).filter((c) => c.type === "text").map((c) => c.text).join("");
}

async function openai(system, user, maxTokens) {
  const r = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: { Authorization: `Bearer ${cfg.assistant.openaiKey}`, "content-type": "application/json" },
    body: JSON.stringify({
      model: cfg.assistant.openaiModel,
      max_completion_tokens: maxTokens,
      response_format: { type: "json_object" },
      messages: [{ role: "system", content: system }, { role: "user", content: user }],
    }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error((j.error && j.error.message) || `OpenAI error ${r.status}`), { code: "ai_error" });
  return (j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content) || "";
}

/** Test hook: replace the model with a function (system, user) => object. */
let fake = null;
export const setFakeAI = (fn) => (fake = fn);

export async function chatJSON(system, user, { maxTokens = 2000 } = {}) {
  if (fake) return fake(system, user);
  const p = provider();
  if (!p) throw Object.assign(new Error("No AI key configured"), { code: "sampling_disabled" });
  const sys = system + "\n\nReply with valid JSON only. No prose, no code fences.";
  const text = p === "anthropic" ? await anthropic(sys, user, maxTokens) : await openai(sys, user, maxTokens);
  return extractJson(text);
}

/** Voice note → text. names help Whisper spell the team's names. */
export async function transcribe(bytes, mime = "audio/ogg", names = []) {
  if (fake && fake.transcribe) return fake.transcribe(bytes, mime);
  if (!voiceReady()) throw Object.assign(new Error("OPENAI_API_KEY not set – cannot read voice notes"), { code: "no_voice" });
  const ext = mime.includes("ogg") ? "ogg" : mime.includes("mpeg") ? "mp3" : mime.includes("wav") ? "wav" : "m4a";
  const form = new FormData();
  form.append("model", cfg.assistant.transcribeModel);
  // Romanised Hinglish on purpose: Whisper copies the prompt's script, so it writes "kal tak ho jayega" instead of Devanagari guesses.
  form.append("prompt", `Office ka kaam, Hinglish mein: task ho gaya, abhi kar raha hoon, kal tak ho jayega, approval chahiye. Names: ${names.join(", ")}.`);
  form.append("file", new Blob([bytes], { type: mime }), `voice.${ext}`);
  const r = await fetch("https://api.openai.com/v1/audio/transcriptions", {
    method: "POST",
    headers: { Authorization: `Bearer ${cfg.assistant.openaiKey}` },
    body: form,
  });
  if (!r.ok) throw new Error(`transcription failed ${r.status} ${await r.text()}`);
  return String((await r.json()).text || "").trim();
}
