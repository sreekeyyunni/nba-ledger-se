// Style lab math, no DOM: fingerprints (stats nudged by film), the winning formula, what-ifs, swaps.
// Used by js/pages/stylelab.js; tested in tests/stylelab.test.mjs.
import { filmProfile, blend } from "../filmtags.js?v=20261218b";

export const avg = a => a.reduce((s, x) => s + x, 0) / (a.length || 1);
export const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
export function pear(x, y) {
  const mx = avg(x), my = avg(y); let a = 0, b = 0, c = 0;
  for (let i = 0; i < x.length; i++) { a += (x[i] - mx) * (y[i] - my); b += (x[i] - mx) ** 2; c += (y[i] - my) ** 2; }
  return a / Math.sqrt(b * c || 1);
}
export function solve(A, b) {
  const n = b.length, M = A.map((r, i) => r.concat([b[i]]));
  for (let c = 0; c < n; c++) {
    let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = 0; r < n; r++) if (r !== c) { const f = M[r][c] / M[c][c]; for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k]; }
  }
  return M.map((r, i) => r[n] / r[i]);
}
// Ridge regression of y on standardized columns; returns per-unit slopes, intercept and R².
export function ridge(rows, y, keys, lam) {
  const n = rows.length, mu = {}, sd = {}, beta = {};
  keys.forEach(k => { const v = rows.map(r => r[k]), m = avg(v); mu[k] = m; sd[k] = Math.sqrt(avg(v.map(x => (x - m) ** 2))) || 1; });
  const b0 = avg(y), X = rows.map(r => keys.map(k => (r[k] - mu[k]) / sd[k]));
  const A = keys.map((_, i) => keys.map((_, j) => { let s = 0; for (let r = 0; r < n; r++) s += X[r][i] * X[r][j]; return s + (i === j ? lam : 0); }));
  const bv = keys.map((_, i) => { let s = 0; for (let r = 0; r < n; r++) s += X[r][i] * (y[r] - b0); return s; });
  const w = solve(A, bv); keys.forEach((k, i) => beta[k] = w[i] / sd[k]);
  let ss = 0, st = 0;
  rows.forEach((_, r) => { let p = b0; keys.forEach((k, i) => p += w[i] * X[r][i]); ss += (y[r] - p) ** 2; st += (y[r] - b0) ** 2; });
  return { beta, mu, sd, b0, R2: 1 - ss / (st || 1) };
}

const NO_TEAM_D = { noTeamDefense: true };

