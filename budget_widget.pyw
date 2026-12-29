import tkinter as tk
import tkinter.font as tkfont
import urllib.request
import urllib.parse
import json
import threading
from datetime import datetime, timezone, timedelta

PROJECT_ID = "expense-t-2d7db"
BASE_EXPENSES_URL = (
    f"https://firestore.googleapis.com/v1/projects/{PROJECT_ID}"
    "/databases/(default)/documents/expenses"
)

# --- Settings ---
MONTHLY_BUDGET = 1000.00
INCLUDE_INCOME_IN_BUDGET = False   # False = budget remaining only; True = budget + income - spent
REFRESH_MS = 60_000
COMPACT_H = 168
EXPANDED_H = 420
WIN_W = 280
MY_TZ = timezone(timedelta(hours=8))  # Malaysia Time (UTC+8)

# --- Website-Matched Palette (Tailwind Slate + Emerald) ---
BG_DARK = "#0F172A"        # slate-900
BORDER_COLOR = "#1E293B"   # slate-800
CARD_EMERALD = "#059669"   # emerald-600
CARD_EMERALD_DARK = "#047857"
CARD_RED = "#E11D48"       # rose-600
CARD_RED_DARK = "#BE123C"
EMERALD_SOFT = "#D1FAE5"   # emerald-100
RED_SOFT = "#FFE4E6"       # rose-100
EMERALD_BRIGHT = "#34D399" # emerald-400
TEXT_MAIN = "#FFFFFF"      # pure white
TEXT_MUTED = "#94A3B8"     # slate-400
AMBER = "#FBBF24"          # amber-400
ROSE = "#FB7185"           # rose-400
BAR_TRACK = "#064E3B"      # emerald-900
BAR_TRACK_RED = "#881337"  # rose-900

# --- Helpers ---
def get_val(field, default=None):
    if not isinstance(field, dict):
        return default
    if "doubleValue" in field:
        return field["doubleValue"]
    if "integerValue" in field:
        return field["integerValue"]
    if "stringValue" in field:
        return field["stringValue"]
    if "timestampValue" in field:
        return field["timestampValue"]
    return default

def parse_float(raw, default=0.0):
    try:
        val = float(raw)
        return val if val >= 0 else 0.0
    except (TypeError, ValueError):
        return default

def parse_date(raw):
    text = str(raw or "").strip()
    try:
        dt = datetime.strptime(text, "%Y-%m-%d")
        return dt.strftime("%Y-%m-%d")
    except ValueError:
        return ""

def is_credit_item(tx):
    if tx.get("type") == "income":
        return True
    text = f"{tx.get('note', '')} {tx.get('merchant', '')}".lower()
    return any(k in text for k in ("refund", "cashback", "money received", "receive from wallet", "duitnow_recei"))

def fetch_all_expenses():
    items = []
    page_token = None
    error_msg = None

    while True:
        params = {"pageSize": "100"}
        if page_token:
            params["pageToken"] = page_token
        url = f"{BASE_EXPENSES_URL}?{urllib.parse.urlencode(params)}"

        try:
            with urllib.request.urlopen(url, timeout=8) as res:
                data = json.loads(res.read().decode("utf-8"))
        except Exception as e:
            error_msg = f"Sync error: {type(e).__name__}"
            break

        for d in data.get("documents", []):
            f = d.get("fields", {})
            date_str = parse_date(get_val(f.get("date"), ""))
            if not date_str:
                continue

            tx_type = str(get_val(f.get("type"), "expense")).lower().strip()
            if tx_type not in ("expense", "income"):
                continue

            merchant = str(get_val(f.get("merchant"), "Expense") or "Expense").strip()
            category = str(get_val(f.get("category"), "Other") or "Other").strip()
            note = str(get_val(f.get("note"), "") or "").strip()
            amount = parse_float(get_val(f.get("amount"), 0.0))
            created_at = str(get_val(f.get("createdAt"), "") or "")

            items.append({
                "merchant": merchant,
                "category": category,
                "note": note,
                "amount": amount,
                "date": date_str,
                "createdAt": created_at,
                "type": tx_type,
            })

        page_token = data.get("nextPageToken")
        if not page_token:
            break

    items.sort(key=lambda x: (x["date"], x["createdAt"]), reverse=True)
    return items, error_msg

