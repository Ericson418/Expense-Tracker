import { getTodayMY, getMonthKey, SHEETS_WEBHOOK_STORAGE, BUDGET_STORAGE } from "./config.js";
import {
  getStoredGeminiKey,
  saveGeminiKey,
  fileToBase64,
  parseReceiptWithGemini,
} from "./gemini.js?v=14";
import {
  initStore,
  getStoreMode,
  subscribeAuth,
  signInWithGoogle,
  signInWithEmail,
  signUpWithEmail,
  signOutUser,
  subscribeExpenses,
  addExpense,
  updateExpense,
  deleteExpense,
  saveCloudSetting,
  loadCloudSettings,
} from "./store.js?v=16";
import {
  initTheme,
  toggleTheme,
  showToast,
  renderSummary,
  renderCategoryChart,
  renderTransactionsList,
} from "./ui.js?v=13";

const today = getTodayMY();
const [initYear, initMonth] = today.split("-").map(Number);

const state = {
  year: initYear,
  monthIndex: initMonth - 1,
  page: "outcome", // "outcome" | "income" | "net"
  selectedCategory: null,
  txExpanded: false,
  allExpenses: [],
  batchTransactions: [],
  unsubscribeExpenses: null,
  isSignUpMode: false,
};

document.addEventListener("DOMContentLoaded", bootstrap);

async function bootstrap() {
  initTheme();
  bindStaticEvents();
  setDefaultDate();
  updateApiKeyBadge();

  try {
    const { mode } = await initStore();
    updateModeBadge(mode);
  } catch (err) {
    console.error("Store init error:", err);
    showToast("Failed to initialize Firebase. Check your config.", "error");
    return;
  }

  subscribeAuth(({ user, isLocal }) => {
    const authOverlay = document.getElementById("auth-overlay");
    const appShell = document.getElementById("app-shell");
    const signOutBtn = document.getElementById("btn-sign-out");
    const userLabel = document.getElementById("user-label");

    if (user) {
      authOverlay?.classList.add("hidden");
      appShell?.classList.remove("hidden");
      if (userLabel) {
        userLabel.textContent = isLocal
          ? "Local Mode"
          : user.displayName || user.email || "Signed in";
      }
      signOutBtn?.classList.toggle("hidden", isLocal);
      startExpensesSubscription();
      if (!isLocal) {
        loadCloudSettings()
          .then((settings) => {
            if (settings.geminiApiKey) {
              saveGeminiKey(settings.geminiApiKey);
              updateApiKeyBadge();
            }
            if (settings.sheetsWebhookUrl) {
              localStorage.setItem(SHEETS_WEBHOOK_STORAGE, settings.sheetsWebhookUrl);
            }
          })
          .catch(() => {});
      }
    } else {
      stopExpensesSubscription();
      authOverlay?.classList.remove("hidden");
      appShell?.classList.add("hidden");
    }
  });
}

function startExpensesSubscription() {
  stopExpensesSubscription();
  state.unsubscribeExpenses = subscribeExpenses(
    (items) => {
      state.allExpenses = items;
      renderDashboard();
    },
    (err) => {
      console.error("Firestore subscription error:", err);
      showToast("Error loading expenses from Firestore.", "error");
    }
  );
}

function stopExpensesSubscription() {
  if (typeof state.unsubscribeExpenses === "function") {
    state.unsubscribeExpenses();
    state.unsubscribeExpenses = null;
  }
}

function isRefundOrCashback(item) {
  const text = `${item?.note || ""} ${item?.merchant || ""}`.toLowerCase();
  return text.includes("refund") || text.includes("cashback");
}

function renderDashboard() {
  const monthKey = getMonthKey(state.year, state.monthIndex);
  const monthItems = state.allExpenses.filter((item) =>
    typeof item.date === "string" ? item.date.startsWith(monthKey) : false
  );

  // Show all expenses plus refunds, cashback, and incoming paybacks (positive offsets)
  const pageItems = monthItems;

  renderSummary({
    year: state.year,
    monthIndex: state.monthIndex,
    expenses: pageItems,
    page: "expenses",
  });
  renderCategoryChart(pageItems, state.selectedCategory, (cat) => {
    state.selectedCategory = cat;
    renderDashboard();
  });

  const visibleTx = state.selectedCategory
    ? pageItems.filter((item) => item.category === state.selectedCategory)
    : pageItems;
  renderTransactionsList(visibleTx, handleDeleteExpense, openEditModal);
}

