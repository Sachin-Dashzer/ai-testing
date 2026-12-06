/**
 * Recreates the small part of the claude.ai artifact runtime that Ankit Desk uses,
 * on top of this project's Express API:
 *   claude.use("db")         → collection()/doc() with onSnapshot, set, update, add, delete
 *   claude.use("sample")     → AI JSON answers via /api/ai/json (only if the server has an API key)
 *   claude.use("dictation")  → the browser's own speech recognition (Chrome, Edge, Android)
 * plus window.deskBot, which Desk uses to send through the WhatsApp business number.
 */
import { api, getToken } from "../api.js";

/* ---------- db ---------- */
function makeDb() {
  const cache = new Map(); // coll -> array of {id, data}
  const collSubs = new Map(); // coll -> Set of {cb, err}
  const docSubs = new Map(); // "coll/id" -> Set of {cb, err}

  const snapOf = (rows) => ({
    docs: rows.map((r) => ({ id: r.id, data: () => structuredClone(r.data || {}) })),
    size: rows.length,
    empty: !rows.length,
    metadata: { fromCache: false },
  });
  const docSnap = (id, row) => ({ id, exists: Boolean(row), data: () => (row ? structuredClone(row.data || {}) : undefined), metadata: { fromCache: false } });

  async function refresh(coll) {
    try {
      const { docs } = await api(`/api/data/${coll}`);
      cache.set(coll, docs);
      (collSubs.get(coll) || new Set()).forEach((s) => s.cb(snapOf(docs)));
      for (const [k, subs] of docSubs) {
        const [c, id] = k.split("/");
        if (c !== coll) continue;
        const row = docs.find((d) => d.id === id);
        subs.forEach((s) => s.cb(docSnap(id, row)));
      }
    } catch (e) {
      (collSubs.get(coll) || new Set()).forEach((s) => s.err && s.err(e));
    }
  }

  // Live updates: the server announces which collection changed
  let es;
  const openStream = () => {
    es = new EventSource(`/api/stream?token=${encodeURIComponent(getToken())}`);
    es.onmessage = (m) => {
      try {
        const { coll } = JSON.parse(m.data);
        if (collSubs.has(coll) || [...docSubs.keys()].some((k) => k.startsWith(coll + "/"))) refresh(coll);
      } catch {
        /* ignore */
      }
    };
    es.onerror = () => {
      /* EventSource reconnects on its own */
    };
  };
  openStream();
  // Catch up after the phone wakes up or the tab comes back
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") new Set([...collSubs.keys(), ...[...docSubs.keys()].map((k) => k.split("/")[0])]).forEach(refresh);
  });

  const docRef = (coll, id) => ({
    id,
    set: (data) => api(`/api/data/${coll}/${encodeURIComponent(id)}`, { method: "PUT", body: data }).then(() => refresh(coll)),
    update: (patch) => api(`/api/data/${coll}/${encodeURIComponent(id)}`, { method: "PATCH", body: patch }).then(() => refresh(coll)),
    delete: () => api(`/api/data/${coll}/${encodeURIComponent(id)}`, { method: "DELETE" }).then(() => refresh(coll)),
    get: async () => {
      const r = await api(`/api/data/${coll}/${encodeURIComponent(id)}`);
      return docSnap(id, r.exists ? r : null);
    },
    onSnapshot(cb, err) {
      const k = `${coll}/${id}`;
      if (!docSubs.has(k)) docSubs.set(k, new Set());
      const sub = { cb, err };
      docSubs.get(k).add(sub);
      refresh(coll);
      return () => docSubs.get(k).delete(sub);
    },
  });

  return {
    collection(coll) {
      return {
        doc: (id) => docRef(coll, id),
        add: (data) => api(`/api/data/${coll}`, { method: "POST", body: data }).then((r) => (refresh(coll), docRef(coll, r.id))),
        get: async () => {
          await refresh(coll);
          return snapOf(cache.get(coll) || []);
        },
        onSnapshot(cb, err) {
          if (!collSubs.has(coll)) collSubs.set(coll, new Set());
          const sub = { cb, err };
          collSubs.get(coll).add(sub);
          if (cache.has(coll)) cb(snapOf(cache.get(coll)));
          refresh(coll);
          return () => collSubs.get(coll).delete(sub);
        },
      };
    },
    doc(path) {
      const [coll, id] = String(path).split("/");
      return docRef(coll, id);
    },
  };
}

/* ---------- AI ---------- */
async function makeSample() {
  try {
    const { ai } = await api("/api/ai/status");
    if (!ai) return null;
  } catch {
    return null;
  }
  return {
    async json(prompt) {
      try {
        const r = await api("/api/ai/json", { method: "POST", body: { prompt } });
        return r.result;
      } catch (e) {
        throw Object.assign(new Error("sampling failed"), { code: e.status === 503 ? "sampling_disabled" : "sampling_failed" });
      }
    },
  };
}

/* ---------- dictation ---------- */
function makeDictation() {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) return null;
  let rec = null;
  const finals = new Set();
  const states = new Set();
  const emit = (state) => states.forEach((f) => f({ state }));
  return {
    onFinal: (f) => finals.add(f),
    onState: (f) => states.add(f),
    start() {
      if (rec) return;
      rec = new SR();
      rec.lang = "en-IN";
      rec.continuous = true;
      rec.interimResults = false;
      rec.onresult = (e) => {
        for (let i = e.resultIndex; i < e.results.length; i++) if (e.results[i].isFinal) finals.forEach((f) => f({ text: e.results[i][0].transcript }));
      };
      rec.onend = () => {
        rec = null;
        emit("idle");
      };
      rec.onerror = () => {
        rec = null;
        emit("idle");
      };
      rec.start();
      emit("listening");
    },
    stop() {
      if (rec) rec.stop();
    },
  };
}

/* ---------- install ---------- */
export async function installShim() {
  const db = makeDb();
  const samplePromise = makeSample();
  const dictation = makeDictation();
  window.claude = {
    async use(name) {
      if (name === "db") return db;
      if (name === "sample") return samplePromise;
      if (name === "dictation") return dictation;
      return null;
    },
  };
  // WhatsApp business number (only when the server has WhatsApp configured)
  try {
    const { whatsapp } = await api("/api/bot/status");
    if (whatsapp) {
      window.deskBot = {
        send: (payload) => api("/api/bot/send_tasks", { method: "POST", body: payload }).catch((e) => ({ ok: false, error: e.message })),
        // A task assigned in Desk: the server creates it (so it gets its code) and sends it to the person
        assign: (payload) => api("/api/bot/add_task", { method: "POST", body: payload }),
        ack: (acks) => api("/api/bot/ack_replies", { method: "POST", body: { acks } }),
        // Morning brief / Evening wrap to Ankit's own WhatsApp, from the business number
        own: (payload) => api("/api/bot/to_owner", { method: "POST", body: payload }).catch((e) => ({ ok: false, error: e.message })),
        // Reply to a message in "Replies to check", from the business number
        reply: (payload) => api("/api/bot/reply", { method: "POST", body: payload }).catch((e) => ({ ok: false, error: e.message })),
      };
    }
  } catch {
    /* no bot – Desk opens WhatsApp on the phone as before */
  }
}
