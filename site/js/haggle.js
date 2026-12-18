// Haggle: the AI GM's trade proposals and negotiation (desk.html, "Make a deal").
// Deterministic and in the browser: no Gemini call, so haggling costs nothing and works when the Worker is capped.
// Salary matching and the Stepien rule come from js/cba.js (through TradeCheck in js/tradecheck.js, so load cba.js,
// then tradecheck.js, before this). This file adds draft picks (no salary) and how each AI front office values a deal.
//
// How an AI GM values an asset (all $M): a blend of this season's surplus (sv_y1) and full trade value (trade_value_m),
// weighted by the team's mode (contender leans on this season, rebuilder on the long run and youth), plus tax relief
// for teams over the tax line. It says yes when its own gain clears an asking margin (its "greed", 2-7) and a
// franchise premium when you ask for its best player. Each counter lowers the ask 15%; its patience (3-5 rounds,
// less if you lowball) runs out and it walks away for the day. Personalities are seeded by team and date, so the same
// GM is the same negotiator all day.
const TC = () => window.TradeCheck;
const N = v => v === "" || v == null || isNaN(+v) ? 0 : +v;
const r1 = v => Math.round(v * 10) / 10;
export const money = v => "$" + Math.abs(v).toFixed(1) + "M";
export const sgn = v => (v >= 0 ? "+" : "−") + money(v);

export const NICK = {ATL:"Hawks",BOS:"Celtics",BRK:"Nets",CHO:"Hornets",CHI:"Bulls",CLE:"Cavaliers",DAL:"Mavericks",DEN:"Nuggets",
  DET:"Pistons",GSW:"Warriors",HOU:"Rockets",IND:"Pacers",LAC:"Clippers",LAL:"Lakers",MEM:"Grizzlies",MIA:"Heat",MIL:"Bucks",
  MIN:"Timberwolves",NOP:"Pelicans",NYK:"Knicks",OKC:"Thunder",ORL:"Magic",PHI:"76ers",PHO:"Suns",POR:"Trail Blazers",
  SAC:"Kings",SAS:"Spurs",TOR:"Raptors",UTA:"Jazz",WAS:"Wizards"};
export const nick = t => NICK[t] || t;

export const H = { ready: false, picks: [], mode: {}, record: {}, assets: {} };

// ---------- data
export async function load() {
  const T = TC();
  if (!T) throw new Error("tradecheck.js isn't loaded");
  if (!T.ready) await T.load();
  const get = n => fetch(`data/${n}.csv`).then(r => r.ok ? r.text() : "").catch(() => "");
  const [pk, pw] = await Promise.all([get("draft_picks"), get("team_power")]);
  H.picks = parseCSV(pk).filter(r => r.pick_id && T.CAPS[r.owner]).map(r => ({
    kind: "pick", id: r.pick_id, team: r.owner, sal: 0, tv: N(r.value_m), y1: 0, year: +r.year, round: +r.round,
    original: r.original_team, swap: !!r.swap_with, conveys: r.p_conveys === "" ? 1 : N(r.p_conveys),
    name: `${r.year} ${r.original_team === r.owner ? "own" : r.original_team} ${r.swap_with ? "swap right" : r.round === "1" ? "1st" : "2nd"}${r.protection ? " (" + r.protection + ")" : ""}`,
  }));
  parseCSV(pw).forEach(r => { if (r.team) H.record[r.team] = { rank: N(r.rank), w: N(r.wins), l: N(r.losses), rating: N(r.rating) }; });
  for (const t of Object.keys(T.CAPS)) H.mode[t] = modeOf(t);
  H.assets = {};
  for (const t in T.BYTEAM) for (const p of T.BYTEAM[t]) H.assets["p:" + p.name] = { kind: "player", id: "p:" + p.name, ...p };
  for (const k of H.picks) H.assets["k:" + k.id] = { ...k, id: "k:" + k.id, pickId: k.id };
  H.ready = true;
  return H;
}
function modeOf(t) {
  const r = H.record[t], c = TC().CAPS[t];
  if (r && r.w + r.l >= 8) {
    const pct = r.w / (r.w + r.l);
    if (pct >= 0.58 || r.rank <= 8) return "contender";
    if (pct < 0.42 || r.rank >= 23) return "rebuilder";
    return "middle";
  }
  return c.payroll > c.tax ? "contender" : c.payroll < c.cap ? "rebuilder" : "middle";
}
export const modeText = { contender: "chasing a title", middle: "in the middle", rebuilder: "rebuilding" };

