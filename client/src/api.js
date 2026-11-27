const KEY = "ad.token";

export const getToken = () => {
  try {
    return localStorage.getItem(KEY) || "";
  } catch {
    return "";
  }
};
export const setToken = (t) => {
  try {
    t ? localStorage.setItem(KEY, t) : localStorage.removeItem(KEY);
  } catch {
    /* private mode */
  }
};

export function signOut() {
  setToken("");
  window.location.reload();
}

export async function api(path, { method = "GET", body } = {}) {
  const r = await fetch(path, {
    method,
    headers: { Authorization: "Bearer " + getToken(), ...(body !== undefined ? { "Content-Type": "application/json" } : {}) },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  if (r.status === 401) {
    signOut();
    throw Object.assign(new Error("signed_out"), { code: "signed_out" });
  }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(j.error || "request_failed"), { code: j.code || j.error || "request_failed", status: r.status });
  return j;
}

export async function login(password) {
  const r = await fetch("/api/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ password }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error === "too_many_attempts" ? "Too many attempts – wait 15 minutes." : "Wrong password.");
  setToken(j.token);
}
