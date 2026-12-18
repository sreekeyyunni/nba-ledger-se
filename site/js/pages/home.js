function get(u,j){return fetch(u).then(function(r){if(!r.ok)throw 0;return j?r.json():r.text()})}
get("data/predictions.csv").then(function(t){var r=csv(t).filter(function(x){return x.mode==="live"&&x.status==="final"});
 var w=r.filter(function(x){return x.correct==="1"}).length;document.getElementById("rec").textContent=r.length?w+"-"+(r.length-w):"Soon";
 if(r.length)document.getElementById("recs").textContent=Math.round(100*w/r.length)+"% since Oct 25"}).catch(function(){document.getElementById("rec").textContent="–"});
get("data/sim_data.json",1).then(function(d){var o=SeasonSim.run(d,{sims:1500}).teams,k=Object.keys(o).sort(function(a,b){return o[b].title-o[a].title})[0];
 document.getElementById("ttl").innerHTML='<img src="img/badges/'+k+'.svg" alt="">'+k+" "+Math.round(o[k].title*100)+"%"}).catch(function(){document.getElementById("ttl").textContent="–"});
get("data/transactions.csv").then(function(t){var r=csv(t);if(!r.length)throw 0;var x=r[r.length-1],k=Object.keys(x);
 var s=(r.sort(function(a,b){return (b.date||"")>(a.date||"")?1:-1})[0]);if(!document.getElementById("trx").dataset.lock)document.getElementById("trx").textContent=(s.summary||s.description||s.player||s[k[1]]||"").slice(0,60)}).catch(function(){document.getElementById("trx").textContent="–"});
// Daily Front-Office Briefing: three podcast-style takes written by Gemini from our own numbers (pipeline/briefing.py)
var briefP=get("data/daily_recap.json",1).then(function(d){var b=(d&&d.bullets||[]).filter(Boolean);if(!d.headline||!b.length)throw 0;
 var e=function(s){return String(s==null?"":s).replace(/[&<>"]/g,function(c){return{"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]})};
 var t=d.updated_at?new Date(d.updated_at):null,ok=t&&!isNaN(t);
 return '<h3>'+e(d.headline)+'</h3><ol>'+b.map(function(x){return '<li><span>'+e(x)+'</span></li>'}).join("")+'</ol>'+
  '<p class="ft">'+(ok?"Updated "+e(t.toLocaleString("en-US",{weekday:"short",month:"short",day:"numeric",hour:"numeric",minute:"2-digit"}))+". ":"")+'AI-written from our contract, trade value and pick numbers. Double-check before you quote it.</p>'
}).catch(function(){return '<p class="sub">Today\'s briefing isn\'t out yet. It lands with the next data run (about 4:30pm and 2am ET). Meanwhile, <a class="more" style="margin:0" href="recap.html">read why every team is winning or losing →</a></p>'});
// Breaking trade: a deal reported as agreed (data/rumors.json) or made official (transactions.csv) in the last
// 48 hours leads Home instead of the briefing; the briefing is one tap away. Same classes as the briefing.
var breakP=Promise.all([get("data/rumors.json",1).catch(function(){return{}}),get("data/transactions.csv").catch(function(){return""}),
 get("data/trade_values.csv").catch(function(){return""})]).then(function(a){
 var now=Date.now(),H48=48*3600e3,tv={},salary={},deal=null;
 csv(a[2]||"").forEach(function(r){if(r.trade_value_m&&Number.isFinite(+r.trade_value_m))tv[r.Player]=+r.trade_value_m;salary[r.Player]=+r.salary_2026_27_m||0});
 var g={};csv(a[1]||"").forEach(function(r){if(r.type==="trade"&&r.player&&r.group_id&&r.team){(g[r.group_id]=g[r.group_id]||[]).push(r)}});
 // A grades roundup can be tagged "agreed" even when it combines two unrelated transactions.
 // Prefer the transaction log when a later report recaps the same players and teams.
 ((a[0]&&a[0].items)||[]).forEach(function(it){
  var t=Date.parse(it.published),m=(it.deal||{}).moves||[];
  if(it.kind!=="agreed"||!m.length||!Number.isFinite(t)||t>now||now-t>=H48||(deal&&t<=deal.t))return;
  if(!it.title||/\b(?:trade grades?|grading|roundup|trade tracker|rumors?)\b/i.test(it.title))return;
  var logged=Object.values(g).some(function(rows){
   if(Math.abs(t-Date.parse(rows[0].date+"T12:00:00"))>7*86400000)return false;
   return m.every(function(move){return rows.some(function(row){
    return row.player===move.player&&(row.team===move.to||(m.length>1&&row.team===move.from))
   })})
  });
  if(!logged)deal={tv:tv,t:t,title:it.title.replace(/^(sources|report|breaking)\s*:\s*/i,""),moves:m,picks:(it.deal||{}).picks||"",src:it.source,url:it.url,label:"Reported trade"}
 });
 Object.keys(g).forEach(function(id){var r=g[id],t=Date.parse(r[0].date+"T12:00:00");if(!Number.isFinite(t)||t>now+12*3600e3||now-t>H48||(deal&&deal.t>=t))return;
  var tm={};r.forEach(function(x){tm[x.team]=1});var ts=Object.keys(tm).map(function(k){return NM0[k]||k});
  deal={officialId:id,tv:tv,t:t,title:ts.join(" and ")+" make it official",moves:r.map(function(x){return{player:x.player,to:x.team}}),picks:"",src:"NBA.com",url:"grader.html",label:"Trade official"}});
 if(deal&&deal.officialId){deal.groups=g;deal.salary=salary}
 return deal});
