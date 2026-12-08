import React, { useEffect, useRef, useState } from "react";
import { installShim } from "./shim/claudeShim.js";

/**
 * Hosts the existing Ankit Desk UI (public/legacy/*) inside the React app.
 * Desk renders itself into the markup below and talks to the server through the shim,
 * so every screen – Today, Clients, People, Calendar, Money, Growth – works unchanged.
 * Screens can be moved into React components one at a time later without breaking anything.
 */
let started = false; // Desk's script must run only once per page load

export default function DeskHost() {
  const ref = useRef(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (started) return;
    started = true;
    (async () => {
      try {
        const v = typeof __BUILD__ === "string" ? __BUILD__ : "dev";
        const css = document.createElement("link");
        css.rel = "stylesheet";
        css.href = `/legacy/desk.css?v=${v}`;
        document.head.appendChild(css);

        const body = await fetch(`/legacy/desk-body.html?v=${v}`).then((r) => {
          if (!r.ok) throw new Error("Desk files missing – run scripts/sync-legacy.mjs");
          return r.text();
        });
        ref.current.innerHTML = body;

        // Phone back button: Desk already switches tab on hashchange, so give every tab a history entry.
        if (!location.hash) history.replaceState(null, "", "#today");
        document.addEventListener(
          "click",
          (ev) => {
            const b = ev.target && ev.target.closest && ev.target.closest("[data-tab]");
            if (b && b.dataset.tab) location.hash = b.dataset.tab;
          },
          true
        );

        await installShim();

        const s = document.createElement("script");
        s.src = `/legacy/desk.js?v=${v}`;
        s.onerror = () => setError("Could not load Desk.");
        document.body.appendChild(s);
      } catch (e) {
        setError(e.message);
      }
    })();
  }, []);

  return (
    <>
      {error && <p style={{ padding: 16, color: "#B42318", fontFamily: "system-ui" }}>{error}</p>}
      <div ref={ref} />
    </>
  );
}
