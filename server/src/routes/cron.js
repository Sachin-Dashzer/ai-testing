import crypto from "node:crypto";
import { Router } from "express";
import { cfg } from "../config.js";
import { tick } from "../lib/scheduler.js";

/**
 * GET /api/cron – runs whatever is due: morning brief, evening wrap, team reminders, calendar pings.
 * Vercel Cron calls it (see vercel.json) with "Authorization: Bearer <CRON_SECRET>".
 * Any other scheduler can call  /api/cron?token=<CRON_SECRET>.
 * Each slot is claimed in the database first, so extra or overlapping calls never send twice.
 */
const r = Router();
const same = (a, b) => {
  const x = Buffer.from(String(a || "")),
    y = Buffer.from(String(b || ""));
  return x.length === y.length && x.length > 0 && crypto.timingSafeEqual(x, y);
};

r.get("/", async (req, res) => {
  const h = req.get("authorization") || "";
  const given = h.startsWith("Bearer ") ? h.slice(7) : req.query.token;
  if (!cfg.cronSecret || !same(given, cfg.cronSecret)) return res.status(401).json({ error: "bad_cron_secret" });
  try {
    const ran = await tick();
    res.json({ ok: true, ran, at: new Date().toISOString() });
  } catch (e) {
    console.error("[cron]", e);
    res.status(500).json({ ok: false, error: e.message });
  }
});

export default r;
