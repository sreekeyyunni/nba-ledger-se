/* Trade values that move during tonight's games, in the browser.
 *
 * Base: data/trade_values.csv plus this week's nudge from data/live_values.csv (pipeline/live.py, overnight).
 * Tonight: ESPN's live box scores. Every game-score point a player is above or below his usual pace moves his
 * trade value by $0.25M, the same price live.py uses. While a game is on, "usual" is his game score per minute
 * over the last three weeks times the minutes he has played so far (data/game_lines.csv, written by pipeline/live.py), so nobody
 * drops just because it is halftime. Once a game is final it is scored like live.py will score it overnight:
 * his game score against his average game. The week plus tonight stays inside live.py's $10M cap.
 * Games already in game_lines.csv were counted by the overnight run and are skipped, so nothing counts twice.
 *
 * LiveValue.start(onUpdate) loads the base files, then polls ESPN only while games are live (scoreboard and live
 * box scores every 60 seconds, a final box score once), pausing while the tab is hidden. onUpdate(state) gets
 *   state.players: {key: {name, team, tv0, week, tonight, tv, rank0, rank, line, min, gmsc, exp, final, status, event}}
 *   state.teams:   [{team, tv0, tonight, tv, rank0, rank, playing}] sorted by tv
 *   state.games:   [{id, state, home, away, ...}] today's games (ESPN codes mapped to ours)
 * LiveValue.ingest(eventId, summaryJson) lets a page that already fetched a box score share it.
 */
