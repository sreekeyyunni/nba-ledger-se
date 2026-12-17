(function(){
const $=s=>document.querySelector(s);
const esc=s=>String(s??"").replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
const m=v=>v==null||isNaN(v)?"–":"$"+v.toFixed(1)+"M";
const sg=v=>(v>=0?"+":"−")+"$"+Math.abs(v).toFixed(1)+"M";
function parseCSV(t){const rows=t.trim().split("\n").map(l=>{l=l.replace(/\r$/,"");const o=[];let c="",q=false;for(const ch of l){if(ch==='"')q=!q;else if(ch===","&&!q){o.push(c);c=""}else c+=ch}o.push(c);return o});const h=rows.shift();return rows.map(r=>Object.fromEntries(h.map((k,i)=>[k,r[i]??""])))}
const TEAM={ATL:["Atlanta Hawks","#C8102E"],BOS:["Boston Celtics","#007A33"],BRK:["Brooklyn Nets","#000000"],CHO:["Charlotte Hornets","#1D1160"],CHI:["Chicago Bulls","#CE1141"],CLE:["Cleveland Cavaliers","#860038"],DAL:["Dallas Mavericks","#00538C"],DEN:["Denver Nuggets","#0E2240"],DET:["Detroit Pistons","#C8102E"],GSW:["Golden State Warriors","#1D428A"],HOU:["Houston Rockets","#CE1141"],IND:["Indiana Pacers","#002D62"],LAC:["LA Clippers","#C8102E"],LAL:["Los Angeles Lakers","#552583"],MEM:["Memphis Grizzlies","#5D76A9"],MIA:["Miami Heat","#98002E"],MIL:["Milwaukee Bucks","#00471B"],MIN:["Minnesota Timberwolves","#0C2340"],NOP:["New Orleans Pelicans","#0C2340"],NYK:["New York Knicks","#006BB6"],OKC:["Oklahoma City Thunder","#007AC1"],ORL:["Orlando Magic","#0077C0"],PHI:["Philadelphia 76ers","#006BB6"],PHO:["Phoenix Suns","#1D1160"],POR:["Portland Trail Blazers","#E03A3E"],SAC:["Sacramento Kings","#5A2D81"],SAS:["San Antonio Spurs","#000000"],TOR:["Toronto Raptors","#CE1141"],UTA:["Utah Jazz","#002B5C"],WAS:["Washington Wizards","#002B5C"]};
const tname=a=>(TEAM[a]||[a])[0];
const badge=(a,s)=>`<img class="badge" src="img/badges/${a}.svg" alt="" width="${s}" height="${s}">`;
const SEAS=["2026-27","2027-28","2028-29"];
const NOTE={"2026-27":"Current season: Spotrac cash payroll.","2027-28":"Projected: options assumed picked up, roster filled to 12.","2028-29":"Heads up: 2028-29 counts only contracts already signed. Future signings, extensions and draft picks will fill much of that space, so teams look like they have more room than they will."};
const TIERC={"under cap":"g","over cap":"","over tax":"w","over 1st apron":"w","over 2nd apron":"b"};
let rows=[],lines=[];
let myTeam="";try{myTeam=localStorage.getItem("myTeam")||""}catch(e){}
const st={s:"2027-28",team:/^[A-Z]{3}$/.test(myTeam)?myTeam:"",sort:"payroll",dir:-1};
const COLS=[["Team","Team",0],["payroll","Payroll",1],["status","Status",0],["space","Cap space",1],["space_with_holds","With holds",1],["to_apron1","To 1st apron",1],["to_apron2","To 2nd apron",1],["tax_bill","Tax bill",1],["dead","Dead $",1],["holds","Holds",1],["firsts","1sts",1],["seconds","2nds",1],["exception","Exception",0]];
function draw(){
  $("#seasons").innerHTML=SEAS.map(s=>`<button data-s="${s}" aria-pressed="${s===st.s}">${s}</button>`).join("");
  $("#seasonNote").textContent=NOTE[st.s];$("#seasonNote").className=st.s==="2028-29"?"sub warnnote":"sub";
  $("#thead").innerHTML="<tr>"+COLS.map(([k,l,n])=>`<th class="${n?"num":""}" data-k="${k}">${l}${st.sort===k?(st.dir<0?" ▼":" ▲"):""}</th>`).join("")+"</tr>";
  const d=rows.filter(r=>r.season===st.s).sort((a,b)=>{const x=a[st.sort],y=b[st.sort];return (typeof x==="string"?x.localeCompare(y):x-y)*st.dir});
  const cell=(r,k)=>{const v=r[k];
    if(k==="Team")return `<td>${badge(r.Team,18)} ${esc(tname(r.Team))}</td>`;
    if(k==="status")return `<td><span class="chip ${TIERC[v]||""}">${esc(v)}</span></td>`;
    if(k==="exception")return `<td>${esc(v)}</td>`;
    if(k==="firsts"||k==="seconds")return `<td class="num">${v}</td>`;
    if(["space","space_with_holds","to_apron1","to_apron2"].includes(k))return `<td class="num ${v>=0?"pos":"neg"}">${sg(v)}</td>`;
    if(k==="tax_bill"||k==="dead"||k==="holds")return `<td class="num">${v>0.05?m(v):"–"}</td>`;
    return `<td class="num">${m(v)}</td>`};
  $("#tbody").innerHTML=d.map(r=>`<tr class="row${r.Team===st.team?" mine":""}" data-t="${r.Team}" tabindex="0">`+COLS.map(([k])=>cell(r,k)).join("")+"</tr>").join("");
  drawDetail();
}
function drawDetail(){
  const p=$("#detail");
  if(!st.team){p.innerHTML='<p class="notice">Pick a team in the table to see its full sheet.</p>';return}
  const opts=Object.keys(TEAM).sort((a,b)=>tname(a).localeCompare(tname(b))).map(t=>`<option value="${t}"${t===st.team?" selected":""}>${esc(tname(t))}</option>`).join("");
  const cols=SEAS.map(s=>{
    const r=rows.find(x=>x.Team===st.team&&x.season===s);
    const L=lines.filter(x=>x.Team===st.team&&x.season===s).sort((a,b)=>+b.amt_m-+a.amt_m);
    const pct=Math.min(100,r.payroll/r.apron2*100);
    const item=x=>`<div class="line"><span>${esc(x.item)} <span class="chip ${x.kind==="Cap hold"?"w":x.kind==="Dead money"?"b":""}">${esc(x.kind)}</span></span><span>${m(+x.amt_m)}</span></div>`;
    return `<div class="panel" style="gap:8px"><div><h3>${s}</h3><p class="sub"><span class="chip ${TIERC[r.status]||""}">${esc(r.status)}</span> ${esc(r.exception)}</p></div>
    <div class="gauge" title="Payroll as share of second apron"><i style="width:${pct}%"></i></div>
    <dl class="kv"><dt>Guaranteed</dt><dd>${m(r.guaranteed)}</dd><dt>Options</dt><dd>${m(r.options)}</dd><dt>Dead money</dt><dd>${m(r.dead)}</dd><dt>First-round picks</dt><dd>${m(r.picks)}</dd><dt>Roster fill</dt><dd>${m(r.roster_fill)}</dd>
    <dt class="tot">Payroll</dt><dd class="tot">${m(r.payroll)}</dd><dt>Cap / tax / 2nd apron</dt><dd>${r.cap.toFixed(0)} / ${r.tax_line.toFixed(0)} / ${r.apron2.toFixed(0)}</dd>
    <dt>Cap space</dt><dd class="${r.space>=0?"pos":"neg"}">${sg(r.space)}</dd><dt>Cap holds</dt><dd>${m(r.holds)}</dd><dt>Space with holds</dt><dd class="${r.space_with_holds>=0?"pos":"neg"}">${sg(r.space_with_holds)}</dd>
    <dt>Tax bill</dt><dd>${r.tax_bill>0?m(r.tax_bill):"none"}</dd><dt>Picks (1st / 2nd, ${2027+SEAS.indexOf(s)} draft)</dt><dd>${r.firsts} / ${r.seconds}</dd></dl>
    <details><summary class="sub" style="cursor:pointer">${L.length} line items</summary>${L.map(item).join("")||'<p class="sub">None</p>'}</details></div>`}).join("");
  // One season by player: pick a year, see who is paid what that year (salary first, then picks, dead money and holds)
  const TAG={"Guaranteed":["Guaranteed",""],"Team option":["Team option",""],"Player option":["Player option",""],"Cap hold":["Cap hold","w"],"Dead money":["Dead money","b"],"Draft pick":["Draft pick",""]};
  const ORDER=["Guaranteed","Player option","Team option","Draft pick","Dead money","Cap hold"];
  const R=rows.find(x=>x.Team===st.team&&x.season===st.s);
  const yl=lines.filter(x=>x.Team===st.team&&x.season===st.s).sort((a,b)=>(a.kind==="Cap hold")-(b.kind==="Cap hold")||+b.amt_m-+a.amt_m);
  const later=n=>SEAS.slice(SEAS.indexOf(st.s)+1).filter(s=>lines.some(x=>x.Team===st.team&&x.season===s&&x.item===n&&x.kind!=="Cap hold")).length;
  const onBooks=yl.filter(x=>x.kind!=="Cap hold").reduce((a,x)=>a+ +x.amt_m,0);
  const yrow=x=>{const t=TAG[x.kind]||[x.kind,""],hold=x.kind==="Cap hold",n=later(x.item);
    return`<tr${hold?' style="color:var(--muted)"':""}><td>${esc(x.item)}</td><td><span class="chip ${t[1]}">${esc(t[0])}</span></td><td class="num">${m(+x.amt_m)}</td><td class="num">${(+x.amt_m/R.cap*100).toFixed(1)}%</td><td class="num">${hold||x.kind==="Dead money"||x.kind==="Draft pick"?"–":n?`+${n} yr${n>1?"s":""}`:"expiring"}</td></tr>`};
  const table=`<div class="bar"><h3 style="font-size:18px">Who gets paid in</h3><div class="seg" role="group" aria-label="Season for player view">${SEAS.map(s=>`<button data-s="${s}" aria-pressed="${s===st.s}">${s}</button>`).join("")}</div></div>
  <div class="tablewrap"><table><thead><tr><th>Player</th><th>Type</th><th class="num">${st.s}</th><th class="num">% of cap</th><th class="num">Left after</th></tr></thead><tbody>${yl.map(yrow).join("")||'<tr><td colspan="5" class="sub">Nothing on the books.</td></tr>'}
  <tr><td colspan="2"><b>On the books</b> <span class="sub">(salary, picks, dead money)</span></td><td class="num"><b>${m(onBooks)}</b></td><td class="num">${(onBooks/R.cap*100).toFixed(0)}%</td><td></td></tr>
  ${R.roster_fill>0.05?`<tr><td colspan="2">Roster fill to 12 players</td><td class="num">${m(R.roster_fill)}</td><td></td><td></td></tr>`:""}
  <tr><td colspan="2"><b>Payroll</b> <span class="chip ${TIERC[R.status]||""}">${esc(R.status)}</span></td><td class="num"><b>${m(R.payroll)}</b></td><td class="num">${(R.payroll/R.cap*100).toFixed(0)}%</td><td></td></tr></tbody></table></div>
  <p class="sub">Options are counted as picked up. Cap holds (grey) are placeholders for the team's own free agents, not salary: they count against cap space until renounced and aren't in the payroll. ${NOTE[st.s]}</p>`;
  p.innerHTML=`<div class="bar"><h3>${badge(st.team,28)} ${esc(tname(st.team))}</h3><select id="tsel" aria-label="Team">${opts}</select></div>${table}<div class="cols3">${cols}</div>`;
}
document.addEventListener("click",e=>{
  const b=e.target.closest("[data-s]");if(b){st.s=b.dataset.s;draw();return}
  const h=e.target.closest("th[data-k]");if(h){const k=h.dataset.k;st.dir=st.sort===k?-st.dir:(k==="Team"||k==="status"?1:-1);st.sort=k;draw();return}
  const t=e.target.closest("tr[data-t]");if(t){st.team=t.dataset.t;draw();$("#detail").scrollIntoView({behavior:"smooth",block:"nearest"})}});
document.addEventListener("keydown",e=>{if(e.key==="Enter"){const t=e.target.closest&&e.target.closest("tr[data-t]");if(t){st.team=t.dataset.t;draw()}}});
document.addEventListener("change",e=>{if(e.target.id==="tsel"){st.team=e.target.value;draw()}});
Promise.all(["data/cap_sheet.csv","data/cap_sheet_lines.csv"].map(f=>fetch(f).then(r=>{if(!r.ok)throw 0;return r.text()}))).then(([a,b])=>{
  rows=parseCSV(a).map(r=>{for(const k in r)if(k!=="Team"&&k!=="season"&&k!=="status"&&k!=="exception")r[k]=+r[k];return r});
  lines=parseCSV(b);const h=(location.hash||"").slice(1).toUpperCase();if(TEAM[h])st.team=h;draw();
}).catch(()=>{$("#tbody").innerHTML='<tr><td>The data files did not load. Reload the page to try again.</td></tr>'});
})();