function updatePageTabs() {
  document.getElementById("btn-piggy-logo")?.addEventListener("click", () => {
    const btn = document.getElementById("btn-piggy-logo");
    const layer = document.getElementById("piggy-coin-layer");
    if (!btn || !layer) return;

    btn.classList.remove("piggy-animate");
    void btn.offsetWidth;
    btn.classList.add("piggy-animate");

    const coin = document.createElement("span");
    coin.textContent = "RM";
    coin.className =
      "coin-animate absolute left-1/2 top-0 flex h-5 w-5 items-center justify-center rounded-full bg-amber-400 text-[8px] font-bold text-amber-950 ring-2 ring-amber-200 shadow";
    layer.appendChild(coin);
    setTimeout(() => coin.remove(), 750);
  });

  document.querySelectorAll("[data-page-tab]").forEach((btn) => {
    const isActive = btn.getAttribute("data-page-tab") === state.page;
    btn.className = isActive
      ? "page-tab rounded-xl py-2 text-xs sm:text-sm font-semibold transition-all bg-white dark:bg-slate-900 text-emerald-700 dark:text-emerald-300 shadow-sm"
      : "page-tab rounded-xl py-2 text-xs sm:text-sm font-semibold transition-all text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100";
  });
  const typeSelect = document.getElementById("input-type");
  if (typeSelect) {
    typeSelect.value = state.page === "income" ? "income" : "expense";
  }
}

