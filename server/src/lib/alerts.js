/**
 * In-app notifications (the bell in Desk's header).
 * One record per event in the "alerts" collection, which Desk reads live like every other collection:
 *   { kind, title, body, who, codes, at, read }
 * kind: done · working · stuck · remark · message · reply · new · system
 * Never throws – a notification must not break the work that triggered it.
 */
import * as store from "./store.js";

const KEEP = 300; // newest kept; older ones are removed as new ones arrive

export const KINDS = ["done", "working", "stuck", "remark", "message", "reply", "new", "system"];

export async function alert({ kind = "message", title, body = "", who = "", codes = [] }) {
  if (!title) return null;
  try {
    const rec = {
      kind: KINDS.includes(kind) ? kind : "message",
      title: String(title).slice(0, 160),
      body: String(body || "").slice(0, 600),
      who: String(who || ""),
      codes: [...new Set(codes)].slice(0, 20),
      at: new Date().toISOString(),
      read: false,
    };
    const r = await store.add("alerts", rec);
    prune().catch(() => {});
    return { id: r.id, ...rec };
  } catch (e) {
    console.error("[alerts]", e.message);
    return null;
  }
}

let pruning = false;
async function prune() {
  if (pruning) return;
  pruning = true;
  try {
    const all = await store.list("alerts");
    if (all.length <= KEEP) return;
    const old = all.sort((a, b) => String(b.data.at).localeCompare(String(a.data.at))).slice(KEEP);
    for (const r of old) await store.remove("alerts", r.id);
  } finally {
    pruning = false;
  }
}
