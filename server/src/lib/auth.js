import crypto from "node:crypto";
import jwt from "jsonwebtoken";
import { cfg } from "../config.js";

const same = (a, b) => {
  const x = Buffer.from(String(a || ""));
  const y = Buffer.from(String(b || ""));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
};

export const checkPassword = (pw) => cfg.openAccess || same(pw, cfg.deskPassword);
export const issueToken = () => jwt.sign({ sub: "ankit" }, cfg.jwtSecret, { expiresIn: cfg.jwtTtl });

/** Desk web app: Bearer token in the header, or ?token= for the live-update stream (EventSource cannot set headers). */
export function requireUser(req, res, next) {
  const h = req.get("authorization") || "";
  const token = h.startsWith("Bearer ") ? h.slice(7) : req.query.token;
  try {
    jwt.verify(String(token || ""), cfg.jwtSecret);
    return next();
  } catch {
    return res.status(401).json({ error: "signed_out" });
  }
}

/** Connector (REST): Bearer CONNECTOR_TOKEN. */
export function requireConnector(req, res, next) {
  const h = req.get("authorization") || "";
  if (cfg.connectorToken && h.startsWith("Bearer ") && same(h.slice(7), cfg.connectorToken)) return next();
  return res.status(401).json({ error: "bad_connector_token" });
}

/** Simple in-memory limiter for the login route. */
const tries = new Map();
export function loginLimiter(req, res, next) {
  const k = req.ip;
  const now = Date.now();
  const t = (tries.get(k) || []).filter((x) => now - x < 15 * 60 * 1000);
  if (t.length >= 10) return res.status(429).json({ error: "too_many_attempts" });
  t.push(now);
  tries.set(k, t);
  next();
}
