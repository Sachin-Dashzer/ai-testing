import { Router } from "express";
import { COLLECTIONS, Doc } from "../models/Doc.js";
import { bus } from "../lib/bus.js";
import * as store from "../lib/store.js";

/**
 * Generic data API used by Desk through the client shim.
 *   GET    /api/data/:coll            list
 *   GET    /api/data/:coll/:id        one
 *   PUT    /api/data/:coll/:id        replace (doc().set)
 *   PATCH  /api/data/:coll/:id        merge   (doc().update)
 *   POST   /api/data/:coll            add     (collection().add)
 *   DELETE /api/data/:coll/:id        delete
 *   GET    /api/stream                server-sent events: {coll} whenever a collection changes
 */
const r = Router();

r.param("coll", (req, res, next, coll) => (COLLECTIONS.has(coll) ? next() : res.status(404).json({ error: "unknown_collection" })));

const wrap = (fn) => (req, res) =>
  fn(req, res).catch((e) => res.status(e.status || 500).json({ error: e.message || "server_error" }));

r.get("/data/:coll", wrap(async (req, res) => res.json({ docs: await store.list(req.params.coll) })));
r.get(
  "/data/:coll/:id",
  wrap(async (req, res) => {
    const d = await store.get(req.params.coll, req.params.id);
    res.json(d ? { exists: true, ...d } : { exists: false, id: req.params.id });
  })
);
r.put("/data/:coll/:id", wrap(async (req, res) => res.json(await store.set(req.params.coll, req.params.id, req.body))));
r.patch("/data/:coll/:id", wrap(async (req, res) => res.json(await store.update(req.params.coll, req.params.id, req.body))));
r.post("/data/:coll", wrap(async (req, res) => res.status(201).json(await store.add(req.params.coll, req.body))));
r.delete(
  "/data/:coll/:id",
  wrap(async (req, res) => {
    await store.remove(req.params.coll, req.params.id);
    res.json({ ok: true });
  })
);

/*
 * Changes made by ANOTHER server instance (Vercel runs several, and a WhatsApp message may land on a different
 * one than the open Desk tab) never reach this instance's bus. While any tab is listening here, the database is
 * checked every few seconds and a change is announced for each collection whose count or latest update moved.
 */
const POLL_MS = Number(process.env.LIVE_POLL_MS || 3000);
let listeners = 0,
  poller = null,
  seen = null;
async function fingerprint() {
  const rows = await Doc.aggregate([{ $match: { coll: { $in: [...COLLECTIONS] } } }, { $group: { _id: "$coll", n: { $sum: 1 }, t: { $max: "$updatedAt" } } }]);
  const m = new Map([...COLLECTIONS].map((c) => [c, "0|0"]));
  for (const x of rows) m.set(x._id, `${x.n}|${x.t ? new Date(x.t).getTime() : 0}`);
  return m;
}
function startPolling() {
  if (poller || store.usingMemory() || !POLL_MS) return;
  poller = setInterval(async () => {
    try {
      const now = await fingerprint();
      if (seen) for (const [c, v] of now) if (seen.get(c) !== v) bus.emit("change", { coll: c, at: Date.now() });
      seen = now;
    } catch {
      /* database briefly unavailable – try again next round */
    }
  }, POLL_MS);
  poller.unref && poller.unref();
}
function stopPolling() {
  if (poller) clearInterval(poller);
  poller = null;
  seen = null;
}

r.get("/stream", (req, res) => {
  res.set({ "Content-Type": "text/event-stream", "Cache-Control": "no-cache, no-transform", Connection: "keep-alive", "X-Accel-Buffering": "no" });
  res.flushHeaders();
  res.write("retry: 3000\n\n");
  const send = (e) => res.write(`data: ${JSON.stringify(e)}\n\n`);
  // A reconnect (Vercel ends long requests, phones sleep) may have missed changes: refresh everything once.
  for (const c of COLLECTIONS) send({ coll: c, at: Date.now() });
  const ping = setInterval(() => res.write(": ping\n\n"), 25000);
  bus.on("change", send);
  listeners++;
  startPolling();
  req.on("close", () => {
    clearInterval(ping);
    bus.off("change", send);
    if (--listeners <= 0) (listeners = 0), stopPolling();
  });
});

export default r;
