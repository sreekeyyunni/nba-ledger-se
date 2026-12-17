(function(){
var $=function(s){return document.querySelector(s)};
var esc=function(s){return String(s==null?"":s).replace(/[&<>"']/g,function(c){return{"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]})};
var EAST="ATL BOS BRK CHO CHI CLE DET IND MIA MIL NYK ORL PHI TOR WAS".split(" ");
var COLS={trade_values:["Player","Team","Conf","Pos","Age","years_left","total_salary_m","salary_2026_27_m","trade_value_m","sv_y1","rookie_scale"],
  team_cap:["Team","Conf","payroll_m","cap_m","tax_m","apron1_m","apron2_m","status","over_tax_m","over_apron1_m","over_apron2_m"],
  predictions:["date","away","home","home_prob","home_margin","pick","status","correct","away_pts","home_pts"]};
var OPS=["=","!=",">",">=","<","<=","contains","in"],DATA={},URL0="https://nba-gm-proxy.sreekar-e.workers.dev/query";
var EX=["Wings under 26 making under $18M with positive surplus value","Top 10 teams by 2nd-apron exposure","Biggest positive surplus contracts in the East"];
function csv(t){var r=[],row=[],f="",q=false;for(var i=0;i<t.length;i++){var c=t[i];if(q){if(c=='"'){if(t[i+1]=='"'){f+='"';i++}else q=false}else f+=c}else if(c=='"')q=true;else if(c==','){row.push(f);f=""}else if(c=='\n'){row.push(f);r.push(row);row=[];f=""}else if(c!='\r')f+=c}if(f||row.length){row.push(f);r.push(row)}var h=r.shift();return r.filter(function(x){return x.length>1}).map(function(x){var o={};h.forEach(function(k,i){o[k]=x[i]});return o})}
function get(n){return fetch("data/"+n+".csv").then(function(r){if(!r.ok)throw 0;return r.text()}).then(csv)}
var ready=Promise.all([get("trade_values"),get("team_cap"),get("predictions"),get("positions").catch(function(){return[]})]).then(function(d){
  var pos={};d[3].forEach(function(r){pos[r.Player]=r.Pos});
  var conf=function(t){return EAST.indexOf(t)>=0?"East":"West"};
  DATA.trade_values=d[0].map(function(r){r.Conf=conf(r.Team);r.Pos=pos[r.Player]||"";return r});
  DATA.team_cap=d[1].map(function(r){r.Conf=conf(r.Team);["tax","apron1","apron2"].forEach(function(k){r["over_"+k+"_m"]=(+r.payroll_m-+r[k+"_m"]).toFixed(2)});return r});
  DATA.predictions=d[2].filter(function(r){return r.mode==="live"});
});
function schemas(){var o={};Object.keys(COLS).forEach(function(k){var s=DATA[k]&&DATA[k][0]||{};o[k]=COLS[k].map(function(c){var v=s[c];return c+":"+(v!==""&&!isNaN(+v)?"number":"text")+(v!=null?" e.g. "+String(v).slice(0,20):"")})});return o}
function isNum(v){return v!==""&&v!=null&&!isNaN(+v)}
function test(r,f){var a=r[f.col],b=f.val;
  if(f.op==="contains")return String(a).toLowerCase().indexOf(String(b).toLowerCase())>=0;
  if(f.op==="in")return String(b).split(",").map(function(x){return x.trim().toLowerCase()}).indexOf(String(a).toLowerCase())>=0;
  if(isNum(a)&&isNum(b)){a=+a;b=+b}else{a=String(a).toLowerCase();b=String(b).toLowerCase()}
  return f.op==="="?a==b:f.op==="!="?a!=b:f.op===">"?a>b:f.op===">="?a>=b:f.op==="<"?a<b:a<=b}
// The plan is data: re-check it here against the same allow-list before running it
function run(p){var cols=COLS[p.dataset];if(!cols)throw new Error("Unknown dataset");
  (p.filters||[]).forEach(function(f){if(cols.indexOf(f.col)<0||OPS.indexOf(f.op)<0)throw new Error("Unsafe filter")});
  var rows=DATA[p.dataset].filter(function(r){return (p.filters||[]).every(function(f){return test(r,f)})});
  if(p.sortBy&&cols.indexOf(p.sortBy)>=0){var k=p.sortBy,d=p.sortDir==="asc"?1:-1;rows.sort(function(x,y){var a=x[k],b=y[k];return (isNum(a)&&isNum(b)?(+a-+b):String(a).localeCompare(String(b)))*d})}
  return {cols:cols,rows:rows.slice(0,Math.max(1,Math.min(50,+p.limit||15))),total:rows.length}}
function chart(p,rows){var el=$("#chart");el.innerHTML="";var x=p.xCol,y=p.yCol,cols=COLS[p.dataset];
  if(p.chartType==="none"||cols.indexOf(x)<0||cols.indexOf(y)<0||!rows.length)return;
  var W=Math.max(300,el.clientWidth||600),acc="var(--accent)",mut="var(--muted)";
  if(p.chartType==="bar"){var v=rows.map(function(r){return +r[y]||0}),mx=Math.max.apply(null,v.map(Math.abs))||1,lw=Math.min(170,W*.35),h=22;
    el.innerHTML='<svg role="img" aria-label="'+esc(y)+' by '+esc(x)+'" width="100%" height="'+(rows.length*h+8)+'" viewBox="0 0 '+W+' '+(rows.length*h+8)+'">'+rows.map(function(r,i){var w=(W-lw-70)*Math.abs(v[i])/mx;
      return '<text x="'+(lw-6)+'" y="'+(i*h+15)+'" text-anchor="end" font-size="12" fill="currentColor">'+esc(String(r[x]).slice(0,24))+'</text><rect x="'+lw+'" y="'+(i*h+4)+'" width="'+w.toFixed(1)+'" height="14" rx="2" fill="'+(v[i]<0?"var(--bad)":acc)+'"/><text x="'+(lw+w+4)+'" y="'+(i*h+15)+'" font-size="11.5" fill="'+mut+'">'+v[i].toFixed(1)+'</text>'}).join("")+'</svg>'}
  else{var pts=rows.filter(function(r){return isNum(r[x])&&isNum(r[y])});if(!pts.length)return;var xs=pts.map(function(r){return +r[x]}),ys=pts.map(function(r){return +r[y]}),H=300,m=36;
    var x0=Math.min.apply(null,xs),x1=Math.max.apply(null,xs),y0=Math.min.apply(null,ys),y1=Math.max.apply(null,ys),sx=function(v){return m+(W-2*m)*(v-x0)/((x1-x0)||1)},sy=function(v){return H-m-(H-2*m)*(v-y0)/((y1-y0)||1)};
    el.innerHTML='<svg role="img" aria-label="'+esc(y)+' against '+esc(x)+'" width="100%" height="'+H+'" viewBox="0 0 '+W+' '+H+'"><line x1="'+m+'" y1="'+(H-m)+'" x2="'+(W-m)+'" y2="'+(H-m)+'" stroke="'+mut+'"/><line x1="'+m+'" y1="'+m+'" x2="'+m+'" y2="'+(H-m)+'" stroke="'+mut+'"/>'+
      '<text x="'+(W-m)+'" y="'+(H-8)+'" text-anchor="end" font-size="11" fill="'+mut+'">'+esc(x)+' →</text><text x="'+(m+4)+'" y="'+(m-8)+'" font-size="11" fill="'+mut+'">↑ '+esc(y)+'</text>'+
      pts.map(function(r){var lab=r.Player||r.Team||"";return '<circle cx="'+sx(+r[x]).toFixed(1)+'" cy="'+sy(+r[y]).toFixed(1)+'" r="4" fill="'+acc+'"><title>'+esc(lab+": "+x+" "+r[x]+", "+y+" "+r[y])+'</title></circle>'}).join("")+'</svg>'}}
function show(p){var o=run(p),cols=o.cols.filter(function(c){return o.rows.some(function(r){return r[c]!==""&&r[c]!=null})});
  $("#sum").textContent=p.summary||"Results";
  $("#plan").textContent="Plan: "+p.dataset+(p.filters&&p.filters.length?" where "+p.filters.map(function(f){return f.col+" "+f.op+" "+f.val}).join(" and "):"")+(p.sortBy?", sorted by "+p.sortBy+" "+p.sortDir:"")+" · showing "+o.rows.length+" of "+o.total;
  $("#t").innerHTML="<thead><tr>"+cols.map(function(c){return '<th'+(isNum(o.rows[0]&&o.rows[0][c])?' class="num"':"")+'>'+esc(c)+'</th>'}).join("")+"</tr></thead><tbody>"+
    (o.rows.map(function(r){return "<tr>"+cols.map(function(c){return '<td'+(isNum(r[c])?' class="num"':"")+'>'+esc(r[c])+'</td>'}).join("")+"</tr>"}).join("")||'<tr><td>No rows match.</td></tr>')+"</tbody>";
  $("#res").hidden=false;chart(p,o.rows)}
function ask(q){q=String(q||"").trim();if(!q)return;$("#q").value=q;$("#go").disabled=true;$("#res").hidden=false;$("#sum").textContent="Thinking…";$("#plan").textContent="";$("#t").innerHTML="";$("#chart").innerHTML="";
  ready.then(function(){return fetch(URL0,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({query:q,schemas:schemas()})})}).then(function(r){
    if(r.status===429)throw new Error("Lots of questions right now. Try again in a minute.");return r.json().then(function(d){if(!r.ok||!d.plan)throw new Error(d&&d.error||"The query helper didn't answer. Try again.");return d.plan})})
  .then(show).catch(function(e){$("#sum").textContent=e&&e.message||"Couldn't run that query."}).then(function(){$("#go").disabled=false})}
$("#ex").innerHTML="Try: "+EX.map(function(x,i){return '<button type="button" class="btn" data-i="'+i+'">'+esc(x)+'</button>'}).join(" ");
$("#ex").addEventListener("click",function(e){var b=e.target.closest("[data-i]");if(b)ask(EX[+b.dataset.i])});
$("#qf").addEventListener("submit",function(e){e.preventDefault();ask($("#q").value)});
})();
