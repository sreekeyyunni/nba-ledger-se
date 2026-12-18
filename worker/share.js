// Share cards with link previews (site/js/sharecard.js).
//
// GitHub Pages serves the same tags for every hash, so a shared trade or sim link would preview as the
// generic site card. The page uploads its 1200x630 card here once and gets a short link:
//
//   POST /s            {img: base64 JPEG 1200x630 <= 300 KB, url: a page on the site, title, desc} -> {id, link}
//   GET  /s/<id>       tiny HTML page with Open Graph + X card tags; a script sends people on to `url`
//                      (no meta refresh or canonical: some crawlers follow those and would preview the generic page)
//   GET  /s/<id>.jpg   the card image (what Reddit, X, iMessage and Discord show)
//
// Guard rails: the image must really be a 1200x630 JPEG, `url` must point at the site's own pages,
// 10 uploads a minute per IP (the shared rate limiter, its own key), 300 a UTC day site-wide, and cards are kept 45 days.
// Stored in the ShareCards Durable Object (SQLite, Workers free plan).

const SITE_PREFIXES = ["https://sreekeyyunni.github.io/nba-ledger-se/"];
const MAX_BYTES = 300 * 1024;
const DAILY = 300;
const KEEP_DAYS = 45;
const DAY = 86400000;

const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const clean = (s, n) => String(s ?? "").replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, n);

// Width and height from the JPEG's start-of-frame marker; null if it isn't a well-formed JPEG.
export function jpegSize(b) {
  if (b.length < 4 || b[0] !== 0xFF || b[1] !== 0xD8) return null;
  let i = 2;
  while (i + 9 < b.length) {
    if (b[i] !== 0xFF) return null;
    const m = b[i + 1];
    if (m === 0xD9 || m === 0xDA) return null;               // end of image / start of scan before any frame
    const len = (b[i + 2] << 8) | b[i + 3];
    if (m >= 0xC0 && m <= 0xCF && m !== 0xC4 && m !== 0xC8 && m !== 0xCC) {
      return { h: (b[i + 5] << 8) | b[i + 6], w: (b[i + 7] << 8) | b[i + 8] };
    }
    i += 2 + len;
  }
  return null;
}

export function siteUrl(u, env = {}) {
  const extra = String(env.SHARE_SITES || "").split(",").map(s => s.trim()).filter(Boolean);
  let p; try { p = new URL(u); } catch { return null; }
  if (p.protocol !== "https:" || p.username || p.password) return null;
  const s = p.href;
  return [...extra, ...SITE_PREFIXES].some(pre => s.startsWith(pre)) && s.length <= 4000 ? s : null;
}