// SF = window.StyleFit (ready). TV: {player:{tv,sal,team}}, REC: {team:{w,l}}, SUM: {team: adj_net_m}, NET: {team: ortg-drtg}.
export function buildModel({ SF, TV, REC, SUM, NET, names, film }) {
  const ROLES = SF.roles, K = ROLES.map(R => R.k);
  const plays = (film && film.plays) || [], prof = filmProfile(plays);
  const teams = Object.keys(names).filter(t => SF.roster(t).length && REC[t] && NET[t] != null);
  const strength = g => { const s = {}; K.forEach(k => s[k] = -g[k]); return s; };
  // Rim protection comes from the players only here: the team version uses defensive rating, which is half
  // of the net rating we regress on, and used to make rim protection look like the key to winning.
  const statFp = (t, roster) => strength(SF.balance(t, roster ? { roster, noTeamDefense: true } : NO_TEAM_D).gaps);
  const FPS = {}, FP = {}, BAL = {}, FW = {};
  teams.forEach(t => { FPS[t] = statFp(t); const b = blend(FPS[t], prof[t]); FP[t] = b.fp; FW[t] = b.w; BAL[t] = SF.balance(t).score; });
  const fit = ridge(teams.map(t => FP[t]), teams.map(t => NET[t]), K, 12);
  const corr = {}; K.forEach(k => corr[k] = pear(teams.map(t => FP[t][k]), teams.map(t => NET[t])));
  const pct = t => REC[t].w / Math.max(REC[t].w + REC[t].l, 1);
  const top = teams.slice().sort((a, b) => pct(b) - pct(a)).slice(0, 8);
  const winShape = {}; K.forEach(k => winShape[k] = avg(top.map(t => FP[t][k])));

  // damped by 0.6 (one season, 30 teams) and capped at 5 points either way
  const dNet = (a, b) => clamp(0.6 * K.reduce((s, k) => s + fit.beta[k] * (b[k] - a[k]), 0), -5, 5);
  const pace = (t, dn) => clamp(0.5 + 0.031 * (NET[t] + (dn || 0)), 0.05, 0.95);
  // blend current pace with net-rating pace so the record still counts
  function projWins(t, dn) { const r = REC[t], left = 82 - r.w - r.l, base = 0.5 * pct(t) + 0.5 * pace(t, 0); return r.w + left * (base + pace(t, dn) - pace(t, 0)); }
  const zf = f => { const v = teams.map(f), m = avg(v), s = Math.sqrt(avg(v.map(x => (x - m) ** 2))) || 1; return x => (x - m) / s; };
  const zA = zf(x => SUM[x] || 0), zW = zf(x => projWins(x, 0)), zB = zf(x => BAL[x]);
  function foRank(t, wins, bal, dA) {
    const sc = x => 0.4 * zA(SUM[x] || 0) + 0.4 * zW(projWins(x, 0)) + 0.2 * zB(BAL[x]);
    const mine = 0.4 * zA((SUM[t] || 0) + (dA || 0)) + 0.4 * zW(wins) + 0.2 * zB(bal);
    return 1 + teams.filter(x => x !== t && sc(x) > mine).length;
  }
  // tied values share a rank (1 = best in the league)
  function rankOf(t, k) { const v = teams.map(x => FP[x][k]).sort((a, b) => b - a); return v.indexOf(FP[t][k]) + 1; }
  const styleTV = (n, f) => TV[n].tv * (1 + 0.025 * f);
  const withFilm = (t, s) => { const w = FW[t] || 0, o = {}; K.forEach(k => o[k] = FP[t][k] + (1 - w) * (s[k] - FPS[t][k])); return o; };

  // One-for-one swaps: similar salary and trade value, his team's top two stay, style fit > 0, more wins.
  function swaps(t) {
    const ro = SF.roster(t).filter(n => TV[n]), keep = ro.slice().sort((a, b) => TV[b].tv - TV[a].tv).slice(0, 2), out = [];
    Object.keys(TV).forEach(n => {
      const x = TV[n]; if (x.team === t || !SF.has(n) || !(x.tv > 0) || ro.includes(n)) return;
      let best = null;
      ro.forEach(o => {
        if (keep.includes(o)) return; const r = x.tv / Math.max(TV[o].tv, 1); if (r < 0.6 || r > 1.5) return;
        const d = Math.abs(TV[o].sal - x.sal); if (d <= Math.max(3, 0.25 * x.sal) && (!best || d < best.d)) best = { n: o, d };
      });
      if (!best) return;
      const roster = ro.filter(y => y !== best.n).concat([n]), fp = withFilm(t, statFp(t, roster)), dn = dNet(FP[t], fp);
      const tr = SF.trade(t, [best.n], [n]);
      out.push({ in: n, out: best.n, fp, bal: SF.balance(t, { roster }).score, dn, fit: tr ? tr.score : 0, pfit: tr && tr.players[0] ? tr.players[0].score : 0, reasons: tr ? tr.reasons : [] });
    });
    return out.filter(x => x.dn > 0 && x.fit > 0).sort((a, b) => b.dn - a.dn).slice(0, 6);
  }

  // The player who carries a role most: score times his share of minutes, so a starter beats a bench
  // player with a higher per-minute score (the old version picked Moody over Curry, Hardy over Doncic).
  function roleLeader(t, k) {
    const ps = SF.roster(t).map(n => SF.profile(n)).filter(p => p && p.mp > 0);
    const mins = p => Math.max(p.projMp || 0, 0) || p.mp;
    const W = ps.reduce((s, p) => s + mins(p), 0) || 1;
    return ps.map(p => ({ p, c: Math.max(p.scores[k], 0) * mins(p) / W })).filter(x => x.c > 0).sort((a, b) => b.c - a.c)[0]?.p || null;
  }

  return { ROLES, K, teams, FP, FPS, FW, BAL, prof, plays, ...fit, corr, top, winShape, dNet, projWins, foRank, rankOf, styleTV, swaps, roleLeader, pct };
}