function bindStaticEvents() {
  document.getElementById("btn-piggy-logo")?.addEventListener("click", () => {
    const btn = document.getElementById("btn-piggy-logo");
    const layer = document.getElementById("piggy-coin-layer");
    if (!btn || !layer) return;

    btn.classList.remove("piggy-animate");
    void btn.offsetWidth;
    btn.classList.add("piggy-animate");

    const coin = document.createElement("span");
    coin.textContent = "RM";
    coin.className =
      "coin-animate absolute left-1/2 top-0 flex h-5 w-5 items-center justify-center rounded-full bg-amber-400 text-[8px] font-bold text-amber-950 ring-2 ring-amber-200 shadow";
    layer.appendChild(coin);
    setTimeout(() => coin.remove(), 750);
  });

  document.querySelectorAll("[data-page-tab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.page = btn.getAttribute("data-page-tab") || "outcome";
      state.selectedCategory = null;
      updatePageTabs();
      renderDashboard();
    });
  });

  document.getElementById("btn-toggle-expand-tx")?.addEventListener("click", (e) => {
    state.txExpanded = !state.txExpanded;
    const scrollWrap = document.getElementById("transactions-scroll");
    if (scrollWrap) {
      scrollWrap.classList.toggle("max-h-96", !state.txExpanded);
      scrollWrap.classList.toggle("max-h-[75vh]", state.txExpanded);
    }
    e.currentTarget.textContent = state.txExpanded ? "Collapse" : "Expand";
  });

  document.getElementById("btn-set-budget")?.addEventListener("click", () => {
    const input = document.getElementById("input-budget-amount");
    if (input) input.value = localStorage.getItem(BUDGET_STORAGE) || "";
    document.getElementById("budget-modal")?.classList.remove("hidden");
    setTimeout(() => input?.focus(), 50);
  });

  document.getElementById("btn-close-budget")?.addEventListener("click", () => {
    document.getElementById("budget-modal")?.classList.add("hidden");
  });

  document.getElementById("budget-modal")?.addEventListener("click", (e) => {
    if (e.target.id === "budget-modal") {
      document.getElementById("budget-modal")?.classList.add("hidden");
    }
  });

  document.querySelectorAll("[data-budget-preset]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const input = document.getElementById("input-budget-amount");
      if (input) input.value = btn.getAttribute("data-budget-preset") || "";
    });
  });

  document.getElementById("btn-clear-budget")?.addEventListener("click", () => {
    localStorage.removeItem(BUDGET_STORAGE);
    document.getElementById("budget-modal")?.classList.add("hidden");
    renderDashboard();
    showToast("Budget cleared.", "info");
  });

  document.getElementById("budget-form")?.addEventListener("submit", (e) => {
    e.preventDefault();
    const val = Number(document.getElementById("input-budget-amount")?.value);
    if (!Number.isFinite(val) || val <= 0) {
      showToast("Please enter a valid budget amount.", "error");
      return;
    }
    localStorage.setItem(BUDGET_STORAGE, val.toFixed(2));
    document.getElementById("budget-modal")?.classList.add("hidden");
    renderDashboard();
    showToast(`Monthly budget set to RM ${val.toFixed(2)}.`, "success");
  });

  document.getElementById("btn-theme-toggle")?.addEventListener("click", () => {
    toggleTheme();
    renderDashboard();
  });

  document.getElementById("btn-prev-month")?.addEventListener("click", () => {
    if (state.monthIndex === 0) {
      state.monthIndex = 11;
      state.year -= 1;
    } else {
      state.monthIndex -= 1;
    }
    renderDashboard();
  });

  document.getElementById("btn-next-month")?.addEventListener("click", () => {
    if (state.monthIndex === 11) {
      state.monthIndex = 0;
      state.year += 1;
    } else {
      state.monthIndex += 1;
    }
    renderDashboard();
  });

  document.getElementById("expense-form")?.addEventListener("submit", handleFormSubmit);

  document.getElementById("btn-dedupe-saved")?.addEventListener("click", handleRemoveSavedDuplicates);
  document.getElementById("btn-clear-month")?.addEventListener("click", handleClearMonth);
  document.getElementById("btn-sync-sheet")?.addEventListener("click", handleSyncAllToSheet);

  document.getElementById("btn-export-month-csv")?.addEventListener("click", () => {
    const monthKey = getMonthKey(state.year, state.monthIndex);
    const filtered = state.allExpenses.filter((item) =>
      typeof item.date === "string" ? item.date.startsWith(monthKey) : false
    );
    exportExpensesToCsv(filtered, `expenses-${monthKey}.csv`);
  });

  document.getElementById("btn-export-all-csv")?.addEventListener("click", () => {
    exportExpensesToCsv(state.allExpenses, "expenses-all.csv");
  });

  // Receipt upload & drag-drop
  const fileInput = document.getElementById("receipt-input");
  const dropzone = document.getElementById("receipt-dropzone");

  fileInput?.addEventListener("change", (e) => {
    const file = e.target.files?.[0];
    if (file) handleReceiptFile(file);
  });

  if (dropzone) {
    ["dragenter", "dragover"].forEach((evt) => {
      dropzone.addEventListener(evt, (e) => {
        e.preventDefault();
        dropzone.classList.add("ring-2", "ring-emerald-500", "bg-emerald-50/60", "dark:bg-emerald-500/10");
      });
    });
    ["dragleave", "drop"].forEach((evt) => {
      dropzone.addEventListener(evt, (e) => {
        e.preventDefault();
        dropzone.classList.remove("ring-2", "ring-emerald-500", "bg-emerald-50/60", "dark:bg-emerald-500/10");
      });
    });
    dropzone.addEventListener("drop", (e) => {
      const file = e.dataTransfer?.files?.[0];
      if (file) handleReceiptFile(file);
    });
  }

  document.getElementById("btn-clear-preview")?.addEventListener("click", clearReceiptPreview);
  document.getElementById("btn-save-all-batch")?.addEventListener("click", handleSaveAllBatch);

  // Edit modal
  document.getElementById("btn-close-edit")?.addEventListener("click", closeEditModal);
  document.getElementById("edit-modal")?.addEventListener("click", (e) => {
    if (e.target.id === "edit-modal") closeEditModal();
  });
  document.getElementById("edit-form")?.addEventListener("submit", handleEditSubmit);

  // Settings modal
  document.getElementById("btn-open-settings")?.addEventListener("click", openSettingsModal);
  document.getElementById("btn-close-settings")?.addEventListener("click", closeSettingsModal);
  document.getElementById("settings-modal")?.addEventListener("click", (e) => {
    if (e.target.id === "settings-modal") closeSettingsModal();
  });
  document.getElementById("settings-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const key = document.getElementById("input-gemini-key")?.value || "";
    const webhookUrl = (document.getElementById("input-sheets-webhook")?.value || "").trim();
    saveGeminiKey(key);
    if (webhookUrl) {
      localStorage.setItem(SHEETS_WEBHOOK_STORAGE, webhookUrl);
    } else {
      localStorage.removeItem(SHEETS_WEBHOOK_STORAGE);
    }
    try {
      await saveCloudSetting("geminiApiKey", key.trim());
      await saveCloudSetting("sheetsWebhookUrl", webhookUrl);
    } catch {
      // Ignore if Firestore rules don't include settings yet
    }
    updateApiKeyBadge();
    closeSettingsModal();
    showToast("Settings saved & synced!", "success");
  });

  // Auth events
  document.getElementById("btn-google-signin")?.addEventListener("click", async () => {
    try {
      await signInWithGoogle();
    } catch (err) {
      showToast(err.message || "Google sign-in failed.", "error");
    }
  });

  document.getElementById("btn-toggle-auth-mode")?.addEventListener("click", () => {
    state.isSignUpMode = !state.isSignUpMode;
    const btn = document.getElementById("btn-email-submit");
    const toggle = document.getElementById("btn-toggle-auth-mode");
    if (btn) btn.textContent = state.isSignUpMode ? "Create Account" : "Sign In";
    if (toggle) {
      toggle.textContent = state.isSignUpMode
        ? "Already have an account? Sign in"
        : "Need an account? Sign up";
    }
  });

  document.getElementById("auth-email-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const email = document.getElementById("auth-email")?.value.trim();
    const password = document.getElementById("auth-password")?.value;
    if (!email || !password) return;
    try {
      if (state.isSignUpMode) {
        await signUpWithEmail(email, password);
      } else {
        await signInWithEmail(email, password);
      }
    } catch (err) {
      showToast(err.message || "Authentication failed.", "error");
    }
  });

  document.getElementById("btn-sign-out")?.addEventListener("click", async () => {
    await signOutUser();
    showToast("Signed out.", "info");
  });
}