export const roster = t => (TC().BYTEAM[t] || []).map(p => H.assets["p:" + p.name]).sort((a, b) => b.sal - a.sal);
export const picksOf = t => H.picks.filter(k => k.team === t && k.tv > 0 && k.conveys >= 0.5).map(k => H.assets["k:" + k.id])
  .sort((a, b) => a.year - b.year || a.round - b.round);
export const assetsOf = t => roster(t).concat(picksOf(t));
const A = id => H.assets[id];

// ---------- personality (same GM all day)
function hash(s) { let h = 2166136261; for (const ch of s) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } return (h >>> 0) / 4294967296; }
export function persona(t, day = new Date().toISOString().slice(0, 10)) {
  const x = hash(t + day), y = hash(day + t + "p");
  return { greed: r1(2 + 5 * x), patience: 3 + Math.floor(3 * y), style: x > 0.66 ? "hard" : x < 0.33 ? "easy" : "fair" };
}

// ---------- CBA check for a two-team deal: give = ids `a` sends, get = ids `b` sends
function stepienGap(team, outIds, inIds) {
  const out = new Set(outIds), inn = new Set(inIds);
  const years = (o, i) => { const ys = new Set();
    for (const k of H.picks) { if (k.round !== 1 || k.swap || k.conveys < 0.5) continue;
      let own = k.team === team; if (o.has("k:" + k.id)) own = false; if (i.has("k:" + k.id)) own = true; if (own) ys.add(k.year); }
    return ys; };
  if (![...out].some(id => id.startsWith("k:"))) return null;
  return window.CBA.stepien(years(new Set(), new Set()), years(out, inn));   // the shared Stepien rule in cba.js
}
export function check(deal) {
  const T = TC(), side = (team, outs, ins) => {
    const c = T.CAPS[team], I = ins.reduce((s, x) => s + A(x).sal, 0);
    const pl = outs.map(A).filter(x => x.kind === "player");
    const r = T.rule(team, pl.map(x => x.sal), I, c.payroll), stp = stepienGap(team, outs, ins);
    return { team, ok: r.ok && !stp, salaryWorks: r.ok, how: r.how, hard: r.hard || null, stepien: stp, salaryOut: r1(r.O), salaryIn: r1(I),
      payrollBefore: r1(c.payroll), payrollAfter: r1(r.post), statusBefore: T.status(c, c.payroll), statusAfter: T.status(c, r.post), tier: r.tier };
  };
  const a = side(deal.a, deal.give, deal.get), b = side(deal.b, deal.get, deal.give);
  const empty = !deal.give.length || !deal.get.length;
  return { a, b, legal: !empty && a.ok && b.ok, empty };
}

