import { Router } from "express";
import { COLLECTIONS } from "../models/Doc.js";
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

r.get("/stream", (req, res) => {
  res.set({ "Content-Type": "text/event-stream", "Cache-Control": "no-cache, no-transform", Connection: "keep-alive", "X-Accel-Buffering": "no" });
  res.flushHeaders();
  res.write("retry: 3000\n\n");
  const send = (e) => res.write(`data: ${JSON.stringify(e)}\n\n`);
  const ping = setInterval(() => res.write(": ping\n\n"), 25000);
  bus.on("change", send);
  req.on("close", () => {
    clearInterval(ping);
    bus.off("change", send);
  });
});

export default r;
