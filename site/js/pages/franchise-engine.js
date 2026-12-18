// Franchise mode engine: plays one team through several seasons of draft, re-signing, free agency and trades while
// the other 29 teams act on their own rules. Pure logic, no DOM: franchise.js draws it with Preact.
// Cap math (salary matching, apron status, tax bills, the Stepien rule) comes from the shared window.CBA (js/cba.js);
// this file only supplies each season's cap lines. All money in $M. A game is one plain object (saved to localStorage).
//
// Season index si: 0 = 2026-27 (in progress when a game starts), 1 = 2027-28, ... The offseason before season si holds
// the draft of year 2026+si. Contracts are {si: salary}. Player talent r is a WS/48-like number (league average ~0.09).
const CBA = () => globalThis.CBA;
export const SEASON = si => `${2026 + si}-${String(27 + si).padStart(2, "0")}`;
export const TEAMS = ["ATL","BOS","BRK","CHI","CHO","CLE","DAL","DEN","DET","GSW","HOU","IND","LAC","LAL","MEM","MIA","MIL","MIN","NOP","NYK","OKC","ORL","PHI","PHO","POR","SAC","SAS","TOR","UTA","WAS"];
export const EAST = new Set(["ATL","BOS","BRK","CHI","CHO","CLE","DET","IND","MIA","MIL","NYK","ORL","PHI","TOR","WAS"]);
const MINUTES = [34, 33, 32, 30, 28, 24, 20, 16, 12, 8, 3];       // a rotation's 240 minutes, best player first
const LOTTERY = [140, 140, 140, 125, 105, 90, 75, 60, 45, 30, 20, 15, 10, 5]; // 2019 odds for the top 4 picks, per 1000
const ROSTER_MAX = 15, ROSTER_MIN = 13, CAP_GROWTH = 0.07, LAST_PICK_YEAR = 2033;
const N = v => v === "" || v == null || isNaN(+v) ? 0 : +v;
const r1 = v => Math.round(v * 10) / 10;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const norm = s => String(s || "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

// ---------- random numbers (mulberry32; the state lives in the game so a saved game replays the same) ----------
function rand(G) {
  let a = (G.rng = (G.rng + 0x6D2B79F5) >>> 0), t = a;
  t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
function gauss(G) { let u = rand(G); while (u === 0) u = rand(G); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rand(G)); }
function cdf(x) { const z = Math.abs(x) / Math.SQRT2, t = 1 / (1 + 0.3275911 * z);
  const e = 1 - t * (0.254829592 + t * (-0.284496736 + t * (1.421413741 + t * (-1.453152027 + t * 1.061405429)))) * Math.exp(-z * z);
  return x >= 0 ? 0.5 * (1 + e) : 0.5 * (1 - e); }

// ---------- data ----------
// fetchText(name) -> text of data/<name> or "". Returns the league as it stands today.
export async function loadBase(fetchText) {
  const P = globalThis.parseCSV;
  const [simTxt, con, tv, cap, sheet, picks, pros, pos] = await Promise.all(
    ["sim_data.json", "contracts_clean.csv", "trade_values.csv", "team_cap.csv", "cap_sheet.csv", "draft_picks.csv", "prospects.csv", "positions.csv"].map(fetchText));
  let sim = null; try { sim = JSON.parse(simTxt); } catch (e) { sim = null; }
  if (!sim || !con) throw new Error("Couldn't load the league files.");
  return { sim, con: P(con), tv: P(tv), cap: P(cap), sheet: P(sheet), picks: P(picks), pros: P(pros), pos: P(pos) };
}

// ---------- ratings and money ----------
export const ovr = r => clamp(Math.round(42 + r * 230), 30, 99);
// Expected development of talent r over the coming year, by age next season
function ageCurve(age) {
  if (age <= 21) return 0.02; if (age === 22) return 0.016; if (age === 23) return 0.012; if (age === 24) return 0.008;
  if (age === 25) return 0.005; if (age === 26) return 0.002; if (age <= 28) return 0; if (age === 29) return -0.004;
  if (age === 30) return -0.008; if (age === 31) return -0.012; if (age === 32) return -0.016; if (age === 33) return -0.022; return -0.03;
}
export const lines = (G, si) => G.lines[Math.min(si, G.lines.length - 1)];
// What a player of talent r is worth for one season under season si's cap, before the max-contract limit.
// Fitted on this season's data: market value = 5.24 x win shares - 3.9 ($M at a $165M cap), r^2 = 0.71.
function worth(G, r, si) {
  const mpg = clamp(8 + 120 * r, 8, 36), ws = r * mpg * 70 / 48, L = lines(G, si);
  return Math.max(L.min, (5.24 * ws - 3.9) * L.cap / 164.961);
}
const maxPct = age => age >= 28 ? 0.35 : age >= 25 ? 0.30 : 0.25;
// Yearly asking price on a new deal starting in season si, and how many years he wants
export function asking(G, p, si) {
  const L = lines(G, si), w = worth(G, p.r + 0.5 * ageCurve(p.age + 1), si);
  const amt = clamp(w * 0.95, L.min, maxPct(p.age) * L.cap);
  const yrs = p.age <= 25 ? 4 : p.age <= 29 ? 4 : p.age <= 31 ? 3 : p.age <= 33 ? 2 : 1;
  return { amt: r1(amt), yrs: amt <= L.min * 1.01 ? Math.min(yrs, 2) : yrs };
}
// Contract for amt a year from si, 5% raises
function deal(amt, si, yrs) { const c = {}; for (let k = 0; k < yrs; k++) c[si + k] = r1(amt * Math.pow(1.05, k)); return c; }
// Rookie scale by slot (first year, then 5% raises): #1 ~7.7% of the cap, #14 ~2.9%, #30 ~2.2%; second round at the minimum
function rookieDeal(G, slot, si) {
  const L = lines(G, si);
  if (slot > 30) return { c: deal(L.min, si, 2), opt: {} };
  return { c: deal(L.cap * 0.077 * Math.pow(slot, -0.37), si, 4), opt: { [si + 2]: "TO", [si + 3]: "TO" } };
}

// ---------- building a new game ----------
export function newGame(B, user, years, seed) {
  const G = { v: 1, user, years: years || 5, rng: (seed >>> 0) || 1, si: 0, phase: "season", nextId: 1, players: {}, teams: {},
    picks: [], log: [], hist: [], lines: [], draft: null, fa: null, prospects: {}, ended: false };
  // Cap lines: 2026-27 and 2027-28 from the cap sheet, then +7% a year (CBA smoothing caps growth at 10%)
  const bySeason = {};
  for (const r of B.sheet) if (r.season && !bySeason[r.season]) bySeason[r.season] = { cap: N(r.cap), tax: N(r.tax_line), a1: N(r.apron1), a2: N(r.apron2) };
  let L = bySeason["2026-27"] || { cap: 164.961, tax: 200.428, a1: 209.015, a2: 221.686 };
  for (let si = 0; si <= G.years + 6; si++) {
    const s = bySeason[SEASON(si)];
    if (s && s.cap) L = s; else if (si > 0) L = { cap: L.cap * (1 + CAP_GROWTH), tax: L.tax * (1 + CAP_GROWTH), a1: L.a1 * (1 + CAP_GROWTH), a2: L.a2 * (1 + CAP_GROWTH) };
    const k = L.cap / 164.961;
    G.lines.push({ s: SEASON(si), cap: r1(L.cap), tax: r1(L.tax), apron1: r1(L.a1), apron2: r1(L.a2), min: r1(2.3 * k),
      ntmle: r1(15.0 * k), tmle: r1(5.7 * k), room: r1(9.1 * k) });
  }
  const stats = new Map(B.sim.players.map(x => [norm(x[0]), x]));
  const ages = new Map(B.tv.map(r => [norm(r.Player), r]));
  const posOf = new Map(B.pos.map(r => [norm(r.Player), r.Pos]));
  for (const t of TEAMS) {
    const s = B.sim.teams[t] || {};
    G.teams[t] = { w: N(s.w), l: N(s.l), dead: {}, hard: {}, tax: {}, mode: "middle", hist: [] };
  }
  for (const r of B.con) {
    if (!G.teams[r.Team]) continue;
    const k = norm(r.Player), st = stats.get(k), tv = ages.get(k);
    const c = {}; ["2026-27", "2027-28", "2028-29", "2029-30", "2030-31", "2031-32"].forEach((s, i) => { if (N(r[s]) > 0) c[i] = r1(N(r[s])); });
    if (c[0] == null) continue;
    const opt = {}; String(r.option_years || "").split(";").forEach(x => { const [s, o] = x.split(":"); const i = SEASON_INDEX(s); if (i >= 0 && o) opt[i] = o.trim(); });
    // Talent: this season's WS/48 pulled toward average for small minutes, blended with the role his coach gives him
    // (minutes a game), since WS/48 alone flatters low-minute bigs
    const ws48 = st ? N(st[2]) : 0.05, mpg = st ? N(st[3]) : 6, w = mpg / (mpg + 16);
    const age = tv && N(tv.Age) ? Math.round(N(tv.Age)) : 26, byWs = 0.085 + (ws48 - 0.085) * w, byRole = clamp((mpg - 8) / 120, 0, 0.24);
    addPlayer(G, { name: r.Player, team: r.Team, age, pos: posOf.get(k) || "", r: st ? 0.55 * byWs + 0.45 * byRole : 0.04,
      pot: age <= 24 ? gauss(G) * 0.005 : 0, c, opt, rookie: tv ? tv.rookie_scale === "True" : false });
  }
  // Draft picks 2027-2033 from draft_picks.csv (swap rights and slot protections kept), later years made on the fly
  for (const r of B.picks) {
    if (!G.teams[r.owner] || !G.teams[r.original_team]) continue;
    const m = /slots (\d+)-(\d+)/.exec(r.protection || "");
    G.picks.push({ id: r.pick_id, year: N(r.year), round: N(r.round), orig: r.original_team, owner: r.owner,
      lo: m ? +m[1] : 0, hi: m ? +m[2] : 0, swap: r.swap_with || "", owed: /-OWED$/.test(r.pick_id) });
  }
  // Scale ratings so this season's spread matches real NBA net ratings (about 4.5 points either way); kept fixed after
  const R0 = ratings(G), sd = Math.sqrt(TEAMS.reduce((s, t) => s + R0[t] * R0[t], 0) / TEAMS.length); G.k = sd > 0 ? 4.5 / sd : 1;
  G.prospectRows = B.pros.map(r => ({ rank: N(r.Rank), name: r.Name, pos: r.Pos, school: r.School, age: Math.round(N(r.Age)) || 19 }));
  refreshModes(G);
  log(G, `You took over the ${user} front office during the ${SEASON(0)} season.`, user);
  return G;
}
function SEASON_INDEX(s) { const m = /^(\d{4})-/.exec(s || ""); return m ? +m[1] - 2026 : -1; }
function addPlayer(G, p) { const id = "p" + (G.nextId++); G.players[id] = { id, opt: {}, pot: 0, rookie: false, ...p }; return G.players[id]; }
function log(G, text, team) { G.log.unshift({ si: G.si, phase: G.phase, text, team: team || "" }); if (G.log.length > 400) G.log.length = 400; }

// ---------- rosters, payroll, team strength ----------
export const roster = (G, t) => Object.values(G.players).filter(p => p.team === t).sort((a, b) => b.r - a.r);
export const salary = (p, si) => p.c[si] || 0;
export function payroll(G, t, si) { let s = G.teams[t].dead[si] || 0; for (const p of roster(G, t)) s += salary(p, si); return r1(s); }
// Payroll with empty roster spots filled at the minimum (what the team will really carry)
export function payrollFilled(G, t, si) { const n = roster(G, t).filter(p => salary(p, si) > 0).length; return r1(payroll(G, t, si) + Math.max(0, ROSTER_MIN - n) * lines(G, si).min); }
export function status(G, t, si) { return CBA().status(lines(G, si), payrollFilled(G, t, si)); }
// Team net rating for a season: minutes go to the best players first (MINUTES), the rest to replacement level
export function teamRating(G, t, hurt) {
  const ps = roster(G, t), mins = MINUTES.slice(); let ws = 0, used = 0;
  ps.forEach((p, i) => { if (i >= mins.length) return; const a = hurt ? (hurt[p.id] ?? 1) : 1; ws += p.r * mins[i] * a / 48; used += mins[i] * a; });
  ws += 0.03 * (240 - used) / 48;
  return (ws - 0.5) * 30.3 * 0.8;
}
// Ratings for all teams, centred so the league averages zero (as real net ratings do)
export function ratings(G, hurt) {
  const raw = {}; for (const t of TEAMS) raw[t] = teamRating(G, t, hurt);
  const m = TEAMS.reduce((s, t) => s + raw[t], 0) / TEAMS.length; for (const t of TEAMS) raw[t] = (raw[t] - m) * (G.k || 1);
  // Keep the league from spreading out much past real-world parity as rosters drift over the years
  const sd = Math.sqrt(TEAMS.reduce((s, t) => s + raw[t] * raw[t], 0) / TEAMS.length); if (sd > 5.5) for (const t of TEAMS) raw[t] *= 5.5 / sd;
  for (const t of TEAMS) raw[t] = clamp(raw[t], -12, 12);
  return raw;
}
export const projWins = rating => clamp(Math.round(41 + 2.7 * rating), 12, 70);
// Contend, rebuild or stay in the middle: top 10 projected teams push, bottom 10 sell and get younger
function refreshModes(G) {
  const R = ratings(G), order = TEAMS.slice().sort((a, b) => R[b] - R[a]);
  order.forEach((t, i) => { G.teams[t].mode = i < 10 ? "contend" : i >= 20 ? "rebuild" : "middle"; });
}

// ---------- asset values (how a team rates a player or pick in a trade, $M) ----------
function projR(p, k) { let r = p.r, a = p.age; for (let i = 0; i < k; i++) { a++; r += ageCurve(a) + (a <= 25 ? p.pot : 0); } return r; }
export function playerValue(G, p, mode, si) {
  si = si ?? G.si; let v = 0, k = 0;
  const yrs = Object.keys(p.c).map(Number).filter(x => x >= si);
  const last = yrs.length ? Math.max(...yrs) : si - 1;
  for (let s = si; s <= Math.max(last, si); s++, k++) {
    const sal = salary(p, s); if (!sal && s > last) break;
    const sur = worth(G, projR(p, k), s) - sal, wt = Math.pow(0.9, k) * (mode === "contend" ? (k === 0 ? 1.6 : 0.8) : mode === "rebuild" ? (k === 0 ? 0.6 : 1.1) : 1);
    v += sur * wt;
  }
  // Young players keep value past the deal (re-sign rights); old ones lose it faster for rebuilders
  if (p.age <= 25) v += Math.max(0, worth(G, projR(p, k + 1), si + k) - lines(G, si).min) * 0.5 * (mode === "rebuild" ? 1.3 : 1);
  if (mode === "rebuild" && p.age >= 30 && v > 0) v *= 0.4;
  if (mode === "contend" && p.age <= 22 && p.r < 0.08) v *= 0.8;
  return r1(v);
}
// Expected slot of a pick from the original team's current strength, pulled toward the middle for later years
export function pickSlot(G, pk) {
  const R = ratings(G), order = TEAMS.slice().sort((a, b) => R[a] - R[b]), rank = order.indexOf(pk.orig) + 1;
  const yrsOut = Math.max(0, pk.year - (2026 + G.si)), w = Math.pow(0.6, yrsOut);
  const s = w * rank + (1 - w) * 15.5; return pk.round === 2 ? 30 + s : s;
}
export function pickValue(G, pk, mode) {
  if (pk.swap) return 0.5;
  const s = pickSlot(G, pk), yrsOut = Math.max(0, pk.year - (2026 + G.si));
  const base = pk.round === 2 ? 1.5 : 28 * Math.exp(-(s - 1) / 9) + 3;
  return r1(base * Math.pow(0.93, yrsOut) * (mode === "rebuild" ? 1.4 : mode === "contend" ? 0.6 : 1));
}

// ---------- picks ----------
export const pickLabel = pk => `${pk.year} ${pk.round === 1 ? "1st" : "2nd"}${pk.orig !== pk.owner ? " (" + pk.orig + ")" : ""}${pk.lo ? ` slots ${pk.lo}-${pk.hi}` : ""}${pk.swap ? ` swap with ${pk.swap}` : ""}`;
export const teamPicks = (G, t) => G.picks.filter(pk => pk.owner === t && !pk.owed && pk.year >= 2026 + G.si).sort((a, b) => a.year - b.year || a.round - b.round);
function ensurePicks(G, year) {
  if (year <= LAST_PICK_YEAR || G.picks.some(pk => pk.year === year)) return;
  for (const t of TEAMS) for (const round of [1, 2]) G.picks.push({ id: `${year}-${t}-R${round}`, year, round, orig: t, owner: t, lo: 0, hi: 0, swap: "", owed: false });
}
// First-round draft years a team holds a pick in (for the Stepien rule)
function firstYears(G, t, moves) {
  const ys = new Set();
  for (const pk of G.picks) { if (pk.round !== 1 || pk.swap || pk.owed) continue; let o = pk.owner; if (moves && moves[pk.id]) o = moves[pk.id]; if (o === t) ys.add(pk.year); }
  return ys;
}

// ---------- the season ----------
// Plays the rest of the season (season 0 starts from today's records), then the play-in and playoffs.
export function playSeason(G) {
  if (G.phase !== "season") return;
  const si = G.si, hurt = {};
  for (const p of Object.values(G.players)) if (p.team) { const x = rand(G); hurt[p.id] = x < 0.06 ? 0.3 + 0.4 * rand(G) : x < 0.2 ? 0.8 : 1; }
  const R = ratings(G, hurt), rec = {}, left = {}, form = {};
  for (const t of TEAMS) { const T = G.teams[t]; rec[t] = { w: si === 0 ? T.w : 0, l: si === 0 ? T.l : 0, rating: r1(R[t]) }; left[t] = 82 - rec[t].w - rec[t].l; form[t] = R[t] + gauss(G) * 1.5; }
  // Games in rounds of random pairings until everyone has played 82, so wins and losses add up
  for (let round = 0; round < 120; round++) {
    const ts = TEAMS.filter(t => left[t] > 0).sort(() => rand(G) - 0.5); if (!ts.length) break;
    if (ts.length % 2) ts.push(TEAMS.filter(t => !ts.includes(t))[Math.floor(rand(G) * (TEAMS.length - ts.length))] || ts[0]);
    for (let i = 0; i + 1 < ts.length; i += 2) { const a = ts[i], b = ts[i + 1]; if (a === b) continue;
      const aw = rand(G) < cdf((form[a] - form[b]) / 11.5);
      rec[aw ? a : b].w++; rec[aw ? b : a].l++; left[a]--; left[b]--; }
  }
  // Seeds: top 6 per conference, play-in for 7-10 (7v8 winner is 7th; loser plays 9v10 winner for 8th)
  const series = (a, b, n) => { let wa = 0, wb = 0; const pa = cdf((R[a] - R[b]) / 11.5); while (wa < n && wb < n) rand(G) < pa ? wa++ : wb++; return wa === n ? a : b; };
  const seeds = {}, results = {};
  for (const conf of ["E", "W"]) {
    const ts = TEAMS.filter(t => (conf === "E") === EAST.has(t)).sort((a, b) => rec[b].w - rec[a].w || rand(G) - 0.5);
    ts.forEach((t, i) => { results[t] = i < 10 ? (i < 6 ? "Playoffs" : "Play-in") : "Lottery"; });
    const w78 = series(ts[6], ts[7], 1), l78 = w78 === ts[6] ? ts[7] : ts[6], w910 = series(ts[8], ts[9], 1), s8 = series(l78, w910, 1);
    seeds[conf] = ts.slice(0, 6).concat([w78, s8]);
    for (const t of [w78, s8]) results[t] = "Playoffs";
  }
  let finals = [];
  for (const conf of ["E", "W"]) {
    let round = seeds[conf], names = ["First round", "Conf. semis", "Conf. finals"];
    for (let k = 0; k < 3; k++) {
      const next = []; for (let i = 0; i < round.length / 2; i++) { const a = round[i], b = round[round.length - 1 - i], w = series(a, b, 4); results[a === w ? b : a] = names[k]; next.push(w); }
      round = k === 0 ? [next[0], next[3], next[1], next[2]].filter(Boolean) : next;
    }
    finals.push(round[0]);
  }
  const champ = series(finals[0], finals[1], 4); results[champ] = "Champion"; results[champ === finals[0] ? finals[1] : finals[0]] = "Finals";
  // Season awards: best player on a winning team, best player 22 or younger
  const live = Object.values(G.players).filter(p => p.team);
  const mvp = live.slice().sort((a, b) => (b.r * (1 + rec[b.team].w / 82)) - (a.r * (1 + rec[a.team].w / 82)))[0];
  const roy = live.filter(p => p.drafted === 2026 + si - 1 || (si === 0 && p.age <= 20)).sort((a, b) => b.r - a.r)[0];
  for (const t of TEAMS) {
    const T = G.teams[t], pay = payrollFilled(G, t, si), L = lines(G, si), taxpayer = pay > L.tax;
    const rep = [1, 2, 3, 4].filter(k => G.teams[t].tax[si - k]).length >= 3;
    const bill = taxpayer ? r1(CBA().taxBill(pay - L.tax, 5.685 * L.cap / 164.961, rep)) : 0;
    T.tax[si] = taxpayer; T.hist.push({ si, w: rec[t].w, l: rec[t].l, result: results[t], payroll: pay, taxBill: bill });
    T.w = rec[t].w; T.l = rec[t].l;
  }
  G.hist.push({ si, season: SEASON(si), champ, finals: finals.slice(), mvp: mvp ? mvp.name + " (" + mvp.team + ")" : "", roy: roy ? roy.name + " (" + roy.team + ")" : "",
    standings: Object.fromEntries(TEAMS.map(t => [t, rec[t]])) });
  log(G, `${SEASON(si)}: the ${champ} won the title. You went ${rec[G.user].w}-${rec[G.user].l} (${results[G.user]}).`, G.user);
  if (si + 1 >= G.years) { G.phase = "done"; G.ended = true; log(G, "Your run is over. See how it went in History.", G.user); return; }
  startOffseason(G);
}

// ---------- offseason: aging, retirements, options, lottery ----------
function startOffseason(G) {
  G.si += 1; const si = G.si, year = 2026 + si;
  ensurePicks(G, year + 7);
  for (const p of Object.values(G.players)) {
    if (!p.team && !p.fa) continue;
    p.age += 1; p.r = clamp(p.r + ageCurve(p.age) + (p.age <= 25 ? p.pot : 0) + gauss(G) * 0.012, -0.05, 0.3);
    if ((p.age >= 35 && p.r < 0.09 && rand(G) < 0.6) || p.age >= 39) { retire(G, p); continue; }
  }
  // Options for the season ahead: players opt out when they'd earn more; AI teams keep team options worth the money
  for (const p of Object.values(G.players)) {
    if (!p.team) continue; const o = p.opt[si];
    if (o === "PO" && asking(G, p, si).amt > salary(p, si) * 1.1) { delete p.c[si]; for (const k of Object.keys(p.c)) if (+k > si) delete p.c[k]; p.optedOut = true; log(G, `${p.name} (${p.team}) declined his player option.`, p.team); }
    if (o === "TO" && p.team !== G.user && worth(G, p.r, si) < salary(p, si) * 0.9) { cutContract(p, si); log(G, `${p.team} declined ${p.name}'s team option.`, p.team); }
    delete p.optedOut;
  }
  G.phase = "draft"; refreshModes(G); setupDraft(G);
}
function retire(G, p) { log(G, `${p.name} retired at ${p.age}.`, p.team || ""); p.retired = true; p.team = null; p.fa = null; p.c = {}; }
function cutContract(p, si) { for (const k of Object.keys(p.c)) if (+k >= si) delete p.c[k]; }

// ---------- draft ----------
function prospectClass(G, year) {
  const pool = [];
  if (year === 2027 && G.prospectRows.length) G.prospectRows.forEach(r => pool.push({ name: r.name, pos: r.pos, school: r.school, age: r.age, rank: r.rank }));
  const first = ["Jalen","Marcus","Darius","Tre","Malik","Isaiah","Caleb","Jaylen","Amari","Cam","Devin","Elijah","Kobe","Zion","Ty","Josiah","Ace","Dylan","Kai","Micah","Bryce","Noah","Jonah","Xavier","Quentin","Rasheed","Andre","Luca","Mateo","Nikola"];
  const last = ["Walker","Bennett","Hayes","Brooks","Carter","Ellis","Grant","Holloway","Jennings","Knox","Lawson","Mercer","Nash","Owens","Price","Reed","Sutton","Tate","Vance","Whitfield","Young","Abara","Diallo","Okafor","Petrov","Silva","Moreau","Lindqvist","Kovac","Mensah"];
  const schools = ["Duke","Kansas","Kentucky","UConn","Arizona","Baylor","Gonzaga","Houston","Michigan","UCLA","Overtime Elite","G League Ignite","Real Madrid","ASVEL","Mega Superbet","Auburn","Tennessee","Illinois"];
  const posL = ["PG","SG","SF","PF","C"];
  for (let i = pool.length; i < 60; i++) pool.push({ name: `${first[Math.floor(rand(G) * first.length)]} ${last[Math.floor(rand(G) * last.length)]}`,
    pos: posL[Math.floor(rand(G) * 5)], school: schools[Math.floor(rand(G) * schools.length)], age: 19 + Math.floor(rand(G) * 3), rank: i + 1, made: true });
  // True talent is hidden: rank is only the consensus. Rookies start below average and grow with their hidden potential.
  return pool.map(x => {
    const q = 1 - (x.rank - 1) / 60, id = "d" + year + "-" + x.rank;
    const r = 0.0 + 0.07 * q + gauss(G) * 0.02, pot = 0.003 + 0.012 * q + gauss(G) * 0.006;
    const scout = clamp(q * 100 + (r - 0.07 * q) * 150 + gauss(G) * 5, 0, 100); // the grade sees some of the hidden talent
    const grade = scout > 95 ? "A+" : scout > 89 ? "A" : scout > 82 ? "A-" : scout > 72 ? "B+" : scout > 60 ? "B" : scout > 46 ? "B-" : scout > 30 ? "C+" : "C";
    return { id, ...x, r, pot, grade, year };
  });
}
function setupDraft(G) {
  const si = G.si, year = 2026 + si, last = G.hist[G.hist.length - 1], st = last.standings;
  const worst = TEAMS.slice().sort((a, b) => st[a].w - st[b].w || rand(G) - 0.5);
  // Lottery: the 14 non-playoff teams by record (play-in losers included), four picks drawn
  const lot = worst.filter(t => !["Playoffs", "First round", "Conf. semis", "Conf. finals", "Finals", "Champion"].includes(G.teams[t].hist.at(-1).result)).slice(0, 14);
  while (lot.length < 14) lot.push(worst.find(t => !lot.includes(t)));
  const drawn = [];
  for (let k = 0; k < 4; k++) { let tot = 0; lot.forEach((t, i) => { if (!drawn.includes(t)) tot += LOTTERY[i]; }); let x = rand(G) * tot;
    for (let i = 0; i < lot.length; i++) { const t = lot[i]; if (drawn.includes(t)) continue; x -= LOTTERY[i]; if (x <= 0) { drawn.push(t); break; } } }
  const r1o = drawn.concat(lot.filter(t => !drawn.includes(t))).concat(worst.filter(t => !lot.includes(t)));
  const order = [];
  [r1o, worst].forEach((ts, ri) => ts.forEach((orig, i) => {
    const round = ri + 1, slot = ri * 30 + i + 1, owner = pickOwner(G, year, round, orig, slot, ri === 0 ? i + 1 : i + 1);
    order.push({ slot, round, orig, owner: owner.team, via: owner.team !== orig ? orig : "", note: owner.note });
  }));
  // Swap rights: the holder takes the better of its own pick and the swapped one
  for (const pk of G.picks.filter(p => p.year === year && p.swap && !p.owed)) {
    const a = order.find(o => o.round === pk.round && o.orig === pk.orig), b = order.find(o => o.round === pk.round && o.orig === pk.owner);
    if (a && b && a.owner === pk.orig && b.owner === pk.owner && a.slot < b.slot) { a.owner = pk.owner; b.owner = pk.orig; a.note = "swap"; b.note = "swap"; a.via = pk.orig; b.via = pk.owner; }
  }
  const cls = prospectClass(G, year); G.prospects = Object.fromEntries(cls.map(x => [x.id, x]));
  G.draft = { year, order, next: 0, lottery: drawn.map((t, i) => ({ t, slot: i + 1, from: lot.indexOf(t) + 1 })), picks: [] };
  log(G, `${year} lottery: ${drawn[0]} won the top pick${lot.indexOf(drawn[0]) > 2 ? " (jumped from " + (lot.indexOf(drawn[0]) + 1) + ")" : ""}.`, drawn[0]);
  for (const pk of G.picks) if (pk.year === year) pk.used = true;
}
function pickOwner(G, year, round, orig, slot, inRound) {
  const rows = G.picks.filter(p => p.year === year && p.round === round && p.orig === orig && !p.swap && !p.owed);
  const hit = rows.find(p => p.lo && inRound >= p.lo && inRound <= p.hi) || rows.find(p => !p.lo) || rows[0];
  return { team: hit ? hit.owner : orig, note: hit && hit.lo ? `slots ${hit.lo}-${hit.hi}` : "" };
}
export const draftBoard = G => Object.values(G.prospects).filter(x => !x.taken).sort((a, b) => a.rank - b.rank);
export const onClock = G => G.draft && G.draft.order[G.draft.next];
// AI teams pick the best consensus prospect with a little noise; rebuilders lean young, contenders lean ready
function aiPick(G, team) {
  const mode = G.teams[team].mode, board = draftBoard(G).slice(0, 8);
  return board.map(x => ({ x, s: -x.rank + gauss(G) * 2.5 + (mode === "rebuild" ? (20 - x.age) * 0.8 : 0) + (mode === "contend" ? x.r * 30 : 0) })).sort((a, b) => b.s - a.s)[0].x;
}
export function makePick(G, prospectId) {
  const o = onClock(G); if (!o) return;
  const x = prospectId ? G.prospects[prospectId] : aiPick(G, o.owner); if (!x || x.taken) return;
  x.taken = true; const rd = rookieDeal(G, o.slot, G.si);
  const full = roster(G, o.owner).length >= ROSTER_MAX && o.round === 2;
  if (!full) addPlayer(G, { name: x.name, team: o.owner, age: x.age, pos: x.pos, r: x.r, pot: x.pot, c: rd.c, opt: rd.opt, rookie: o.round === 1, drafted: G.draft.year, school: x.school, slot: o.slot });
  G.draft.picks.push({ slot: o.slot, team: o.owner, via: o.via, name: x.name, pos: x.pos, school: x.school, grade: x.grade, stashed: full });
  if (o.owner === G.user) log(G, `You drafted ${x.name} (${x.pos}, ${x.school}) at No. ${o.slot}${full ? ", stashed overseas: roster full" : ""}.`, G.user);
  else if (o.slot <= 5) log(G, `${o.owner} took ${x.name} at No. ${o.slot}.`, o.owner);
  G.draft.next++;
  if (G.draft.next >= G.draft.order.length) endDraft(G);
}
// Sim picks until the user is on the clock (or the draft ends)
export function simToUser(G) { while (G.phase === "draft" && onClock(G) && onClock(G).owner !== G.user) makePick(G); }
export function simDraft(G) { while (G.phase === "draft" && onClock(G)) makePick(G, onClock(G).owner === G.user ? autoPickId(G) : null); }
const autoPickId = G => draftBoard(G)[0].id;
function endDraft(G) { G.phase = "resign"; setupResign(G); }

// ---------- re-signing ----------
// Players whose deals ran out become free agents with an asking price; your own come with Bird rights (you can go over the cap)
function setupResign(G) {
  const si = G.si; G.fa = { day: 0, pool: [], offers: {} };
  for (const p of Object.values(G.players)) {
    if (!p.team || salary(p, si) > 0) continue;
    const a = asking(G, p, si); p.fa = { ask: a.amt, yrs: a.yrs, from: p.team, bird: true, interest: 1 };
    if (p.team !== G.user) aiResign(G, p);
  }
}
function aiResign(G, p) {
  const t = p.team, si = G.si, T = G.teams[t], L = lines(G, si), cost = p.fa.ask;
  const val = playerValue(G, { ...p, c: deal(cost, si, p.fa.yrs) }, T.mode, si);
  const after = payrollFilled(G, t, si) + cost, core = p.rookie || ovr(p.r) >= 72;
  // Stars and players coming off rookie deals (restricted free agents) are kept unless that breaks the 2nd apron
  const limit = core ? L.apron2 : T.mode === "contend" ? L.apron2 : T.mode === "middle" ? L.tax : L.tax - 10;
  const room = roster(G, t).filter(x => salary(x, si) > 0).length < ROSTER_MAX;
  if (room && val > -2 && after <= limit && !(T.hard[si] && after > L[T.hard[si]]) && (core || rand(G) < 0.75)) sign(G, p, t, cost, p.fa.yrs, "re-signed");
  else { p.team = null; G.fa.pool.push(p.id); }
}
function sign(G, p, t, amt, yrs, how) {
  const si = G.si; p.c = deal(amt, si, yrs); p.opt = {}; p.team = t; p.fa = null; p.rookie = false;
  if (G.fa) G.fa.pool = G.fa.pool.filter(id => id !== p.id);
  log(G, `${t} ${how} ${p.name}: ${yrs} yr, $${r1(amt * yrs * 1.1)}M.`, t);
}
export const myExpiring = G => Object.values(G.players).filter(p => p.team === G.user && p.fa);
export function resign(G, pid) {
  const p = G.players[pid]; if (!p || !p.fa || p.team !== G.user) return "Not yours to re-sign.";
  if (roster(G, G.user).filter(x => salary(x, G.si) > 0).length >= ROSTER_MAX) return "Roster is full (15).";
  const L = lines(G, G.si), hard = G.teams[G.user].hard[G.si];
  if (hard && payrollFilled(G, G.user, G.si) + p.fa.ask > L[hard]) return `You're hard-capped at the ${hard === "apron1" ? "1st" : "2nd"} apron this season.`;
  sign(G, p, G.user, p.fa.ask, p.fa.yrs, "re-signed"); return "";
}
export function letGo(G, pid) { const p = G.players[pid]; if (!p || !p.fa) return; p.team = null; G.fa.pool.push(p.id); log(G, `You let ${p.name} walk.`, G.user); }
// Team options you hold for the coming season
export const myOptions = G => roster(G, G.user).filter(p => p.opt[G.si] === "TO" && salary(p, G.si) > 0);
export function declineOption(G, pid) { const p = G.players[pid]; cutContract(p, G.si); p.team = null; const a = asking(G, p, G.si); p.fa = { ask: a.amt, yrs: a.yrs, from: G.user, bird: false };
  G.fa.pool.push(p.id); delete p.opt[G.si]; log(G, `You declined ${p.name}'s team option.`, G.user); }
export function keepOption(G, pid) { delete G.players[pid].opt[G.si]; }
export function startFA(G) {
  for (const p of myExpiring(G)) letGo(G, p.id);
  for (const p of myOptions(G)) keepOption(G, p.id);
  G.phase = "fa"; G.fa.day = 1; G.fa.offers = {}; G.teams[G.user].usedMLE = "";
  // Asking prices move with how many teams have money this summer
  log(G, `Free agency opened with ${G.fa.pool.length} players on the market.`, G.user);
}

// ---------- free agency ----------
export const faPool = G => (G.fa ? G.fa.pool : []).map(id => G.players[id]).filter(p => p && p.fa).sort((a, b) => b.r - a.r);
// What a team can offer a free agent right now: cap room, mid-level exceptions or the minimum
export function signingRoom(G, t) {
  const si = G.si, L = lines(G, si), T = G.teams[t], pay = payrollFilled(G, t, si), n = roster(G, t).filter(p => salary(p, si) > 0).length;
  const out = { space: r1(Math.max(0, L.cap - pay)), exceptions: [], full: n >= ROSTER_MAX, pay };
  if (out.space > L.min) out.exceptions.push({ key: "room", label: "Cap space", max: out.space, hard: "" });
  if (pay > L.cap - L.room && !T.usedMLE) {
    if (pay < L.apron1 - 1) out.exceptions.push({ key: "ntmle", label: "Non-taxpayer MLE", max: Math.min(L.ntmle, L.apron1 - pay), hard: "apron1" });
    else if (pay < L.apron2) out.exceptions.push({ key: "tmle", label: "Taxpayer MLE", max: L.tmle, hard: "apron2" });
  }
  if (out.space > 0 && out.space < L.room && !T.usedMLE) out.exceptions.push({ key: "rmle", label: "Room exception", max: L.room, hard: "" });
  out.exceptions.push({ key: "min", label: "Minimum", max: L.min, hard: "" });
  return out;
}
// A player takes the best offer by money, with up to 12% off for a contender. Returns a message.
export function offer(G, pid, amt, yrs) {
  const p = G.players[pid], t = G.user, si = G.si; if (!p || !p.fa) return "He already signed.";
  const room = signingRoom(G, t); if (room.full) return "Your roster is full (15). Waive or trade someone first.";
  const bird = p.fa.from === t && p.fa.bird, ex = bird ? { key: "bird", max: maxPct(p.age) * lines(G, si).cap, hard: "" } : room.exceptions.filter(e => amt <= e.max + 1e-6).sort((a, b) => a.max - b.max)[0];
  if (!ex) return `You can offer at most $${r1(Math.max(...room.exceptions.map(e => e.max)))}M a year (${room.exceptions.map(e => e.label + " $" + r1(e.max) + "M").join(", ")}).`;
  const hard = G.teams[t].hard[si] || ex.hard; if (hard && payrollFilled(G, t, si) + amt > lines(G, si)[hard]) return `That would put you over the ${hard === "apron1" ? "1st" : "2nd"} apron, where you're hard-capped.`;
  const R = ratings(G), rank = TEAMS.slice().sort((a, b) => R[b] - R[a]).indexOf(t), disc = rank < 6 ? 0.12 : rank < 12 ? 0.06 : 0;
  const need = p.fa.ask * (1 - disc) * (yrs < p.fa.yrs ? 1.05 : 1);
  if (amt + 1e-6 < need) return `${p.name} wants about $${r1(need)}M a year${disc ? " (that already counts a contender discount)" : ""}.`;
  sign(G, p, t, amt, yrs, "signed");
  if (ex.key === "ntmle" || ex.key === "tmle" || ex.key === "rmle") { G.teams[t].usedMLE = ex.key; if (ex.hard) G.teams[t].hard[si] = ex.hard; }
  return "";
}
// One day of free agency: every AI team with money and roster room signs its best target
export function faDay(G) {
  if (G.phase !== "fa") return;
  const order = TEAMS.filter(t => t !== G.user).sort(() => rand(G) - 0.5);
  for (const t of order) {
    const T = G.teams[t], room = signingRoom(G, t); if (room.full) continue;
    const top = room.exceptions.filter(e => e.key !== "min").sort((a, b) => b.max - a.max)[0];
    const cands = faPool(G).filter(p => T.mode !== "rebuild" || p.age <= 27 || p.fa.ask <= lines(G, G.si).min * 1.2);
    for (const p of cands) {
      const fits = top && p.fa.ask <= top.max ? top : (p.fa.ask <= lines(G, G.si).min * 1.01 ? room.exceptions.find(e => e.key === "min") : null); if (!fits) continue;
      const v = playerValue(G, { ...p, c: deal(p.fa.ask, G.si, p.fa.yrs) }, T.mode, G.si);
      if (v < (fits.key === "min" ? -1 : 1)) continue;
      if ((T.hard[G.si] || fits.hard) && room.pay + p.fa.ask > lines(G, G.si)[T.hard[G.si] || fits.hard]) continue;
      sign(G, p, t, p.fa.ask, p.fa.yrs, "signed");
      if (["ntmle", "tmle", "rmle"].includes(fits.key)) { T.usedMLE = fits.key; if (fits.hard) T.hard[G.si] = fits.hard; }
      break;
    }
  }
  // Unsigned players lower their price a little each day
  for (const p of faPool(G)) p.fa.ask = r1(Math.max(lines(G, G.si).min, p.fa.ask * 0.9));
  G.fa.day++;
}
// End of free agency: AI teams fill to 13 with minimum deals; everyone left unsigned waits (or retires if old)
export function endFA(G) {
  for (let d = G.fa.day; d <= 4; d++) faDay(G);
  const L = lines(G, G.si);
  for (const t of TEAMS) {
    if (t === G.user) continue;
    while (roster(G, t).filter(p => salary(p, G.si) > 0).length < ROSTER_MIN) { const p = faPool(G).find(x => x.fa.ask <= L.min * 1.3); if (!p) break; sign(G, p, t, L.min, 1, "signed"); }
  }
  // Good players nobody could fit take one-year deals: back with their old team on Bird rights, else wherever there's a spot
  for (const p of faPool(G)) {
    if (p.fa.ask <= L.min * 1.3) continue;
    const back = p.fa.from && p.fa.from !== G.user && roster(G, p.fa.from).filter(x => salary(x, G.si) > 0).length < ROSTER_MAX ? p.fa.from : null;
    const spot = back || TEAMS.filter(t => t !== G.user && roster(G, t).filter(x => salary(x, G.si) > 0).length < ROSTER_MAX)
      .sort((a, b) => signingRoom(G, b).space - signingRoom(G, a).space)[0];
    if (!spot) continue;
    const amt = back ? p.fa.ask : Math.max(L.min, Math.min(p.fa.ask, signingRoom(G, spot).space));
    sign(G, p, spot, amt, 1, back ? "re-signed" : "signed");
  }
  for (const p of faPool(G)) if (p.age >= 33) retire(G, p);
  G.phase = "trade"; refreshModes(G); aiTrades(G);
}
// Fill your own open spots with minimum players before the season starts
export function fillRoster(G) {
  const L = lines(G, G.si);
  while (roster(G, G.user).filter(p => salary(p, G.si) > 0).length < ROSTER_MIN) { const p = faPool(G).find(x => x.fa.ask <= L.min * 1.3); if (!p) break; sign(G, p, G.user, L.min, 1, "signed"); }
}
export function startSeason(G) {
  fillRoster(G);
  for (const p of faPool(G)) { p.fa = null; p.team = null; }
  for (const t of TEAMS) { G.teams[t].usedMLE = ""; }
  G.phase = "season"; refreshModes(G);
  log(G, `${SEASON(G.si)} tips off. You're projected for ${projWins(ratings(G)[G.user])} wins.`, G.user);
}
// Waive: the rest of his deal stays on your books as dead money
export function waive(G, pid) {
  const p = G.players[pid]; if (!p || p.team !== G.user) return;
  for (const [k, v] of Object.entries(p.c)) if (+k >= G.si) G.teams[G.user].dead[k] = r1((G.teams[G.user].dead[k] || 0) + v);
  cutContract(p, G.si); p.team = null; const a = asking(G, p, G.si); p.fa = { ask: Math.min(a.amt, lines(G, G.si).min), yrs: 1, from: "", bird: false };
  if (G.fa) G.fa.pool.push(p.id); log(G, `You waived ${p.name}. His salary stays on your books.`, G.user);
}

// ---------- trades ----------
// side = {players: [ids], picks: [ids]}; you send `give` to team `other` for `get`.
// Checks roster sizes, salary matching for both teams with this season's cap lines, the Stepien rule, then asks the AI.
export function evaluateTrade(G, other, give, get) {
  const si = G.si, L = lines(G, si), me = G.user, out = { ok: false, problems: [], sides: [], accept: false, gain: 0, need: 0 };
  const P = ids => ids.map(id => G.players[id]).filter(Boolean), K = ids => ids.map(id => G.picks.find(p => p.id === id)).filter(Boolean);
  const sides = [[me, P(give.players), P(get.players), K(give.picks), K(get.picks)], [other, P(get.players), P(give.players), K(get.picks), K(give.picks)]];
  if (!give.players.length && !give.picks.length && !get.players.length && !get.picks.length) { out.problems.push("Add something to each side."); return out; }
  const moves = {}; for (const pk of K(give.picks)) moves[pk.id] = other; for (const pk of K(get.picks)) moves[pk.id] = me;
  for (const [t, outs, ins, pOut, pIn] of sides) {
    const pay = payrollFilled(G, t, si), O = outs.map(p => salary(p, si)), I = ins.reduce((s, p) => s + salary(p, si), 0);
    const m = CBA().match(L, pay, O, I), n = roster(G, t).length - outs.length + ins.length;
    const hard = G.teams[t].hard[si], post = pay - O.reduce((s, v) => s + v, 0) + I;
    const step = CBA().stepien(firstYears(G, t), firstYears(G, t, moves), 2026 + si, LAST_PICK_YEAR);
    const side = { team: t, sends: outs.map(p => p.name).concat(pOut.map(pickLabel)), gets: ins.map(p => p.name).concat(pIn.map(pickLabel)),
      salaryOut: r1(O.reduce((s, v) => s + v, 0)), salaryIn: r1(I), payrollBefore: r1(pay), payrollAfter: r1(post), statusAfter: CBA().status(L, post), match: m };
    out.sides.push(side);
    const who = t === me ? "You" : t;
    if (!m.ok) out.problems.push(`${who}: ${m.how}`);
    if (hard && post > L[hard] && I > 0) out.problems.push(`${who}: hard-capped at the ${hard === "apron1" ? "1st" : "2nd"} apron this season.`);
    if (m.ok && m.hard && post > (m.exception === "expanded" ? L.apron1 : L.apron2)) out.problems.push(`${who}: ${m.hard}`);
    if (n > ROSTER_MAX && ins.length > outs.length) out.problems.push(`${who}: roster would be ${n} (max ${ROSTER_MAX}).`);
    if (step) out.problems.push(`${who}: ${step}`);
  }
  // The other team's view: value in minus value out, by its own mode; it wants to win the deal by a little
  const mode = G.teams[other].mode, vIn = P(give.players).reduce((s, p) => s + playerValue(G, p, mode), 0) + K(give.picks).reduce((s, k) => s + pickValue(G, k, mode), 0);
  const vOut = P(get.players).reduce((s, p) => s + playerValue(G, p, mode), 0) + K(get.picks).reduce((s, k) => s + pickValue(G, k, mode), 0);
  out.gain = r1(vIn - vOut); const want = 2 + 0.08 * Math.max(0, vOut); out.need = r1(Math.max(0, want - out.gain));
  out.accept = out.need <= 0; out.ok = !out.problems.length; out.mode = mode;
  out.myView = r1(P(get.players).reduce((s, p) => s + playerValue(G, p, "middle"), 0) + K(get.picks).reduce((s, k) => s + pickValue(G, k, "middle"), 0)
    - P(give.players).reduce((s, p) => s + playerValue(G, p, "middle"), 0) - K(give.picks).reduce((s, k) => s + pickValue(G, k, "middle"), 0));
  return out;
}
// Haggle: the smallest add from your side (a pick or a player) that gets the other team to yes, re-checked for legality
export function counter(G, other, give, get) {
  const ev = evaluateTrade(G, other, give, get); if (ev.accept) return null;
  const mode = G.teams[other].mode, opts = [];
  for (const pk of teamPicks(G, G.user)) if (!give.picks.includes(pk.id)) opts.push({ give: { players: give.players, picks: give.picks.concat(pk.id) }, label: pickLabel(pk), v: pickValue(G, pk, mode) });
  for (const p of roster(G, G.user)) if (!give.players.includes(p.id)) opts.push({ give: { players: give.players.concat(p.id), picks: give.picks }, label: p.name, v: playerValue(G, p, mode) });
  const good = opts.filter(o => o.v >= ev.need).sort((a, b) => a.v - b.v);
  for (const o of good.slice(0, 12)) { const e = evaluateTrade(G, other, o.give, get); if (e.accept && e.ok) return { ...o, ev: e }; }
  return { none: true };
}
export function executeTrade(G, other, give, get, quiet) {
  const ev = evaluateTrade(G, other, give, get); if (!quiet && (!ev.ok || !ev.accept)) return ev;
  doTrade(G, G.user, other, give, get, ev); return ev;
}
function doTrade(G, a, b, give, get, ev) {
  const si = G.si, L = lines(G, si);
  for (const id of give.players) G.players[id].team = b; for (const id of get.players) G.players[id].team = a;
  for (const id of give.picks) G.picks.find(p => p.id === id).owner = b; for (const id of get.picks) G.picks.find(p => p.id === id).owner = a;
  for (const s of ev.sides) { const m = s.match; if (m && m.exception === "aggregated") G.teams[s.team].hard[si] = "apron2"; if (m && m.exception === "expanded") G.teams[s.team].hard[si] = G.teams[s.team].hard[si] || "apron1"; }
  log(G, `Trade: ${a} sends ${ev.sides[0].sends.join(", ") || "nothing"} to ${b} for ${ev.sides[0].gets.join(", ") || "nothing"}.`, a === G.user || b === G.user ? G.user : a);
}
// AI teams trade with each other: a rebuilder sells a veteran to a contender for younger players or picks, when both gain
function aiTrades(G) {
  const si = G.si, sellers = TEAMS.filter(t => t !== G.user && G.teams[t].mode === "rebuild"), buyers = TEAMS.filter(t => t !== G.user && G.teams[t].mode === "contend");
  let made = 0;
  for (const s of sellers.sort(() => rand(G) - 0.5)) {
    if (made >= 3) break;
    const vet = roster(G, s).find(p => p.age >= 28 && p.r > 0.1 && salary(p, si) > 0); if (!vet) continue;
    for (const b of buyers.sort(() => rand(G) - 0.5)) {
      const pool = roster(G, b).filter(p => p.r < vet.r && salary(p, si) > 0).sort((x, y) => salary(y, si) - salary(x, si)).slice(0, 4);
      const back = []; let sal = 0; for (const p of pool) { if (sal >= salary(vet, si) * 0.8) break; back.push(p.id); sal += salary(p, si); }
      const pk = teamPicks(G, b).find(p => p.round === 1 && !p.swap && !p.lo);
      const giveB = { players: back, picks: pk ? [pk.id] : [] }, giveS = { players: [vet.id], picks: [] };
      const user = G.user; G.user = b; const ev = evaluateTrade(G, s, giveB, giveS); G.user = user;
      const bView = playerValue(G, vet, "contend") - back.reduce((x, id) => x + playerValue(G, G.players[id], "contend"), 0) - (pk ? pickValue(G, pk, "contend") : 0);
      if (ev.ok && ev.accept && bView > 0) { doTrade(G, b, s, giveB, giveS, ev); made++; break; }
    }
  }
}

// ---------- summaries ----------
export function capTable(G, t, n) {
  const out = []; for (let si = G.si; si < G.si + (n || 4); si++) { const L = lines(G, si), pay = payroll(G, t, si);
    out.push({ s: SEASON(si), pay, dead: G.teams[t].dead[si] || 0, L, status: CBA().status(L, pay), n: roster(G, t).filter(p => salary(p, si) > 0).length }); }
  return out;
}
export function score(G) {
  const h = G.teams[G.user].hist, pts = { Champion: 40, Finals: 25, "Conf. finals": 15, "Conf. semis": 8, "First round": 4, "Play-in": 1, Lottery: 0, Playoffs: 4 };
  const wins = h.reduce((s, x) => s + x.w, 0), games = h.reduce((s, x) => s + x.w + x.l, 0), tax = h.reduce((s, x) => s + x.taxBill, 0);
  const titles = h.filter(x => x.result === "Champion").length, total = Math.round(h.reduce((s, x) => s + (pts[x.result] || 0), 0) + (games ? (wins / games - 0.5) * 60 : 0) - tax / 20);
  const grade = total >= 90 ? "A+" : total >= 60 ? "A" : total >= 40 ? "B+" : total >= 25 ? "B" : total >= 12 ? "C+" : total >= 0 ? "C" : total >= -15 ? "D" : "F";
  return { wins, games, tax: r1(tax), titles, total, grade };
}
export const PHASES = [["season", "Season"], ["draft", "Draft"], ["resign", "Re-sign"], ["fa", "Free agency"], ["trade", "Trades"]];
