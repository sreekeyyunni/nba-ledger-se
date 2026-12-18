// 5-Year Cap & Pick Sandbox as a Preact component: deterministic 2026-27 to 2030-31 cap projection, apron triggers, repeater tax,
// first-round pick ownership 2027-2033 and a Stepien rule check on pick trades. Reads data/team_cap.csv, data/contracts_clean.csv,
// data/trade_values.csv, data/cap_sheet.csv and data/draft_picks.csv. All amounts in $M.
import {html,useState} from "../vendor/preact-htm.js";
import {Select,NICK,N0 as N,r1,esc,Badge,Raw,askWorker,fetchCSV,teamsByNick,myTeam} from "./gm-ui.js?v=20261218";

const SEASONS=["2026-27","2027-28","2028-29","2029-30","2030-31"],DRAFTS=[2027,2028,2029,2030,2031,2032,2033];
const money=v=>(v<0?"−":"")+"$"+Math.abs(v).toFixed(1)+"M";
let CAP0=null,CON=[],TV={},DEAD={},PICKS=[];
// The sandbox state. Kept in one object (as before) so window.DynastySandbox can read it in tests; the component re-renders after each change.
const D={team:"WAS",growth:7,po:true,to:true,rook:true,vets:false,b:"PHI",sendP:new Set(),getP:new Set(),moves:[],audit:null,busy:false,msg:""};

// ---- Cap lines: the cap rises by the growth setting, never more than 10% a year (CBA smoothing); tax and aprons move with it ----
function lines(){const g=Math.min(Math.max(D.growth,0),10)/100;return SEASONS.map((s,i)=>{const k=Math.pow(1+g,i);return{s,cap:CAP0.cap*k,tax:CAP0.tax*k,a1:CAP0.apron1*k,a2:CAP0.apron2*k,min:2.0*k}})}
// Luxury tax (CBA Art. VII 12): brackets of ~$5.7M (scaled with the cap); repeaters pay $1 more per bracket
const taxBill=CBA.taxBill;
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
window.DynastySandbox={stepien,sure,owner,project,summary,state:D,picks:()=>PICKS};  // for tests

export async function loadDynasty(){
  const [cc,cn,tv,cs,dp]=await fetchCSV(["team_cap","contracts_clean","trade_values","cap_sheet","draft_picks"]);
  const c0=parseCSV(cc)[0];CAP0={cap:N(c0.cap_m),tax:N(c0.tax_m),apron1:N(c0.apron1_m),apron2:N(c0.apron2_m)};
  CON=parseCSV(cn).map(r=>({name:r.Player,team:r.Team,y:SEASONS.map(s=>N(r[s])),opt:Object.fromEntries((r.option_years||"").split(";").filter(Boolean).map(x=>x.split(":")))}));
  parseCSV(tv).forEach(r=>TV[r.Player+"|"+r.Team]={tv:N(r.trade_value_m),rookie:r.rookie_scale==="True"});
  parseCSV(cs).forEach(r=>DEAD[r.Team+"|"+r.season]=N(r.dead));
  PICKS=parseCSV(dp).map(r=>({id:r.pick_id,year:+r.year,round:+r.round,orig:r.original_team,owner:r.owner,prot:r.protection,swap:!!r.swap_with,p:N(r.p_conveys)||0,v:N(r.value_m),label:`${r.year} ${NICK[r.original_team]||r.original_team} 1st`}));
  if(!CAP0||!CAP0.cap)return false;
  const t=myTeam();if(t&&NICK[t]){D.team=t;if(D.b===t)D.b=t==="PHI"?"WAS":"PHI"}
  return true}

