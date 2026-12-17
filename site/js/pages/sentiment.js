const TEAM_NAMES={ATL:"Atlanta Hawks",BOS:"Boston Celtics",BRK:"Brooklyn Nets",CHO:"Charlotte Hornets",CHI:"Chicago Bulls",CLE:"Cleveland Cavaliers",DAL:"Dallas Mavericks",DEN:"Denver Nuggets",DET:"Detroit Pistons",GSW:"Golden State Warriors",HOU:"Houston Rockets",IND:"Indiana Pacers",LAC:"LA Clippers",LAL:"Los Angeles Lakers",MEM:"Memphis Grizzlies",MIA:"Miami Heat",MIL:"Milwaukee Bucks",MIN:"Minnesota Timberwolves",NOP:"New Orleans Pelicans",NYK:"New York Knicks",OKC:"Oklahoma City Thunder",ORL:"Orlando Magic",PHI:"Philadelphia 76ers",PHO:"Phoenix Suns",POR:"Portland Trail Blazers",SAC:"Sacramento Kings",SAS:"San Antonio Spurs",TOR:"Toronto Raptors",UTA:"Utah Jazz",WAS:"Washington Wizards"};
const nick=a=>(TEAM_NAMES[a]||a).replace("Portland Trail Blazers","Trail Blazers").split(" ").slice(-1)[0];
const esc=s=>String(s??"").replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
const sg=v=>v===""||v==null?"":(v>0?"+":v<0?"−":"")+Math.abs(v);
const badge=(a,s)=>`<img class="badge" src="img/badges/${a}.svg" alt="" width="${s}" height="${s}" onerror="this.style.visibility='hidden'">`;
function parseCSV(t){
  const rows=t.trim().split("\n").map(l=>{const out=[];let cur="",q=false;for(const c of l.replace(/\r$/,"")){if(c==='"')q=!q;else if(c===","&&!q){out.push(cur);cur=""}else cur+=c}out.push(cur);return out});
  const h=rows.shift();return rows.map(r=>Object.fromEntries(h.map((k,i)=>[k,r[i]??""])));
}
const get=n=>fetch(`data/${n}.csv`).then(r=>{if(!r.ok)throw new Error(n);return r.text()}).then(parseCSV);
const myTeam=()=>{try{return(window.appNav&&appNav.team())||localStorage.getItem("myTeam")}catch(e){return null}};

let teams=[],players=[],sources={},sortKey="score";
const tip=document.getElementById("tip");

function bar(v){const w=Math.min(50,Math.abs(v)/2);return v>=0?`<div class="bar up" style="width:${w}%"></div>`:`<div class="bar down" style="width:${w}%"></div>`}
function srcList(keys){const ks=keys.split(" ").filter(Boolean);return `${ks.length} source${ks.length==1?"":"s"}: ${ks.join(" · ")}`}

function rowHTML(r,i,kind){
  const v=kind==="team"&&sortKey==="gap"?r.gap:r.score;
  const label=kind==="team"?`<span class="full">${esc(TEAM_NAMES[r.Team]||r.Team)}</span><span class="short">${esc(nick(r.Team))}</span><small>${esc(r.record)}</small>`:`<span>${esc(r.Player)}</span><small>${esc(r.Team)}</small>`;
  const aria=kind==="team"?`${TEAM_NAMES[r.Team]}: ${sg(r.score)}, ${r.label}`:`${r.Player}: ${sg(r.score)}, ${r.label}`;
  return `<div class="row${r.Team===myTeam()&&kind==="team"?" me":""}" data-kind="${kind}" data-i="${i}">
    <div class="name">${badge(r.Team,20)}${label}</div>
    <div class="track">${bar(v)}</div>
    <div class="val num">${sg(v)||"0"}</div>
    <button class="hit" aria-label="${esc(aria)}"></button></div>`;
}

function tipHTML(kind,r){
  if(kind==="team")return `<b>${esc(TEAM_NAMES[r.Team])}</b> <span class="k">${esc(r.record)} · #${r.rank} of 30</span><br>${esc(r.storyline)}<br><span class="k">Score ${sg(r.score)} (${esc(r.label)})${r.change!==""?` · ${sg(+r.change)} vs last week`:""} · preseason tone ${sg(+r.preseason_tone)}, this week ${sg(+r.week_tone)}</span><br><span class="k">${esc(srcList(r.sources))}</span>`;
  return `<b>${esc(r.Player)}</b> <span class="k">${esc(r.Team)}</span><br>${esc(r.note)}<br><span class="k">Score ${sg(r.score)} (${esc(r.label)})${r.change!==""?` · ${sg(+r.change)} vs last week`:""} </span><br><span class="k">${esc(srcList(r.sources))}</span>`;
}