# --- Window Setup ---
root = tk.Tk()
root.overrideredirect(True)
root.attributes("-topmost", True)
root.attributes("-alpha", 0.96)
root.configure(bg=BG_DARK, highlightbackground=BORDER_COLOR, highlightthickness=1)

screen_w = root.winfo_screenwidth()
screen_h = root.winfo_screenheight()
start_x = max(0, min(1080, screen_w - WIN_W - 20))
start_y = max(0, min(40, screen_h - COMPACT_H - 60))
root.geometry(f"{WIN_W}x{COMPACT_H}+{start_x}+{start_y}")

# --- Dragging (Header only) ---
drag_state = {"x": 0, "y": 0}
def start_move(event):
    drag_state["x"] = event.x
    drag_state["y"] = event.y

def do_move(event):
    x = root.winfo_x() + (event.x - drag_state["x"])
    y = root.winfo_y() + (event.y - drag_state["y"])
    root.geometry(f"+{x}+{y}")

# --- Top Emerald Summary Card (matches website) ---
summary_card = tk.Frame(root, bg=CARD_EMERALD, cursor="fleur")
summary_card.pack(fill="x")
summary_card.bind("<Button-1>", start_move)
summary_card.bind("<B1-Motion>", do_move)

header = tk.Frame(summary_card, bg=CARD_EMERALD, cursor="fleur")
header.pack(fill="x", padx=12, pady=(10, 4))
header.bind("<Button-1>", start_move)
header.bind("<B1-Motion>", do_move)

badge = tk.Label(
    header, text="RM", fg="#FFFFFF", bg="#047857",
    font=("Segoe UI", 7, "bold"), padx=5, pady=1, cursor="fleur"
)
badge.pack(side="left", padx=(0, 6))
badge.bind("<Button-1>", start_move)
badge.bind("<B1-Motion>", do_move)

title_lbl = tk.Label(
    header,
    text="NET THIS MONTH" if INCLUDE_INCOME_IN_BUDGET else "BUDGET LEFT",
    fg=EMERALD_SOFT, bg=CARD_EMERALD, font=("Segoe UI", 8, "bold"), cursor="fleur"
)
title_lbl.pack(side="left")
title_lbl.bind("<Button-1>", start_move)
title_lbl.bind("<B1-Motion>", do_move)

close_btn = tk.Button(
    header, text="✕", fg=EMERALD_SOFT, bg=CARD_EMERALD,
    activeforeground="#FFFFFF", activebackground="#047857",
    bd=0, font=("Segoe UI", 9, "bold"), cursor="hand2",
    command=root.destroy
)
close_btn.pack(side="right")

balance_label = tk.Label(
    summary_card, text="RM --", fg="#FFFFFF", bg=CARD_EMERALD,
    font=("Segoe UI", 22, "bold"), anchor="w", cursor="fleur"
)
balance_label.pack(fill="x", padx=12)
balance_label.bind("<Button-1>", start_move)
balance_label.bind("<B1-Motion>", do_move)

goal_label = tk.Label(
    summary_card, text="Loading...", fg=EMERALD_SOFT, bg=CARD_EMERALD,
    font=("Segoe UI", 8), anchor="w", cursor="fleur"
)
goal_label.pack(fill="x", padx=12, pady=(0, 6))
goal_label.bind("<Button-1>", start_move)
goal_label.bind("<B1-Motion>", do_move)