export function Dynasty(){
  const [,setV]=useState(0),up=f=>{f();setV(v=>v+1)};
  const proj=project(D.team),fz=freezes(proj),pk=pickRows(D.team,fz),tm=teamsByNick();
  const opts=ex=>tm.map(k=>[k,NICK[k],k===ex]);
  const Tog=({k,l})=>html`<label class="row" style="gap:6px;font-size:14px"><input type="checkbox" data-dt=${k} checked=${D[k]} onChange=${e=>up(()=>{D[k]=e.target.checked;D.audit=null})}/> ${l}</label>`;
  const myP=firsts().filter(p=>owner(p)===D.team).sort((a,b)=>a.year-b.year),thP=firsts().filter(p=>owner(p)===D.b).sort((a,b)=>a.year-b.year);
  const Prow=({p,set,w})=>html`<label class=${"trow"+(set.has(p.id)?" on":"")}><input type="checkbox" data-dp=${w} data-id=${p.id} checked=${set.has(p.id)} disabled=${fz.yrs.includes(p.year)&&w==="a"&&p.orig===D.team} onChange=${e=>up(()=>e.target.checked?set.add(p.id):set.delete(p.id))}/><span class="pname">${p.label}${p.prot?html` <span class="chip">${p.prot}</span>`:null}</span><span class="mono">${p.p<0.995?Math.round(p.p*100)+"%":""}</span><span class="mono pos">$${p.v.toFixed(1)}M</span></label>`;
  const any=D.sendP.size||D.getP.size,stA=any?stepien(D.team,D.sendP,D.getP):null,stB=any?stepien(D.b,D.getP,D.sendP):null;
  const setTeam=v=>up(()=>{D.team=v;if(D.b===D.team)D.b=D.team==="PHI"?"WAS":"PHI";D.moves=[];D.sendP.clear();D.getP.clear();D.audit=null;D.msg=""});
  const apply=()=>up(()=>{if(stepien(D.team,D.sendP,D.getP)||stepien(D.b,D.getP,D.sendP))return;D.moves.push({a:D.team,b:D.b,give:[...D.sendP],get:[...D.getP]});D.msg=`Pick trade ${D.moves.length} made with the ${NICK[D.b]}.`;D.sendP.clear();D.getP.clear();D.audit=null});
  const audit=async()=>{const s=summary();up(()=>{D.busy=true;D.audit=null});
    const userPrompt=`Act as a Board of Governors / front-office advisor for the ${NICK[D.team]}. Grade their multi-year title window against repeater-tax and apron lockouts and their first-round pick flexibility, in under 200 words. The cap projection and pick ownership in capAudit are computed deterministically; don't redo the math.`;
    const a=await askWorker({userPrompt,teamContext:{note:"capAudit is verified, deterministic output from the site's data.",capAudit:s},capAudit:s},["The AI advisor couldn't answer right now. The projection above still stands.","The AI advisor couldn't be reached. The projection above still stands."]);
    up(()=>{D.audit=a;D.busy=false})};
  return html`<section class="panel" aria-labelledby="dynh"><p class="eyebrow">5-Year Dynasty Sandbox</p><h2 id="dynh" style="margin:0">5-Year Cap & Pick Sandbox</h2>
  <p class="muted" style="font-size:14px">Projects a team's books from 2026-27 to 2030-31 under the CBA: cap and apron lines, options, re-signings, repeater tax and apron penalties, plus who holds its first-round picks through 2033. Trade picks below; the Stepien rule is checked before a trade goes through.</p>
  <div class="row"><${Select} id="dteam" aria-label="Team" value=${D.team} onPick=${setTeam} opts=${opts(null)}/><label class="row" style="gap:6px;font-size:14px">Cap growth <input type="range" id="dgrowth" min="0" max="10" step="1" value=${D.growth} aria-label="Cap growth per year" onInput=${e=>up(()=>{D.growth=+e.target.value;D.audit=null})}/> <span class="mono">${D.growth}%/yr</span></label></div>
  <div class="row"><${Tog} k="po" l="Player options picked up"/><${Tog} k="to" l="Team options picked up"/><${Tog} k="rook" l="Keep rookie-scale players (QO / extension)"/><${Tog} k="vets" l="Re-sign veterans with positive value"/></div>
  <div class="lbwrap"><table class="stand"><thead><tr><th>Season</th><th>Cap</th><th>Tax line</th><th>2nd apron</th><th>Contracts</th><th>Re-signed</th><th>Fill + dead</th><th>Payroll</th><th>Status</th><th>Tax bill</th></tr></thead><tbody>
  ${proj.map(r=>html`<tr><td>${r.s}</td><td class="mono">${money(r.cap)}</td><td class="mono">${money(r.tax)}</td><td class="mono">${money(r.a2)}</td><td class="mono">${money(r.committed)}</td><td class="mono" title=${r.ext.join(", ")}>${r.holds?money(r.holds):"–"}</td><td class="mono">${money(r.fill+r.dead)}</td><td class="mono"><b>${money(r.total)}</b></td><td>${r.st}${r.repeater?html` <span class="chip">repeater</span>`:null}</td><td class=${"mono "+(r.bill?"neg":"")}>${r.bill?money(r.bill):"–"}</td></tr>`)}</tbody></table></div>
  ${proj.some(r=>r.limits)?html`<div class="path">${proj.filter(r=>r.limits).map(r=>html`<span><b>${r.s}:</b> ${r.limits}.</span>`)}${fz.yrs.length?html`<span><b>Frozen picks:</b> ${fz.yrs.join(", ")} firsts can't be traded${fz.moved?`; over the 2nd apron in 3 of 5 seasons, so the ${fz.moved} first drops to #30`:""}.</span>`:null}</div>`:null}
  <div class="lbwrap"><table class="stand"><thead><tr><th>Draft</th><th>First-round picks held</th><th>Own pick owed</th><th>Sure first?</th></tr></thead><tbody>
  ${pk.map(p=>html`<tr><td>${p.y}</td><td>${p.mine.join(", ")||"none"}</td><td class="muted">${p.owed.join(", ")||"–"}</td><td>${p.ok?html`<span class="pos">yes</span>`:p.risk?html`<span class="neg">at risk</span>`:html`<span class="neg">no</span>`}${p.frozen?html` <span class="chip">frozen</span>`:null}</td></tr>`)}</tbody></table></div>
  <p class="eyebrow" style="margin-top:6px">Pick trade</p>
  <div class="tgrid"><div class="tside"><div class="hd"><${Badge} t=${D.team} s=${28}/><b>${NICK[D.team]} send</b></div><div class="tlist">${myP.length?myP.map(p=>html`<${Prow} key=${p.id} p=${p} set=${D.sendP} w="a"/>`):html`<p class="muted">No firsts.</p>`}</div></div>
  <div class="tside"><div class="hd"><${Badge} t=${D.b} s=${28}/><${Select} id="dpartner" aria-label="Pick trade partner" value=${D.b} onPick=${v=>up(()=>{D.b=v;D.getP.clear()})} opts=${opts(D.team)}/></div><div class="tlist">${thP.length?thP.map(p=>html`<${Prow} key=${p.id} p=${p} set=${D.getP} w="b"/>`):html`<p class="muted">No firsts.</p>`}</div></div></div>
  ${any?html`<div class=${"verdict "+(stA||stB?"no":"ok")}><b>${stA||stB?"✗ Blocked by the Stepien rule.":"✓ Passes the Stepien rule for both teams."}</b>${stA?html`<span>${NICK[D.team]}: ${stA}</span>`:null}${stB?html`<span>${NICK[D.b]}: ${stB}</span>`:null}</div>`:null}
  <div class="row"><button class="btn" id="dapply" disabled=${!!(!any||stA||stB)} onClick=${apply}>Make pick trade</button>${D.moves.length?html`<button class="btn" id="dundo" onClick=${()=>up(()=>{D.moves=[];D.msg="";D.audit=null})}>Undo pick trades (${D.moves.length})</button>`:null}<button class="btn primary" id="daudit" disabled=${D.busy} onClick=${audit}>${D.busy?"Auditing…":"Run Ownership & Cap Audit"}</button></div>
  ${D.msg?html`<p class="muted" style="font-size:13px">${D.msg}</p>`:null}${D.audit?html`<div class="outcome"><${Raw} as="p" h=${D.audit}/></div>`:null}
  <p class="muted" style="font-size:12px">Assumptions: cap growth capped at 10% a year with tax and aprons moving in step; open roster spots to 13 filled at a scaled minimum; rookie-scale extensions at 1.75× the last salary (8–25% of the cap); veterans re-signed at their last salary. Repeater status counts projected seasons only, since earlier tax history isn't in the data. Pick pools and conditional picks follow the data's expected owner.</p></section>`}
