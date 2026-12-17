// Model accountability: data/model_audit.json from pipeline/clv_audit.py (nightly); hidden until it exists
(function(){
  const esc=s=>String(s==null?"":s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  fetch("data/model_audit.json",{cache:"no-cache"}).then(r=>{if(!r.ok)throw 0;return r.json()}).then(d=>{
    const W=d.windows||{},cols=[["season","Season"],["last_14_days","Last 14 days"]].filter(c=>W[c[0]]&&W[c[0]].games);if(!cols.length)return;
    const f=(v,k)=>v==null?"–":k==="pct"?Math.round(v*100)+"%":String(v);
    const rowsA=[["Games","games"],["Picks record","record"],["Brier, us",w=>f(w.brier_model)],["Brier, closing line",w=>w.brier_market==null?"–":`${w.brier_market} (us ${w.brier_model_same_games} on the same ${w.brier_market_games})`],
      ["Against the closing spread",w=>w.ats?`${w.ats.w}-${w.ats.l}${w.ats.p?"-"+w.ats.p:""}`:"–"],
      ["Closing line value",w=>w.clv&&w.clv.n?`${w.clv.avg_pts>0?"+":""}${w.clv.avg_pts} pts a pick, beat the close ${f(w.clv.beat_close_share,"pct")} (${w.clv.n} picks)`:"Not enough pregame lines yet"]];
    const cell=(w,g)=>typeof g==="function"?g(w):f(w[g]);
    document.getElementById("auditT").innerHTML=`<thead><tr><th></th>${cols.map(c=>`<th>${c[1]}</th>`).join("")}</tr></thead><tbody>`+
      rowsA.map(([l,g])=>`<tr><td>${esc(l)}</td>${cols.map(c=>`<td>${esc(cell(W[c[0]],g))}</td>`).join("")}</tr>`).join("")+"</tbody>";
    const dx=(d.diagnosis||[]).filter(Boolean);
    document.getElementById("auditDx").innerHTML=dx.map(x=>`<li class="sub">${esc(x)}</li>`).join("");
    if(dx.length)document.getElementById("auditDx").insertAdjacentHTML("beforebegin",`<p class="sub"><b>Calibration &amp; bias diagnosis</b> (AI-written from the numbers above)</p>`);
    document.getElementById("auditCard").hidden=false;
  }).catch(()=>{});
})();
