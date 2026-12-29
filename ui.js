import {
  CATEGORIES,
  CATEGORY_META,
  THEME_STORAGE,
  formatMYR,
  formatDisplayDate,
  formatMonthLabel,
} from "./config.js";

let chartInstance = null;

// Redesign: all styles and extra elements are added from here; index.html is unchanged
const REDESIGN_CSS = `
#batch-list *{background:transparent!important;color:#111!important}
#batch-list>li{background:#fff!important;border-color:#1113!important}
#app-shell header{background:var(--bg);border:0}
:root{--bg:#f4f2f8;--fg:#111}
:root.dark{--bg:#000;--fg:#fff}
body,body.dark{background:var(--bg)!important;color:var(--fg);font-family:Poppins,system-ui,sans-serif}
#app-shell section,#settings-modal>div,#edit-modal>div{border-radius:1.75rem;border:0}
section:has(#monthly-total){background:#b9a0ff;}
section:has(#receipt-input){background:#f7b13c}
section:has(#category-chart){background:#8fa0fa}
section:has(#monthly-total) *,section:has(#receipt-input) *,section:has(#category-chart) *,div:has(>div>#btn-sync-sheet) *{color:#111!important}
section:has(#receipt-input) :is(label,#preview-wrapper,#batch-results),#chart-legend button:is(:hover,.ring-1){background:#ffffff55!important;border-color:#1116}
div:has(>div>#btn-sync-sheet){background:#ff6fc2;border:0}
div:has(>div>#btn-sync-sheet) button{background:#fff!important;border:0;border-radius:99px}
#form-card,section:has(#transactions-list){background:#fff}
.dark #form-card,.dark section:has(#transactions-list){background:#17171b}
#app-shell :is(input:not([type=file]),select){border-radius:99px}
.bg-emerald-600{background:#b9a0ff!important;color:#111!important;border-radius:99px}
`;

function applyRedesign() {
  if (document.getElementById("redesign")) return;
  const font = Object.assign(document.createElement("link"), {
    rel: "stylesheet",
    href: "https://fonts.googleapis.com/css2?family=Poppins:wght@400;500;600;700&display=swap",
  });
  const style = Object.assign(document.createElement("style"), { id: "redesign", textContent: REDESIGN_CSS });
  document.head.append(font, style);

}

applyRedesign();

export function initTheme() {
  const saved = localStorage.getItem(THEME_STORAGE);
  const prefersDark = window.matchMedia?.("(prefers-color-scheme: dark)").matches;
  const useDark = saved ? saved === "dark" : prefersDark;
  applyTheme(useDark ? "dark" : "light");
}

export function toggleTheme() {
  const isDark = document.documentElement.classList.contains("dark");
  applyTheme(isDark ? "light" : "dark");
  return !isDark;
}

function applyTheme(theme) {
  document.documentElement.classList.toggle("dark", theme === "dark");
  localStorage.setItem(THEME_STORAGE, theme);
  const sun = document.getElementById("icon-sun");
  const moon = document.getElementById("icon-moon");
  if (sun && moon) {
    sun.classList.toggle("hidden", theme !== "dark");
    moon.classList.toggle("hidden", theme === "dark");
  }
}

export function showToast(message, type = "info") {
  const container = document.getElementById("toast-container");
  if (!container) return;

  const colors = {
    success: "bg-emerald-600 text-white",
    error: "bg-rose-600 text-white",
    info: "bg-slate-800 text-white dark:bg-slate-100 dark:text-slate-900",
  };

  const el = document.createElement("div");
  el.className = `pointer-events-auto rounded-xl px-4 py-3 text-sm font-medium shadow-lg transition-all duration-300 translate-y-2 opacity-0 ${
    colors[type] || colors.info
  }`;
  el.textContent = message;
  container.appendChild(el);

  requestAnimationFrame(() => {
    el.classList.remove("translate-y-2", "opacity-0");
  });

  setTimeout(() => {
    el.classList.add("translate-y-2", "opacity-0");
    setTimeout(() => el.remove(), 300);
  }, 3200);
}

function isCreditItem(item) {
  if (item?.type === "income") return true;
  const text = `${item?.note || ""} ${item?.merchant || ""}`.toLowerCase();
  return (
    text.includes("refund") ||
    text.includes("cashback") ||
    text.includes("money received") ||
    text.includes("receive from wallet") ||
    text.includes("duitnow_recei")
  );
}

