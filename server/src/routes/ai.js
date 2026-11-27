import { Router } from "express";
import { aiReady, chatJSON } from "../lib/ai.js";

/**
 * Replaces claude.ai's "sample" capability for Desk's AI suggestions
 * (task breakdown, top 3). Works with ANTHROPIC_API_KEY or OPENAI_API_KEY; without either Desk simply hides those suggestions.
 */
const r = Router();

r.get("/status", (req, res) => res.json({ ai: aiReady() }));

r.post("/json", async (req, res) => {
  if (!aiReady()) return res.status(503).json({ error: "sampling_disabled" });
  const prompt = String((req.body && req.body.prompt) || "").slice(0, 20000);
  if (!prompt) return res.status(400).json({ error: "empty_prompt" });
  try {
    res.json({ result: await chatJSON("You answer requests from a task desk app.", prompt) });
  } catch (e) {
    res.status(502).json({ error: "ai_error", detail: e.message });
  }
});

export default r;
