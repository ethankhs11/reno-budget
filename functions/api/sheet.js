// Cloudflare Pages Function: GET /api/sheet
// Proxies the private Google Sheet via service-account auth, returns parsed JSON.
//
// Required env (Pages project -> Settings -> Environment variables / Secrets):
//   GOOGLE_SA_EMAIL         (secret) service-account email
//   GOOGLE_SA_PRIVATE_KEY   (secret) full PEM private key, including BEGIN/END lines
//   SHEET_ID                (var)    spreadsheet id
//   SHEET_RANGE             (var)    optional, default "Sheet1!B3:I200"

let tokenCache = { token: null, exp: 0 };

export async function onRequestGet(context) {
  const { env } = context;
  try {
    const data = await fetchSheetData(env);
    return json(data);
  } catch (err) {
    return json({ error: "fetch_failed", message: String(err && err.message || err) }, 500);
  }
}

export async function onRequestOptions() {
  return new Response(null, { headers: cors() });
}

function cors() {
  return {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
  };
}

function json(obj, status = 200) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "public, max-age=60",
      ...cors(),
    },
  });
}

async function fetchSheetData(env) {
  const SHEET_ID = env.SHEET_ID;
  const range = env.SHEET_RANGE || "Sheet1!B3:I200";
  if (!SHEET_ID) throw new Error("SHEET_ID not configured");

  const token = await getAccessToken(env);
  const apiUrl = `https://sheets.googleapis.com/v4/spreadsheets/${SHEET_ID}/values/${encodeURIComponent(range)}?majorDimension=ROWS`;
  const resp = await fetch(apiUrl, { headers: { Authorization: `Bearer ${token}` } });
  if (!resp.ok) {
    const body = await resp.text();
    throw new Error(`Sheets API ${resp.status}: ${body.slice(0, 300)}`);
  }
  const body = await resp.json();
  return parseRows(body.values || [], SHEET_ID);
}

function parseRows(rows, sheetId) {
  let currentCategory = null;
  const items = [];
  const categories = {};
  for (const row of rows) {
    const [rawCat, name, brand, link, priceRaw, unitRaw, immRaw] = row;
    const catClean = cleanCategory(rawCat);
    if (catClean) currentCategory = catClean;
    if (!name || !currentCategory) continue;
    const price = toNumber(priceRaw);
    const qty = Math.max(1, toNumber(unitRaw) || 1);
    const included = String(immRaw || "").toUpperCase() === "TRUE";
    const fullCost = price * qty;                  // raw cost if we bought it
    const subtotal = included ? fullCost : 0;      // matches sheet column I (counts only ticked)
    const item = {
      category: currentCategory,
      name: String(name).trim(),
      brand: (brand || "").toString().trim(),
      link: (link || "").toString().trim(),
      price, qty,
      included,          // TRUE = tick = in budget
      immediate: included, // kept for back-compat with older UI code
      fullCost,
      subtotal,
    };
    items.push(item);
    (categories[currentCategory] = categories[currentCategory] || []).push(item);
  }
  const totals = items.reduce(
    (acc, it) => {
      if (it.included) {
        acc.included += it.subtotal;
        acc.all += it.subtotal;
      } else {
        acc.excluded += it.fullCost;
      }
      return acc;
    },
    { all: 0, included: 0, excluded: 0 }
  );
  const categoryTotals = Object.fromEntries(
    Object.entries(categories).map(([k, v]) => [k, v.reduce((s, x) => s + x.subtotal, 0)])
  );
  return {
    sheetId,
    sheetUrl: `https://docs.google.com/spreadsheets/d/${sheetId}/edit`,
    categories,
    categoryTotals,
    items,
    totals,
    syncedAt: new Date().toISOString(),
  };
}

function cleanCategory(v) {
  if (!v) return null;
  const s = String(v).trim().replace(/^\*+|\*+$/g, "").trim();
  return s || null;
}

function toNumber(v) {
  if (v == null || v === "") return 0;
  const n = Number(String(v).replace(/[,\s]/g, ""));
  return Number.isFinite(n) ? n : 0;
}

async function getAccessToken(env) {
  const now = Math.floor(Date.now() / 1000);
  if (tokenCache.token && tokenCache.exp - 60 > now) return tokenCache.token;
  const { GOOGLE_SA_EMAIL, GOOGLE_SA_PRIVATE_KEY } = env;
  if (!GOOGLE_SA_EMAIL || !GOOGLE_SA_PRIVATE_KEY) throw new Error("Missing service-account secrets");

  const header = { alg: "RS256", typ: "JWT" };
  const claim = {
    iss: GOOGLE_SA_EMAIL,
    scope: "https://www.googleapis.com/auth/spreadsheets.readonly",
    aud: "https://oauth2.googleapis.com/token",
    iat: now,
    exp: now + 3600,
  };
  const enc = (o) => base64url(new TextEncoder().encode(JSON.stringify(o)));
  const signingInput = `${enc(header)}.${enc(claim)}`;
  const key = await importPrivateKey(GOOGLE_SA_PRIVATE_KEY);
  const sigBuf = await crypto.subtle.sign({ name: "RSASSA-PKCS1-v1_5" }, key, new TextEncoder().encode(signingInput));
  const jwt = `${signingInput}.${base64url(new Uint8Array(sigBuf))}`;

  const body = new URLSearchParams({
    grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
    assertion: jwt,
  });
  const resp = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });
  if (!resp.ok) throw new Error(`Token exchange ${resp.status}: ${await resp.text()}`);
  const tok = await resp.json();
  tokenCache = { token: tok.access_token, exp: now + (tok.expires_in || 3600) };
  return tokenCache.token;
}

async function importPrivateKey(pem) {
  const body = pem
    .replace(/\\n/g, "\n")
    .replace(/-----BEGIN PRIVATE KEY-----/, "")
    .replace(/-----END PRIVATE KEY-----/, "")
    .replace(/\s+/g, "");
  const der = Uint8Array.from(atob(body), (c) => c.charCodeAt(0));
  return crypto.subtle.importKey(
    "pkcs8",
    der.buffer,
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["sign"]
  );
}

function base64url(bytes) {
  let s = btoa(String.fromCharCode(...bytes));
  return s.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
