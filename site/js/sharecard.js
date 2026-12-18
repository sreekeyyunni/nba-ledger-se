// Share cards: turn any trade or sim result into a 1200x630 image plus a link that reopens it.
//
// Load on a page with <script type="module" src="js/sharecard.js?v=YYYYMMDD"></script>. Page scripts stay
// classic scripts and call the global:
//
//   ShareCard.open(spec)      opens the share sheet (image preview, Share, Save image, Copy link, X, Reddit)
//   ShareCard.render(spec)    resolves to a PNG Blob of the card, for pages that only want the image
//
// spec = {
//   kind:     "TRADE VERDICT"             eyebrow above the headline
//   title:    "Wizards win the Embiid deal"  headline, two lines at most
//   teams:    ["WAS","PHI"]               team colors for the stripe (first team leads)
//   sides:    [{team, head:"GETS", items:["Joel Embiid"], value:"+$12.3M", good:true, grade:"A-"}]  1-3 columns
//   stats:    [{k:"Playoffs", v:"64%", sub:"+12 pts"}]                                             up to 5 tiles
//   lines:    ["1. Sent X for Y (+$4.0M)"]                                                         up to 6 rows
//   verdict:  "Legal under the CBA salary rules", verdictGood: true
//   note:     small print at the bottom
//   url:      the link that reopens this exact state (defaults to location.href)
//   text:     the post text (defaults to title + verdict)
//   filename: "trade-WAS-PHI" (no extension)
// }
//
// Link previews: GitHub Pages can't vary its tags by hash, so "Copy link", X and Reddit first ask the
// project's Worker (worker/share.js) for a short link: it keeps the card image and serves a tiny page
// with Open Graph and X card tags that sends people on to the real link. If the Worker can't be reached
// the plain link is used, which still reopens the state, just without the picture in the preview.
import { html, render, useState, useEffect } from "./vendor/preact-htm.js";

const WORKER = window.SHARE_WORKER || "https://nba-gm-proxy.sreekar-e.workers.dev";   // SHARE_WORKER: local testing only
const SITE = "sreekeyyunni.github.io/nba-ledger-se";
const W = 1200, H = 630;

// Same team colors as nav.js (primary, secondary); red-first teams lead with the second color there too.
const C = {ATL:"#E0A000",BOS:"#007A33",BRK:"#555555",CHO:"#00788C",CHI:"#555555",CLE:"#041E42",DAL:"#00538C",DEN:"#0E2240",DET:"#1D42BA",GSW:"#1D428A",HOU:"#7A8691",IND:"#002D62",LAC:"#1D428A",LAL:"#552583",MEM:"#5D76A9",MIA:"#E58A00",MIL:"#00471B",MIN:"#236192",NOP:"#0C2340",NYK:"#006BB6",OKC:"#007AC1",ORL:"#0077C0",PHI:"#006BB6",PHO:"#1D1160",POR:"#555555",SAC:"#5A2D81",SAS:"#555555",TOR:"#753BBD",UTA:"#002B5C",WAS:"#002B5C"};
const S = {ATL:"#C8102E",BOS:"#BA9653",BRK:"#000000",CHO:"#1D1160",CHI:"#CE1141",CLE:"#860038",DAL:"#B8C4CA",DEN:"#FEC524",DET:"#C8102E",GSW:"#FFC72C",HOU:"#CE1141",IND:"#FDBB30",LAC:"#C8102E",LAL:"#FDB927",MEM:"#12173F",MIA:"#98002E",MIL:"#EEE1C6",MIN:"#78BE20",NOP:"#C8102E",NYK:"#F58426",OKC:"#EF3B24",ORL:"#C4CED4",PHI:"#ED174C",PHO:"#E56020",POR:"#E03A3E",SAC:"#63727A",SAS:"#C4CED4",TOR:"#CE1141",UTA:"#F9A01B",WAS:"#E31837"};
const NAMES = {ATL:"Hawks",BOS:"Celtics",BRK:"Nets",CHO:"Hornets",CHI:"Bulls",CLE:"Cavaliers",DAL:"Mavericks",DEN:"Nuggets",DET:"Pistons",GSW:"Warriors",HOU:"Rockets",IND:"Pacers",LAC:"Clippers",LAL:"Lakers",MEM:"Grizzlies",MIA:"Heat",MIL:"Bucks",MIN:"Timberwolves",NOP:"Pelicans",NYK:"Knicks",OKC:"Thunder",ORL:"Magic",PHI:"76ers",PHO:"Suns",POR:"Trail Blazers",SAC:"Kings",SAS:"Spurs",TOR:"Raptors",UTA:"Jazz",WAS:"Wizards"};
// The card is always drawn in night colors so it reads the same in every feed.
const K = { bg:"#0D1015", surface:"#151A22", line:"#262D39", ink:"#F4F6F9", muted:"#9AA3B2", good:"#3DD68C", bad:"#FF9F43", blue:"#6E9BFF" };