export function renderSummary({ year, monthIndex, expenses }) {
  const monthLabelEl = document.getElementById("current-month-label");
  const labelEl = document.getElementById("summary-label");
  const totalEl = document.getElementById("monthly-total");
  const breakdownEl = document.getElementById("summary-breakdown");
  const countEl = document.getElementById("monthly-count");

  if (monthLabelEl) monthLabelEl.textContent = formatMonthLabel(year, monthIndex);

  const outcomeTotal = expenses
    .filter((i) => !isCreditItem(i))
    .reduce((sum, item) => sum + (Number(item.amount) || 0), 0);
  const offsetTotal = expenses
    .filter((i) => isCreditItem(i))
    .reduce((sum, item) => sum + (Number(item.amount) || 0), 0);

  const netSpent = Math.max(0, outcomeTotal - offsetTotal);
  if (labelEl) labelEl.textContent = "Total Expenses";
  if (totalEl) totalEl.textContent = formatMYR(netSpent);
  if (offsetTotal > 0 && breakdownEl) {
    breakdownEl.textContent = `Spent: ${formatMYR(outcomeTotal)}  ·  Refunds/Cashback: +${formatMYR(offsetTotal)}`;
    breakdownEl.classList.remove("hidden");
  } else {
    breakdownEl?.classList.add("hidden");
  }
  if (countEl) {
    countEl.textContent = `${expenses.length} transaction${expenses.length === 1 ? "" : "s"}`;
  }

  // Update Budget Left box
  const leftEl = document.getElementById("budget-left-value");
  const targetEl = document.getElementById("budget-target-label");
  const barEl = document.getElementById("budget-progress-bar");
  const budget = Number(localStorage.getItem("myr_tracker_monthly_budget") || 0);
  if (leftEl && targetEl && barEl) {
    if (budget > 0) {
      const remaining = budget - netSpent;
      const usedPct = Math.min(100, Math.max(0, (netSpent / budget) * 100));
      leftEl.textContent = remaining >= 0 ? formatMYR(remaining) : `Over by ${formatMYR(Math.abs(remaining))}`;
      leftEl.className = remaining < 0
        ? "text-lg font-bold tabular-nums text-rose-200"
        : remaining <= budget * 0.2
        ? "text-lg font-bold tabular-nums text-amber-200"
        : "text-lg font-bold tabular-nums text-white";
      targetEl.textContent = `of ${formatMYR(budget)} budget`;
      barEl.style.width = `${usedPct.toFixed(1)}%`;
      barEl.className = remaining < 0
        ? "h-full rounded-full bg-rose-300 transition-all duration-300"
        : remaining <= budget * 0.2
        ? "h-full rounded-full bg-amber-300 transition-all duration-300"
        : "h-full rounded-full bg-white transition-all duration-300";
    } else {
      leftEl.textContent = "—";
      leftEl.className = "text-lg font-bold tabular-nums text-white";
      targetEl.textContent = "No budget set";
      barEl.style.width = "0%";
    }
  }
}

export function renderCategoryChart(expenses, selectedCategory = null, onSelectCategory = null) {
  const canvas = document.getElementById("category-chart");
  const emptyEl = document.getElementById("chart-empty");
  const legendEl = document.getElementById("chart-legend");
  if (!canvas || !window.Chart) return;

  const totalsByCat = {};
  for (const cat of CATEGORIES) totalsByCat[cat] = 0;
  for (const item of expenses) {
    const cat = CATEGORIES.includes(item.category) ? item.category : "Other";
    totalsByCat[cat] += Number(item.amount) || 0;
  }

  const activeEntries = CATEGORIES.map((cat) => ({
    cat,
    total: Number(totalsByCat[cat].toFixed(2)),
    color: CATEGORY_META[cat].color,
  })).filter((e) => e.total > 0);

  if (chartInstance) {
    chartInstance.destroy();
    chartInstance = null;
  }

  if (activeEntries.length === 0) {
    canvas.classList.add("hidden");
    emptyEl?.classList.remove("hidden");
    if (legendEl) legendEl.innerHTML = "";
    return;
  }

  canvas.classList.remove("hidden");
  emptyEl?.classList.add("hidden");

  const grandTotal = activeEntries.reduce((s, e) => s + e.total, 0);

  chartInstance = new window.Chart(canvas.getContext("2d"), {
    type: "doughnut",
    data: {
      labels: activeEntries.map((e) => e.cat),
      datasets: [
        {
          data: activeEntries.map((e) => e.total),
          backgroundColor: activeEntries.map((e) => e.color),
          borderWidth: 2,
          borderColor: "#8fa0fa",
          hoverOffset: 6,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      cutout: "66%",
      onClick(_evt, elements) {
        if (!elements || elements.length === 0 || typeof onSelectCategory !== "function") return;
        const idx = elements[0].index;
        const clickedCat = activeEntries[idx]?.cat;
        if (clickedCat) {
          onSelectCategory(selectedCategory === clickedCat ? null : clickedCat);
        }
      },
      onHover(evt, elements) {
        if (evt?.native?.target) {
          evt.native.target.style.cursor = elements?.length ? "pointer" : "default";
        }
      },
      plugins: {
        legend: { display: false },
        tooltip: {
          callbacks: {
            label(ctx) {
              const val = Number(ctx.raw) || 0;
              const pct = grandTotal > 0 ? ((val / grandTotal) * 100).toFixed(1) : "0.0";
              return ` ${ctx.label}: ${formatMYR(val)} (${pct}%)`;
            },
          },
        },
      },
    },
  });

  if (legendEl) {
    legendEl.innerHTML = [...activeEntries]
      .sort((a, b) => b.total - a.total)
      .map((e) => {
        const pct = grandTotal > 0 ? Math.round((e.total / grandTotal) * 100) : 0;
        const isActive = selectedCategory === e.cat;
        const rowClass = isActive
          ? "bg-emerald-50 dark:bg-emerald-500/15 ring-1 ring-emerald-500/40 font-semibold"
          : selectedCategory
          ? "opacity-50 hover:opacity-100 hover:bg-slate-50 dark:hover:bg-slate-800/60"
          : "hover:bg-slate-50 dark:hover:bg-slate-800/60";
        return `
          <button
            type="button"
            data-chart-cat="${escapeHtml(e.cat)}"
            class="w-full flex items-center justify-between text-sm py-1.5 px-2 rounded-lg transition-all text-left ${rowClass}"
          >
            <div class="flex items-center gap-2 min-w-0">
              <span class="h-2.5 w-2.5 shrink-0 rounded-full" style="background-color:${e.color}"></span>
              <span class="truncate text-slate-700 dark:text-slate-300">${escapeHtml(e.cat)}</span>
            </div>
            <div class="flex items-center gap-2 shrink-0 ml-2">
              <span class="text-xs text-slate-400">${pct}%</span>
              <span class="font-medium text-slate-900 dark:text-slate-100">${formatMYR(e.total)}</span>
            </div>
          </button>
        `;
      })
      .join("");

    if (typeof onSelectCategory === "function") {
      legendEl.querySelectorAll("[data-chart-cat]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const cat = btn.getAttribute("data-chart-cat");
          onSelectCategory(selectedCategory === cat ? null : cat);
        });
      });
    }
  }
}

