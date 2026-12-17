// Pre-tip injury watch (pipeline/injury_watch.py, hourly 4-10pm ET): shown in the ticker only when a game-day flag is active
fetch("data/injury_alerts.json",{cache:"no-cache"}).then(function(r){if(!r.ok)throw 0;return r.json()}).then(function(d){
 var t=new Date(),day=t.getFullYear()+"-"+String(t.getMonth()+1).padStart(2,"0")+"-"+String(t.getDate()).padStart(2,"0");
 var hi=(d.alerts||[]).filter(function(x){return x.level==="high"});if(!d.active||!hi.length||d.date!==day)return;
 var x=hi[0];document.getElementById("injA").textContent=x.matchup+": "+(x.note||(x.new_out||[]).join(", ")+" · line moves "+Math.abs(x.spread_shift)+" pts")+(hi.length>1?" (+"+(hi.length-1)+" more)":"");
 document.getElementById("injAlert").hidden=false}).catch(function(){});