async function handleFormSubmit(e) {
  e.preventDefault();
  const typeEl = document.getElementById("input-type");
  const amountEl = document.getElementById("input-amount");
  const merchantEl = document.getElementById("input-merchant");
  const categoryEl = document.getElementById("input-category");
  const dateEl = document.getElementById("input-date");
  const noteEl = document.getElementById("input-note");
  const saveBtn = document.getElementById("btn-save-expense");

  const type = typeEl?.value === "income" ? "income" : "expense";
  const amount = Number(amountEl?.value);
  const merchant = merchantEl?.value.trim();
  const category = categoryEl?.value;
  const date = dateEl?.value || getTodayMY();
  const note = noteEl?.value.trim() || "";

  if (!Number.isFinite(amount) || amount <= 0) {
    showToast("Please enter a valid positive amount.", "error");
    amountEl?.focus();
    return;
  }
  if (!merchant) {
    showToast("Please enter a merchant name.", "error");
    merchantEl?.focus();
    return;
  }

  saveBtn.disabled = true;
  saveBtn.textContent = "Saving...";

  try {
    if (isDuplicateExpense({ type, amount, merchant, date }, state.allExpenses)) {
      showToast("Duplicate transaction skipped (already recorded).", "info");
      return;
    }
    await addExpense({ type, amount, merchant, category, date, note });
    syncExpenseToGoogleSheet({ type, amount, merchant, category, date, note });
    showToast(type === "income" ? "Income saved!" : "Expense saved!", "success");

    // Jump view to the saved expense's month so the user sees it immediately
    const [savedY, savedM] = date.split("-").map(Number);
    if (savedY && savedM) {
      state.year = savedY;
      state.monthIndex = savedM - 1;
      renderDashboard();
    }

    e.target.reset();
    setDefaultDate();
    clearReceiptPreview();
  } catch (err) {
    console.error("Save error:", err);
    showToast(err.message || "Failed to save expense.", "error");
  } finally {
    saveBtn.disabled = false;
    saveBtn.textContent = "Save Expense";
  }
}

async function handleDeleteExpense(id) {
  try {
    await deleteExpense(id);
    showToast("Expense deleted.", "info");
  } catch (err) {
    console.error("Delete error:", err);
    showToast(err.message || "Failed to delete expense.", "error");
  }
}

function openEditModal(id) {
  const item = state.allExpenses.find((x) => x.id === id);
  if (!item) return;
  document.getElementById("edit-id").value = item.id;
  document.getElementById("edit-type").value = item.type === "income" ? "income" : "expense";
  document.getElementById("edit-amount").value = Number(item.amount || 0).toFixed(2);
  document.getElementById("edit-date").value = item.date || getTodayMY();
  document.getElementById("edit-merchant").value = item.merchant || "";
  document.getElementById("edit-category").value = item.category || "Other";
  document.getElementById("edit-note").value = item.note || "";
  document.getElementById("edit-modal")?.classList.remove("hidden");
}

function closeEditModal() {
  document.getElementById("edit-modal")?.classList.add("hidden");
}

async function handleEditSubmit(e) {
  e.preventDefault();
  const id = document.getElementById("edit-id").value;
  const type = document.getElementById("edit-type").value;
  const amount = Number(document.getElementById("edit-amount").value);
  const date = document.getElementById("edit-date").value;
  const merchant = document.getElementById("edit-merchant").value.trim();
  const category = document.getElementById("edit-category").value;
  const note = document.getElementById("edit-note").value.trim();

  if (!Number.isFinite(amount) || amount <= 0 || !merchant) {
    showToast("Please enter a valid amount and merchant.", "error");
    return;
  }

  try {
    await updateExpense(id, { type, amount, date, merchant, category, note });
    closeEditModal();
    showToast("Transaction updated!", "success");
  } catch (err) {
    showToast(err.message || "Failed to update transaction.", "error");
  }
}

