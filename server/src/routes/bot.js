import { Router } from "express";
import { requireConnector, requireUser } from "../lib/auth.js";
import * as conn from "../lib/connector.js";
import { waReady } from "../lib/whatsapp.js";

const wrap = (fn) => (req, res) =>
  fn(req, res).catch((e) => res.status(e.status || 400).json({ ok: false, error: e.message, code: e.code || "" }));

/** For the MERN Desk (signed-in Ankit). */
export const botRoutes = Router();
botRoutes.use(requireUser);
botRoutes.get("/status", (req, res) => res.json({ whatsapp: waReady() }));
botRoutes.post("/send_tasks", wrap(async (req, res) => res.json(await conn.send_tasks(req.body))));
/** A task assigned on a Desk screen: created here so it gets its number (T95) and goes out on WhatsApp at once. */
botRoutes.post("/add_task", wrap(async (req, res) => res.json(await conn.add_task(req.body || {}))));
botRoutes.get("/replies", wrap(async (req, res) => res.json(await conn.list_replies({ status: req.query.status || "new" }))));
botRoutes.post("/reply", wrap(async (req, res) => res.json(await conn.reply_to(req.body || {}))));
botRoutes.post("/to_owner", wrap(async (req, res) => res.json(await conn.to_owner(req.body || {}))));
botRoutes.post("/assistant", wrap(async (req, res) => res.json(await conn.assistant(req.body || {}))));
botRoutes.post("/ack_replies", wrap(async (req, res) => res.json(await conn.ack_replies({ acks: req.body.acks, close_here: true, by: "desk" }))));

/** For the claude.ai-hosted Desk or any other client holding CONNECTOR_TOKEN. */
export const connectorRoutes = Router();
connectorRoutes.use(requireConnector);
connectorRoutes.post("/send_tasks", wrap(async (req, res) => res.json(await conn.send_tasks(req.body))));
connectorRoutes.get("/list_replies", wrap(async (req, res) => res.json(await conn.list_replies({ status: req.query.status || "new" }))));
connectorRoutes.post("/ack_replies", wrap(async (req, res) => res.json(await conn.ack_replies({ acks: req.body.acks, close_here: false, by: "connector" }))));
connectorRoutes.post("/assistant", wrap(async (req, res) => res.json(await conn.assistant(req.body || {}))));
connectorRoutes.get("/tasks", wrap(async (req, res) => res.json(await conn.list_tasks({ status: req.query.status, who: req.query.who }))));
connectorRoutes.post("/add_task", wrap(async (req, res) => res.json(await conn.add_task(req.body || {}))));
connectorRoutes.post("/update_task", wrap(async (req, res) => res.json(await conn.update_task(req.body || {}))));
connectorRoutes.post("/add_event", wrap(async (req, res) => res.json(await conn.add_event(req.body || {}))));
