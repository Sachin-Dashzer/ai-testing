import crypto from "node:crypto";
import { Doc } from "../models/Doc.js";
import { changed } from "./bus.js";

export const newId = () => crypto.randomBytes(15).toString("base64url").slice(0, 20).toLowerCase();

/* ---- Backend: MongoDB normally; an in-memory map when DESK_MEMORY_DB=1 (demos and tests only – nothing is saved) ---- */
const mem = process.env.DESK_MEMORY_DB === "1" ? new Map() : null;
const mk = (coll, key) => coll + "\u0000" + key;
const memRows = (coll) => [...mem.values()].filter((r) => r.coll === coll);
export const usingMemory = () => Boolean(mem);

export async function list(coll) {
  if (mem) return memRows(coll).map((r) => ({ id: r.key, data: structuredClone(r.data), version: r.version, updatedAt: r.updatedAt }));
  const rows = await Doc.find({ coll }).lean();
  return rows.map((r) => ({ id: r.key, data: r.data, version: r.version, updatedAt: r.updatedAt }));
}

export async function get(coll, key) {
  if (mem) {
    const r = mem.get(mk(coll, key));
    return r ? { id: r.key, data: structuredClone(r.data), version: r.version, updatedAt: r.updatedAt } : null;
  }
  const r = await Doc.findOne({ coll, key }).lean();
  return r ? { id: r.key, data: r.data, version: r.version, updatedAt: r.updatedAt } : null;
}

/** Replace the whole document (Desk's doc().set). */
export async function set(coll, key, data) {
  if (mem) {
    const old = mem.get(mk(coll, key));
    mem.set(mk(coll, key), { coll, key, data: structuredClone(data || {}), version: (old ? old.version : 0) + 1, updatedAt: new Date() });
    changed(coll);
    return { id: key, version: mem.get(mk(coll, key)).version };
  }
  const r = await Doc.findOneAndUpdate(
    { coll, key },
    { $set: { data: data || {} }, $inc: { version: 1 } },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  ).lean();
  changed(coll);
  return { id: r.key, version: r.version };
}

/** Merge top-level fields (Desk's doc().update). Fails if the document does not exist. */
export async function update(coll, key, patch) {
  const $set = {};
  for (const [k, v] of Object.entries(patch || {})) $set["data." + k] = v;
  if (mem) {
    const old = mem.get(mk(coll, key));
    if (!old) throw Object.assign(new Error("not_found"), { status: 404 });
    Object.assign(old.data, structuredClone(patch || {}));
    old.version++;
    old.updatedAt = new Date();
    changed(coll);
    return { id: key, version: old.version };
  }
  const r = await Doc.findOneAndUpdate({ coll, key }, { $set, $inc: { version: 1 } }, { new: true }).lean();
  if (!r) {
    const e = new Error("not_found");
    e.status = 404;
    throw e;
  }
  changed(coll);
  return { id: r.key, version: r.version };
}

export async function add(coll, data) {
  const key = newId();
  if (mem) mem.set(mk(coll, key), { coll, key, data: structuredClone(data || {}), version: 1, updatedAt: new Date() });
  else await Doc.create({ coll, key, data: data || {} });
  changed(coll);
  return { id: key, version: 1 };
}

/** True for the first caller only; false for every later or concurrent caller.
    Relies on the unique {coll, key} index of the Doc model. */
export async function claim(coll, key, data = {}) {
  if (mem) {
    if (mem.has(mk(coll, key))) return false;
    mem.set(mk(coll, key), { coll, key, data: structuredClone(data), version: 1, updatedAt: new Date() });
    return true;
  }
  try {
    await Doc.create({ coll, key, data });
    return true;
  } catch (e) {
    if (e && e.code === 11000) return false;
    throw e;
  }
}

export async function remove(coll, key) {
  if (mem) mem.delete(mk(coll, key));
  else await Doc.deleteOne({ coll, key });
  changed(coll);
}

/** Task code as Desk prints it: T = with a team member, A = Ankit's own; then the task number. */
export const codeOf = (m, team) => (m.no ? (team.includes(m.with) ? "T" : "A") + m.no : "");

export async function teamNames() {
  const c = await get("config", "main");
  const base = ["Praveen", "Gursimer", "Sachin", "Piyush", "CA Manish", "Vaibhav", "Himanshu", "Pulkit", "Jitender", "Nitin"]; // same as Desk's TEAM
  const extra = (c && c.data && c.data.people) || [];
  return [...new Set([...base, ...extra])];
}

export async function phoneBook() {
  const c = await get("config", "main");
  return (c && c.data && c.data.phones) || {};
}

/** Finds a task by its code: "T95"/"A101" (task number) or "#<record id>" for tasks without a number. */
export async function findTaskByCode(code) {
  code = String(code || "");
  if (code.startsWith("#")) return get("matters", code.slice(1));
  const no = Number(code.replace(/^[AT]/i, ""));
  if (!no) return null;
  if (mem) {
    const m = memRows("matters").find((x) => Number(x.data.no) === no);
    return m ? { id: m.key, data: structuredClone(m.data) } : null;
  }
  const r = await Doc.findOne({ coll: "matters", "data.no": no }).lean();
  return r ? { id: r.key, data: r.data } : null;
}
