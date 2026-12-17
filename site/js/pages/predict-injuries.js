// Pre-tip injury watch: news since the picks locked that moves a spread (pipeline/injury_watch.py, hourly 4-10pm ET)
(function(){
  const esc=s=>String(s==null?"":s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  fetch("data/injury_alerts.json",{cache:"no-cache"}).then(r=>{if(!r.ok)throw 0;return r.json()}).then(d=>{
    const t=new Date(),day=`${t.getFullYear()}-${String(t.getMonth()+1).padStart(2,"0")}-${String(t.getDate()).padStart(2,"0")}`;
    const al=(d.alerts||[]);if(d.date!==day||!al.length)return;
    const el=document.getElementById("injAlert");
    el.innerHTML=`<b>Injury watch since the picks locked:</b> `+al.map(x=>`${x.level==="high"?"🚨":"⚠️"} <b>${esc(x.matchup)}</b> ${esc(x.note||((x.new_out||[]).join(", ")+"; line moves "+Math.abs(x.spread_shift)+" pts"))}`).join(" · ");
    el.hidden=false;
  }).catch(()=>{});
})();
