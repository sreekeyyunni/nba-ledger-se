// Trade lab: deterministic CBA trade validator, AI GM grading, and Mock Deadline Mode (up to 3 chained moves), as a Preact component.
// Independent of the Be the GM season. Reads data/team_cap.csv, data/trade_values.csv and data/draft_picks.csv.
// Salary matching: 2023 CBA Art. VII 6(j) and 2(e), from the shared cba.js. Amounts are $M of 2026-27 salary.
import {html,useState,useEffect,useRef} from "../vendor/preact-htm.js";
import {Select,NICK,N0 as N,r1,money,sgn,cls,Badge,Raw,askWorker,fetchCSV,teamsByNick,myTeam} from "./gm-ui.js?v=20261218";

const MAXMOVES=3;
const CAPS={},ASSETS={},BASEOWN={};  // ASSETS[key]={key,name,team,sal,tv,y1,pick}

// ---- Rules (pure) ----
// Ownership and payroll after the committed mock moves
function world(moves){const own=Object.assign({},BASEOWN),pay={};for(const t in CAPS)pay[t]=CAPS[t].payroll;
  for(const m of moves){for(const k of m.outA){own[k]=m.b;if(!ASSETS[k].pick){pay[m.a]-=ASSETS[k].sal;pay[m.b]+=ASSETS[k].sal}}
    for(const k of m.outB){own[k]=m.a;if(!ASSETS[k].pick){pay[m.b]-=ASSETS[k].sal;pay[m.a]+=ASSETS[k].sal}}}
  return{own,pay}}
const status=CBA.status;
// Salary matching from cba.js; picks carry no salary
function rule(team,outs,I,pay){return Object.assign({team},CBA.match(CAPS[team],pay,outs.filter(a=>!a.pick).map(a=>a.sal),I))}
// The deterministic receipt: everything Gemini needs, with the cap math already done
function receipt(a,b,outA,outB,pay){
  const oa=[...outA].map(k=>ASSETS[k]),ob=[...outB].map(k=>ASSETS[k]),sum=(x,f)=>x.reduce((s,v)=>s+(v[f]||0),0);
  const side=(t,outs,ins)=>{const r=rule(t,outs,sum(ins.filter(x=>!x.pick),"sal"),pay[t]),c=CAPS[t],it=x=>({name:x.name,salary:r1(x.sal),tradeValue:r1(x.tv),pick:!!x.pick});
    return{team:t,sends:outs.map(it),receives:ins.map(it),salaryOut:r1(r.O),salaryIn:r1(r.I),payrollBefore:r1(r.pay),payrollAfter:r1(r.post),statusBefore:status(c,r.pay),statusAfter:status(c,r.post),
      tier:r.tier,salaryWorks:r.ok,ruleText:r.how,hardCap:r.hard||null,valueDelta:r1(sum(ins,"tv")-sum(outs,"tv")),thisSeasonDelta:r1(sum(ins,"y1")-sum(outs,"y1"))}};
  const sa=side(a,oa,ob),sb=side(b,ob,oa),legal=sa.salaryWorks&&sb.salaryWorks;
  const verdict=Math.abs(sa.valueDelta)<1?"About even on trade value.":`${NICK[sa.valueDelta>0?a:b]} come out ahead by ${money(Math.abs(sa.valueDelta))} of trade value.`;
  return{asOf:new Date().toISOString().slice(0,10),legal,verdict,sides:[sa,sb]}}
// Re-run moves from scratch (after undo, or when restoring a shared link); stops at the first one that no longer checks out
function replay(a,list){const moves=[];for(const m of list.slice(0,MAXMOVES)){const W=world(moves);if(!CAPS[m.b]||m.b===a)break;
  const oa=m.outA.filter(k=>ASSETS[k]&&W.own[k]===a),ob=m.outB.filter(k=>ASSETS[k]&&W.own[k]===m.b);if(!oa.length&&!ob.length)break;
  const r=receipt(a,m.b,new Set(oa),new Set(ob),W.pay);if(!r.legal)break;moves.push({a,b:m.b,outA:oa,outB:ob,r})}return moves}
const enc=o=>btoa(unescape(encodeURIComponent(JSON.stringify(o)))).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
const dec=s=>JSON.parse(decodeURIComponent(escape(atob(s.replace(/-/g,"+").replace(/_/g,"/")))));

