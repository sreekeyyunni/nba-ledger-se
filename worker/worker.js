// nba-gm-proxy: the public AI GM chat's bridge to Gemini (the key never reaches the browser).
// POST {userPrompt, teamContext, history = [], tradeReceipt?} -> {reply}. history is [{role: "user"|"model", text}], last 6 kept, 800 chars each. 429 when a visitor asks more than 10 times a minute
// or Gemini's quota is hit. Deployed from the repo; see wrangler.toml.

const ALLOWED_ORIGINS = ["https://sreekeyyunni.github.io"];
const MODELS = ["gemini-3.8-flash", "gemini-3.6-flash"];
const MAX_PROMPT = 4000;
const MAX_RECEIPT = 16000;   // a 3-move mock deadline is ~3-5 KB
const MAX_TURNS = 6, MAX_TURN_CHARS = 800;   // keeps multi-turn token use bounded
const MAX_CONTEXT = 40000;    // roster, cap, picks, league table, pre-checked trades (~12 KB today)

const SYSTEM =
  "You are an NBA front-office analyst for a fan's team. Use only the roster, cap, picks and trades in teamContext, " +
  "and follow any rules it gives. Cite exact salaries and numbers, respect NBA salary-matching and apron rules, " +
  "and keep answers under 200 words. In a multi-turn negotiation, build on the earlier turns (counter-offers, " +
  "players already discussed) but never use facts that aren't in teamContext. Plain text with **bold** names and simple - bullets.";

function cors(request) {
  const origin = request.headers.get("Origin") || "";
  return {
    "Access-Control-Allow-Origin": ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0],
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Expose-Headers": "Retry-After",
    "Vary": "Origin",
  };
}

function json(body, status, headers, extra = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...headers, ...extra, "Content-Type": "application/json" },
  });
}

export default {
  async fetch(request, env) {
    const headers = cors(request);
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });
    if (request.method !== "POST") return json({ reply: "Method not allowed" }, 405, headers);

    // Per-IP rate limit. Fails open if the binding is missing so the chat never goes dark over config.
    const ip = request.headers.get("CF-Connecting-IP") || "unknown";
    if (env.GM_LIMITER) {
      const { success } = await env.GM_LIMITER.limit({ key: ip });
      if (!success) return json({ reply: "Busy, try again in a minute" }, 429, headers, { "Retry-After": "60" });
    }

    if (!env.GEMINI_API_KEY) return json({ reply: "The AI GM isn't set up yet." }, 503, headers);

    let userPrompt, teamContext, history, tradeReceipt;
    try {
      ({ userPrompt, teamContext, history = [], tradeReceipt } = await request.json());
    } catch {
      return json({ reply: "Invalid request." }, 400, headers);
    }
    if (!userPrompt || typeof userPrompt !== "string" || userPrompt.length > MAX_PROMPT) {
      return json({ reply: "Invalid prompt." }, 400, headers);
    }
    const contextText = (typeof teamContext === "string" ? teamContext : JSON.stringify(teamContext || {})).slice(0, MAX_CONTEXT);

    // A trade receipt from the page's CBA validator (gm.html Trade lab, Trade machine): the salary
    // matching, apron tiers and value deltas are already computed there, so Gemini only grades basketball.
    const receiptText = tradeReceipt && typeof tradeReceipt === "object"
      ? `\n\nVERIFIED TRADE RECEIPT (cap math already checked by the page's CBA validator; amounts in $M):\n${JSON.stringify(tradeReceipt).slice(0, MAX_RECEIPT)}\n` +
        "Do not redo or second-guess the salary matching, apron tiers or payroll arithmetic in this receipt; take its " +
        "legal/tier/payroll figures as given. Grade only basketball fit, timeline alignment and asset strategy, and quote its numbers exactly."
      : "";

    // Earlier turns of this trade session, oldest first. Gemini needs user/model to alternate,
    // starting with user, so drop anything malformed and merge repeats.
    const turns = [];
    for (const h of (Array.isArray(history) ? history : []).slice(-MAX_TURNS)) {
      const role = h && h.role === "model" ? "model" : h && h.role === "user" ? "user" : null;
      const text = h && typeof h.text === "string" ? h.text.trim().slice(0, MAX_TURN_CHARS) : "";
      if (!role || !text) continue;
      if (!turns.length && role === "model") continue;
      const last = turns[turns.length - 1];
      if (last && last.role === role) last.parts[0].text += "\n\n" + text;
      else turns.push({ role, parts: [{ text }] });
    }
    if (turns.length && turns[turns.length - 1].role === "user") turns.pop(); // the new question is the user turn

    const payload = {
      // teamContext goes in the system instruction so every turn stays grounded in it
      system_instruction: { parts: [{ text: `${SYSTEM}\n\nteamContext:\n${contextText}${receiptText}` }] },
      contents: [...turns, { role: "user", parts: [{ text: userPrompt }] }],
      // Newer Flash models think before answering and that counts against maxOutputTokens,
      // so leave plenty of room; the 200-word answer itself is ~300 tokens.
      generationConfig: { maxOutputTokens: 4096 },
    };

    let lastStatus = 502;
    for (const model of MODELS) {
      let res;
      try {
        res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-goog-api-key": env.GEMINI_API_KEY },
          body: JSON.stringify(payload),
        });
      } catch {
        continue;
      }
      lastStatus = res.status;
      if (res.status === 429) return json({ reply: "Busy, try again in a minute" }, 429, headers, { "Retry-After": "60" });
      if (!res.ok) continue; // 404 retired model, 5xx: try the next one
      const data = await res.json();
      const parts = data?.candidates?.[0]?.content?.parts || [];
      const reply = parts.filter((p) => p.text && !p.thought).map((p) => p.text).join("").trim();
      if (reply) return json({ reply, model }, 200, headers);
    }
    return json({ reply: "AI GM is temporarily unavailable. Try again shortly." }, lastStatus === 429 ? 429 : 502, headers);
  },
};