# Progress bar matching website
bar_canvas = tk.Canvas(summary_card, height=6, bg=BAR_TRACK, highlightthickness=0)
bar_canvas.pack(fill="x", padx=12, pady=(0, 12))
bar_rect = bar_canvas.create_rectangle(0, 0, 0, 6, fill="#FFFFFF", width=0)

# --- Recent Transactions Header + Expand Toggle ---
recent_bar = tk.Frame(root, bg=BG_DARK)
recent_bar.pack(fill="x", padx=12, pady=(10, 4))

recent_header = tk.Label(
    recent_bar, text="RECENT TRANSACTIONS", fg=TEXT_MUTED, bg=BG_DARK,
    font=("Segoe UI", 7, "bold")
)
recent_header.pack(side="left")

is_expanded = False
latest_month_tx = []

def toggle_expand():
    global is_expanded
    is_expanded = not is_expanded
    new_h = EXPANDED_H if is_expanded else COMPACT_H
    root.geometry(f"{WIN_W}x{new_h}+{root.winfo_x()}+{root.winfo_y()}")
    expand_btn.config(text="Hide" if is_expanded else "Show")
    if is_expanded:
        list_wrap.pack(fill="both", expand=True, padx=10, pady=(0, 10))
        render_rows(latest_month_tx, None)
    else:
        list_wrap.pack_forget()

expand_btn = tk.Button(
    recent_bar, text="Show", fg=EMERALD_BRIGHT, bg=BORDER_COLOR,
    activeforeground="#FFFFFF", activebackground=CARD_EMERALD,
    bd=0, padx=8, pady=2, font=("Segoe UI", 7, "bold"), cursor="hand2",
    command=toggle_expand
)
expand_btn.pack(side="right")

# --- Scrollable Transactions Container (hidden when collapsed) ---
list_wrap = tk.Frame(root, bg=BG_DARK)

tx_canvas = tk.Canvas(list_wrap, bg=BG_DARK, highlightthickness=0, bd=0)
tx_canvas.pack(side="left", fill="both", expand=True)

tx_inner = tk.Frame(tx_canvas, bg=BG_DARK)
tx_window = tx_canvas.create_window((0, 0), window=tx_inner, anchor="nw")

def on_inner_configure(_e):
    tx_canvas.configure(scrollregion=tx_canvas.bbox("all"))

def on_canvas_configure(e):
    tx_canvas.itemconfig(tx_window, width=e.width)

tx_inner.bind("<Configure>", on_inner_configure)
tx_canvas.bind("<Configure>", on_canvas_configure)

def on_mousewheel(event):
    if is_expanded:
        tx_canvas.yview_scroll(int(-1 * (event.delta / 120)), "units")

tx_canvas.bind_all("<MouseWheel>", on_mousewheel)

def render_rows(month_tx, error_msg):
    for w in tx_inner.winfo_children():
        w.destroy()

    shown = month_tx if is_expanded else month_tx[:4]
    if not shown:
        tk.Label(
            tx_inner, text=error_msg or "No transactions this month",
            fg=TEXT_MUTED, bg=BG_DARK, font=("Segoe UI", 8)
        ).pack(anchor="w", padx=4, pady=8)
        return

    for idx, tx in enumerate(shown):
        is_credit = is_credit_item(tx)
        sign = "+" if is_credit else "-"
        amt_color = EMERALD_BRIGHT if is_credit else TEXT_MAIN

        row = tk.Frame(tx_inner, bg=BG_DARK)
        row.pack(fill="x", padx=2, pady=3)

        left = tk.Frame(row, bg=BG_DARK)
        left.pack(side="left", fill="x", expand=True)

        tk.Label(
            left, text=tx["merchant"][:24], fg=TEXT_MAIN, bg=BG_DARK,
            font=("Segoe UI", 8, "bold"), anchor="w"
        ).pack(fill="x")
        tk.Label(
            left, text=f"{tx['date']}  ·  {tx['category']}", fg=TEXT_MUTED, bg=BG_DARK,
            font=("Segoe UI", 7), anchor="w"
        ).pack(fill="x")

        tk.Label(
            row, text=f"{sign}RM {tx['amount']:.2f}", fg=amt_color, bg=BG_DARK,
            font=("Segoe UI", 8, "bold"), anchor="e"
        ).pack(side="right", padx=(6, 2))

        if idx < len(shown) - 1:
            tk.Frame(tx_inner, bg=BORDER_COLOR, height=1).pack(fill="x", padx=2)

