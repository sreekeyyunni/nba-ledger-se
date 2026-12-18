// Tests for Style lab's film tags (site/js/filmtags.js) and math (site/js/pages/stylelab-model.js).
// Run: node --test (repo root)   (standard library only)
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { cleanPlay, normalize, fromFilmRoom, filmProfile, filmWeight, blend, clipsFor, watchUrl, embedUrl } from "../site/js/filmtags.js";
import { ridge, buildModel } from "../site/js/pages/stylelab-model.js";

const play = o => ({ clip_url: "https://www.youtube.com/watch?v=yhtpbE_39yk", game_id: "g1", date: "2026-12-16", ts: 83, off_team: "DEN", def_team: "LAL",
  play_type: "post_up", coverage: "switch", player: "Nikola Jokic", screener: null, shooter: "Nikola Jokic", result: "make", confidence: 0.82, ...o });

test("cleanPlay keeps the agreed format and drops bad rows", () => {
  const p = cleanPlay(play());
  assert.equal(p.play_type, "post_up"); assert.equal(p.video, "yhtpbE_39yk"); assert.equal(p.coverage, "switch");
  assert.equal(cleanPlay(play({ confidence: 0.5 })), null, "under 0.6 is skipped");
  assert.equal(cleanPlay(play({ play_type: "dunk" })), null);
  assert.equal(cleanPlay(play({ off_team: "Denver" })), null);
  assert.equal(cleanPlay(play({ coverage: "tag" })).coverage, null);
  assert.equal(cleanPlay(play({ clip_url: "javascript:alert(1)" })).clip_url, "", "only https links");
});

test("film_tags.json wins; Film room is the fallback", () => {
  const fr = { updated_at: "x", plays: [{ team: "BOS", play_type: "spot-up", result: "made jumper", players_involved: ["Jayson Tatum"], video_url: "https://www.youtube.com/watch?v=yhtpbE_39yk", published: "2026-12-17T06:02:33+00:00", why_it_worked_or_failed: "open" },
    { team: "BOS", play_type: "P&R", result: "turnover", players_involved: ["A", "B"], video_url: "https://www.youtube.com/watch?v=yhtpbE_39yk" }] };
  assert.equal(normalize({ plays: [play()] }, fr).source, "film_tags");
  const n = normalize({ plays: [] }, fr);
  assert.equal(n.source, "film_room"); assert.equal(n.plays.length, 2);
  assert.equal(n.plays[0].play_type, "spot_up"); assert.equal(n.plays[1].result, "turnover"); assert.equal(n.plays[1].screener, "B");
  assert.equal(normalize(null, null).source, "none");
});

test("the real film_room.json maps cleanly", () => {
  const fr = JSON.parse(readFileSync(new URL("../data/film_room.json", import.meta.url)));
  const ps = fromFilmRoom(fr);
  assert.ok(ps.length >= Math.floor(fr.plays.length * 0.9), ps.length + " of " + fr.plays.length);
});

test("film profile is shrunk toward the league and film never outweighs stats", () => {
  const plays = [];
  for (let i = 0; i < 20; i++) plays.push(cleanPlay(play({ ts: i })));
  for (let i = 0; i < 20; i++) plays.push(cleanPlay(play({ off_team: "BOS", play_type: "spot_up", player: "Jayson Tatum", ts: i })));
  const pr = filmProfile(plays);
  assert.ok(pr.DEN.z.post > 0 && pr.BOS.z.post < 0); assert.ok(pr.BOS.z.shooter > 0);
  assert.equal(filmWeight(0), 0); assert.ok(filmWeight(40) === 0.5 && filmWeight(1e6) === 0.5);
  const b = blend({ post: 0, shooter: 0, rimprot: 1 }, pr.DEN);
  assert.ok(b.fp.post > 0 && b.fp.post <= 0.5 * 2.5); assert.equal(b.fp.rimprot, 1, "stat-only roles unchanged");
});

