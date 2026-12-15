// Opt-in phone alerts for a fan's team (Web Push, VAPID, RFC 8291 aes128gcm), free-tier only.
//
// Routes (CORS-limited to the site, see worker.js):
//   GET  /push/key                      -> {publicKey}  VAPID public key for PushManager.subscribe
//   POST /push/subscribe {subscription, team, kinds, tz} -> {ok}   (re-posting updates team/kinds)
//   POST /push/unsubscribe {endpoint}   -> {ok}
//   POST /push/test {endpoint}          -> {ok}   one test notification to that phone only
// Cron (wrangler.toml, every 10 minutes): read data/push_alerts.json from the repo (pipeline/push_alerts.py
// writes it) and send each alert once to the phones that chose that team and kind.
//
// Everything lives in one SQLite-backed Durable Object ("PushHub", free plan): the VAPID key pair (made on
// first use, never leaves Cloudflare), and one record per phone: the push endpoint and keys, team code, kinds,
// time zone, what was sent. No names, emails or IPs. A phone that turns alerts off, or whose push service
// answers 404/410, is deleted.

// The feed is a public data file. If the repo goes private, set ALERTS_URL in wrangler.toml [vars] to the
// site's own copy (e.g. https://<site>/data/push_alerts.json); raw.githubusercontent.com only serves public repos.
const ALERTS_URL = "https://raw.githubusercontent.com/sreekeyyunni/nba-ledger-se/main/data/push_alerts.json";
const SUBJECT = "https://sreekeyyunni.github.io/nba-ledger-se/";   // VAPID contact (a URL, no personal email)
const TEAMS = new Set(("ATL BOS BRK CHI CHO CLE DAL DEN DET GSW HOU IND LAC LAL MEM MIA MIL MIN NOP NYK OKC " +
  "ORL PHI PHO POR SAC SAS TOR UTA WAS").split(" "));
const KINDS = ["value", "injury", "vegas"];
const PUSH_HOSTS = [/^fcm\.googleapis\.com$/, /^updates\.push\.services\.mozilla\.com$/, /\.push\.apple\.com$/,
  /\.notify\.windows\.com$/, /^push\.services\.mozilla\.com$/];
const MAX_PER_DAY = 3;          // per phone, in its own time zone
const QUIET = [22, 8];          // no buzzing 10pm-8am local; held alerts go out after 8am
const MAX_AGE_H = 18;           // an alert older than this is stale news, skip it
const MAX_SUBS = 5000;          // free-tier safety cap
const TEST_GAP_MS = 60_000;     // one test notification a minute per phone

const b64u = {
  enc(buf) {
    let s = "";
    for (const b of new Uint8Array(buf)) s += String.fromCharCode(b);
    return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  },
  dec(str) {
    const s = atob(str.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((str.length + 3) % 4));
    return Uint8Array.from(s, (c) => c.charCodeAt(0));
  },
};
const enc = new TextEncoder();
const concat = (...parts) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let i = 0;
  for (const p of parts) { out.set(p, i); i += p.length; }
  return out;
};

async function hkdf(salt, ikm, info, bytes) {
  const key = await crypto.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, key, bytes * 8));
}

// RFC 8291 message encryption, one record. Returns the aes128gcm body.
export async function encryptPayload(p256dh, auth, plaintext) {
  const uaPublic = b64u.dec(p256dh), authSecret = b64u.dec(auth);
  const as = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
  const asPublic = new Uint8Array(await crypto.subtle.exportKey("raw", as.publicKey));
  const uaKey = await crypto.subtle.importKey("raw", uaPublic, { name: "ECDH", namedCurve: "P-256" }, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: uaKey }, as.privateKey, 256));
  const ikm = await hkdf(authSecret, shared, concat(enc.encode("WebPush: info\0"), uaPublic, asPublic), 32);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(salt, ikm, enc.encode("Content-Encoding: aes128gcm\0"), 16);
  const nonce = await hkdf(salt, ikm, enc.encode("Content-Encoding: nonce\0"), 12);
  const key = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["encrypt"]);
  const data = concat(enc.encode(plaintext), new Uint8Array([2]));   // 0x02: last (only) record
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, key, data));
  const rs = new Uint8Array([0, 0, 16, 0]);   // record size 4096
  return concat(salt, rs, new Uint8Array([asPublic.length]), asPublic, ct);
}