// ---------- how a front office values a deal
const W = { contender: 0.6, middle: 0.35, rebuilder: 0.12 };
function worth(team, x, mode) {
  if (x.kind === "pick") return x.tv * (mode === "rebuilder" ? 1.25 : mode === "contender" ? 0.8 : 1);
  const w = W[mode] ?? 0.35;
  let long = x.tv;
  if (mode === "rebuilder") long += x.age && x.age <= 24 ? 4 : x.age >= 31 ? -6 : 0;
  if (mode === "contender" && x.age >= 31 && x.y1 > 5) long += 3;   // win-now teams pay for proven vets
  return w * x.y1 * 3 + (1 - w) * long;   // y1 is one season; x3 puts it on the same footing as multi-year value
}
// Each $1M of payroll a team over the tax sheds (down to the tax line) is worth $0.4M to it, and the reverse.
function relief(team, pre, post) {
  const tax = TC().CAPS[team].tax, over = v => Math.max(0, v - tax);
  return 0.4 * (over(pre) - over(post));
}
export function gainFor(team, gets, gives, mode = H.mode[team]) {
  const c = TC().CAPS[team], sIn = gets.reduce((s, id) => s + A(id).sal, 0), sOut = gives.reduce((s, id) => s + A(id).sal, 0);
  return gets.reduce((s, id) => s + worth(team, A(id), mode), 0) - gives.reduce((s, id) => s + worth(team, A(id), mode), 0)
    + relief(team, c.payroll, c.payroll - sOut + sIn);
}
// Plain trade value change for the fan's side (the site's usual measure)
export function tvDelta(gets, gives) { return r1(gets.reduce((s, id) => s + A(id).tv, 0) - gives.reduce((s, id) => s + A(id).tv, 0)); }
export function nowDelta(gets, gives) { return r1(gets.reduce((s, id) => s + A(id).y1, 0) - gives.reduce((s, id) => s + A(id).y1, 0)); }

// What the AI GM needs to gain before it says yes
export function ask(team, gives, round = 0) {
  const p = persona(team), best = roster(team).slice().sort((a, b) => b.tv - a.tv)[0];
  let need = p.greed;
  if (best && gives.includes(best.id)) need += Math.max(8, 0.3 * best.tv);   // franchise player premium
  return r1(need * Math.pow(0.85, round));
}

// ---------- negotiation
// session: {a, b, round, patience, lowballs, last}
export function start(a, b) { const p = persona(b); return { a, b, round: 0, patience: p.patience, history: [], over: false }; }

const pickLine = arr => arr[Math.floor(hash(arr.join("") + new Date().toISOString().slice(0, 13)) * arr.length)];
function names(ids) { const n = ids.map(id => A(id).name); return n.length < 2 ? n.join("") : n.slice(0, -1).join(", ") + " and " + n[n.length - 1]; }

// The partner answers an offer. Returns {type: accept|counter|reject|illegal|walk, line, counter?, gain, need}
export function respond(s, offer) {
  if (s.over) return { type: "walk", line: `The ${nick(s.b)} already hung up. Try another team, or come back tomorrow.` };
  const deal = { a: s.a, b: s.b, give: offer.give.slice(), get: offer.get.slice() };
  const chk = check(deal);
  if (chk.empty) return { type: "illegal", line: "Put something on both sides and I'll look at it.", check: chk };
  const gain = r1(gainFor(s.b, deal.give, deal.get)), need = ask(s.b, deal.get, s.round);
  s.round++;
  s.history.push({ deal, gain, need });
  let pre = "", base = deal;
  if (!chk.legal) {
    const fixed = legalize(deal);
    const why = [chk.a, chk.b].filter(x => !x.ok).map(x => `${nick(x.team)}: ${x.stepien || x.how}`).join(" ");
    if (!fixed) return { type: "illegal", line: `That one doesn't clear the league office. ${why}`, check: chk, gain, need };
    const extra = fixed.give.filter(id => !deal.give.includes(id)).concat(fixed.get.filter(id => !deal.get.includes(id)));
    pre = `The league office would bounce that one, so I added ${names(extra)} to make the salary work. `;
    base = fixed;
    const g2 = gainFor(s.b, fixed.give, fixed.get);
    if (g2 >= need - 1e-9) return { type: "counter", line: pre + "With that, I'd do it.", counter: fixed, gain: r1(g2), need, check: chk };
  }
  if (gain >= need) {
    const big = gain - need > 15;
    return { type: "accept", gain, need, check: chk, line: big
      ? pickLine([`Done, and I'm hanging up before you change your mind.`, `Deal. My owner is going to like this call.`, `You've got a deal. Pleasure doing business.`])
      : pickLine([`You've got a deal. Send the paperwork to the league office.`, `Fine. We'll take it. That works for both of us.`, `Deal. Not a steal for either side, which is how it should be.`]) };
  }
  const short = need - r1(gainFor(s.b, base.give, base.get));
  if (short > 25) s.patience -= 2; else s.patience -= 1;
  if (s.patience <= 0) {
    s.over = true;
    return { type: "walk", gain, need, check: chk, line: pickLine([`We're too far apart. I've got other calls to make today.`, `I'm going to pass. Call me if your thinking changes, just not today.`, `No. And I'm done on this one for today.`]) };
  }
  const c = counter(base, need);
  if (!c) {   // nothing close: pitch a different deal with this team, or hang up
    const alt = propose(s.a, { partner: s.b, limit: 1 })[0];
    if (alt) return { type: "counter", gain, need, check: chk, counter: alt.deal,
      line: pre + `I can't get there on that one. Here's what I would do instead: ${names(alt.deal.give)} for ${names(alt.deal.get)}.` };
    return { type: "reject", gain, need, check: chk, line: pre + `Not for that. You don't have the kind of value I'd need here, so add a lot more or try another team.` };
  }
  const ask_ = c.added.length ? `I'd need ${names(c.added)} too` : "";
  const dump = c.dump.length ? `${c.added.length ? ", and" : "I'd need"} you to take ${names(c.dump)} off my books` : "";
  const drop = c.dropped.length ? `${c.added.length || c.dump.length ? ", and" : "I can't move"} ${names(c.dropped)}${c.added.length || c.dump.length ? " stays here" : ""}` : "";
  const tone = short > 15 ? "That's a lowball." : short > 6 ? "We're not there yet." : "Close.";
  return { type: "counter", gain, need, check: chk, counter: c.deal,
    line: pre + `${tone} ${ask_}${dump}${drop}. ${s.patience <= 1 ? "Last offer from me." : "That gets it done on my end."}`.replace(/\s+\./g, ".") };
}