# --- Refresh Loop ---
refresh_job = None
is_fetching = False

def set_card_theme(is_over):
    card_bg = CARD_RED if is_over else CARD_EMERALD
    dark_bg = CARD_RED_DARK if is_over else CARD_EMERALD_DARK
    soft_fg = RED_SOFT if is_over else EMERALD_SOFT
    track_bg = BAR_TRACK_RED if is_over else BAR_TRACK
    summary_card.config(bg=card_bg)
    header.config(bg=card_bg)
    badge.config(bg=dark_bg, fg="#FFFFFF")
    title_lbl.config(bg=card_bg, fg=soft_fg)
    close_btn.config(bg=card_bg, fg=soft_fg, activebackground=dark_bg, activeforeground="#FFFFFF")
    balance_label.config(bg=card_bg, fg="#FFFFFF")
    goal_label.config(bg=card_bg, fg=soft_fg)
    bar_canvas.config(bg=track_bg)

def apply_ui(all_tx, error_msg):
    global is_fetching, latest_month_tx
    is_fetching = False

    current_month = datetime.now(MY_TZ).strftime("%Y-%m")
    month_tx = [tx for tx in all_tx if tx["date"].startswith(current_month)]
    latest_month_tx = month_tx

    spent = sum(tx["amount"] for tx in month_tx if not is_credit_item(tx))
    credits = sum(tx["amount"] for tx in month_tx if is_credit_item(tx))

    if INCLUDE_INCOME_IN_BUDGET:
        left = (MONTHLY_BUDGET + credits) - spent
        subtext = f"Spent RM {spent:,.2f}  ·  In +RM {credits:,.2f}"
    else:
        left = MONTHLY_BUDGET - max(0.0, spent - credits)
        subtext = f"Spent: RM {max(0.0, spent - credits):,.2f} / RM {MONTHLY_BUDGET:,.0f}"

    is_over = left < 0
    set_card_theme(is_over)

    if error_msg and not all_tx:
        balance_label.config(text="Offline", fg="#FFFFFF")
        goal_label.config(text=error_msg, fg="#FFFFFF")
    else:
        balance_label.config(text=f"RM {left:,.2f}", fg="#FFFFFF")
        status = f" ({error_msg})" if error_msg else ""
        goal_label.config(text=subtext + status, fg="#FFFFFF")

    # Update progress bar
    w = bar_canvas.winfo_width() or (WIN_W - 24)
    net_spent = max(0.0, spent - credits)
    pct = min(1.0, max(0.0, net_spent / MONTHLY_BUDGET)) if MONTHLY_BUDGET > 0 else 0.0
    bar_canvas.coords(bar_rect, 0, 0, int(w * pct), 6)
    bar_canvas.itemconfig(bar_rect, fill="#FFFFFF")

    render_rows(month_tx, error_msg)

def background_fetch():
    items, err = fetch_all_expenses()
    try:
        root.after(0, lambda: apply_ui(items, err))
    except tk.TclError:
        pass

def schedule_refresh():
    global refresh_job, is_fetching
    if refresh_job is not None:
        root.after_cancel(refresh_job)
    if not is_fetching:
        is_fetching = True
        threading.Thread(target=background_fetch, daemon=True).start()
    refresh_job = root.after(REFRESH_MS, schedule_refresh)

schedule_refresh()
root.mainloop()