const rgb = h => [1,3,5].map(i => parseInt(h.slice(i, i + 2), 16));
const lum = c => { c = c.map(v => { v /= 255; return v <= .03928 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); }); return .2126*c[0] + .7152*c[1] + .0722*c[2]; };
// Lighten a team color until it reads on the dark card (contrast 3+), like nav.js does for the accent.
function readable(hex, min = 3) {
  let c = rgb(hex); const bg = lum(rgb(K.surface));
  for (let k = 0; k < 24 && (Math.max(lum(c), bg) + .05) / (Math.min(lum(c), bg) + .05) < min; k++) c = c.map(v => v + (255 - v) * .08);
  return "#" + c.map(v => ("0" + Math.round(v).toString(16)).slice(-2)).join("");
}
const accent = t => readable(C[t] && lum(rgb(C[t])) < .02 && S[t] ? S[t] : (C[t] || "#1D428A"), 4.5);
const loadImg = src => new Promise(r => { const i = new Image(); i.onload = () => r(i); i.onerror = () => r(null); i.src = src; });

async function fonts() {
  if (!document.fonts || !document.fonts.load) return;
  try { await Promise.race([Promise.all(["400 20px Inter","600 20px Inter","800 20px Inter","900 20px Inter"].map(f => document.fonts.load(f))), new Promise(r => setTimeout(r, 1500))]); } catch (e) {}
}

// ---- Drawing ----------------------------------------------------------------
function wrap(g, txt, x, y, w, lh, max) {
  const words = String(txt || "").split(/\s+/), lines = []; let line = "";
  for (const wd of words) { const t = line ? line + " " + wd : wd; if (g.measureText(t).width > w && line) { lines.push(line); line = wd; } else line = t; }
  if (line) lines.push(line);
  if (lines.length > max) { lines.length = max; let l = lines[max - 1]; while (l && g.measureText(l + "…").width > w) l = l.slice(0, -1); lines[max - 1] = l.replace(/\s+$/, "") + "…"; }
  lines.forEach((l, i) => g.fillText(l, x, y + i * lh));
  return lines.length;
}
function fit(g, txt, w, size, weight = 800, min = 18) {
  let s = size; g.font = `${weight} ${s}px Inter,system-ui,sans-serif`;
  while (s > min && g.measureText(txt).width > w) { s -= 2; g.font = `${weight} ${s}px Inter,system-ui,sans-serif`; }
  return s;
}

