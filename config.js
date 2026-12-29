export const CATEGORIES = [
  "Food",
  "Transport/Fuel",
  "Groceries",
  "Shopping",
  "Bills",
  "Entertainment",
  "Other",
];

export const CATEGORY_META = {
  Food: {
    color: "#f97316",
    bgLight: "bg-orange-100 text-orange-700",
    bgDark: "dark:bg-orange-500/20 dark:text-orange-300",
  },
  "Transport/Fuel": {
    color: "#3b82f6",
    bgLight: "bg-blue-100 text-blue-700",
    bgDark: "dark:bg-blue-500/20 dark:text-blue-300",
  },
  Groceries: {
    color: "#22c55e",
    bgLight: "bg-emerald-100 text-emerald-700",
    bgDark: "dark:bg-emerald-500/20 dark:text-emerald-300",
  },
  Shopping: {
    color: "#a855f7",
    bgLight: "bg-purple-100 text-purple-700",
    bgDark: "dark:bg-purple-500/20 dark:text-purple-300",
  },
  Bills: {
    color: "#ef4444",
    bgLight: "bg-rose-100 text-rose-700",
    bgDark: "dark:bg-rose-500/20 dark:text-rose-300",
  },
  Entertainment: {
    color: "#eab308",
    bgLight: "bg-amber-100 text-amber-700",
    bgDark: "dark:bg-amber-500/20 dark:text-amber-300",
  },
  Other: {
    color: "#64748b",
    bgLight: "bg-slate-100 text-slate-700",
    bgDark: "dark:bg-slate-500/20 dark:text-slate-300",
  },
};

export const GEMINI_MODEL = "gemini-3.5-flash-lite";
export const GEMINI_KEY_STORAGE = "myr_tracker_gemini_api_key";
export const SHEETS_WEBHOOK_STORAGE = "myr_tracker_sheets_webhook_url";
export const BUDGET_STORAGE = "myr_tracker_monthly_budget";
export const LOCAL_EXPENSES_STORAGE = "myr_tracker_local_expenses";
export const THEME_STORAGE = "myr_tracker_theme";

/**
 * Replace with your Firebase project config from Firebase Console.
 * While apiKey is empty or placeholder, the app offers Local Demo Mode
 * automatically so you can test immediately.
 */
export const FIREBASE_CONFIG = {
  apiKey: "AIzaSyAFMfd3g-RVKWdFrr1JOVClcVd2qyntrTA",
  authDomain: "expense-t-2d7db.firebaseapp.com",
  projectId: "expense-t-2d7db",
  storageBucket: "expense-t-2d7db.firebasestorage.app",
  messagingSenderId: "636541483252",
  appId: "1:636541483252:web:bdab37dd0f0279265c86a1",
  measurementId: "G-4W1DNJLKCK"
};

export function isFirebaseConfigured() {
  return Boolean(
    FIREBASE_CONFIG.apiKey &&
    FIREBASE_CONFIG.projectId &&
    FIREBASE_CONFIG.authDomain
  );
}

/**
 * Format a number as Malaysian Ringgit: RM 18.50
 */
export function formatMYR(amount) {
  const num = Number(amount);
  const safe = Number.isFinite(num) ? num : 0;
  return `RM ${safe.toLocaleString("en-MY", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

/**
 * Get today's date in YYYY-MM-DD using Malaysia timezone (UTC+8).
 */
export function getTodayMY() {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kuala_Lumpur",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  return formatter.format(new Date());
}

/**
 * Format a YYYY-MM-DD date nicely for display (e.g. "28 Dec 2026").
 */
export function formatDisplayDate(isoDate) {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return isoDate || "—";
  const [y, m, d] = isoDate.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return new Intl.DateTimeFormat("en-MY", {
    timeZone: "UTC",
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(dt);
}

/**
 * Format month key (year, monthIndex 0-11) as "December 2026".
 */
export function formatMonthLabel(year, monthIndex) {
  const dt = new Date(Date.UTC(year, monthIndex, 1));
  return new Intl.DateTimeFormat("en-MY", {
    timeZone: "UTC",
    month: "long",
    year: "numeric",
  }).format(dt);
}

/**
 * Return YYYY-MM prefix for filtering.
 */
export function getMonthKey(year, monthIndex) {
  return `${year}-${String(monthIndex + 1).padStart(2, "0")}`;
}
