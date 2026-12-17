// ---- 5-Year Cap & Pick Sandbox: deterministic 2026-27 to 2030-31 cap projection, apron triggers, repeater tax,
// first-round pick ownership 2027-2033 and a Stepien rule check on pick trades. Reads data/team_cap.csv, data/contracts_clean.csv,
// data/trade_values.csv, data/cap_sheet.csv and data/draft_picks.csv. All amounts in $M.
(function(){
"use strict";
const PROXY="https://nba-gm-proxy.sreekar-e.workers.dev";
const SEASONS=["2026-27","2027-28","2028-29","2029-30","2030-31"],DRAFTS=[2027,2028,2029,2030,2031,2032,2033];
const NICK={ATL:"Hawks",BOS:"Celtics",BRK:"Nets",CHO:"Hornets",CHI:"Bulls",CLE:"Cavaliers",DAL:"Mavericks",DEN:"Nuggets",DET:"Pistons",GSW:"Warriors",HOU:"Rockets",IND:"Pacers",LAC:"Clippers",LAL:"Lakers",MEM:"Grizzlies",MIA:"Heat",MIL:"Bucks",MIN:"Timberwolves",NOP:"Pelicans",NYK:"Knicks",OKC:"Thunder",ORL:"Magic",PHI:"76ers",PHO:"Suns",POR:"Trail Blazers",SAC:"Kings",SAS:"Spurs",TOR:"Raptors",UTA:"Jazz",WAS:"Wizards"};
const $=s=>document.querySelector(s),esc=s=>String(s).replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
const N=v=>v===""||v==null||isNaN(+v)?0:+v,r1=v=>Math.round(v*10)/10,money=v=>(v<0?"−":"")+"$"+Math.abs(v).toFixed(1)+"M";
const badge=(a,s)=>`<img class="badge" src="img/badges/${a}.svg" alt="" width="${s}" height="${s}" style="width:${s}px;height:${s}px">`;
function parseCSV(t){const rows=t.trim().split("\n").map(l=>{const out=[];let cur="",q=false;for(const c of l.replace(/\r$/,"")){if(c==='"')q=!q;else if(c===","&&!q){out.push(cur);cur=""}else cur+=c}out.push(cur);return out});const h=rows.shift();return rows.map(r=>Object.fromEntries(h.map((k,i)=>[k,r[i]??""])))}
let CAP0=null,CON=[],TV={},DEAD={},PICKS=[];
const D={team:"WAS",growth:7,po:true,to:true,rook:true,vets:false,b:"PHI",sendP:new Set(),getP:new Set(),moves:[],audit:null,busy:false,msg:""};
// ---- Cap lines: the cap rises by the growth setting, never more than 10% a year (CBA smoothing); tax and aprons move with it ----
function lines(){const g=Math.min(Math.max(D.growth,0),10)/100;return SEASONS.map((s,i)=>{const k=Math.pow(1+g,i);return{s,cap:CAP0.cap*k,tax:CAP0.tax*k,a1:CAP0.apron1*k,a2:CAP0.apron2*k,min:2.0*k}})}
// Luxury tax (CBA Art. VII 12): brackets of ~$5.7M (scaled with the cap); repeaters pay $1 more per bracket
function taxBill(over,step,rep){if(over<=0)return 0;const base=rep?[2.5,2.75,3.5,4.25]:[1.5,1.75,2.5,3.25];let bill=0,i=0;while(over>0){const b=Math.min(step,over);bill+=b*(i<4?base[i]:base[3]+0.5*(i-3));over-=b;i++}return bill}
// ---- Payroll per season with option and re-signing assumptions ----
function project(team){
  const L=lines(),rows=CON.filter(c=>c.team===team),per=SEASONS.map(()=>({sal:0,n:0,holds:0,nh:0,names:[]}));
  for(const c of rows){let gone=false,last=-1;
    SEASONS.forEach((s,i)=>{if(gone)return;const v=c.y[i];if(!v)return;const o=c.opt[s];
      if((o==="PO"&&!D.po)||(o==="TO"&&!D.to)){gone=true;return}per[i].sal+=v;per[i].n++;last=i});
    // Expiring before 2030-31 (or option declined): rookie-scale players with positive value get a QO / extension; veterans with positive value can be re-signed
    const tv=TV[c.name+"|"+team];if(last<0||last>=SEASONS.length-1||!tv||tv.tv<=0)continue;
    const ext=tv.rookie?D.rook:D.vets;if(!ext)continue;
    for(let i=last+1;i<SEASONS.length;i++){const amt=tv.rookie?Math.min(0.25*L[i].cap,Math.max(c.y[last]*1.75,0.08*L[i].cap)):Math.min(0.35*L[i].cap,c.y[last]);per[i].holds+=amt;per[i].nh++;if(i===last+1)per[i].names.push(c.name)}}
  let prior=[];
  return L.map((l,i)=>{const p=per[i],dead=DEAD[team+"|"+l.s]||0,fill=Math.max(0,13-p.n-p.nh)*l.min,total=p.sal+p.holds+dead+fill;
    const taxpayer=total>l.tax,rep=prior.slice(-4).filter(Boolean).length>=3; // repeater: taxpayer in 3 of the previous 4 projected seasons
    const bill=taxBill(total-l.tax,5.685*l.cap/CAP0.cap,rep&&taxpayer);prior.push(taxpayer);
    const st=total>l.a2?"over 2nd apron":total>l.a1?"over 1st apron":taxpayer?"over tax":total>l.cap?"over cap":"under cap";
    const limits=total>l.a2?"No salary aggregation, no cash in trades, no taxpayer MLE, can't trade a pick 7 drafts out":total>l.a1?"Takes back at most 100% of outgoing salary, no non-taxpayer MLE, no sign-and-trade acquisitions":"";
    return{...l,committed:p.sal,holds:p.holds,ext:p.names,dead,fill,total,room:l.cap-total,st,taxpayer,repeater:rep&&taxpayer,bill,limits,over2:total>l.a2}})}
// ---- First-round picks: who holds which 2027-2033 firsts, after any sandbox pick trades ----
// Swap rights (swap_with set) don't take a pick away, so they don't count for the Stepien rule.
function owner(p){let o=p.owner;for(const m of D.moves){if(m.give.includes(p.id))o=m.b;if(m.get.includes(p.id))o=m.a}return o}
const firsts=()=>PICKS.filter(p=>p.round===1&&!p.swap);
function sure(team,y,extraOut,extraIn){let ok=false,risk=false;
  for(const p of firsts()){if(p.year!==y)continue;let o=owner(p);if(extraOut&&extraOut.has(p.id))o="_";if(extraIn&&extraIn.has(p.id))o=team;
    if(o===team){if(p.p>=0.995)ok=true;else risk=true}
    else if(p.orig===team&&p.p<0.995)risk=true}  // own pick owed with protection: may come back, but not for certain
  return{ok,risk}}
// Stepien rule (CBA Art. VII 8(e)): no trade may leave a team without a first-round pick in two consecutive future drafts.
// Protected picks owed out count as possibly gone. Gaps already in the data (pools, conditional picks) are shown but only gaps the trade creates block it.
function gaps(team,o,i){const g=[];for(let k=0;k<DRAFTS.length-1;k++){const y=DRAFTS[k];if(!sure(team,y,o,i).ok&&!sure(team,y+1,o,i).ok)g.push(y)}return g}
function stepien(team,out,inn){const before=gaps(team,null,null),nw=gaps(team,out,inn).filter(y=>!before.includes(y));
  return nw.length?`No sure first-round pick in ${nw[0]} or ${nw[0]+1} after this trade.`:null}
// 2nd apron pick freeze (CBA Art. VII 2(e)(4)): a season over the 2nd apron freezes the first 7 drafts out; 3 of 5 such seasons move it to #30
function freezes(proj){const yrs=proj.map((r,i)=>r.over2?2027+i+6:null).filter(Boolean);const count=proj.filter(r=>r.over2).length;return{yrs,moved:count>=3?yrs[yrs.length-1]:null}}
function pickRows(team,fz){return DRAFTS.map(y=>{const mine=firsts().filter(p=>p.year===y&&owner(p)===team),owed=firsts().filter(p=>p.year===y&&p.orig===team&&owner(p)!==team),s=sure(team,y);
  return{y,mine:mine.map(p=>p.label+(p.p<0.995?` (${Math.round(p.p*100)}%)`:"")),owed:owed.map(p=>`to ${NICK[owner(p)]||owner(p)}`+(p.prot?` (${p.prot})`:"")),ok:s.ok,risk:s.risk,frozen:fz.yrs.includes(y)}})}
function summary(){const proj=project(D.team),fz=freezes(proj),pk=pickRows(D.team,fz);
  return{team:D.team,asOf:new Date().toISOString().slice(0,10),assumptions:{capGrowthPct:D.growth,playerOptionsExercised:D.po,teamOptionsExercised:D.to,rookieScaleKept:D.rook,veteransResigned:D.vets},
    seasons:proj.map(r=>({season:r.s,cap:r1(r.cap),tax:r1(r.tax),apron1:r1(r.a1),apron2:r1(r.a2),payroll:r1(r.total),status:r.st,taxBill:r1(r.bill),repeater:r.repeater,restrictions:r.limits||null})),
    firstRoundPicks:pk.map(p=>({draft:p.y,held:p.mine,ownOwed:p.owed,sureFirst:p.ok,frozenBy2ndApron:p.frozen})),pickMovedTo30:fz.moved,sandboxPickTrades:D.moves.map(m=>({with:m.b,sent:m.give,received:m.get}))}}
function draw(){
  const el=$("#dyn");if(!el||!CAP0)return;const proj=project(D.team),fz=freezes(proj),pk=pickRows(D.team,fz);
  const tm=Object.keys(NICK).sort((a,b)=>NICK[a].localeCompare(NICK[b]));
  const opt=(sel,ex)=>tm.map(k=>`<option value="${k}"${k===sel?" selected":""}${k===ex?" disabled":""}>${NICK[k]}</option>`).join("");
  const tog=(k,l)=>`<label class="row" style="gap:6px;font-size:14px"><input type="checkbox" data-dt="${k}"${D[k]?" checked":""}> ${l}</label>`;
  const myP=firsts().filter(p=>owner(p)===D.team).sort((a,b)=>a.year-b.year),thP=firsts().filter(p=>owner(p)===D.b).sort((a,b)=>a.year-b.year);
  const prow=(p,set,w)=>`<label class="trow${set.has(p.id)?" on":""}"><input type="checkbox" data-dp="${w}" data-id="${esc(p.id)}"${set.has(p.id)?" checked":""}${fz.yrs.includes(p.year)&&w==="a"&&p.orig===D.team?" disabled":""}><span class="pname">${esc(p.label)}${p.prot?` <span class="chip">${esc(p.prot)}</span>`:""}</span><span class="mono">${p.p<0.995?Math.round(p.p*100)+"%":""}</span><span class="mono pos">$${p.v.toFixed(1)}M</span></label>`;
  const stA=D.sendP.size||D.getP.size?stepien(D.team,D.sendP,D.getP):null,stB=D.sendP.size||D.getP.size?stepien(D.b,D.getP,D.sendP):null;
  el.innerHTML=`<section class="panel" aria-labelledby="dynh"><p class="eyebrow">5-Year Dynasty Sandbox</p><h2 id="dynh" style="margin:0">5-Year Cap &amp; Pick Sandbox</h2>
  <p class="muted" style="font-size:14px">Projects a team's books from 2026-27 to 2030-31 under the CBA: cap and apron lines, options, re-signings, repeater tax and apron penalties, plus who holds its first-round picks through 2033. Trade picks below; the Stepien rule is checked before a trade goes through.</p>
  <div class="row"><select id="dteam" aria-label="Team">${opt(D.team)}</select><label class="row" style="gap:6px;font-size:14px">Cap growth <input type="range" id="dgrowth" min="0" max="10" step="1" value="${D.growth}" aria-label="Cap growth per year"> <span class="mono">${D.growth}%/yr</span></label></div>
  <div class="row">${tog("po","Player options picked up")}${tog("to","Team options picked up")}${tog("rook","Keep rookie-scale players (QO / extension)")}${tog("vets","Re-sign veterans with positive value")}</div>
  <div class="lbwrap"><table class="stand"><thead><tr><th>Season</th><th>Cap</th><th>Tax line</th><th>2nd apron</th><th>Contracts</th><th>Re-signed</th><th>Fill + dead</th><th>Payroll</th><th>Status</th><th>Tax bill</th></tr></thead><tbody>
  ${proj.map(r=>`<tr><td>${r.s}</td><td class="mono">${money(r.cap)}</td><td class="mono">${money(r.tax)}</td><td class="mono">${money(r.a2)}</td><td class="mono">${money(r.committed)}</td><td class="mono" title="${esc(r.ext.join(", "))}">${r.holds?money(r.holds):"–"}</td><td class="mono">${money(r.fill+r.dead)}</td><td class="mono"><b>${money(r.total)}</b></td><td>${r.st}${r.repeater?' <span class="chip">repeater</span>':""}</td><td class="mono ${r.bill?"neg":""}">${r.bill?money(r.bill):"–"}</td></tr>`).join("")}</tbody></table></div>
  ${proj.some(r=>r.limits)?`<div class="path">${proj.filter(r=>r.limits).map(r=>`<span><b>${r.s}:</b> ${r.limits}.</span>`).join("")}${fz.yrs.length?`<span><b>Frozen picks:</b> ${fz.yrs.join(", ")} firsts can't be traded${fz.moved?`; over the 2nd apron in 3 of 5 seasons, so the ${fz.moved} first drops to #30`:""}.</span>`:""}</div>`:""}
  <div class="lbwrap"><table class="stand"><thead><tr><th>Draft</th><th>First-round picks held</th><th>Own pick owed</th><th>Sure first?</th></tr></thead><tbody>
  ${pk.map(p=>`<tr><td>${p.y}</td><td>${esc(p.mine.join(", ")||"none")}</td><td class="muted">${esc(p.owed.join(", ")||"–")}</td><td>${p.ok?'<span class="pos">yes</span>':p.risk?'<span class="neg">at risk</span>':'<span class="neg">no</span>'}${p.frozen?' <span class="chip">frozen</span>':""}</td></tr>`).join("")}</tbody></table></div>
  <p class="eyebrow" style="margin-top:6px">Pick trade</p>
  <div class="tgrid"><div class="tside"><div class="hd">${badge(D.team,28)}<b>${NICK[D.team]} send</b></div><div class="tlist">${myP.map(p=>prow(p,D.sendP,"a")).join("")||"<p class='muted'>No firsts.</p>"}</div></div>
  <div class="tside"><div class="hd">${badge(D.b,28)}<select id="dpartner" aria-label="Pick trade partner">${opt(D.b,D.team)}</select></div><div class="tlist">${thP.map(p=>prow(p,D.getP,"b")).join("")||"<p class='muted'>No firsts.</p>"}</div></div></div>
  ${D.sendP.size||D.getP.size?`<div class="verdict ${stA||stB?"no":"ok"}"><b>${stA||stB?"✗ Blocked by the Stepien rule.":"✓ Passes the Stepien rule for both teams."}</b>${stA?`<span>${NICK[D.team]}: ${esc(stA)}</span>`:""}${stB?`<span>${NICK[D.b]}: ${esc(stB)}</span>`:""}</div>`:""}
  <div class="row"><button class="btn" id="dapply"${(!D.sendP.size&&!D.getP.size)||stA||stB?" disabled":""}>Make pick trade</button>${D.moves.length?`<button class="btn" id="dundo">Undo pick trades (${D.moves.length})</button>`:""}<button class="btn primary" id="daudit"${D.busy?" disabled":""}>${D.busy?"Auditing…":"Run Ownership & Cap Audit"}</button></div>
  ${D.msg?`<p class="muted" style="font-size:13px">${esc(D.msg)}</p>`:""}${D.audit?`<div class="outcome"><p>${D.audit}</p></div>`:""}
  <p class="muted" style="font-size:12px">Assumptions: cap growth capped at 10% a year with tax and aprons moving in step; open roster spots to 13 filled at a scaled minimum; rookie-scale extensions at 1.75× the last salary (8–25% of the cap); veterans re-signed at their last salary. Repeater status counts projected seasons only, since earlier tax history isn't in the data. Pick pools and conditional picks follow the data's expected owner.</p></section>`}
const md=t=>esc(t).replace(/\*\*(.+?)\*\*/g,"<b>$1</b>").replace(/\n/g,"<br>");
async function audit(){const s=summary();D.busy=true;D.audit=null;draw();
  const userPrompt=`Act as a Board of Governors / front-office advisor for the ${NICK[D.team]}. Grade their multi-year title window against repeater-tax and apron lockouts and their first-round pick flexibility, in under 200 words. The cap projection and pick ownership in capAudit are computed deterministically; don't redo the math.`;
  try{const ctl=new AbortController(),to=setTimeout(()=>ctl.abort(),30000);
    const res=await fetch(PROXY,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({userPrompt,teamContext:{note:"capAudit is verified, deterministic output from the site's data.",capAudit:s},capAudit:s}),signal:ctl.signal});clearTimeout(to);
    const j=await res.json().catch(()=>({}));D.audit=res.ok&&j.reply?md(j.reply):res.status===429?"Too many questions in a minute. Try again shortly.":"The AI advisor couldn't answer right now. The projection above still stands."}
  catch(e){D.audit="The AI advisor couldn't be reached. The projection above still stands."}D.busy=false;draw()}
document.addEventListener("change",e=>{const t=e.target;if(!t.closest("#dyn"))return;
  if(t.id==="dteam"){D.team=t.value;if(D.b===D.team)D.b=D.team==="PHI"?"WAS":"PHI";D.moves=[];D.sendP.clear();D.getP.clear();D.audit=null;D.msg=""}
  else if(t.id==="dpartner"){D.b=t.value;D.getP.clear()}
  else if(t.dataset.dt){D[t.dataset.dt]=t.checked;D.audit=null}
  else if(t.dataset.dp){const s=t.dataset.dp==="a"?D.sendP:D.getP;t.checked?s.add(t.dataset.id):s.delete(t.dataset.id)}else return;draw()});
document.addEventListener("input",e=>{if(e.target.id==="dgrowth"){D.growth=+e.target.value;D.audit=null;draw();const g=$("#dgrowth");if(g)g.focus()}});
document.addEventListener("click",e=>{const b=e.target.closest("#dyn button");if(!b)return;
  if(b.id==="daudit")audit();
  else if(b.id==="dapply"){if(stepien(D.team,D.sendP,D.getP)||stepien(D.b,D.getP,D.sendP))return;D.moves.push({a:D.team,b:D.b,give:[...D.sendP],get:[...D.getP]});D.msg=`Pick trade ${D.moves.length} made with the ${NICK[D.b]}.`;D.sendP.clear();D.getP.clear();D.audit=null;draw()}
  else if(b.id==="dundo"){D.moves=[];D.msg="";D.audit=null;draw()}});
window.DynastySandbox={stepien,sure,owner,project,summary,state:D,picks:()=>PICKS};  // for tests
(async function(){
  try{const [cc,cn,tv,cs,dp]=await Promise.all(["team_cap","contracts_clean","trade_values","cap_sheet","draft_picks"].map(n=>fetch(`data/${n}.csv`).then(r=>r.ok?r.text():"")));
    const c0=parseCSV(cc)[0];CAP0={cap:N(c0.cap_m),tax:N(c0.tax_m),apron1:N(c0.apron1_m),apron2:N(c0.apron2_m)};
    CON=parseCSV(cn).map(r=>({name:r.Player,team:r.Team,y:SEASONS.map(s=>N(r[s])),opt:Object.fromEntries((r.option_years||"").split(";").filter(Boolean).map(x=>x.split(":")))}));
    parseCSV(tv).forEach(r=>TV[r.Player+"|"+r.Team]={tv:N(r.trade_value_m),rookie:r.rookie_scale==="True"});
    parseCSV(cs).forEach(r=>DEAD[r.Team+"|"+r.season]=N(r.dead));
    PICKS=parseCSV(dp).map(r=>({id:r.pick_id,year:+r.year,round:+r.round,orig:r.original_team,owner:r.owner,prot:r.protection,swap:!!r.swap_with,p:N(r.p_conveys)||0,v:N(r.value_m),label:`${r.year} ${NICK[r.original_team]||r.original_team} 1st`}));
  }catch(e){return}
  if(!CAP0||!CAP0.cap)return;
  try{const t=localStorage.getItem("myTeam");if(t&&NICK[t]){D.team=t;if(D.b===t)D.b=t==="PHI"?"WAS":"PHI"}}catch(e){}
  draw()})();
})();