// RFC 8292 VAPID: ES256 JWT for the push service's origin. WebCrypto's ECDSA signature is already raw r||s.
async function vapidHeader(vapid, endpoint) {
  const aud = new URL(endpoint).origin;
  const header = b64u.enc(enc.encode(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const claims = b64u.enc(enc.encode(JSON.stringify({ aud, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: SUBJECT })));
  const key = await crypto.subtle.importKey("jwk", vapid.privateJwk, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, enc.encode(`${header}.${claims}`));
  return `vapid t=${header}.${claims}.${b64u.enc(sig)}, k=${vapid.publicKey}`;
}

export async function sendPush(vapid, sub, message) {
  const body = await encryptPayload(sub.keys.p256dh, sub.keys.auth, JSON.stringify(message));
  return fetch(sub.endpoint, {
    method: "POST",
    headers: {
      Authorization: await vapidHeader(vapid, sub.endpoint),
      "Content-Encoding": "aes128gcm",
      "Content-Type": "application/octet-stream",
      TTL: "43200",
      Urgency: message.kind === "injury" ? "high" : "normal",
    },
    body,
  });
}

function validSubscription(s) {
  if (!s || typeof s.endpoint !== "string" || s.endpoint.length > 1000 || !s.keys) return false;
  let u;
  try { u = new URL(s.endpoint); } catch { return false; }
  if (u.protocol !== "https:" || !PUSH_HOSTS.some((re) => re.test(u.hostname))) return false;
  return typeof s.keys.p256dh === "string" && s.keys.p256dh.length < 200 && typeof s.keys.auth === "string" && s.keys.auth.length < 100;
}

function localParts(tz, date = new Date()) {
  try {
    const f = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23" });
    const p = Object.fromEntries(f.formatToParts(date).map((x) => [x.type, x.value]));
    return { day: `${p.year}-${p.month}-${p.day}`, hour: +p.hour };
  } catch {
    return localParts("America/New_York", date);
  }
}

async function idFor(endpoint) {
  return "sub:" + b64u.enc(await crypto.subtle.digest("SHA-256", enc.encode(endpoint))).slice(0, 32);
}

// One instance ("global") holds the key pair and every phone's record.
export class PushHub {
  constructor(state) { this.state = state; this.s = state.storage; }

  async vapid() {
    let v = await this.s.get("vapid");
    if (!v) {
      const kp = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
      v = { privateJwk: await crypto.subtle.exportKey("jwk", kp.privateKey),
            publicKey: b64u.enc(await crypto.subtle.exportKey("raw", kp.publicKey)) };
      await this.s.put("vapid", v);
    }
    return v;
  }

  async fetch(request) {
    const { op, body = {} } = await request.json();
    if (op === "key") return Response.json({ publicKey: (await this.vapid()).publicKey });
    if (op === "subscribe") {
      const { subscription: sub, team, kinds, tz } = body;
      if (!validSubscription(sub) || !TEAMS.has(team)) return Response.json({ error: "Invalid subscription" }, { status: 400 });
      const id = await idFor(sub.endpoint);
      const old = await this.s.get(id);
      if (!old && (await this.s.get("count") || 0) >= MAX_SUBS) return Response.json({ error: "Alerts are full right now" }, { status: 503 });
      const ks = (Array.isArray(kinds) ? kinds : KINDS).filter((k) => KINDS.includes(k));
      const zone = typeof tz === "string" && tz.length < 60 ? tz : "America/New_York";
      await this.s.put(id, { endpoint: sub.endpoint, keys: { p256dh: sub.keys.p256dh, auth: sub.keys.auth }, team, kinds: ks,
        tz: zone, sent: old && old.team === team ? old.sent : [], day: old?.day, n: old?.n || 0, since: old?.since || Date.now() });
      if (!old) await this.s.put("count", (await this.s.get("count") || 0) + 1);
      return Response.json({ ok: true });
    }
    if (op === "unsubscribe") {
      if (typeof body.endpoint !== "string") return Response.json({ error: "Invalid" }, { status: 400 });
      await this.drop(await idFor(body.endpoint));
      return Response.json({ ok: true });
    }
    if (op === "test") {
      if (typeof body.endpoint !== "string") return Response.json({ error: "Invalid" }, { status: 400 });
      const id = await idFor(body.endpoint), sub = await this.s.get(id);
      if (!sub) return Response.json({ error: "Not subscribed" }, { status: 404 });
      if (Date.now() - (sub.lastTest || 0) < TEST_GAP_MS) return Response.json({ error: "Wait a minute" }, { status: 429 });
      sub.lastTest = Date.now();
      await this.s.put(id, sub);
      const r = await sendPush(await this.vapid(), sub, { title: "Alerts are on", body: `You'll hear about ${sub.team} here. At most ${MAX_PER_DAY} a day, never 10pm-8am.`, url: "index.html#home", tag: "test" });
      if (r.status === 404 || r.status === 410) await this.drop(id);
      return Response.json({ ok: r.ok, status: r.status }, { status: r.ok ? 200 : 502 });
    }
    if (op === "run") return Response.json(await this.run(body.alerts || []));
    return Response.json({ error: "Unknown op" }, { status: 400 });
  }

  async drop(id) {
    if (await this.s.get(id)) {
      await this.s.delete(id);
      await this.s.put("count", Math.max(0, (await this.s.get("count") || 1) - 1));
    }
  }

  // Send fresh alerts to every phone that wants them. Each phone remembers the alert ids it got.
  async run(alerts) {
    const now = Date.now(), fresh = alerts.filter((a) => a && a.id && TEAMS.has(a.team) && KINDS.includes(a.kind) &&
      now - Date.parse(a.at || 0) < MAX_AGE_H * 3600e3).sort((a, b) => (a.at < b.at ? -1 : 1));
    if (!fresh.length) return { sent: 0, phones: 0 };
    const vapid = await this.vapid();
    let sent = 0, phones = 0, gone = 0;
    for (const [id, sub] of await this.s.list({ prefix: "sub:" })) {
      phones++;
      const todo = fresh.filter((a) => a.team === sub.team && sub.kinds.includes(a.kind) && !sub.sent.includes(a.id));
      if (!todo.length) continue;
      const { day, hour } = localParts(sub.tz);
      if (hour >= QUIET[0] || hour < QUIET[1]) continue;   // hold until morning
      if (sub.day !== day) { sub.day = day; sub.n = 0; }
      let dirty = false;
      for (const a of todo) {
        if (sub.n >= MAX_PER_DAY) { sub.sent.push(a.id); dirty = true; continue; }   // over today's cap: skip, don't queue
        let r;
        try {
          r = await sendPush(vapid, sub, { title: a.title, body: a.body, url: a.url || "index.html#home", tag: a.id, kind: a.kind });
        } catch { break; }
        if (r.status === 404 || r.status === 410) { await this.drop(id); gone++; dirty = false; break; }
        if (!r.ok) break;   // push service trouble: try again next run
        sub.sent.push(a.id); sub.n++; sent++; dirty = true;
      }
      if (dirty && (await this.s.get(id))) {
        sub.sent = sub.sent.slice(-80);
        await this.s.put(id, sub);
      }
    }
    return { sent, phones, gone };
  }
}

function hub(env) {
  return env.PUSH_HUB.get(env.PUSH_HUB.idFromName("global"));
}

async function callHub(env, op, body) {
  return hub(env).fetch("https://push/" + op, { method: "POST", body: JSON.stringify({ op, body }) });
}

// /push/* routes from the site. Returns a Response, or null if the path isn't ours.
export async function pushRoute(request, env, headers) {
  const path = new URL(request.url).pathname;
  if (!path.startsWith("/push/")) return null;
  const reply = async (r) => new Response(await r.text(), { status: r.status, headers: { ...headers, "Content-Type": "application/json" } });
  if (!env.PUSH_HUB) return new Response(JSON.stringify({ error: "Alerts aren't set up yet" }), { status: 503, headers: { ...headers, "Content-Type": "application/json" } });
  const op = path.slice(6);
  if (op === "key" && request.method === "GET") return reply(await callHub(env, "key"));
  if (request.method !== "POST" || !["subscribe", "unsubscribe", "test"].includes(op)) {
    return new Response(JSON.stringify({ error: "Not found" }), { status: 404, headers: { ...headers, "Content-Type": "application/json" } });
  }
  if (env.GM_LIMITER) {
    const { success } = await env.GM_LIMITER.limit({ key: "push:" + (request.headers.get("CF-Connecting-IP") || "unknown") });
    if (!success) return new Response(JSON.stringify({ error: "Busy, try again in a minute" }), { status: 429, headers: { ...headers, "Content-Type": "application/json", "Retry-After": "60" } });
  }
  let body;
  try { body = await request.json(); } catch { body = null; }
  if (!body || typeof body !== "object") return new Response(JSON.stringify({ error: "Invalid request" }), { status: 400, headers: { ...headers, "Content-Type": "application/json" } });
  return reply(await callHub(env, op, body));
}

// Cron: fetch the alerts feed and let the hub send what's new.
export async function pushCron(env) {
  if (!env.PUSH_HUB) return;
  const r = await fetch((env.ALERTS_URL || ALERTS_URL) + "?t=" + Math.floor(Date.now() / 300000), { cf: { cacheTtl: 60 } });
  if (!r.ok) return;
  let feed;
  try { feed = await r.json(); } catch { return; }
  const res = await callHub(env, "run", { alerts: Array.isArray(feed.alerts) ? feed.alerts : [] });
  console.log("push run", await res.text());
}
