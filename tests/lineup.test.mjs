// Unit tests for site/js/lineup-model.js (Lineup lab). Run: node --test (repo root)
// Standard library only. Loads the real data/ files through a fetch stand-in, plus csv.js and fit.js.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const site = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "site");
let hide = new Set();
globalThis.window = globalThis;
globalThis.document = { dispatchEvent() {} };
globalThis.Event = class { constructor(t) { this.type = t; } };
globalThis.fetch = async u => {
  const p = path.join(site, u), name = path.basename(u, ".csv");
  return fs.existsSync(p) && !hide.has(name) ? { ok: true, text: async () => fs.readFileSync(p, "utf8") } : { ok: false };
};
(0, eval)(fs.readFileSync(path.join(site, "js/csv.js"), "utf8"));
(0, eval)(fs.readFileSync(path.join(site, "js/fit.js"), "utf8"));
const { loadModel, label } = await import(path.join(site, "js/lineup-model.js"));
const M = await loadModel();
const P = Object.values(M.players).filter(p => p.mp >= 300);
const by = (f, n) => P.filter(f).sort((a, b) => (b.o + b.d) - (a.o + a.d)).slice(0, n).map(p => p.name);

test("every team gets a full projected starting five", () => {
  const L = M.leagueStarters();
  assert.equal(L.length, 30);
  L.forEach(r => { assert.equal(r.names.length, 5); assert.ok(Number.isFinite(r.net)); assert.ok(r.chem >= 0 && r.chem <= 100); });
  assert.ok(L[0].net < 20 && L[29].net > -20, "starting fives stay in a believable range");
});

test("net rating is offense minus defense and wins pace follows it", () => {
  const r = M.project(M.starters.BOS);
  assert.ok(Math.abs(r.net - (r.ortg - r.drtg)) < 1e-9);
  assert.equal(r.wins, Math.max(5, Math.min(77, Math.round(41 + 2.7 * r.net))));
});

test("five centers pay for the crowded paint and the spacing", () => {
  const r = M.project(by(p => p.group === "big", 5));
  const keys = r.terms.map(t => t.k);
  assert.ok(keys.includes("crowd") && keys.includes("spacing"));
  assert.ok(r.fitO < -3, "offensive fit well below zero: " + r.fitO);
});

test("five small guards pay on the glass and at the rim", () => {
  const r = M.project(by(p => /^(PG|SG)$/.test(p.pos), 5));
  assert.ok(r.fitD < -1, "defensive fit below zero: " + r.fitD);
});

test("fit never moves a lineup more than 9 points", () => {
  for (let i = 0; i < 200; i++) {
    const five = [...P].sort(() => Math.random() - 0.5).slice(0, 5).map(p => p.name);
    const r = M.project(five);
    assert.ok(Math.abs(r.fitO + r.fitD) <= 9 + 1e-9);
    r.pairs.forEach(p => assert.ok(p.v >= -3 && p.v <= 3));
  }
});

test("best possible five is at least as good as the starters", () => {
  const b = M.bestFive("WAS"), s = M.project(M.starters.WAS);
  assert.ok(b.net >= s.net - 1e-9);
  assert.ok(b.names.every(n => M.players[n].team === "WAS"));
});

test("suggestions rank by net and respect the salary limit", () => {
  const five = M.starters.NYK.slice(0, 4).concat([null]);
  const s = M.suggest(five, 4, { maxSalary: 5, limit: 5 });
  assert.ok(s.length > 0);
  s.forEach((x, i) => { assert.ok(M.players[x.name].salary <= 5); if (i) assert.ok(x.net <= s[i - 1].net); });
});

test("labels read the number", () => {
  assert.equal(label(12), "Title-level unit");
  assert.equal(label(0), "Average unit");
  assert.equal(label(-8), "Lottery unit");
});

test("page still works when player impact or styles fail to load", async () => {
  hide = new Set(["player_impact"]);
  const A = await loadModel();
  assert.ok(A.warn.length);
  assert.equal(A.leagueStarters().length, 30);
  hide = new Set(["player_styles"]);
  const B = await loadModel();
  const r = B.project(M.starters.BOS);
  assert.equal(r.chem, null);
  hide = new Set();
});
