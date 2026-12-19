// Home headlines under the masthead: last night's scores as a ticker (upsets marked), then a few one-line headlines:
// the biggest upsets (the underdog by the saved Vegas spread won), the latest official trade (last 7 days) and the newest
// news item. Picks and their record live on predict.html. Reads predictions.csv (scores, market_spread),
// transactions.csv, trade_values.csv (salaries, to lead a trade with its biggest names) and rumors.json.
(function(){
 var box=document.getElementById("heads");if(!box)return;
 var NM={ATL:"Hawks",BOS:"Celtics",BRK:"Nets",CHO:"Hornets",CHI:"Bulls",CLE:"Cavaliers",DAL:"Mavericks",DEN:"Nuggets",DET:"Pistons",GSW:"Warriors",HOU:"Rockets",IND:"Pacers",LAC:"Clippers",LAL:"Lakers",MEM:"Grizzlies",MIA:"Heat",MIL:"Bucks",MIN:"Timberwolves",NOP:"Pelicans",NYK:"Knicks",OKC:"Thunder",ORL:"Magic",PHI:"76ers",PHO:"Suns",POR:"Trail Blazers",SAC:"Kings",SAS:"Spurs",TOR:"Raptors",UTA:"Jazz",WAS:"Wizards"};
 var esc=function(s){return String(s==null?"":s).replace(/[&<>"]/g,function(c){return{"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]})};
 var ymd=function(d){return d.toLocaleDateString("en-CA",{timeZone:"America/New_York"})};
 var get=function(u,j){return fetch(u,{cache:"no-cache"}).then(function(r){if(!r.ok)throw 0;return j?r.json():r.text()}).catch(function(){return j?{}:""})};
 var list=function(a){return a.length<2?a.join(""):a.slice(0,-1).join(", ")+" and "+a[a.length-1]};
 Promise.all([get("data/predictions.csv"),get("data/transactions.csv"),get("data/trade_values.csv"),get("data/rumors.json",1)]).then(function(d){
  var now=Date.now(),today=ymd(new Date()),yest=ymd(new Date(now-864e5)),H=[];
  // Scores: tonight's finals once there are any, else the last night with finals
  var rows=csv(d[0]).filter(function(x){return x.mode==="live"&&x.status==="final"&&x.away_pts!==undefined&&x.away_pts!==""});
  var day=rows.some(function(x){return x.date===today})?today:rows.map(function(x){return x.date}).filter(function(x){return x<today}).sort().pop();
  var g=rows.filter(function(x){return x.date===day}).map(function(x){var a=+x.away_pts,h=+x.home_pts,s=parseFloat(x.market_spread),w=h>a?x.home:x.away;
   var dog=isFinite(s)&&s!==0?(s<0?x.away:x.home):null;return{x:x,w:w,l:w===x.home?x.away:x.home,ws:Math.max(a,h),ls:Math.min(a,h),upset:dog===w,by:Math.abs(s)}});
  var when=day===today?"tonight":day===yest?"last night":day?"on "+new Date(day+"T12:00").toLocaleDateString("en-US",{weekday:"long"}):"";
  if(g.length){var t=document.getElementById("scores");
   t.innerHTML='<span><strong>'+(day===today?"FINAL":day===yest?"LAST NIGHT":esc(when.slice(3).toUpperCase()))+':</strong> <a href="live.html">'+g.length+" games</a></span>"+g.map(function(o){var x=o.x;
    var sc=function(k){var me=o.w===k;return(me?"<b>":"")+'<img src="img/badges/'+esc(k)+'.svg" alt="">'+esc(k)+" "+esc(k===x.home?x.home_pts:x.away_pts)+(me?"</b>":"")};
    return '<span>'+sc(x.away)+" · "+sc(x.home)+(x.ot?" <small>"+esc(x.ot)+"</small>":"")+(o.upset?' <strong class="up">UPSET</strong>':"")+"</span>"}).join("");
   t.style.display="";
   g.filter(function(o){return o.upset}).sort(function(a,b){return b.by-a.by}).slice(0,2).forEach(function(o){
    H.push(["Upset",'<a href="live.html">'+esc(NM[o.w])+" beat the "+esc(NM[o.l])+" "+o.ws+"-"+o.ls+" "+when+" as "+o.by.toFixed(1).replace(/\.0$/,"")+"-point underdogs</a>"])})}
  // Latest official trade in the last week, biggest names first
  var tv={};csv(d[2]).forEach(function(r){var v=parseFloat(r.salary_2026_27_m);if(isFinite(v))tv[r.Player]=v});
  var gr={};csv(d[1]).forEach(function(r){if(r.type==="trade"&&r.group_id&&r.player&&r.team)(gr[r.group_id]=gr[r.group_id]||[]).push(r)});
  var tr=Object.keys(gr).map(function(k){return gr[k]}).filter(function(r){var t=Date.parse(r[0].date+"T12:00:00");return now-t<7*864e5&&now-t>-864e5})
   .sort(function(a,b){return a[0].date<b[0].date?1:-1})[0];
  if(tr){var to={},v=function(p){return p in tv?tv[p]:-99};tr.forEach(function(r){(to[r.team]=to[r.team]||[]).push(r.player)});
   var side=Object.keys(to).map(function(k){var p=to[k].sort(function(a,b){return v(b)-v(a)});return{k:k,p:p,top:v(p[0])}}).sort(function(a,b){return b.top-a.top});
   H.push(["Trade",'<a href="grader.html">'+side.map(function(s){var p=s.p.length>3?s.p.slice(0,2).concat([(s.p.length-2)+" more"]):s.p;return esc(NM[s.k]||s.k)+" get "+esc(list(p))}).join("; ")+"</a>"])}
  // Newest news item from the last 36 hours, skipping betting promos
  var it=((d[3]&&d[3].items)||[]).filter(function(i){var t=Date.parse(i.published);return i.title&&/^https?:\/\//.test(i.url||"")&&(i.teams||[]).length&&now-t<36*3600e3&&!/promo|odds|bonus|picks?:|prediction/i.test(i.title)})
   .sort(function(a,b){return Date.parse(b.published)-Date.parse(a.published)})[0];
  if(it)H.push(["News",'<a href="'+esc(it.url)+'" target="_blank" rel="noopener">'+esc(it.title)+'</a> <small>'+esc(it.source||"")+"</small>"]);
  if(!H.length&&!g.length)return;
  document.getElementById("headL").innerHTML=H.map(function(h){return '<li><b class="'+(h[0]==="Upset"?"up":"")+'">'+h[0]+"</b><span>"+h[1]+"</span></li>"}).join("");
  box.hidden=false;
 });
})();
