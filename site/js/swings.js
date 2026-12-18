// Swing plays: which moments moved the win probability most, and why, in plain words. Rule-based, no network,
// no AI. Input is one step per ESPN play, with our model's home win chance after it (live.html builds the steps
// from the same win-probability line it draws). Used by js/pages/live-swings.js; plain logic, so it can be tested
// in Node too.
//
// A swing is either a scoring trip (a shot plus any free throws at the same clock, the and-one included) or a run
// (one team outscoring the other by 8+ inside six minutes of game clock, the other team held to a third of the
// points or less). Each candidate's size is how far it moved the win chance; the biggest non-overlapping ones are
// kept (at least 5 points for a run, 10 for one trip; at most 5 swings, plus the dagger), then told in game order.

const RUN_SECS = 360, RUN_NET = 8, MIN_SWING = 0.05, MIN_PLAY = 0.1, MAX_SWINGS = 5;
const SUFFIX = /^(jr\.?|sr\.?|ii|iii|iv|v)$/i;

// Exact 0 and 1 only at the final horn; in between, never claim a sure thing.
const pct = p => p <= 0 || p >= 1 ? Math.round(100 * p) + "%" : p < 0.01 ? "under 1%" : p > 0.99 ? "over 99%" : Math.round(100 * p) + "%";
// "an 8-point lead", "an 11-point deficit", "a 6-point lead".
const aN = n => (/^(8|11|18)/.test(String(n)) && !/^1[0-79]?\d\d/.test(String(n)) ? "an " : "a ") + n;
const plural = (n, w) => n + " " + w + (n === 1 ? "" : "s");

// "Stephen Curry makes 26-foot three point jumper (Draymond Green assists)" -> "Curry".
export function shooter(text) {
  const m = String(text || "").match(/^(.+?)\s+(makes|misses|blocks)\b/);
  if (!m) return "";
  const w = m[1].trim().split(/\s+/);
  let last = w.pop();
  if (SUFFIX.test(last) && w.length) last = w.pop() + " " + last;
  return last;
}

// What kind of shot a play was, for "Curry three", "Gafford dunk".
export function shotKind(text, value) {
  const t = String(text || "").toLowerCase();
  if (t.includes("free throw")) return "free throw";
  if (value === 3 || t.includes("three point")) return "three";
  if (t.includes("dunk")) return "dunk";
  if (t.includes("layup") || t.includes("tip")) return "layup";
  if (t.includes("hook")) return "hook shot";
  if (t.includes("jump") || t.includes("fadeaway") || t.includes("pullup") || t.includes("floating")) return "jumper";
  return "basket";
}

const isTurnover = t => /turnover|bad pass|lost ball|traveling|offensive foul|out of bounds|shot clock|3-second|backcourt|palming|double dribble/i.test(t || "");
const isMissedFG = t => / misses /i.test(t || "") && !/free throw/i.test(t || "");

// Clock words: "Q3 8:40", "OT 1:12", "2OT 0:03".
export function when(s) {
  if (s.period <= 4) return "Q" + s.period + " " + s.clock;
  return (s.period > 5 ? s.period - 4 : "") + "OT " + s.clock;
}
const quarterName = n => n <= 4 ? ["", "1st", "2nd", "3rd", "4th"][n] + " quarter" : (n > 5 ? (n - 4) + "nd " : "") + "overtime";

function marginWords(before, after) {
  // before/after are from the swinging team's side (positive = they lead).
  if (before < 0 && after > 0) return "turned " + aN(-before) + "-point deficit into " + aN(after) + "-point lead";
  if (before < 0 && after === 0) return "erased " + aN(-before) + "-point deficit";
  if (before < 0) return "cut " + aN(-before) + "-point deficit to " + (-after);
  if (before === 0) return "broke a tie to lead by " + after;
  return "stretched " + aN(before) + "-point lead to " + after;
}

