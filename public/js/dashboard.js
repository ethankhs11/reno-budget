import { loadSheet, formatMYR, formatShort, formatTime, HANDOVER, daysUntil, setActiveNav, renderError } from "/js/api.js";

const SELF_FUND_TARGET = 50000;

setActiveNav("dashboard");

const content = document.getElementById("content");
const tpl = document.getElementById("tpl-body");
const refreshBtn = document.getElementById("refreshBtn");
const askBtn = document.getElementById("askClaudeBtn");
const syncMeta = document.getElementById("syncMeta");

refreshBtn.addEventListener("click", () => render({ force: true }));
askBtn.addEventListener("click", () => openClaudeInsights());

render();

async function render({ force = false } = {}) {
  content.className = "loading";
  content.textContent = "Loading budget from Google Sheet…";
  let data;
  try {
    data = await loadSheet({ force });
  } catch (err) {
    renderError(content, err);
    return;
  }
  window.__renoData = data; // expose for Ask Claude button

  content.className = "";
  content.innerHTML = "";
  content.appendChild(tpl.content.cloneNode(true));

  const { totals, items, categoryTotals, categories, syncedAt, sheetUrl } = data;
  syncMeta.innerHTML = `Last synced ${formatTime(syncedAt)} · <a href="${sheetUrl}" target="_blank" rel="noopener">Open Google Sheet ↗</a>`;

  const included = items.filter((i) => i.included);
  const excluded = items.filter((i) => !i.included);

  content.querySelector('[data-t="total"]').innerHTML = formatMYR(totals.included);
  document.getElementById("itemCount").textContent =
    `${included.length} of ${items.length} items ticked · ${Object.keys(categories).length} categories`;

  const selfStat = content.querySelector('[data-t="self"]');
  const selfUsed = Math.min(totals.included, SELF_FUND_TARGET);
  selfStat.innerHTML = `${formatMYR(selfUsed)} <small>of ${formatMYR(SELF_FUND_TARGET)}</small>`;
  const selfPct = Math.min(100, (selfUsed / SELF_FUND_TARGET) * 100);
  document.getElementById("selfBar").style.width = selfPct + "%";
  document.getElementById("finBar").style.width = Math.max(0, 100 - selfPct) + "%";
  const needsFinancing = Math.max(0, totals.included - SELF_FUND_TARGET);
  document.getElementById("excludedMeta").textContent =
    `Needs financing: ${formatMYR(needsFinancing)}  ·  Excluded (deferred): ${formatMYR(totals.excluded)}`;

  const days = daysUntil(HANDOVER);
  content.querySelector('[data-t="days"]').innerHTML = days > 0 ? `${days} <small>days</small>` : `<small>handover passed</small>`;

  drawPie(categoryTotals);
  drawBar(totals);

  const tbody = document.getElementById("catTable");
  const sorted = Object.entries(categoryTotals).sort((a, b) => b[1] - a[1]);
  for (const [cat, total] of sorted) {
    const itemsInCat = categories[cat] || [];
    const tickedCount = itemsInCat.filter((i) => i.included).length;
    const tr = document.createElement("tr");
    tr.innerHTML = `<td>${cat}</td><td class="num">${tickedCount} / ${itemsInCat.length}</td><td class="num"><strong>${formatMYR(total)}</strong></td>`;
    tbody.appendChild(tr);
  }

  const exTbody = document.getElementById("excludedTable");
  if (excluded.length === 0) {
    exTbody.innerHTML = `<tr><td colspan="3" style="color:var(--muted); text-align:center; padding:20px">No excluded items — everything is ticked.</td></tr>`;
  } else {
    for (const it of excluded.sort((a, b) => b.fullCost - a.fullCost)) {
      const tr = document.createElement("tr");
      tr.innerHTML = `<td>${escapeHtml(it.name)}</td><td>${escapeHtml(it.category)}</td><td class="num">${it.fullCost ? formatMYR(it.fullCost) : "—"}</td>`;
      exTbody.appendChild(tr);
    }
  }
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

function drawPie(catTotals) {
  const labels = Object.keys(catTotals);
  const values = labels.map((k) => catTotals[k]);
  const palette = ["#7c9cff","#5ad1a0","#ffb454","#ff6b6b","#c792ea","#89ddff","#f78c6c","#82aaff","#addb67","#ff5370"];
  new Chart(document.getElementById("pie"), {
    type: "doughnut",
    data: { labels, datasets: [{ data: values, backgroundColor: labels.map((_, i) => palette[i % palette.length]), borderColor: "#171a21", borderWidth: 2 }] },
    options: {
      responsive: true, maintainAspectRatio: false,
      plugins: { legend: { position: "right", labels: { color: "#e8eaf0", font: { size: 11 } } },
        tooltip: { callbacks: { label: (ctx) => `${ctx.label}: ${formatShort(ctx.parsed)}` } } },
    },
  });
}

function drawBar(totals) {
  new Chart(document.getElementById("bar"), {
    type: "bar",
    data: {
      labels: ["In budget (ticked)", "Excluded (unticked)"],
      datasets: [{ data: [totals.included, totals.excluded], backgroundColor: ["#5ad1a0","#ffb454"], borderRadius: 6 }],
    },
    options: {
      responsive: true, maintainAspectRatio: false, indexAxis: "y",
      plugins: { legend: { display: false }, tooltip: { callbacks: { label: (ctx) => formatMYR(ctx.parsed.x) } } },
      scales: {
        x: { ticks: { color: "#9aa0ad", callback: (v) => formatShort(v) }, grid: { color: "#2a303c" } },
        y: { ticks: { color: "#e8eaf0" }, grid: { display: false } },
      },
    },
  });
}

function openClaudeInsights() {
  const d = window.__renoData;
  if (!d) return;
  const summary = {
    total: d.totals.all,
    immediate: d.totals.immediate,
    later: d.totals.later,
    self_fund_target: SELF_FUND_TARGET,
    categories: d.categoryTotals,
    top_items: [...d.items].sort((a, b) => b.subtotal - a.subtotal).slice(0, 10)
      .map((i) => ({ name: i.name, cat: i.category, price: i.subtotal })),
  };
  const prompt = `I'm renovating a Malaysian condo (handover Q4 2026). Here's my budget JSON:\n\n\`\`\`json\n${JSON.stringify(summary, null, 2)}\n\`\`\`\n\nMy self-funded budget is RM 50,000 (cabinetry/electrical/lighting/paint/sockets). The rest will be financed via parents/installments. Give me: (1) 3 specific savings opportunities, (2) 3 categories where I might be underspending, (3) any items that look unusually priced for Malaysia.`;
  const url = "https://claude.ai/new?q=" + encodeURIComponent(prompt);
  window.open(url, "_blank", "noopener");
}
