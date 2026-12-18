// Be the GM season game as Preact components. The rules live in gm-engine.js; this file only draws S and calls the engine.
import {html,useState,useEffect,useRef} from "../vendor/preact-htm.js";
import * as E from "./gm-engine.js?v=20261218";
import {Badge,Raw,Select} from "./gm-ui.js?v=20261218";

const {esc,money,sgn,cls,TEAM,ABBRS,tname,nick,MONTHS,MANDATES,TAX,CAP,APRON1,APRON2,EVENTS,pl,pk,EXTRA0,ord}=E;
export const PLAY_URL="https://sreekeyyunni.github.io/nba-ledger-se/gm.html";
const top=()=>window.scrollTo(0,0);

// ---- Toast ----
let toastSet=null,toastT=null;
export function toast(m){if(!toastSet)return;toastSet(m);clearTimeout(toastT);toastT=setTimeout(()=>toastSet(null),2400)}
export function Toast(){const [m,setM]=useState(null);toastSet=setM;return html`<div class="toast" id="toast" hidden=${!m}>${m||""}</div>`}

// ---- Saved runs (this browser) ----
const LS="bethegm.v1";
function lsGet(k,d){try{const v=localStorage.getItem(k);return v?JSON.parse(v):d}catch(e){return d}}
function lsSet(k,v){try{localStorage.setItem(k,JSON.stringify(v))}catch(e){}}
function runRecord(){const S=E.S,F=S.final;return{team:S.me,mandate:S.mandate,w:F.wins,l:F.loss,res:F.res,grade:F.grade,score:F.score,dA:Math.round(F.dA),tax:Math.round(F.tax*10)/10,at:new Date().toISOString().slice(0,10)}}
function MyRuns(){const runs=lsGet(LS+".runs",[]);if(!runs.length)return null;
  return html`<section class="panel"><h3>Your saved runs</h3><div class="lbwrap"><table class="lb"><thead><tr><th>Date</th><th>Team</th><th>Plan</th><th class="n">Record</th><th>Result</th><th class="n">Grade</th></tr></thead><tbody>
  ${runs.slice().reverse().slice(0,12).map(r=>html`<tr><td class="mono">${r.at}</td><td><${Badge} t=${r.team} s=${18}/> ${nick(r.team)}</td><td>${MANDATES[r.mandate]?MANDATES[r.mandate].label:""}</td><td class="n">${r.w}-${r.l}</td><td>${r.res}</td><td class="n"><b>${r.grade}</b> ${r.score}</td></tr>`)}</tbody></table></div></section>`}

function Footer(){return html`<footer><p>Built on the Second Apron's numbers: 2026-27 salaries, Win Shares per 48 with a healthy-minutes projection, and trade value (each contract's discounted surplus over its remaining years). Projected wins come from the minutes-weighted Win Shares of each rotation, scaled to the league. Trades use the 2023 CBA salary-matching rules with 2026-27 cap ${money(CAP)}, tax ${money(TAX)} and aprons ${money(APRON1)} / ${money(APRON2)}.</p><p>Simplified: each team starts owning its own 2027 and 2028 firsts (real pick trades and protections aren't loaded yet), the tax uses non-repeater rates, the draft has no lottery luck, and roster limits and the hard cap aren't enforced. Other front offices value trades by where they are: contenders pay for production now, rebuilders pay for long-term value and picks.</p></footer>`}

// ---- Team picker ----
function storyline(a){const ros=E.P.filter(p=>p.team===a);const best=ros.slice().sort((x,y)=>y.tv-x.tv)[0],worst=ros.slice().sort((x,y)=>x.tv-y.tv)[0];
  return `Best asset: ${best.name}. Toughest contract: ${worst.name} (${money(worst.tot)} left).`}
function Feature({t,eyebrow,title,children,go}){
  return html`<section class="feature" style=${`--tc:${TEAM[t][1]}`}><${Badge} t=${t} s=${64}/><div style="display:flex;flex-direction:column;gap:4px;min-width:0"><p class="eyebrow">${eyebrow}</p><h3>${title}</h3><p>${children}</p></div><button class="btn primary" data-pick=${t} onClick=${()=>go(t)}>Take the job</button></section>`}
