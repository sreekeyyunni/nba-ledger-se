"""
Shared Gemini helper for the pipeline scripts (briefing, video scout, edge notes, film room, sentiment, ...).

Reads the key from GEMINI_API_KEY (a GitHub secret). With no key, has_key() is False and the
callers exit cleanly without touching their output files, so the site keeps the last good copy.

Billing is on (prepaid credits since Dec 15, 2026), so every call costs money. Budget: about $8 a
month for all Gemini use (see docs/GEMINI_BUDGET.md). This helper keeps each job inside it:
  - thinking_level "low" by default (thinking tokens bill as output, the most expensive part)
  - max_output_tokens cap on every call
  - at most GEMINI_MAX_CALLS calls per script run (default 6), so a bug can't loop on the API
  - 402 (prepaid balance used up) or 401/403 stops at once instead of trying other models
  - each answer prints its token use and an estimated cost in the job log

Models: GEMINI_MODEL if set, otherwise FLASH (3.8 Flash, 3.6 Flash, then 3.5 Flash-Lite as a last resort). LITE is the cheap tier for short, simple text jobs.
gemini-2.5-flash was shut down on Dec 1, 2026 and is no longer tried.
"""
import json
import os
import sys
import time

FLASH = [m for m in [os.environ.get("GEMINI_MODEL", "").strip()] if m] or [
    "gemini-3.8-flash", "gemini-3.6-flash", "gemini-3.5-flash-lite"]   # Lite last: answers when both Flash models are down
LITE = ["gemini-3.5-flash-lite", "gemini-3.1-flash-lite"]
MODELS = FLASH   # old name, kept for callers

# $ per 1M tokens (input, output incl. thinking), paid tier, ai.google.dev/gemini-api/docs/pricing,
# checked Dec 15, 2026. Flash uses the Jan 1, 2027 list price (the Dec 2026 promo is half that).
PRICES = {"gemini-3.8-flash": (1.50, 7.50), "gemini-3.6-flash": (1.50, 7.50),
          "gemini-3.5-flash-lite": (0.30, 2.50), "gemini-3.1-flash-lite": (0.25, 1.50)}

MAX_CALLS = int(os.environ.get("GEMINI_MAX_CALLS", "6") or 6)
_calls = 0
spent = 0.0   # estimated $ this run


class BudgetError(RuntimeError):
    """This run already made its allowed number of Gemini calls, or the prepaid balance is used up."""


def has_key():
    return bool(os.environ.get("GEMINI_API_KEY", "").strip())


def client():
    from google import genai
    return genai.Client(api_key=os.environ["GEMINI_API_KEY"].strip())


def _count():
    global _calls
    if _calls >= MAX_CALLS:
        raise BudgetError(f"Gemini call cap reached ({MAX_CALLS} calls this run; set GEMINI_MAX_CALLS to change)")
    _calls += 1


def _log_usage(model, r):
    global spent
    u = getattr(r, "usage_metadata", None)
    if not u:
        return
    tin = u.prompt_token_count or 0
    tout = (u.candidates_token_count or 0) + (u.thoughts_token_count or 0)
    pin, pout = PRICES.get(model, (1.50, 7.50))
    cost = (tin * pin + tout * pout) / 1e6
    spent += cost
    print(f"Gemini usage: {model} in={tin} out={tout} (thinking {u.thoughts_token_count or 0}) "
          f"~${cost:.4f}, run total ~${spent:.4f}", file=sys.stderr)


def _config(thinking, max_tokens, **kw):
    from google.genai import types
    return types.GenerateContentConfig(
        max_output_tokens=max_tokens,
        thinking_config=types.ThinkingConfig(thinking_level=thinking) if thinking else None,
        **kw)


def _run(contents, cfg, models, handle):
    from google.genai import errors
    c = client()
    last = None
    for model in models:
        for attempt in range(2):
            _count()
            try:
                r = c.models.generate_content(model=model, contents=contents, config=cfg)
                _log_usage(model, r)
                return handle(model, r)
            except errors.ClientError as e:   # 4xx: 404 retired model, 429 rate limit, 402 no credit, 400 bad input
                last = e
                code = getattr(e, "code", None)
                print(f"Gemini {model}: {code} {str(e)[:200]}", file=sys.stderr)
                if code == 402:
                    raise BudgetError("Gemini prepaid balance is used up (402)") from e
                if code in (401, 403):
                    raise          # bad key: no point trying other models
                if code == 400 and cfg.thinking_config and "thinking" in str(e).lower() and attempt == 0:
                    cfg = cfg.model_copy(update={"thinking_config": None})   # model without thinking levels
                    continue
                if code == 429 and attempt == 0:
                    time.sleep(20)
                    continue
                break              # next model
            except (errors.ServerError, ValueError, json.JSONDecodeError) as e:
                last = e
                print(f"Gemini {model}: {str(e)[:200]}", file=sys.stderr)
                time.sleep(5)
    raise RuntimeError(f"No Gemini model answered: {last}")


def generate_json(contents, schema, system=None, models=None, thinking="low", max_tokens=4096):
    """Ask Gemini for JSON matching schema (a JSON Schema dict). Returns the parsed object.
    Tries each model in models (default FLASH); a missing or retired model moves on to the next one."""
    cfg = _config(thinking, max_tokens, response_mime_type="application/json",
                  response_json_schema=schema, system_instruction=system)

    def handle(model, r):
        text = (r.text or "").strip()
        if not text:
            raise ValueError("empty response")
        out = json.loads(text)
        print(f"Gemini: {model} answered", file=sys.stderr)
        return out
    return _run(contents, cfg, models or FLASH, handle)


def search_text(contents, system=None, models=None, thinking="low", max_tokens=8192):
    """Ask Gemini to answer from a live Google Search. Returns (text, sources), where sources is a
    list of {"title", "uri"} for the web pages the answer was grounded on, in Gemini's order.
    Search-grounded calls can't also force a JSON schema on every model, so callers that need
    structure pass this text to generate_json in a second call. Search requests are free up to
    5,000 a month on Gemini 3 models; the weekly sentiment job uses a handful."""
    from google.genai import types
    cfg = _config(thinking, max_tokens, tools=[types.Tool(google_search=types.GoogleSearch())],
                  system_instruction=system)

    def handle(model, r):
        text = (r.text or "").strip()
        if not text:
            raise ValueError("empty response")
        sources = []
        meta = getattr(r.candidates[0], "grounding_metadata", None) if r.candidates else None
        for ch in (getattr(meta, "grounding_chunks", None) or []):
            web = getattr(ch, "web", None)
            if web and getattr(web, "uri", None):
                sources.append({"title": (web.title or "").strip(), "uri": web.uri})
        print(f"Gemini search: {model} answered with {len(sources)} sources", file=sys.stderr)
        return text, sources
    return _run(contents, cfg, models or FLASH, handle)


def video_part(url, fps=None, max_seconds=None):
    """A YouTube URL as a video part. fps below 1 and a max length keep the token bill down:
    Gemini 3 bills about 70 tokens per frame plus 32 per second of audio."""
    from google.genai import types
    meta = None
    if fps or max_seconds:
        meta = types.VideoMetadata(fps=fps, end_offset=f"{int(max_seconds)}s" if max_seconds else None)
    return types.Part(file_data=types.FileData(file_uri=url), video_metadata=meta)
