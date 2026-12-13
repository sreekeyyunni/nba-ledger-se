// nba-gm-proxy: the public AI GM chat's bridge to Gemini (the key never reaches the browser).
// POST {userPrompt, teamContext} -> {reply}. 429 when a visitor asks more than 10 times a minute
// or Gemini's quota is hit. Deployed from the repo; see wrangler.toml.

const ALLOWED_ORIGINS = ["https://sreekeyyunni.github.io"];
const MODELS = ["gemini-3.8-flash", "gemini-3.6-flash"];
const MAX_PROMPT = 4000;      // the page sends the question plus a few earlier turns
const MAX_CONTEXT = 40000;    // roster, cap, picks, league table, pre-checked trades (~12 KB today)

const SYSTEM =
  "You are an NBA front-office analyst for a fan's team. Use only the roster, cap, picks and trades in teamContext, " +
  "and follow any rules it gives. Cite exact salaries and numbers, respect NBA salary-matching and apron rules, " +
  "and keep answers under 200 words. Plain text with **bold** names and simple - bullets.";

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

    let userPrompt, teamContext;
    try {
      ({ userPrompt, teamContext } = await request.json());
    } catch {
      return json({ reply: "Invalid request." }, 400, headers);
    }
    if (!userPrompt || typeof userPrompt !== "string" || userPrompt.length > MAX_PROMPT) {
      return json({ reply: "Invalid prompt." }, 400, headers);
    }
    const contextText = (typeof teamContext === "string" ? teamContext : JSON.stringify(teamContext || {})).slice(0, MAX_CONTEXT);

    const payload = {
      system_instruction: { parts: [{ text: SYSTEM }] },
      contents: [{ role: "user", parts: [{ text: `teamContext:\n${contextText}\n\nQuestion:\n${userPrompt}` }] }],
      // Newer Flash models think before answering and that counts against maxOutputTokens,
      // so leave plenty of room; the 200-word answer itself is ~300 tokens.
      generationConfig: { maxOutputTokens: 4096, temperature: 0.5 },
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
