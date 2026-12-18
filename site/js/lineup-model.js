// Lineup lab model (Dec 2026): projects any five players as a unit. ES module, no build step.
//
//   Talent:    each player's blended OBPM / DBPM (data/player_impact.csv, this season shrunk toward last season).
//              BPM is points per 100 possessions above an average player, so five of them add up to a lineup.
//   Fit:       interaction terms BPM can't see, because it rates each player inside his own team's context:
//              spacing (how many real shooting threats), usage (too many or too few players who need the ball),
//              creation, rim protection, rebounding, size, and style pairings (pick-and-roll handler + roll man,
//              driver + spacing, post scorer + spacing). Each term is a modest, capped number of points per 100,
//              sized from public lineup research (spacing and usage effects), not fitted on lineup data we don't have.
//   Chemistry: pairwise style complementarity from the nine fit.js roles (StyleFit.profile scores).
//
//              Past +/-8 points, talent counts at 55% (diminishing returns when stars share the floor).
// Everything is in points per 100 possessions. Wins pace = 41 + 2.7 x net rating, as if this five played every minute.
// Usage: const M = await loadModel(); const r = M.project(["Name", ...]);
export const ROLE_NAMES = { creator: "Shot creation", shooter: "Shooting", rim: "Rim pressure", playmaker: "Playmaking",
  roller: "Rim running", rebounder: "Rebounding", rimprot: "Rim protection", post: "Post scoring", disruptor: "Disruption" };
export const TEAM_NAMES = { ATL: "Hawks", BOS: "Celtics", BRK: "Nets", CHO: "Hornets", CHI: "Bulls", CLE: "Cavaliers", DAL: "Mavericks",
  DEN: "Nuggets", DET: "Pistons", GSW: "Warriors", HOU: "Rockets", IND: "Pacers", LAC: "Clippers", LAL: "Lakers", MEM: "Grizzlies",
  MIA: "Heat", MIL: "Bucks", MIN: "Timberwolves", NOP: "Pelicans", NYK: "Knicks", OKC: "Thunder", ORL: "Magic", PHI: "76ers",
  PHO: "Suns", POR: "Trail Blazers", SAC: "Kings", SAS: "Spurs", TOR: "Raptors", UTA: "Jazz", WAS: "Wizards" };

const FIT_CAP = 9;          // total fit adjustment, points per 100, either way
const TALENT_SCALE = 0.85;  // five BPMs overstate a unit a little (shared credit); real top starting units run +8 to +15
const num = v => (v === "" || v == null || isNaN(+v) ? null : +v);
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const lerp = (pts, x) => { // piecewise-linear through [[x,y],...]
  if (x <= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i++) if (x <= pts[i][0]) {
    const [x0, y0] = pts[i - 1], [x1, y1] = pts[i]; return y0 + (y1 - y0) * (x - x0) / (x1 - x0);
  }
  return pts[pts.length - 1][1];
};
const posGroup = p => (/C/.test(p) ? "big" : /PF/.test(p) ? "forward" : /SF/.test(p) ? "wing" : "guard");

async function getCSV(name) {
  const r = await fetch("data/" + name + ".csv");
  if (!r.ok) throw new Error(name);
  return window.parseCSV(await r.text());
}
const safe = p => p.catch(e => { console.warn("Lineup lab: missing", e.message); return null; });