export async function loadLab(){
  const [cc,tv,dp]=await fetchCSV(["team_cap","trade_values","draft_picks"]);
  parseCSV(cc).forEach(r=>CAPS[r.Team]={payroll:N(r.payroll_m),cap:N(r.cap_m),tax:N(r.tax_m),apron1:N(r.apron1_m),apron2:N(r.apron2_m)});
  parseCSV(tv).forEach(r=>{if(!CAPS[r.Team])return;const k=r.Player+"|"+r.Team;ASSETS[k]={key:k,name:r.Player,team:r.Team,sal:N(r.salary_2026_27_m),tv:N(r.trade_value_m),y1:N(r.sv_y1)};BASEOWN[k]=r.Team});
  if(dp)parseCSV(dp).forEach(r=>{if(!CAPS[r.owner]||N(r.value_m)<0.05)return;const k=r.pick_id;ASSETS[k]={key:k,name:`${r.year} ${NICK[r.original_team]||r.original_team} ${r.round==="1"?"1st":"2nd"}${r.swap_with?" swap":""}`,team:r.owner,sal:0,tv:N(r.value_m),y1:0,pick:true};BASEOWN[k]=r.owner});
  return Object.keys(CAPS).length>0}

// Starting state: your team (localStorage) or a shared #sim= link
function initial(){
  const L={a:"WAS",b:"PHI",outA:new Set(),outB:new Set(),mock:false,moves:[],grade:null,busy:false,msg:"",fromShare:false};
  const t=myTeam();if(t&&CAPS[t]){L.a=t;if(L.b===t)L.b=t==="PHI"?"WAS":"PHI"}
  if(location.hash.startsWith("#sim=")){L.fromShare=true;try{const s=dec(location.hash.slice(5));if(CAPS[s.a]){L.a=s.a;L.mock=true;L.moves=replay(L.a,(s.m||[]).map(x=>({b:x[0],outA:x[1]||[],outB:x[2]||[]})));
    if(L.moves.length){L.b=L.moves[L.moves.length-1].b;L.msg=`Restored ${L.moves.length} shared move${L.moves.length===1?"":"s"}.`}}}catch(e){}}
  return L}

// ---- Components ----
function LabSide({L,set,which}){
  const W=world(L.moves),team=L[which],other=L[which==="a"?"b":"a"],sel=which==="a"?L.outA:L.outB,locked=which==="a"&&L.mock&&L.moves.length;
  const mine=Object.values(ASSETS).filter(x=>W.own[x.key]===team),pl=mine.filter(x=>!x.pick).sort((x,y)=>y.sal-x.sal),pk=mine.filter(x=>x.pick).sort((x,y)=>x.name.localeCompare(y.name));
  const pickTeam=v=>set({[which]:v,[which==="a"?"outA":"outB"]:new Set(),grade:null});
  const tick=(k,on)=>{const s=new Set(sel);on?s.add(k):s.delete(k);set({[which==="a"?"outA":"outB"]:s,grade:null})};
  const row=x=>html`<label key=${x.key} class=${"trow"+(sel.has(x.key)?" on":"")}><input type="checkbox" data-lab=${which} data-k=${x.key} checked=${sel.has(x.key)} onChange=${e=>tick(x.key,e.target.checked)}/><span class="pname">${x.name}</span><span class="mono">${x.pick?"pick":money(x.sal)}</span><span class=${"mono "+cls(x.tv)}>${sgn(x.tv)}</span></label>`;
  return html`<div class="tside"><div class="hd"><${Badge} t=${team} s=${28}/>${locked?html`<b>${NICK[team]}</b> <span class="chip">locked</span>`:html`<${Select} data-labteam=${which} aria-label=${`Team ${which.toUpperCase()}`} value=${team} onPick=${pickTeam} opts=${teamsByNick().map(k=>[k,NICK[k],k===other])}/>`}</div>
  <p class="muted" style="font-size:12px">${status(CAPS[team],W.pay[team])} · payroll ${money(W.pay[team])}</p>
  <div class="tcolh"><span></span><span>Sends</span><span>Salary</span><span>TV</span></div><div class="tlist">${pl.map(row)}${pk.map(row)}</div></div>`}
