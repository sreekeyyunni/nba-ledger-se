// Unit tests for site/js/cba.js, the shared salary-cap and trade rules. Run: node --test (repo root)
// Standard library only (node:test), no packages. Lines are the 2026-27 ones in data/team_cap.csv.
"use strict";
const test=require("node:test"),assert=require("node:assert/strict");
const CBA=require("../site/js/cba.js");
const L={cap:164.961,tax:200.428,apron1:209.015,apron2:221.686};
const near=(a,b,msg)=>assert.ok(Math.abs(a-b)<1e-6,`${msg||""} ${a} vs ${b}`);

test("status follows the lines",()=>{
  assert.equal(CBA.status(L,150),"under cap");
  assert.equal(CBA.status(L,170),"over cap");
  assert.equal(CBA.status(L,205),"over tax");
  assert.equal(CBA.status(L,215),"over 1st apron");
  assert.equal(CBA.status(L,230),"over 2nd apron");
  assert.equal(CBA.status(L,L.cap),"under cap","exactly at a line is not over it");
});

test("sending salary out only needs no match",()=>{
  const r=CBA.match(L,230,[30],0);
  assert.ok(r.ok);assert.equal(r.exception,"none");near(r.post,200);
});

test("expanded exception: 200% + $250K for small salaries",()=>{
  near(CBA.expandedMax(5,L.cap),10.25);
  const r=CBA.match(L,180,[5],10.2);assert.ok(r.ok);assert.equal(r.exception,"expanded");
  assert.match(r.hard,/1st apron/);
  assert.ok(!CBA.match(L,180,[5],10.3).ok);
});

test("expanded exception: outgoing + $7.5M grown with the cap in the middle band",()=>{
  near(CBA.expandedMax(15,L.cap),15+7.5*L.cap/CBA.CAP_2324);
});

test("expanded exception: 125% + $250K for big salaries",()=>{
  near(CBA.expandedMax(50,L.cap),62.75);
});

test("over the 1st apron after the trade: 100% match, no cushion, no expanded",()=>{
  const r=CBA.match(L,212,[20],20.1);
  assert.ok(!r.ok);near(r.max,20);assert.equal(r.tier,"1st apron: 100% match");
  assert.match(r.how,/expanded exception is off the table/);
  assert.ok(CBA.match(L,212,[20],20).ok);
});

test("at or under the 1st apron the standard exception gets the $250K cushion",()=>{
  const r=CBA.match(L,190,[20],20.25);assert.ok(r.ok);
  // 20.25 fits both standard (20.25) and expanded; the smallest fitting exception is reported
  assert.equal(r.exception,"standard");assert.equal(r.hard,"");
});

test("over the 2nd apron after the trade: salaries can't be aggregated",()=>{
  const r=CBA.match(L,235,[10,10],15);
  assert.ok(!r.ok);near(r.max,10);assert.match(r.how,/can't combine salaries/);
  assert.equal(r.tier,"2nd apron: 100% match, no aggregation");
  const ok=CBA.match(L,215,[10,10],20);assert.ok(ok.ok);assert.equal(ok.exception,"aggregated");assert.match(ok.hard,/2nd apron/);
});

test("cap room: absorb up to room + $250K",()=>{
  const r=CBA.match(L,140,[],25.2);
  assert.ok(r.ok);assert.equal(r.exception,"room");assert.equal(r.tier,"cap room");
  assert.ok(!CBA.match(L,140,[],25.3).ok);
});

test("over the cap with nothing going out can't take salary",()=>{
  const r=CBA.match(L,180,[],5);assert.ok(!r.ok);assert.match(r.how,/sends no salary back/);
});

test("failure text names the incoming and the most allowed",()=>{
  const r=CBA.match(L,180,[5],20);
  assert.equal(r.how,"Takes back $20.0M but the most it can take is $10.3M (expanded trade exception).");
});

test("Stepien flags only gaps the trade creates",()=>{
  const all=new Set([2027,2028,2029,2030,2031,2032,2033]);
  assert.equal(CBA.stepien(all,new Set([2027,2029,2030,2031,2032,2033])),null,"one missing year is fine");
  assert.match(CBA.stepien(all,new Set([2027,2030,2031,2032,2033])),/2028 or 2029/);
  assert.equal(CBA.stepien(new Set([2031]),new Set([2031])),null,"already short before the trade");
});

test("tax bill bands",()=>{
  assert.equal(CBA.taxBill(0),0);assert.equal(CBA.taxBill(-3),0);
  near(CBA.taxBill(5,5.7),7.5);
  near(CBA.taxBill(10,5),5*1.5+5*1.75);
  near(CBA.taxBill(25,5),5*(1.5+1.75+2.5+3.25+3.75));
  near(CBA.taxBill(10,5,true),5*2.5+5*2.75);
});
