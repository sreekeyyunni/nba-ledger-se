// Model edge explainer: written by pipeline/edge_notes.py (Gemini) on each data run; hidden until it exists
(function(){
  const esc=s=>String(s==null?"":s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  fetch("data/edge_notes.json",{cache:"no-cache"}).then(r=>{if(!r.ok)throw 0;return r.json()}).then(d=>{
    const g=(d.games||[]).filter(x=>x&&x.matchup);if(!g.length)return;
    const pct=v=>typeof v==="number"?Math.round(v*100)+"%":"–";
    document.getElementById("edges").innerHTML=g.map(x=>{const e=+x.model_edge||0,side=e>=0?x.home:x.away;
      return `<div class="edge"><b>${esc(x.matchup)}${x.time_et?` <span class="num">${esc(x.time_et)}</span>`:""}</b>
      <span class="num">${esc(x.home)} to win: us ${pct(x.model_prob)}, Vegas ${pct(x.market_prob)}<br><span class="e ${e>=0?"up":"dn"}">We're ${Math.abs(e).toFixed(1)} pts higher on ${esc(side)}</span></span>
      <p>${esc(x.why_model_disagrees||"")}</p></div>`}).join("");
    const t=d.updated_at?new Date(d.updated_at):null;
    document.getElementById("edgeSub").insertAdjacentText("beforeend",` Games on ${d.date?new Date(d.date+"T12:00:00").toLocaleDateString("en-US",{weekday:"short",month:"short",day:"numeric"}):"the next slate"}.${t&&!isNaN(t)?" AI notes written "+t.toLocaleString("en-US",{month:"short",day:"numeric",hour:"numeric",minute:"2-digit"})+"; not betting advice.":""}`);
    document.getElementById("edgeCard").hidden=false;
  }).catch(()=>{});
})();