function Ledger({L}){
  const c=CAPS[L.a];let pay=c.payroll,val=0;
  const rows=L.moves.map((m,i)=>{const s=m.r.sides[0];pay=s.payrollAfter;val+=s.valueDelta;
    return html`<tr><td>${i+1}</td><td><${Badge} t=${m.b} s=${18}/> ${s.sends.map(x=>x.name).join(", ")||"nothing"} for ${s.receives.map(x=>x.name).join(", ")||"nothing"}</td><td class="mono">${money(s.payrollAfter)}</td><td>${s.statusAfter}</td><td class=${"mono "+cls(s.valueDelta)}>${sgn(s.valueDelta)}</td></tr>`});
  return html`<div class="panel"><b>Deadline ledger: ${NICK[L.a]}, move ${Math.min(L.moves.length+1,MAXMOVES)} of ${MAXMOVES}</b>
  <div class="lbwrap"><table class="stand"><thead><tr><th>#</th><th>Move</th><th>Payroll</th><th>Status</th><th>Value</th></tr></thead><tbody><tr><td>0</td><td class="muted">Start</td><td class="mono">${money(c.payroll)}</td><td>${status(c,c.payroll)}</td><td></td></tr>${rows}</tbody></table></div>
  <p class="muted" style="font-size:13px">Net after ${L.moves.length} move${L.moves.length===1?"":"s"}: payroll ${money(pay)} (${status(c,pay)}), trade value <span class=${cls(val)}>${sgn(val)}</span>.</p></div>`}
const SideBox=({s})=>html`<span><${Badge} t=${s.team} s=${18}/> <b>${NICK[s.team]}</b>: ${s.salaryWorks?"✓":"✗"} ${s.ruleText} <span class="muted">Tier: ${s.tier}. ${money(s.payrollBefore)} → ${money(s.payrollAfter)} (${s.statusBefore}${s.statusAfter!==s.statusBefore?" → "+s.statusAfter:""}). Value <span class=${cls(s.valueDelta)}>${sgn(s.valueDelta)}</span>, this season <span class=${cls(s.thisSeasonDelta)}>${sgn(s.thisSeasonDelta)}</span>.${s.hardCap?" "+s.hardCap:""}</span></span>`;

