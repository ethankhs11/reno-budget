// Shared client: fetches /api/sheet, caches in sessionStorage for the session (auto-refresh on page load).

const CACHE_KEY = "reno_sheet_v1";
const CACHE_TTL_MS = 5 * 60 * 1000;

export async function loadSheet({ force = false } = {}) {
  if (!force) {
    const cached = readCache();
    if (cached) return cached;
  }
  const resp = await fetch("/api/sheet", { cache: "no-store" });
  if (!resp.ok) {
    let msg = resp.statusText;
    try { const e = await resp.json(); msg = e.message || e.error || msg; } catch {}
    throw new Error(`API ${resp.status}: ${msg}`);
  }
  const data = await resp.json();
  writeCache(data);
  return data;
}

function readCache() {
  try {
    const raw = sessionStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const { at, data } = JSON.parse(raw);
    if (Date.now() - at > CACHE_TTL_MS) return null;
    return data;
  } catch { return null; }
}
function writeCache(data) {
  try { sessionStorage.setItem(CACHE_KEY, JSON.stringify({ at: Date.now(), data })); } catch {}
}

export function formatMYR(n) {
  return "RM " + Number(n || 0).toLocaleString("en-MY", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function formatShort(n) {
  const v = Number(n || 0);
  if (v >= 1000) return "RM " + (v / 1000).toFixed(1) + "k";
  return formatMYR(v);
}

export function formatTime(iso) {
  if (!iso) return "—";
  const d = new Date(iso);
  return d.toLocaleString("en-MY", { hour: "2-digit", minute: "2-digit", day: "numeric", month: "short" });
}

// Handover: treat Q4 2026 start as 2026-10-01.
export const HANDOVER = new Date("2026-10-01T00:00:00+08:00");

export function daysUntil(dateLike) {
  const d = dateLike instanceof Date ? dateLike : new Date(dateLike);
  const ms = d - new Date();
  return Math.ceil(ms / (1000 * 60 * 60 * 24));
}

export function setActiveNav(page) {
  document.querySelectorAll("header.nav nav a").forEach((a) => {
    a.classList.toggle("active", a.dataset.page === page);
  });
}

export function renderError(el, err) {
  el.innerHTML = `<div class="err">⚠ Could not load budget. <br><small>${escapeHtml(String(err.message || err))}</small><br><br>
    Check that (1) the Pages Function secrets are set and (2) the sheet is shared with the service-account email.</div>`;
}

export function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
