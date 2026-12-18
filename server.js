"use strict";
const express = require("express");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");

const app = express();
const PORT = Number(process.env.PORT || 10000);
const SECRET = process.env.SESSION_SECRET || "";
const PASSWORD = process.env.ADMIN_PASSWORD || "";
const PANEL_URL = (process.env.GAME_PANEL_URL || "").replace(/\/$/, "");
const PANEL_TOKEN = process.env.GAME_PANEL_TOKEN || "";
const COOKIE = "arkadium_admin_session";
const TTL = 8 * 60 * 60 * 1000;

if (SECRET.length < 32 || PASSWORD.length < 12) {
  console.error("Configure SESSION_SECRET (32 caractères minimum) et ADMIN_PASSWORD (12 minimum).");
  process.exit(1);
}
app.disable("x-powered-by");
app.set("trust proxy", 1);
app.use(helmet({ contentSecurityPolicy: { directives: {
  defaultSrc: ["'self'"], styleSrc: ["'self'", "'unsafe-inline'"],
  scriptSrc: ["'self'"], imgSrc: ["'self'", "data:"],
  connectSrc: ["'self'"], objectSrc: ["'none'"], frameAncestors: ["'none'"]
} } }));
app.use(express.json({ limit: "20kb" }));
app.use(express.urlencoded({ extended: false, limit: "20kb" }));
const loginLimit = rateLimit({ windowMs: 15 * 60 * 1000, limit: 8, standardHeaders: true, legacyHeaders: false });
const apiLimit = rateLimit({ windowMs: 60 * 1000, limit: 40, standardHeaders: true, legacyHeaders: false });

function equal(a, b) {
  const x = Buffer.from(String(a)); const y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}
function signature(payload) {
  return crypto.createHmac("sha256", SECRET).update(payload).digest("base64url");
}
function createSession() {
  const payload = Buffer.from(JSON.stringify({ exp: Date.now() + TTL, nonce: crypto.randomBytes(16).toString("hex") })).toString("base64url");
  return payload + "." + signature(payload);
}
function authenticated(req) {
  const entry = (req.headers.cookie || "").split(";").map(v => v.trim()).find(v => v.startsWith(COOKIE + "="));
  if (!entry) return false;
  let value;
  try { value = decodeURIComponent(entry.slice(COOKIE.length + 1)); } catch { return false; }
  const parts = value.split(".");
  if (parts.length !== 2 || !equal(signature(parts[0]), parts[1])) return false;
  try { return JSON.parse(Buffer.from(parts[0], "base64url").toString()).exp > Date.now(); } catch { return false; }
}
function auth(req, res, next) {
  if (!authenticated(req)) return res.status(401).json({ error: "Connexion requise." });
  next();
}
function loadItems() {
  try {
    const data = JSON.parse(fs.readFileSync(path.join(__dirname, "data", "items.json"), "utf8"));
    return Array.isArray(data.items) ? data.items : [];
  } catch { return []; }
}
function text(value, max = 64) { return typeof value === "string" && value.trim().length > 0 && value.length <= max; }

app.get("/health", (_req, res) => res.json({ status: "ok", service: "ArkadiumAdminWeb" }));
app.get("/api/session", (req, res) => res.json({ authenticated: authenticated(req) }));
app.post("/api/login", loginLimit, (req, res) => {
  const supplied = typeof req.body.password === "string" ? req.body.password : "";
  if (!equal(supplied, PASSWORD)) return res.status(401).json({ error: "Mot de passe incorrect." });
  res.setHeader("Set-Cookie", COOKIE + "=" + encodeURIComponent(createSession()) + "; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=28800");
  res.json({ ok: true });
});
app.post("/api/logout", (_req, res) => {
  res.setHeader("Set-Cookie", COOKIE + "=; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=0");
  res.json({ ok: true });
});
app.get("/api/items", auth, apiLimit, (req, res) => {
  const q = String(req.query.q || "").trim().toLocaleLowerCase("fr");
  const category = String(req.query.category || "").trim().toLocaleLowerCase("fr");
  if (q.length > 80 || category.length > 40) return res.status(400).json({ error: "Recherche trop longue." });
  const all = loadItems();
  const items = all.filter(item => {
    const haystack = [item.name, item.id, item.category].join(" ").toLocaleLowerCase("fr");
    return (!q || haystack.includes(q)) && (!category || String(item.category || "").toLocaleLowerCase("fr") === category);
  }).slice(0, 100);
  res.json({ items, total: items.length, catalogueConfigured: all.length > 0 });
});
app.get("/api/status", auth, apiLimit, async (_req, res) => {
  if (!PANEL_URL || !PANEL_TOKEN) return res.status(503).json({ online: false, error: "Panel de jeu non configuré." });
  try {
    const r = await fetch(PANEL_URL + "/", { signal: AbortSignal.timeout(7000) });
    res.json({ online: r.ok, status: r.status });
  } catch { res.json({ online: false }); }
});
app.post("/api/command", auth, apiLimit, async (req, res) => {
  if (!PANEL_URL || !PANEL_TOKEN) return res.status(503).json({ error: "Panel de jeu non configuré." });
  const { action, player = "", target = "", id = "", amount = "1", reason = "" } = req.body || {};
  if (!["day", "night", "give", "tp", "kick", "ban"].includes(action)) return res.status(400).json({ error: "Action inconnue." });
  if (["give", "tp", "kick", "ban"].includes(action) && !text(player, 32)) return res.status(400).json({ error: "Nom de joueur invalide." });
  if (action === "give" && (!/^\d{1,8}$/.test(String(id)) || !/^\d{1,3}$/.test(String(amount)) || Number(amount) < 1 || Number(amount) > 100)) return res.status(400).json({ error: "ID ou quantité invalide." });
  if (action === "tp" && !text(target, 32)) return res.status(400).json({ error: "Destination invalide." });
  if (typeof reason !== "string" || reason.length > 100) return res.status(400).json({ error: "Raison invalide." });
  const form = new URLSearchParams({ action, player: String(player), target: String(target), id: String(id), amount: String(amount), reason });
  try {
    const r = await fetch(PANEL_URL + "/api/command", { method: "POST",
      headers: { Authorization: "Bearer " + PANEL_TOKEN, "Content-Type": "application/x-www-form-urlencoded" },
      body: form, signal: AbortSignal.timeout(10000) });
    const message = await r.text();
    if (!r.ok) return res.status(r.status).json({ error: message || "Commande refusée par le panel." });
    res.json({ ok: true, message: "Commande mise en file. Son exécution en jeu n'est pas encore confirmée." });
  } catch { res.status(502).json({ error: "Impossible de joindre le serveur de jeu." }); }
});
app.use(express.static(path.join(__dirname, "public"), { extensions: ["html"] }));
app.use((err, _req, res, _next) => {
  console.error("Erreur HTTP :", err.message);
  res.status(500).json({ error: "Erreur interne." });
});
app.listen(PORT, "0.0.0.0", () => console.log("ArkadiumAdminWeb écoute sur " + PORT));
