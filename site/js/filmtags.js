// Film tags for Style lab: plays tagged from official NBA highlight clips.
// Main source: data/film_tags.json, written by pipeline/film_tags.py (Codex, GPT-6.3 Astra, run by hand):
//   {updated, plays:[{clip_url, game_id, date, ts, off_team, def_team,
//     play_type: pnr_ball|pnr_roll|iso|post_up|spot_up|handoff|off_screen|cut|transition|putback,
//     coverage: drop|switch|hedge|blitz|zone|none, player, screener, shooter,
//     result: make|miss|foul|turnover, confidence}]}
// Until that file has plays, Film room's Gemini tags (data/film_room.json) are mapped into the same shape.
// Highlight clips over-show made shots, so film only nudges the stat fingerprint (see blend below).

export const PLAY_TYPES = ["pnr_ball", "pnr_roll", "iso", "post_up", "spot_up", "handoff", "off_screen", "cut", "transition", "putback"];
export const COVERAGES = ["drop", "switch", "hedge", "blitz", "zone", "none"];
export const RESULTS = ["make", "miss", "foul", "turnover"];
export const PLAY_NAMES = {
  pnr_ball: "Pick-and-roll ball handler", pnr_roll: "Pick-and-roll roll man", iso: "Isolation", post_up: "Post-up",
  spot_up: "Spot-up", handoff: "Handoff", off_screen: "Off a screen", cut: "Cut", transition: "Transition", putback: "Putback"
};
// Which Style lab role each play type shows on film. Playmaking, rim protection and disruption have no
// offensive play type, so they stay on the stat proxies.
export const ROLE_OF = {
  pnr_ball: "creator", iso: "creator", spot_up: "shooter", off_screen: "shooter", handoff: "shooter",
  transition: "rim", pnr_roll: "roller", cut: "roller", putback: "rebounder", post_up: "post"
};
export const FILM_ROLES = ["creator", "shooter", "rim", "roller", "rebounder", "post"];
const MIN_CONF = 0.6;

const FR_TYPE = { "P&R": "pnr_ball", "transition": "transition", "iso": "iso", "spot-up": "spot_up", "post": "post_up", "putback": "putback" };
function frResult(r) {
  r = String(r || "").toLowerCase();
  if (/turnover|steal|offensive foul|charge/.test(r)) return "turnover";
  if (/miss|block/.test(r)) return "miss";
  if (/foul|free throw/.test(r) && !/and-?one/.test(r)) return "foul";
  return "make";
}
const ytId = u => (String(u || "").match(/(?:v=|youtu\.be\/|embed\/)([\w-]{11})/) || [])[1] || null;

// One play, checked against the format; returns null if it can't be used.
export function cleanPlay(p) {
  if (!p || typeof p !== "object") return null;
  const off = String(p.off_team || "").toUpperCase(), type = p.play_type;
  if (!/^[A-Z]{3}$/.test(off) || !PLAY_TYPES.includes(type)) return null;
  const conf = p.confidence == null ? 1 : +p.confidence;
  if (!(conf >= MIN_CONF)) return null;
  const url = String(p.clip_url || "");
  return {
    clip_url: /^https:\/\//.test(url) ? url : "", video: ytId(url), game_id: String(p.game_id || ""), date: String(p.date || "").slice(0, 10),
    ts: Math.max(0, +p.ts || 0), off_team: off, def_team: String(p.def_team || "").toUpperCase(), play_type: type,
    coverage: COVERAGES.includes(p.coverage) ? p.coverage : null, player: p.player || p.shooter || "", screener: p.screener || null,
    shooter: p.shooter || null, result: RESULTS.includes(p.result) ? p.result : null, confidence: conf,
    note: p.note || "", game: p.game || "", source: p.source || "film_tags"
  };
}

// Film room plays (Gemini, film_room.json) in the film_tags shape.
export function fromFilmRoom(fr) {
  return ((fr && fr.plays) || []).map(p => {
    // Since Dec 18, 2026 film_room.py also asks Gemini for the film_tags fields (action, ts, coverage, screener,
    // shooter, outcome, def_team, confidence); older plays only have the coarse play type.
    const names = p.players_involved || [], t = PLAY_TYPES.includes(p.action) ? p.action : FR_TYPE[p.play_type];
    if (!t) return null;
    return cleanPlay({
      clip_url: p.video_url, game_id: ytId(p.video_url) || "", date: String(p.published || "").slice(0, 10), ts: p.ts || 0,
      off_team: p.team, def_team: p.def_team || "", play_type: t, coverage: p.coverage || null, player: names[0] || "",
      screener: p.screener || (t === "pnr_ball" ? names[1] || null : null), shooter: p.shooter || names[0] || null,
      result: RESULTS.includes(p.outcome) ? p.outcome : frResult(p.result), confidence: p.confidence == null ? 1 : p.confidence,
      note: p.why_it_worked_or_failed || "", game: p.game || "", source: "film_room"
    });
  }).filter(Boolean);
}

