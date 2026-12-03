import compression from "compression";
import cors from "cors";
import express from "express";
import helmet from "helmet";
import morgan from "morgan";
import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { checkPassword, issueToken, loginLimiter, requireUser } from "./lib/auth.js";
import aiRoutes from "./routes/ai.js";
import { botRoutes, connectorRoutes } from "./routes/bot.js";
import cronRoutes from "./routes/cron.js";
import dataRoutes from "./routes/data.js";
import mcpRoutes from "./routes/mcp.js";
import waRoutes from "./routes/whatsapp.js";

export function createApp() {
  const app = express();
  app.set("trust proxy", 1);
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          "default-src": ["'self'"],
          "script-src": ["'self'"],
          "style-src": ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
          "font-src": ["'self'", "https://fonts.gstatic.com"],
          "img-src": ["'self'", "data:"],
          "connect-src": ["'self'"],
        },
      },
    })
  );
  app.use(cors({ origin: false }));
  app.use(morgan(process.env.NODE_ENV === "test" ? "tiny" : "combined", { skip: () => process.env.NODE_ENV === "test" }));
  // Keep the raw body for WhatsApp signature checks
  app.use(express.json({ limit: "2mb", verify: (req, _res, buf) => (req.rawBody = buf) }));

  app.get("/health", (req, res) => res.json({ ok: true }));

  // Android app (TWA): proves the APK and this site are the same project, so Desk opens without a browser bar.
  // TWA_FINGERPRINT is the signing key’s SHA-256, from: bubblewrap fingerprint list (several allowed, comma separated).
  app.get("/.well-known/assetlinks.json", (req, res) => {
    const prints = String(process.env.TWA_FINGERPRINT || "").split(",").map((s) => s.trim()).filter(Boolean);
    if (!prints.length) return res.status(404).json({ error: "no_android_app" });
    res.json([
      {
        relation: ["delegate_permission/common.handle_all_urls"],
        target: { namespace: "android_app", package_name: process.env.TWA_PACKAGE || "com.phmgindia.desk", sha256_cert_fingerprints: prints },
      },
    ]);
  });

  app.post("/api/login", loginLimiter, (req, res) => {
    if (!checkPassword(req.body && req.body.password)) return res.status(401).json({ error: "wrong_password" });
    res.json({ token: issueToken() });
  });

  // Specific routers first – the generic data router below requires a signed-in user for everything under /api
  app.use("/api/cron", cronRoutes);
  app.use("/api/connector", connectorRoutes);
  app.use("/api/bot", botRoutes);
  app.use("/api/ai", requireUser, aiRoutes);
  app.use("/api", requireUser, dataRoutes);
  app.use("/whatsapp", waRoutes);
  app.use("/mcp", mcpRoutes);

  // Serve the built React app
  const here = path.dirname(fileURLToPath(import.meta.url));
  const dist = path.resolve(here, "../../client/dist");
  if (fs.existsSync(dist)) {
    app.use(compression());
    // The service worker is never cached, or a new build could not take over.
    // The Desk screens (/legacy/desk.js, desk.css, desk-body.html) keep the same names on every deploy,
    // so browsers must check for a newer copy every time – otherwise an update shows up to an hour late,
    // or old and new files get mixed. The hashed files in /assets/ can still be cached.
    app.use(
      express.static(dist, {
        index: false,
        maxAge: "1h",
        setHeaders: (res, file) => {
          if (file.endsWith("sw.js") || file.endsWith("index.html") || file.includes(`${path.sep}legacy${path.sep}`))
            res.setHeader("Cache-Control", "no-cache");
        },
      })
    );
    app.get(/^\/(?!api|whatsapp|mcp|health).*/, (req, res) => res.sendFile(path.join(dist, "index.html")));
  }
  return app;
}
