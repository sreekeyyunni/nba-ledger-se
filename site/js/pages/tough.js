(function(){
var $=function(s){return document.querySelector(s)};
var esc=function(s){return String(s).replace(/[&<>"]/g,function(c){return{"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]})};
var logo=function(t){return '<img src="img/badges/'+t+'.svg" alt="">'};
toughData().then(function(D){
  if(!D){$("#teams").innerHTML='<li><span></span><span></span><span>Couldn\'t load the team data.</span></li>';return}
  $("#teams").innerHTML=D.teams.slice(0,8).map(function(x){var why=x.why.slice(0,3).join(" · ")||"a little of everything";
    return '<li>'+logo(x.t)+'<div><b>'+D.NAMES[x.t]+'</b><span class="why">'+esc(why)+'</span></div><a class="btn" href="'+D.href(x)+'">Take the challenge</a></li>'}).join("");
  var row=function(x){return '<li>'+logo(x.p.Team)+'<div><b>'+esc(x.p.Player)+'</b><span class="why">'+esc(x.why)+'</span></div><a class="btn" href="index.html#player/'+encodeURIComponent(x.p.Player)+'">Player</a></li>'};
  var top=function(a,n){return a.slice(0,n)};
  var none='<li><span></span><span></span><span class="why">Nobody fits right now.</span></li>';
  $("#dispute").innerHTML=top(D.dispute,8).map(row).join("")||none;
  $("#stuckGood").innerHTML=top(D.good,5).map(row).join("")||none;
  $("#stuckBad").innerHTML=top(D.bad,5).map(row).join("")||none;
});
})();
