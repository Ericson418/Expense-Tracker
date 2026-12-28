# Personal Malaysian Expense Tracker (MYR)

Mobile-first, single-page expense tracker built with Vanilla HTML, Tailwind CSS (CDN), Chart.js (CDN), modular Vanilla JS, Firebase Auth + Firestore, and Gemini (`gemini-2.5-flash`) screenshot auto-parsing.

## Project Files
- `index.html` — Single-page UI layout (dark/light mode, monthly summary, doughnut chart, receipt scanner, expense form, transactions list, auth overlay, settings modal)
- `js/config.js` — Categories, Malaysia (UTC+8) date/currency helpers, and Firebase config placeholder
- `js/gemini.js` — Base64 conversion and Gemini `gemini-2.5-flash` JSON receipt parsing
- `js/store.js` — Firebase Auth + Firestore (`addDoc`, `deleteDoc`, `onSnapshot`) with automatic `localStorage` fallback
- `js/ui.js` — Theme toggle, Chart.js doughnut chart, summary card, transaction list, and toast notifications
- `js/app.js` — Main app controller
- `firestore.rules` — Security rules restricting access to your own UID

## Quick Start (Local)
Because ES modules (`<script type="module">`) require HTTP/HTTPS, serve the folder with any local static server (e.g., VS Code Live Server, `npx serve`, or `python -m http.server 8000`) and open it in your browser.

1. Click the **Settings (gear)** icon in the top-right corner and paste your **Gemini API key** (stored in `localStorage`).
2. Upload any TNG eWallet, DuitNow QR, Maybank MAE, or CIMB OCTO screenshot to auto-fill the form.
3. Review or edit the extracted fields and click **Save Expense**.

## Connecting Firebase (Cloud Sync)
1. Create a Firebase project in the [Firebase Console](https://console.firebase.google.com/).
2. Enable **Authentication** → Google Sign-In and/or Email/Password.
3. Create a **Firestore Database**.
4. Copy your web app config into `FIREBASE_CONFIG` inside `js/config.js`.
5. Sign in once, copy your User UID from **Authentication → Users**, replace `<USER_UID>` in `firestore.rules`, and deploy/publish the rules in **Firestore → Rules**.

Until `FIREBASE_CONFIG` is filled in, the app runs seamlessly in **Local Mode** using `localStorage`.
