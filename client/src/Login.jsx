import React, { useState } from "react";
import { login } from "./api.js";

const wrap = {
  minHeight: "100vh",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  background: "#F4F2EE",
  fontFamily: "'IBM Plex Sans', system-ui, sans-serif",
  padding: 16,
};
const card = { background: "#fff", border: "1px solid #E2DED6", borderRadius: 16, padding: 24, width: "100%", maxWidth: 360 };
const input = { width: "100%", padding: "12px 14px", fontSize: 16, borderRadius: 10, border: "1px solid #D4CFC4", boxSizing: "border-box" };
const btn = { width: "100%", marginTop: 12, padding: "12px 14px", fontSize: 16, fontWeight: 600, borderRadius: 10, border: 0, background: "#1A1A1A", color: "#fff", cursor: "pointer" };

export default function Login({ onDone }) {
  const [pw, setPw] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setErr("");
    try {
      await login(pw);
      onDone();
    } catch (x) {
      setErr(x.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div style={wrap}>
      <form style={card} onSubmit={submit}>
        <h1 style={{ margin: "0 0 4px", fontSize: 22 }}>Ankit Desk</h1>
        <p style={{ margin: "0 0 16px", color: "#6B675F", fontSize: 14 }}>Sign in to open your desk.</p>
        <label htmlFor="pw" style={{ fontSize: 13, fontWeight: 600 }}>
          Password
        </label>
        <input id="pw" type="password" autoComplete="current-password" autoFocus value={pw} onChange={(e) => setPw(e.target.value)} style={{ ...input, marginTop: 6 }} />
        {err && <p style={{ color: "#B42318", fontSize: 14, margin: "8px 0 0" }}>{err}</p>}
        <button style={btn} disabled={busy || !pw}>
          {busy ? "Signing in…" : "Sign in"}
        </button>
      </form>
    </div>
  );
}