function tripWords(before, after, left, final) {
  // left: seconds left in regulation or the overtime period; final: the game is over.
  const out = [];
  if (before <= 0 && after > 0) out.push(before < 0 ? "took the lead" : "broke the tie");
  else if (before < 0 && after === 0) out.push("tied it");
  else if (before > 0 && before <= 3 && after >= 4) out.push("made it a two-possession game");
  else if (before < -3 && after >= -3 && after < 0) out.push("cut it to one possession");
  else if (before > 0) out.push("pushed the lead to " + after);
  else out.push("cut the deficit to " + (-after));
  if (left <= 1 && final) out.push("at the buzzer");
  else if (left <= 60) out.push("with " + left + " seconds left");
  else if (left <= 180) out.push("with " + Math.floor(left / 60) + ":" + String(left % 60).padStart(2, "0") + " left");
  return out.join(" ");
}

// steps: [{p, hs, as, t, left, period, clock, text, team, scoring, value}], t = seconds elapsed, left = seconds left
// in the period group (regulation or that overtime), team = "home" | "away" | "", value = points on the play.
// opts: {home, away, p0, final}. Returns {swings, summary, stats}.
export function findSwings(steps, opts) {
  const { home, away, p0 = 0.5, final = false } = opts || {};
  const name = side => side === "home" ? home : away;
  const other = side => side === "home" ? "away" : "home";
  const n = steps.length;
  const empty = { swings: [], summary: "", stats: null };
  if (!n) return empty;
  const P = i => i < 0 ? p0 : steps[i].p;
  const M = i => i < 0 ? 0 : steps[i].hs - steps[i].as;
  const side = (side, v) => side === "home" ? v : -v;          // home-side number seen from `side`
  const sideP = (s, p) => s === "home" ? p : 1 - p;

  // ---- scoring trips: consecutive scoring plays by one team at the same clock ----
  const trips = [];
  for (let i = 0; i < n; i++) {
    const s = steps[i];
    if (!s.scoring || !s.team || !s.value) continue;
    const last = trips[trips.length - 1];
    if (last && last.team === s.team && last.clockKey === s.period + "|" + s.clock && last.j === lastScoring(i)) {
      last.j = i; last.plays.push(s); continue;
    }
    trips.push({ i, j: i, team: s.team, clockKey: s.period + "|" + s.clock, plays: [s] });
  }
  function lastScoring(i) { for (let k = i - 1; k >= 0; k--) if (steps[k].scoring) return k; return -1; }
  // The win-chance change of a trip runs from the step before it to its last play.
  const candidates = [];
  for (const tr of trips) {
    const d = sideP(tr.team, P(tr.j)) - sideP(tr.team, P(tr.i - 1));
    if (d >= MIN_PLAY) candidates.push({ kind: "play", team: tr.team, i: tr.i, j: tr.j, d, plays: tr.plays });
  }

  // ---- runs ----
  const sc = [];
  for (let i = 0; i < n; i++) if (steps[i].scoring && steps[i].team && steps[i].value) sc.push(i);
  for (let a = 0; a < sc.length; a++) {
    const start = steps[sc[a]];
    let pts = { home: 0, away: 0 };
    for (let b = a; b < sc.length; b++) {
      const s = steps[sc[b]];
      if (s.t - start.t > RUN_SECS) break;
      pts[s.team] += s.value;
      // A run starts and ends with the running team's basket.
      if (s.team !== start.team) continue;
      const us = pts[start.team], them = pts[other(start.team)];
      if (us - them < RUN_NET || them * 3 > us) continue;
      const d = sideP(start.team, P(sc[b])) - sideP(start.team, P(sc[a] - 1));
      if (d >= MIN_SWING) candidates.push({ kind: "run", team: start.team, i: sc[a], j: sc[b], d, us, them });
    }
  }

  // ---- keep the biggest, no overlaps; a run beats a play inside it of the same size ----
  candidates.sort((x, y) => y.d - x.d || (x.kind === "run" ? -1 : 1));
  const picked = [];
  for (const c of candidates) {
    if (picked.length >= MAX_SWINGS) break;
    if (picked.some(o => c.i <= o.j && o.i <= c.j)) continue;
    picked.push(c);
  }
  const biggest = picked[0];
  picked.sort((x, y) => x.i - y.i);

  // ---- the dagger: after it, the winner's chance never dropped under 90% (final games that were in doubt) ----
  let dagger = -1, winner = null;
  const lastS = steps[n - 1];
  if (final && lastS.hs !== lastS.as) {
    winner = lastS.hs > lastS.as ? "home" : "away";
    let k = n - 1;
    while (k >= 0 && sideP(winner, P(k)) >= 0.9) k--;
    // k is the last step under 90%; the dagger is the winner's last basket at or before k + 1.
    const inDoubt = steps.some((s, i) => s.period >= 3 && sideP(winner, s.p) < 0.75);
    if (inDoubt && k + 1 < n && steps[k + 1].period >= 4) {
      for (let i = Math.min(k + 1, n - 1); i >= 0; i--) if (steps[i].scoring && steps[i].team === winner) { dagger = i; break; }
    }
  }

  // ---- words ----
  const swings = picked.map(c => describe(c));
  if (dagger >= 0) {
    const hit = swings.find(s => s.i <= dagger && dagger <= s.j && s.team === winner);
    if (hit) hit.dagger = true;
    else {
      const tr = trips.find(t => t.i <= dagger && dagger <= t.j);
      if (tr) {
        const d = sideP(tr.team, P(tr.j)) - sideP(tr.team, P(tr.i - 1));
        const sw = describe({ kind: "play", team: tr.team, i: tr.i, j: tr.j, d, plays: tr.plays });
        sw.dagger = true;
        swings.push(sw); swings.sort((x, y) => x.i - y.i);
      }
    }
  }
  swings.forEach((s, k) => { s.n = k + 1; s.biggest = !!biggest && s.i === biggest.i && s.j === biggest.j; });
  for (const s of swings) {
    if (!s.dagger) continue;
    // A dagger in the last seconds is simply the game-winner.
    if (lastS.t - steps[s.j].t < 5) { s.dagger = false; s.winner = true; }
    else s.why += " From here, " + name(winner) + " never dropped under 90%.";
  }

  function describe(c) {
    const a = steps[c.i], b = steps[c.j], team = name(c.team), opp = name(other(c.team));
    const before = side(c.team, M(c.i - 1)), after = side(c.team, M(c.j));
    const from = sideP(c.team, P(c.i - 1)), to = sideP(c.team, P(c.j));
    if (c.kind === "run") {
      const span = steps.slice(c.i, c.j + 1);
      const scorers = {};
      let threes = 0;
      for (const s of span) {
        if (s.team !== c.team || !s.scoring || !s.value) continue;
        const who = shooter(s.text);
        if (who) scorers[who] = (scorers[who] || 0) + s.value;
        if (s.value === 3) threes++;
      }
      const top = Object.entries(scorers).sort((x, y) => y[1] - x[1])[0];
      const tos = span.filter(s => s.team === other(c.team) && isTurnover(s.text)).length;
      const shots = span.filter(s => s.team === other(c.team) && (isMissedFG(s.text) || (s.scoring && s.value >= 2 && !/free throw/i.test(s.text))));
      const missed = shots.filter(s => isMissedFG(s.text)).length;
      // Who fueled it: our scorer and threes, then what went wrong for the other side.
      const ours = [], theirs = [];
      if (top && top[1] >= 5) ours.push(top[0] + " scored " + top[1] + " of the " + c.us);
      if (threes >= 2) ours.push((ours.length ? team + " hit " : "it came with ") + plural(threes, "three"));
      if (shots.length >= 4 && missed / shots.length >= 0.7) theirs.push("missed " + missed + " of " + shots.length + " shots");
      if (tos >= 2) theirs.push("turned it over " + (tos === 2 ? "twice" : tos + " times"));
      const fuel = [];
      if (ours.length) fuel.push(cap(ours.join(", and ")) + ".");
      if (theirs.length) fuel.push(opp + " " + theirs.join(" and ") + ".");
      const mins = Math.max(1, Math.round((b.t - a.t) / 60));
      return {
        kind: "run", team: c.team, code: team, i: c.i, j: c.j, d: c.d, from, to,
        title: team + " " + c.us + "-" + c.them + " run",
        when: when(a) + (a.period === b.period ? "–" + b.clock : " to " + when(b)),
        why: "In about " + plural(mins, "minute") + ", " + team + " " + marginWords(before, after) + "." +
          (fuel.length ? " " + fuel.join(" ") : "") +
          " Win chance " + pct(from) + " → " + pct(to) + ".",
      };
    }
    const shot = c.plays.find(s => !/free throw/i.test(s.text)) || c.plays[0];
    const who = shooter(shot.text) || team;
    const kind = shotKind(shot.text, shot.value);
    const fts = c.plays.filter(s => /free throw/i.test(s.text));
    let title;
    if (kind === "free throw") title = who + " free throws";
    else if (fts.length) title = who + (kind === "three" ? " four-point play" : " and-one " + kind);
    else title = who + " " + kind;
    const pts = c.plays.reduce((x, s) => x + (s.value || 0), 0);
    return {
      kind: "play", team: c.team, code: team, i: c.i, j: c.j, d: c.d, from, to,
      title, when: when(b),
      why: (kind === "free throw" ? who + "'s " + plural(pts, "free throw") : fts.length ? "The " + (kind === "three" ? "four-point play" : "and-one") : "The " + kind) + " " +
        tripWords(before, after, b.left, final && c.j === n - 1) + ". Win chance " + pct(from) + " → " + pct(to) +
        (c.d >= 0.15 ? ": " + Math.round(100 * c.d) + " points on one trip down the floor." : "."),
    };
  }

  // ---- stats + one-line summary ----
  let changes = 0, prevLeader = 0;
  const big = { home: { m: 0, i: -1 }, away: { m: 0, i: -1 } };
  for (let i = 0; i < n; i++) {
    const m = M(i), ld = Math.sign(m);
    if (ld && prevLeader && ld !== prevLeader) changes++;
    if (ld) prevLeader = ld;
    if (m > big.home.m) big.home = { m, i };
    if (-m > big.away.m) big.away = { m: -m, i };
  }
  const stats = { leadChanges: changes, biggestLead: { [home]: big.home.m, [away]: big.away.m } };
  let summary;
  if (final && winner) {
    const W = name(winner), L = name(other(winner));
    const low = steps.reduce((lo, s, i) => sideP(winner, s.p) < lo.p ? { p: sideP(winner, s.p), i } : lo, { p: 1, i: -1 });
    const wpre = sideP(winner, p0);
    const parts = [W + " won " + Math.max(lastS.hs, lastS.as) + "-" + Math.min(lastS.hs, lastS.as) + "."];
    if (big[other(winner)].m === 0) parts.push("They led wire to wire, up as many as " + big[winner].m + ".");
    else if (low.p < 0.25) {
      const s = steps[low.i];
      parts.push("Comeback: down " + (-side(winner, s.hs - s.as)) + " in the " + quarterName(s.period) + ", their chance fell to " + pct(low.p) + ".");
    } else parts.push(plural(changes, "lead change") + "; " + L + " led by as many as " + big[other(winner)].m + ".");
    if (wpre < 0.4) parts.push("An upset: we gave " + W + " " + pct(wpre) + " before tip-off.");
    if (biggest) parts.push("Biggest swing: #" + swings.find(s => s.i === biggest.i && s.j === biggest.j).n + ".");
    summary = parts.join(" ");
  } else {
    const now = lastS.p, lead = now >= 0.5 ? home : away;
    
    summary = lead + " " + pct(Math.max(now, 1 - now)) + " to win right now. " + plural(changes, "lead change") + " so far" +
      (biggest ? "; the biggest swing is #" + swings.find(s => s.i === biggest.i && s.j === biggest.j).n : "") + ".";
  }
  return { swings, summary, stats };
}

function cap(s) { return s ? s[0].toUpperCase() + s.slice(1) : s; }