function b64decode(s) {
  const bin = atob(s); const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function newId() {
  const A = "abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789", r = crypto.getRandomValues(new Uint8Array(9));
  return [...r].map(x => A[x % A.length]).join("");
}

export class ShareCards {
  constructor(ctx) {
    this.sql = ctx.storage.sql;
    this.sql.exec("CREATE TABLE IF NOT EXISTS cards (id TEXT PRIMARY KEY, at INTEGER, url TEXT, title TEXT, descr TEXT, img BLOB)");
    this.sql.exec("CREATE INDEX IF NOT EXISTS cards_at ON cards(at)");
  }
  async fetch(request) {
    const { op, id, card } = await request.json();
    if (op === "put") {
      const now = Date.now(), day = now - (now % DAY);
      this.sql.exec("DELETE FROM cards WHERE at < ?", now - KEEP_DAYS * DAY);
      const n = this.sql.exec("SELECT COUNT(*) AS n FROM cards WHERE at >= ?", day).one().n;
      if (n >= DAILY) return Response.json({ error: "limit" }, { status: 503 });
      // Same page state shared again today: hand back the card we already have.
      const old = this.sql.exec("SELECT id FROM cards WHERE url = ? AND title = ? AND at >= ? LIMIT 1", card.url, card.title, day).toArray()[0];
      if (old) return Response.json({ id: old.id });
      const nid = newId();
      this.sql.exec("INSERT INTO cards (id, at, url, title, descr, img) VALUES (?, ?, ?, ?, ?, ?)", nid, now, card.url, card.title, card.desc, b64decode(card.img).buffer);
      return Response.json({ id: nid });
    }
    if (op === "get" || op === "img") {
      const row = this.sql.exec(`SELECT ${op === "img" ? "img" : "url, title, descr"} FROM cards WHERE id = ?`, id).toArray()[0];
      if (!row) return new Response("Not found", { status: 404 });
      if (op === "img") return new Response(row.img, { headers: { "Content-Type": "image/jpeg" } });
      return Response.json({ url: row.url, title: row.title, desc: row.descr });
    }
    return new Response("Bad op", { status: 400 });
  }
}

const hub = env => env.SHARE_CARDS.get(env.SHARE_CARDS.idFromName("cards"));
const call = (env, body) => hub(env).fetch("https://share/", { method: "POST", body: JSON.stringify(body) });

function page(origin, id, c) {
  const img = `${origin}/s/${id}.jpg`, title = c.title || "The Second Apron", desc = c.desc || "NBA trades, cap sheets and season sims.";
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${esc(title)} · The Second Apron</title>
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="description" content="${esc(desc)}"><meta name="robots" content="noindex">
<meta property="og:type" content="website"><meta property="og:site_name" content="The Second Apron">
<meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${esc(origin + "/s/" + id)}"><meta property="og:image" content="${esc(img)}">
<meta property="og:image:type" content="image/jpeg"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">
<meta property="og:image:alt" content="${esc(title)}">
<meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${esc(title)}">
<meta name="twitter:description" content="${esc(desc)}"><meta name="twitter:image" content="${esc(img)}">
<style>body{font:16px/1.5 system-ui,sans-serif;background:#0D1015;color:#F4F6F9;margin:0;padding:40px 20px;text-align:center}a{color:#6E9BFF}img{max-width:min(600px,100%);height:auto;margin-top:20px}</style>
</head><body><p>Opening <a href="${esc(c.url)}">${esc(title)}</a> on The Second Apron…</p><img src="${esc(img)}" alt="" width="600" height="315">
<script>location.replace(${JSON.stringify(c.url).replace(/</g, "\\u003c")})</script></body></html>`;
}

export async function shareRoute(request, env, headers) {
  const u = new URL(request.url), path = u.pathname;
  if (path !== "/s" && !path.startsWith("/s/")) return null;
  const j = (body, status, extra = {}) => new Response(JSON.stringify(body), { status, headers: { ...headers, "Content-Type": "application/json", ...extra } });
  if (!env.SHARE_CARDS) return j({ error: "Share links aren't set up yet" }, 503);

  if (path === "/s") {
    if (request.method !== "POST") return j({ error: "Method not allowed" }, 405);
    if (env.GM_LIMITER) {
      const { success } = await env.GM_LIMITER.limit({ key: "share:" + (request.headers.get("CF-Connecting-IP") || "unknown") });
      if (!success) return j({ error: "Busy, try again in a minute" }, 429, { "Retry-After": "60" });
    }
    if (Number(request.headers.get("Content-Length") || 0) > MAX_BYTES * 1.4 + 8000) return j({ error: "Too big" }, 413);
    let body; try { body = await request.json(); } catch { return j({ error: "Invalid request" }, 400); }
    const url = siteUrl(body && body.url, env);
    if (!url) return j({ error: "Links must point at the site" }, 400);
    if (typeof body.img !== "string" || body.img.length > MAX_BYTES * 1.37 || !/^[A-Za-z0-9+/=]+$/.test(body.img)) return j({ error: "Invalid image" }, 400);
    let bytes; try { bytes = b64decode(body.img); } catch { return j({ error: "Invalid image" }, 400); }
    const size = jpegSize(bytes);
    if (!size || size.w !== 1200 || size.h !== 630 || bytes.length > MAX_BYTES) return j({ error: "The card must be a 1200x630 JPEG under 300 KB" }, 400);
    const r = await call(env, { op: "put", card: { url, title: clean(body.title, 140), desc: clean(body.desc, 280), img: body.img } });
    const out = await r.json().catch(() => ({}));
    if (!r.ok || !out.id) return j({ error: out.error === "limit" ? "Today's share links are used up; the plain link still works" : "Couldn't save the card" }, r.status === 503 ? 503 : 502);
    return j({ id: out.id, link: `${u.origin}/s/${out.id}` }, 200);
  }

  if (request.method !== "GET" && request.method !== "HEAD") return j({ error: "Method not allowed" }, 405);
  const m = path.match(/^\/s\/([A-Za-z0-9]{6,12})(\.jpg)?$/);
  if (!m) return new Response("Not found", { status: 404 });
  const cache = caches.default, key = new Request(u.origin + path);
  const hit = await cache.match(key);
  if (hit) return hit;
  const r = await call(env, { op: m[2] ? "img" : "get", id: m[1] });
  if (!r.ok) return new Response("This card has expired or never existed.", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  let res;
  if (m[2]) res = new Response(r.body, { headers: { "Content-Type": "image/jpeg", "Cache-Control": "public, max-age=604800, immutable", "Access-Control-Allow-Origin": "*" } });
  else res = new Response(page(u.origin, m[1], await r.json()), { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "public, max-age=86400", "X-Robots-Tag": "noindex" } });
  await cache.put(key, res.clone());
  return res;
}
