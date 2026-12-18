// TradeCheck: deterministic NBA trade check for any number of teams (used by warroom.html).
// Salary matching and apron rules come from cba.js (shared with the Trade lab, Trade grader, AI GM and Trade machine); amounts in $M of 2026-27 salary, payrolls from data/team_cap.csv, values from data/trade_values.csv.
// TradeCheck.load() fetches the data; TradeCheck.evaluate(moves) grades a deal; TradeCheck.fill(moves) adds salary filler.
(function(){
"use strict";
const N=v=>v===""||v==null||isNaN(+v)?0:+v,r1=v=>Math.round(v*10)/10;
const money=CBA.money;
// Same letter scale as the Trade grader: net trade value in minus out, $M
const SCALE=[[40,"A+"],[25,"A"],[15,"A−"],[8,"B+"],[3,"B"],[-3,"B−"],[-8,"C+"],[-15,"C"],[-25,"C−"],[-40,"D"]];
const letter=net=>{for(const [t,g] of SCALE)if(net>=t)return g;return"F"};
const norm=s=>String(s||"").normalize("NFKD").replace(/[̀-ͯ]/g,"").toLowerCase().replace(/[.']/g,"").replace(/[^a-z0-9 ]+/g," ").replace(/\b(jr|sr|ii|iii|iv)\b/g,"").replace(/\s+/g," ").trim();
const T={CAPS:{},PLAYERS:{},BYTEAM:{},ready:false,letter,money,norm,parseCSV};
T.load=async function(){
  const get=n=>fetch(`data/${n}.csv`).then(r=>r.ok?r.text():"").catch(()=>"");
  const [cc,tv]=await Promise.all([get("team_cap"),get("trade_values")]);
  parseCSV(cc).forEach(r=>{if(r.Team)T.CAPS[r.Team]={payroll:N(r.payroll_m),cap:N(r.cap_m),tax:N(r.tax_m),apron1:N(r.apron1_m),apron2:N(r.apron2_m)}});
  parseCSV(tv).forEach(r=>{if(!r.Player||!T.CAPS[r.Team])return;const p={name:r.Player,team:r.Team,sal:N(r.salary_2026_27_m),tv:N(r.trade_value_m),y1:N(r.sv_y1),yrs:N(r.years_left),age:N(r.Age)};
    T.PLAYERS[norm(r.Player)]=T.PLAYERS[norm(r.Player)]||p;(T.BYTEAM[r.Team]=T.BYTEAM[r.Team]||[]).push(p)});
  T.ready=Object.keys(T.CAPS).length>0&&Object.keys(T.PLAYERS).length>0;return T.ready};
T.player=name=>T.PLAYERS[norm(name)]||null;
T.status=CBA.status;
// Can `team`, sending player salaries `outs` ($M list) and taking back `I`, make the trade work? (rules in cba.js)
T.rule=function(team,outs,I,pay){const c=T.CAPS[team];return Object.assign({team},CBA.match(c,pay==null?c.payroll:pay,outs,I))};
// Smallest extra outgoing salary (one more player) that makes the side legal, or null if none up to $60M
function shortfall(team,outs,I,pay){if(T.rule(team,outs,I,pay).ok)return 0;let lo=0,hi=60;if(!T.rule(team,outs.concat([hi]),I,pay).ok)return null;
  for(let k=0;k<30;k++){const m=(lo+hi)/2;T.rule(team,outs.concat([m]),I,pay).ok?hi=m:lo=m}return hi}
// moves: [{player, from, to}] (player names as in trade_values.csv). Unknown players are skipped and listed.
T.evaluate=function(moves){
  const live=[],unknown=[];
  for(const m of moves||[]){const p=T.player(m.player);if(!p||!T.CAPS[m.to]||p.team===m.to){unknown.push(m.player);continue}live.push({p,from:p.team,to:m.to})}
  const teams=[...new Set(live.flatMap(m=>[m.from,m.to]))];
  const sides=teams.map(t=>{const c=T.CAPS[t],gets=live.filter(m=>m.to===t).map(m=>m.p),gives=live.filter(m=>m.from===t).map(m=>m.p);
    const I=gets.reduce((s,p)=>s+p.sal,0),r=T.rule(t,gives.map(p=>p.sal),I,c.payroll),vin=gets.reduce((s,p)=>s+p.tv,0),vout=gives.reduce((s,p)=>s+p.tv,0),net=vin-vout;
    const need=r.ok?0:shortfall(t,gives.map(p=>p.sal),I,c.payroll);
    return{team:t,gets,gives,salaryIn:r1(I),salaryOut:r1(r.O),payrollBefore:r1(c.payroll),payrollAfter:r1(r.post),statusBefore:T.status(c,c.payroll),statusAfter:T.status(c,r.post),
      tier:r.tier,salaryWorks:r.ok,ruleText:r.how,hardCap:r.hard||null,valueIn:r1(vin),valueOut:r1(vout),valueDelta:r1(net),
      thisSeasonDelta:r1(gets.reduce((s,p)=>s+p.y1,0)-gives.reduce((s,p)=>s+p.y1,0)),grade:letter(net),needMore:need==null?null:r1(need)}});
  sides.sort((a,b)=>b.valueDelta-a.valueDelta);
  const legal=sides.length>=2&&sides.every(s=>s.salaryWorks);
  const verdict=sides.length<2?"Add a player going each way to grade it.":Math.abs(sides[0].valueDelta-sides[sides.length-1].valueDelta)<4?"Close to even on trade value.":`The ${sides[0].team} side wins it on trade value.`;
  return{asOf:new Date().toISOString().slice(0,10),legal,verdict,unknown,sides}};
// Salary filler `team` could add so its side works: 1 to 3 players it doesn't mind moving (small trade value
// either way, no max-contract stars), the least extra salary and value first. Each option is re-checked with T.rule.
T.fillers=function(team,side,exclude){const c=T.CAPS[team];if(!c||!T.BYTEAM[team]||side.salaryWorks)return[];const ex=new Set((exclude||[]).map(norm));
  const outs=side.gives.map(p=>p.sal),I=side.salaryIn,need=side.needMore||0;
  const pool=T.BYTEAM[team].filter(p=>!ex.has(norm(p.name))&&Math.abs(p.tv)<15&&p.sal<35&&p.sal>0.5).sort((a,b)=>Math.abs(a.tv)-Math.abs(b.tv)).slice(0,12);
  const opts=[],add=g=>{const sal=g.reduce((s,p)=>s+p.sal,0);if(T.rule(team,outs.concat(g.map(p=>p.sal)),I,c.payroll).ok)
    opts.push({players:g,sal,score:Math.max(0,sal-need)+0.5*g.reduce((s,p)=>s+Math.abs(p.tv),0)+3*(g.length-1)})};
  for(let i=0;i<pool.length;i++){add([pool[i]]);for(let j=i+1;j<pool.length;j++){add([pool[i],pool[j]]);for(let k=j+1;k<pool.length;k++)add([pool[i],pool[j],pool[k]])}}
  return opts.sort((a,b)=>a.score-b.score).slice(0,3)};
// Add the best filler for each side that fails, up to 3 rounds (filler can break the other side). Returns new moves.
T.fill=function(moves){let mv=(moves||[]).slice();
  for(let round=0;round<3;round++){const e=T.evaluate(mv),bad=e.sides.filter(s=>!s.salaryWorks);if(!bad.length)break;let added=false;
    for(const s of bad){const partner=(e.sides.find(x=>x.team!==s.team&&s.gets.some(p=>x.gives.includes(p)))||e.sides.find(x=>x.team!==s.team)||{}).team;
      const f=T.fillers(s.team,s,mv.map(m=>m.player))[0];if(f&&partner){f.players.forEach(p=>mv.push({player:p.name,from:s.team,to:partner,filler:true}));added=true}}
    if(!added)break}
  return mv};
window.TradeCheck=T;
})();
