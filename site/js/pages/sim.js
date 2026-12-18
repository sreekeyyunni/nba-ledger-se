(()=>{
const TEAM_NAMES={ATL:"Atlanta Hawks",BOS:"Boston Celtics",BRK:"Brooklyn Nets",CHO:"Charlotte Hornets",CHI:"Chicago Bulls",CLE:"Cleveland Cavaliers",DAL:"Dallas Mavericks",DEN:"Denver Nuggets",DET:"Detroit Pistons",GSW:"Golden State Warriors",HOU:"Houston Rockets",IND:"Indiana Pacers",LAC:"LA Clippers",LAL:"Los Angeles Lakers",MEM:"Memphis Grizzlies",MIA:"Miami Heat",MIL:"Milwaukee Bucks",MIN:"Minnesota Timberwolves",NOP:"New Orleans Pelicans",NYK:"New York Knicks",OKC:"Oklahoma City Thunder",ORL:"Orlando Magic",PHI:"Philadelphia 76ers",PHO:"Phoenix Suns",POR:"Portland Trail Blazers",SAC:"Sacramento Kings",SAS:"San Antonio Spurs",TOR:"Toronto Raptors",UTA:"Utah Jazz",WAS:"Washington Wizards"};
const $=s=>document.querySelector(s);
const esc=s=>String(s??"").replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
const badge=(a,s)=>`<img class="badge" src="img/badges/${a}.svg" alt="" width="${s}" height="${s}" onerror="this.style.visibility='hidden'">`;
const myTeam=()=>{try{return(window.appNav&&appNav.team())||localStorage.getItem("myTeam")}catch(e){return null}};
const pct=x=>x>=0.995?">99%":x>0&&x<0.005?"<1%":Math.round(x*100)+"%";
// cell shade by probability, team color at full strength
const shade=x=>`style="background:color-mix(in srgb,var(--team) ${Math.round(Math.min(1,x)*70)}%,transparent);${x>0.55?"color:#fff":""}"`;
let D=null,R=null,team=null,open=new Set();
const ALIAS={"ronald holland":"ron holland"};
const norm=s=>{const k=String(s).normalize("NFD").replace(/[̀-ͯ]/g,"").toLowerCase().replace(/[.'’]/g,"").replace(/\b(jr|sr|ii|iii|iv)\b/g,"").replace(/[^a-z]+/g," ").trim();return ALIAS[k]||k};
function dedupe(d){const seen=new Set(),hit=new Set();d.players=d.players.filter(p=>{const k=norm(p[0])+"|"+p[1];if(seen.has(k)){hit.add(p[1]);return false}seen.add(k);return true});hit.forEach(t=>{d.teams[t].roster=SeasonSim.teamRating(d,d.players.filter(p=>p[1]===t))})}
const ord=n=>n+(n%10===1&&n!==11?"st":n%10===2&&n!==12?"nd":n%10===3&&n!==13?"rd":"th");
function seedRange(sd){let lo=0,hi=14,c=0;for(let i=0;i<15;i++){c+=sd[i];if(c<0.1)lo=i+1}c=0;for(let i=14;i>=0;i--){c+=sd[i];if(c<0.1)hi=i-1}return lo===hi?ord(lo+1):`${ord(lo+1)}–${ord(hi+1)}`}
function mine(){
  const o=R.teams[team];if(!o){$("#mine").innerHTML="";return}
  const mx=Math.max(...o.seeds,0.01);
  $("#mine").innerHTML=`<div class="who">${badge(team,52)}<div><p class="eyebrow" style="color:var(--muted)">${o.conf==="E"?"Eastern":"Western"} Conference · ${o.w}-${o.l} so far</p><h2>${esc(TEAM_NAMES[team])}</h2></div></div>
  <div class="kpis"><div class="kpi"><div class="k">Projected</div><div class="v num">${o.projW.toFixed(0)}-${o.projL.toFixed(0)}</div><div class="r">likely seed ${seedRange(o.seeds)}</div></div>
  <div class="kpi"><div class="k">Playoffs</div><div class="v">${pct(o.playoffs)}</div><div class="r">${pct(o.top6)} top 6</div></div>
  <div class="kpi"><div class="k">Play-in</div><div class="v">${pct(o.playin)}</div><div class="r">seeds 7–10</div></div>
  <div class="kpi"><div class="k">Conf finals</div><div class="v">${pct(o.confFinals)}</div><div class="r">${pct(o.finals)} reach Finals</div></div>
  <div class="kpi"><div class="k">Title</div><div class="v">${pct(o.title)}</div><div class="r">rating ${o.rating>0?"+":""}${o.rating.toFixed(1)}</div></div></div>
  <h3>Where they finish in the ${o.conf==="E"?"East":"West"}</h3>
  <div class="seedbars" role="img" aria-label="Seed distribution: ${o.seeds.map((p,i)=>ord(i+1)+" "+pct(p)).join(", ")}">${o.seeds.map((p,i)=>`<div class="${i<6?"po":i<10?"pi":""}" style="height:${Math.max(2,p/mx*100)}%" title="${ord(i+1)} seed: ${pct(p)}"></div>`).join("")}</div>
  <div class="seedlab">${o.seeds.map((p,i)=>`<span>${i+1}</span>`).join("")}</div>
  <div class="legend"><span><i style="background:var(--team)"></i>Top 6</span><span><i style="background:var(--z2)"></i>Play-in</span><span><i style="background:var(--track)"></i>Lottery</span></div>
  ${window.ShareCard?`<p style="margin:14px 0 0"><button type="button" class="btn" id="shareSim">Share card</button></p>`:""}`;
}
function table(c){
  const pctW=o=>o.w+o.l?o.w/(o.w+o.l):0.5,byNow=$("#order").value==="now";
  const rows=Object.entries(R.teams).filter(([t,o])=>o.conf===c).sort((a,b)=>byNow?pctW(b[1])-pctW(a[1])||b[1].w-a[1].w||b[1].projW-a[1].projW:b[1].projW-a[1].projW||b[1].playoffs-a[1].playoffs);
  const lead=rows[0][1],gb=o=>((lead.w-o.w)+(o.l-lead.l))/2;
  $("#"+c).innerHTML=`<thead><tr><th>#</th><th>Team</th><th>Now</th><th>Proj</th><th>Seed spread</th><th>Play-in</th><th>Playoffs</th><th>2nd rd</th><th>Conf finals</th><th>Finals</th><th>Title</th></tr></thead><tbody>${rows.map(([t,o],i)=>{
    const mx=Math.max(...o.seeds,0.01);
    return`<tr data-t="${t}" tabindex="0" class="${t===team?"me ":""}${i===5?"cut6":i===9?"cut":""}" aria-expanded="${open.has(t)}"><td class="num">${i+1}</td><td class="tm">${badge(t,22)}<span>${esc(TEAM_NAMES[t])}</span></td><td class="num">${o.w}-${o.l}${byNow?`<small class="sub"> ${gb(o)?gb(o).toFixed(1)+" GB":"–"}</small>`:""}</td><td class="num">${o.projW.toFixed(1)}-${o.projL.toFixed(1)}</td>
    <td><span class="strip" title="Likely seed ${seedRange(o.seeds)}">${o.seeds.map(p=>`<i style="opacity:${p<0.005?0.08:0.15+0.85*p/mx}"></i>`).join("")}</span></td>
    ${["playin","playoffs","semis","confFinals","finals","title"].map(k=>`<td><span class="pc" ${shade(o[k])}>${pct(o[k])}</span></td>`).join("")}</tr>${open.has(t)?`<tr class="det"><td colspan="11">Seed odds: ${o.seeds.map((p,k)=>p>=0.005?`<b>${ord(k+1)}</b> ${pct(p)}`:"").filter(Boolean).join(" · ")}. Rating ${o.rating>0?"+":""}${o.rating.toFixed(1)} points vs an average team.</td></tr>`:""}`}).join("")}</tbody>`;
}
function draw(){mine();table("E");table("W")}
// Share card (sharecard.js): this team's projection; #team=XXX reopens the sim on the same team
function shareSim(){const o=R.teams[team],conf=o.conf==="E"?"East":"West",n=+$("#sims").value;
  const url=location.origin+location.pathname+"#team="+team;history.replaceState(null,"","#team="+team);
  const head=o.title>=0.15?`title favorites at ${pct(o.title)}`:o.playoffs>=0.85?`a lock for the playoffs`:o.playoffs>=0.5?`playoff team, ${pct(o.playoffs)}`:o.playin+o.playoffs>=0.5?`play-in bubble`:`lottery bound`;
  ShareCard.open({kind:`Season sim · ${n.toLocaleString()} seasons`,what:"projection",title:`${TEAM_NAMES[team]}: ${o.projW.toFixed(0)}-${o.projL.toFixed(0)}, ${head}`,teams:[team],
    stats:[{k:"Projected",v:`${o.projW.toFixed(0)}-${o.projL.toFixed(0)}`,sub:`${o.w}-${o.l} so far`},{k:"Seed",v:seedRange(o.seeds),sub:"likely, in the "+conf},{k:"Playoffs",v:pct(o.playoffs),sub:pct(o.playin)+" play-in"},{k:"Conf finals",v:pct(o.confFinals),sub:pct(o.finals)+" Finals"},{k:"Title",v:pct(o.title),sub:"rating "+(o.rating>0?"+":"")+o.rating.toFixed(1)}],
    lines:Object.entries(R.teams).filter(([,x])=>x.conf===o.conf).sort((a,b)=>b[1].title-a[1].title).slice(0,3).map(([t,x],i)=>`${conf} title race #${i+1}: ${TEAM_NAMES[t]}, ${pct(x.title)} to win it all, ${x.projW.toFixed(0)} wins`),
    verdict:`Rest of the season played ${n.toLocaleString()} times, data ${String(D.generated||"").slice(0,10)}`,
    note:"Season sim",url,text:`The sim has the ${TEAM_NAMES[team]} at ${o.projW.toFixed(0)}-${o.projL.toFixed(0)} with ${pct(o.playoffs)} playoff odds and ${pct(o.title)} to win it all.`,filename:"season-sim-"+team})}
document.addEventListener("click",e=>{if(e.target.closest("#shareSim")&&R)shareSim()},true);
addEventListener("sharecard",()=>{if(R)mine()});
function run(){
  $("#mine").setAttribute("aria-busy","true");
  setTimeout(()=>{const t0=performance.now();R=SeasonSim.run(D,{sims:+$("#sims").value});draw();$("#mine").removeAttribute("aria-busy");
    $("#stamp").textContent=`${(+$("#sims").value).toLocaleString()} seasons in ${((performance.now()-t0)/1000).toFixed(1)}s · ${D.games.length} games left · data ${String(D.generated||"").slice(0,10)}`},20);
}
document.addEventListener("click",e=>{const tr=e.target.closest("tbody tr[data-t]");if(!tr)return;const t=tr.dataset.t;open.has(t)?open.delete(t):open.add(t);table(R.teams[t].conf)});
document.addEventListener("keydown",e=>{if((e.key==="Enter"||e.key===" ")&&e.target.matches("tr[data-t]")){e.preventDefault();e.target.click()}});
addEventListener("storage",e=>{if(e.key==="myTeam"&&e.newValue&&TEAM_NAMES[e.newValue]){team=e.newValue;$("#team").value=team;if(R)draw()}});
fetch("data/sim_data.json").then(r=>{if(!r.ok)throw new Error("HTTP "+r.status);return r.json()}).then(d=>{
  dedupe(d);D=d;
  const opts=Object.keys(d.teams).sort((a,b)=>TEAM_NAMES[a].localeCompare(TEAM_NAMES[b]));
  $("#team").innerHTML=opts.map(a=>`<option value="${a}">${esc(TEAM_NAMES[a])}</option>`).join("");
  const ht=(location.hash.match(/^#team=([A-Z]{3})$/)||[])[1],mt=myTeam();team=d.teams[ht]?ht:d.teams[mt]?mt:"WAS";$("#team").value=team;
  $("#team").onchange=e=>{team=e.target.value;draw()};
  $("#order").onchange=draw;
  $("#sims").onchange=run;run();
}).catch(e=>{$("#mine").innerHTML=`<p class="sub">Couldn't load the simulator data (${esc(e.message)}).</p>`});
})();
