import { CATEGORIES, GEMINI_MODEL, GEMINI_KEY_STORAGE } from "./config.js";

const EXTRACTION_PROMPT =
  'Extract ALL transaction details (both expenses/debits AND income/credits/paybacks/refunds/cashback) from this Malaysian bank statement PDF, e-wallet screenshot, or receipt (e.g., TNG eWallet, DuitNow QR, Maybank MAE, CIMB OCTO, RHB, Public Bank, Hong Leong). Return ONLY a valid JSON array of objects. Each object must have keys: `type` ("expense" for money paid/sent out, or "income" for money received/paybacks/refunds/cashback), `amount` (exact positive number, omit RM and +/- signs), `merchant` (exact counterparty or store name as printed), `category` (choose one: Food, Transport/Fuel, Groceries, Shopping, Bills, Entertainment, Other), `date` (YYYY-MM-DD, infer current year if missing), `note` (short payment method or reference). Rules: (1) Categorize ALL individual/personal outgoing transfers (to other people\'s names or Transfer to Wallet) as "Food" with type "expense". (2) Categorize ALL Setel transactions (including Setel Ventures Sdn Bhd) as "Transport/Fuel" (gas/fuel). (3) Keep ALL individual/personal incoming transfers from other people as type "income" (payback). (4) STRICTLY IGNORE self-transfers to/from "MAK YI HONG" (the account holder\'s own name), opening/closing/brought-forward/carried-forward balances, running balance column numbers, subtotals, page totals, and failed/pending transactions. If a field is unclear, use null.';

export function getStoredGeminiKey() {
  return (localStorage.getItem(GEMINI_KEY_STORAGE) || "").trim();
}

export function saveGeminiKey(key) {
  const cleaned = (key || "").trim();
  if (cleaned) {
    localStorage.setItem(GEMINI_KEY_STORAGE, cleaned);
  } else {
    localStorage.removeItem(GEMINI_KEY_STORAGE);
  }
}

/**
 * Convert an image File to raw Base64 data (without the data:image/...;base64, prefix).
 */
export function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const isImage = file && file.type.startsWith("image/");
    const isPdf = file && file.type === "application/pdf";
    if (!isImage && !isPdf) {
      reject(new Error("Please upload a valid image (PNG, JPG, WEBP) or PDF bank statement."));
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || "");
      const base64 = result.includes(",") ? result.split(",")[1] : result;
      resolve({ base64, mimeType: file.type, dataUrl: result, isPdf });
    };
    reader.onerror = () => reject(new Error("Failed to read the selected file."));
    reader.readAsDataURL(file);
  });
}

/**
 * Send receipt screenshot to Gemini 2.5 Flash and return parsed transaction object.
 */
export async function parseReceiptWithGemini(file) {
  const apiKey = getStoredGeminiKey();
  if (!apiKey) {
    const err = new Error("Gemini API key is missing. Add it in Settings first.");
    err.code = "MISSING_API_KEY";
    throw err;
  }

  const { base64, mimeType } = await fileToBase64(file);

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${encodeURIComponent(
    apiKey
  )}`;

  const payload = {
    contents: [
      {
        parts: [
          { text: EXTRACTION_PROMPT },
          {
            inline_data: {
              mime_type: mimeType,
              data: base64,
            },
          },
        ],
      },
    ],
    generationConfig: {
      responseMimeType: "application/json",
      responseSchema: {
        type: "ARRAY",
        items: {
          type: "OBJECT",
          properties: {
            type: { type: "STRING", enum: ["expense", "income"] },
            amount: { type: "NUMBER" },
            merchant: { type: "STRING", nullable: true },
            category: {
              type: "STRING",
              enum: CATEGORIES,
            },
            date: { type: "STRING", nullable: true },
            note: { type: "STRING", nullable: true },
          },
          required: ["type", "amount", "category"],
        },
      },
      temperature: 0, maxOutputTokens: 8192,
    },
  };

  let response;
  try {
    response = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
  } catch {
    throw new Error("Network error while contacting Gemini API. Check your connection.");
  }

  if (!response.ok) {
    let message = `Gemini API error (${response.status})`;
    try {
      const errJson = await response.json();
      if (errJson?.error?.message) {
        message = errJson.error.message;
      }
    } catch {
      // Ignore JSON parse error on error body
    }
    throw new Error(message);
  }

  const data = await response.json();
  const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!rawText) {
    throw new Error("Could not extract any data from this image. Try a clearer screenshot.");
  }

  let parsed;
  try {
    const cleaned = rawText
      .replace(/^```(?:json)?\s*/i, "")
      .replace(/\s*```$/i, "")
      .trim();
    parsed = JSON.parse(cleaned);
  } catch {
    // Recover truncated JSON array by keeping all complete objects up to the last '}'
    try {
      const start = rawText.indexOf("[");
      const lastBrace = rawText.lastIndexOf("}");
      if (start !== -1 && lastBrace > start) {
        parsed = JSON.parse(rawText.slice(start, lastBrace + 1) + "]");
      } else {
        throw new Error("no array");
      }
    } catch {
      throw new Error("Received an unparseable response from Gemini. Please try again.");
    }
  }

  const rawList = Array.isArray(parsed) ? parsed : [parsed];
  const normalizedList = rawList
    .map(normalizeParsedExpense)
    .filter((item) => item.amount !== null || item.merchant !== null);

  if (normalizedList.length === 0) {
    throw new Error("Gemini couldn't read any transaction details from this image.");
  }
  return normalizedList;
}

function normalizeParsedExpense(raw) {
  const type = String(raw?.type || "").toLowerCase() === "income" ? "income" : "expense";

  const amountNum =
    raw?.amount !== null && raw?.amount !== undefined && raw?.amount !== ""
      ? Number(String(raw.amount).replace(/[^\d.-]/g, ""))
      : null;

  const merchant =
    typeof raw?.merchant === "string" && raw.merchant.trim()
      ? raw.merchant.trim()
      : null;

  const category = CATEGORIES.includes(raw?.category) ? raw.category : "Other";

  const date =
    typeof raw?.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(raw.date.trim())
      ? raw.date.trim()
      : null;

  const note =
    typeof raw?.note === "string" && raw.note.trim() ? raw.note.trim() : null;

  return {
    type,
    amount: Number.isFinite(amountNum) && amountNum > 0 ? Number(amountNum.toFixed(2)) : null,
    merchant,
    category,
    date,
    note,
  };
}
