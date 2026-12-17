(function(){
var $=function(s){return document.querySelector(s)};
var NAMES={ATL:"Hawks",BOS:"Celtics",BRK:"Nets",CHO:"Hornets",CHI:"Bulls",CLE:"Cavaliers",DAL:"Mavericks",DEN:"Nuggets",DET:"Pistons",GSW:"Warriors",HOU:"Rockets",IND:"Pacers",LAC:"Clippers",LAL:"Lakers",MEM:"Grizzlies",MIA:"Heat",MIL:"Bucks",MIN:"Timberwolves",NOP:"Pelicans",NYK:"Knicks",OKC:"Thunder",ORL:"Magic",PHI:"76ers",PHO:"Suns",POR:"Trail Blazers",SAC:"Kings",SAS:"Spurs",TOR:"Raptors",UTA:"Jazz",WAS:"Wizards"};
var SHORT={creator:"Shot creation",shooter:"Shooting",rim:"Rim pressure",playmaker:"Playmaking",roller:"Rim running",rebounder:"Rebounding",rimprot:"Rim protection",post:"Post scoring",disruptor:"Disruption"};
function csv(t){var r=[],row=[],f="",q=false;for(var i=0;i<t.length;i++){var c=t[i];if(q){if(c=='"'){if(t[i+1]=='"'){f+='"';i++}else q=false}else f+=c}else if(c=='"')q=true;else if(c==','){row.push(f);f=""}else if(c=='\n'){row.push(f);r.push(row);row=[];f=""}else if(c!='\r')f+=c}if(f||row.length){row.push(f);r.push(row)}var h=r.shift();return r.filter(function(x){return x.length>1}).map(function(x){var o={};h.forEach(function(k,i){o[k]=x[i]});return o})}
function get(n){return fetch("data/"+n+".csv").then(function(r){if(!r.ok)throw new Error(n);return r.text()}).then(csv)}
var N=function(x){var v=parseFloat(x);return isNaN(v)?0:v};
var esc=function(s){return String(s).replace(/[&<>"]/g,function(c){return{"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]})};
var sg=function(v,d){return(v>=0?"+":"−")+Math.abs(v).toFixed(d==null?1:d)};
var mon=function(v){return Math.abs(v)<0.5?"$0M":(v>0?"+":"−")+"$"+Math.abs(v).toFixed(0)+"M"};
var ord=function(n){var s=["th","st","nd","rd"],v=n%100;return n+(s[(v-20)%10]||s[v]||s[0])};
var tip=$("#tip");function showTip(e,h){tip.innerHTML=h;tip.style.opacity=1;var x=Math.min(e.clientX+12,innerWidth-250);tip.style.left=x+"px";tip.style.top=(e.clientY+14)+"px"}function hideTip(){tip.style.opacity=0}

var team=(location.hash.match(/team=([A-Z]{3})/)||[])[1];try{team=team||localStorage.getItem("myTeam")}catch(e){}if(!NAMES[team])team=null;
var sample,ROLES,TV={},REC={},SUM={},NET={},FP={},BAL={},beta={},mu={},sd={},b0=0,R2=0,corr={},winShape={},sel=null,dial={},rosterPick=null;

Promise.all([StyleFit.ready,get("trade_values"),get("team_power"),get("team_summary"),get("team_styles"),get("contract_value")]).then(function(d){
  var SF=d[0];if(!SF){$("#fp").innerHTML='<p class="sub">Couldn\'t load play styles.</p>';return}
  ROLES=SF.roles;
  d[1].forEach(function(r){TV[r.Player]={tv:N(r.trade_value_m),sal:N(r.salary_2026_27_m),team:r.Team,age:N(r.Age)}});
  d[2].forEach(function(r){REC[r.team]={w:+r.wins,l:+r.losses}});
  d[3].forEach(function(r){SUM[r.Team]=N(r.adj_net_m)});
  d[4].forEach(function(r){if(r.Team)NET[r.Team]=N(r.ortg)-N(r.drtg)});
  var MPJ={};d[5].forEach(function(r){MPJ[r.Player]=N(r.proj_MP)});
  var teams=Object.keys(NAMES).filter(function(t){return SF.roster(t).length&&REC[t]});
  // fingerprint = strength in each role (minus the need), in league standard units
  teams.forEach(function(t){var b=SF.balance(t);BAL[t]=b.score;FP[t]=strength(b.gaps)});
  // winning formula: ridge regression of net rating on the nine roles across 30 teams
  ROLES.forEach(function(R){var v=teams.map(function(t){return FP[t][R.k]}),m=avg(v);mu[R.k]=m;sd[R.k]=Math.sqrt(avg(v.map(function(x){return(x-m)*(x-m)})))||1;
    var y=teams.map(function(t){return NET[t]}),my=avg(y);corr[R.k]=pear(v,y)});
  ridge(teams,12);
  // what this season's top 8 by win% look like
  var top=teams.slice().sort(function(a,b){return pct(b)-pct(a)}).slice(0,8);ROLES.forEach(function(R){winShape[R.k]=avg(top.map(function(t){return FP[t][R.k]}))});
  window.__SL={teams:teams,top:top};
  ROLES.forEach(function(R){dial[R.k]=0});
  // fallback weights for players without a minutes projection
  window.__MPJ=MPJ;
  start();
}).catch(function(e){$("#fp").innerHTML='<p class="sub">Couldn\'t load the data ('+esc(e.message)+').</p>'});

function avg(a){return a.reduce(function(s,x){return s+x},0)/(a.length||1)}
function pear(x,y){var mx=avg(x),my=avg(y),a=0,b=0,c=0;for(var i=0;i<x.length;i++){a+=(x[i]-mx)*(y[i]-my);b+=(x[i]-mx)*(x[i]-mx);c+=(y[i]-my)*(y[i]-my)}return a/Math.sqrt(b*c||1)}
function strength(g){var s={};ROLES.forEach(function(R){s[R.k]=-g[R.k]});return s}
function pct(t){var r=REC[t];return r.w/Math.max(r.w+r.l,1)}
function ridge(teams,lam){var K=ROLES.map(function(R){return R.k}),n=teams.length,y=teams.map(function(t){return NET[t]});b0=avg(y);
  var X=teams.map(function(t){return K.map(function(k){return(FP[t][k]-mu[k])/sd[k]})});
  var A=K.map(function(_,i){return K.map(function(_,j){var s=0;for(var r=0;r<n;r++)s+=X[r][i]*X[r][j];return s+(i===j?lam:0)})}),bv=K.map(function(_,i){var s=0;for(var r=0;r<n;r++)s+=X[r][i]*(y[r]-b0);return s});
  var w=solve(A,bv);K.forEach(function(k,i){beta[k]=w[i]/sd[k]});
  var ss=0,st=0;teams.forEach(function(t,r){var p=b0;K.forEach(function(k,i){p+=w[i]*X[r][i]});ss+=(y[r]-p)*(y[r]-p);st+=(y[r]-b0)*(y[r]-b0)});R2=1-ss/st}
function solve(A,b){var n=b.length,M=A.map(function(r,i){return r.concat([b[i]])});for(var c=0;c<n;c++){var p=c;for(var r=c+1;r<n;r++)if(Math.abs(M[r][c])>Math.abs(M[p][c]))p=r;var t=M[c];M[c]=M[p];M[p]=t;for(var r2=0;r2<n;r2++)if(r2!==c){var f=M[r2][c]/M[c][c];for(var k=c;k<=n;k++)M[r2][k]-=f*M[c][k]}}return M.map(function(r,i){return r[n]/r[i]})}
// damped by 0.6 (one season, 30 teams) and capped at 5 points either way
function dNet(a,b){var s=0;ROLES.forEach(function(R){s+=beta[R.k]*(b[R.k]-a[R.k])});return Math.max(-5,Math.min(5,0.6*s))}
function projWins(t,dn){var r=REC[t],g=r.w+r.l,left=82-g,p=Math.min(.95,Math.max(.05,0.5+0.031*(NET[t]+(dn||0))));
  // blend current pace with net-rating pace so the record still counts
  var base=0.5*pct(t)+0.5*Math.min(.95,Math.max(.05,0.5+0.031*NET[t]));var adj=base+(p-Math.min(.95,Math.max(.05,0.5+0.031*NET[t])));return r.w+left*adj}
function foRank(t,wins,bal,dA){var T=window.__SL.teams,z=function(f){var v=T.map(f),m=avg(v),s=Math.sqrt(avg(v.map(function(x){return(x-m)*(x-m)})))||1;return function(x){return(x-m)/s}};
  var zA=z(function(x){return SUM[x]||0}),zW=z(function(x){return projWins(x,0)}),zB=z(function(x){return BAL[x]});
  var sc=function(x,w,b){return 0.4*zA(SUM[x]||0)+0.4*zW(w)+0.2*zB(b)},mine=0.4*zA((SUM[t]||0)+(dA||0))+0.4*zW(wins)+0.2*zB(bal),n=1;T.forEach(function(x){if(x!==t&&sc(x,projWins(x,0),BAL[x])>mine)n++});return n}
function addDial(s){var o={};ROLES.forEach(function(R){o[R.k]=s[R.k]+(dial[R.k]||0)});return o}

// ---------- swaps: one-for-one, similar salary, his team's top two players stay ----------
function swaps(){var SF=StyleFit,ro=SF.roster(team).filter(function(n){return TV[n]}),keep=ro.slice().sort(function(a,b){return TV[b].tv-TV[a].tv}).slice(0,2);
  var out=[],cand=Object.keys(TV).filter(function(n){var x=TV[n];return x.team!==team&&SF.has(n)&&x.tv>0&&ro.indexOf(n)<0});
  var base=FP[team];
  cand.forEach(function(n){var sal=TV[n].sal,best=null;ro.forEach(function(o){if(keep.indexOf(o)>=0)return;var r=TV[n].tv/Math.max(TV[o].tv,1);if(r<0.6||r>1.5)return;var dd=Math.abs(TV[o].sal-sal);if(dd<=Math.max(3,0.25*sal)&&(!best||dd<best.d))best={n:o,d:dd}});if(!best)return;
    var roster=ro.filter(function(x){return x!==best.n}).concat([n]),b=SF.balance(team,{roster:roster}),fp=strength(b.gaps),dn=dNet(base,fp);
    var tr=SF.trade(team,[best.n],[n]);out.push({in:n,out:best.n,fp:fp,bal:b.score,dn:dn,fit:tr?tr.score:0,pfit:tr&&tr.players[0]?tr.players[0].score:0,reasons:tr?tr.reasons:[]})});
  return out.filter(function(x){return x.dn>0&&x.fit>0}).sort(function(a,b){return b.dn-a.dn}).slice(0,6)}
function styleTV(n,fit){var v=TV[n].tv;return v*(1+0.025*fit)}

// ---------- drawing ----------
var css=function(v){return getComputedStyle(document.documentElement).getPropertyValue(v).trim()};
function radar(series){var W=440,H=400,cx=W/2,cy=H/2+4,Rr=138,K=ROLES.length,lo=-2.5,hi=2.5,rad=function(v){return Rr*(Math.max(lo,Math.min(hi,v))-lo)/(hi-lo)};
  var pt=function(i,v){var a=-Math.PI/2+i*2*Math.PI/K;return[cx+rad(v)*Math.cos(a),cy+rad(v)*Math.sin(a)]};
  var s='<svg class="radar" viewBox="0 0 '+W+' '+H+'" role="img" aria-label="Style fingerprint radar">';
  [-2.5,-1.25,0,1.25,2.5].forEach(function(v){var p=ROLES.map(function(_,i){return pt(i,v).join(",")}).join(" ");s+='<polygon points="'+p+'" fill="none" stroke="var(--line)" stroke-width="'+(v===0?1.5:1)+'"'+(v===0?' stroke-dasharray="3 3"':'')+'/>'});
  ROLES.forEach(function(R,i){var e=pt(i,2.5),l=pt(i,3.35);s+='<line x1="'+cx+'" y1="'+cy+'" x2="'+e[0]+'" y2="'+e[1]+'" stroke="var(--line)"/>';
    var anc="middle";if(l[1]>340)l[0]+=l[0]<cx?-12:12;l[0]=Math.max(57,Math.min(383,l[0]));s+='<text x="'+l[0]+'" y="'+(l[1]+4)+'" text-anchor="'+anc+'" font-size="15" font-weight="600" fill="var(--muted)">'+SHORT[R.k]+'</text>'});
  series.forEach(function(S){var p=ROLES.map(function(R,i){return pt(i,S.v[R.k]).join(",")}).join(" ");
    s+='<polygon points="'+p+'" fill="'+(S.fill||"none")+'" fill-opacity="'+(S.fo||0)+'" stroke="'+S.c+'" stroke-width="2" stroke-linejoin="round"'+(S.dash?' stroke-dasharray="5 4"':'')+'/>';
    if(S.dots)ROLES.forEach(function(R,i){var q=pt(i,S.v[R.k]);s+='<circle cx="'+q[0]+'" cy="'+q[1]+'" r="4" fill="'+S.c+'" stroke="var(--surface)" stroke-width="2"/><circle class="hit" data-k="'+R.k+'" cx="'+q[0]+'" cy="'+q[1]+'" r="20" fill="transparent"/>'})});
  return s+'</svg>'}
function hookRadar(el,lines){[].forEach.call(el.querySelectorAll(".hit"),function(c){c.onmousemove=function(e){showTip(e,lines(c.dataset.k))};c.onmouseleave=hideTip;c.onclick=function(e){showTip(e,lines(c.dataset.k))}})}

// Team picker: shown first when no team is saved; afterwards "Change team" reopens it. Saves the same myTeam as Home.
function start(){
  document.querySelectorAll(".steps a").forEach(a=>a.onclick=function(e){
    e.preventDefault();
    const section=$(a.hash);
    section.tabIndex=-1;
    section.focus({preventScroll:true});
    section.scrollIntoView();
  });
  if(team)draw();else showPick(false)}
function showPick(back){stopPlay();var P=$("#pick");$("#lab").hidden=true;$(".steps").hidden=true;$(".lede").hidden=true;P.hidden=false;$("#title").textContent="Pick your team to see how it plays";
  P.innerHTML='<h2>Start here · Pick your team</h2><p class="sub">Tap a team. We\'ll remember it, here and on Home and My team.</p><div class="tgrid">'+Object.keys(NAMES).sort(function(a,b){return NAMES[a].localeCompare(NAMES[b])}).map(function(t){return '<button type="button" data-t="'+t+'"'+(t===team?' aria-pressed="true"':'')+'><img src="img/badges/'+t+'.svg" alt=""><span>'+NAMES[t]+'</span></button>'}).join("")+'</div>'+(back&&team?'<p style="margin:12px 0 0"><button type="button" class="chg" id="keep">Keep the '+NAMES[team]+'</button></p>':'');
  [].forEach.call(P.querySelectorAll(".tgrid button"),function(b){b.onclick=function(){pickTeam(b.dataset.t)}});
  var k=$("#keep");if(k)k.onclick=function(){P.hidden=true;$("#lab").hidden=false;$(".steps").hidden=false;$(".lede").hidden=false;draw()};
  if(back)P.scrollIntoView({block:"start"})}
function pickTeam(t){team=t;try{localStorage.setItem("myTeam",t)}catch(e){}if(window.teamAccent)window.teamAccent();
  if(location.hash)history.replaceState(null,"",location.pathname+location.search);
  sel=null;window.__SW=null;rosterPick=null;ROLES.forEach(function(R){dial[R.k]=0});
  $("#pick").hidden=true;$("#lab").hidden=false;$(".steps").hidden=false;$(".lede").hidden=false;draw();scrollTo(0,0)}
// Each track has four positions, one per beat. The first player is highlighted.
const plays = {
  creator:["A guard changes direction, steps back and shoots before the defender catches up.",
    "Size up|Drive left|Step back|Shoot","180,260 125,202 100,254 100,254","180,214 141,163 120,206 112,222",null,"198,260 107,202 118,247 180,43"],
  shooter:["The shooter curls tight around a screen toward the basket, catches the pass and shoots.",
    "Start low|Use the screen|Catch|Shoot","60,72 60,144 138,102 138,102","92,81 63,112 79,175 117,159","89,144 89,144 89,144 89,144","251,246 251,246 156,102 180,43","268,244"],
  rim:["A guard beats the first defender and draws a second one into the paint.",
    "Face up|Beat the guard|Draw help|Finish","288,221 291,143 235,80 205,66","263,179 253,140 270,100 240,80","145,97 151,92 180,91 180,77","305,218 308,140 221,68 180,43"],
  playmaker:["The drive pulls in a help defender. A pass back out finds the open shooter for a corner three.",
    "Read the floor|Drive|Draw help|Kick out","217,270 243,182 223,109 223,109","85,91 126,109 184,113 151,110","12,69","235,270 261,182 205,109 12,87"],
  roller:["A big sets a screen, turns toward the hoop and takes a pass for an easy finish.",
    "Screen|Roll|Catch|Finish","153,217 159,157 183,96 200,69","187,211 128,204 102,175 108,139","193,256 87,222 72,177 72,177","211,256 69,222 166,90 180,43"],
  rebounder:["The rebounder gets between the opponent and the hoop, holds position and grabs the miss.",
    "Find a body|Box out|Track the miss|Secure it","116,113 150,118 150,118 124,82","163,160 161,153 161,153 156,131",null,"290,235 180,43 136,58 111,69"],
  rimprot:["A help defender slides across the lane to block a layup at the rim.",
    "Watch the drive|Rotate|Block|Deflect","129,105 162,87 183,64 183,64","302,159 249,104 218,78 218,78",null,"319,159 266,104 199,56 252,27"],
  post:["A scorer backs down a defender, pivots away and shoots a turnaround jumper.",
    "Seal|Back down|Pivot|Shoot","249,138 222,105 258,83 258,83","220,110 196,81 219,79 226,77",null,"266,138 239,105 275,83 180,43"],
  disruptor:["A defender anticipates the pass, jumps into the passing lane and heads upcourt with the steal.",
    "Read the passer|Break on the pass|Steal|Run","121,127 142,155 168,190 173,273","291,224 291,224 291,224 255,230","67,164 67,164 67,164 94,186","274,224 274,224 185,194 190,273"]
};
let stopPlay = function(){};
function playbook(rankOf){
  stopPlay();
  const keys=Object.keys(plays).sort((a,b)=>rankOf(a)-rankOf(b));
  const best=keys[0],last=keys[keys.length-1],panel=$("#book");
  function reportLine(key,high){
    const rank=rankOf(key);
    const roles=keys.filter(k=>rankOf(k)===rank).map(k=>SHORT[k].toLowerCase());
    const names=new Intl.ListFormat("en").format(roles);
    const tied=roles.length>1 || window.__SL.teams.some(t=>t!==team && FP[t][key]===FP[team][key]);
    const standing=(tied?"tied for ":"")+ord(rank);
    const multiple=roles.length>1;
    if((high && rank>10)||(!high && rank<21)){
      return "Their "+(high?"best":"lowest")+" ranking is "+standing+" in <b>"+names+"</b>.";
    }
    const label=high ? (multiple?"strengths":"strength") : (multiple?"weaknesses":"weakness");
    return "Their "+label+(multiple?" are ":" is ")+
      "<b>"+names+"</b> ("+standing+").";
  }
  const leaders=StyleFit.roster(team).map(n=>StyleFit.profile(n)).filter(p=>p && p.mp>0)
    .sort((a,b)=>b.scores[best]-a.scores[best]);
  const player=leaders[0];
  const example=player && player.scores[best]>0 ?
    esc(player.name)+" has the highest "+SHORT[best].toLowerCase()+" score on this roster." :
    "Pick a role to watch an example.";
  const ballIcon='<circle r="7" fill="#ff902e" stroke="#813a08" stroke-width="1.5"/><path d="M-6 0H6M0 -6V6" stroke="#813a08"/>';
  panel.hidden=false;
  panel.innerHTML=`
    <div class="scout"><img width="44" height="44" alt="" src="img/badges/${team}.svg">
    <div><h2>Scouting report</h2><h3>${NAMES[team]} · ${REC[team].w}–${REC[team].l}</h3></div>
    <button class="chg" id="switchTeam">Change team</button></div>
    <p>${reportLine(best,true)} ${reportLine(last,false)} ${example}</p>
    <div class="film">
      <div><div id="court">
        <svg viewBox="0 0 360 310" aria-hidden="true">
          <g fill="none" stroke="currentColor" stroke-opacity=".32" stroke-width="1.5">
            <path d="M0 6H360 M20 6V110 A173 173 0 0 0 340 110V6 M123 6V146H237V6" fill="currentColor" fill-opacity=".04"/>
            <circle cx="180" cy="146" r="44"/><path d="M150 43a30 30 0 0 0 60 0 M158 33h44" />
            <circle cx="180" cy="43" r="7" stroke="#f98931" stroke-opacity="1" stroke-width="3"/>
          </g>
          <path id="route" fill="none" stroke="var(--accent)" stroke-width="3" stroke-dasharray="5 5"/>
          <g id="markers"></g>
        </svg>
        <b id="beat"></b>
      </div>
      <div class="transport"><button id="pausePlay"></button><button id="restartPlay">Replay</button><button id="speedPlay" aria-pressed="false">0.5×</button></div></div>
      <div><h2>Style ranks <span class="swipe"> · Swipe →</span></h2>
      <div class="sub">Ranks show how well each roster covers a role, not how often it runs a play. Player profiles count for 65% and team stats for 35%.</div>
      <div id="roleList">${keys.map(k=>`<button data-role="${k}">${SHORT[k]} <b>#${rankOf(k)}</b></button>`).join("")}</div>
      <div aria-live="polite"><h3 id="playTitle"></h3><p id="playText"></p></div>
      <div class="sub">● Highlighted role &nbsp; × Opponent &nbsp; <svg width="14" height="14" viewBox="-8 -8 16 16" aria-hidden="true">${ballIcon}</svg> Ball<br>Illustrative plays, not game footage.</div></div>
    </div>`;
  $("#switchTeam").onclick=()=>showPick(true);
  let frame,elapsed=0,previous=0,slow=false,paused=matchMedia("(prefers-reduced-motion: reduce)").matches;
  let tracks,beats,visible=true;
  function paint(){
    const phase=Math.max(0,Math.min(3,(elapsed-600)/1600)),i=Math.min(2,Math.floor(phase));
    const t=phase-i,u=t*t*(3-2*t);
    $("#beat").textContent=beats[Math.round(phase)];
    tracks.forEach(({node,points,curl})=>{
      if(curl){
        const p=$("#route").getPointAtLength(curl*Math.min(1,phase/2));
        node.setAttribute("transform","translate("+p.x+" "+p.y+")");
        return;
      }
      const [x,y]=points[i]||points[0],[a,b]=points[i+1]||points[0];
      node.setAttribute("transform","translate("+(x+(a-x)*u)+" "+(y+(b-y)*u)+")");
    });
  }
  function tick(now){
    elapsed=(elapsed+(previous?Math.min(now-previous,100)*(slow ? 0.5 : 1):0))%6800;
    previous=now;paint();frame=requestAnimationFrame(tick);
  }
  function sync(){
    cancelAnimationFrame(frame);previous=0;
    $("#pausePlay").textContent=paused?"Play":"Pause";
    if(!paused&&visible)frame=requestAnimationFrame(tick);
  }
  const observer=new IntersectionObserver(entries=>{visible=entries[0].isIntersecting;sync()});
  observer.observe(panel);
  stopPlay=()=>{observer.disconnect();cancelAnimationFrame(frame)};
  function select(k){
    const [description,steps,star,opponent,third,ball,fourth]=plays[k];
    beats=steps.split("|");elapsed=0;
    $("#playTitle").textContent=SHORT[k];
    $("#playText").textContent=description;
    panel.querySelectorAll("[data-role]").forEach(btn=>btn.setAttribute("aria-pressed",btn.dataset.role===k));
    // Follow the same curve we draw, wrapping the screener at (89,144).
    const route=$("#route");
    route.setAttribute("d",k==="shooter" ? "M60 72 V144 A29 29 0 0 0 118 144 L138 102" : "M"+star.replaceAll(" "," L"));
    const curlLength=k==="shooter" ? route.getTotalLength() : 0;
    const cross='<path d="M-8 -8L8 8M8 -8L-8 8" stroke="currentColor" stroke-width="4" stroke-linecap="round"/>';
    const mate='<circle r="12" fill="var(--surface)" stroke="var(--accent)" stroke-width="3"/>';
    const symbols=['<circle r="17" fill="var(--t1,var(--accent))" stroke="var(--t2,var(--accent))" opacity=".45"/><circle r="12" fill="var(--accent)"/>',cross,
      k==="disruptor"||k==="rim"?cross:mate,mate,ballIcon];
    $("#markers").innerHTML=symbols.map(s=>"<g>"+s+"</g>").join("");
    tracks=[star,opponent,third,fourth,ball].map((path,i)=>{
      const node=$("#markers").children[i];
      if(!path){node.style.display="none";return null}
      return {node,curl:i===0?curlLength:0,points:path.split(" ").map(p=>p.split(",").map(Number))};
    }).filter(Boolean);
    paint();sync();
  }
  panel.querySelectorAll("[data-role]").forEach(btn=>btn.onclick=()=>select(btn.dataset.role));
  $("#pausePlay").onclick=()=>{paused=!paused;sync()};
  $("#restartPlay").onclick=()=>{elapsed=0;paused=false;paint();sync()};
  $("#speedPlay").onclick=e=>{slow=!slow;e.currentTarget.setAttribute("aria-pressed",slow)};
  select(best);
}

function draw(){
  var nm=NAMES[team],fp=FP[team],T=window.__SL.teams,rec=REC[team];
  var rankOf=function(k){var v=T.map(function(t){return FP[t][k]}).sort(function(a,b){return b-a});return v.indexOf(fp[k])+1};
  var strong=ROLES.filter(function(R){return fp[R.k]>0.6}).sort(function(a,b){return fp[b.k]-fp[a.k]}).slice(0,3),weak=ROLES.filter(function(R){return fp[R.k]<-0.6}).sort(function(a,b){return fp[a.k]-fp[b.k]}).slice(0,3);
  $("#title").textContent="How the "+nm+" play, and what could help them win more";
  $(".steps").hidden=false;
  $(".lede").hidden=false;
  playbook(rankOf);
  $("#fp").innerHTML='<div class="head"><img src="img/badges/'+team+'.svg" alt=""><div><b>'+nm+'</b><div class="mut" style="font-size:13px">'+rec.w+'-'+rec.l+' · point difference per 100 possessions '+sg(NET[team])+'</div></div></div>'+
    '<h2>1 · How they play</h2><p class="sub" style="margin:0">Each point is one part of the game. Farther out is better. Hover or tap a dot for the rank.</p>'+radar([{v:winShape,c:"var(--ink)"},{v:fp,c:"var(--accent)",fill:"var(--accent)",fo:.16,dots:1}])+
    '<div class="legend"><span><i style="background:var(--accent)"></i>'+nm+'</span><span><i style="background:var(--ink)"></i>This season\'s top 8</span><span><i style="height:0;border-top:2px dashed var(--line)"></i>League average</span></div>'+
    '<div class="tags">'+strong.map(function(R){return '<span class="tag g">▲ '+SHORT[R.k]+'</span>'}).join("")+weak.map(function(R){return '<span class="tag b">▼ '+SHORT[R.k]+'</span>'}).join("")+'</div>';
  hookRadar($("#fp"),function(k){return '<b>'+SHORT[k]+'</b><br>'+nm+': '+sg(fp[k])+' ('+ord(rankOf(k))+' of 30)<br>Top 8 average: '+sg(winShape[k])});

  // winning formula
  var order=ROLES.slice().sort(function(a,b){return beta[b.k]*sd[b.k]-beta[a.k]*sd[a.k]}),mx=Math.max.apply(null,ROLES.map(function(R){return Math.abs(beta[R.k]*sd[R.k])}))||1;
  var games=Math.round(avg(T.map(t=>REC[t].w+REC[t].l)));
  sample="Across "+T.length+" teams, we have about "+games+" games per team so far this season.";
  var gaps=order.filter(function(R){return beta[R.k]>0&&winShape[R.k]>fp[R.k]}).map(function(R){return{R:R,g:(winShape[R.k]-fp[R.k])*beta[R.k]}}).sort(function(a,b){return b.g-a.g});
  $("#formula").innerHTML='<h2>2 · League trends</h2><h3>What winning teams have in common this season</h3><p class="sub">'+sample+' These patterns can change. They don’t prove what caused a win.</p>'+
    '<p class="sub">A bar to the right means teams that cover this role better tend to win by more or lose by less. A bar to the left means the opposite. The numbers show the difference per 100 possessions for a typical increase in that role (one standard deviation across teams). The tick shows where the '+nm+' stand. Right of center is above average.</p>'+
    '<div class="form">'+order.map(function(R){var v=beta[R.k]*sd[R.k],w=Math.abs(v)/mx*48,y=Math.max(-1,Math.min(1,fp[R.k]/2.5));
      return '<span>'+SHORT[R.k]+'</span><span class="bar" data-k="'+R.k+'"><i style="'+(v>=0?'left:50%':'right:50%')+';width:'+w+'%;background:'+(v>=0?'var(--accent)':'var(--bad)')+'"></i><span class="you" style="left:calc('+(50+y*48)+'% - 1px)"></span></span><span class="r">'+sg(v)+' pts</span>'}).join("")+'</div>'+
    '<p class="sub" style="margin-top:12px">Biggest gap to the winners: <b style="color:var(--ink)">'+(gaps[0]?SHORT[gaps[0].R.k].toLowerCase():"none")+'</b>'+(gaps[1]?' then '+SHORT[gaps[1].R.k].toLowerCase():'')+'. The comparison uses the top eight teams by win percentage.</p>';
  [].forEach.call($("#formula").querySelectorAll(".bar"),function(b){b.onmousemove=function(e){var k=b.dataset.k;showTip(e,'<b>'+SHORT[k]+'</b><br>'+sg(beta[k]*sd[k])+' points per 100 possessions for a typical increase<br>'+nm+': '+sg(fp[k])+', top 8: '+sg(winShape[k]))};b.onmouseleave=hideTip});

  drawWhatIf();drawPlayer();
}

function drawWhatIf(){
  var nm=NAMES[team],fp0=FP[team],S=window.__SW||(window.__SW=swaps()),cur=sel!=null?S[sel]:null;
  var fp1=addDial(cur?cur.fp:fp0),dn=dNet(fp0,fp1),bal1=cur?cur.bal:BAL[team];
  var w0=projWins(team,0),w1=projWins(team,dn),r0=foRank(team,w0,BAL[team]),r1=foRank(team,w1,bal1,cur?styleTV(cur.in,cur.pfit)-TV[cur.out].tv:0);
  var tvLine=cur?styleTV(cur.in,cur.pfit)-TV[cur.in].tv:0;
  var DIALS=["shooter","rim","creator","rimprot"];
  var tile=function(l,v,d,cls){return '<div class="tile"><div class="l">'+l+'</div><div class="v">'+v+'</div><div class="d '+(cls||"mut")+'">'+d+'</div></div>'};
  var cl=function(x){return x>0.05?"pos":x<-0.05?"neg":"mut"},clm=function(x){return x>=0.5?"pos":x<=-0.5?"neg":"mut"};
  $("#whatif").innerHTML='<h2>3 · What if?</h2><h3>Reshape the '+nm+' and see what it\'s worth</h3><p class="sub">Turn a dial to say how the team would play (a coaching change, a new rotation), or tap a swap below. Both can stack. '+sample+' Treat the numbers as rough estimates.</p>'+
    '<details><summary>How are these estimates calculated?</summary>We compare nine roles with how much teams outscore opponents. Points allowed count in both the rim protection score and the final margin, which can make rim protection look more important. Some player profiles use last season’s data.<p>Wins start with games already won. For remaining games we blend win rate and scoring margin equally. We use 60% of the estimated change in scoring margin, up to five points either way per 100 possessions. Raising one dial won’t lower another.</p>Front-office rank weights asset value and projected wins at 40% each and roster balance at 20%. Each fit point changes player value by 2.5%, up to ±25%. These weights are assumptions. Suggested swaps do not check trade rules.</details>'+
    '<div class="tiles">'+tile("Projected wins",w1.toFixed(1),(Math.abs(w1-w0)<0.05?"no change":sg(w1-w0)+" vs. now ("+w0.toFixed(1)+")"),cl(w1-w0))+
      tile("Point margin per 100 possessions",sg(NET[team]+dn),Math.abs(dn)<0.05?"no change":sg(dn)+" pts / 100",cl(dn))+
      tile("Front-office rank","#"+r1,r1===r0?"no change":(r1<r0?"▲ up ":"▼ down ")+Math.abs(r0-r1)+" from #"+r0,r1<r0?"pos":r1>r0?"neg":"mut")+
      tile(cur?"His trade value here":"Roster balance",cur?"$"+styleTV(cur.in,cur.pfit).toFixed(0)+"M":String(bal1),cur?mon(tvLine)+" from fit":"out of 100",cur?clm(tvLine):"mut")+'</div>'+
    '<div class="grid"><div>'+radar([{v:fp0,c:"var(--muted)",dash:1},{v:fp1,c:"var(--accent)",fill:"var(--accent)",fo:.16,dots:1}])+
      '<div class="legend"><span><i style="height:0;border-top:2px dashed var(--muted)"></i>Now</span><span><i style="background:var(--accent)"></i>After the what-if</span></div></div>'+
    '<div><h2>Coach\'s dials</h2><div class="dials">'+DIALS.map(function(k){return '<div class="dial"><label for="d_'+k+'">'+SHORT[k]+' <span>'+(dial[k]?sg(dial[k],2):"as is")+'</span></label><input type="range" id="d_'+k+'" data-k="'+k+'" min="-1" max="1" step="0.25" value="'+dial[k]+'"></div>'}).join("")+'</div>'+
    '<h2 style="margin-top:14px">Swaps that fit the formula</h2><p class="sub" style="margin:0 0 4px">One for one, similar salary and trade value, your top two stay.</p><table class="swaps"><thead><tr><th>Bring in · send out</th><th class="hide">Style fit</th><th>Wins</th><th>His value</th></tr></thead><tbody>'+
    (S.length?S.map(function(x,i){var pv=styleTV(x.in,x.pfit)-TV[x.in].tv;return '<tr data-i="'+i+'"'+(sel===i?' class="on"':'')+'><td><b>'+esc(x.in)+'</b> <span class="mut">'+TV[x.in].team+'</span><small>for '+esc(x.out)+'</small></td><td class="hide">'+sg(x.fit)+'</td><td class="pos">'+sg(projWins(team,dNet(fp0,addDial(x.fp)))-projWins(team,dNet(fp0,addDial(fp0))))+'</td><td class="'+clm(pv)+'">'+mon(pv)+'</td></tr>'}).join(""):'<tr><td colspan="4" class="mut">No salary-matched swap improves the fit.</td></tr>')+
    '</tbody></table>'+(cur?'<ul class="why">'+cur.reasons.map(function(r){return '<li>'+esc(r.text)+'</li>'}).join("")+'</ul>':'')+'</div></div>';
  [].forEach.call($("#whatif").querySelectorAll("input[type=range]"),function(r){r.oninput=function(){dial[r.dataset.k]=+r.value;drawWhatIf();var n=$("#d_"+r.dataset.k);n&&n.focus()}});
  [].forEach.call($("#whatif").querySelectorAll("tbody tr[data-i]"),function(tr){tr.onclick=function(){var i=+tr.dataset.i;sel=sel===i?null:i;drawWhatIf()}});
}

function drawPlayer(){
  var SF=StyleFit,ro=SF.roster(team).filter(function(n){return TV[n]}).sort(function(a,b){return TV[b].tv-TV[a].tv}).slice(0,6);if(!ro.length){$("#player").innerHTML="";return}
  if(ro.indexOf(rosterPick)<0)rosterPick=ro[0];var pr=SF.profile(rosterPick),tv=TV[rosterPick].tv;
  var here=SF.trade(team,[],[rosterPick]);
  var fits=Object.keys(NAMES).filter(function(t){return t!==team&&SF.roster(t).length}).map(function(t){var tr=SF.trade(t,[],[rosterPick]);return{t:t,fit:tr&&tr.players[0]?tr.players[0].score:0}}).sort(function(a,b){return b.fit-a.fit}).slice(0,3);
  var mine=SF.balance(team,{roster:SF.roster(team).filter(function(n){return n!==rosterPick})}),hereFit=0;
  ROLES.forEach(function(R){hereFit+=Math.max(pr.scores[R.k],0)*Math.max(mine.gaps[R.k],0)*R.w});hereFit=Math.max(-10,Math.min(10,hereFit*2));
  $("#player").innerHTML='<h2>Player fingerprint</h2><h3>Where is his style worth the most?</h3><p class="sub">A player\'s value isn\'t only how good he is: it\'s how well his style fills a team\'s holes.</p>'+
    '<div class="chips">'+ro.map(function(n){return '<button type="button" data-n="'+esc(n)+'" aria-pressed="'+(n===rosterPick)+'">'+esc(n.split(" ").slice(-1)[0])+'</button>'}).join("")+'</div>'+
    '<div class="grid"><div class="pb">'+ROLES.map(function(R){var v=Math.max(0,Math.min(1,(pr.scores[R.k]+1)/4));return '<span>'+SHORT[R.k]+'</span><span class="bar" title="'+sg(pr.scores[R.k])+'"><i style="width:'+(v*100).toFixed(0)+'%"></i></span>'}).join("")+'</div>'+
    '<div><h2>His trade value, by team</h2><ul class="fits"><li><img src="img/badges/'+team+'.svg" alt=""><span>Today with the '+NAMES[team]+'</span><b>$'+tv.toFixed(0)+'M</b></li>'+fits.map(function(f){var v=styleTV(rosterPick,f.fit);return '<li><img src="img/badges/'+f.t+'.svg" alt=""><span>'+NAMES[f.t]+' <span class="mut">fit '+sg(f.fit)+'</span></span><b class="'+(v>tv?"pos":"mut")+'">$'+v.toFixed(0)+'M</b></li>'}).join("")+'</ul></div></div>';
  [].forEach.call($("#player").querySelectorAll(".chips button"),function(b){b.onclick=function(){rosterPick=b.dataset.n;drawPlayer()}});
}
window.addEventListener("modechange",function(){if(ROLES&&team&&!$("#lab").hidden)draw()});
})();
