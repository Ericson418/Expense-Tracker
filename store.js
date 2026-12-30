import {
  FIREBASE_CONFIG,
  LOCAL_EXPENSES_STORAGE,
  isFirebaseConfigured,
  getTodayMY,
} from "./config.js";

const FIREBASE_VERSION = "10.14.1";
const COLLECTION_NAME = "expenses";

let fbApp = null;
let fbAuth = null;
let fbDb = null;
let fbModules = null;
let mode = "local"; // "firebase" | "local"

export function getStoreMode() {
  return mode;
}

/**
 * Initialize Firebase Auth + Firestore if configured.
 * Otherwise stays in localStorage mode so the app works immediately.
 */
export async function initStore() {
  if (!isFirebaseConfigured()) {
    mode = "local";
    return { mode: "local" };
  }

  const [appMod, authMod, fsMod] = await Promise.all([
    import(`https://www.gstatic.com/firebasejs/${FIREBASE_VERSION}/firebase-app.js`),
    import(`https://www.gstatic.com/firebasejs/${FIREBASE_VERSION}/firebase-auth.js`),
    import(`https://www.gstatic.com/firebasejs/${FIREBASE_VERSION}/firebase-firestore.js`),
  ]);

  fbModules = { appMod, authMod, fsMod };
  fbApp = appMod.initializeApp(FIREBASE_CONFIG);
  fbAuth = authMod.getAuth(fbApp);
  fbDb = fsMod.getFirestore(fbApp);
  mode = "firebase";

  return { mode: "firebase" };
}

export function subscribeAuth(callback) {
  if (mode !== "firebase" || !fbAuth) {
    callback({ user: { uid: "local-user", email: "Local Mode", displayName: "Local Demo" }, isLocal: true });
    return () => {};
  }
  return fbModules.authMod.onAuthStateChanged(fbAuth, (user) => {
    callback({ user, isLocal: false });
  });
}

export async function signInWithGoogle() {
  if (mode !== "firebase") return null;
  const provider = new fbModules.authMod.GoogleAuthProvider();
  return fbModules.authMod.signInWithPopup(fbAuth, provider);
}

export async function signInWithEmail(email, password) {
  if (mode !== "firebase") return null;
  return fbModules.authMod.signInWithEmailAndPassword(fbAuth, email, password);
}

export async function signUpWithEmail(email, password) {
  if (mode !== "firebase") return null;
  return fbModules.authMod.createUserWithEmailAndPassword(fbAuth, email, password);
}

export async function signOutUser() {
  if (mode !== "firebase") return;
  await fbModules.authMod.signOut(fbAuth);
}

/**
 * Subscribe to expenses ordered by date descending.
 * Returns an unsubscribe function.
 */
export function subscribeExpenses(onUpdate, onError) {
  if (mode === "firebase" && fbDb) {
    const { collection, query, orderBy, onSnapshot } = fbModules.fsMod;
    const q = query(collection(fbDb, COLLECTION_NAME), orderBy("date", "desc"));
    return onSnapshot(
      q,
      (snapshot) => {
        const items = snapshot.docs.map((docSnap) => ({
          id: docSnap.id,
          ...docSnap.data(),
        }));
        onUpdate(items);
      },
      (err) => {
        if (onError) onError(err);
      }
    );
  }

  // LocalStorage fallback
  const emit = () => {
    const items = readLocalExpenses().sort((a, b) => {
      if (b.date !== a.date) return b.date.localeCompare(a.date);
      return (b.createdAtMs || 0) - (a.createdAtMs || 0);
    });
    onUpdate(items);
  };
  emit();

  const onStorage = (e) => {
    if (e.key === LOCAL_EXPENSES_STORAGE) emit();
  };
  window.addEventListener("storage", onStorage);
  window.addEventListener("myr-local-expenses-updated", emit);
  return () => {
    window.removeEventListener("storage", onStorage);
    window.removeEventListener("myr-local-expenses-updated", emit);
  };
}

/**
 * Add a new expense following the exact Firestore schema:
 * { amount, merchant, category, date, note, createdAt }
 */
export async function addExpense({ amount, merchant, category, date, note, type = "expense" }) {
  const payload = {
    type: type === "income" ? "income" : "expense",
    amount: Number(Number(amount).toFixed(2)),
    merchant: String(merchant).trim(),
    category: String(category),
    date: date || getTodayMY(),
    note: String(note || "").trim(),
  };

  if (mode === "firebase" && fbDb) {
    const { collection, addDoc, serverTimestamp } = fbModules.fsMod;
    return addDoc(collection(fbDb, COLLECTION_NAME), {
      ...payload,
      createdAt: serverTimestamp(),
    });
  }

  const list = readLocalExpenses();
  const newItem = {
    id: `local_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    ...payload,
    createdAt: new Date().toISOString(),
    createdAtMs: Date.now(),
  };
  list.push(newItem);
  writeLocalExpenses(list);
  return newItem;
}

export async function updateExpense(id, updates) {
  if (!id) return;
  const payload = {
    type: updates.type === "income" ? "income" : "expense",
    amount: Number(Number(updates.amount).toFixed(2)),
    merchant: String(updates.merchant || "").trim(),
    category: String(updates.category || "Other"),
    date: updates.date || getTodayMY(),
    note: String(updates.note || "").trim(),
  };

  if (mode === "firebase" && fbDb) {
    const { doc, updateDoc } = fbModules.fsMod;
    return updateDoc(doc(fbDb, COLLECTION_NAME, id), payload);
  }

  const list = readLocalExpenses().map((item) =>
    item.id === id ? { ...item, ...payload } : item
  );
  writeLocalExpenses(list);
}

export async function deleteExpense(id) {
  if (!id) return;

  if (mode === "firebase" && fbDb) {
    const { doc, deleteDoc } = fbModules.fsMod;
    return deleteDoc(doc(fbDb, COLLECTION_NAME, id));
  }

  const list = readLocalExpenses().filter((item) => item.id !== id);
  writeLocalExpenses(list);
}

function readLocalExpenses() {
  try {
    const raw = localStorage.getItem(LOCAL_EXPENSES_STORAGE);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLocalExpenses(list) {
  localStorage.setItem(LOCAL_EXPENSES_STORAGE, JSON.stringify(list));
  window.dispatchEvent(new Event("myr-local-expenses-updated"));
}

export function subscribeMonthlyBudget(onUpdate) {
  if (mode === "firebase" && fbDb) {
    const { doc, onSnapshot } = fbModules.fsMod;
    const ref = doc(fbDb, "settings", "budget");
    return onSnapshot(
      ref,
      (snap) => {
        if (snap.exists()) {
          const val = Number(snap.data()?.monthlyBudget || 0);
          if (typeof onUpdate === "function") onUpdate(Number.isFinite(val) ? val : 0);
        }
      },
      (err) => console.warn("Budget sync error:", err)
    );
  }
  return () => {};
}

export async function saveMonthlyBudget(amount) {
  const value = Number.isFinite(Number(amount)) ? Number(Number(amount).toFixed(2)) : 0;
  if (mode === "firebase" && fbDb) {
    const { doc, setDoc, serverTimestamp } = fbModules.fsMod;
    return setDoc(
      doc(fbDb, "settings", "budget"),
      { monthlyBudget: value, updatedAt: serverTimestamp() },
      { merge: true }
    );
  }
}