// Smallest change that makes the deal clear the partner's ask, measured by what it costs the fan in trade value.
// Moves: the fan adds one pick or player, the partner dumps a bad contract on the fan, or the partner keeps one asset.
function counter(deal, need) {
  const tries = [];
  const fan = deal.a, ai = deal.b;
  const inGive = new Set(deal.give), inGet = new Set(deal.get);
  const one = (give, get, added, dump, dropped) => {
    const d = { a: fan, b: ai, give, get };
    if (!check(d).legal) return;
    const g = gainFor(ai, give, get);
    if (g < need - 1e-9) return;
    const cost = -tvDelta(get, give) + tvDelta(deal.get, deal.give);   // extra trade value the fan gives up vs. the offer
    tries.push({ deal: d, cost, g, added, dump, dropped });
  };
  for (const x of assetsOf(fan)) if (!inGive.has(x.id)) one(deal.give.concat(x.id), deal.get, [x.id], [], []);
  for (const x of roster(ai)) if (!inGet.has(x.id) && x.tv < -2) one(deal.give, deal.get.concat(x.id), [], [x.id], []);
  if (deal.get.length > 1) for (const id of deal.get) one(deal.give, deal.get.filter(y => y !== id), [], [], [id]);
  // Two-step: a pick plus a dumped contract, or two picks
  if (!tries.length) {
    const pk = picksOf(fan).filter(x => !inGive.has(x.id)), bad = roster(ai).filter(x => !inGet.has(x.id) && x.tv < -2);
    const pl = roster(fan).filter(x => !inGive.has(x.id)).sort((a, b) => b.tv - a.tv).slice(0, 10);
    for (let i = 0; i < pk.length; i++) {
      for (let j = i + 1; j < pk.length; j++) one(deal.give.concat(pk[i].id, pk[j].id), deal.get, [pk[i].id, pk[j].id], [], []);
      for (const d of bad) one(deal.give.concat(pk[i].id), deal.get.concat(d.id), [pk[i].id], [d.id], []);
      for (const x of pl) one(deal.give.concat(x.id, pk[i].id), deal.get, [x.id, pk[i].id], [], []);
    }
  }
  if (!tries.length) return null;
  tries.sort((x, y) => x.cost - y.cost || x.g - y.g);
  return tries[0];
}