export async function draw(spec) {
  await fonts();
  const c = document.createElement("canvas"); c.width = W; c.height = H;
  const g = c.getContext("2d"), F = (w, s) => g.font = `${w} ${s}px Inter,system-ui,-apple-system,sans-serif`;
  const teams = (spec.teams || (spec.sides || []).map(s => s.team)).filter(t => C[t]);
  const lead = teams[0], t1 = lead ? (["ATL","CHI","CLE","HOU","MIA","POR","TOR"].includes(lead) ? S[lead] : C[lead]) : "#1D428A", t2 = lead ? S[lead] : "#C8102E";

  g.fillStyle = K.bg; g.fillRect(0, 0, W, H);
  // Top bar like the site's: black, brand with the slash mark, two-color team stripe under it
  g.fillStyle = "#0A0B0E"; g.fillRect(0, 0, W, 64);
  g.fillStyle = t1; g.fillRect(0, 64, W * .72, 7); g.fillStyle = t2; g.fillRect(W * .72, 64, W * .28, 7);
  F(900, 26); g.fillStyle = "#fff"; g.textBaseline = "alphabetic";
  g.fillText("THE SECOND APRON", 48, 43);
  const bw = g.measureText("THE SECOND APRON").width;
  g.fillStyle = lead ? readable(S[lead], 3) : "#E03A3E"; F(900, 32); g.fillText("/", 48 + bw + 10, 45);
  F(600, 18); g.fillStyle = "#AEB6C4"; g.textAlign = "right"; g.fillText(SITE, W - 48, 41); g.textAlign = "left";

  // Eyebrow and headline
  let y = 118;
  F(700, 19); g.fillStyle = lead ? accent(lead) : K.blue; g.fillText(String(spec.kind || "THE SECOND APRON").toUpperCase(), 48, y);
  F(800, 44); g.fillStyle = K.ink;
  const hl = wrap(g, spec.title || "", 48, y + 50, W - 96, 52, 2);
  y += 50 + (hl - 1) * 52 + 30;

  const bottom = H - 104;               // body ends here; verdict + footer below
  const sides = (spec.sides || []).slice(0, 3), stats = (spec.stats || []).slice(0, 5), lines = (spec.lines || []).slice(0, 6);
  if (sides.length) {
    const gap = 20, n = sides.length, cw = (W - 96 - gap * (n - 1)) / n, ch = bottom - y;
    for (let i = 0; i < n; i++) {
      const s = sides[i], x = 48 + i * (cw + gap);
      g.fillStyle = K.surface; g.fillRect(x, y, cw, ch);
      g.fillStyle = C[s.team] ? (["ATL","CHI","CLE","HOU","MIA","POR","TOR"].includes(s.team) ? S[s.team] : C[s.team]) : K.line; g.fillRect(x, y, cw * .72, 5);
      g.fillStyle = S[s.team] || K.line; g.fillRect(x + cw * .72, y, cw * .28, 5);
      const img = s.team ? await loadImg(`img/badges/${s.team}.svg`) : null;
      let tx = x + 22; if (img) { g.drawImage(img, x + 20, y + 22, 46, 46); tx = x + 80; }
      const gr = s.grade ? String(s.grade) : "";
      F(800, 28); g.fillStyle = K.ink; fit(g, (s.name || NAMES[s.team] || s.team || "").toUpperCase(), cw - (tx - x) - (gr ? 86 : 22), 28, 800, 18);
      g.fillText((s.name || NAMES[s.team] || s.team || "").toUpperCase(), tx, y + 56);
      if (gr) { F(900, 44); g.fillStyle = /^[AB]/.test(gr) ? K.good : /^C/.test(gr) ? K.ink : K.bad; g.textAlign = "right"; g.fillText(gr, x + cw - 20, y + 62); g.textAlign = "left"; }
      F(700, 14); g.fillStyle = K.muted; g.fillText(String(s.head || "GETS").toUpperCase(), x + 22, y + 100);
      F(500, n === 3 ? 19 : 22); g.fillStyle = K.ink;
      const items = (s.items || []).length ? s.items : ["Nothing"];
      const room = Math.max(1, Math.floor((ch - 100 - 70) / (n === 3 ? 26 : 29)));
      wrap(g, items.join(", "), x + 22, y + 130, cw - 44, n === 3 ? 26 : 29, room);
      if (s.value != null && s.value !== "") {
        F(800, 30); g.fillStyle = s.good == null ? K.ink : s.good ? K.good : K.bad; g.fillText(String(s.value), x + 22, y + ch - 22);
        const vw = g.measureText(String(s.value)).width; F(500, 16); g.fillStyle = K.muted; g.fillText(s.valueLabel || "trade value", x + 32 + vw, y + ch - 24);
      }
    }
  } else if (stats.length) {
    const gap = 16, n = stats.length, cw = (W - 96 - gap * (n - 1)) / n, ch = Math.min(150, (bottom - y) - (lines.length ? 110 : 0));
    stats.forEach((s, i) => {
      const x = 48 + i * (cw + gap);
      g.fillStyle = K.surface; g.fillRect(x, y, cw, ch); g.fillStyle = lead ? accent(lead) : K.blue; g.fillRect(x, y, 4, ch);
      F(700, 14); g.fillStyle = K.muted; g.fillText(String(s.k).toUpperCase(), x + 20, y + 32);
      g.fillStyle = s.good == null ? K.ink : s.good ? K.good : K.bad; fit(g, String(s.v), cw - 36, 50, 800, 24); g.fillText(String(s.v), x + 20, y + 92);
      if (s.sub) { F(500, 16); g.fillStyle = K.muted; wrap(g, s.sub, x + 20, y + 122, cw - 36, 20, 1); }
    });
    y += ch + 22;
  }
  if (lines.length && !sides.length) {
    const lh = Math.min(38, (bottom - y) / lines.length);
    F(500, lh > 32 ? 22 : 19);
    lines.forEach((l, i) => { g.fillStyle = i % 2 ? K.bg : K.surface; g.fillRect(48, y + i * lh, W - 96, lh); g.fillStyle = K.ink; wrap(g, l, 64, y + i * lh + lh * .66, W - 128, lh, 1); });
  }

  // Verdict and footer
  if (spec.verdict) {
    // One line: shrink long verdicts before cutting them
    const vt = (spec.verdictGood == null ? "" : spec.verdictGood ? "✓ " : "✗ ") + spec.verdict;
    fit(g, vt, W - 96, 24, 700, 16); g.fillStyle = spec.verdictGood == null ? K.ink : spec.verdictGood ? K.good : K.bad;
    wrap(g, vt, 48, H - 66, W - 96, 28, 1);
  }
  g.fillStyle = K.line; g.fillRect(48, H - 46, W - 96, 1);
  F(400, 15); g.fillStyle = K.muted;
  const when = new Date().toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
  wrap(g, (spec.note ? spec.note + " · " : "") + when, 48, H - 20, W - 96 - 220, 18, 1);
  g.textAlign = "right"; F(600, 15); g.fillStyle = K.ink; g.fillText("Make your own at " + SITE.split("/")[0], W - 48, H - 20); g.textAlign = "left";
  return c;
}
const blob = (c, type = "image/png", q) => new Promise(r => c.toBlob(r, type, q));
export async function renderPNG(spec) { return blob(await draw(spec)); }