async function handleReceiptFile(file) {
  const errorEl = document.getElementById("scan-error");
  const loadingEl = document.getElementById("scan-loading");
  const previewWrap = document.getElementById("preview-wrapper");
  const previewImg = document.getElementById("receipt-preview");

  if (errorEl) {
    errorEl.textContent = "";
    errorEl.classList.add("hidden");
  }

  // Direct, exact CSV statement import (no AI guessing)
  if (file.name.toLowerCase().endsWith(".csv") || file.type === "text/csv") {
    clearBatchResults();
    try {
      const text = await file.text();
      const parsedList = parseStatementCsv(text);
      if (parsedList.length === 0) {
        showScanError("No valid transactions found in this CSV.");
        return;
      }
      const { unique, skipped } = deduplicateExpenses(parsedList, state.allExpenses);
      if (unique.length === 0) {
        showToast(`All ${skipped} transaction(s) are already recorded.`, "info");
        return;
      }
      state.batchTransactions = unique;
      renderBatchResults();
      fillFormWithParsed(unique[0]);
      const skipNote = skipped > 0 ? ` (${skipped} duplicate${skipped === 1 ? "" : "s"} skipped)` : "";
      showToast(`Imported ${unique.length} exact row(s) from CSV!${skipNote}`, "success");
    } catch (err) {
      showScanError(err.message || "Failed to read CSV file.");
    }
    return;
  }

  try {
    const { dataUrl, isPdf } = await fileToBase64(file);
    if (previewImg) {
      if (isPdf) {
        previewImg.classList.add("hidden");
      } else {
        previewImg.classList.remove("hidden");
        previewImg.src = dataUrl;
      }
    }
    previewWrap?.classList.remove("hidden");
  } catch (err) {
    showScanError(err.message);
    return;
  }

  loadingEl?.classList.remove("hidden");
  clearBatchResults();
  try {
    const parsedList = await parseReceiptWithGemini(file);
    const { unique, skipped } = deduplicateExpenses(parsedList, state.allExpenses);

    if (unique.length === 0) {
      showToast(`All ${skipped} transaction(s) are already recorded (duplicates skipped).`, "info");
      return;
    }

    const skipNote = skipped > 0 ? ` (${skipped} duplicate${skipped === 1 ? "" : "s"} skipped)` : "";
    if (unique.length === 1) {
      fillFormWithParsed(unique[0]);
      showToast(`Receipt parsed! Please review before saving.${skipNote}`, "success");
    } else {
      state.batchTransactions = unique;
      renderBatchResults();
      fillFormWithParsed(unique[0]);
      showToast(`Found ${unique.length} new transaction(s)!${skipNote}`, "success");
    }
  } catch (err) {
    showScanError(err.message);
    if (err.code === "MISSING_API_KEY") {
      openSettingsModal();
    }
  } finally {
    loadingEl?.classList.add("hidden");
  }
}

function renderBatchResults() {
  const wrap = document.getElementById("batch-results");
  const title = document.getElementById("batch-title");
  const listEl = document.getElementById("batch-list");
  const saveAllBtn = document.getElementById("btn-save-all-batch");
  if (!wrap || !listEl) return;

  if (state.batchTransactions.length === 0) {
    wrap.classList.add("hidden");
    return;
  }

  wrap.classList.remove("hidden");
  if (title) title.textContent = `${state.batchTransactions.length} transactions found`;
  if (saveAllBtn) saveAllBtn.textContent = `Save All (${state.batchTransactions.length})`;

  listEl.innerHTML = state.batchTransactions
    .map(
      (item, idx) => `
      <li class="flex items-center justify-between gap-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 px-2.5 py-2 text-xs">
        <div class="min-w-0 flex-1">
          <p class="font-medium text-slate-900 dark:text-slate-100 truncate">${item.merchant || "Unknown Merchant"}</p>
          <p class="text-[11px] text-slate-500 dark:text-slate-400">${item.date || getTodayMY()} · ${item.category}</p>
        </div>
        <span class="font-semibold tabular-nums text-slate-900 dark:text-slate-100 shrink-0">RM ${Number(item.amount || 0).toFixed(2)}</span>
        <button type="button" data-batch-remove="${idx}" aria-label="Remove item" class="p-1 text-slate-400 hover:text-rose-600">✕</button>
      </li>
    `
    )
    .join("");

  listEl.querySelectorAll("[data-batch-remove]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const idx = Number(btn.getAttribute("data-batch-remove"));
      state.batchTransactions.splice(idx, 1);
      renderBatchResults();
    });
  });
}

function clearBatchResults() {
  state.batchTransactions = [];
  document.getElementById("batch-results")?.classList.add("hidden");
}

