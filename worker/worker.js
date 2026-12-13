// nba-gm-proxy: the public AI GM chat's bridge to Gemini (the key never reaches the browser).
// POST {userPrompt, teamContext, history = [], tradeReceipt?, capAudit?} -> {reply}.
// POST /query {query, schemas} -> {plan} (a validated JSON filter/sort/chart spec; the page executes it). history is [{role: "user"|"model", text}], last 6 kept, 800 chars each. 429 when a visitor asks more than 10 times a minute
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

// ---- /query: natural-language "Ledger query" -> a strict JSON plan (never code) ----
// The page runs the plan itself on the CSVs it already loaded. Only these datasets, columns and ops exist.
const QUERY_DATASETS = {
  trade_values: ["Player", "Team", "Conf", "Pos", "Age", "years_left", "total_salary_m", "salary_2026_27_m", "trade_value_m", "sv_y1", "rookie_scale"],
  team_cap: ["Team", "Conf", "payroll_m", "cap_m", "tax_m", "apron1_m", "apron2_m", "status", "over_tax_m", "over_apron1_m", "over_apron2_m"],
  predictions: ["date", "away", "home", "home_prob", "home_margin", "pick", "status", "correct", "away_pts", "home_pts"],
};
const QUERY_OPS = ["=", "!=", ">", ">=", "<", "<=", "contains", "in"];
const PLAN_SCHEMA = {
  type: "object",
  properties: {
    dataset: { type: "string", enum: Object.keys(QUERY_DATASETS) },
    filters: { type: "array", items: { type: "object", properties: {
      col: { type: "string" }, op: { type: "string", enum: QUERY_OPS }, val: { type: "string", description: "Number or text; for 'in', comma-separated values" } },
      required: ["col", "op", "val"] } },
    sortBy: { type: "string" }, sortDir: { type: "string", enum: ["asc", "desc"] },
    limit: { type: "integer" },
    chartType: { type: "string", enum: ["bar", "scatter", "none"] },
    xCol: { type: "string" }, yCol: { type: "string" },
    summary: { type: "string", description: "One sentence saying what the table shows." },
  },
  required: ["dataset", "filters", "sortBy", "sortDir", "limit", "chartType", "xCol", "yCol", "summary"],
};

function checkPlan(plan) {
  const cols = QUERY_DATASETS[plan && plan.dataset];
  if (!cols) return "unknown dataset";
  const ok = (c) => cols.includes(c);
  if (!Array.isArray(plan.filters) || plan.filters.length > 8) return "bad filters";
  for (const f of plan.filters) {
    if (!f || !ok(f.col) || !QUERY_OPS.includes(f.op) || typeof f.val !== "string" || f.val.length > 200) return `bad filter ${JSON.stringify(f)}`;
  }
  if (plan.sortBy && !ok(plan.sortBy)) return "bad sortBy";
  if (!["asc", "desc"].includes(plan.sortDir)) plan.sortDir = "desc";
  plan.limit = Math.max(1, Math.min(50, parseInt(plan.limit, 10) || 15));
  if (!["bar", "scatter", "none"].includes(plan.chartType)) plan.chartType = "none";
  if (plan.chartType !== "none" && (!ok(plan.xCol) || !ok(plan.yCol))) plan.chartType = "none";
  plan.summary = String(plan.summary || "").slice(0, 300);
  return null;
}

async function queryRoute(request, env, headers) {
  let query, schemas;
  try {
    ({ query, schemas } = await request.json());
  } catch {
    return json({ error: "Invalid request." }, 400, headers);
  }
  if (!query || typeof query !== "string" || query.length > 500) return json({ error: "Ask a question under 500 characters." }, 400, headers);
  // The page may describe types and sample values; the column list itself always comes from QUERY_DATASETS.
  const hints = schemas && typeof schemas === "object" ? JSON.stringify(schemas).slice(0, 6000) : "";
  const system =
    "You turn an NBA fan's question into a JSON query plan over one dataset. Output only the plan. Use only these datasets and columns:\n" +
    Object.entries(QUERY_DATASETS).map(([d, c]) => `${d}: ${c.join(", ")}`).join("\n") +
    (hints ? `\nColumn types and sample values from the page: ${hints}` : "") +
    "\nMoney columns end in _m and are $ millions. trade_values: one row per player, Pos like PG/SG/SF/PF/C (wings are SG, SF), Conf is East/West, " +
    "trade_value_m is surplus value over the contract (positive = bargain), sv_y1 this season's surplus. team_cap: over_apron2_m = payroll minus the 2nd apron " +
    "(positive = over it). predictions: one row per game, home_prob 0-1, correct 1/0. Numeric filter values are plain numbers. Pick a sensible sortBy, " +
    "limit 10-25, and chartType bar (xCol = a name column, yCol = the number) or scatter (two numeric columns) when a chart helps, else none.";
  const payload = {
    system_instruction: { parts: [{ text: system }] },
    contents: [{ role: "user", parts: [{ text: query }] }],
    generationConfig: { maxOutputTokens: 4096, responseMimeType: "application/json", responseJsonSchema: PLAN_SCHEMA },
  };
  for (const model of MODELS) {
    let res;
    try {
      res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: "POST", headers: { "Content-Type": "application/json", "x-goog-api-key": env.GEMINI_API_KEY }, body: JSON.stringify(payload),
      });
    } catch { continue; }
    if (res.status === 429) return json({ error: "Busy, try again in a minute" }, 429, headers, { "Retry-After": "60" });
    if (!res.ok) continue;
    const data = await res.json();
    const text = (data?.candidates?.[0]?.content?.parts || []).filter((p) => p.text && !p.thought).map((p) => p.text).join("");
    let plan;
    try { plan = JSON.parse(text); } catch { continue; }
    const bad = checkPlan(plan);
    if (bad) return json({ error: `Couldn't build a safe query (${bad}). Try rephrasing.` }, 422, headers);
    return json({ plan, model }, 200, headers);
  }
  return json({ error: "The query helper is unavailable. Try again shortly." }, 502, headers);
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
    if (new URL(request.url).pathname === "/query") return queryRoute(request, env, headers);

    let userPrompt, teamContext, history, tradeReceipt, capAudit;
    try {
      ({ userPrompt, teamContext, history = [], tradeReceipt, capAudit } = await request.json());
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
    // A 5-year cap & pick audit from gm.html's sandbox: cap/tax/apron projections, repeater status and the
    // Stepien pick check are already computed there; Gemini judges the multi-year plan only.
    const auditText = capAudit && typeof capAudit === "object"
      ? `\n\nVERIFIED 5-YEAR CAP & PICK AUDIT (computed by the page; amounts in $M):\n${JSON.stringify(capAudit).slice(0, MAX_RECEIPT)}\n` +
        "Do not recompute cap, tax, apron, repeater or Stepien figures; take them as given. Act as a Board of Governors / " +
        "front-office advisor: grade title-window alignment against repeater-tax and apron lockouts and pick flexibility, quoting its numbers exactly."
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
      system_instruction: { parts: [{ text: `${SYSTEM}\n\nteamContext:\n${contextText}${receiptText}${auditText}` }] },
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