// ---- Short link with a preview (Worker) ------------------------------------
const links = new Map();   // url -> short link, so one card is uploaded once per visit
async function shortLink(spec, canvas) {
  const url = spec.url || location.href;
  if (links.has(url)) return links.get(url);
  if (!/^https:\/\//.test(url)) return url;   // local files and previews: nothing to point a crawler at
  try {
    // JPEG keeps the stored card small (the Worker refuses anything over 300 KB or not 1200x630)
    let q = .86, b = await blob(canvas, "image/jpeg", q);
    while (b && b.size > 290000 && q > .5) { q -= .12; b = await blob(canvas, "image/jpeg", q); }
    if (!b) return url;
    const img = await new Promise(r => { const fr = new FileReader(); fr.onload = () => r(String(fr.result).split(",")[1]); fr.readAsDataURL(b); });
    const ctl = new AbortController(), to = setTimeout(() => ctl.abort(), 12000);
    const res = await fetch(WORKER + "/s", { method: "POST", headers: { "Content-Type": "application/json" }, signal: ctl.signal,
      body: JSON.stringify({ img, url, title: String(spec.title || "").slice(0, 140), desc: String(spec.desc || spec.verdict || "").slice(0, 280) }) });
    clearTimeout(to);
    const j = await res.json().catch(() => ({}));
    if (res.ok && j.link) { links.set(url, j.link); return j.link; }
  } catch (e) {}
  return url;
}

// ---- Share sheet (Preact) ---------------------------------------------------
const CSS = `.sc-wrap{position:fixed;inset:0;z-index:1000;background:rgba(5,7,10,.72);display:flex;align-items:center;justify-content:center;padding:max(12px,env(safe-area-inset-top,0px)) 12px max(12px,env(safe-area-inset-bottom,0px))}
.sc{background:var(--bg,#fff);color:var(--ink,#0B0D12);border:1px solid var(--line,#ddd);width:min(760px,100%);max-height:100%;overflow:auto;padding:18px;box-shadow:0 20px 60px rgba(0,0,0,.45);font:15px/1.45 Inter,system-ui,-apple-system,sans-serif}
.sc h2{font:800 20px/1.2 Inter,system-ui,sans-serif;margin:0 0 4px}.sc .sc-sub{color:var(--muted,#666);font-size:13px;margin:0 0 12px}
.sc .sc-img{display:block;width:100%;aspect-ratio:1200/630;background:#0D1015;border:1px solid var(--line,#ddd)}
.sc .sc-row{display:flex;flex-wrap:wrap;gap:8px;margin-top:12px}
.sc .sc-btn{font:600 14px Inter,system-ui,sans-serif;border:1px solid var(--line,#ccc);background:var(--surface,#f5f6f8);color:var(--ink,#000);padding:9px 14px;border-radius:2px;cursor:pointer;text-decoration:none;display:inline-flex;align-items:center;gap:6px;min-height:40px}
.sc .sc-btn:hover{border-color:var(--muted,#888)}.sc .sc-btn.pri{background:var(--accent,var(--blue,#1D428A));border-color:var(--accent,var(--blue,#1D428A));color:#fff}
.sc .sc-btn:disabled{opacity:.5;cursor:wait}.sc .sc-x{float:right;background:none;border:0;color:var(--ink,#000);font:600 26px/1 Inter,system-ui,sans-serif;cursor:pointer;padding:0 4px}
.sc .sc-link{display:flex;gap:8px;margin-top:12px}.sc .sc-link input{flex:1;min-width:0;font:13px ui-monospace,Menlo,monospace;padding:8px;border:1px solid var(--line,#ccc);background:var(--surface,#f5f6f8);color:var(--ink,#000)}
.sc .sc-msg{min-height:20px;color:var(--muted,#666);font-size:13px;margin:8px 0 0}
@media (max-width:480px){.sc{padding:14px}.sc .sc-btn{flex:1 1 calc(50% - 8px);justify-content:center}}`;

function Sheet({ spec, close }) {
  const [img, setImg] = useState(null), [canvas, setCanvas] = useState(null), [busy, setBusy] = useState(""), [msg, setMsg] = useState(""), [link, setLink] = useState("");
  useEffect(() => { let url; draw(spec).then(async c => { setCanvas(c); const b = await blob(c); url = URL.createObjectURL(b); setImg({ url, b }); }); return () => url && URL.revokeObjectURL(url); }, []);
  useEffect(() => { const k = e => e.key === "Escape" && close(); addEventListener("keydown", k); return () => removeEventListener("keydown", k); }, []);
  const name = (spec.filename || "second-apron-card").replace(/[^\w-]+/g, "-") + ".png";
  const text = spec.text || [spec.title, spec.verdict].filter(Boolean).join(" · ");
  const getLink = async () => { if (link) return link; setBusy("link"); const l = await shortLink(spec, canvas); setLink(l); setBusy(""); return l; };
  const copy = async (t, ok) => { try { await navigator.clipboard.writeText(t); setMsg(ok); } catch (e) { setMsg("Copy didn't work here. Select the link above and copy it."); } };
  const file = img && typeof File === "function" ? new File([img.b], name, { type: "image/png" }) : null;
  const canFile = !!(file && navigator.canShare && navigator.canShare({ files: [file] }));
  const act = {
    async share() { const l = await getLink(); try { await navigator.share(canFile ? { files: [file], title: spec.title, text: text + "\n" + l } : { title: spec.title, text, url: l }); setMsg(""); } catch (e) { if (e && e.name !== "AbortError") setMsg("Sharing didn't open. Try Save image or Copy link."); } },
    save() { const a = document.createElement("a"); a.href = img.url; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setMsg("Image saved. If nothing downloaded, long-press or right-click the picture."); },
    async link() { const l = await getLink(); copy(l, l.includes("/s/") ? "Link copied. It shows this card when you post it." : "Link copied."); },
    async text() { const l = await getLink(); copy(text + "\n" + l, "Post text copied."); },
    async x() { const w = window.open("", "_blank"); const l = await getLink(); const u = "https://x.com/intent/post?text=" + encodeURIComponent(text) + "&url=" + encodeURIComponent(l); if (w) w.location = u; else location.href = u; },
    async reddit() { const w = window.open("", "_blank"); const l = await getLink(); const u = "https://www.reddit.com/submit?url=" + encodeURIComponent(l) + "&title=" + encodeURIComponent(String(spec.title || text).slice(0, 290)); if (w) w.location = u; else location.href = u; },
  };
  const B = (k, label, pri) => html`<button class=${"sc-btn" + (pri ? " pri" : "")} disabled=${!img || !!busy} onClick=${act[k]}>${label}</button>`;
  return html`<div class="sc-wrap" onClick=${e => e.target === e.currentTarget && close()}>
    <div class="sc" role="dialog" aria-modal="true" aria-labelledby="sc-h">
      <button class="sc-x" aria-label="Close" onClick=${close}>×</button>
      <h2 id="sc-h">Share this card</h2>
      <p class="sc-sub">The link reopens exactly this ${spec.what || "result"}, and shows the card when you post it on Reddit, X or in a group chat.</p>
      ${img ? html`<img class="sc-img" src=${img.url} alt=${(spec.title || "Share card") + ". " + (spec.verdict || "")} />` : html`<div class="sc-img" aria-busy="true"></div>`}
      <div class="sc-row">
        ${navigator.share ? B("share", "Share…", true) : null}
        ${B("save", "Save image", !navigator.share)}
        ${B("link", busy === "link" ? "Making link…" : "Copy link")}
        ${B("x", "Post on X")}
        ${B("reddit", "Post on Reddit")}
        ${B("text", "Copy post text")}
      </div>
      ${link ? html`<div class="sc-link"><input readonly value=${link} aria-label="Share link" onFocus=${e => e.target.select()} /></div>` : null}
      <p class="sc-msg" role="status">${msg}</p>
    </div></div>`;
}

let host = null, lastFocus = null;
function close() { if (!host) return; render(null, host); host.remove(); host = null; document.documentElement.style.overflow = ""; if (lastFocus && lastFocus.focus) lastFocus.focus(); }
export function open(spec) {
  if (!document.getElementById("sc-css")) { const s = document.createElement("style"); s.id = "sc-css"; s.textContent = CSS; document.head.appendChild(s); }
  close(); lastFocus = document.activeElement;
  host = document.createElement("div"); document.body.appendChild(host); document.documentElement.style.overflow = "hidden";
  render(html`<${Sheet} spec=${spec} close=${close} />`, host);
  setTimeout(() => { const b = host && host.querySelector(".sc-x"); if (b) b.focus(); }, 0);
}

// URL-safe base64 JSON, the same encoding the Trade lab's #sim= links use
export const enc = o => btoa(unescape(encodeURIComponent(JSON.stringify(o)))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
export const dec = s => JSON.parse(decodeURIComponent(escape(atob(String(s).replace(/-/g, "+").replace(/_/g, "/")))));

window.ShareCard = { open, render: renderPNG, draw, enc, dec, ready: true };
window.dispatchEvent(new Event("sharecard"));