async function handleSaveAllBatch() {
  if (state.batchTransactions.length === 0) return;
  const saveAllBtn = document.getElementById("btn-save-all-batch");
  if (saveAllBtn) {
    saveAllBtn.disabled = true;
    saveAllBtn.textContent = "Saving...";
  }

  let savedCount = 0;
  let skippedCount = 0;
  const seen = [...state.allExpenses];
  try {
    for (const item of state.batchTransactions) {
      if (!Number.isFinite(item.amount) || item.amount <= 0) continue;
      const expense = {
        amount: item.amount,
        merchant: item.merchant || "Unknown Merchant",
        category: item.category || "Other",
        date: item.date || getTodayMY(),
        note: item.note || "",
      };
      if (isDuplicateExpense(expense, seen)) {
        skippedCount += 1;
        continue;
      }
      await addExpense(expense);
      syncExpenseToGoogleSheet(expense);
      seen.push(expense);
      savedCount += 1;
    }
    const skipMsg = skippedCount > 0 ? ` (${skippedCount} duplicate${skippedCount === 1 ? "" : "s"} skipped)` : "";
    showToast(`Saved ${savedCount} expense(s)!${skipMsg}`, "success");
    clearBatchResults();
    clearReceiptPreview();
  } catch (err) {
    showToast(err.message || "Failed to save some expenses.", "error");
  } finally {
    if (saveAllBtn) {
      saveAllBtn.disabled = false;
      saveAllBtn.textContent = "Save All";
    }
  }
}

function fillFormWithParsed(parsed) {
  const typeEl = document.getElementById("input-type");
  const amountEl = document.getElementById("input-amount");
  const merchantEl = document.getElementById("input-merchant");
  const categoryEl = document.getElementById("input-category");
  const dateEl = document.getElementById("input-date");
  const noteEl = document.getElementById("input-note");

  if (parsed.type && typeEl) typeEl.value = parsed.type;
  if (parsed.amount !== null && amountEl) amountEl.value = parsed.amount.toFixed(2);
  if (parsed.merchant && merchantEl) merchantEl.value = parsed.merchant;
  if (parsed.category && categoryEl) categoryEl.value = parsed.category;
  if (parsed.date && dateEl) dateEl.value = parsed.date;
  if (parsed.note && noteEl) noteEl.value = parsed.note;

  // Brief highlight on form card
  const formCard = document.getElementById("form-card");
  if (formCard) {
    formCard.classList.add("ring-2", "ring-emerald-500/60");
    setTimeout(() => formCard.classList.remove("ring-2", "ring-emerald-500/60"), 1400);
  }
}

function clearReceiptPreview() {
  const fileInput = document.getElementById("receipt-input");
  const previewWrap = document.getElementById("preview-wrapper");
  const previewImg = document.getElementById("receipt-preview");
  const errorEl = document.getElementById("scan-error");

  if (fileInput) fileInput.value = "";
  if (previewImg) previewImg.src = "";
  previewWrap?.classList.add("hidden");
  if (errorEl) {
    errorEl.textContent = "";
    errorEl.classList.add("hidden");
  }
}

function showScanError(msg) {
  const errorEl = document.getElementById("scan-error");
  if (errorEl) {
    errorEl.textContent = msg;
    errorEl.classList.remove("hidden");
  }
  showToast(msg, "error");
}

function setDefaultDate() {
  const dateEl = document.getElementById("input-date");
  if (dateEl && !dateEl.value) dateEl.value = getTodayMY();
}

function openSettingsModal() {
  const input = document.getElementById("input-gemini-key");
  if (input) input.value = getStoredGeminiKey();
  const webhookInput = document.getElementById("input-sheets-webhook");
  if (webhookInput) webhookInput.value = localStorage.getItem(SHEETS_WEBHOOK_STORAGE) || "";
  document.getElementById("settings-modal")?.classList.remove("hidden");
}

async function handleSyncAllToSheet() {
  const webhookUrl = (localStorage.getItem(SHEETS_WEBHOOK_STORAGE) || "").trim();
  if (!webhookUrl) {
    showToast("Add your Google Sheets Web App URL in Settings first.", "error");
    openSettingsModal();
    return;
  }
  if (state.allExpenses.length === 0) {
    showToast("No expenses to sync.", "info");
    return;
  }

  const btn = document.getElementById("btn-sync-sheet");
  if (btn) {
    btn.disabled = true;
    btn.textContent = "Syncing...";
  }

  try {
    for (const item of state.allExpenses) {
      await syncExpenseToGoogleSheet(item);
    }
    showToast(`Sent ${state.allExpenses.length} expense(s) to Google Sheets.`, "success");
  } catch (err) {
    showToast(err.message || "Failed to sync to Google Sheets.", "error");
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = "Sync All to Sheet";
    }
  }
}

