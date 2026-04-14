import { loadSheet, formatMYR, formatTime, setActiveNav, renderError, escapeHtml } from "/js/api.js";

setActiveNav("items");

const content = document.getElementById("content");
const syncMeta = document.getElementById("syncMeta");
document.getElementById("refreshBtn").addEventListener("click", () => render({ force: true }));
render();

async function render({ force = false } = {}) {
  content.className = "loading";
  content.textContent = "Loading items…";
  let data;
  try { data = await loadSheet({ force }); }
  catch (err) { return renderError(content, err); }

  syncMeta.textContent = "Last synced " + formatTime(data.syncedAt);
  document.getElementById("sheetLink").href = data.sheetUrl;

  const cats = Object.entries(data.categories).sort((a, b) => {
    const ta = a[1].reduce((s, i) => s + i.subtotal, 0);
    const tb = b[1].reduce((s, i) => s + i.subtotal, 0);
    return tb - ta;
  });

  content.className = "";
  content.innerHTML = cats.map(([cat, items]) => renderCategory(cat, items)).join("");
}

function renderCategory(cat, items) {
  const total = items.reduce((s, i) => s + i.subtotal, 0);
  const ticked = items.filter((i) => i.included).length;
  const rows = items.map(renderRow).join("");
  return `<details class="cat" open>
    <summary>
      <span class="name">${escapeHtml(cat)} <span class="pill">${ticked}/${items.length} in budget</span></span>
      <span class="name">${formatMYR(total)}</span>
    </summary>
    <table class="items">
      <thead><tr>
        <th></th><th>Item</th><th>Brand / Note</th><th class="num">Price</th><th class="num">Qty</th><th class="num">In Budget</th>
      </tr></thead>
      <tbody>${rows}</tbody>
    </table>
  </details>`;
}

function renderRow(i) {
  const name = i.link
    ? `<a href="${escapeHtml(i.link)}" target="_blank" rel="noopener">${escapeHtml(i.name)} ↗</a>`
    : escapeHtml(i.name);
  const check = i.included ? "☑" : "☐";
  const rowStyle = i.included ? "" : "opacity:.45";
  const costCell = i.included
    ? `<strong>${i.subtotal ? formatMYR(i.subtotal) : "—"}</strong>`
    : `<span style="color:var(--muted)">${i.fullCost ? "(" + formatMYR(i.fullCost) + ")" : "—"}</span>`;
  return `<tr style="${rowStyle}">
    <td style="font-size:16px">${check}</td>
    <td>${name}</td>
    <td>${escapeHtml(i.brand || "")}</td>
    <td class="num">${i.price ? formatMYR(i.price) : "—"}</td>
    <td class="num">${i.qty}</td>
    <td class="num">${costCell}</td>
  </tr>`;
}
