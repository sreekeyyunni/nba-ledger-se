(function(){
const TEAM_NAMES={ATL:"Atlanta Hawks",BOS:"Boston Celtics",BRK:"Brooklyn Nets",CHO:"Charlotte Hornets",CHI:"Chicago Bulls",CLE:"Cleveland Cavaliers",DAL:"Dallas Mavericks",DEN:"Denver Nuggets",DET:"Detroit Pistons",GSW:"Golden State Warriors",HOU:"Houston Rockets",IND:"Indiana Pacers",LAC:"LA Clippers",LAL:"Los Angeles Lakers",MEM:"Memphis Grizzlies",MIA:"Miami Heat",MIL:"Milwaukee Bucks",MIN:"Minnesota Timberwolves",NOP:"New Orleans Pelicans",NYK:"New York Knicks",OKC:"Oklahoma City Thunder",ORL:"Orlando Magic",PHI:"Philadelphia 76ers",PHO:"Phoenix Suns",POR:"Portland Trail Blazers",SAC:"Sacramento Kings",SAS:"San Antonio Spurs",TOR:"Toronto Raptors",UTA:"Utah Jazz",WAS:"Washington Wizards"};
const $=s=>document.querySelector(s);
const esc=s=>String(s??"").replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
const nick=a=>(TEAM_NAMES[a]||a).replace("Portland Trail Blazers","Trail Blazers").split(" ").slice(-1)[0];
const badge=(a,s)=>`<img class="badge" src="img/badges/${a}.svg" alt="" width="${s}" height="${s}" onerror="this.style.visibility='hidden'">`;
function parseCSV(t){
  const rows=t.trim().split("\n").map(l=>{const out=[];let cur="",q=false;for(const c of l.replace(/\r$/,"")){if(c==='"')q=!q;else if(c===","&&!q){out.push(cur);cur=""}else cur+=c}out.push(cur);return out});
  const h=rows.shift();return rows.map(r=>Object.fromEntries(h.map((k,i)=>[k,i?+r[i]:r[i]])));
}
const get=n=>fetch(`data/${n}.csv`).then(r=>{if(!r.ok)throw new Error(n);return r.text()}).then(parseCSV);
const myTeam=()=>{try{return(window.appNav&&appNav.team())||localStorage.getItem("myTeam")}catch(e){return null}};

// Formats: pct = share shown as %, ppp = 2 decimals, pg = 1 decimal, rate = 3-decimal stat shown as %
const pct=v=>(v*100).toFixed(1)+"%";
const F={pct,ppp:v=>v.toFixed(2),pg:v=>v.toFixed(1),one:v=>v.toFixed(1)};

const PLAYS=[["prbh","P&R ball handler"],["prroll","P&R roll man"],["iso","Isolation"],["post","Post-up"],["trans","Transition"],["spotup","Spot-up"],["cut","Cut"],["handoff","Handoff"],["offscreen","Off screen"],["putback","Putback"]];
const ZONES=[["ra","At the rim","--z1"],["paint","Paint (non-rim)","--z2"],["mid","Midrange","--z3"],["corner3","Corner 3","--z4"],["atb3","Above-break 3","--z5"]];
// hi = higher is better for the team (null = neither, style only)
const FF=[["pace","Pace (possessions per 48)",F.one,null],["ortg","Offensive rating",F.one,1],["drtg","Defensive rating",F.one,0],
  ["off_efg","Effective FG%",pct,1],["off_tov_pct","Turnover rate",pct,0],["off_oreb_pct","Offensive rebound rate",pct,1],["off_fta_rate","Free throw rate",pct,1],
  ["def_efg","Opponent effective FG%",pct,0],["def_tov_pct","Turnovers forced",pct,1],["def_oreb_pct","Opponent offensive rebound rate",pct,0],["def_fta_rate","Opponent free throw rate",pct,0]];
const TRK=[["drives_pg","Drives",F.pg,null],["passes_pg","Passes made",F.pg,null],["paint_touches_pg","Paint touches",F.pg,null],["elbow_touches_pg","Elbow touches",F.pg,null],["post_touches_pg","Post touches",F.pg,null],
  ["cs_fga_pg","Catch-and-shoot attempts",F.pg,null],["cs_efg","Catch-and-shoot eFG%",pct,1],["pullup_fga_pg","Pull-up attempts",F.pg,null],["pullup_efg","Pull-up eFG%",pct,1]];
// Identity: style measures worth calling out, with words for "a lot" and "little"
const ID=[["pace","Plays fast","Plays slow","possessions per 48",F.one],
  ["off_trans_freq","Runs in transition","Rarely runs","of possessions in transition",pct],
  ["off_prbh_freq","Pick-and-roll heavy","Light on pick-and-roll","of possessions as P&R ball handler",pct],
  ["off_prroll_freq","Feeds the roll man","Rarely hits the roll man","of possessions to the roll man",pct],
  ["off_iso_freq","Iso-heavy","Few isolations","of possessions in isolation",pct],
  ["off_post_freq","Posts up","Almost never posts up","of possessions in the post",pct],
  ["off_spotup_freq","Lots of spot-ups","Few spot-ups","of possessions as spot-ups",pct],
  ["off_cut_freq","Cuts a lot","Few cuts","of possessions on cuts",pct],
  ["off_handoff_freq","Handoff offense","Few handoffs","of possessions on handoffs",pct],
  ["drives_pg","Attacks off the dribble","Doesn't drive much","drives per game",F.pg],
  ["passes_pg","Moves the ball","Low passing volume","passes per game",F.pg],
  ["pullup_fga_pg","Pull-up shooting team","Few pull-ups","pull-up shots per game",F.pg],
  ["cs_fga_pg","Catch-and-shoot team","Few catch-and-shoot looks","catch-and-shoot shots per game",F.pg],
  ["ra_fga_share","Lives at the rim","Avoids the rim","of shots at the rim",pct],
  ["mid_fga_share","Midrange heavy","Skips the midrange","of shots from midrange",pct],
  ["three_share","Three-point heavy","Few threes","of shots from three",pct],
  ["off_oreb_pct","Crashes the offensive glass","Gets back instead of crashing","offensive rebound rate",pct],
  ["off_fta_rate","Gets to the line","Rarely gets to the line","free throw rate",pct],
  ["def_tov_pct","Forces turnovers","Doesn't force turnovers","opponent turnover rate",pct],
  ["def_trans_freq","Gives up transition","Stops the break","of opponent possessions in transition",pct]];
// Style vector for "plays like": frequencies and volumes, not efficiency
const SIM=["pace",...PLAYS.map(p=>"off_"+p[0]+"_freq"),"drives_pg","passes_pg","cs_fga_pg","pullup_fga_pg","paint_touches_pg","post_touches_pg",...ZONES.map(z=>z[0]+"_fga_share")];
const AXES=[["pace","Pace"],["three_share","Three-point share of shots"],["ra_fga_share","Rim share of shots"],["mid_fga_share","Midrange share of shots"],["off_trans_freq","Transition frequency"],["off_iso_freq","Isolation frequency"],["off_prbh_freq","P&R ball-handler frequency"],["drives_pg","Drives per game"],["passes_pg","Passes per game"],["ortg","Offensive rating"],["drtg","Defensive rating"]];
const AXFMT={pace:F.one,drives_pg:F.pg,passes_pg:F.pg,ortg:F.one,drtg:F.one};

let T=[],L=null,by={},stats={},team=null,base="LG";

function prep(){
  for(const r of [...T,L]){r.three_share=r.corner3_fga_share+r.atb3_fga_share}
  const keys=Object.keys(T[0]).filter(k=>k!=="Team");
  for(const k of keys){const v=T.map(r=>r[k]),m=v.reduce((a,b)=>a+b,0)/v.length,sd=Math.sqrt(v.reduce((a,b)=>a+(b-m)**2,0)/v.length)||1;stats[k]={m,sd,sorted:[...v].sort((a,b)=>b-a)}}
  T.forEach(r=>by[r.Team]=r);
}
const z=(r,k)=>(r[k]-stats[k].m)/stats[k].sd;
// rank 1 = best when hi is set; for style-only measures rank 1 = most
function rank(k,v,hi){const s=stats[k].sorted;return (hi===0?s.filter(x=>x<v).length:s.filter(x=>x>v).length)+1}
function rankCell(k,v,hi){const r=rank(k,v,hi);const cls=hi==null?"":r<=10?"top":r>=21?"bot":"";return `<span class="rk ${cls}">${r}</span>`}
const B=()=>base==="LG"?L:by[base];
const bName=()=>base==="LG"?"League avg":nick(base);

function identity(){
  const r=by[team],b=B();
  const tags=ID.map(([k,hiW,loW,unit,f])=>({k,w:z(r,k)>0?hiW:loW,zz:z(r,k),unit,f})).filter(t=>Math.abs(t.zz)>=0.9).sort((a,b)=>Math.abs(b.zz)-Math.abs(a.zz)).slice(0,5);
  const sims=T.filter(x=>x.Team!==team).map(x=>({t:x.Team,d:Math.sqrt(SIM.reduce((s,k)=>s+(z(r,k)-z(x,k))**2,0))})).sort((a,b)=>a.d-b.d).slice(0,3);
  const kpi=(k,lab,f,hi)=>`<div class="kpi"><div class="k">${lab}</div><div class="v num">${f(r[k])}</div><div class="r">#${rank(k,r[k],hi)} of 30 · ${bName()} ${f(b[k])}</div></div>`;
  $("#identity").innerHTML=`<div>
    <div class="who">${badge(team,52)}<div><p class="eyebrow" style="color:var(--muted)">Style fingerprint</p><h2>${esc(TEAM_NAMES[team])}</h2></div></div>
    <div class="kpis">${kpi("pace","Pace",F.one,null)}${kpi("ortg","Off rating",F.one,1)}${kpi("drtg","Def rating",F.one,0)}</div>
    <h3>What stands out</h3>
    ${tags.length?`<ul class="tags">${tags.map(t=>`<li><b>${esc(t.w)}</b> <span class="d">· ${t.f(r[t.k])} ${esc(t.unit)} (league ${t.f(L[t.k])})</span></li>`).join("")}</ul>`:`<p class="sub">Nothing extreme: a middle-of-the-league style so far.</p>`}
  </div>
  <div><h3>Plays most like</h3><ul class="sim">${sims.map(s=>`<li><button type="button" data-t="${s.t}">${badge(s.t,28)}<span>${esc(TEAM_NAMES[s.t])}</span><span class="s">${Math.max(0,Math.round(100-s.d*12))}% match</span></button></li>`).join("")}</ul>
  <p class="note">Match compares pace, play-type mix, drives, passes, shot types and shot zones, not results.</p></div>`;
}

function plays(side){
  const r=by[team],b=B(),max=Math.max(...PLAYS.map(([k])=>Math.max(r[`${side}_${k}_freq`],b[`${side}_${k}_freq`])),0.01)*1.08;
  const rows=PLAYS.map(([k,lab])=>{
    const f=r[`${side}_${k}_freq`],p=r[`${side}_${k}_ppp`],bf=b[`${side}_${k}_freq`],bp=b[`${side}_${k}_ppp`];
    const d=p-bp,good=side==="off"?d>0.05:d<-0.05,bad=side==="off"?d<-0.05:d>0.05,thin=f<0.02;
    return `<div class="pt"><span class="nm" title="${esc(lab)}">${esc(lab)}</span>
      <div class="trk" role="img" aria-label="${esc(lab)}: ${pct(f)} of possessions, ${bName()} ${pct(bf)}"><div class="b" style="width:${f/max*100}%"></div><div class="t" style="left:calc(${bf/max*100}% - 1px)"></div></div>
      <span class="f num">${(f*100).toFixed(0)}%</span>
      <span class="p num ${thin?"muted":good?"good":bad?"bad":""}">${p.toFixed(2)}<small class="muted">${bName()==="League avg"?"lg":esc(nick(base)).slice(0,3)} ${bp.toFixed(2)}</small></span></div>`}).join("");
  return `<div class="ptitle"><span>Play type</span><span>How often</span><span>Freq</span><span>${side==="off"?"PPP":"PPP allowed"}</span></div>${rows}`;
}

function mix(){
  const r=by[team],b=B();
  const stack=(x,lab)=>{const tot=ZONES.reduce((s,[k])=>s+x[k+"_fga_share"],0)||1;return `<div class="mixrow"><span>${esc(lab)}</span><div class="stack" role="img" aria-label="${esc(lab)} shot mix: ${ZONES.map(([k,n])=>n+" "+pct(x[k+"_fga_share"])).join(", ")}">${ZONES.map(([k,,c])=>`<span style="width:${x[k+"_fga_share"]/tot*100}%;background:var(${c})"></span>`).join("")}</div></div>`};
  $("#mix").innerHTML=`<div class="mix">${stack(r,nick(team))}${stack(b,bName())}</div>
    <table class="zones"><thead><tr><th>Zone</th><th>Share</th><th>${esc(bName())}</th><th>FG%</th><th>${esc(bName())}</th></tr></thead><tbody>${ZONES.map(([k,n,c])=>{const fg=r[k+"_fg_pct"],bfg=b[k+"_fg_pct"];return `<tr><td><i style="background:var(${c})"></i>${n}</td><td class="num">${pct(r[k+"_fga_share"])}</td><td class="num muted">${pct(b[k+"_fga_share"])}</td><td class="num ${fg-bfg>0.03?"good":fg-bfg<-0.03?"bad":""}">${pct(fg)}</td><td class="num muted">${pct(bfg)}</td></tr>`}).join("")}</tbody></table>`;
}

function mtable(el,list){
  const r=by[team],b=B();
  $(el).innerHTML=`<table class="m"><thead><tr><th>Measure</th><th>${esc(nick(team))}</th><th>${esc(bName())}</th><th>Rank</th></tr></thead><tbody>${list.map(([k,lab,f,hi])=>`<tr><td>${esc(lab)}</td><td class="num"><b>${f(r[k])}</b></td><td class="num muted">${f(b[k])}</td><td>${rankCell(k,r[k],hi)}</td></tr>`).join("")}</tbody></table>`;
}

function map(){
  const xk=$("#mx").value,yk=$("#my").value,W=720,H=440,P={l:52,r:18,t:16,b:40};
  const xs=T.map(r=>r[xk]),ys=T.map(r=>r[yk]);
  const pad=(a,b)=>{const d=(b-a)||1;return[a-d*.08,b+d*.08]};
  const [x0,x1]=pad(Math.min(...xs),Math.max(...xs)),[y0,y1]=pad(Math.min(...ys),Math.max(...ys));
  const X=v=>P.l+(v-x0)/(x1-x0)*(W-P.l-P.r),Y=v=>H-P.b-(v-y0)/(y1-y0)*(H-P.t-P.b);
  const fx=AXFMT[xk]||(v=>(v*100).toFixed(0)+"%"),fy=AXFMT[yk]||(v=>(v*100).toFixed(0)+"%");
  const ticks=(a,b)=>{const n=4,out=[];for(let i=0;i<=n;i++)out.push(a+(b-a)*i/n);return out};
  const lab=k=>AXES.find(a=>a[0]===k)[1];
  let s=`<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Scatter of all 30 teams: ${esc(lab(xk))} across, ${esc(lab(yk))} up">`;
  ticks(y0,y1).forEach(v=>{s+=`<line class="gl" x1="${P.l}" x2="${W-P.r}" y1="${Y(v)}" y2="${Y(v)}"/><text class="ax" x="${P.l-6}" y="${Y(v)+4}" text-anchor="end">${fy(v)}</text>`});
  ticks(x0,x1).forEach(v=>{s+=`<text class="ax" x="${X(v)}" y="${H-P.b+16}" text-anchor="middle">${fx(v)}</text>`});
  s+=`<line class="avg" x1="${X(stats[xk].m)}" x2="${X(stats[xk].m)}" y1="${P.t}" y2="${H-P.b}"/><line class="avg" x1="${P.l}" x2="${W-P.r}" y1="${Y(stats[yk].m)}" y2="${Y(stats[yk].m)}"/>`;
  s+=`<text class="ax" x="${(P.l+W-P.r)/2}" y="${H-6}" text-anchor="middle">${esc(lab(xk))} →</text>`;
  const sz=26;
  [...T].sort((a,b)=>(a.Team===team)-(b.Team===team)).forEach(r=>{const cx=X(r[xk]),cy=Y(r[yk]);
    if(r.Team===team)s+=`<circle class="me" cx="${cx}" cy="${cy}" r="${sz/2+4}"/>`;
    s+=`<image href="img/badges/${r.Team}.svg" x="${cx-sz/2}" y="${cy-sz/2}" width="${sz}" height="${sz}" data-t="${r.Team}" tabindex="0" role="button" aria-label="${esc(TEAM_NAMES[r.Team])}: ${fx(r[xk])}, ${fy(r[yk])}"><title>${esc(TEAM_NAMES[r.Team])}: ${esc(lab(xk))} ${fx(r[xk])}, ${esc(lab(yk))} ${fy(r[yk])}</title></image>`});
  s+=`<text class="ax" x="${P.l+4}" y="${P.t+10}">↑ ${esc(lab(yk))}</text></svg>`;
  $("#map").innerHTML=s;
}

function draw(){
  identity();
  $("#off").innerHTML=plays("off");$("#def").innerHTML=plays("def");
  $("#ptlegend").innerHTML=`<span><i style="background:var(--team)"></i>${esc(nick(team))} frequency</span><span><i class="tick"></i>${esc(bName())}</span><span><b class="good">Green</b>/<b class="bad">red</b> PPP: at least 0.05 better or worse than ${esc(bName()==="League avg"?"the league":nick(base))}. Grey: under 2% of possessions, too rare to judge.</span>`;
  mix();mtable("#ff",FF);mtable("#trk",TRK);map();
}
function setTeam(t){team=t;$("#team").value=t;if(base===t){base="LG";$("#base").value="LG"}draw();scrollTo({top:0,behavior:"smooth"})}

document.addEventListener("click",e=>{const b=e.target.closest&&e.target.closest("[data-t]");if(b)setTeam(b.dataset.t)});
document.addEventListener("keydown",e=>{if((e.key==="Enter"||e.key===" ")&&e.target.matches&&e.target.matches("image[data-t]")){e.preventDefault();setTeam(e.target.dataset.t)}});
addEventListener("storage",e=>{if(e.key==="myTeam"&&e.newValue&&by[e.newValue])setTeam(e.newValue)});

Promise.all([get("team_styles"),get("team_styles_league")]).then(([t,l])=>{
  T=t;L=l[0];prep();
  const opts=[...T].map(r=>r.Team).sort((a,b)=>TEAM_NAMES[a].localeCompare(TEAM_NAMES[b]));
  $("#team").innerHTML=opts.map(a=>`<option value="${a}">${esc(TEAM_NAMES[a])}</option>`).join("");
  $("#base").innerHTML=`<option value="LG">League average</option>`+opts.map(a=>`<option value="${a}">${esc(TEAM_NAMES[a])}</option>`).join("");
  $("#mx").innerHTML=$("#my").innerHTML=AXES.map(([k,n])=>`<option value="${k}">${esc(n)}</option>`).join("");
  $("#mx").value="pace";$("#my").value="three_share";
  const mt=myTeam();team=by[mt]?mt:"OKC";$("#team").value=team;
  $("#team").onchange=e=>setTeam(e.target.value);
  $("#base").onchange=e=>{base=e.target.value;draw()};
  $("#mx").onchange=$("#my").onchange=map;
  draw();
}).catch(e=>{$("#identity").innerHTML=`<p class="sub">Couldn't load the play-style data (${esc(e.message)}).</p>`});
})();