async function syncExpenseToGoogleSheet(expense) {
  const webhookUrl = (localStorage.getItem(SHEETS_WEBHOOK_STORAGE) || "").trim();
  if (!webhookUrl) return;

  try {
    await fetch(webhookUrl, {
      method: "POST",
      mode: "no-cors",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({
        date: expense.date,
        merchant: expense.merchant,
        category: expense.category,
        amount: Number(expense.amount).toFixed(2),
        note: expense.note || "",
      }),
    });
  } catch (err) {
    console.warn("Google Sheets sync failed:", err);
  }
}

function closeSettingsModal() {
  document.getElementById("settings-modal")?.classList.add("hidden");
}

function updateApiKeyBadge() {
  const dot = document.getElementById("api-key-dot");
  if (!dot) return;
  const hasKey = Boolean(getStoredGeminiKey());
  dot.className = hasKey
    ? "absolute -top-0.5 -right-0.5 h-2.5 w-2.5 rounded-full bg-emerald-500 ring-2 ring-white dark:ring-slate-900"
    : "absolute -top-0.5 -right-0.5 h-2.5 w-2.5 rounded-full bg-amber-400 ring-2 ring-white dark:ring-slate-900";
}

function updateModeBadge(mode) {
  const badge = document.getElementById("mode-badge");
  if (!badge) return;
  if (mode === "firebase") {
    badge.textContent = "Cloud Sync";
    badge.className =
      "text-[11px] font-medium px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300";
  } else {
    badge.textContent = "Local Mode";
    badge.className =
      "text-[11px] font-medium px-2 py-0.5 rounded-full bg-amber-100 text-amber-700 dark:bg-amber-500/20 dark:text-amber-300";
  }
}

function parseStatementCsv(csvText) {
  const lines = csvText.replace(/^\uFEFF/, "").split(/\r?\n/).filter((l) => l.trim());
  if (lines.length < 2) return [];

  const splitCsvLine = (line) => {
    const out = [];
    let cur = "";
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          cur += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === "," && !inQuotes) {
        out.push(cur.trim());
        cur = "";
      } else {
        cur += ch;
      }
    }
    out.push(cur.trim());
    return out;
  };

  const results = [];
  for (let i = 1; i < lines.length; i++) {
    const cols = splitCsvLine(lines[i]);
    if (cols.length < 5) continue;

    const [rawDate, status, details, flowCategory, rawAmount] = cols;
    if (status && status.toLowerCase() !== "success") continue;

    const amount = Number(String(rawAmount).replace(/[^\d.-]/g, ""));
    if (!Number.isFinite(amount) || amount <= 0) continue;

    // Parse DD/MM/YYYY -> YYYY-MM-DD
    let isoDate = rawDate;
    const dmy = rawDate.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    if (dmy) {
      isoDate = `${dmy[3]}-${dmy[2].padStart(2, "0")}-${dmy[1].padStart(2, "0")}`;
    }

    const flow = String(flowCategory || "").toLowerCase();
    const isIncome = flow.includes("received") || flow.includes("refund") || flow.includes("cashback");
    const type = isIncome ? "income" : "expense";

    const d = String(details || "");
    const dl = d.toLowerCase();
    // Ignore self-transfers to/from own name
    if (dl.includes("mak yi hong")) continue;
    let category = "Other";
    if (dl.includes("rfid") || dl.includes("setel") || dl.includes("skve") || dl.includes("plus") || dl.includes("elite") || dl.includes("ldp") || dl.includes("klk") || dl.includes("silk") || dl.includes("grandsaga") || dl.includes("genting sempah") || dl.includes("majlis daerah")) {
      category = "Transport/Fuel";
    } else if (dl.includes("transfer to wallet") || dl.includes("duitnow_trans") || dl.includes("cafe") || dl.includes("bistro") || dl.includes("sushi") || dl.includes("food") || dl.includes("noodle") || dl.includes("dessert") || dl.includes("gourmet") || dl.includes("bake") || dl.includes("satay") || dl.includes("restaurant") || dl.includes("makan") || dl.includes("luckin") || dl.includes("kambing") || dl.includes("delicious") || dl.includes("ingredient")) {
      category = "Food";
    } else if (dl.includes("mytnb") || dl.includes("spaylater") || dl.includes("apple.com")) {
      category = "Bills";
    } else if (dl.includes("spotify")) {
      category = "Entertainment";
    } else if (dl.includes("lotus") || dl.includes("7-eleven") || dl.includes("mountain mart") || dl.includes("fresh") || dl.includes("snack") || dl.includes("mix -")) {
      category = "Groceries";
    } else if (dl.includes("shopping") || dl.includes("products")) {
      category = "Shopping";
    }

    // Shorten TNG reference noise for readable merchant name
    const merchant = d
      .replace(/^(Payment|DuitNow QR(?: TNGD)?|RFID Payment|Transfer to Wallet|Receive from Wallet|DUITNOW_RECEI|DUITNOW_TRANS|CARDISSUANCE_|Refund|Cashback)\s+/i, "")
      .replace(/\b\d{10,}\w*\b/g, "")
      .replace(/\s+/g, " ")
      .trim() || d;

    // Extract a short reference ID so two real transfers on the same day aren't collapsed as duplicates
    const refMatch = d.match(/\b(\d{12,}\w*)\b/);
    const shortRef = refMatch ? ` #${refMatch[1].slice(-6)}` : "";

    results.push({
      type,
      amount: Number(amount.toFixed(2)),
      merchant,
      category,
      date: isoDate,
      note: `${flowCategory || ""}${shortRef}`.trim(),
    });
  }
  return results;
}