test("clip links carry the timestamp", () => {
  const p = cleanPlay(play());
  assert.equal(watchUrl(p), "https://www.youtube.com/watch?v=yhtpbE_39yk&t=83s");
  assert.match(embedUrl(p), /youtube-nocookie\.com\/embed\/yhtpbE_39yk\?.*start=83/);
  assert.equal(clipsFor([p, p], { team: "DEN", role: "post" }).length, 1, "same clip moment once");
  assert.equal(clipsFor([p], { player: "Nikola Jokic" }).length, 1);
});

test("ridge recovers a clean slope", () => {
  const rows = [], y = [];
  for (let i = 0; i < 30; i++) { const a = (i % 7) - 3, b = (i % 5) - 2; rows.push({ a, b }); y.push(2 * a); }
  const f = ridge(rows, y, ["a", "b"], 0.001);
  assert.ok(Math.abs(f.beta.a - 2) < 0.01 && Math.abs(f.beta.b) < 0.01 && f.R2 > 0.999);
});

// A tiny StyleFit stand-in: two teams' worth of roles, enough to exercise the model.
function fakeSF() {
  const roles = ["creator", "shooter", "rim", "playmaker", "roller", "rebounder", "rimprot", "post", "disruptor"].map(k => ({ k, w: 1 }));
  const teams = ["AAA", "BBB", "CCC", "DDD"], calls = [];
  const g = t => { const i = teams.indexOf(t), o = {}; roles.forEach((R, j) => o[R.k] = ((i * 3 + j) % 5) - 2); return o; };
  const prof = { "Star Guard": { mp: 900, projMp: 2600, scores: { creator: 1.0 } }, "Bench Guard": { mp: 200, projMp: 400, scores: { creator: 1.8 } } };
  return { calls, roles, roster: t => t === "AAA" ? ["Star Guard", "Bench Guard"] : ["x" + t], has: () => true,
    balance: (t, opt) => { calls.push(opt); return { score: 50, gaps: g(t) }; }, trade: () => null,
    profile: n => prof[n] ? { name: n, ...prof[n], scores: Object.fromEntries(roles.map(R => [R.k, prof[n].scores[R.k] || 0])) } : null };
}

test("model: rim protection without team defense, minutes-weighted leader", () => {
  const SF = fakeSF(), names = { AAA: "A", BBB: "B", CCC: "C", DDD: "D" };
  const REC = { AAA: { w: 10, l: 5 }, BBB: { w: 5, l: 10 }, CCC: { w: 8, l: 7 }, DDD: { w: 7, l: 8 } };
  const NET = { AAA: 4, BBB: -4, CCC: 1, DDD: -1 };
  const m = buildModel({ SF, TV: {}, REC, SUM: {}, NET, names, film: { plays: [] } });
  assert.equal(m.teams.length, 4);
  assert.ok(SF.calls.some(o => o && o.noTeamDefense), "fingerprint asks StyleFit for player-only rim protection");
  assert.equal(m.roleLeader("AAA", "creator").name, "Star Guard", "starter's minutes beat a bench player's higher score");
  assert.ok(Math.abs(m.dNet(m.FP.AAA, { ...m.FP.AAA, shooter: m.FP.AAA.shooter + 100 })) <= 5, "capped at 5");
});

test("Film room's richer fields carry over", () => {
  const [p] = fromFilmRoom({ plays: [{ team: "DEN", play_type: "P&R", result: "dunk", players_involved: ["Jamal Murray", "Nikola Jokic"], video_url: "https://www.youtube.com/watch?v=yhtpbE_39yk",
    action: "pnr_roll", ts: 41.5, coverage: "drop", screener: "Nikola Jokic", shooter: "Nikola Jokic", outcome: "make", def_team: "LAL", confidence: 0.9 }] });
  assert.equal(p.play_type, "pnr_roll"); assert.equal(p.ts, 41.5); assert.equal(p.coverage, "drop"); assert.equal(p.def_team, "LAL");
  assert.equal(fromFilmRoom({ plays: [{ team: "DEN", play_type: "iso", result: "made", players_involved: ["A"], video_url: "https://www.youtube.com/watch?v=yhtpbE_39yk", action: "iso", confidence: 0.3 }] }).length, 0, "low confidence dropped");
});