export function renderTransactionsList(expenses, onDelete, onEdit) {
  const listEl = document.getElementById("transactions-list");
  const emptyEl = document.getElementById("transactions-empty");
  if (!listEl) return;

  if (expenses.length === 0) {
    listEl.innerHTML = "";
    emptyEl?.classList.remove("hidden");
    return;
  }

  emptyEl?.classList.add("hidden");

  listEl.innerHTML = expenses
    .map((item) => {
      const meta = CATEGORY_META[item.category] || CATEGORY_META.Other;
      const noteHtml = item.note
        ? `<p class="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">${escapeHtml(
            item.note
          )}</p>`
        : "";
      const isIncome = isCreditItem(item);
      const amountClass = isIncome
        ? "text-emerald-600 dark:text-emerald-400"
        : "text-slate-900 dark:text-slate-100";
      const amountPrefix = isIncome ? "+" : "-";
      const typeBadge = isIncome
        ? `<span class="inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300">Income</span>`
        : "";
      return `
        <li class="flex items-center justify-between gap-3 py-3.5 px-4 border-b border-slate-100 dark:border-slate-800 last:border-b-0 hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors">
          <div class="min-w-0 flex-1">
            <div class="flex items-center gap-2 flex-wrap">
              <span class="font-medium text-slate-900 dark:text-slate-100 truncate">${escapeHtml(
                item.merchant
              )}</span>
              ${typeBadge}
              <span class="inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium ${
                meta.bgLight
              } ${meta.bgDark}">${escapeHtml(item.category)}</span>
            </div>
            <div class="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              <span>${escapeHtml(formatDisplayDate(item.date))}</span>
            </div>
            ${noteHtml}
          </div>
          <div class="flex items-center gap-1.5 shrink-0">
            <span class="font-semibold tabular-nums mr-1 ${amountClass}">${amountPrefix}${formatMYR(
              item.amount
            )}</span>
            <button
              type="button"
              data-edit-id="${escapeHtml(item.id)}"
              aria-label="Edit transaction"
              class="p-2 rounded-lg text-slate-400 hover:text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-500/10 transition-colors"
            >
              <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
              </svg>
            </button>
            <button
              type="button"
              data-delete-id="${escapeHtml(item.id)}"
              aria-label="Delete expense"
              class="p-2 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/10 transition-colors"
            >
              <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
              </svg>
            </button>
          </div>
        </li>
      `;
    })
    .join("");

  listEl.querySelectorAll("[data-edit-id]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = btn.getAttribute("data-edit-id");
      if (id && typeof onEdit === "function") onEdit(id);
    });
  });

  listEl.querySelectorAll("[data-delete-id]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = btn.getAttribute("data-delete-id");
      if (id && typeof onDelete === "function") onDelete(id);
    });
  });
}

function escapeHtml(str) {
  return String(str ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}