// Make a deal salary-legal by adding filler: low-value, non-core players from whichever side fails (1-2 players).
export function legalize(deal) {
  let d = { ...deal, give: deal.give.slice(), get: deal.get.slice() };
  for (let round = 0; round < 2; round++) {
    const c = check(d);
    if (c.legal) return d;
    const bad = !c.a.salaryWorks ? "a" : !c.b.salaryWorks ? "b" : null;
    if (!bad) return null;   // Stepien: no filler fixes it
    const team = d[bad], used = new Set((bad === "a" ? d.give : d.get).concat(coreOf(team)));   // never the core as filler
    const pool = roster(team).filter(x => !used.has(x.id) && Math.abs(x.tv) < 15 && x.sal > 0.5).sort((x, y) => Math.abs(x.tv) - Math.abs(y.tv)).slice(0, 12);
    let best = null;
    const tryAdd = ids => { const nd = bad === "a" ? { ...d, give: d.give.concat(ids) } : { ...d, get: d.get.concat(ids) };
      const nc = check(nd), sw = bad === "a" ? nc.a.salaryWorks : nc.b.salaryWorks;
      const cost = ids.reduce((s, id) => { const x = A(id); return s + Math.abs(x.tv) + (x.age && x.age <= 23 ? 8 : 0); }, 0) + 3 * (ids.length - 1);   // young players last
      if (sw && (!best || cost < best.cost)) best = { nd, cost }; };
    for (let i = 0; i < pool.length; i++) { tryAdd([pool[i].id]); for (let j = i + 1; j < pool.length; j++) tryAdd([pool[i].id, pool[j].id]); }
    if (!best) return null;
    d = best.nd;
  }
  return check(d).legal ? d : null;
}

// ---------- the AI GM proposes
function combos(list, k) { const out = []; const rec = (i, cur) => { if (cur.length) out.push(cur.slice()); if (cur.length === k) return;
  for (let j = i; j < list.length; j++) { cur.push(list[j]); rec(j + 1, cur); cur.pop(); } }; rec(0, []); return out; }
const GOAL_MODE = { win_now: "contender", rebuild: "rebuilder" };

