"""
Shared Gemini helper for the pipeline scripts (briefing, video scout, edge notes, film room, sentiment).

Reads the key from GEMINI_API_KEY (a GitHub secret). With no key, has_key() is False and the
callers exit cleanly without touching their output files, so the site keeps the last good copy.

Model: GEMINI_MODEL if set, otherwise the first of MODELS that answers. gemini-2.5-flash was
shut down on the Gemini API on Dec 1, 2026 (it now returns 404 and names gemini-3.5-flash-lite as
the replacement), so the last try is 3.5 Flash-Lite, which has its own quota when the Flash models hit theirs.
"""
import json
import os
import sys
import time

MODELS = [m for m in [os.environ.get("GEMINI_MODEL", "").strip()] if m] or [
    "gemini-3.8-flash", "gemini-3.6-flash", "gemini-3.5-flash-lite"]


def has_key():
    return bool(os.environ.get("GEMINI_API_KEY", "").strip())


def client():
    from google import genai
    return genai.Client(api_key=os.environ["GEMINI_API_KEY"].strip())


def generate_json(contents, schema, system=None, models=None):
    """Ask Gemini for JSON matching schema (a JSON Schema dict). Returns the parsed object.
    Tries each model in models (default MODELS); a missing or retired model moves on to the next one."""
    from google.genai import types, errors
    c = client()
    cfg = types.GenerateContentConfig(
        response_mime_type="application/json",
        response_json_schema=schema,
        system_instruction=system,
    )
    last = None
    for model in (models or MODELS):
        for attempt in range(2):
            try:
                r = c.models.generate_content(model=model, contents=contents, config=cfg)
                text = (r.text or "").strip()
                if not text:
                    raise ValueError("empty response")
                out = json.loads(text)
                print(f"Gemini: {model} answered", file=sys.stderr)
                return out
            except errors.ClientError as e:   # 4xx: 404 retired model, 429 quota, 400 bad input
                last = e
                code = getattr(e, "code", None)
                print(f"Gemini {model}: {code} {str(e)[:600]}", file=sys.stderr)
                if code == 429 and attempt == 0:
                    time.sleep(20)
                    continue
                if code in (401, 403):
                    raise          # bad key: no point trying other models
                break              # next model
            except (errors.ServerError, ValueError, json.JSONDecodeError) as e:
                last = e
                print(f"Gemini {model}: {str(e)[:200]}", file=sys.stderr)
                time.sleep(5)
    raise RuntimeError(f"No Gemini model answered: {last}")


def search_text(contents, system=None, models=None):
    """Ask Gemini to answer from a live Google Search. Returns (text, sources), where sources is a
    list of {"title", "uri"} for the web pages the answer was grounded on, in Gemini's order.
    Search-grounded calls can't also force a JSON schema on every model, so callers that need
    structure pass this text to generate_json in a second call."""
    from google.genai import types, errors
    c = client()
    cfg = types.GenerateContentConfig(
        tools=[types.Tool(google_search=types.GoogleSearch())],
        system_instruction=system,
    )
    last = None
    for model in (models or MODELS):
        for attempt in range(2):
            try:
                r = c.models.generate_content(model=model, contents=contents, config=cfg)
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
            except errors.ClientError as e:
                last = e
                code = getattr(e, "code", None)
                print(f"Gemini {model}: {code} {str(e)[:600]}", file=sys.stderr)
                if code == 429 and attempt == 0:
                    time.sleep(20)
                    continue
                if code in (401, 403):
                    raise
                break
            except (errors.ServerError, ValueError) as e:
                last = e
                print(f"Gemini {model}: {str(e)[:200]}", file=sys.stderr)
                time.sleep(5)
    raise RuntimeError(f"No Gemini model answered: {last}")