export function TradeLab(){
  const [L,setL]=useState(initial),[q,setQ]=useState(""),[shareTxt,setShareTxt]=useState(null),ref=useRef(null);
  const set=patch=>{setShareTxt(null);setL(o=>({...o,...patch}))};
  useEffect(()=>{if(L.fromShare)setTimeout(()=>{if(ref.current)ref.current.scrollIntoView()},300)},[]);
  const W=world(L.moves),empty=!L.outA.size&&!L.outB.size,r=empty?null:receipt(L.a,L.b,L.outA,L.outB,W.pay),done=L.mock&&L.moves.length>=MAXMOVES;
  const grade=async()=>{
    const teamContext={note:"Salary matching, apron tiers, payroll and trade values in tradeReceipt are computed deterministically from the site's data. Treat them as verified; do not redo cap arithmetic.",
      priorMoves:L.mock?L.moves.map(m=>m.r.sides[0]):[],tradeReceipt:r};
    const userPrompt=`Grade this verified trade for the ${NICK[L.a]}: basketball fit, timeline alignment and asset strategy for both teams. Start with a letter grade for each side. Don't redo the cap math.${q?" Also: "+q.slice(0,300):""}`;
    set({busy:true,grade:null});
    const g=await askWorker({userPrompt,teamContext,tradeReceipt:r},["The AI GM couldn't answer right now. The salary check above still stands.","The AI GM couldn't be reached. The salary check above still stands."]);
    set({busy:false,grade:g})};
  const commit=()=>{if(!r||!r.legal||L.moves.length>=MAXMOVES)return;const moves=L.moves.concat([{a:L.a,b:L.b,outA:[...L.outA],outB:[...L.outB],r}]);
    set({moves,outA:new Set(),outB:new Set(),grade:null,msg:`Move ${moves.length} done.`})};
  const share=()=>{
    const url=location.origin+location.pathname+"#sim="+enc({a:L.a,m:L.moves.map(m=>[m.b,m.outA,m.outB])});
    let pay=CAPS[L.a].payroll,val=0;const lines=L.moves.map((m,i)=>{const s=m.r.sides[0];pay=s.payrollAfter;val+=s.valueDelta;
      return `${i+1}. Send ${s.sends.map(x=>x.name).join(", ")||"nothing"} to the ${NICK[m.b]} for ${s.receives.map(x=>x.name).join(", ")||"nothing"} (${sgn(s.valueDelta)})`});
    const txt=`My ${NICK[L.a]} trade deadline on The Second Apron\n${lines.join("\n")}\nPayroll ${money(CAPS[L.a].payroll)} → ${money(pay)} (${status(CAPS[L.a],pay)}) · trade value ${sgn(val)}\nEvery move checked against the CBA salary rules.\n${url}`;
    // Share card (sharecard.js): image + this #sim= link; copying the text stays the fallback
    if(window.ShareCard){history.replaceState(null,"",url);
      window.ShareCard.open({kind:`Mock trade deadline · ${L.moves.length} move${L.moves.length===1?"":"s"}`,what:"trade deadline",
        title:`My ${NICK[L.a]} deadline: ${L.moves.map(m=>m.r.sides[0].receives.map(x=>x.name).join(", ")).filter(Boolean).slice(0,3).join(", ")||"selling off"}`,
        teams:[L.a,...L.moves.map(m=>m.b)],lines,
        stats:[{k:"Moves",v:String(L.moves.length)},{k:"Trade value",v:sgn(val),good:val>=0},{k:"Payroll after",v:money(pay),sub:"was "+money(CAPS[L.a].payroll)},{k:"Cap status",v:status(CAPS[L.a],pay).replace(/^over /,"Over ").replace(/^under /,"Under ")}],
        verdict:"Every move checked against the 2023 CBA salary-matching rules",verdictGood:true,
        note:"Be the GM · Trade lab",url,text:`My ${NICK[L.a]} trade deadline (${sgn(val)} trade value), every move CBA-legal:`,filename:`deadline-${L.a}`});return}
    const ok=()=>set({msg:"Trade card copied. Paste it anywhere."}),fail=()=>{set({msg:""});setShareTxt(txt)};
    if(navigator.clipboard&&navigator.clipboard.writeText)navigator.clipboard.writeText(txt).then(ok,fail);else fail()};
  const undo=()=>set({moves:replay(L.a,L.moves.slice(0,-1).map(m=>({b:m.b,outA:m.outA,outB:m.outB}))),msg:"",grade:null});
  const reset=()=>set({moves:[],outA:new Set(),outB:new Set(),msg:"",grade:null});
  return html`<section class="panel" aria-labelledby="labh" ref=${ref}><p class="eyebrow">Trade lab</p><h2 id="labh" style="margin:0">Verified trade check${L.mock?" · Mock Deadline Mode":""}</h2>
  <p class="muted" style="font-size:14px">Pick two teams and tick what each sends. The salary rules, apron tier and value change are worked out here first; the AI GM then grades only fit, timeline and assets.${L.mock?` Lock in ${NICK[L.a]} and chain up to ${MAXMOVES} moves.`:""}</p>
  <div class="row"><label class="row" style="gap:6px;font-size:14px"><input type="checkbox" id="labmock" checked=${L.mock} onChange=${e=>set(e.target.checked?{mock:true,grade:null,msg:""}:{mock:false,moves:[],grade:null,msg:""})}/> Mock Deadline Mode</label>${L.mock&&L.moves.length?html`<button class="btn" id="labundo" onClick=${undo}>Undo last move</button><button class="btn" id="labreset" onClick=${reset}>Start over</button>`:null}${L.mock?html`<button class="btn" id="labshare" disabled=${!L.moves.length} onClick=${share}>Share Trade Card</button>`:null}</div>
  ${L.mock?html`<${Ledger} L=${L}/>`:null}
  ${done?html`<p class="muted">All ${MAXMOVES} moves used. Share the card, undo a move, or start over.</p>`:html`<div class="tgrid"><${LabSide} L=${L} set=${set} which="a"/><${LabSide} L=${L} set=${set} which="b"/></div>
  ${r?html`<div class=${"verdict "+(r.legal?"ok":"no")}><b>${r.legal?"✓ Legal under the CBA salary rules.":"✗ Not legal as built."}</b> ${r.verdict}<${SideBox} s=${r.sides[0]}/><${SideBox} s=${r.sides[1]}/></div>`:html`<p class="muted" style="font-size:13px">Tick at least one player or pick.</p>`}
  <div class="row"><input id="labq" type="text" placeholder="Ask the AI GM something about this trade (optional)" style="flex:1;min-width:200px" class="btn" aria-label="Question for the AI GM" value=${q} onInput=${e=>setQ(e.target.value)}/><button class="btn primary" id="labgrade" disabled=${!r||L.busy} onClick=${grade}>${L.busy?"Grading…":"Grade Verified Trade with AI GM"}</button>${L.mock?html`<button class="btn" id="labcommit" disabled=${!r||!r.legal} onClick=${commit}>Make move ${L.moves.length+1} of ${MAXMOVES}</button>`:null}</div>`}
  ${L.msg?html`<p class="muted" style="font-size:13px">${L.msg}</p>`:null}
  ${L.grade?html`<div class="outcome"><${Raw} as="p" h=${L.grade}/></div>`:null}
  ${shareTxt?html`<pre class="sharebox">${shareTxt}</pre>`:null}</section>`}
