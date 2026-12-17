(function(){
var $=function(s){return document.querySelector(s)};
function csv(t){var r=[],row=[],f="",q=false;for(var i=0;i<t.length;i++){var c=t[i];if(q){if(c=='"'){if(t[i+1]=='"'){f+='"';i++}else q=false}else f+=c}else if(c=='"')q=true;else if(c==','){row.push(f);f=""}else if(c=='\n'){row.push(f);r.push(row);row=[];f=""}else if(c!='\r')f+=c}if(f||row.length){row.push(f);r.push(row)}var h=r.shift();return r.filter(function(x){return x.length>1}).map(function(x){var o={};h.forEach(function(k,j){o[k]=x[j]});return o})}
function get(n){return fetch("data/"+n+".csv").then(function(r){if(!r.ok)throw new Error(n);return r.text()}).then(csv)}
var N=function(x){var v=parseFloat(x);return isNaN(v)?0:v};
var esc=function(s){return String(s).replace(/[&<>"]/g,function(c){return{"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]})};
var m=function(v){return(v<0?"−":"+")+"$"+Math.abs(v).toFixed(0)+"M"};
var cl=function(v){return v<0?"neg":"pos"};
var NAMES={ATL:"Hawks",BOS:"Celtics",BRK:"Nets",CHO:"Hornets",CHI:"Bulls",CLE:"Cavaliers",DAL:"Mavericks",DEN:"Nuggets",DET:"Pistons",GSW:"Warriors",HOU:"Rockets",IND:"Pacers",LAC:"Clippers",LAL:"Lakers",MEM:"Grizzlies",MIA:"Heat",MIL:"Bucks",MIN:"Timberwolves",NOP:"Pelicans",NYK:"Knicks",OKC:"Thunder",ORL:"Magic",PHI:"76ers",PHO:"Suns",POR:"Trail Blazers",SAC:"Kings",SAS:"Spurs",TOR:"Raptors",UTA:"Jazz",WAS:"Wizards"};
var SEAS=["2026-27","2027-28","2028-29","2029-30"],T={},cur,sort={k:"tot",d:-1};
Promise.all(["trade_values","cap_sheet","draft_picks"].map(function(n){return get(n).catch(function(){return[]})})).then(function(d){
  var tv=d[0],cap=d[1],picks=d[2];
  if(!tv.length){$("#team").innerHTML='<p class="sub">Couldn\'t load the projections.</p>';return}
  Object.keys(NAMES).forEach(function(t){T[t]={t:t,v:[0,0,0,0],n:[0,0,0,0],cap:{},firsts:[0,0,0,0],pk:0,ps:[]}});
  tv.forEach(function(r){var x=T[r.Team];if(!x||/small/.test(r.flag||""))return;var sv=[];
    for(var i=0;i<4;i++){var c=r["sv_y"+(i+1)];if(c===""||c==null){sv.push(null);continue}sv.push(N(c));x.v[i]+=N(c);x.n[i]++}
    x.ps.push({name:r.Player,age:N(r.Age),sv:sv})});
  cap.forEach(function(r){if(T[r.Team])T[r.Team].cap[r.season]=r});
  picks.forEach(function(r){var x=T[r.owner],i=N(r.year)-2027;if(!x||r.round!=="1"||/SWAP/.test(r.pick_id)||i<0||i>3)return;x.firsts[i]++;x.pk+=N(r.value_m)});
  Object.keys(T).forEach(function(t){var x=T[t];x.tot=x.v[0]+x.v[1]+x.v[2]+x.v[3]+x.pk});
  try{cur=localStorage.getItem("myTeam")}catch(e){}
  if(!T[cur])cur=Object.keys(T).sort(function(a,b){return T[b].tot-T[a].tot})[0];
  drawTeam();drawLeague();
});
function shape(x){var a=x.v[0],b=x.v[2];
  if(a>=40&&b>=a*0.6)return"Built to last: most of today's value is still on the books in 2028-29.";
  if(a>=40)return"Built for now: the value is front-loaded and fades as deals expire or age.";
  if(b>a+15)return"Getting better: the signed core is worth more in two years than today.";
  if(a<0&&b<0)return"Underwater for a while: the contracts on the books cost more than they return through 2028-29.";
  if(a<0)return"Rough now, cleaner later: the bad money comes off the books.";
  return"Middle of the pack: no big edge or hole locked in."}
function drawTeam(){var x=T[cur],mx=Math.max.apply(null,Object.keys(T).map(function(t){return Math.max.apply(null,T[t].v.map(Math.abs))}));
  var core=x.ps.slice().sort(function(a,b){var s=function(p){return p.sv.reduce(function(q,v){return q+(v||0)},0)};return s(b)-s(a)});
  var rows=core.slice(0,6).concat(core.length>8?core.slice(-2):[]);
  $("#team").innerHTML='<div class="head"><img src="img/badges/'+cur+'.svg" alt=""><b>'+NAMES[cur]+'</b><select id="pick" aria-label="Team">'+Object.keys(NAMES).sort(function(a,b){return NAMES[a].localeCompare(NAMES[b])}).map(function(t){return'<option value="'+t+'"'+(t===cur?" selected":"")+">"+NAMES[t]+"</option>"}).join("")+'</select></div>'+
   '<p class="sub">'+shape(x)+'</p><div class="yrs">'+SEAS.map(function(s,i){var c=x.cap[s],v=x.v[i];
    return'<div class="yr"><span class="s">'+s+'</span><div class="v '+cl(v)+'">'+m(v)+'</div><div class="bar"><i style="width:'+Math.min(100,Math.abs(v)/mx*100)+'%;background:var(--'+(v<0?"bad":"good")+')"></i></div><small>'+x.n[i]+' players signed</small><small>'+(c?"Payroll $"+N(c.payroll).toFixed(0)+"M, "+c.status:"Payroll not projected")+'</small><small>'+x.firsts[i]+" first"+(x.firsts[i]===1?"":"s")+" in "+(2027+i)+'</small></div>'}).join("")+'</div>'+
   '<h2>Who the value comes from</h2><div class="wrap"><table><thead><tr><th>Player</th><th>Age</th>'+SEAS.map(function(s){return"<th>"+s+"</th>"}).join("")+'</tr></thead><tbody>'+rows.map(function(p){return'<tr><td><a href="index.html#player/'+encodeURIComponent(p.name)+'">'+esc(p.name)+'</a></td><td class="n">'+(p.age||"–")+'</td>'+p.sv.map(function(v){return v==null?'<td class="n">–</td>':'<td class="n '+cl(v)+'">'+m(v)+'</td>'}).join("")+'</tr>'}).join("")+'</tbody></table></div><p class="sub" style="margin:8px 0 0">Top six by four-year value'+(core.length>8?", plus the two worst deals":"")+'. A dash means his contract has ended by then.</p>';
  $("#pick").addEventListener("change",function(e){cur=e.target.value;drawTeam();drawLeague()})}
function drawLeague(){var cols=[["t","Team"],["0",SEAS[0]],["1",SEAS[1]],["2",SEAS[2]],["3",SEAS[3]],["pk","Picks"],["tot","4-year"]];
  var val=function(x,k){return k==="t"?NAMES[x.t]:k==="pk"||k==="tot"?x[k]:x.v[+k]};
  var rows=Object.keys(T).map(function(t){return T[t]}).sort(function(a,b){var A=val(a,sort.k),B=val(b,sort.k);return(typeof A==="string"?A.localeCompare(B):A-B)*sort.d});
  $("#league").innerHTML='<thead><tr><th>#</th>'+cols.map(function(c){return'<th><button data-k="'+c[0]+'">'+c[1]+(sort.k===c[0]?(sort.d<0?" ↓":" ↑"):"")+'</button></th>'}).join("")+'</tr></thead><tbody>'+rows.map(function(x,i){
    return'<tr data-t="'+x.t+'"'+(x.t===cur?' class="me"':"")+'><td class="n">'+(i+1)+'</td><td style="text-align:left"><img src="img/badges/'+x.t+'.svg" alt="">'+NAMES[x.t]+'</td>'+x.v.map(function(v){return'<td class="n '+cl(v)+'">'+m(v)+'</td>'}).join("")+'<td class="n">$'+x.pk.toFixed(0)+'M</td><td class="n '+cl(x.tot)+'"><b>'+m(x.tot)+'</b></td></tr>'}).join("")+'</tbody>'}
$("#league").addEventListener("click",function(e){var b=e.target.closest("button[data-k]");if(b){var k=b.dataset.k;sort=sort.k===k?{k:k,d:-sort.d}:{k:k,d:k==="t"?1:-1};drawLeague();return}
  var r=e.target.closest("tr[data-t]");if(r){cur=r.dataset.t;drawTeam();drawLeague();$("#team").scrollIntoView({behavior:"smooth",block:"start"})}});
})();