// Deals that clear the partner's ask, are legal, and help the fan most by the fan's goal. One per partner, best first.
// goal: balanced | win_now | rebuild | cut_salary. target: an asset id the fan wants (sets the partner).
export function propose(fan, { goal = "balanced", target = null, partner = null, keep = [], limit = 5 } = {}) {
  const mode = GOAL_MODE[goal] || H.mode[fan];
  const fanGain = (gets, gives) => {
    let g = gainFor(fan, gets, gives, mode);
    if (goal === "cut_salary") g += 1.0 * (gives.reduce((s, id) => s + A(id).sal, 0) - gets.reduce((s, id) => s + A(id).sal, 0));
    return g;
  };
  // Unless the fan is rebuilding or cutting salary, the AI GM doesn't shop the fan's core: the 3 most productive players
  // this season (surplus + salary = what they're worth now) and the top trade value
  const core = goal === "rebuild" || goal === "cut_salary" ? [] : coreOf(fan);
  const keepSet = new Set(keep.concat(core));
  const mine = roster(fan).filter(x => !keepSet.has(x.id) && x.sal >= 1).slice(0, 11).map(x => x.id);
  const myPicks = picksOf(fan).filter(x => !keepSet.has(x.id)).sort((a, b) => a.tv - b.tv).map(x => x.id);
  const partners = target ? [A(target).team] : partner ? [partner] : Object.keys(TC().CAPS).filter(t => t !== fan);
  const out = [];
  for (const b of partners) {
    const theirs = roster(b).filter(x => x.sal >= 1).slice(0, 10).map(x => x.id);
    const getSets = target ? [[target]].concat(theirs.filter(id => id !== target).map(id => [target, id])) : combos(theirs, 2);
    const giveSets = combos(mine, target ? 3 : 2);
    const mineB = [];
    for (const get of getSets) {
      for (const give of giveSets) {
        if (!target && give.length + get.length > 4) continue;
        let deal = { a: fan, b, give, get };
        if (!check(deal).legal) continue;
        let g = gainFor(b, give, get), need = ask(b, get);
        if (g < need) {   // sweeten with the fan's cheapest pick(s) that cover the gap
          const gap = need - g, pk = myPicks.find(id => worth(b, A(id), H.mode[b]) >= gap);
          if (!pk) continue;
          deal = { ...deal, give: give.concat(pk) };
          if (!check(deal).legal) continue;
          g = gainFor(b, deal.give, get);
        }
        const fg = fanGain(deal.get, deal.give);
        if (!target && fg <= 1) continue;
        const score = target ? -(tvDelta(deal.give, []) ) + 0.2 * fg : fg - 0.15 * Math.max(0, g - need);
        mineB.push({ deal, score, fanGain: r1(fg), aiGain: r1(g), need: r1(need) });
      }
    }
    mineB.sort((x, y) => y.score - x.score);
    out.push(...mineB.slice(0, 4));
  }
  out.sort((x, y) => y.score - x.score);
  // Variety: one deal per partner, and don't pitch the same package of the fan's players twice
  const picked = [], usedB = new Set(), usedGive = new Set();
  for (const x of out) {
    const key = x.deal.give.filter(id => id.startsWith("p:")).sort().join("|");
    if (usedB.has(x.deal.b) || (!target && usedGive.has(key))) continue;
    usedB.add(x.deal.b); usedGive.add(key); picked.push(x);
    if (picked.length >= limit) break;
  }
  return picked.map(x => { const y = { ...x, tv: tvDelta(x.deal.get, x.deal.give), now: nowDelta(x.deal.get, x.deal.give) }; y.pitch = pitch(fan, y, goal); return y; });
}
export function coreOf(t) {
  const r = roster(t), now = r.slice().sort((a, b) => (b.y1 + b.sal) - (a.y1 + a.sal)).slice(0, 3), tv = r.slice().sort((a, b) => b.tv - a.tv)[0];
  return [...new Set(now.concat(tv ? [tv] : []).map(x => x.id))];
}
function pitch(fan, x, goal) {
  const d = x.deal, b = d.b, m = H.mode[b];
  const theirWhy = m === "rebuilder" ? `They're ${modeText[m]}, so they want youth and picks.` : m === "contender" ? `They're ${modeText[m]} and want help now.` : `They're ${modeText[m]} and will deal if the value is there.`;
  const sal = d.give.reduce((s, id) => s + A(id).sal, 0) - d.get.reduce((s, id) => s + A(id).sal, 0);
  const yours = sal > 0.5 ? ` You shed ${money(sal)} of salary.` : sal < -0.5 ? ` You take on ${money(-sal)} of salary.` : "";
  return theirWhy + yours;
}

// Receipt in the Worker's tradeReceipt shape, so the AI GM chat grades only fit, timeline and strategy.
export function receipt(deal) {
  const c = check(deal), names_ = ids => ids.map(id => A(id).name);
  const side = (x, sends, recv) => ({ team: x.team, sends: names_(sends), receives: names_(recv), salaryOut: x.salaryOut, salaryIn: x.salaryIn,
    payrollBefore: x.payrollBefore, payrollAfter: x.payrollAfter, statusBefore: x.statusBefore, statusAfter: x.statusAfter, tier: x.tier,
    salaryWorks: x.salaryWorks, ruleText: x.how, hardCap: x.hard, stepien: x.stepien || "ok", valueDelta: tvDelta(recv, sends), thisSeasonDelta: nowDelta(recv, sends) });
  return { asOf: new Date().toISOString().slice(0, 10), legal: c.legal, verdict: c.legal ? "Legal under salary matching and the Stepien rule." : "Not legal as built.",
    sides: [side(c.a, deal.give, deal.get), side(c.b, deal.get, deal.give)] };
}
export const asset = A;
