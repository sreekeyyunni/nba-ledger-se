(function(){
const $=s=>document.querySelector(s);
const esc=s=>String(s).replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
function parseCSV(t){
  const rows=t.trim().split("\n").map(l=>{const out=[];let cur="",q=false;for(const c of l.replace(/\r$/,"")){if(c==='"')q=!q;else if(c===","&&!q){out.push(cur);cur=""}else cur+=c}out.push(cur);return out});
  const h=rows.shift();return rows.map(r=>Object.fromEntries(h.map((k,i)=>[k,r[i]??""])));
}
const TEAM={ATL:["Atlanta Hawks","#C8102E"],BOS:["Boston Celtics","#007A33"],BRK:["Brooklyn Nets","#000000"],CHO:["Charlotte Hornets","#1D1160"],CHI:["Chicago Bulls","#CE1141"],CLE:["Cleveland Cavaliers","#860038"],DAL:["Dallas Mavericks","#00538C"],DEN:["Denver Nuggets","#0E2240"],DET:["Detroit Pistons","#C8102E"],GSW:["Golden State Warriors","#1D428A"],HOU:["Houston Rockets","#CE1141"],IND:["Indiana Pacers","#002D62"],LAC:["LA Clippers","#C8102E"],LAL:["Los Angeles Lakers","#552583"],MEM:["Memphis Grizzlies","#5D76A9"],MIA:["Miami Heat","#98002E"],MIL:["Milwaukee Bucks","#00471B"],MIN:["Minnesota Timberwolves","#0C2340"],NOP:["New Orleans Pelicans","#0C2340"],NYK:["New York Knicks","#006BB6"],OKC:["Oklahoma City Thunder","#007AC1"],ORL:["Orlando Magic","#0077C0"],PHI:["Philadelphia 76ers","#006BB6"],PHO:["Phoenix Suns","#1D1160"],POR:["Portland Trail Blazers","#E03A3E"],SAC:["Sacramento Kings","#5A2D81"],SAS:["San Antonio Spurs","#000000"],TOR:["Toronto Raptors","#CE1141"],UTA:["Utah Jazz","#002B5C"],WAS:["Washington Wizards","#002B5C"]};
const nick=a=>TEAM[a]?TEAM[a][0].split(" ").slice(a==="POR"?-2:-1).join(" "):a;
const logo=(a,s)=>`<img src="img/badges/${a}.svg" alt="" width="${s}" height="${s}" onerror="this.style.visibility='hidden'">`;
const myTeam=()=>{try{return(window.appNav&&appNav.team())||localStorage.getItem("myTeam")}catch(e){return null}};
const fmtDay=d=>new Date(d+"T12:00:00").toLocaleDateString(undefined,{weekday:"short",month:"short",day:"numeric"});
const pctTxt=p=>Math.round(p*100)+"%";
// A pick's colour on the bar is the team's colour; a black team (Nets, Spurs) reads as ink in dark mode.
const teamColor=a=>{const c=TEAM[a]?TEAM[a][1]:"#888";return c==="#000000"?getComputedStyle(document.documentElement).getPropertyValue("--ink").trim()||c:c};

let GAMES=[],POWER=[],day=null;

function record(rows){const w=rows.filter(r=>r.correct==="1").length,l=rows.filter(r=>r.correct==="0").length;return{w,l,pct:w+l?w/(w+l):null}}
function stats(){
  const done=GAMES.filter(r=>r.correct!=="");
  const live=record(done.filter(r=>r.mode==="live")),back=record(done.filter(r=>r.mode==="backtest")),all=record(done);
  const sure=record(done.filter(r=>Math.max(r.p,1-r.p)>=0.65));
  // Brier score: mean squared gap between the chance we gave and what happened (0 perfect, 0.25 coin flip)
  const brier=done.length?done.reduce((s,r)=>{const hw=+r.home_pts>+r.away_pts?1:0;return s+(r.p-hw)**2},0)/done.length:null;
  const box=(k,rec,n)=>`<div class="stat"><div class="k">${k}</div><div class="v">${rec.w+rec.l?rec.w+"–"+rec.l:"–"}</div><div class="n">${n(rec)}</div></div>`;
  $("#stats").innerHTML=
    box("Live picks",live,r=>r.w+r.l?pctTxt(r.pct)+" right, locked on game day":"First live picks are tonight")+
    box("Backtest",back,r=>r.w+r.l?pctTxt(r.pct)+" right, games before launch":"No backtest games")+
    box("Confident picks",sure,r=>r.w+r.l?"65%+ favorites, "+pctTxt(r.pct)+" right":"No 65%+ picks graded yet")+
    vegasBox()+
    `<div class="stat"><div class="k">Accuracy score</div><div class="v">${brier==null?"–":brier.toFixed(3)}</div><div class="n">Brier score over ${done.length} games (0.25 = coin flip, lower is better)</div></div>`;
}
// Vegas: the betting line for a game (from the pick row itself, else data/odds.csv; closing line preferred)
let ODDS={};
function vegas(r){const s=r.market_spread!==undefined&&r.market_spread!==""?+r.market_spread:null,p=r.market_prob!==undefined&&r.market_prob!==""?+r.market_prob:null;
  if(s!=null||p!=null)return{spread:s,prob:p};const o=ODDS[r.date+"|"+r.away+"|"+r.home];return o?{spread:o.home_spread===""?null:+o.home_spread,prob:o.home_prob===""?null:+o.home_prob}:null}
function vegasPick(r,v){if(v.prob!=null&&v.prob!==.5)return v.prob>.5?r.home:r.away;if(v.spread!=null&&v.spread!==0)return v.spread<0?r.home:r.away;return null}
function vegasBox(){let us=0,them=0,n=0,dis=0,disW=0;
  GAMES.filter(r=>r.correct!==""&&r.status==="final").forEach(r=>{const v=vegas(r);if(!v)return;const vp=vegasPick(r,v);if(!vp)return;const win=+r.home_pts>+r.away_pts?r.home:r.away;
    n++;if(r.pick===win)us++;if(vp===win)them++;if(vp!==r.pick){dis++;if(r.pick===win)disW++}});
  return `<div class="stat"><div class="k">Us vs. Vegas</div><div class="v">${n?us+"–"+them:"–"}</div><div class="n">${n?`Games called right out of the same ${n}: us ${us}, Vegas favorites ${them}. When we disagreed, we won ${disW} of ${dis}.`:"Fills in as betting lines are saved"}</div></div>`}
// Confidence tiers: how sure a pick is (the picked side's win chance), and how that tier has done on live picks
const TIERS=[[.75,"Strong",4],[.65,"Confident",3],[.55,"Lean",2],[0,"Toss-up",1]];
const tierOf=r=>TIERS.find(t=>Math.max(r.p,1-r.p)>=t[0]);
const winner=r=>+r.home_pts>+r.away_pts?r.home:r.away;
function graded(){return GAMES.filter(r=>r.mode==="live"&&r.status==="final"&&r.correct!=="")}
function tierRec(t){return record(graded().filter(r=>tierOf(r)===t))}
function tierTag(r){const t=tierOf(r),rec=tierRec(t);
  return ` · <span class="tier t${t[2]}" title="${rec.w+rec.l>=10?`${t[1]} picks have won ${rec.w} of ${rec.w+rec.l} this season`:"Not enough graded picks in this tier yet"}">${t[1]}${rec.w+rec.l>=10?" · "+pctTxt(rec.pct)+" hit":""}</span>`}
function trackRecord(){
  const done=graded();if(!done.length)return;
  const vg=rows=>{let w=0,n=0;rows.forEach(r=>{const v=vegas(r),vp=v&&vegasPick(r,v);if(!vp)return;n++;if(vp===winner(r))w++});return{w,n}};
  const pc=(w,n)=>n?pctTxt(w/n):"–";
  const first=done.reduce((m,r)=>r.date<m?r.date:m,"9999");
  $("#trackSub").textContent=`Every live pick since ${fmtDay(first)}, locked before tip-off and never edited afterward. Vegas is the betting favorite in the same games.`;
  $("#trackTier").innerHTML=`<thead><tr><th>How sure we were</th><th class="num">Picks</th><th class="num">Record</th><th class="num">We said</th><th class="num">Won</th><th class="num">Vegas favorites</th></tr></thead><tbody>`+
    TIERS.slice().reverse().map(t=>{const rows=done.filter(r=>tierOf(r)===t);if(!rows.length)return"";const rec=record(rows),v=vg(rows);
      const said=rows.reduce((s,r)=>s+Math.max(r.p,1-r.p),0)/rows.length,hi=TIERS[TIERS.indexOf(t)-1];
      return `<tr><td><span class="tier t${t[2]}">${t[1]}</span> <span class="sub" style="white-space:nowrap">${Math.round(t[0]*100)||50}${hi?"–"+Math.round(hi[0]*100)+"%":"%+"}</span></td><td class="num">${rows.length}</td><td class="num">${rec.w}–${rec.l}</td><td class="num">${pctTxt(said)}</td><td class="num"><b>${pctTxt(rec.pct)}</b></td><td class="num">${v.n?`${v.w}–${v.n-v.w} · ${pc(v.w,v.n)}`:"–"}</td></tr>`}).join("")+"</tbody>";
  // Week by week (weeks start Monday), newest first, with the season running total
  const wk=d=>{const x=new Date(d+"T12:00:00");x.setDate(x.getDate()-((x.getDay()+6)%7));return x.toISOString().slice(0,10)};
  const weeks=[...new Set(done.map(r=>wk(r.date)))].sort();let cw=0,cl=0;
  const out=weeks.map(k=>{const rows=done.filter(r=>wk(r.date)===k),rec=record(rows),v=vg(rows);cw+=rec.w;cl+=rec.l;return{k,rec,v,cw,cl}}).reverse();
  $("#trackWeek").innerHTML=`<thead><tr><th>Week of</th><th class="num">Record</th><th>Hit rate</th><th class="num">Vegas favorites</th><th class="num">Season</th></tr></thead><tbody>`+
    out.map(o=>`<tr><td>${new Date(o.k+"T12:00:00").toLocaleDateString(undefined,{month:"short",day:"numeric"})}</td><td class="num">${o.rec.w}–${o.rec.l}</td><td><div class="bar" role="img" aria-label="${pctTxt(o.rec.pct)} right"><span style="width:${o.rec.pct*100}%;background:var(--accent)"></span></div></td><td class="num">${o.v.n?`${o.v.w}–${o.v.n-o.v.w}`:"–"}</td><td class="num">${o.cw}–${o.cl} · ${pctTxt(o.cw/(o.cw+o.cl))}</td></tr>`).join("")+"</tbody>";
  $("#trackCard").hidden=false;
}
function days(){
  const ds=[...new Set(GAMES.map(r=>r.date))].sort();
  if(!day||!ds.includes(day))day=ds[ds.length-1];
  $("#days").innerHTML=ds.map(d=>{const rec=record(GAMES.filter(r=>r.date===d&&r.correct!==""));const n=GAMES.filter(r=>r.date===d).length;
    return `<button type="button" data-d="${d}" aria-pressed="${d===day}">${fmtDay(d)}<small>${rec.w+rec.l?rec.w+"–"+rec.l:n+" games"}</small></button>`}).join("");
  const on=$("#days [aria-pressed=true]");if(on){const d=on.parentElement;d.scrollLeft=on.offsetLeft-d.offsetLeft-d.clientWidth+on.offsetWidth+8}  // scroll only the day strip, not the page

}
function games(){
  const mt=myTeam();
  const rows=GAMES.filter(r=>r.date===day).sort((a,b)=>{const m=x=>(x.away===mt||x.home===mt)?0:1;return m(a)-m(b)});
  const latest=day===GAMES.reduce((m,r)=>r.date>m?r.date:m,"");
  const mode=rows[0]?rows[0].mode:"";
  $("#eyebrow").textContent=(latest?"Tonight · ":"")+fmtDay(day);
  $("h1").textContent=latest&&rows.some(r=>r.status==="upcoming")?"Tonight's picks":"Picks for "+fmtDay(day);
  const rec=record(rows.filter(r=>r.correct!==""));
  $("#nightnote").textContent=(mode==="backtest"?"Backtest night: picked with results from earlier nights only, no injury news. ":"Picks locked on game day. ")+(rec.w+rec.l?`${rows.some(r=>r.status!=="final")?"So far":"Went"} ${rec.w}–${rec.l}.`:"Scores come from ESPN and fill in as the data refreshes.");
  $("#games").innerHTML=rows.length?rows.map(card).join(""):`<p class="empty">No games this night.</p>`;
}
function card(r){
  const mt=myTeam(),final=r.status==="final";
  const hw=final&&+r.home_pts>+r.away_pts,aw=final&&!hw;
  const pa=1-r.p,ph=r.p,spread=Math.abs(r.margin).toFixed(1);
  const fav=r.pick,line=+spread<0.5?"Pick'em":`${nick(fav)} by ${spread}`;
  const verdict=final?`<span class="verdict ${r.correct==="1"?"hit":"miss"}">${r.correct==="1"?"✓ Called it":"✗ Missed"}</span>`:r.status==="live"&&r.live?`<span class="verdict live">● ${esc(r.live)}</span>`:`<span>${esc(r.time_et?r.time_et.replace(/p$/," pm").replace(/a$/," am")+" ET":"")}</span>`;
  const row=(a,p,score,isHome)=>`<div class="tm${a===r.pick?" pick":""}">${logo(a,26)}<span class="nm">${esc(TEAM[a]?TEAM[a][0]:a)}</span>${isHome?'<span class="home">HOME</span>':""}</div><div class="pct">${pctTxt(p)}${final?`<small>${esc(score)}</small>`:""}</div>`;
  const facts=[];
  if(r.factors)r.factors.split(" | ").forEach(f=>facts.push(esc(f)));
  if(r.away_injuries)facts.push(`<b>${esc(nick(r.away))}:</b> ${esc(r.away_injuries)}`);
  if(r.home_injuries)facts.push(`<b>${esc(nick(r.home))}:</b> ${esc(r.home_injuries)}`);
  return `<article class="card game${r.away===mt||r.home===mt?" mine":""}">
    <div class="ghead"><span>${esc(nick(r.away))} at ${esc(nick(r.home))}</span>${verdict}</div>
    <div class="teams">${row(r.away,pa,r.away_pts,false)}${row(r.home,ph,r.home_pts+(r.ot?" "+r.ot:""),true)}</div>
    <div class="bar" role="img" aria-label="${esc(nick(r.away))} ${pctTxt(pa)}, ${esc(nick(r.home))} ${pctTxt(ph)}"><span style="width:${pa*100}%;background:${teamColor(r.away)}"></span><span style="width:${ph*100}%;background:${teamColor(r.home)};opacity:.85"></span></div>
    <div class="line">Pick <b>${esc(nick(r.pick))}</b>${tierTag(r)} · line ${esc(line)}${vline(r)}${final?` · final ${esc(nick(aw?r.away:r.home))} by ${Math.abs(r.home_pts-r.away_pts)}`:""}</div>
    ${facts.length?`<ul class="facts">${facts.map(f=>`<li>${f}</li>`).join("")}</ul>`:""}
  </article>`;
}
function vline(r){const v=vegas(r);if(!v)return"";let t="";
  if(v.spread!=null)t=Math.abs(v.spread)<0.5?"Pick'em":`${nick(v.spread<0?r.home:r.away)} −${Math.abs(v.spread).toFixed(1)}`;else if(v.prob!=null)t=`${nick(v.prob>=.5?r.home:r.away)} ${pctTxt(Math.max(v.prob,1-v.prob))}`;
  if(!t)return"";const vp=vegasPick(r,v);return ` · <span class="vg${vp&&vp!==r.pick?" dis":""}" title="Betting market line">Vegas ${esc(t)}${vp&&vp!==r.pick?" (disagrees)":""}</span>`}
function power(){
  const mt=myTeam(),sg=v=>(v>0?"+":v<0?"−":"")+Math.abs(v).toFixed(1),cl=v=>v>=0.05?"pos":v<=-0.05?"neg":"";
  $("#power").innerHTML=`<thead><tr><th class="num">#</th><th>Team</th><th class="num">Rating</th><th class="num">Roster</th><th class="num">Form</th><th class="num">W–L</th><th>Missing tonight</th></tr></thead><tbody>`+
    POWER.map(t=>`<tr class="${t.team===mt?"mine":""}"><td class="num">${t.rank}</td><td><span class="tm">${logo(t.team,20)}<span class="nm">${esc(nick(t.team))}</span></span></td><td class="num ${cl(+t.rating)}"><b>${sg(+t.rating)}</b></td><td class="num">${sg(+t.roster_tonight)}</td><td class="num ${cl(+t.form)}">${sg(+t.form)}</td><td class="num">${t.wins}–${t.losses}</td><td class="out">${esc(t.out||"")}</td></tr>`).join("")+"</tbody>";
}
function draw(){stats();days();games();trackRecord();power()}
$("#days").addEventListener("click",e=>{const b=e.target.closest("button[data-d]");if(!b)return;day=b.dataset.d;days();games()});
window.addEventListener("storage",e=>{if(e.key==="myTeam")draw()});
Promise.all(["predictions","team_power"].map(n=>fetch(`data/${n}.csv`).then(r=>{if(!r.ok)throw new Error(n);return r.text()})).concat(fetch("data/odds.csv").then(r=>r.ok?r.text():"").catch(()=>""))).then(([pc,tc,oc])=>{
  if(oc)parseCSV(oc).forEach(o=>{const k=o.date+"|"+o.away+"|"+o.home;if(!ODDS[k]||o.kind==="close")ODDS[k]=o});
  GAMES=parseCSV(pc).map(r=>({...r,p:+r.home_prob,margin:+r.home_margin}));
  POWER=parseCSV(tc);
  draw();
}).catch(e=>{$("#games").innerHTML=`<p class="err">Couldn't load the prediction data (${esc(e.message)}).</p>`});
})();