export function normalize(tags, filmRoom) {
  const own = ((tags && tags.plays) || []).map(cleanPlay).filter(Boolean);
  if (own.length) return { source: "film_tags", updated: tags.updated || "", plays: own };
  const fr = fromFilmRoom(filmRoom);
  return { source: fr.length ? "film_room" : "none", updated: (filmRoom && filmRoom.updated_at) || "", plays: fr };
}

export async function loadFilm(base = "data/") {
  const get = n => fetch(base + n, { cache: "no-cache" }).then(r => r.ok ? r.json() : null).catch(() => null);
  const tags = await get("film_tags.json");
  if (tags && tags.plays && tags.plays.length) { const n = normalize(tags, null); if (n.plays.length) return n; }
  return normalize(null, await get("film_room.json"));
}

// Per team: how many tagged plays and the share of each film role, compared with the league.
// share is smoothed toward the league share (K plays of prior), then put in league standard units.
export function filmProfile(plays, K = 12) {
  const by = {}, lg = {};
  let total = 0;
  FILM_ROLES.forEach(r => lg[r] = 0);
  plays.forEach(p => {
    const r = ROLE_OF[p.play_type]; if (!r) return;
    const t = by[p.off_team] || (by[p.off_team] = { n: 0, c: {} });
    t.n++; t.c[r] = (t.c[r] || 0) + 1; lg[r]++; total++;
  });
  const out = {};
  if (!total) return out;
  const lgShare = {}, sh = {};
  FILM_ROLES.forEach(r => lgShare[r] = lg[r] / total);
  Object.keys(by).forEach(t => { sh[t] = {}; FILM_ROLES.forEach(r => sh[t][r] = ((by[t].c[r] || 0) + K * lgShare[r]) / (by[t].n + K)); });
  const teams = Object.keys(sh);
  FILM_ROLES.forEach(r => {
    const v = teams.map(t => sh[t][r]), m = v.reduce((a, b) => a + b, 0) / v.length;
    const sd = Math.sqrt(v.reduce((a, b) => a + (b - m) * (b - m), 0) / v.length) || 1;
    teams.forEach(t => { (out[t] || (out[t] = { n: by[t].n, z: {}, count: by[t].c }))
      .z[r] = Math.max(-2.5, Math.min(2.5, (sh[t][r] - m) / sd)); });
  });
  return out;
}

// Weight on film for a team with n tagged plays: grows with n, never more than half.
export const filmWeight = (n, K = 40) => Math.min(0.5, n / (n + K));

// Stat fingerprint nudged by film where a team has tagged plays.
export function blend(fp, prof) {
  if (!prof) return { fp: { ...fp }, w: 0 };
  const w = filmWeight(prof.n), out = { ...fp };
  FILM_ROLES.forEach(r => { if (prof.z[r] != null && fp[r] != null) out[r] = (1 - w) * fp[r] + w * prof.z[r]; });
  return { fp: out, w };
}

// Clips for a team in a role (or for a player), newest first, one per clip+time.
export function clipsFor(plays, { team, role, player, limit = 3 } = {}) {
  const seen = new Set();
  return plays.filter(p => p.clip_url &&
    (!team || p.off_team === team) && (!role || ROLE_OF[p.play_type] === role) &&
    (!player || p.player === player || p.shooter === player || p.screener === player))
    .sort((a, b) => (b.date || "").localeCompare(a.date || "") || b.confidence - a.confidence)
    .filter(p => { const k = p.clip_url + "|" + p.ts + "|" + p.player; if (seen.has(k)) return false; seen.add(k); return true; })
    .slice(0, limit);
}

// Who leads a role on film for a team: [{name, n}]
export function filmLeaders(plays, team, role) {
  const c = {};
  plays.forEach(p => { if (p.off_team === team && ROLE_OF[p.play_type] === role && p.player) c[p.player] = (c[p.player] || 0) + 1; });
  return Object.keys(c).map(name => ({ name, n: c[name] })).sort((a, b) => b.n - a.n);
}

export function embedUrl(p) {
  return p.video ? "https://www.youtube-nocookie.com/embed/" + p.video + "?autoplay=1&rel=0" + (p.ts ? "&start=" + Math.floor(p.ts) : "") : null;
}
export function watchUrl(p) {
  if (!p.clip_url) return null;
  if (!p.ts) return p.clip_url;
  return p.clip_url + (p.clip_url.includes("?") ? "&" : "?") + "t=" + Math.floor(p.ts) + "s";
}
export const thumbUrl = p => p.video ? "https://i.ytimg.com/vi/" + p.video + "/mqdefault.jpg" : null;