function Picker({go}){
  const [filter,setFilter]=useState("all");const exp=E.BASE_EXP,BASE=E.BASE;
  const sorted=ABBRS.slice().sort((a,b)=>tname(a).localeCompare(tname(b))).filter(a=>filter==="all"||(filter==="E"||filter==="W")&&TEAM[a][2]===filter||filter==="tax"&&BASE[a]>TAX||filter==="bad"&&exp[a]<35);
  const W=E.P.filter(p=>p.team==="WAS");const ad=W.find(p=>p.name==="Anthony Davis"),trae=W.find(p=>p.name==="Trae Young");
  let m=null;try{m=localStorage.getItem("myTeam")}catch(e){}
  return html`<header class="hero"><p class="eyebrow">The Second Apron · 2026-27 season</p><h1>Be the <span>GM</span></h1>
  <p class="lede">Take over any NBA front office with its real 2026-27 contracts. The owner gives you a mandate, the season throws problems at you, and every trade has to pass the CBA's salary rules. Then the season plays out and you get graded.</p>
  <ol class="how"><li><b>Pick a team</b> and accept the owner's mandate: contend, retool, rebuild, or cut costs.</li><li><b>Handle five scenarios</b> from November to March: a rookie push, a December surprise, a trade call, the deadline, the stretch run. Real injuries from the latest report are already in.</li><li><b>Watch the season play out</b>: record, playoffs, tax bill, and the assets you leave behind.</li><li><b>Get your grade</b> and post it to the leaderboard or send it to friends.</li></ol></header>
  ${m&&TEAM[m]&&m!=="WAS"?html`<${Feature} t=${m} eyebrow="Your team" title=${`Run the ${nick(m)}`} go=${go}>Projected for ${Math.round(exp[m])} wins with a ${money(BASE[m])} payroll (${E.status(BASE[m]).toLowerCase()}). Take over and see how you'd do.<//>`:null}
  <${Feature} t="WAS" eyebrow="Featured challenge" title="Fix the Wizards" go=${go}>Projected for ${Math.round(exp.WAS)} wins. ${ad?`Anthony Davis is owed ${money(ad.tot)} over ${ad.yrs} years`:"A big contract to move"}${trae?`, Trae Young is on the books for ${money(trae.tot)}`:""}, and the kids (Sarr, George, Johnson, Riley) need minutes. Can you turn this into a real rebuild?<//>
  <div class="filters"><h3>Or pick any team</h3><div class="row"><${Select} id="pf" aria-label="Filter teams" value=${filter} onPick=${setFilter} opts=${[["all","All 30 teams"],["E","East"],["W","West"],["tax","Taxpayers"],["bad","Rebuilding (under 35 wins)"]]}/></div></div>
  <div class="teamgrid">${sorted.map(a=>html`<button key=${a} class="tcard" style=${`--tc:${TEAM[a][1]}`} data-pick=${a} onClick=${()=>go(a)}><${Badge} t=${a} s=${40}/><b>${tname(a)}</b><span class="meta"><span>Proj. ${Math.round(exp[a])}-${82-Math.round(exp[a])}</span><span>${E.status(BASE[a])}</span></span><span class="line">${storyline(a)}</span></button>`)}</div>
  <${MyRuns}/><${Footer}/>`}

// ---- Scoreboard and roster ----
function Board(){
  const S=E.S,s=E.snapshot(),st=S.start||s,cur=EVENTS[S.step].m;
  const d=(v,b,f)=>S.start?html`<span class=${"delta "+cls(v-b)}>${Math.abs(v-b)<0.05?"":f(v-b)}</span>`:null;
  return html`<div class="board"><div class="row"><div class="who"><${Badge} t=${S.me} s=${40}/><div><b>${tname(S.me)}</b><span>${S.mandate?MANDATES[S.mandate].label+" · "+MANDATES[S.mandate].goal:"New GM"}</span></div></div>
  <dl class="stats"><div><dt>Projected</dt><dd>${Math.round(s.w)}-${82-Math.round(s.w)}${d(s.w,st.w,v=>(v>0?"+":"−")+Math.abs(v).toFixed(1)+"W")}</dd></div><div><dt>Seed</dt><dd>${s.seed}${ord(s.seed)} ${TEAM[S.me][2]==="E"?"East":"West"}</dd></div><div><dt>Payroll</dt><dd>${money(s.pay)}</dd></div><div><dt>Tax bill</dt><dd>${s.tax?money(s.tax):"None"}</dd></div><div><dt>Asset value</dt><dd>${sgn(s.a)}${d(s.a,st.a,v=>sgn(v))}</dd></div></dl></div>
  <div class="rail" aria-label="Season progress">${MONTHS.map((m,i)=>html`<span class=${i<cur?"done":i===cur?"now":""}>${m}</span>`)}</div></div>`}
function Log({log}){return html`<div class="log">${log.map(l=>html`<div><span class="m">${l.m}</span><span>${l.t}</span></div>`)}</div>`}
function Roster(){
  const S=E.S,t=E.now()+1e-6,ids=E.rosterNow(S.me).sort((a,b)=>pl(b).sal-pl(a).sal),exp=E.allExp(),myPicks=S.picks.filter(p=>p.owner===S.me);
  return html`<aside class="roster"><div class="row" style="justify-content:space-between"><h3>Roster</h3><span class="muted mono" style="font-size:12px">TV = trade value</span></div>
  <table class="rtable"><thead><tr><th>Player</th><th>Age</th><th>2026-27</th><th>TV</th></tr></thead><tbody>${ids.map(id=>{const p=pl(id),h=E.hurtAt(id,t),fresh=id<EXTRA0&&E.P[id].team!==S.me;
    return html`<tr class=${h?"out":""}><td><span class="pname">${p.name}</span>${h?html` <span class="chip hurt">out</span>`:null}${fresh?html` <span class="chip new">new</span>`:null}${p.rookie?html` <span class="chip">rookie</span>`:null}</td><td>${p.age}</td><td>${money(p.sal)}</td><td class=${cls(E.tvEff(id))}>${sgn(E.tvEff(id))}</td></tr>`})}</tbody></table>
  <div><p class="eyebrow" style="color:var(--muted)">Draft picks</p><p style="font-size:13px">${myPicks.length?myPicks.map((p,i)=>html`${i?html`<br/>`:null}${E.pickLabel(p)} <span class="mono muted">(${sgn(E.pickVal(p,exp))})</span>`):"None left"}</p></div>
  ${S.log.length?html`<div><p class="eyebrow" style="color:var(--muted)">Your moves</p><${Log} log=${S.log}/></div>`:null}</aside>`}

// ---- October: the owner's mandate ----
function Mandate({app}){
  const S=E.S,exp=E.allExp(),w=exp[S.me],pay=S.pay[S.me];
  const rec=S.challenge&&MANDATES[S.challenge.mandate]?S.challenge.mandate:w>=50?"contend":w<=33?"rebuild":pay>TAX&&w<45?"cut":"retool";
  const hurt=E.P.filter(p=>p.team===S.me&&p.out>0);
  return html`<div class="desk"><div class="scene"><p class="eyebrow">October · Owner's meeting</p><h2>${S.challenge?"Tough spot challenge: ":"Welcome to "}${nick(S.me)}${S.challenge?"":" basketball"}</h2>${S.challenge&&S.challenge.why?html`<p class="story"><b>The situation:</b> ${S.challenge.why}</p>`:null}
  <p class="story">You've been hired as general manager of the <b>${tname(S.me)}</b>. The roster projects to <b>${Math.round(w)} wins</b>, the payroll is <b>${money(pay)}</b> (${E.status(pay).toLowerCase()}), and the owner wants to know your plan for the season. Your grade depends on it.${hurt.length?html` Already out: ${hurt.map((p,i)=>html`${i?", ":""}<b>${p.name}</b> (about ${p.out} games)`)}, per the latest injury report.`:null}</p>
  <div class="opts">${Object.entries(MANDATES).map(([k,m])=>html`<button class=${"opt"+(k===rec?" rec":"")} data-mandate=${k} onClick=${()=>app.chooseMandate(k)}><b>${m.label}${k===rec?" · owner's pick":""}</b><span>${m.blurb} Goal: ${m.goal}</span></button>`)}</div>
  <div class="row"><button class="btn" id="back" onClick=${app.reset}>Pick a different team</button></div></div><${Roster}/></div>`}

// ---- November to March: one scenario at a time ----
function Offer({d}){
  const exp=E.allExp();
  const li=(ids,pks)=>{const r=ids.map(id=>html`<li><span>${pl(id).name}</span><span class="mono">${money(pl(id).sal)} · TV ${sgn(E.tvEff(id))}</span></li>`).concat(pks.map(id=>html`<li><span>${E.pickLabel(pk(id))}</span><span class="mono">TV ${sgn(E.pickVal(pk(id),exp))}</span></li>`));return r.length?r:html`<li>Nothing</li>`};
  return html`<div class="offer"><div><h4>You send</h4><ul>${li(d.aOut,d.aPk)}</ul></div><div><h4>${tname(d.b)} send</h4><ul>${li(d.bOut,d.bPk)}</ul></div></div>`}
function Outcome({app}){
  const S=E.S,b=S.res.before,a=S.res.after;
  const fx=[`Projected wins ${(a.w-b.w>=0?"+":"−")+Math.abs(a.w-b.w).toFixed(1)}`,`Assets ${sgn(a.a-b.a)}`,`Payroll ${sgn(a.pay-b.pay)}`];
  return html`<div class="outcome"><p>${S.res.text}</p><div class="fx">${fx.map((f,i)=>html`<span class=${i===2?(a.pay-b.pay>0.05?"neg":a.pay-b.pay<-0.05?"pos":""):cls(i===0?a.w-b.w:a.a-b.a)}>${f}</span>`)}</div></div>
  <div class="row"><button class="btn primary" id="next" onClick=${app.next}>${S.step>=5?"Play out the season":"Next: "+E.nextMonth()}</button></div>`}
function Scene({app}){
  const S=E.S,ev=S.ev,M=E.curEvent().m;
  return html`<div class="scene"><p class="eyebrow">${MONTHS[M]} · Scenario ${S.step} of 5</p><h2>${ev.title}</h2><${Raw} as="p" class="story" h=${ev.story}/>
  ${ev.deal&&!S.res?html`<${Offer} d=${ev.deal}/>`:null}
  ${S.res?html`<${Outcome} app=${app}/>`:ev.deadline?html`<${DeadlineDesk} key=${S.step} app=${app}/>`:html`<div class="opts">${ev.opts.map(o=>html`<button class="opt" data-choice=${o.id} onClick=${()=>app.choose(o.id)}><${Raw} as="b" h=${o.label}/><${Raw} h=${o.desc}/></button>`)}</div>`}</div>`}

// ---- Deadline trade desk ----
const emptyTD=b=>({b,aOut:new Set(),bOut:new Set(),aPk:new Set(),bPk:new Set(),offers:null,msg:""});
function DeskSide({team,sel,psel,isMe,td,setTD,exp}){
  const S=E.S,t=E.now()+1e-6,ids=E.rosterNow(team).filter(id=>id<EXTRA0).sort((a,b)=>pl(b).sal-pl(a).sal),pks=S.picks.filter(p=>p.owner===team);
  const toggle=(set,key,on)=>{const n=new Set(set);on?n.add(key):n.delete(key);return n};
  const pos=E.posture(team,exp);
  return html`<div class="tside"><div class="hd"><${Badge} t=${team} s=${28}/>${isMe?html`<b>${tname(team)}</b>`:html`<${Select} id="tdteam" aria-label="Trade partner" value=${team} onPick=${v=>setTD({...emptyTD(v),aOut:td.aOut,aPk:td.aPk,offers:td.offers})} opts=${ABBRS.filter(a=>a!==S.me).sort((x,y)=>tname(x).localeCompare(tname(y))).map(a=>[a,tname(a)])}/>`}</div>
  <p class="muted" style="font-size:12px">${E.status(S.pay[team])} · ${money(S.pay[team])} · ${pos==="win"?"buying":pos==="rebuild"?"selling":"listening"}</p>
  <div class="tcolh"><span></span><span>Sends</span><span>Salary</span><span>TV</span></div><div class="tlist">
  ${ids.map(id=>{const p=pl(id),on=sel.has(id),h=E.hurtAt(id,t);return html`<label class=${"trow"+(on?" on":"")}><input type="checkbox" data-td=${isMe?"a":"b"} data-id=${id} checked=${on} disabled=${h} onChange=${e=>setTD({...td,[isMe?"aOut":"bOut"]:toggle(sel,id,e.target.checked),msg:""})}/><span class="pname">${p.name}${h?html` <span class="chip hurt">out</span>`:null}</span><span class="mono">${money(p.sal)}</span><span class=${"mono "+cls(E.tvEff(id))}>${sgn(E.tvEff(id))}</span></label>`})}
  ${pks.map(p=>{const on=psel.has(p.id);return html`<label class=${"trow"+(on?" on":"")}><input type="checkbox" data-tdp=${isMe?"a":"b"} data-id=${p.id} checked=${on} onChange=${e=>setTD({...td,[isMe?"aPk":"bPk"]:toggle(psel,p.id,e.target.checked),msg:""})}/><span class="pname">${E.pickLabel(p)}</span><span class="mono">pick</span><span class="mono pos">${sgn(E.pickVal(p,exp))}</span></label>`})}</div></div>`}
function DeadlineDesk({app}){
  const S=E.S,[td,setTD]=useState(()=>emptyTD(ABBRS.filter(a=>a!==S.me)[0])),[calling,setCalling]=useState(false);
  const exp=E.allExp();
  const d={a:S.me,b:td.b,aOut:[...td.aOut],bOut:[...td.bOut],aPk:[...td.aPk],bPk:[...td.bPk]},empty=!d.aOut.length&&!d.bOut.length&&!d.aPk.length&&!d.bPk.length;
  const j=empty?null:E.judge(d,exp);
  const getOffers=()=>{setCalling(true);setTimeout(()=>{const ex=E.allExp(),pool=ABBRS.filter(a=>a!==S.me).sort(()=>E.rnd()-.5),out=[];
    for(const a of pool){if(out.length>=3)break;const o=E.findOffer(a,ex);if(o)out.push(o)}setCalling(false);setTD(t=>({...t,offers:out}))},20)};
  const useOffer=o=>setTD({...td,b:o.d.b,aOut:new Set(o.d.aOut),bOut:new Set(o.d.bOut),aPk:new Set(o.d.aPk),bPk:new Set(o.d.bPk),msg:""});
  const propose=()=>{const j=E.judge(d);
    if(!j.legal){setTD({...td,msg:"The salaries don't match under the CBA rules. Adjust the players."});return}
    if(!j.accept){setTD({...td,msg:`The ${nick(d.b)} pass. ${j.vb>=-3?"Add a little more and they might bite.":"They aren't close."}`});return}
    const before=E.snapshot();E.applyDeal(d);S.deadlineDeals++;S.log.push({m:"Feb",t:E.dealText(d)});const after=E.snapshot();
    setTD({...emptyTD(d.b),msg:`Done. ${E.dealText(d)} Projected wins ${(after.w-before.w>=0?"+":"−")+Math.abs(after.w-before.w).toFixed(1)}, assets ${sgn(after.a-before.a)}.`});
    if(S.deadlineDeals>=2)S.res={text:"Two deals done. The deadline passes.",before:S.ev.before||before,after};app.bump()};
  const done=()=>{const s=E.snapshot();S.res={text:S.deadlineDeals?"The deadline passes with your deals in.":"You stand pat. The roster you have is the roster you'll finish with.",before:S.ev.before||s,after:s};if(!S.deadlineDeals)S.log.push({m:"Feb",t:"Stood pat at the deadline."});app.bump()};
  const tone=j?(j.vb>=2?"Deal. They'd sign off on this.":j.vb>=-3?"Close. They want a little more.":"Not interested."):"";
  return html`<div class="row"><button class="btn" id="getoffers" disabled=${calling} onClick=${getOffers}>${calling?"Calling around…":td.offers?"Ask other teams":"Ask the market for offers"}</button><span class="muted" style="font-size:13px">Deals made today: ${S.deadlineDeals} of 2</span></div>
  ${td.offers?html`<div class="offers">${td.offers.length?td.offers.map((o,i)=>html`<button class="offerbtn" data-offer=${i} onClick=${()=>useOffer(o)}><${Badge} t=${o.d.b} s=${26}/><span><b>${nick(o.d.b)}:</b> ${E.dealSide(o.d.aOut,o.d.aPk).join(", ")} for ${E.dealSide(o.d.bOut,o.d.bPk).join(", ")}${o.j&&o.j.fa?html` <span class="muted">· ${o.j.fa.label.toLowerCase()}</span>`:null}</span></button>`):html`<p class="muted">No team has a legal deal that works for both sides right now.</p>`}</div>`:null}
  <div class="tgrid"><${DeskSide} team=${S.me} sel=${td.aOut} psel=${td.aPk} isMe=${true} td=${td} setTD=${setTD} exp=${exp}/><${DeskSide} team=${td.b} sel=${td.bOut} psel=${td.bPk} isMe=${false} td=${td} setTD=${setTD} exp=${exp}/></div>
  ${j?html`<div class=${"verdict "+(j.legal&&j.accept?"ok":"no")}><b>${j.legal?"✓ Legal under the CBA salary rules.":"✗ Salaries don't work."}</b>${!j.ra.ok?html`<span>You: ${j.ra.how}</span>`:null}${!j.rb.ok?html`<span>${nick(d.b)}: ${j.rb.how}</span>`:null}<span><b>${nick(d.b)} front office:</b> ${tone}</span><span class="muted">For your ${MANDATES[S.mandate].label.toLowerCase()} plan this deal is ${j.va>=3?"a clear win":j.va>=-3?"about even":"a step back"}.</span>${j.fa?html`<span><b>Play-style fit:</b> ${j.fa.label} (${j.fa.score>0?"+":""}${j.fa.score.toFixed(1)})${j.fa.reasons.length?" · "+j.fa.reasons.slice(0,2).map(x=>x.text).join("; "):""}</span>`:null}</div>`:null}
  ${td.msg?html`<div class="outcome"><p>${td.msg}</p></div>`:null}
  <div class="row"><button class="btn primary" id="maketrade" disabled=${empty||S.deadlineDeals>=2} onClick=${propose}>Propose the trade</button><button class="btn" id="donedeadline" onClick=${done}>${S.deadlineDeals?"Done for the deadline":"Stand pat"}</button></div>`}

// ---- Final report ----
// Share card (sharecard.js): grade, record, assets and tax, with the moves you made; the link opens the game
function shareCard(){const S=E.S,F=S.final,md=MANDATES[S.mandate];if(!window.ShareCard)return;
  window.ShareCard.open({kind:`Be the GM · ${md.label}`,what:"challenge",title:`My ${tname(S.me)} went ${F.wins}-${F.loss}: ${F.res}`,teams:[S.me],
    stats:[{k:"Grade",v:F.grade,sub:F.score+"/100",good:/^[AB]/.test(F.grade)},{k:"Record",v:`${F.wins}-${F.loss}`,sub:"projected "+F.proj},{k:"Assets",v:sgn(F.dA),good:F.dA>=0},{k:"Tax bill",v:F.tax?money(F.tax):"None",good:!F.tax}],
    lines:S.log.filter(l=>/Sent|dump/i.test(l.t)).map(l=>l.t).slice(0,4),verdict:"Goal "+(F.hit?"met":"missed")+": "+md.label,verdictGood:!!F.hit,
    note:"Be the GM",url:PLAY_URL,text:`I went ${F.wins}-${F.loss} as the ${tname(S.me)} GM (grade ${F.grade}). Can you beat it?`,filename:`be-the-gm-${S.me}`})}
function shareText(){const S=E.S,F=S.final,md=MANDATES[S.mandate];
  return `🏀 Be the GM: ${tname(S.me)} (${md.label})\n${F.wins}-${F.loss} · ${F.res}\nAssets ${sgn(F.dA)} · Tax ${F.tax?money(F.tax):"none"}\nGrade ${F.grade} (${F.score}/100) · goal ${F.hit?"met ✅":"missed ❌"}\n${S.log.filter(l=>/Sent|dump/i.test(l.t)).map(l=>"• "+l.t).join("\n")}${S.log.some(l=>/Sent|dump/i.test(l.t))?"\n":""}Can you beat it? ${PLAY_URL}`}
function Metric({l,k,v,sub}){const md=MANDATES[E.S.mandate];
  return html`<div class="metric"><span class="eyebrow" style="color:var(--muted)">${l} · weight ${Math.round(md.w[k]*100)}%</span><span class="big">${Math.round(v)}<span class="muted" style="font-size:13px"> / 100</span></span><div class="bar"><i style=${`width:${v}%`}></i></div><span class="muted" style="font-size:13px">${sub}</span></div>`}
function Recap({app}){
  const S=E.S,F=S.final,me=S.me,md=MANDATES[S.mandate],conf=TEAM[me][2],st=F.stand[conf],shareRef=useRef(null);
  const copy=()=>{const txt=shareText();const sel=()=>{const el=shareRef.current;const r=document.createRange();r.selectNodeContents(el);const s=getSelection();s.removeAllRanges();s.addRange(r);toast("Selected. Press Copy to copy it.")};
    try{navigator.clipboard.writeText(txt).then(()=>toast("Result copied"),sel)}catch(err){sel()}};
  return html`<div class="recap"><div class="final"><div style="display:flex;flex-direction:column;gap:10px;min-width:0"><div class="row"><${Badge} t=${me} s=${48}/><p class="eyebrow">Final report · ${tname(me)} · ${md.label}</p></div><h1 style="font-size:clamp(48px,9vw,88px)">${F.wins}-${F.loss}</h1><p class="lede" style="color:var(--ink)">${F.res}. ${F.champ===me?"Banner season.":`${tname(F.champ)} won the title.`} Preseason projection was ${Math.round(F.proj)} wins.</p><p class="muted">Owner's goal: ${md.goal} <b class=${F.hit?"pos":"neg"}>${F.hit?"Met.":"Missed."}</b></p></div><div style="text-align:center"><div class="grade">${F.grade}</div><p class="mono muted">${F.score} / 100</p></div></div>
  <div class="cards3"><${Metric} l="Results" k="R" v=${F.R} sub=${`${F.wins} wins vs ${Math.round(F.proj)} projected · ${F.res.toLowerCase()}`}/><${Metric} l="Assets" k="A" v=${F.A} sub=${`${sgn(F.dA)} of trade value and picks${F.ownPick?` · own pick lands #${F.slot}`:""}`}/><${Metric} l="Money" k="M" v=${F.M} sub=${`Payroll ${money(F.pay)} · tax ${F.tax?money(F.tax):"none"}`}/></div>
  <div class="two"><div class="panel"><h3>${conf==="E"?"East":"West"} standings</h3><table class="stand"><thead><tr><th>#</th><th>Team</th><th>W</th><th>L</th></tr></thead><tbody>${st.map((a,i)=>html`<tr class=${`${a===me?"me":""} ${i===5||i===9?"cut":""}`}><td>${i+1}</td><td><${Badge} t=${a} s=${18}/> ${tname(a)}</td><td>${F.wtab[a]}</td><td>${82-F.wtab[a]}</td></tr>`)}</tbody></table><p class="muted" style="font-size:12px">Lines mark the top 6 and the play-in (7-10).</p></div>
  <div style="display:flex;flex-direction:column;gap:16px;min-width:0"><div class="panel"><h3>Playoff path</h3><div class="path">${F.path.length?F.path.map(p=>html`<div><span>${p.r} vs ${nick(p.o)}</span><span class=${"mono "+(p.won?"pos":"neg")}>${p.won?"Won":"Lost"} ${p.s}</span></div>`):html`<p class="muted">No postseason this year.</p>`}</div></div>
  <div class="panel"><h3>Your season</h3>${S.log.length?html`<${Log} log=${S.log}/>`:html`<div class="log"><p class="muted">No moves.</p></div>`}</div></div></div>
  <div class="two"><div class="panel"><h3>Share your result</h3><pre class="sharebox" id="sharetxt" ref=${shareRef}>${shareText()}</pre><div class="row">${window.ShareCard?html`<button class="btn primary" id="sharecard" onClick=${shareCard}>Share card</button>`:null}<button class=${window.ShareCard?"btn":"btn primary"} id="copy" onClick=${copy}>Copy result</button></div></div>
  <div class="panel"><h3>Leaderboard</h3><${Leaderboard} app=${app}/></div></div>
  <div class="row"><button class="btn primary" id="again" onClick=${()=>app.start(me)}>Replay ${nick(me)} with a new season</button><button class="btn" id="newteam" onClick=${app.reset}>Pick another team</button></div><${MyRuns}/></div>`}

// ---- Shared leaderboard (only inside the Claude app, through window.claude) ----
const DB={db:null,tried:false,rows:null,canWrite:null,subs:new Set(),started:false};
const dbPing=()=>DB.subs.forEach(f=>f(x=>x+1));
export async function initDb(){if(DB.started)return;DB.started=true;
  try{if(window.claude&&window.claude.use){DB.db=await window.claude.use("db");const user=await window.claude.use("user");if(user&&user.can){try{DB.canWrite=await user.can("data.write")}catch(e){}}
    if(DB.db)DB.db.collection("runs").orderBy("score","desc").limit(40).onSnapshot(s=>{DB.rows=s.docs.map(d=>d.data());dbPing()},()=>{DB.rows=DB.rows||[];dbPing()})}}catch(e){DB.db=null}
  DB.tried=true;dbPing()}
function Leaderboard({app}){
  const [,tick]=useState(0),[name,setName]=useState(()=>lsGet(LS+".name",""));
  useEffect(()=>{DB.subs.add(tick);initDb();return()=>DB.subs.delete(tick)},[]);
  const S=E.S;
  if(!DB.db)return html`<div id="lbpost"></div><div class="lbwrap" id="lb"><p class="muted">${DB.tried?"The shared leaderboard isn't available in this view. Your run is saved in this browser, and you can copy the result to share it.":"Loading the leaderboard…"}</p></div>`;
  const post=async e=>{e.preventDefault();const n=name.trim();if(!n)return;lsSet(LS+".name",n);
    try{await DB.db.collection("runs").add(Object.assign({gm:n.slice(0,24)},runRecord()));S.saved="board";toast("Posted to the leaderboard")}
    catch(err){if(err&&err.code==="invalid_argument"){DB.canWrite=false;toast("This view can't post to the leaderboard")}else toast("Couldn't post right now. Try again in a moment.")}
    app.bump()};
  const rows=DB.rows||[];
  return html`<div id="lbpost">${S.saved==="board"?html`<p class="pos" style="font-size:14px">Posted to the leaderboard.</p>`:DB.canWrite===false?html`<p class="muted" style="font-size:13px">You can view the leaderboard. Posting needs edit access to this page, so copy your result and send it instead.</p>`:html`<form class="row" id="postform" onSubmit=${post}><input type="text" id="gmname" maxlength="24" placeholder="Your GM name" aria-label="Your GM name" value=${name} onInput=${e=>setName(e.target.value)} required/><button class="btn primary" type="submit">Post my run</button></form>`}</div>
  <div class="lbwrap" id="lb">${rows.length?html`<table class="lb"><thead><tr><th>#</th><th>GM</th><th>Team</th><th class="n">Record</th><th class="n">Grade</th></tr></thead><tbody>${rows.map((r,i)=>html`<tr><td class="mono">${i+1}</td><td>${String(r.gm||"Anonymous").slice(0,24)}</td><td>${TEAM[r.team]?html`<${Badge} t=${r.team} s=${18}/> ${nick(r.team)}`:null} <span class="muted">${MANDATES[r.mandate]?MANDATES[r.mandate].label:""}</span></td><td class="n">${+r.w||0}-${+r.l||0}</td><td class="n"><b>${String(r.grade||"")}</b> ${+r.score||0}</td></tr>`)}</tbody></table>`:html`<p class="muted">No runs posted yet. Be the first GM on the board.</p>`}</div>`}

// ---- The game ----
export function Season(){
  const [,setV]=useState(0),bump=()=>setV(v=>v+1);
  const app={bump,
    start(a){E.setS(E.newState(a));bump();top()},
    reset(){E.setS(null);bump();top()},
    chooseMandate(k){const S=E.S;S.mandate=k;const s=E.snapshot();S.start={w:s.w,a:s.a,spend:E.spend(S.me),pay:S.pay[S.me]};S.log=[];S.step=1;S.phase="event";S.ev=E.buildEvent();S.res=null;bump();top()},
    choose(id){E.resolve(id);bump()},
    next(){const S=E.S;S.res=null;S.step++;
      if(E.curEvent().key==="end"){E.finish();const runs=lsGet(LS+".runs",[]);runs.push(runRecord());lsSet(LS+".runs",runs.slice(-40));bump();top();return}
      S.ev=E.buildEvent();bump();top()}};
  Season.app=app;
  const S=E.S;
  useEffect(()=>{document.documentElement.style.setProperty("--tc",S&&S.me?TEAM[S.me][1]:"var(--accent)")});
  if(!S||S.phase==="pick")return html`<${Picker} go=${app.start}/>`;
  if(S.phase==="mandate")return html`<${Board}/><${Mandate} app=${app}/><${Footer}/>`;
  if(S.phase==="event")return html`<${Board}/><div class="desk"><div style="display:flex;flex-direction:column;gap:16px;min-width:0"><${Scene} app=${app}/></div><${Roster}/></div><${Footer}/>`;
  if(S.phase==="end")return html`<${Recap} app=${app}/><${Footer}/>`;
  return null;
}
