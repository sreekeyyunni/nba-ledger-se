// Picks headline at the top of Home: "Picks went 5-2 last night" plus one card per game (our pick, final score, ✓/✗),
// with how Vegas favorites did on the same games. Reads data/predictions.csv, which carries the locked live picks from
// pipeline/outputs/predictions_log.csv plus scores. Before tonight's first result it shows the last finished slate;
// once tonight's games start going final (twice-daily data runs) it flips to tonight and the Tonight section below hides.
(function(){
 var box=document.getElementById("pkTop");if(!box)return;
 var esc=function(s){return String(s==null?"":s).replace(/[&<>"]/g,function(c){return{"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]})};
 var ymd=function(d){return d.toLocaleDateString("en-CA",{timeZone:"America/New_York"})};
 fetch("data/predictions.csv",{cache:"no-cache"}).then(function(r){if(!r.ok)throw 0;return r.text()}).then(function(t){
  var rows=csv(t).filter(function(x){return x.mode==="live"&&x.date&&x.away&&x.home}),today=ymd(new Date()),yest=ymd(new Date(Date.now()-864e5));
  var fin=function(x){return x.status==="final"&&x.correct!==undefined&&x.correct!==""};
  var tonight=rows.filter(function(x){return x.date===today}),day,when,live=false;
  if(tonight.some(fin)){day=today;live=tonight.some(function(x){return !fin(x)});when=live?"so far tonight":"tonight"}
  else{day=rows.filter(fin).map(function(x){return x.date}).filter(function(d){return d<today}).sort().pop();if(!day)return;
   when=day===yest?"last night":"on "+new Date(day+"T12:00").toLocaleDateString("en-US",{weekday:"long"})}
  var g=rows.filter(function(x){return x.date===day}),f=g.filter(fin),w=f.filter(function(x){return x.correct==="1"}).length;
  // Vegas: the closing-ish spread we saved; negative means the home team was favored
  var vw=0,vn=0;f.forEach(function(x){var s=parseFloat(x.market_spread);if(!isFinite(s)||s===0)return;
   var fav=s<0?x.home:x.away,win=+x.home_pts>+x.away_pts?x.home:x.away;vn++;if(fav===win)vw++});
  document.getElementById("pkH").textContent="Picks "+(live?"are ":"went ")+w+"-"+(f.length-w)+" "+when;
  var sub=[];if(vn)sub.push("Vegas favorites "+(live?"are ":"went ")+vw+"-"+(vn-vw)+" in the same games.");
  if(day!==today&&tonight.length)sub.push('<a class="more" href="#tnH">Tonight\'s '+tonight.length+(tonight.length>1?" picks":" pick")+" ↓</a>");
  document.getElementById("pkS").innerHTML=sub.join(" ");
  document.getElementById("pkG").innerHTML=g.map(function(x){var ok=fin(x),hp=+x.home_prob,p=Math.round(100*(x.pick===x.home?hp:1-hp));
   return '<a class="gm" href="predict.html"><div class="tm"><img src="img/badges/'+esc(x.away)+'.svg" alt="">'+esc(x.away)+' <small>at</small> <img src="img/badges/'+esc(x.home)+'.svg" alt="">'+esc(x.home)+
    ' <small style="margin-left:auto">'+(ok?esc(x.away_pts+"-"+x.home_pts)+(x.ot?" "+esc(x.ot):""):esc(x.time_et||""))+'</small></div><div class="pk">Pick: '+esc(x.pick)+' · '+p+'%'+
    (ok?(x.correct==="1"?' <span class="pos">✓</span>':' <span class="neg">✗</span>'):"")+'</div></a>'}).join("");
  box.hidden=false;
  // Tonight's slate is already up here, so the Tonight section below would repeat it
  if(day===today){var h=document.getElementById("tnH");if(h)h.parentNode.style.display="none";var tn=document.getElementById("tonight");if(tn)tn.style.display="none"}
 }).catch(function(){});
})();