function normalizeMerchant(name) {
  return String(name || "")
    .toLowerCase()
    .replace(/\b(sdn\.?\s*bhd\.?|bhd\.?|plt|enterprise|malaysia|my|qr|duitnow|tng|ewallet|payment|transfer)\b/g, " ")
    .replace(/[^a-z0-9]/g, "")
    .trim();
}

function makeExpenseSignature(item) {
  const date = String(item?.date || "").trim();
  const type = item?.type === "income" ? "income" : "expense";
  const amount = Number(item?.amount || 0).toFixed(2);
  const merchant = normalizeMerchant(item?.merchant);
  const refMatch = String(item?.note || "").match(/#([a-z0-9]+)/i);
  const ref = refMatch ? `|${refMatch[1].toLowerCase()}` : "";
  return `${date}|${type}|${amount}|${merchant}${ref}`;
}

async function handleRemoveSavedDuplicates() {
  const seen = new Set();
  const toDelete = [];

  for (const item of state.allExpenses) {
    const sig = makeExpenseSignature(item);
    if (seen.has(sig)) {
      toDelete.push(item.id);
    } else {
      seen.add(sig);
    }
  }

  if (toDelete.length === 0) {
    showToast("No duplicates found!", "info");
    return;
  }

  for (const id of toDelete) {
    await deleteExpense(id);
  }
  showToast(`Removed ${toDelete.length} duplicate transaction(s)!`, "success");
}

async function handleClearMonth() {
  const monthKey = getMonthKey(state.year, state.monthIndex);
  const targets = state.allExpenses.filter((item) =>
    typeof item.date === "string" ? item.date.startsWith(monthKey) : false
  );
  if (targets.length === 0) {
    showToast(`No transactions in ${monthKey}.`, "info");
    return;
  }
  const ok = window.confirm(
    `Delete all ${targets.length} transaction(s) in ${monthKey}? This cannot be undone.`
  );
  if (!ok) return;

  for (const item of targets) {
    await deleteExpense(item.id);
  }
  showToast(`Cleared ${targets.length} transaction(s) from ${monthKey}.`, "info");
}

function isDuplicateExpense(candidate, existingList) {
  const sig = makeExpenseSignature(candidate);
  return existingList.some((item) => makeExpenseSignature(item) === sig);
}

function deduplicateExpenses(candidates, existingList) {
  const seen = new Set(existingList.map(makeExpenseSignature));
  const unique = [];
  let skipped = 0;

  for (const item of candidates) {
    const sig = makeExpenseSignature(item);
    if (seen.has(sig)) {
      skipped += 1;
    } else {
      seen.add(sig);
      unique.push(item);
    }
  }
  return { unique, skipped };
}

function exportExpensesToCsv(expenses, filename) {
  if (!expenses || expenses.length === 0) {
    showToast("No expenses to export.", "info");
    return;
  }

  const headers = ["Date", "Merchant", "Category", "Amount (MYR)", "Note"];
  const escapeCsv = (val) => {
    const str = String(val ?? "");
    return /[",\n\r]/.test(str) ? `"${str.replaceAll('"', '""')}"` : str;
  };

  const rows = expenses.map((item) => [
    escapeCsv(item.date),
    escapeCsv(item.merchant),
    escapeCsv(item.category),
    escapeCsv(Number(item.amount || 0).toFixed(2)),
    escapeCsv(item.note || ""),
  ]);

  // Prefix UTF-8 BOM so Microsoft Excel opens it with proper encoding
  const csvContent =
    "\uFEFF" + [headers.join(","), ...rows.map((r) => r.join(","))].join("\r\n");

  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);

  showToast(`Exported ${expenses.length} row(s) to ${filename}`, "success");
}