function drawTeams(){
  const list=[...teams].sort((a,b)=>sortKey==="gap"?b.gap-a.gap:b.score-a.score);
  document.getElementById("teams").innerHTML=list.map((r,i)=>rowHTML(r,teams.indexOf(r),"team")).join("");
  document.getElementById("tsub").textContent=sortKey==="gap"?"This week's coverage minus the preseason outlook":"Media sentiment this week";
  document.getElementById("gapnote").hidden=sortKey!=="gap";
}
function drawPlayers(){
  const t=document.getElementById("pteam").value;
  const list=players.filter(p=>!t||p.Team===t);
  document.getElementById("players").innerHTML=list.length?list.map(p=>rowHTML(p,players.indexOf(p),"player")).join(""):`<p class="empty">No players tracked for this team yet.</p>`;
}
function drawMine(){
  const el=document.getElementById("mine"),t=myTeam(),r=teams.find(x=>x.Team===t);
  if(!r){el.innerHTML=`<div><h2>Your team</h2><p class="empty" style="margin:6px 0 0">Pick your team from the top bar to see its pulse here.</p></div>`;return}
  const ps=players.filter(p=>p.Team===t);
  el.innerHTML=`<div><div class="who">${badge(t,56)}<div><p class="lab">Your team · #${r.rank} of 30</p><h2>${esc(TEAM_NAMES[t])}</h2></div></div>
    <p style="margin:14px 0 0"><span class="big num">${sg(r.score)||"0"}</span> <span class="lab">${esc(r.label)}${r.change!==""?` · ${sg(+r.change)} vs last week`:""}</span></p>
    <p style="margin:6px 0 0">${esc(r.storyline)}</p></div>
    <div><p class="lab">Players in the coverage</p>${ps.length?`<ul>${ps.map(p=>`<li><span><b>${esc(p.Player)}</b> · ${esc(p.note)}</span><span class="num">${sg(p.score)||"0"}</span></li>`).join("")}</ul>`:`<p class="empty">No player storylines this week.</p>`}</div>`;
  const pt=document.getElementById("pteam");if(!pt.dataset.touched&&ps.length){pt.value=t;drawPlayers()}
}
function drawTables(){
  document.getElementById("ttable").innerHTML=`<thead><tr><th>#</th><th>Team</th><th>Rec</th><th>Score</th><th>Vs. pre</th><th>Storyline</th></tr></thead><tbody>${[...teams].sort((a,b)=>a.rank-b.rank).map(r=>`<tr><td class="num">${r.rank}</td><td>${esc(r.Team)}</td><td class="num">${esc(r.record)}</td><td class="num">${sg(r.score)||0}</td><td class="num">${sg(r.gap)||0}</td><td>${esc(r.storyline)}</td></tr>`).join("")}</tbody>`;
  document.getElementById("ptable").innerHTML=`<thead><tr><th>Player</th><th>Team</th><th>Score</th><th>Note</th></tr></thead><tbody>${players.map(p=>`<tr><td>${esc(p.Player)}</td><td>${esc(p.Team)}</td><td class="num">${sg(p.score)||0}</td><td>${esc(p.note)}</td></tr>`).join("")}</tbody>`;
}

function showTip(row,x,y){
  const r=row.dataset.kind==="team"?teams[row.dataset.i]:players[row.dataset.i];
  tip.innerHTML=tipHTML(row.dataset.kind,r);tip.hidden=false;
  const w=tip.offsetWidth,h=tip.offsetHeight;
  tip.style.left=Math.max(8,Math.min(innerWidth-w-8,x+14))+"px";
  tip.style.top=Math.max(8,y+h+20>innerHeight?y-h-14:y+14)+"px";
}
document.addEventListener("pointermove",e=>{const row=e.target.closest&&e.target.closest(".row");if(row&&e.pointerType==="mouse")showTip(row,e.clientX,e.clientY);else if(e.pointerType==="mouse")tip.hidden=true});
document.addEventListener("click",e=>{const row=e.target.closest&&e.target.closest(".row");document.querySelectorAll(".row.on").forEach(x=>x.classList.remove("on"));if(row){row.classList.add("on");const b=row.getBoundingClientRect();showTip(row,b.left+b.width/3,b.bottom-6)}else tip.hidden=true});
document.addEventListener("focusin",e=>{const row=e.target.closest&&e.target.closest(".row");if(row){const b=row.getBoundingClientRect();showTip(row,b.left+b.width/3,b.bottom-6)}});
document.addEventListener("keydown",e=>{if(e.key==="Escape")tip.hidden=true});
addEventListener("scroll",()=>{tip.hidden=true},{passive:true});
document.querySelectorAll(".seg button").forEach(b=>b.onclick=()=>{sortKey=b.dataset.sort;document.querySelectorAll(".seg button").forEach(x=>x.setAttribute("aria-pressed",x===b));drawTeams()});
document.getElementById("pteam").onchange=e=>{e.target.dataset.touched=1;drawPlayers()};
addEventListener("storage",e=>{if(e.key==="myTeam"){drawMine();drawTeams()}});