(function(){
var API="https://site.api.espn.com/apis/site/v2/sports/basketball/nba/";
var CODES={BKN:"BRK",CHA:"CHO",PHX:"PHO",GS:"GSW",NY:"NYK",NO:"NOP",SA:"SAS",UTAH:"UTA",WSH:"WAS"};
var PER_POINT_M=0.25,CAP_M=10,MIN_GAMES=4,POLL=60e3;
var code=function(a){return CODES[a]||a};
var num=function(x){var v=parseFloat(x);return isNaN(v)?0:v};
var etDate=function(d){return d.toLocaleDateString("en-CA",{timeZone:"America/New_York"})};
// same name key as pipeline/live.py norm()
function norm(s){s=String(s||"").normalize("NFKD").replace(/[̀-ͯ]/g,"").replace(/[^\x00-\x7f]/g,"").toLowerCase().replace(/[^a-z0-9 ]/g,"");
 return s.replace(/ jr/g,"").replace(/ sr/g,"").replace(/ iii/g,"").replace(/ ii/g,"").trim()}
function csv(t){var r=[],row=[],f="",q=false;for(var i=0;i<t.length;i++){var c=t[i];if(q){if(c=='"'){if(t[i+1]=='"'){f+='"';i++}else q=false}else f+=c}else if(c=='"')q=true;else if(c==','){row.push(f);f=""}else if(c=='\n'){row.push(f);r.push(row);row=[];f=""}else if(c!='\r')f+=c}if(f||row.length){row.push(f);r.push(row)}var h=r.shift()||[];return r.filter(function(x){return x.length>1}).map(function(x){var o={};h.forEach(function(k,i){o[k]=x[i]});return o})}
function text(u){return fetch(u).then(function(r){return r.ok?r.text():""}).catch(function(){return""})}
function json(u){return fetch(u,{cache:"no-store"}).then(function(r){if(!r.ok)throw r.status;return r.json()})}
function pair(x){var p=String(x||"").split("-");return[num(p[0]),num(p[1])]}

// One row per player who has played, from ESPN's summary JSON (port of live.py box_lines).
function boxLines(sm){var out=[],T=(sm&&sm.boxscore&&sm.boxscore.players)||[];
 T.forEach(function(t){var team=code(t.team.abbreviation);(t.statistics||[]).forEach(function(b){
  var L=(b.labels||b.names||[]).map(function(x){return String(x).toUpperCase()});
  (b.athletes||[]).forEach(function(a){if(a.didNotPlay||!a.stats||!a.stats.length)return;var st={};L.forEach(function(k,i){st[k]=a.stats[i]});
   var min=num(st.MIN);if(min<=0)return;
   var fg=pair(st.FG),ft=pair(st.FT),pts=num(st.PTS),orb=num(st.OREB),drb=num(st.DREB),reb=num(st.REB)||orb+drb;
   if(!("OREB" in st)){orb=reb*.25;drb=reb*.75}
   var g=pts+.4*fg[0]-.7*fg[1]-.4*(ft[1]-ft[0])+.7*orb+.3*drb+num(st.STL)+.7*num(st.AST)+.7*num(st.BLK)-.4*num(st.PF)-num(st.TO);
   out.push({player:a.athlete.displayName,team:team,min:min,pts:pts,reb:reb,ast:num(st.AST),gmsc:g})})})});
 return out}

var S={base:null,games:[],box:{},seen:{},timer:null,cb:null,state:null,fetched:{}};

function loadBase(){
 return Promise.all([text("data/trade_values.csv"),text("data/live_values.csv"),text("data/game_lines.csv")]).then(function(d){
  var tv=csv(d[0]),lv=csv(d[1]),gl=csv(d[2]),W={},N={},P={};
  lv.forEach(function(r){W[r.Player+"|"+r.Team]=r});
  // usual pace per player: game score per minute and per game, last three weeks
  gl.forEach(function(r){S.seen[r.event]=1;var k=norm(r.player),n=N[k]||(N[k]={g:0,m:0,n:0});n.g+=num(r.gmsc);n.m+=num(r.min);n.n++});
  tv.forEach(function(r){var w=W[r.Player+"|"+r.Team],k=norm(r.Player),n=N[k],week=w?num(w.week_m):0;
   var pace=n&&n.n>=MIN_GAMES&&n.m>0?{rate:n.g/n.m,avg:n.g/n.n}:(w&&num(w.norm_gmsc)?{rate:null,avg:num(w.norm_gmsc)}:null);
   P[k]={key:k,name:r.Player,team:r.Team,small:/small/.test(r.flag||""),week:week,tv0:num(r.trade_value_m)+week,pace:pace}});
  S.base={players:P,linesOK:gl.length>0};
 })}

function compute(){var P=S.base.players,live={},playing={};
 S.games.forEach(function(g){playing[g.home]=playing[g.away]=g.state!=="pre"?g.state:"pre"});
 Object.keys(S.box).forEach(function(id){var b=S.box[id];if(S.seen[id])return;
  b.rows.forEach(function(r){var p=P[norm(r.player)];if(!p||!p.pace)return;
   var exp=b.final||p.pace.rate==null?(b.final?p.pace.avg:p.pace.avg*Math.min(1,r.min/32)):p.pace.rate*r.min;
   var d=(r.gmsc-exp)*PER_POINT_M,tot=Math.max(-CAP_M,Math.min(CAP_M,p.week+d));d=tot-p.week;
   var o=live[p.key]||(live[p.key]={tonight:0});o.tonight+=d;o.line=Math.round(r.pts)+" pts, "+Math.round(r.reb)+" reb, "+Math.round(r.ast)+" ast";
   o.min=r.min;o.gmsc=r.gmsc;o.exp=exp;o.final=b.final;o.status=b.status;o.event=id})});
 var all=Object.keys(P).map(function(k){var p=P[k],l=live[k]||{};
  return{key:k,name:p.name,team:p.team,small:p.small,week:p.week,tv0:p.tv0,tonight:l.tonight||0,tv:p.tv0+(l.tonight||0),
   line:l.line||"",min:l.min||0,gmsc:l.gmsc,exp:l.exp,final:!!l.final,status:l.status||"",event:l.event||null,played:!!l.line}});
 var rank=function(f,k){all.slice().sort(function(a,b){return b[f]-a[f]}).forEach(function(p,i){p[k]=i+1})};
 rank("tv0","rank0");rank("tv","rank");
 var T={};all.forEach(function(p){var t=T[p.team]||(T[p.team]={team:p.team,tv0:0,tonight:0,tv:0,playing:playing[p.team]||null});t.tv0+=p.tv0;t.tonight+=p.tonight;t.tv+=p.tv});
 var teams=Object.keys(T).map(function(k){return T[k]});
 teams.slice().sort(function(a,b){return b.tv0-a.tv0}).forEach(function(t,i){t.rank0=i+1});
 teams.sort(function(a,b){return b.tv-a.tv}).forEach(function(t,i){t.rank=i+1});
 var byKey={};all.forEach(function(p){byKey[p.key]=p});
 S.state={players:byKey,list:all,teams:teams,games:S.games,updated:new Date(),live:S.games.some(function(g){return g.state==="in"}),linesOK:S.base.linesOK};
 if(S.cb)try{S.cb(S.state)}catch(e){console.error(e)}
}

function parse(e){var c=e.competitions[0],h=c.competitors.filter(function(x){return x.homeAway==="home"})[0],a=c.competitors.filter(function(x){return x.homeAway==="away"})[0],st=e.status||c.status;
 return{id:e.id,start:new Date(e.date),state:st.type.state,detail:st.type.shortDetail,home:code(h.team.abbreviation),away:code(a.team.abbreviation),hs:+h.score||0,as:+a.score||0}}

function ingest(id,sm){if(!sm||!sm.header)return;var st=sm.header.competitions[0].status;
 S.box[id]={rows:boxLines(sm),final:st.type.state==="post",status:st.type.shortDetail,at:Date.now()};S.fetched[id]=Date.now()}

function poll(){clearTimeout(S.timer);if(document.hidden)return Promise.resolve();
 var now=new Date(),days=[etDate(now)];
 // last night's late games, until the overnight run has stored them (skipped below once it has)
 if(S.base.linesOK)days.unshift(etDate(new Date(now-864e5)));
 return Promise.all(days.map(function(d){return json(API+"scoreboard?dates="+d.replace(/-/g,"")).then(function(sb){return(sb.events||[]).map(parse)}).catch(function(){return[]})}))
 .then(function(lists){var today=lists[lists.length-1],prev=lists.length>1?lists[0]:[];
  S.games=today;
  var want=today.concat(prev.filter(function(g){return g.state==="post"&&!S.seen[g.id]})).filter(function(g){
   if(g.state==="pre"||S.seen[g.id])return false;var b=S.box[g.id];
   if(g.state==="post")return !b||!b.final;                  // a final box score once
   return !S.fetched[g.id]||Date.now()-S.fetched[g.id]>POLL-5e3});
  return Promise.all(want.map(function(g){return json(API+"summary?event="+g.id).then(function(sm){ingest(g.id,sm)}).catch(function(){})}))})
 .then(function(){compute();var wait=null,next=S.games.filter(function(g){return g.state==="pre"}).map(function(g){return g.start-Date.now()})[0];
  if(S.games.some(function(g){return g.state==="in"}))wait=POLL;else if(next!=null)wait=Math.min(Math.max(next,POLL),10*60e3);
  if(wait!=null)S.timer=setTimeout(poll,wait)})}

document.addEventListener("visibilitychange",function(){if(!S.base||!S.cb)return;if(document.hidden)clearTimeout(S.timer);else poll()});

window.LiveValue={
 norm:norm,
 start:function(cb){S.cb=cb;return(S.base?Promise.resolve():loadBase()).then(function(){compute();return poll()})},
 ingest:function(id,sm){ingest(id,sm);if(S.base)compute()},
 get state(){return S.state}
};
})();
