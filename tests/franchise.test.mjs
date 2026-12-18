// Tests for the Franchise mode engine (site/js/pages/franchise-engine.js) on the real data/ files.
// Run: node --test tests/  (standard library only)
import test from "node:test"; import assert from "node:assert/strict";
import fs from "node:fs"; import { createRequire } from "node:module";
const require = createRequire(import.meta.url), root = new URL("..", import.meta.url).pathname;
globalThis.CBA = require(root + "site/js/cba.js");
globalThis.window = globalThis; await import(root + "site/js/csv.js");
const E = await import(root + "site/js/pages/franchise-engine.js");
const B = await E.loadBase(async n => { try { return fs.readFileSync(root + "data/" + n, "utf8"); } catch (e) { return ""; } });

// Plays a whole run with simple choices for the user team
function playRun(team, years, seed) {
  const G = E.newGame(B, team, years, seed);
  while (!G.ended) {
    E.playSeason(G); if (G.ended) break;
    E.simDraft(G); E.startFA(G); E.faDay(G); E.endFA(G); E.startSeason(G);
  }
  return G;
}

test("a new game has every team, real contracts and picks", () => {
  const G = E.newGame(B, "WAS", 5, 7);
  for (const t of E.TEAMS) assert.ok(E.roster(G, t).length >= 10, t + " roster");
  assert.ok(G.picks.length > 300);
  assert.equal(G.lines[0].s, "2026-27");
  assert.ok(G.lines[2].cap > G.lines[1].cap);
});

test("a five-season run finishes with sane records and rosters", () => {
  const G = playRun("WAS", 5, 42);
  assert.equal(G.hist.length, 5);
  for (const h of G.hist) {
    const ws = Object.values(h.standings).map(s => s.w);
    assert.equal(ws.reduce((a, b) => a + b, 0), Object.values(h.standings).reduce((a, s) => a + s.l, 0), "wins equal losses");
    assert.ok(Math.min(...ws) >= 8 && Math.max(...ws) <= 74, "win range " + h.season);
    assert.ok(E.TEAMS.includes(h.champ));
  }
  for (const t of E.TEAMS) { const n = E.roster(G, t).length; assert.ok(n <= 16 && n >= 10, `${t} has ${n}`); }
  assert.ok(JSON.stringify(G).length < 1.5e6, "save fits in localStorage");
});

test("the same seed replays the same league", () => {
  assert.equal(playRun("BOS", 2, 9).hist[1].champ, playRun("BOS", 2, 9).hist[1].champ);
});

test("the draft gives every first-round pick a rookie-scale deal", () => {
  const G = E.newGame(B, "WAS", 3, 5); E.playSeason(G);
  assert.equal(G.phase, "draft"); assert.equal(G.draft.order.length, 60);
  E.simDraft(G);
  const rookies = Object.values(G.players).filter(p => p.drafted === 2027 && p.slot <= 30);
  assert.ok(rookies.length >= 28);
  for (const p of rookies) { assert.ok(p.c[1] > 0 && p.c[4] > 0 && !p.c[5]); assert.equal(p.opt[3], "TO"); }
  const one = rookies.find(p => p.slot === 1), last = rookies.find(p => p.slot === 30);
  assert.ok(one.c[1] > last.c[1] * 2, "No. 1 earns far more than No. 30");
});

test("trades check salary matching and the other team's interest", () => {
  const G = E.newGame(B, "WAS", 3, 11);
  const mine = E.roster(G, "WAS"), theirs = E.roster(G, "BOS");
  // A minimum player for the other team's most valuable player: legal or not, they say no
  theirs.sort((a, b) => E.playerValue(G, b, G.teams.BOS.mode) - E.playerValue(G, a, G.teams.BOS.mode));
  const cheap = mine.slice().sort((a, b) => E.salary(a, 0) - E.salary(b, 0))[0];
  const ev = E.evaluateTrade(G, "BOS", { players: [cheap.id], picks: [] }, { players: [theirs[0].id], picks: [] });
  assert.equal(ev.accept, false); assert.ok(ev.need > 0); assert.equal(ev.sides.length, 2);
  // Giving away a good player for nothing is accepted by the other side
  const best = mine.slice().sort((a, b) => E.playerValue(G, b, "middle") - E.playerValue(G, a, "middle"))[0];
  const gift = E.evaluateTrade(G, "BOS", { players: [best.id], picks: [] }, { players: [], picks: [] });
  assert.ok(gift.gain > 0);
});

test("free agency respects cap room and exceptions", () => {
  const G = E.newGame(B, "WAS", 3, 3); E.playSeason(G); E.simDraft(G); E.startFA(G);
  const room = E.signingRoom(G, "WAS"); assert.ok(room.exceptions.some(e => e.key === "min"));
  const star = E.faPool(G)[0], cap = Math.max(...room.exceptions.map(e => e.max));
  if (star.fa.ask > cap + 1) assert.match(E.offer(G, star.id, star.fa.ask, star.fa.yrs), /at most/);
});