Promise.all([briefP,breakP.catch(function(){return null})]).then(function(a){var bh=a[0],d=a[1],box=document.getElementById("brief");
 function showBrief(){box.innerHTML=bh;if(window.homeCover)window.homeCover(box)}
 if(!d){showBrief();return}
 var to={};d.moves.forEach(function(m){(to[m.to]=to[m.to]||[]).push(m.player)});
 box.innerHTML='<h3>'+esc0(d.title)+'</h3><ol>'+Object.keys(to).map(function(k){
  var known=to[k].every(function(p){return Number.isFinite(d.tv[p])});
  var v=to[k].reduce(function(s,p){return s+(d.tv[p]||0)},0);
  var value=known?' Trade value in: '+(v<0?"−":"+")+"$"+Math.abs(v).toFixed(1)+'M.':'';
  return '<li><span><b>'+esc0(NM0[k]||k)+'</b> get '+esc0(to[k].join(", "))+'.'+value+'</span></li>'
 }).join("")+
  (d.picks?'<li><span>Picks: '+esc0(d.picks)+'.</span></li>':'')+'</ol>'+
  '<p class="ft">'+esc0(d.src)+' · '+esc0(new Date(d.t).toLocaleString("en-US",{weekday:"short",month:"short",day:"numeric",hour:"numeric",minute:"2-digit"}))+
  '. <a href="warroom.html">Grade it in the war room →</a> · <a href="#" id="showBrief">Today\'s briefing</a></p>';
 document.getElementById("briefK").textContent=d.label;
 var tx=document.getElementById("trx");tx.textContent=d.title.slice(0,60);tx.href="warroom.html";tx.dataset.lock=1;
 document.getElementById("showBrief").onclick=function(e){e.preventDefault();showBrief();document.getElementById("briefK").textContent="The briefing"};
 if(window.homeCover)window.homeCover(box,d,NM0);
});
var esc0=function(s){return String(s==null?"":s).replace(/[&<>"]/g,function(c){return{"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]})};
// All-30 board: trend, last two weeks, season, the one-line why, and next game with our pick (and Vegas when saved)
var BF="all",NEXT={};
function drawBoard(){if(!REC)return;var my=myTeam0();
 var by=function(t,d){return REC.filter(function(r){return r.trend===t}).sort(function(a,b){return d*(b.l2_margin-a.l2_margin)}).slice(0,5)};
 var L=by("up",1).concat(by("down",-1));if(my&&!L.some(function(r){return r.Team===my})){var mr=REC.filter(function(r){return r.Team===my})[0];if(mr)L.unshift(mr)}else L.sort(function(a,b){return a.Team===my?-1:b.Team===my?1:0});
 var AR={up:"▲",down:"▼",turning:"↻",even:"–"};
 document.getElementById("bRows").innerHTML=L.map(function(r){var m=parseFloat(r.l2_margin),n=NEXT[r.Team],why=(r.verdict||r.line1||"").replace(/^Why they're (winning|losing): /,"").replace(/^./,function(c){return c.toUpperCase()});
  var nx=n?((n.home===r.Team?"vs ":"at ")+'<b>'+(n.home===r.Team?n.away:n.home)+'</b> · '+(n.d===TODAY0?"tonight":n.day)+'<br>Pick '+n.pick+" "+n.p+'%'+(n.v?' · <span class="vs">Vegas '+n.v+'</span>':"")):(function(){var m=/Next: ([^.]*)/.exec(r.schedule||"");return m?"Off tonight<br>Next: "+esc0(m[1].split(",")[0]):"Off tonight"})();
  return '<a class="brow'+(r.Team===my?" me":"")+'" href="recap.html#'+r.Team+'"><span class="bt"><span class="ar '+(r.trend||"even")+'" title="'+(LB0[r.trend]||"Steady")+'">'+(AR[r.trend]||"–")+'</span><img src="img/badges/'+r.Team+'.svg" alt=""><span>'+NM0[r.Team]+'</span></span>'+
   '<span class="b2 l2">'+esc0(r.l2_w+"-"+r.l2_l)+(isNaN(m)?"":' <small class="'+(m>0?"pos":m<0?"neg":"")+'">'+(m>0?"+":"")+m.toFixed(1)+'/g</small>')+'</span><span class="b2 se">'+esc0(r.season_w+"-"+r.season_l)+'<small class="ml"> season</small></span><span class="bw">'+esc0(why)+'</span><span class="bn">'+nx+'</span></a>'}).join("")||'<p class="sch1">No teams fit that filter this time.</p>';
 var u=REC.map(function(r){return r.updated}).sort().pop();if(u){var d=new Date(u.replace(" ","T"));document.getElementById("bStamp").textContent="Updated "+(isNaN(d)?u:d.toLocaleDateString("en-US",{weekday:"short",month:"short",day:"numeric"}))+" · 5 hottest and 5 coldest over the last two weeks · tap a team for its recap"}}
var TODAY0=new Date().toLocaleDateString("en-CA",{timeZone:"America/New_York"});
// Recap: your team this week, plus the biggest risers and fallers
var NM0={ATL:"Hawks",BOS:"Celtics",BRK:"Nets",CHO:"Hornets",CHI:"Bulls",CLE:"Cavaliers",DAL:"Mavericks",DEN:"Nuggets",DET:"Pistons",GSW:"Warriors",HOU:"Rockets",IND:"Pacers",LAC:"Clippers",LAL:"Lakers",MEM:"Grizzlies",MIA:"Heat",MIL:"Bucks",MIN:"Timberwolves",NOP:"Pelicans",NYK:"Knicks",OKC:"Thunder",ORL:"Magic",PHI:"76ers",PHO:"Suns",POR:"Trail Blazers",SAC:"Kings",SAS:"Spurs",TOR:"Raptors",UTA:"Jazz",WAS:"Wizards"};
var LB0={up:"Rising",down:"Sliding",even:"Steady",turning:"Turning"},REC=null,myT0=null;
function myTeam0(){try{return localStorage.getItem("myTeam")||""}catch(e){return""}}
function sel0(t){return '<label class="tsel"><span>'+(t?"Change team":"Pick your team")+'</span><select aria-label="Your team"><option value="">'+(t?"No team":"Choose…")+'</option>'+Object.keys(NM0).sort(function(a,b){return NM0[a].localeCompare(NM0[b])}).map(function(k){return '<option value="'+k+'"'+(k===t?" selected":"")+'>'+NM0[k]+'</option>'}).join("")+'</select></label>'}
function drawMine(force){var t=myTeam0(),el=document.getElementById("myCard");if(!force&&t===myT0&&el.innerHTML)return;myT0=t;
 if(!t){el.className="tpick";el.innerHTML=sel0("")+'<span class="sch1">Optional: see your team\'s week first. It also becomes the team on My team.</span>';return}
 el.className="";
 var r=REC&&REC.filter(function(x){return x.Team===t})[0],head='<div class="dh"><span>⭐ Your team this week</span>'+sel0(t)+'</div>';
 if(!r){el.innerHTML=head+'<div class="mt1"><img src="img/badges/'+t+'.svg" alt=""><b>'+NM0[t]+'</b></div><p class="sch1">'+(REC?"No recap for this team yet.":"The first recap lands with the next data run (Monday, Wednesday or Friday).")+'</p>';return}
 el.innerHTML=head+'<div class="mt1"><img src="img/badges/'+t+'.svg" alt=""><b>'+NM0[t]+' <small class="b2">'+esc0(r.season_w+"-"+r.season_l)+'</small></b><span class="chip c-'+(r.trend||"even")+'">'+(LB0[r.trend]||"Steady")+'</span></div>'+
  '<p class="vd">'+esc0(r.verdict)+'</p>'+(r.line1?'<p class="why1">'+esc0(r.line1)+'</p>':"")+(r.schedule?'<p class="sch1">'+esc0(r.schedule)+'</p>':"")+'<a class="more" href="recap.html#'+t+'">Full recap →</a> <a class="more" href="index.html#home" style="margin-left:12px">My team →</a><a class="more" href="stylelab.html" style="display:block;margin-top:8px">How the '+NM0[t]+' could win more →</a>'}
document.getElementById("myCard").addEventListener("change",function(e){if(!e.target.matches("select"))return;var v=e.target.value;
 try{v?localStorage.setItem("myTeam",v):localStorage.removeItem("myTeam")}catch(_){}teamAccent();drawMine(1);drawBoard()});
get("data/recap.csv").then(csv).then(function(r){if(!r.length)throw 0;REC=r;
 drawBoard();
 drawMine()}).catch(function(){document.getElementById("bRows").innerHTML='<p class="sch1">The first recap lands with the next data run.</p>';drawMine()});
setInterval(function(){var t=myTeam0();if(t!==myT0){teamAccent();drawMine();drawBoard()}},1000);
// Tonight: today's games with our pick (or the next game day)
get("data/predictions.csv").then(csv).then(function(r){var today=new Date().toLocaleDateString("en-CA",{timeZone:"America/New_York"});
 var up=r.filter(function(x){return x.mode==="live"&&x.date>=today}),d=up.map(function(x){return x.date}).sort()[0];if(!d)throw 0;
 up.filter(function(x){return x.status!=="final"}).sort(function(a,b){return a.date<b.date?-1:1}).forEach(function(x){var hp=+x.home_prob,p=Math.round(100*(x.pick===x.home?hp:1-hp)),ms=x.market_spread,v="";
  if(ms!==undefined&&ms!==""){ms=+ms;v=Math.abs(ms)<.5?"pick'em":(ms<0?x.home:x.away)+" −"+Math.abs(ms).toFixed(1)}
  var o={home:x.home,away:x.away,d:x.date,day:new Date(x.date+"T12:00").toLocaleDateString("en-US",{weekday:"short"}),pick:x.pick,p:p,v:v};[x.home,x.away].forEach(function(t){if(!NEXT[t])NEXT[t]=o})});
 drawBoard();
 var g=up.filter(function(x){return x.date===d}),el=document.getElementById("tonight");
 if(d!==today)document.getElementById("tnH").textContent="Next games · "+new Date(d+"T12:00").toLocaleDateString("en-US",{weekday:"short",month:"short",day:"numeric"});
 el.innerHTML=g.slice(0,4).map(function(x){var hp=+x.home_prob,p=x.pick===x.home?hp:1-hp,fin=x.status==="final";
  return '<a class="gm" href="predict.html"><div class="tm"><img src="img/badges/'+x.away+'.svg" alt="">'+x.away+' <small>at</small> <img src="img/badges/'+x.home+'.svg" alt="">'+x.home+' <small style="margin-left:auto">'+(fin?esc0(x.away_pts+"-"+x.home_pts):esc0(x.time_et))+'</small></div><div class="pk">Pick: '+x.pick+' · '+Math.round(p*100)+'%'+(fin?(x.correct==="1"?" ✓":" ✗"):"")+'</div></a>'}).join("")+(g.length>4?'<a class="gm" href="predict.html"><b>+'+(g.length-4)+' more games →</b></a>':"")}).catch(function(){document.getElementById("tonight").innerHTML='<p class="sub">No games on the schedule right now.</p>'});
// ---- Ticker title favorite text is set by the sim block above; trim its image size via CSS ----
Promise.all(["trade_values","team_power","team_summary","live_values","draft_picks"].map(function(n){return get("data/"+n+".csv").then(csv).catch(function(){return[]})})).then(function(d){
 var tv=d[0],pw=d[1],ts=d[2],lv=d[3],pk=d[4],N=function(x){var v=parseFloat(x);return isNaN(v)?0:v};
 var esc=function(s){return String(s).replace(/[&<>"]/g,function(c){return{"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]})};
 var m=function(v){return(v<0?"−":"+")+"$"+Math.abs(v).toFixed(0)+"M"};
 var NM={ATL:"Atlanta",BOS:"Boston",BRK:"Brooklyn",CHO:"Charlotte",CHI:"Chicago",CLE:"Cleveland",DAL:"Dallas",DEN:"Denver",DET:"Detroit",GSW:"Golden State",HOU:"Houston",IND:"Indiana",LAC:"LA Clippers",LAL:"LA Lakers",MEM:"Memphis",MIA:"Miami",MIL:"Milwaukee",MIN:"Minnesota",NOP:"New Orleans",NYK:"New York",OKC:"Oklahoma City",ORL:"Orlando",PHI:"Philadelphia",PHO:"Phoenix",POR:"Portland",SAC:"Sacramento",SAS:"San Antonio",TOR:"Toronto",UTA:"Utah",WAS:"Washington"};
 var lg=function(t){return '<img src="img/badges/'+t+'.svg" alt="" width="18" height="18" style="flex:none">'};
 var L={};lv.forEach(function(r){L[r.Player+"|"+r.Team]=N(r.week_m)});
 var P=tv.filter(function(r){return !/small/.test(r.flag||"")}).map(function(r){return{n:r.Player,t:r.Team,age:N(r.Age),sal:N(r.salary_2026_27_m),v:N(r.trade_value_m)+(L[r.Player+"|"+r.Team]||0),w:L[r.Player+"|"+r.Team]||0}});
 // Trade value top 5
 var top=P.slice().sort(function(a,b){return b.v-a.v}).slice(0,5);
 if(document.getElementById("tvTop"))document.getElementById("tvTop").innerHTML=top.map(function(p,i){return '<li><a href="index.html#player/'+encodeURIComponent(p.n)+'"><span class="n">#'+(i+1)+'</span>'+lg(p.t)+'<span class="nm">'+esc(p.n)+'</span></a><span class="r tv">'+m(p.v)+(p.w?' <small style="color:var(--'+(p.w>0?"good":"bad")+')">'+(p.w>0?"▲":"▼")+'</small>':"")+'</span></li>'}).join("");
 // Front office index: net surplus (minus dead money) plus picks, graded by rank
 var G=["A+","A+","A","A","A-","A-","B+","B+","B","B","B","B-","B-","C+","C+","C","C","C","C-","C-","D+","D+","D","D","D","D-","D-","F","F","F"];
 var fo=ts.map(function(r){return{t:r.Team,s:N(r.net_m)+N(r.pick_value_m),best:r.best_contract}}).sort(function(a,b){return b.s-a.s});
 if(document.getElementById("foTop"))document.getElementById("foTop").innerHTML=fo.slice(0,5).map(function(x,i){return '<li><a href="index.html#teams"><span class="n">#'+(i+1)+'</span>'+lg(x.t)+'<span class="nm" title="Best contract: '+esc(x.best||"")+'">'+NM[x.t]+'</span></a><span class="r gr">'+G[i]+'</span></li>'}).join("");
 // Cap corner: real notes that link to the deep pages
 var worst=P.slice().sort(function(a,b){return a.v-b.v})[0],own={};pk.forEach(function(r){if(r.round==="1"&&!/SWAP/.test(r.pick_id))own[r.owner]=(own[r.owner]||0)+1});
 var hoard=Object.keys(own).sort(function(a,b){return own[b]-own[a]})[0],last=fo[fo.length-1];
 if(document.getElementById("capNotes"))document.getElementById("capNotes").innerHTML=(worst?'<a class="note-b" href="index.html#player/'+encodeURIComponent(worst.n)+'"><b>Worst contract in the league</b><span>'+esc(worst.n)+' ('+worst.t+'): trade value '+m(worst.v)+' over the rest of his deal.</span></a>':"")+
  (hoard?'<a class="note-b" href="outlook.html"><b>Pick hoarder</b><span>'+NM[hoard]+' own '+own[hoard]+' first-round picks through 2033, the most in the league.</span></a>':"")+
  '<a class="note-b" href="tough.html"><b>Rock bottom</b><span>'+NM[last.t]+' rank 30th in the front office index. See who else is in a tough spot.</span></a>';
 // Who Says No: one trade a day, the same for everyone. A contender gets a rebuilder's best deal for salary-matched players.
 var day=new Date().toLocaleDateString("en-CA",{timeZone:"America/New_York"}),seed=0;for(var i=0;i<day.length;i++)seed=(seed*31+day.charCodeAt(i))>>>0;
 var rnd=function(){seed=(seed+0x6D2B79F5)>>>0;var t=seed;t=Math.imul(t^(t>>>15),t|1);t^=t+Math.imul(t^(t>>>7),t|61);return((t^(t>>>14))>>>0)/4294967296};
 var pct=function(r){var g=N(r.wins)+N(r.losses);return g?N(r.wins)/g:.5},byPct=pw.slice().sort(function(a,b){return pct(b)-pct(a)}).map(function(r){return r.team});
 var con=byPct.slice(0,8),reb=byPct.slice(-10),deal=null;
 for(var k=0;k<40&&!deal;k++){var C=con[Math.floor(rnd()*con.length)],R=reb[Math.floor(rnd()*reb.length)];if(C===R)continue;
  var stars=P.filter(function(p){return p.t===R&&p.sal>=20&&p.v>5}).sort(function(a,b){return b.v-a.v});if(!stars.length)continue;
  var s=stars[Math.floor(rnd()*Math.min(2,stars.length))],cp=P.filter(function(p){return p.t===C}).sort(function(a,b){return b.v-a.v}).slice(1),best=null;
  for(var a=0;a<cp.length;a++)for(var b=a;b<cp.length;b++){var pkg=a===b?[cp[a]]:[cp[a],cp[b]],sal=pkg.reduce(function(q,p){return q+p.sal},0);
   if(sal<s.sal*0.8||sal>s.sal*1.25+0.1)continue;var val=pkg.reduce(function(q,p){return q+p.v},0),young=pkg.some(function(p){return p.age<=25})?0:15,sc=Math.abs(val-s.v)+young;
   if(!best||sc<best.sc)best={pkg:pkg,val:val,sc:sc}}
  if(best)deal={C:C,R:R,s:s,pkg:best.pkg,val:best.val}}
 var box=document.getElementById("wsn");if(!deal){box.hidden=true;return}
 var who=function(p){return esc(p.n)+'<span>'+(p.age?"age "+p.age.toFixed(0)+", ":"")+"$"+p.sal.toFixed(1)+"M · value "+m(p.v)+'</span>'};
 document.getElementById("wsnDate").textContent=new Date().toLocaleDateString("en-US",{month:"short",day:"numeric"});
 document.getElementById("wsnA").innerHTML=lg(deal.C)+NM[deal.C]+" receive";document.getElementById("wsnAp").innerHTML=who(deal.s);
 document.getElementById("wsnB").innerHTML=lg(deal.R)+NM[deal.R]+" receive";document.getElementById("wsnBp").innerHTML=deal.pkg.map(who).join("<br>");
 document.getElementById("vA").textContent=NM[deal.C]+" says no";document.getElementById("vB").textContent=NM[deal.R]+" says no";
 var dv=deal.s.v-deal.val,model=dv>15?"b":dv<-15?"a":"fair",lbl={a:NM[deal.C]+" says no",b:NM[deal.R]+" says no",fair:"Fair deal"};
 var show=function(v){box.querySelectorAll(".poll button").forEach(function(b){b.classList.toggle("on",b.dataset.v===v)});var el=document.getElementById("wsnV");el.hidden=false;
  el.innerHTML="The Ledger says: <b>"+lbl[model]+"</b>. "+(model==="fair"?"The two sides are within $15M of trade value.":(model==="b"?NM[deal.R]+" give up "+m(Math.abs(dv)).slice(1)+" more value than they get back.":NM[deal.C]+" give up "+m(Math.abs(dv)).slice(1)+" more value than they get back."))+(v===model?" You agree.":"")};
 var key="wsn-"+day,mine=null;try{mine=localStorage.getItem(key)}catch(e){}if(mine)show(mine);
 box.querySelector(".poll").addEventListener("click",function(e){var b=e.target.closest("button");if(!b)return;try{localStorage.setItem(key,b.dataset.v)}catch(_){}show(b.dataset.v)});
});
document.getElementById("today").textContent=new Date().toLocaleDateString("en-US",{weekday:"long",month:"long",day:"numeric",year:"numeric"})+" · Daily edition";
