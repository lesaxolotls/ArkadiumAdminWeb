"use strict";
const $ = id => document.getElementById(id);
const views = ["dashboard", "items", "players"];
function showView(name) {
  views.forEach(v => $(v).classList.toggle("hidden", v !== name));
  $("page-title").textContent = ({ dashboard: "Tableau de bord", items: "Catalogue d'objets", players: "Joueurs & commandes" })[name];
  document.querySelectorAll(".nav").forEach(b => b.classList.toggle("active", b.dataset.view === name));
}
async function api(url, options = {}) {
  const r = await fetch(url, { credentials: "same-origin", ...options, headers: { ...(options.headers || {}) } });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.error || "Une erreur est survenue.");
  return data;
}
function loggedIn(on) {
  $("login-view").classList.toggle("hidden", on); $("app-view").classList.toggle("hidden", !on);
  $("logout").classList.toggle("hidden", !on); if (on) { showView("dashboard"); refresh(); }
}
async function refresh() {
  try {
    const [status, catalogue] = await Promise.all([api("/api/status"), api("/api/items")]);
    $("server-status").textContent = status.online ? "Accessible" : "Injoignable";
    $("catalogue-count").textContent = catalogue.catalogueConfigured ? catalogue.total : "À importer";
    $("catalogue-note").textContent = catalogue.catalogueConfigured ? "Catalogue chargé." : "Aucun objet indexé. Il faut importer le catalogue correspondant à ta version d'Unturned dans data/items.json.";
  } catch { $("server-status").textContent = "Non configuré"; }
}
document.querySelectorAll("[data-view]").forEach(b => b.addEventListener("click", () => showView(b.dataset.view)));
document.querySelectorAll("[data-go]").forEach(b => b.addEventListener("click", () => showView(b.dataset.go)));
$("login-form").addEventListener("submit", async e => {
  e.preventDefault(); $("login-error").classList.add("hidden");
  try { await api("/api/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ password: $("password").value }) }); $("password").value = ""; loggedIn(true); }
  catch (err) { $("login-error").textContent = err.message; $("login-error").classList.remove("hidden"); }
});
$("logout").addEventListener("click", async () => { await api("/api/logout", { method: "POST" }).catch(() => {}); loggedIn(false); });
$("action").addEventListener("change", () => {
  const a = $("action").value;
  $("player-fields").classList.toggle("hidden", ["day", "night"].includes(a));
  $("target-field").classList.toggle("hidden", a !== "tp");
  $("give-fields").classList.toggle("hidden", a !== "give");
  $("reason-field").classList.toggle("hidden", !["kick", "ban"].includes(a));
});
$("command-form").addEventListener("submit", async e => {
  e.preventDefault(); const box = $("command-result"); box.classList.remove("hidden", "error"); box.textContent = "Envoi…";
  try { const result = await api("/api/command", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(Object.fromEntries(new FormData(e.target).entries())) }); box.textContent = result.message; }
  catch (err) { box.textContent = err.message; box.classList.add("error"); }
});
let timer;
async function searchItems() {
  try {
    const data = await api("/api/items?q=" + encodeURIComponent($("item-search").value) + "&category=" + encodeURIComponent($("item-category").value));
    const root = $("item-results"); root.replaceChildren();
    data.items.forEach(item => {
      const card = document.createElement("article"); card.className = "item";
      const name = document.createElement("strong"); name.textContent = item.name;
      const meta = document.createElement("small"); meta.textContent = "ID " + item.id + " · " + (item.category || "Autre");
      const button = document.createElement("button"); button.className = "ghost"; button.textContent = "Préparer un give";
      button.addEventListener("click", () => { $("action").value = "give"; $("action").dispatchEvent(new Event("change")); $("item-id").value = item.id; showView("players"); });
      card.append(name, meta, button); root.append(card);
    });
    if (!data.items.length) { const empty = document.createElement("div"); empty.className = "notice"; empty.textContent = data.catalogueConfigured ? "Aucun objet trouvé." : "Catalogue vide : ajoute les objets dans data/items.json."; root.append(empty); }
    const select = $("item-category"); const selected = select.value;
    if (select.options.length === 1) [...new Set(data.items.map(x => x.category).filter(Boolean))].sort().forEach(c => { const o = document.createElement("option"); o.value = c; o.textContent = c; select.append(o); });
    select.value = selected;
  } catch (err) { $("item-results").textContent = err.message; }
}
$("item-search").addEventListener("input", () => { clearTimeout(timer); timer = setTimeout(searchItems, 250); });
$("item-category").addEventListener("change", searchItems);
(async () => { try { const s = await api("/api/session"); loggedIn(s.authenticated); } catch { loggedIn(false); } })();
