(function(){
"use strict";
const PROXY="https://nba-gm-proxy.sreekar-e.workers.dev",DEADLINE=new Date("2027-02-11T20:00:00Z");
const NICK={ATL:"Hawks",BOS:"Celtics",BRK:"Nets",CHO:"Hornets",CHI:"Bulls",CLE:"Cavaliers",DAL:"Mavericks",DEN:"Nuggets",DET:"Pistons",GSW:"Warriors",HOU:"Rockets",IND:"Pacers",LAC:"Clippers",LAL:"Lakers",MEM:"Grizzlies",MIA:"Heat",MIL:"Bucks",MIN:"Timberwolves",NOP:"Pelicans",NYK:"Knicks",OKC:"Thunder",ORL:"Magic",PHI:"76ers",PHO:"Suns",POR:"Trail Blazers",SAC:"Kings",SAS:"Spurs",TOR:"Raptors",UTA:"Jazz",WAS:"Wizards"};
const CITY={ATL:"Atlanta",BOS:"Boston",BRK:"Brooklyn",CHO:"Charlotte",CHI:"Chicago",CLE:"Cleveland",DAL:"Dallas",DEN:"Denver",DET:"Detroit",GSW:"Golden State",HOU:"Houston",IND:"Indiana",LAC:"LA",LAL:"Los Angeles",MEM:"Memphis",MIA:"Miami",MIL:"Milwaukee",MIN:"Minnesota",NOP:"New Orleans",NYK:"New York",OKC:"Oklahoma City",ORL:"Orlando",PHI:"Philadelphia",PHO:"Phoenix",POR:"Portland",SAC:"Sacramento",SAS:"San Antonio",TOR:"Toronto",UTA:"Utah",WAS:"Washington"};
const FULL={};Object.keys(NICK).forEach(k=>FULL[(CITY[k]+" "+NICK[k]).toLowerCase()]=k);FULL["la clippers"]="LAC";FULL["los angeles clippers"]="LAC";FULL["los angeles lakers"]="LAL";
const CODES=Object.keys(NICK).sort((a,b)=>NICK[a].localeCompare(NICK[b]));
const T=window.TradeCheck,$=s=>document.querySelector(s),esc=s=>String(s??"").replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
const money=v=>"$"+Math.abs(v).toFixed(1)+"M",sgn=v=>(v>=0?"+":"−")+"$"+Math.abs(v).toFixed(1)+"M",cls=v=>v>=0?"pos":"neg";
const badge=(a,s)=>NICK[a]?`<img class="badge" src="img/badges/${a}.svg" alt="" width="${s}" height="${s}">`:"";
const gcls=g=>g[0]==="A"?"g-a":g[0]==="B"?"g-b":g[0]==="C"?"g-c":"g-d";
const KIND={rumor:"Rumor",talks:"Talks",agreed:"Agreed"};
const S={items:[],done:[],deal:[],source:"",team:"",kind:"",player:"",n:20,grade:null,busy:false,msg:"",updated:""};
let myTeam=null;try{myTeam=localStorage.getItem("myTeam")}catch(e){}

function ago(iso){const t=Date.parse(iso);if(!t)return"";const m=(Date.now()-t)/6e4;return m<60?Math.max(1,Math.round(m))+"m ago":m<1440?Math.round(m/60)+"h ago":Math.round(m/1440)+"d ago"}
function clock(){const ms=DEADLINE-Date.now(),el=$("#clock");
  if(ms<=0){el.innerHTML=`<div><b>Done</b><span>The Feb 11 deadline has passed</span></div>`;return}
  const d=Math.floor(ms/864e5),h=Math.floor(ms%864e5/36e5),m=Math.floor(ms%36e5/6e4);
  el.innerHTML=`<div><b>${d}</b><span>days</span></div><div><b>${h}</b><span>hours</span></div><div><b>${m}</b><span>minutes</span></div><div class="small muted" style="align-self:center">to the trade deadline, Thu Feb 11, 2027 at 3pm ET</div>`}

// ---- Feed -----------------------------------------------------------------
function filtered(){return S.items.filter(x=>(!S.team||(x.teams||[]).includes(S.team))&&(!S.kind||x.kind===S.kind)&&(!S.player||(x.players||[]).some(p=>p.name===S.player)))}
function playerChip(p){const q=T.player(p.name);return `<span class="pl">${badge(p.team,14)} ${esc(p.name)}${q?` <span class="mono muted">${money(q.sal)} · TV <span class="${cls(q.tv)}">${sgn(q.tv)}</span></span>`:""}</span>`}
function drawFeed(){
  const list=filtered(),el=$("#feed");
  if(!S.items.length){el.innerHTML=`<p class="empty">No trade news in the feed yet. It checks for new headlines every two hours.</p>`;$("#more").hidden=true;return}
  if(!list.length){el.innerHTML=`<p class="empty">Nothing matches these filters right now.</p>`;$("#more").hidden=true;return}
  el.innerHTML=list.slice(0,S.n).map(x=>{const can=x.deal&&x.deal.moves&&x.deal.moves.length,some=(x.players||[]).length;
    return `<article class="item"><div class="row small"><span class="chip ${x.kind}">${KIND[x.kind]||"Rumor"}</span><span class="muted">${esc(x.source)} · ${ago(x.published)}</span>${(x.teams||[]).map(t=>badge(t,18)).join("")}</div>
    <a class="t" href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.title)}</a>
    ${x.summary?`<p class="s">${esc(x.summary)}</p>`:x.snippet&&x.snippet!==x.title?`<p class="s">${esc(x.snippet)}</p>`:""}
    ${some?`<div class="row">${x.players.map(playerChip).join("")}</div>`:""}
    ${x.deal&&x.deal.picks?`<p class="small muted">Picks mentioned: ${esc(x.deal.picks)}</p>`:""}
    ${can||some?`<div class="row"><button class="btn sm primary" data-check="${esc(x.id)}">${can?"Grade this deal":"Start a deal"}</button></div>`:""}</article>`}).join("");
  $("#more").hidden=list.length<=S.n}
function drawHeat(){
  const wk=Date.now()-7*864e5,c={};
  S.items.forEach(x=>{if(Date.parse(x.published)<wk)return;(x.players||[]).forEach(p=>{const k=p.name;c[k]=c[k]||{p,n:0,src:new Set()};c[k].n++;c[k].src.add(x.source)})});
  const top=Object.values(c).sort((a,b)=>b.n-a.n||b.src.size-a.src.size).slice(0,8),el=$("#heat");
  if(!top.length){el.innerHTML=`<p class="empty">No player has come up in trade news this week yet.</p>`;return}
  el.innerHTML=top.map(h=>{const q=T.player(h.p.name);return `<button data-heat="${esc(h.p.name)}" class="${S.player===h.p.name?"on":""}" aria-pressed="${S.player===h.p.name}">${badge(h.p.team,22)}<span><b>${esc(h.p.name)}</b><i>${q?money(q.sal)+" · TV "+sgn(q.tv):NICK[h.p.team]||""}</i></span><span class="n" title="Reports this week">${h.n}</span></button>`}).join("")}
// Completed trades from data/transactions.csv, grouped by NBA.com's trade id
function buildDone(rows){const g={},out=[];
  rows.filter(r=>r.type==="trade"&&r.group_id).forEach(r=>{if(!g[r.group_id]){g[r.group_id]={id:r.group_id,date:r.date,rows:[]};out.push(g[r.group_id])}g[r.group_id].rows.push(r)});
  out.forEach(d=>{d.moves=[];d.extra=[];d.teams=new Set();
    d.rows.forEach(r=>{const m=/received (.*?) from (.+?)\.?$/i.exec(r.description||""),from=m&&FULL[m[2].toLowerCase().trim()];if(!from)return;d.teams.add(from);d.teams.add(r.team);
      if(r.player)d.moves.push({player:r.player,from,to:r.team});else d.extra.push(`${NICK[r.team]||r.team} get ${m[1]}`)})});
  return out.filter(d=>d.teams.size>=2).sort((a,b)=>b.date.localeCompare(a.date))}
function drawDone(){
  const list=S.done.filter(d=>!S.team||d.teams.has(S.team)).slice(0,10),el=$("#done");
  if(!list.length){el.innerHTML=`<p class="empty">${S.done.length?"No completed trades for this team yet this season.":"No completed trades loaded."}</p>`;return}
  el.innerHTML=list.map(d=>{const by={};d.moves.forEach(m=>(by[m.to]=by[m.to]||[]).push(m.player));
    return `<article class="item"><div class="row small"><span class="chip agreed">Done</span><span class="muted">${new Date(d.date+"T12:00:00").toLocaleDateString("en-US",{month:"short",day:"numeric"})}</span>${[...d.teams].map(t=>badge(t,18)).join("")}</div>
    <p class="s" style="color:var(--ink)">${Object.keys(by).map(t=>`<b>${esc(NICK[t]||t)}</b> get ${esc(by[t].join(", "))}`).join("; ")||"Picks and rights only"}${d.extra.length?`<span class="muted">; ${esc(d.extra.join("; "))}</span>`:""}</p>
    ${d.moves.length?`<div class="row"><button class="btn sm" data-done="${esc(d.id)}">Grade it with today's payrolls</button></div>`:""}</article>`}).join("")}

// ---- Deal desk -------------------------------------------------------------
function loadDeal(moves,source){S.deal=moves.filter(m=>T.player(m.player)).map(m=>({player:T.player(m.player).name,to:m.to||"",filler:!!m.filler}));S.source=source||"";S.grade=null;S.msg="";drawDesk();
  if(matchMedia("(max-width:900px)").matches)$("#desk").scrollIntoView({behavior:"smooth"})}
function verdict(e){const a=e.sides[0],z=e.sides[e.sides.length-1];return a.valueDelta-z.valueDelta<4?"Close to even on trade value.":`The ${NICK[a.team]} win it on trade value.`}
function evalDeal(){return T.evaluate(S.deal.filter(m=>m.to).map(m=>({player:m.player,to:m.to})))}
function receipt(e){const it=p=>({name:p.name,salary:p.sal,tradeValue:p.tv,pick:false});
  return{asOf:e.asOf,legal:e.legal,verdict:e.verdict,sides:e.sides.map(s=>({team:s.team,sends:s.gives.map(it),receives:s.gets.map(it),salaryOut:s.salaryOut,salaryIn:s.salaryIn,payrollBefore:s.payrollBefore,payrollAfter:s.payrollAfter,
    statusBefore:s.statusBefore,statusAfter:s.statusAfter,tier:s.tier,salaryWorks:s.salaryWorks,ruleText:s.ruleText,hardCap:s.hardCap,valueDelta:s.valueDelta,thisSeasonDelta:s.thisSeasonDelta}))}}
function sideHTML(s,e){
  const fills=s.salaryWorks?[]:T.fillers(s.team,s,S.deal.map(m=>m.player));
  return `<div class="side"><div class="hd">${badge(s.team,26)}<b>${NICK[s.team]}</b><span class="g ${gcls(s.grade)}" title="Grade on trade value">${s.grade}</span></div>
  <span>Get ${esc(s.gets.map(p=>p.name).join(", ")||"nothing")}</span>
  <span class="mono">Value <span class="${cls(s.valueDelta)}">${sgn(s.valueDelta)}</span> · this season <span class="${cls(s.thisSeasonDelta)}">${sgn(s.thisSeasonDelta)}</span></span>
  <span class="mono">Salary out ${money(s.salaryOut)} · in ${money(s.salaryIn)}</span>
  <span>${s.salaryWorks?"✓":"✗"} ${esc(s.ruleText)}</span>
  <span class="muted">Payroll ${money(s.payrollBefore)} → ${money(s.payrollAfter)} (${s.statusBefore}${s.statusAfter!==s.statusBefore?" → <b>"+s.statusAfter+"</b>":""}). Matching: ${esc(s.tier)}.${s.hardCap?" "+esc(s.hardCap):""}</span>
  ${s.salaryWorks?"":`<div class="fill"><span>${s.needMore!=null?`Needs about <b>${money(s.needMore)}</b> more outgoing salary.`:"No salary filler makes this side work."}</span>
    ${fills.map((f,i)=>`<button class="btn sm" data-fill="${esc(s.team)}" data-i="${i}">+ ${esc(f.players.map(p=>p.name).join(" + "))} <span class="mono muted">${money(f.sal)}</span></button>`).join("")}</div>`}</div>`}
function drawDesk(){
  const el=$("#deskbody");if(!T.ready){el.innerHTML=`<p class="empty">The trade values didn't load. Reload the page to try again.</p>`;return}
  const e=evalDeal(),opts=t=>`<option value="">To…</option>`+CODES.map(c=>`<option value="${c}"${c===t?" selected":""}>${NICK[c]}</option>`).join("");
  const rows=S.deal.map((m,i)=>{const p=T.player(m.player);return `<div class="mv"><span class="who"><b>${badge(p.team,16)} ${esc(p.name)}${m.filler?' <span class="chip">filler</span>':""}</b><span class="small muted mono">${money(p.sal)} · TV <span class="${cls(p.tv)}">${sgn(p.tv)}</span></span></span>
    <select data-to="${i}" aria-label="Where ${esc(p.name)} goes">${opts(m.to)}</select><button class="x" data-rm="${i}" aria-label="Remove ${esc(p.name)}">×</button></div>`}).join("");
  const anyBad=e.sides.some(s=>!s.salaryWorks),ready=e.sides.length>=2;
  el.innerHTML=`${S.source?`<p class="small muted">From: ${esc(S.source)}</p>`:`<p class="small muted">Pick a rumor or done deal, or build your own: add players and say where each one goes.</p>`}
  <div class="moves">${rows||'<p class="empty">No players yet.</p>'}</div>
  <div class="row"><input type="text" id="addp" list="plist" placeholder="Add a player" aria-label="Add a player" style="flex:1;min-width:160px"><select id="addto" aria-label="Goes to">${opts("")}</select><button class="btn sm" id="addbtn">Add</button></div>
  ${ready?`<div class="verdict ${e.legal?"ok":"no"}"><b>${e.legal?"✓ Works under the CBA salary rules.":"✗ Doesn't work as reported."}</b> ${esc(verdict(e))}${anyBad?" Add salary filler to see a version that works.":""}</div>
  <div class="sides">${e.sides.map(s=>sideHTML(s,e)).join("")}</div>`:S.deal.length?`<p class="small muted">Say where each player goes to grade it.</p>`:""}
  ${e.unknown.length?`<p class="small muted">Not counted (not on a team's books or already there): ${esc(e.unknown.join(", "))}.</p>`:""}
  <div class="row">${anyBad&&ready?`<button class="btn" id="autofill">Add salary filler</button>`:""}<button class="btn primary" id="ask"${!ready||S.busy?" disabled":""}>${S.busy?"Asking…":"Ask the AI GM"}</button>
  <button class="btn" id="share"${ready?"":" disabled"}>Share card</button><a class="btn" id="grader" href="${graderLink()}">Edit with picks in Trade grader</a>${S.deal.length?`<button class="btn" id="clear">Clear</button>`:""}</div>
  ${S.msg?`<p class="small muted">${esc(S.msg)}</p>`:""}${S.grade?`<div class="outcome">${S.grade}</div>`:""}`}
function graderLink(){const by={};S.deal.filter(m=>m.to).forEach(m=>(by[m.to]=by[m.to]||[]).push(m.player));
  const txt=Object.keys(by).map(t=>`${NICK[t]} get ${by[t].join(", ")}`).join("; ");return "grader.html"+(txt?"#paste="+encodeURIComponent(txt):"")}
function md(t){return esc(t).replace(/\*\*(.+?)\*\*/g,"<b>$1</b>").replace(/\n/g,"<br>")}
async function ask(){const e=evalDeal();if(e.sides.length<2)return;S.busy=true;S.grade=null;drawDesk();
  const r=receipt(e),team=myTeam&&e.sides.some(s=>s.team===myTeam)?myTeam:e.sides[0].team;
  const userPrompt=`Grade this ${S.source?"reported ":""}trade for the ${NICK[team]}: basketball fit, timeline and asset strategy for every team. Start with a letter grade for each side. Don't redo the cap math.${S.source?" The report: "+S.source.slice(0,250):""}`;
  try{const ctl=new AbortController(),to=setTimeout(()=>ctl.abort(),30000);
    const res=await fetch(PROXY,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({userPrompt,teamContext:{note:"Salary matching, apron tiers, payroll and trade values in tradeReceipt are computed deterministically from the site's data. Treat them as verified; do not redo cap arithmetic.",tradeReceipt:r},tradeReceipt:r}),signal:ctl.signal});clearTimeout(to);
    const j=await res.json().catch(()=>({}));
    S.grade=res.ok&&j.reply?md(j.reply):res.status===429?"Too many questions in a minute. Try again shortly.":res.status===503?"The AI GM is resting until its daily limit resets. The grades and cap math above still stand.":"The AI GM couldn't answer right now. The grades and cap math above still stand."}
  catch(err){S.grade="The AI GM couldn't be reached. The grades and cap math above still stand."}
  S.busy=false;drawDesk()}
const enc=o=>btoa(unescape(encodeURIComponent(JSON.stringify(o)))).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
const dec=s=>JSON.parse(decodeURIComponent(escape(atob(s.replace(/-/g,"+").replace(/_/g,"/")))));
function share(){const e=evalDeal(),url=location.origin+location.pathname+"#deal="+enc({m:S.deal.filter(m=>m.to).map(m=>[m.player,m.to]),s:S.source.slice(0,160)});
  const txt=`${S.source?S.source+"\n":""}${e.sides.map(s=>`${NICK[s.team]} ${s.grade} (${sgn(s.valueDelta)})`).join(" · ")}\n${e.legal?"Works under the CBA salary rules.":"Doesn't work under the salary rules as reported."}\n${url}`;
  const done=()=>{S.msg="Copied. Paste it anywhere.";drawDesk()},fail=()=>{S.msg="";drawDesk();$("#deskbody").insertAdjacentHTML("beforeend",`<pre class="sharebox">${esc(txt)}</pre>`)};
  history.replaceState(null,"",url);
  // Share card (sharecard.js): each side's grade, haul and value, plus the #deal= link
  if(window.ShareCard&&e.sides.length>=2){const sides=e.sides.slice(0,3);
    ShareCard.open({kind:S.source?"Deadline war room · rumor check":"Deadline war room · instant grade",what:"deal",
      title:S.source?S.source.slice(0,150):sides.map(s=>`${NICK[s.team]} get ${s.gets.map(p=>p.name).join(", ")||"nothing"}`).join(" · "),
      teams:sides.map(s=>s.team),sides:sides.map(s=>({team:s.team,head:"Get",items:s.gets.map(p=>p.name),grade:s.grade,value:sgn(s.valueDelta),good:s.valueDelta>=0})),
      verdict:(e.legal?"Works under the CBA salary rules. ":"Doesn't work under the salary rules as reported. ")+verdict(e),verdictGood:e.legal,
      note:"Grades on trade value"+(e.sides.length>3?` · ${e.sides.length}-team deal, top 3 shown`:""),url,text:txt.replace(/\n[^\n]*$/,""),filename:"deal-"+sides.map(s=>s.team).join("-")});return}
  if(navigator.clipboard&&navigator.clipboard.writeText)navigator.clipboard.writeText(txt).then(done,fail);else fail()}

// ---- Events ----------------------------------------------------------------
document.addEventListener("click",ev=>{const b=ev.target.closest("button,[data-check]");if(!b)return;
  if(b.dataset.check){const x=S.items.find(i=>i.id===b.dataset.check);if(!x)return;
    const moves=x.deal&&x.deal.moves&&x.deal.moves.length?x.deal.moves:(x.players||[]).map(p=>({player:p.name,to:(x.teams||[]).find(t=>t!==p.team)||""}));loadDeal(moves,x.title);return}
  if(b.dataset.done){const d=S.done.find(i=>i.id===b.dataset.done);if(d){loadDeal(d.moves,`Completed trade, ${d.date}. Checked with today's payrolls, so it can differ from when it was made.`)}return}
  if(b.dataset.heat){S.player=S.player===b.dataset.heat?"":b.dataset.heat;S.n=20;drawHeat();drawFeed();return}
  if(b.dataset.rm){S.deal.splice(+b.dataset.rm,1);S.grade=null;drawDesk();return}
  if(b.dataset.fill){const e=evalDeal(),s=e.sides.find(x=>x.team===b.dataset.fill);if(!s)return;const f=T.fillers(s.team,s,S.deal.map(m=>m.player))[+b.dataset.i];if(!f)return;
    const partner=(e.sides.find(x=>x.team!==s.team&&s.gets.some(p=>x.gives.includes(p)))||e.sides.find(x=>x.team!==s.team)).team;
    f.players.forEach(p=>S.deal.push({player:p.name,to:partner,filler:true}));S.grade=null;drawDesk();return}
  switch(b.id){
    case "more":S.n+=20;drawFeed();break;
    case "autofill":{const mv=T.fill(S.deal.filter(m=>m.to).map(m=>({player:m.player,to:m.to,filler:m.filler})));const had=new Set(S.deal.map(m=>m.player));
      mv.forEach(m=>{if(!had.has(m.player))S.deal.push({player:m.player,to:m.to,filler:true})});S.grade=null;drawDesk();break}
    case "addbtn":{const v=$("#addp").value.replace(/\s*\([A-Z]{3}\)\s*$/,""),p=T.player(v);if(!p){S.msg="Pick a player from the list.";drawDesk();break}
      if(!S.deal.some(m=>m.player===p.name))S.deal.push({player:p.name,to:$("#addto").value,filler:false});S.msg="";S.grade=null;drawDesk();break}
    case "ask":ask();break;
    case "share":share();break;
    case "clear":S.deal=[];S.source="";S.grade=null;S.msg="";drawDesk();break}});
document.addEventListener("change",ev=>{const t=ev.target;
  if(t.dataset.to){S.deal[+t.dataset.to].to=t.value;S.grade=null;drawDesk();return}
  if(t.id==="fteam"){S.team=t.value;S.n=20;drawFeed();drawDone()}
  if(t.id==="fkind"){S.kind=t.value;S.n=20;drawFeed()}});

// ---- Boot ------------------------------------------------------------------
(async function(){
  clock();setInterval(clock,30000);
  $("#fteam").innerHTML=`<option value="">All teams</option>`+CODES.map(c=>`<option value="${c}">${NICK[c]}</option>`).join("");
  const [ok,rj,tx]=await Promise.all([T.load().catch(()=>false),fetch("data/rumors.json").then(r=>r.ok?r.json():null).catch(()=>null),fetch("data/transactions.csv").then(r=>r.ok?r.text():"").catch(()=>"")]);
  if(ok){const dl=document.createElement("datalist");dl.id="plist";dl.innerHTML=Object.values(T.PLAYERS).sort((a,b)=>a.name.localeCompare(b.name)).map(p=>`<option value="${esc(p.name)} (${p.team})"></option>`).join("");document.body.appendChild(dl)}
  S.items=(rj&&rj.items)||[];S.done=tx?buildDone(T.parseCSV(tx)):[];
  $("#updated").textContent=rj&&rj.updated_at?"Feed checked "+ago(rj.updated_at):rj===null?"The rumor feed didn't load.":"";
  if(myTeam&&NICK[myTeam]&&S.items.some(x=>(x.teams||[]).includes(myTeam))){S.team=myTeam;$("#fteam").value=myTeam}
  if(location.hash.startsWith("#deal=")){try{const d=dec(location.hash.slice(6));S.deal=(d.m||[]).filter(x=>T.player(x[0])).map(x=>({player:T.player(x[0]).name,to:x[1],filler:false}));S.source=d.s||""}catch(e){}}
  drawHeat();drawFeed();drawDone();drawDesk()})();
})();
