// ---- Trade lab: deterministic CBA trade validator, AI GM grading, and Mock Deadline Mode (up to 3 chained moves) ----
// Independent of the Be the GM season. Reads data/team_cap.csv, data/trade_values.csv and data/draft_picks.csv.
// Salary matching: 2023 CBA Art. VII 6(j) and 2(e), same math as the Trade machine. Amounts are $M of 2026-27 salary.
(function(){
"use strict";
const PROXY="https://nba-gm-proxy.sreekar-e.workers.dev",MAXMOVES=3,CAP2324=136.021;
const NICK={ATL:"Hawks",BOS:"Celtics",BRK:"Nets",CHO:"Hornets",CHI:"Bulls",CLE:"Cavaliers",DAL:"Mavericks",DEN:"Nuggets",DET:"Pistons",GSW:"Warriors",HOU:"Rockets",IND:"Pacers",LAC:"Clippers",LAL:"Lakers",MEM:"Grizzlies",MIA:"Heat",MIL:"Bucks",MIN:"Timberwolves",NOP:"Pelicans",NYK:"Knicks",OKC:"Thunder",ORL:"Magic",PHI:"76ers",PHO:"Suns",POR:"Trail Blazers",SAC:"Kings",SAS:"Spurs",TOR:"Raptors",UTA:"Jazz",WAS:"Wizards"};
const $=s=>document.querySelector(s),esc=s=>String(s).replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
const N=v=>v===""||v==null||isNaN(+v)?0:+v,r1=v=>Math.round(v*10)/10;
const money=v=>"$"+Math.abs(v).toFixed(1)+"M",sgn=v=>(v>=0?"+":"−")+"$"+Math.abs(v).toFixed(1)+"M",cls=v=>v>=0?"pos":"neg";
const badge=(a,s)=>`<img class="badge" src="img/badges/${a}.svg" alt="" width="${s}" height="${s}" style="width:${s}px;height:${s}px">`;
function parseCSV(t){const rows=t.trim().split("\n").map(l=>{const out=[];let cur="",q=false;for(const c of l.replace(/\r$/,"")){if(c==='"')q=!q;else if(c===","&&!q){out.push(cur);cur=""}else cur+=c}out.push(cur);return out});const h=rows.shift();return rows.map(r=>Object.fromEntries(h.map((k,i)=>[k,r[i]??""])))}
let CAPS={},ASSETS={},BASEOWN={};  // ASSETS[key]={key,name,team,sal,tv,y1,pick}
const L={a:"WAS",b:"PHI",outA:new Set(),outB:new Set(),mock:false,moves:[],grade:null,busy:false,msg:""};
// Ownership and payroll after the committed mock moves
function world(){const own=Object.assign({},BASEOWN),pay={};for(const t in CAPS)pay[t]=CAPS[t].payroll;
  for(const m of L.moves){for(const k of m.outA){own[k]=m.b;if(!ASSETS[k].pick){pay[m.a]-=ASSETS[k].sal;pay[m.b]+=ASSETS[k].sal}}
    for(const k of m.outB){own[k]=m.a;if(!ASSETS[k].pick){pay[m.b]-=ASSETS[k].sal;pay[m.a]+=ASSETS[k].sal}}}
  return{own,pay}}
const status=(c,p)=>p>c.apron2?"over 2nd apron":p>c.apron1?"over 1st apron":p>c.tax?"over tax":p>c.cap?"over cap":"under cap";
// Matching tier is set by where the team lands after the trade
function tier(c,post,pay){return pay<c.cap&&post<=c.cap+0.25?"cap room":post>c.apron2?"2nd apron: 100% match, no aggregation":post>c.apron1?"1st apron: 100% match":"below 1st apron: up to 200% + $250K"}
function rule(team,outs,I,pay){
  const c=CAPS[team],ps=outs.filter(a=>!a.pick),O=ps.reduce((s,a)=>s+a.sal,0),n=ps.length,post=pay-O+I,res={team,O,I,n,pay,post,ok:false,how:"",hard:"",tier:tier(c,post,pay)};
  if(I<=1e-9){res.ok=true;res.how="Only sends salary out, so no matching is needed.";return res}
  const cush=post<=c.apron1?0.25:0,opts=[];
  if(n){opts.push({max:Math.max(...ps.map(a=>a.sal))+cush,how:"standard trade exception (one outgoing salary"+(cush?" + $250K)":", 100% match)"),hard:""});
    if(n>=2&&post<=c.apron2)opts.push({max:O+cush,how:"aggregated salaries"+(cush?" + $250K":", 100% match"),hard:"Hard-capped at the 2nd apron for the season."});
    if(post<=c.apron1)opts.push({max:Math.max(Math.min(2*O+0.25,O+7.5*c.cap/CAP2324),1.25*O+0.25),how:"expanded trade exception",hard:"Hard-capped at the 1st apron for the season."})}
  if(pay<c.cap)opts.push({max:c.cap+0.25-(pay-O),how:"cap room",hard:""});
  if(!opts.length){res.how="Over the cap after the trade and sends no salary back.";return res}
  const ok=opts.filter(o=>I<=o.max+1e-9).sort((x,y)=>x.max-y.max)[0],best=opts.sort((x,y)=>y.max-x.max)[0];res.max=best.max;
  if(ok){res.ok=true;res.how=`Fits the ${ok.how}: can take back up to ${money(ok.max)}.`;res.hard=ok.hard;return res}
  res.how=`Takes back ${money(I)}; the most allowed is ${money(best.max)} (${best.how})${post>c.apron2&&n>=2?". Over the 2nd apron after the trade, so salaries can't be combined":post>c.apron1?". Over the 1st apron after the trade, so no expanded exception":""}.`;return res}
// The deterministic receipt: everything Gemini needs, with the cap math already done
function receipt(a,b,outA,outB,pay){
  const oa=[...outA].map(k=>ASSETS[k]),ob=[...outB].map(k=>ASSETS[k]),sum=(x,f)=>x.reduce((s,v)=>s+(v[f]||0),0);
  const side=(t,outs,ins)=>{const r=rule(t,outs,sum(ins.filter(x=>!x.pick),"sal"),pay[t]),c=CAPS[t],it=x=>({name:x.name,salary:r1(x.sal),tradeValue:r1(x.tv),pick:!!x.pick});
    return{team:t,sends:outs.map(it),receives:ins.map(it),salaryOut:r1(r.O),salaryIn:r1(r.I),payrollBefore:r1(r.pay),payrollAfter:r1(r.post),statusBefore:status(c,r.pay),statusAfter:status(c,r.post),
      tier:r.tier,salaryWorks:r.ok,ruleText:r.how,hardCap:r.hard||null,valueDelta:r1(sum(ins,"tv")-sum(outs,"tv")),thisSeasonDelta:r1(sum(ins,"y1")-sum(outs,"y1"))}};
  const sa=side(a,oa,ob),sb=side(b,ob,oa),legal=sa.salaryWorks&&sb.salaryWorks;
  const verdict=Math.abs(sa.valueDelta)<1?"About even on trade value.":`${NICK[sa.valueDelta>0?a:b]} come out ahead by ${money(Math.abs(sa.valueDelta))} of trade value.`;
  return{asOf:new Date().toISOString().slice(0,10),legal,verdict,sides:[sa,sb]}}
function sideHTML(which){
  const W=world(),team=L[which],other=L[which==="a"?"b":"a"],sel=which==="a"?L.outA:L.outB,locked=which==="a"&&L.mock&&L.moves.length;
  const mine=Object.values(ASSETS).filter(x=>W.own[x.key]===team),pl=mine.filter(x=>!x.pick).sort((x,y)=>y.sal-x.sal),pk=mine.filter(x=>x.pick).sort((x,y)=>x.name.localeCompare(y.name));
  const opts=Object.keys(NICK).sort((x,y)=>NICK[x].localeCompare(NICK[y])).map(k=>`<option value="${k}"${k===team?" selected":""}${k===other?" disabled":""}>${NICK[k]}</option>`).join("");
  const row=x=>`<label class="trow${sel.has(x.key)?" on":""}"><input type="checkbox" data-lab="${which}" data-k="${esc(x.key)}"${sel.has(x.key)?" checked":""}><span class="pname">${esc(x.name)}</span><span class="mono">${x.pick?"pick":money(x.sal)}</span><span class="mono ${cls(x.tv)}">${sgn(x.tv)}</span></label>`;
  return `<div class="tside"><div class="hd">${badge(team,28)}${locked?`<b>${NICK[team]}</b> <span class="chip">locked</span>`:`<select data-labteam="${which}" aria-label="Team ${which.toUpperCase()}">${opts}</select>`}</div>
  <p class="muted" style="font-size:12px">${status(CAPS[team],W.pay[team])} · payroll ${money(W.pay[team])}</p>
  <div class="tcolh"><span></span><span>Sends</span><span>Salary</span><span>TV</span></div><div class="tlist">${pl.map(row).join("")}${pk.map(row).join("")}</div></div>`}
function ledgerHTML(){
  if(!L.mock)return"";const c=CAPS[L.a];let pay=CAPS[L.a].payroll,val=0;
  const rows=L.moves.map((m,i)=>{const s=m.r.sides[0];pay=s.payrollAfter;val+=s.valueDelta;
    return `<tr><td>${i+1}</td><td>${badge(m.b,18)} ${esc(s.sends.map(x=>x.name).join(", ")||"nothing")} for ${esc(s.receives.map(x=>x.name).join(", ")||"nothing")}</td><td class="mono">${money(s.payrollAfter)}</td><td>${s.statusAfter}</td><td class="mono ${cls(s.valueDelta)}">${sgn(s.valueDelta)}</td></tr>`}).join("");
  return `<div class="panel"><b>Deadline ledger: ${NICK[L.a]}, move ${Math.min(L.moves.length+1,MAXMOVES)} of ${MAXMOVES}</b>
  <div class="lbwrap"><table class="stand"><thead><tr><th>#</th><th>Move</th><th>Payroll</th><th>Status</th><th>Value</th></tr></thead><tbody><tr><td>0</td><td class="muted">Start</td><td class="mono">${money(c.payroll)}</td><td>${status(c,c.payroll)}</td><td></td></tr>${rows}</tbody></table></div>
  <p class="muted" style="font-size:13px">Net after ${L.moves.length} move${L.moves.length===1?"":"s"}: payroll ${money(pay)} (${status(c,pay)}), trade value <span class="${cls(val)}">${sgn(val)}</span>.</p></div>`}
function md(t){return esc(t).replace(/\*\*(.+?)\*\*/g,"<b>$1</b>").replace(/\n/g,"<br>")}
function draw(){
  const el=$("#lab");if(!el)return;const W=world(),empty=!L.outA.size&&!L.outB.size;
  const keep=[...el.querySelectorAll(".tlist")].map(x=>x.scrollTop),y=scrollY;
  const r=empty?null:receipt(L.a,L.b,L.outA,L.outB,W.pay);
  const sideBox=s=>`<span>${badge(s.team,18)} <b>${NICK[s.team]}</b>: ${s.salaryWorks?"✓":"✗"} ${esc(s.ruleText)} <span class="muted">Tier: ${s.tier}. ${money(s.payrollBefore)} → ${money(s.payrollAfter)} (${s.statusBefore}${s.statusAfter!==s.statusBefore?" → "+s.statusAfter:""}). Value <span class="${cls(s.valueDelta)}">${sgn(s.valueDelta)}</span>, this season <span class="${cls(s.thisSeasonDelta)}">${sgn(s.thisSeasonDelta)}</span>.${s.hardCap?" "+s.hardCap:""}</span></span>`;
  const done=L.mock&&L.moves.length>=MAXMOVES;
  el.innerHTML=`<section class="panel" aria-labelledby="labh"><p class="eyebrow">Trade lab</p><h2 id="labh" style="margin:0">Verified trade check${L.mock?" · Mock Deadline Mode":""}</h2>
  <p class="muted" style="font-size:14px">Pick two teams and tick what each sends. The salary rules, apron tier and value change are worked out here first; the AI GM then grades only fit, timeline and assets.${L.mock?` Lock in ${NICK[L.a]} and chain up to ${MAXMOVES} moves.`:""}</p>
  <div class="row"><label class="row" style="gap:6px;font-size:14px"><input type="checkbox" id="labmock"${L.mock?" checked":""}> Mock Deadline Mode</label>${L.mock&&L.moves.length?`<button class="btn" id="labundo">Undo last move</button><button class="btn" id="labreset">Start over</button>`:""}${L.mock?`<button class="btn" id="labshare"${L.moves.length?"":" disabled"}>Share Trade Card</button>`:""}</div>
  ${ledgerHTML()}
  ${done?`<p class="muted">All ${MAXMOVES} moves used. Share the card, undo a move, or start over.</p>`:`<div class="tgrid">${sideHTML("a")}${sideHTML("b")}</div>
  ${r?`<div class="verdict ${r.legal?"ok":"no"}"><b>${r.legal?"✓ Legal under the CBA salary rules.":"✗ Not legal as built."}</b> ${esc(r.verdict)}${sideBox(r.sides[0])}${sideBox(r.sides[1])}</div>`:`<p class="muted" style="font-size:13px">Tick at least one player or pick.</p>`}
  <div class="row"><input id="labq" type="text" placeholder="Ask the AI GM something about this trade (optional)" style="flex:1;min-width:200px" class="btn" aria-label="Question for the AI GM"><button class="btn primary" id="labgrade"${!r||L.busy?" disabled":""}>${L.busy?"Grading…":"Grade Verified Trade with AI GM"}</button>${L.mock?`<button class="btn" id="labcommit"${!r||!r.legal?" disabled":""}>Make move ${L.moves.length+1} of ${MAXMOVES}</button>`:""}</div>`}
  ${L.msg?`<p class="muted" style="font-size:13px">${esc(L.msg)}</p>`:""}
  ${L.grade?`<div class="outcome"><p>${L.grade}</p></div>`:""}</section>`;
  el.querySelectorAll(".tlist").forEach((x,i)=>{if(keep[i])x.scrollTop=keep[i]});if(Math.abs(scrollY-y)>1)scrollTo(0,y)}
async function grade(){
  const W=world(),r=receipt(L.a,L.b,L.outA,L.outB,W.pay),q=($("#labq")||{}).value||"";
  const teamContext={note:"Salary matching, apron tiers, payroll and trade values in tradeReceipt are computed deterministically from the site's data. Treat them as verified; do not redo cap arithmetic.",
    priorMoves:L.mock?L.moves.map(m=>m.r.sides[0]):[],tradeReceipt:r};
  const userPrompt=`Grade this verified trade for the ${NICK[L.a]}: basketball fit, timeline alignment and asset strategy for both teams. Start with a letter grade for each side. Don't redo the cap math.${q?" Also: "+q.slice(0,300):""}`;
  L.busy=true;L.grade=null;draw();
  try{const ctl=new AbortController(),to=setTimeout(()=>ctl.abort(),30000);
    const res=await fetch(PROXY,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({userPrompt,teamContext,tradeReceipt:r}),signal:ctl.signal});clearTimeout(to);
    const j=await res.json().catch(()=>({}));
    L.grade=res.ok&&j.reply?md(j.reply):res.status===429?"Too many questions in a minute. Try again shortly.":"The AI GM couldn't answer right now. The salary check above still stands."}
  catch(e){L.grade="The AI GM couldn't be reached. The salary check above still stands."}
  L.busy=false;draw()}
function commit(){const W=world(),r=receipt(L.a,L.b,L.outA,L.outB,W.pay);if(!r.legal||L.moves.length>=MAXMOVES)return;
  L.moves.push({a:L.a,b:L.b,outA:[...L.outA],outB:[...L.outB],r});L.outA=new Set();L.outB=new Set();L.grade=null;L.msg=`Move ${L.moves.length} done.`;draw()}
// Re-run moves from scratch (after undo, or when restoring a shared link); stops at the first one that no longer checks out
function replay(list){L.moves=[];for(const m of list.slice(0,MAXMOVES)){const W=world();if(!CAPS[m.b]||m.b===L.a)break;
  const oa=m.outA.filter(k=>ASSETS[k]&&W.own[k]===L.a),ob=m.outB.filter(k=>ASSETS[k]&&W.own[k]===m.b);if(!oa.length&&!ob.length)break;
  const r=receipt(L.a,m.b,new Set(oa),new Set(ob),W.pay);if(!r.legal)break;L.moves.push({a:L.a,b:m.b,outA:oa,outB:ob,r})}}
const enc=o=>btoa(unescape(encodeURIComponent(JSON.stringify(o)))).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
const dec=s=>JSON.parse(decodeURIComponent(escape(atob(s.replace(/-/g,"+").replace(/_/g,"/")))));
function share(){
  const url=location.origin+location.pathname+"#sim="+enc({a:L.a,m:L.moves.map(m=>[m.b,m.outA,m.outB])});
  let pay=CAPS[L.a].payroll,val=0;const lines=L.moves.map((m,i)=>{const s=m.r.sides[0];pay=s.payrollAfter;val+=s.valueDelta;
    return `${i+1}. Send ${s.sends.map(x=>x.name).join(", ")||"nothing"} to the ${NICK[m.b]} for ${s.receives.map(x=>x.name).join(", ")||"nothing"} (${sgn(s.valueDelta)})`});
  const txt=`My ${NICK[L.a]} trade deadline on The Second Apron\n${lines.join("\n")}\nPayroll ${money(CAPS[L.a].payroll)} → ${money(pay)} (${status(CAPS[L.a],pay)}) · trade value ${sgn(val)}\nEvery move checked against the CBA salary rules.\n${url}`;
  const ok=()=>{L.msg="Trade card copied. Paste it anywhere.";draw()},fail=()=>{L.msg="";draw();const el=$("#lab section");el.insertAdjacentHTML("beforeend",`<pre class="sharebox">${esc(txt)}</pre>`)};
  if(navigator.clipboard&&navigator.clipboard.writeText)navigator.clipboard.writeText(txt).then(ok,fail);else fail()}
document.addEventListener("change",e=>{const t=e.target;if(!t.closest("#lab"))return;
  if(t.id==="labmock"){L.mock=t.checked;if(!L.mock){L.moves=[]}L.grade=null;L.msg="";draw();return}
  if(t.dataset.labteam){const w=t.dataset.labteam;L[w]=t.value;(w==="a"?L.outA:L.outB).clear();L.grade=null;draw();return}
  if(t.dataset.lab){const s=t.dataset.lab==="a"?L.outA:L.outB;t.checked?s.add(t.dataset.k):s.delete(t.dataset.k);L.grade=null;draw()}});
document.addEventListener("click",e=>{const b=e.target.closest("#lab button");if(!b)return;
  if(b.id==="labgrade")grade();else if(b.id==="labcommit")commit();else if(b.id==="labshare")share();
  else if(b.id==="labundo"){replay(L.moves.slice(0,-1).map(m=>({b:m.b,outA:m.outA,outB:m.outB})));L.msg="";L.grade=null;draw()}
  else if(b.id==="labreset"){L.moves=[];L.outA.clear();L.outB.clear();L.msg="";L.grade=null;draw()}});
(async function(){
  try{const [cc,tv,dp]=await Promise.all(["team_cap","trade_values","draft_picks"].map(n=>fetch(`data/${n}.csv`).then(r=>r.ok?r.text():"")));
    parseCSV(cc).forEach(r=>CAPS[r.Team]={payroll:N(r.payroll_m),cap:N(r.cap_m),tax:N(r.tax_m),apron1:N(r.apron1_m),apron2:N(r.apron2_m)});
    parseCSV(tv).forEach(r=>{if(!CAPS[r.Team])return;const k=r.Player+"|"+r.Team;ASSETS[k]={key:k,name:r.Player,team:r.Team,sal:N(r.salary_2026_27_m),tv:N(r.trade_value_m),y1:N(r.sv_y1)};BASEOWN[k]=r.Team});
    if(dp)parseCSV(dp).forEach(r=>{if(!CAPS[r.owner]||N(r.value_m)<0.05)return;const k=r.pick_id;ASSETS[k]={key:k,name:`${r.year} ${NICK[r.original_team]||r.original_team} ${r.round==="1"?"1st":"2nd"}${r.swap_with?" swap":""}`,team:r.owner,sal:0,tv:N(r.value_m),y1:0,pick:true};BASEOWN[k]=r.owner});
  }catch(e){return}
  if(!Object.keys(CAPS).length)return;
  try{const t=localStorage.getItem("myTeam");if(t&&CAPS[t]){L.a=t;if(L.b===t)L.b=t==="PHI"?"WAS":"PHI"}}catch(e){}
  if(location.hash.startsWith("#sim=")){try{const s=dec(location.hash.slice(5));if(CAPS[s.a]){L.a=s.a;L.mock=true;replay((s.m||[]).map(x=>({b:x[0],outA:x[1]||[],outB:x[2]||[]})));
    if(L.moves.length){L.b=L.moves[L.moves.length-1].b;L.msg=`Restored ${L.moves.length} shared move${L.moves.length===1?"":"s"}.`}}}catch(e){}
    draw();setTimeout(()=>{const el=$("#lab");if(el)el.scrollIntoView()},300);return}
  draw()})();
})();