export async function loadModel() {
  const [impact, styles, tv, pos, lines, teamStyles, cv, SF] = await Promise.all([
    safe(getCSV("player_impact")), safe(getCSV("player_styles")), safe(getCSV("trade_values")), safe(getCSV("positions")),
    safe(getCSV("game_lines")), safe(getCSV("team_styles")), safe(getCSV("contract_value")),
    window.StyleFit ? window.StyleFit.ready.catch(() => null) : Promise.resolve(null)]);
  if (!tv && !impact) throw new Error("Couldn't load players");
  const P = {}, warn = [];
  if (!impact) warn.push("Player impact numbers didn't load, so every player counts as average and only fit is shown.");
  if (!styles || !SF) warn.push("Play styles didn't load, so fit and chemistry are left out.");
  const posOf = {}; (pos || []).forEach(r => { posOf[r.Player] = r.Pos; });
  (tv || impact).forEach(r => {
    P[r.Player] = { name: r.Player, team: r.Team, pos: posOf[r.Player] || "", o: 0, d: 0, mp: 0, usg: 0.19,
      salary: num(r.salary_2026_27_m) || 0, tv: num(r.trade_value_m) || 0, age: num(r.Age), projMP: 0 };
  });
  (impact || []).forEach(r => {
    const p = P[r.Player] || (P[r.Player] = { name: r.Player, team: r.Team, salary: 0, tv: 0, projMP: 0 });
    p.o = num(r.obpm_est) || 0; p.d = num(r.dbpm_est) || 0; p.mp = num(r.MP) || 0; p.prevMP = num(r.prev_MP) || 0;
    if (r.Pos) p.pos = r.Pos; const u = num(r.usg_pct); if (u != null) p.usg = u / 100;
  });
  (cv || []).forEach(r => { if (P[r.Player]) P[r.Player].projMP = num(r.proj_MP) || 0; });
  (styles || []).forEach(r => {
    const p = P[r.Player]; if (!p) return;
    const f = k => num(r[k]) || 0, c3 = f("corner3_fga_share"), a3 = f("atb3_fga_share");
    const pa = f("fga_pg") * (c3 + a3), made = f("fga_pg") * (c3 * f("corner3_fg_pct") + a3 * f("atb3_fg_pct"));
    // 3-point % shrunk toward 34% with ~60 attempts of weight, so a 3-for-5 big isn't a sniper
    const games = Math.max(f("mp") / 30, 1), att = pa * games, pct = (made * games + 0.34 * 60) / (att + 60);
    p.threePA = pa; p.threePct = pct;
    p.threat = clamp((pa - 0.8) / 3.5, 0, 1.15) * clamp((pct - 0.30) / 0.065, 0, 1.2);
    if (!(impactHas(impact, r.Player))) { const u = num(r.usg_pct); if (u != null) p.usg = u; }
    p.reb = f("reb_pct"); p.prbh = f("prbh_freq"); p.stl = f("stl_pct"); p.blk = f("blk_pct");
    p.drives = f("drives_pg");
  });
  if (SF) Object.values(P).forEach(p => { const pr = SF.profile(p.name); if (pr) { p.s = pr.scores; p.roles = pr.roles; } });
  Object.values(P).forEach(p => { if (!p.s) p.s = {}; if (p.threat == null) p.threat = /C/.test(p.pos) ? 0.1 : 0.5; p.group = posGroup(p.pos || "SF"); });

  // league averages for the ratings (team_styles), else a typical season
  let lgO = 114, lgD = 114;
  if (teamStyles) { const t = teamStyles.filter(r => r.Team); lgO = t.reduce((a, r) => a + (num(r.ortg) || 0), 0) / t.length || 114; lgD = lgO; }
  const rebRef = 5 * 0.092;

  // each team's latest starting five (game_lines starter flag), else its top five by projected minutes
  const starters = {};
  if (lines) {
    const last = {};
    lines.forEach(r => { if (r.starter === "1" && P[r.player]) { const t = P[r.player].team; if (!last[t] || r.date > last[t]) last[t] = r.date; } });
    lines.forEach(r => { const p = P[r.player]; if (r.starter === "1" && p && last[p.team] === r.date) (starters[p.team] = starters[p.team] || []).push(p.name); });
  }
  Object.keys(TEAM_NAMES).forEach(t => {
    let s = (starters[t] || []).filter(n => P[n] && P[n].team === t);
    if (s.length !== 5) s = roster(t).slice(0, 5);
    starters[t] = s;
  });

  function roster(team) {
    return Object.values(P).filter(p => p.team === team)
      .sort((a, b) => (b.projMP || b.mp) - (a.projMP || a.mp)).map(p => p.name);
  }

  function project(names) {
    const L = names.map(n => P[n]).filter(Boolean);
    const terms = [], add = (k, label, side, v, why) => { if (Math.abs(v) >= 0.05) terms.push({ k, label, side, v, why }); };
    let tO = L.reduce((a, p) => a + p.o, 0) * TALENT_SCALE, tD = L.reduce((a, p) => a + p.d, 0) * TALENT_SCALE;
    // stars share one ball: past +/-8 a unit's talent counts a bit over half (no real lineup sustains +25)
    const raw = tO + tD; if (Math.abs(raw) > 8) { const k = (Math.sign(raw) * (8 + (Math.abs(raw) - 8) * 0.55)) / raw; tO *= k; tD *= k; }
    const n = L.length, full = n === 5, hasStyle = !!SF && !!styles;
    const best = k => Math.max(...L.map(p => p.s[k] ?? -9), -9);
    const count = (k, t) => L.filter(p => (p.s[k] ?? -9) >= t).length;
    if (full && hasStyle) {
      // spacing: sum of shooting threats (0 to 5)
      const sp = L.reduce((a, p) => a + p.threat, 0);
      const spacers = L.filter(p => p.threat >= 0.6).map(p => p.name);
      add("spacing", "Spacing", "o", lerp([[0, -4.5], [1, -2.8], [2, -1.1], [3, 0], [4, 0.6], [5, 0.9]], sp),
        sp < 2.5 ? `Only ${spacers.length || "no"} real shooting threat${spacers.length === 1 ? "" : "s"}: defenders can sag into the paint`
          : sp >= 3.8 ? "Four or five shooters stretch the floor" : "Enough shooting to keep the paint open");
      // usage: diminishing returns when everyone needs the ball, and a hole when nobody does
      const U = L.reduce((a, p) => a + p.usg, 0);
      const uv = U > 1.1 ? -14 * (U - 1.1) : U < 0.9 ? -14 * (0.9 - U) : 0;
      add("usage", "Touches", "o", Math.max(uv, -5), U > 1.1 ? `Combined usage ${Math.round(U * 100)}%: one ball, too many players who need it`
        : `Combined usage ${Math.round(U * 100)}%: nobody here likes to take shots`);
      // creation and playmaking
      const cre = best("creator"), pm = best("playmaker");
      if (cre < 0.4 && pm < 0.4) add("creation", "Creation", "o", -2.2, "No one who creates a shot or runs the offense");
      else { if (cre < 0.3) add("creation", "Creation", "o", -1.0, "No one to get a shot late in the clock");
        if (pm < 0.3) add("playmaking", "Playmaking", "o", -0.8, "No real passer to find the open man"); }
      // driver + spacing
      if (best("rim") >= 1 && sp >= 3) add("drive", "Drive and kick", "o", 0.6, "A downhill driver with shooters around him");
      // pick-and-roll pair: a handler who runs it a lot plus a roll man or a big who pops
      const handler = L.filter(p => p.prbh >= 0.18 && p.usg >= 0.2).sort((a, b) => b.prbh - a.prbh)[0];
      const roll = handler && L.filter(p => p !== handler && ((p.s.roller ?? -9) >= 0.8 || (p.group === "big" && p.threat >= 0.6)))[0];
      if (handler && roll) add("pnr", "Pick and roll", "o", 0.8, `${short(handler.name)} and ${short(roll.name)} can run a real pick and roll`);
      // post scorer needs room
      if (best("post") >= 1) add("post", "Post-ups", "o", sp >= 3 ? 0.4 : sp < 2 ? -0.5 : 0, sp >= 3 ? "A post scorer with shooters to kick out to" : "A post scorer with no room to work");
      // rim protection
      const rp = best("rimprot");
      add("rimprot", "Rim protection", "d", rp < 0.2 ? -2.6 : rp < 0.7 ? -1.0 : rp >= 1.8 ? 0.6 : 0,
        rp < 0.2 ? "Nobody protects the rim" : rp < 0.7 ? "Only light rim protection" : "An anchor at the rim");
      // rebounding
      const reb = L.reduce((a, p) => a + (p.reb || 0), 0), rv = clamp(14 * (reb - rebRef), -2.4, 1.6);
      if (Math.abs(rv) >= 0.3) { add("rebO", "Offensive glass", "o", rv * 0.4, rv > 0 ? "Size wins second chances" : "Few second chances");
        add("rebD", "Defensive glass", "d", rv * 0.6, rv > 0 ? "Ends possessions with the rebound" : "Gives up second chances"); }
      // size and positions
      const g = { guard: 0, wing: 0, forward: 0, big: 0 }; L.forEach(p => g[p.group]++);
      if (g.big + g.forward === 0) add("size", "Size", "d", -1.2, "No forwards or bigs: gets bullied inside");
      else if (g.big === 0 && rp < 0.7) add("size", "Size", "d", -0.6, "No center on the floor");
      if (g.big >= 4) add("crowd", "Crowded paint", "o", -3, `${g.big} centers share the same space`);
      else if (g.big === 3) add("crowd", "Crowded paint", "o", sp < 3.5 ? -1.8 : -0.6, "Three bigs share the same space");
      else if (g.big >= 2 && sp < 2) add("crowd", "Crowded paint", "o", -0.6, "Two non-shooting bigs clog the lane");
      if (g.guard >= 4) add("small", "Small backcourt", "d", -1.0, "Four guards: wings and bigs will post them up");
      if (g.guard === 0 && pm < 1) add("handle", "Ball handling", "o", -0.6, "No guard to bring it up and break pressure");
      // perimeter disruption
      if (count("disruptor", 1) >= 2) add("disrupt", "Disruption", "d", 0.5, "Several ball hawks force turnovers");
    }
    let fO = terms.filter(t => t.side === "o").reduce((a, t) => a + t.v, 0), fD = terms.filter(t => t.side === "d").reduce((a, t) => a + t.v, 0);
    const tot = fO + fD; if (Math.abs(tot) > FIT_CAP) { const k = FIT_CAP / Math.abs(tot); fO *= k; fD *= k; terms.forEach(t => { t.v *= k; }); }
    const ortg = lgO + tO + fO, drtg = lgD - tD - fD, net = ortg - drtg;
    const pairs = full && hasStyle ? pairMatrix(L) : [];
    const chem = full && hasStyle ? clamp(Math.round(50 + 6 * (fO + fD) + 4 * avg(pairs.map(x => x.v))), 0, 100) : null;
    return { names: L.map(p => p.name), players: L, full, ortg, drtg, net, talentO: tO, talentD: tD, fitO: fO, fitD: fD,
      terms: terms.sort((a, b) => Math.abs(b.v) - Math.abs(a.v)), pairs, chem, coverage: coverage(L),
      wins: clamp(Math.round(41 + 2.7 * net), 5, 77), salary: L.reduce((a, p) => a + (p.salary || 0), 0),
      tv: L.reduce((a, p) => a + (p.tv || 0), 0), lgO };
  }

  // nine roles: best and second-best score in the five
  function coverage(L) {
    return Object.keys(ROLE_NAMES).map(k => {
      const v = L.map(p => ({ n: p.name, v: p.s[k] ?? -9 })).sort((a, b) => b.v - a.v);
      const top = v[0] ? v[0].v : -9, second = v[1] ? v[1].v : -9;
      const state = top < 0.2 ? "missing" : top < 0.8 ? "thin" : second >= 1.2 && ["creator", "post", "rimprot"].includes(k) ? "doubled" : "covered";
      return { k, name: ROLE_NAMES[k], top: Math.max(top, -2.5), who: v[0] && top >= 0.2 ? v[0].n : null, state };
    });
  }

  // how two players' styles complement each other, -3 to 3
  function pair(a, b) {
    const s = (p, k) => p.s[k] ?? 0, pos = x => Math.max(x, 0), why = [];
    let v = 0;
    const combo = (x, y, w, text) => { const c = Math.min(pos(x), 2) * Math.min(pos(y), 2) * w; if (c > 0.05) { v += c; why.push([c, text]); } };
    combo(s(a, "creator") + s(a, "playmaker") * 0.5, b.threat * 1.5, 0.5, "creator + shooter");
    combo(s(b, "creator") + s(b, "playmaker") * 0.5, a.threat * 1.5, 0.5, "creator + shooter");
    combo(a.prbh * 6, s(b, "roller"), 0.35, "pick-and-roll pair"); combo(b.prbh * 6, s(a, "roller"), 0.35, "pick-and-roll pair");
    combo(s(a, "playmaker"), s(b, "roller"), 0.25, "passer + cutter"); combo(s(b, "playmaker"), s(a, "roller"), 0.25, "passer + cutter");
    combo(s(a, "rimprot"), s(b, "disruptor"), 0.25, "rim protector behind a ball hawk"); combo(s(b, "rimprot"), s(a, "disruptor"), 0.25, "rim protector behind a ball hawk");
    combo(s(a, "rim"), b.threat * 1.5, 0.2, "driver + spacer"); combo(s(b, "rim"), a.threat * 1.5, 0.2, "driver + spacer");
    const clash = (c, text) => { if (c > 0.05) { v -= c; why.push([-c, text]); } };
    clash(Math.max(0, a.usg + b.usg - 0.5) * 8, "two players who need the ball");
    if (a.threat < 0.35 && b.threat < 0.35) clash(a.group === "big" && b.group === "big" ? 1.1 : 0.6, "neither spaces the floor");
    clash(Math.min(pos(s(a, "post")), pos(s(b, "post"))) * 0.6, "both want the post");
    why.sort((x, y) => Math.abs(y[0]) - Math.abs(x[0]));
    return { v: clamp(v, -3, 3), why: why.slice(0, 2).map(w => (w[0] > 0 ? "+ " : "− ") + w[1]) };
  }
  function pairMatrix(L) {
    const out = [];
    for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) out.push({ a: L[i].name, b: L[j].name, i, j, ...pair(L[i], L[j]) });
    return out;
  }

  // best player for an open spot (or to replace one), by projected net
  function suggest(names, slot, opt = {}) {
    const keep = names.filter((n, i) => n && i !== slot), base = keep.length === 4 && names[slot] ? project(names).net : null;
    const pool = Object.values(P).filter(p => !keep.includes(p.name) && p.name !== names[slot] && (p.mp >= 150 || p.prevMP >= 600) &&
      (!opt.team || p.team === opt.team) && (opt.maxSalary == null || p.salary <= opt.maxSalary));
    return pool.map(p => { const r = project([...keep, p.name]); return { name: p.name, net: r.net, fit: r.fitO + r.fitD, delta: base == null ? null : r.net - base }; })
      .sort((a, b) => b.net - a.net).slice(0, opt.limit || 6);
  }

  // best five from one roster (every combination of its top 13 by minutes)
  function bestFive(team) {
    const R = roster(team).filter(n => P[n].mp >= 100 || P[n].prevMP >= 600).slice(0, 13);
    let best = null; const k = 5, idx = [0, 1, 2, 3, 4];
    if (R.length < 5) return null;
    while (true) {
      const r = project(idx.map(i => R[i])); if (!best || r.net > best.net) best = r;
      let i = k - 1; while (i >= 0 && idx[i] === R.length - k + i) i--; if (i < 0) break;
      idx[i]++; for (let j = i + 1; j < k; j++) idx[j] = idx[j - 1] + 1;
    }
    return best;
  }

  // every team's starting five, projected, for the league ranking
  let league = null;
  function leagueStarters() {
    if (!league) league = Object.keys(TEAM_NAMES).map(t => ({ team: t, ...project(starters[t]) })).filter(r => r.full).sort((a, b) => b.net - a.net);
    return league;
  }
  function rank(net) { const L = leagueStarters(); return { rank: L.filter(r => r.net > net).length + 1, of: L.length }; }

  return { players: P, project, suggest, bestFive, leagueStarters, rank, roster, starters, warn, lgO, hasStyle: !!SF && !!styles };
}

function impactHas(impact, name) { if (!impact) return false; if (!impactHas.m) impactHas.m = new Set(impact.map(r => r.Player)); return impactHas.m.has(name); }
const avg = a => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);
export const short = n => { const p = n.split(" "); return p.length > 1 ? p.slice(1).join(" ").replace(/ (Jr\.|Sr\.|II|III|IV)$/, "") : n; };
export const label = net => net >= 10 ? "Title-level unit" : net >= 5 ? "Playoff-caliber unit" : net >= 1.5 ? "Above-average unit" : net > -1.5 ? "Average unit" : net > -5 ? "Below-average unit" : "Lottery unit";