// Postgame film & presser intel: written by pipeline/video_scout.py on the twice-daily data run
(async()=>{
  const el=document.getElementById("vids");
  try{
    const d=await fetch("data/video_intel.json",{cache:"no-cache"}).then(r=>{if(!r.ok)throw 0;return r.json()});
    const items=(d.items||[]).slice(0,8);if(!items.length)throw 0;
    let me="";try{me=localStorage.getItem("myTeam")||""}catch(e){}
    items.sort((a,b)=>((b.teams||[]).includes(me))-((a.teams||[]).includes(me)));
    const list=(lab,xs)=>xs&&xs.length?`<p class="lab">${lab}</p><ul>${xs.map(x=>`<li>${esc(x)}</li>`).join("")}</ul>`:"";
    el.innerHTML=items.map(v=>{const safe=/^https:\/\/www\.youtube\.com\/watch\?v=[\w-]+$/.test(v.url||"")?v.url:"";
      const when=v.published?new Date(v.published).toLocaleDateString("en-US",{month:"short",day:"numeric"}):"";
      const sig=["positive","neutral","negative"].includes(v.sentiment_signal)?v.sentiment_signal:"neutral";
      return `<article class="vcard${(v.teams||[]).includes(me)?" me":""}">
        <div class="vt">${(v.teams||[]).map(t=>badge(t,20)).join("")}<span>${esc((v.teams||[]).join(" · "))}${when?" · "+esc(when):""}</span><span class="sig ${sig}">${sig}</span></div>
        <h3>${safe?`<a href="${esc(safe)}" target="_blank" rel="noopener">${esc(v.title)} ↗</a>`:esc(v.title)}</h3>
        ${v.sentiment_note?`<p>${esc(v.sentiment_note)}</p>`:""}
        ${list("Injuries",v.injury_notes)}${list("Rotation",v.rotation_shifts)}
        ${!(v.injury_notes||[]).length&&!(v.rotation_shifts||[]).length?`<p class="sub">No injury or rotation news in this clip.</p>`:""}
      </article>`}).join("");
    if(d.updated_at)document.getElementById("filmsub").insertAdjacentHTML("beforeend",` <span class="num">Updated ${esc(new Date(d.updated_at).toLocaleString("en-US",{month:"short",day:"numeric",hour:"numeric",minute:"2-digit"}))}.</span> AI-generated from the video: check the clip before quoting it.`);
  }catch(e){el.innerHTML=`<p class="empty">No film breakdowns yet. Check back after the next data run (about 4:30pm and 2am ET).</p>`}
})();

(async()=>{
  try{
    const [t,p,s]=await Promise.all([get("sentiment_teams"),get("sentiment_players"),get("sentiment_sources")]);
    teams=t.map(r=>({...r,score:+r.score,gap:+r.gap,rank:+r.rank,mentions:+r.mentions,change:r.change===""?"":+r.change}));
    players=p.map(r=>({...r,score:+r.score,mentions:+r.mentions,change:r.change===""?"":+r.change}));
    s.forEach(r=>{const m=r.source.match(/^(.*?)\s+(https?:\/\/\S+)$/);sources[r.key]={label:m?m[1]:r.source,url:m?m[2]:""}});
    const wk=t[0]&&t[0].week;if(wk)document.getElementById("week").textContent="Weekly sentiment · week of "+new Date(wk+"T12:00:00").toLocaleDateString("en-US",{month:"short",day:"numeric",year:"numeric"});
    const sel=document.getElementById("pteam");
    [...new Set(players.map(p=>p.Team))].sort((a,b)=>(TEAM_NAMES[a]||a).localeCompare(TEAM_NAMES[b]||b)).forEach(a=>sel.insertAdjacentHTML("beforeend",`<option value="${a}">${esc(TEAM_NAMES[a]||a)}</option>`));
    document.getElementById("sources").innerHTML=Object.entries(sources).map(([k,v])=>`<li><span class="k">${esc(k)}</span>${v.url?`<a href="${esc(v.url)}" target="_blank" rel="noopener">${esc(v.label)}</a>`:esc(v.label)}</li>`).join("");
    drawTeams();drawPlayers();drawMine();drawTables();
  }catch(e){document.getElementById("teams").innerHTML=`<p class="empty">Couldn't load this week's sentiment data.</p>`}
})();
