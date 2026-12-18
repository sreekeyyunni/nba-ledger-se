// Be the GM season game: the engine (no DOM). Ported unchanged from the old gm.js so a run plays out the same.
// State lives in S (exported live binding); the components in gm-season.js read it and call these functions.
// Reads nothing itself: gm-season.js loads the CSVs and calls loadLeague().
const esc=s=>String(s).replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
const N=v=>v===""||v==null||isNaN(+v)?null:+v;
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const money=v=>"$"+Math.abs(v).toFixed(1)+"M";
const sgn=v=>(v>=0?"+":"−")+"$"+Math.abs(v).toFixed(1)+"M";
const cls=v=>v>=0?"pos":"neg";


// ---- League constants (2026-27, official) ----
const CAP=164.961,TAX=200.428,APRON1=209.015,APRON2=221.686,MINSAL=2.3;
const SEASON_MIN=19680,K=0.85,CHUNKS=24;
const TEAM={ATL:["Atlanta Hawks","#C8102E","E"],BOS:["Boston Celtics","#007A33","E"],BRK:["Brooklyn Nets","#555555","E"],CHO:["Charlotte Hornets","#00788C","E"],CHI:["Chicago Bulls","#CE1141","E"],CLE:["Cleveland Cavaliers","#860038","E"],DAL:["Dallas Mavericks","#00538C","W"],DEN:["Denver Nuggets","#0E2240","W"],DET:["Detroit Pistons","#C8102E","E"],GSW:["Golden State Warriors","#1D428A","W"],HOU:["Houston Rockets","#CE1141","W"],IND:["Indiana Pacers","#002D62","E"],LAC:["LA Clippers","#C8102E","W"],LAL:["Los Angeles Lakers","#552583","W"],MEM:["Memphis Grizzlies","#5D76A9","W"],MIA:["Miami Heat","#98002E","E"],MIL:["Milwaukee Bucks","#00471B","E"],MIN:["Minnesota Timberwolves","#236192","W"],NOP:["New Orleans Pelicans","#0C2340","W"],NYK:["New York Knicks","#006BB6","E"],OKC:["Oklahoma City Thunder","#007AC1","W"],ORL:["Orlando Magic","#0077C0","E"],PHI:["Philadelphia 76ers","#006BB6","E"],PHO:["Phoenix Suns","#E56020","W"],POR:["Portland Trail Blazers","#E03A3E","W"],SAC:["Sacramento Kings","#5A2D81","W"],SAS:["San Antonio Spurs","#8A8D8F","W"],TOR:["Toronto Raptors","#CE1141","E"],UTA:["Utah Jazz","#002B5C","W"],WAS:["Washington Wizards","#E31837","E"]};
const ABBRS=Object.keys(TEAM);
const tname=a=>TEAM[a][0];
const nick=a=>{const n=TEAM[a][0].split(" ");return n[n.length-1]==="Blazers"?"Trail Blazers":n[n.length-1]};
const badge=(a,s)=>`<img class="badge" src="img/badges/${a}.svg" alt="" width="${s}" height="${s}" style="width:${s}px;height:${s}px">`;
const MONTHS=["Oct","Nov","Dec","Jan","Feb","Mar","Apr"];
const MANDATES={
  contend:{label:"Contend",posture:"win",goal:"Win at least one playoff series.",w:{R:.65,A:.15,M:.2},blurb:"Win now. Wins and playoff runs count most; the owner will live with a tax bill."},
  retool:{label:"Retool",posture:"mid",goal:"Make the playoffs (play-in counts if you win it).",w:{R:.4,A:.4,M:.2},blurb:"Compete this year without mortgaging the future. Wins and assets count the same."},
  rebuild:{label:"Rebuild",posture:"rebuild",goal:"Add at least $40M of asset value.",w:{R:.1,A:.7,M:.2},blurb:"Collect young players, good contracts and picks. Losing helps your own pick."},
  cut:{label:"Cut costs",posture:"cut",goal:"Finish under the luxury tax line.",w:{R:.2,A:.2,M:.6},blurb:"The owner wants the bill down. Payroll and tax count most."}
};

// ---- Seeded RNG (state kept in S so a reload resumes the same season) ----
function rnd(){let t=(S.rng=(S.rng+0x6D2B79F5)|0);t=Math.imul(t^t>>>15,t|1);t^=t+Math.imul(t^t>>>7,t|61);return((t^t>>>14)>>>0)/4294967296}
function gauss(){let u=0,v=0;while(!u)u=rnd();while(!v)v=rnd();return Math.sqrt(-2*Math.log(u))*Math.cos(2*Math.PI*v)}
const pickOne=a=>a[Math.floor(rnd()*a.length)];

// ---- Data ----
let P=[];let BASE={};let MEAN=0;
function buildPlayers(tv,cv){
  const m=new Map(cv.map(r=>[r.Player+"|"+r.Team,r]));
  return tv.map((r,i)=>{const c=m.get(r.Player+"|"+r.Team)||{};const small=(r.flag||"").includes("small"),rookie=r.rookie_scale==="True";
    let ws=N(c["WS/48"]);const w27=N(c["WS/48_26-27"]);
    if(ws==null||small){const prior=rookie?0.06:0.10;ws=prior*0.6+(w27==null?prior:clamp(w27,-0.1,0.3))*0.4}
    return{id:i,name:r.Player,team:r.Team,age:N(r.Age)||26,yrs:N(r.years_left)||1,sal:N(r.salary_2026_27_m)||0,tot:N(r.total_salary_m)||0,tv:N(r.trade_value_m)||0,y1:N(r.sv_y1)||0,rookie,small,r:clamp(ws,-0.05,0.26),mp:clamp(N(c.proj_MP)||1500,300,2900),out:N(c.games_out)||0,injnote:c.injury_note||""}});
}

// ---- Game state ----
let S=null;
function newState(team){
  const pay={};ABBRS.forEach(a=>pay[a]=BASE[a]);
  const picks=[];ABBRS.forEach(a=>{picks.push({id:a+"27",orig:a,yr:2027,owner:a});picks.push({id:a+"28",orig:a,yr:2028,owner:a})});
  return{v:1,phase:"mandate",me:team,mandate:null,step:0,rng:(Date.now()^Math.floor(Math.random()*1e9))|0,
    trades:[],extras:[],mods:{},inj:P.filter(p=>p.out>0).map(p=>({id:p.id,from:0,to:Math.min(1,p.out/82),real:true})),pay,picks,log:[],ev:null,res:null,start:null,deadlineDeals:0,draft:null,final:null,saved:false};
}
const EXTRA0=10000;
const pl=id=>id>=EXTRA0?S.extras[id-EXTRA0]:P[id];
function ownerAt(id,t){if(id>=EXTRA0){const x=pl(id);return t>=x.from?x.team:null}let o=P[id].team;for(const tr of S.trades)if(tr.t<=t)for(const mv of tr.moves)if(mv.id===id)o=mv.to;return o}
function rosterAt(team,t){const ids=[];for(const p of P)if(ownerAt(p.id,t)===team)ids.push(p.id);S.extras.forEach((x,i)=>{if(x.team===team&&t>=x.from)ids.push(EXTRA0+i)});return ids}
const rosterNow=team=>rosterAt(team,now()+1e-6);
function now(){return EVENTS[Math.min(S.step,EVENTS.length-1)].t}
function hurtAt(id,t){return S.inj.some(j=>j.id===id&&t>=j.from&&t<j.to)}
function rEff(id,t){const p=pl(id),m=S.mods[id];let r=p.r;if(m&&m.rAdj&&t>=m.rFrom)r+=m.rAdj;return r}
function mpEff(id,t){const p=pl(id),m=S.mods[id];let mp=p.mp;if(m&&m.mpMul&&t>=m.mpFrom&&t<(m.mpTo??2))mp*=m.mpMul;return mp}
function teamWS(team,t,opt){
  const ids=rosterAt(team,t).filter(id=>!hurtAt(id,t));
  const ps=ids.map(id=>({r:opt&&opt.base?pl(id).r:rEff(id,t),mp:Math.min(opt&&opt.base?pl(id).mp:mpEff(id,t),2900)})).sort((a,b)=>b.r-a.r);
  let left=SEASON_MIN,ws=0;for(const p of ps){const m=Math.min(p.mp,left);ws+=p.r*m/48;left-=m;if(left<=0)break}
  if(left>0)ws+=0.04*left/48;return ws;
}
const winsFromWS=ws=>clamp(41+(ws-MEAN)*K,9,72);
function expWins(team){let s=0;for(let c=0;c<CHUNKS;c++)s+=winsFromWS(teamWS(team,(c+.5)/CHUNKS));return s/CHUNKS}
function allExp(){const o={};ABBRS.forEach(a=>o[a]=expWins(a));return o}
function seedOf(team,exp){const conf=TEAM[team][2];const list=ABBRS.filter(a=>TEAM[a][2]===conf).sort((a,b)=>exp[b]-exp[a]);return list.indexOf(team)+1}
function slotOf(team,w){return ABBRS.slice().sort((a,b)=>w[a]-w[b]).indexOf(team)+1}
const slotValue=s=>3+40*Math.exp(-(s-1)/7);
function pickVal(pk,exp){const s=slotOf(pk.orig,exp);return pk.yr===2027?slotValue(s):0.8*slotValue((s+15.5)/2)}
function pickLabel(pk){return `${pk.yr} ${nick(pk.orig)} 1st`}
function tvEff(id){const p=pl(id),m=S.mods[id];return p.tv+((m&&m.tvAdj)||0)}
function assets(team,exp){exp=exp||allExp();let a=0;for(const id of rosterNow(team))a+=tvEff(id);for(const pk of S.picks)if(pk.owner===team)a+=pickVal(pk,exp);return a}
const taxBill=pay=>CBA.taxBill(pay-TAX,5.7);
const spend=team=>S.pay[team]+taxBill(S.pay[team]);
function status(pay){return pay>APRON2?"Over 2nd apron":pay>APRON1?"Over 1st apron":pay>TAX?"Over tax":pay>CAP?"Over cap":"Under cap"}

// ---- CBA salary matching (2023 CBA Art. VII 6(j), 2(e)) from the shared cba.js, on this run's payrolls ----
const LINES={cap:CAP,tax:TAX,apron1:APRON1,apron2:APRON2};
function rule(team,outs,I){return CBA.match(LINES,S.pay[team],outs.map(id=>pl(id).sal),I)}

// ---- How a front office values a trade ----
function posture(team,exp){if(team===S.me)return MANDATES[S.mandate].posture;const w=exp[team];return w>=47?"win":w<=34?"rebuild":"mid"}
// Play-style fit from fit.js, on the rosters as they stand in this run; cached until the next move.
const FITC={};
function fitG(team,outs,ins){const F=window.StyleFit;if(!F||!F.has||!F.teams().length)return null;const k=team+"|"+outs.join()+"|"+ins.join()+"|"+S.log.length+"|"+now().toFixed(3);
  return FITC[k]||(FITC[k]=F.trade(team,outs.map(id=>pl(id).name),ins.map(id=>pl(id).name),{roster:rosterNow(team).map(id=>pl(id).name)}))}
const FITW={win:1.5,mid:1.0,rebuild:0.4,cut:0.4};
const wsc=id=>rEff(id,now())*Math.min(mpEff(id,now()),2600)/48;
function value(team,post,ins,outs,pIn,pOut,exp){
  const dTV=ins.reduce((s,id)=>s+tvEff(id),0)-outs.reduce((s,id)=>s+tvEff(id),0);
  const dP=pIn.reduce((s,pk)=>s+pickVal(pk,exp),0)-pOut.reduce((s,pk)=>s+pickVal(pk,exp),0);
  const dWS=ins.reduce((s,id)=>s+wsc(id),0)-outs.reduce((s,id)=>s+wsc(id),0);
  const dSal=ins.reduce((s,id)=>s+pl(id).sal,0)-outs.reduce((s,id)=>s+pl(id).sal,0);
  const taxed=S.pay[team]+dSal>TAX;const old=ins.filter(id=>pl(id).age>=31).length;
  const f=fitG(team,outs,ins),fv=f?(FITW[post]||1)*f.score:0;
  switch(post){
    case"win":return 0.35*dTV+0.8*dP+6*dWS-(taxed?1.5:0.4)*dSal+fv;
    case"rebuild":return 0.9*dTV+0.9*dP+0.8*dWS-0.3*dSal-2*old+fv;
    case"cut":return 0.4*dTV+0.6*dP+1*dWS-1.3*dSal+fv;
    default:return 0.6*dTV+0.8*dP+3*dWS-(taxed?1.0:0.3)*dSal+fv;
  }
}
// A deal: {a:team, b:team, aOut:[ids], bOut:[ids], aPk:[pick ids], bPk:[pick ids]}
const pk=id=>S.picks.find(p=>p.id===id);
function judge(d,exp){
  exp=exp||allExp();
  const ra=rule(d.a,d.aOut,d.bOut.reduce((s,id)=>s+pl(id).sal,0)),rb=rule(d.b,d.bOut,d.aOut.reduce((s,id)=>s+pl(id).sal,0));
  const va=value(d.a,posture(d.a,exp),d.bOut,d.aOut,d.bPk.map(pk),d.aPk.map(pk),exp);
  const vb=value(d.b,posture(d.b,exp),d.aOut,d.bOut,d.aPk.map(pk),d.bPk.map(pk),exp);
  return{ra,rb,legal:ra.ok&&rb.ok,va,vb,accept:vb>=2,fa:fitG(d.a,d.aOut,d.bOut)};
}
function combos(ids,k){const out=[];for(let i=0;i<ids.length;i++){out.push([ids[i]]);if(k>1)for(let j=i+1;j<ids.length;j++)out.push([ids[i],ids[j]])}return out}
function findOffer(partner,exp,opt){
  opt=opt||{};const me=S.me;
  const mine=rosterNow(me).filter(id=>!hurtAt(id,now()+1e-6)&&id<EXTRA0).sort((a,b)=>pl(b).sal-pl(a).sal).slice(0,10);
  const theirs=rosterNow(partner).filter(id=>!hurtAt(id,now()+1e-6)&&id<EXTRA0).sort((a,b)=>pl(b).sal-pl(a).sal).slice(0,10);
  const myPk=[[]].concat(S.picks.filter(p=>p.owner===me).map(p=>[p.id])),thPk=[[]].concat(S.picks.filter(p=>p.owner===partner&&p.yr===2028).map(p=>[p.id]));
  let best=null;
  for(const a of combos(mine,2)){if(opt.mustSend&&!a.includes(opt.mustSend))continue;
    for(const b of combos(theirs,2))for(const ap of myPk)for(const bp of thPk){
      const d={a:me,b:partner,aOut:a,bOut:b,aPk:ap,bPk:bp};
      const sa=a.reduce((s,id)=>s+pl(id).sal,0),sb=b.reduce((s,id)=>s+pl(id).sal,0);
      if(opt.dump&&sb>=sa-3)continue;
      if(!rule(me,a,sb).ok||!rule(partner,b,sa).ok)continue;
      const j=judge(d,exp);if(!j.accept)continue;
      const score=opt.dump?(sa-sb)*1.0+0.3*j.va:j.va-0.2*(ap.length+bp.length)-0.05*j.vb;
      if(!best||score>best.score)best={d,j,score};
    }}
  return best;
}
function applyDeal(d,label){
  const t=now();const moves=[];d.aOut.forEach(id=>moves.push({id,to:d.b}));d.bOut.forEach(id=>moves.push({id,to:d.a}));
  if(moves.length)S.trades.push({t,moves});
  d.aPk.forEach(id=>pk(id).owner=d.b);d.bPk.forEach(id=>pk(id).owner=d.a);
  const sa=d.aOut.reduce((s,id)=>s+pl(id).sal,0),sb=d.bOut.reduce((s,id)=>s+pl(id).sal,0);
  S.pay[d.a]+=sb-sa;S.pay[d.b]+=sa-sb;
}
function dealSide(ids,pks){return ids.map(id=>pl(id).name).concat(pks.map(id=>pickLabel(pk(id))))}
function dealText(d){const a=dealSide(d.aOut,d.aPk),b=dealSide(d.bOut,d.bPk);return `Sent ${list(a)} to ${nick(d.b)} for ${list(b)||"nothing"}.`}
const list=a=>a.length<=1?(a[0]||""):a.slice(0,-1).join(", ")+" and "+a[a.length-1];

// ---- Scenario events ----
const EVENTS=[
  {key:"mandate",t:0,m:0},
  {key:"kid",t:0.12,m:1},
  {key:"injury",t:0.28,m:2},
  {key:"call",t:0.45,m:3},
  {key:"deadline",t:0.6,m:4},
  {key:"stretch",t:0.8,m:5},
  {key:"end",t:1,m:6}
];
function snapshot(){const exp=allExp();return{w:exp[S.me],a:assets(S.me,exp),pay:S.pay[S.me],tax:taxBill(S.pay[S.me]),seed:seedOf(S.me,exp)}}

function buildEvent(){
  const k=EVENTS[S.step].key,me=S.me,t=EVENTS[S.step].t,exp=allExp();
  const ros=rosterNow(me).filter(id=>id<EXTRA0);
  if(k==="kid"){
    const kids=ros.filter(id=>pl(id).rookie||pl(id).age<=22).sort((a,b)=>pl(a).age-pl(b).age||pl(b).mp-pl(a).mp);
    const kid=kids[0]??ros.slice().sort((a,b)=>pl(a).age-pl(b).age)[0];
    const vets=ros.filter(id=>id!==kid&&pl(id).age>=27).sort((a,b)=>pl(b).age*pl(b).mp-pl(a).age*pl(a).mp);
    const vet=vets[0]??ros.filter(id=>id!==kid).sort((a,b)=>pl(b).mp-pl(a).mp)[0];
    const K=pl(kid),V=pl(vet);
    return{title:"Start the kid?",kid,vet,story:`Two weeks in, the coaches want an answer. <b>${esc(K.name)}</b> (${K.age}) is getting ${Math.round(K.mp/82)} minutes a night. <b>${esc(V.name)}</b> (${V.age}) is the safer play. Young players grow with real minutes, but the vet wins more games right now.`,
      opts:[{id:"kid",label:`Start ${esc(K.name)}`,desc:`More minutes for the ${K.age}-year-old, fewer for ${esc(V.name)}. Costs a few wins now; he may break out and gain trade value.`},
            {id:"vet",label:`Ride ${esc(V.name)}`,desc:"Keep the rotation as it is and bank the wins."}]};
  }
  if(k==="injury"){
    // December brings one of three situations, so not every run is an injury
    const roll=rnd();
    const young=ros.filter(id=>pl(id).age<=25&&pl(id).yrs<=2&&pl(id).r>=0.09&&!hurtAt(id,t)).sort((a,b)=>tvEff(b)-tvEff(a))[0];
    const vet=ros.filter(id=>pl(id).age>=29&&!hurtAt(id,t)).sort((a,b)=>mpEff(b,t)-mpEff(a,t))[0];
    if(roll<0.35&&young!=null){const p=pl(young);
      return{kind:"extend",title:`Extend ${p.name}?`,who:young,story:`<b>${esc(p.name)}</b> (${p.age}) is ${p.yrs<=1?"in the last year of his deal":"a year from free agency"} and playing well. His agent says he'd sign an extension now at a fair number. Wait, and a big season could make him a lot more expensive.`,
        opts:[{id:"extend",label:"Extend him now",desc:"Lock in a fair price. His trade value goes up because teams know his cost."},
              {id:"wait",label:"Wait until summer",desc:"Keep flexibility. If he breaks out you win more now but pay more later; if not, you saved a bad deal."}]}}
    if(roll<0.7&&vet!=null){const p=pl(vet);
      return{kind:"role",title:`${p.name} wants a bigger role`,who:vet,story:`<b>${esc(p.name)}</b> (${p.age}) told reporters he expected more touches. The coaches like the current rotation. It's December, and the locker room is watching how you handle it.`,
        opts:[{id:"role",label:"Give him more shots",desc:"Keeps him happy. A bit more of his minutes, a bit less efficiency."},
              {id:"hold",label:"Back the coaches",desc:"The rotation stays. Most vets get over it; some sulk for a while."}]}}
    const top=ros.filter(id=>!hurtAt(id,t)).sort((a,b)=>rEff(b,t)*mpEff(b,t)-rEff(a,t)*mpEff(a,t)).slice(0,3);
    const who=top[Math.floor(rnd()*top.length)],weeks=2+Math.floor(rnd()*7),p=pl(who);
    return{kind:"injury",title:`${p.name} is hurt`,who,weeks,story:`Bad news from the training room. <b>${esc(p.name)}</b> has ${pickOne(["a sprained ankle","a strained hamstring","a bone bruise in his knee","a sprained wrist","a calf strain"])} and the doctors say <b>${weeks} weeks</b>. He's one of your three most productive players. How do you handle it?`,
      opts:[{id:"safe",label:"Let him heal fully",desc:`He misses all ${weeks} weeks. No added risk.`},
            {id:"rush",label:"Fast-track his return",desc:`Back in about ${Math.ceil(weeks/2)} weeks, but there's a 30% chance of a setback that costs him most of the season and some trade value.`},
            {id:"sign",label:"Heal fully and sign a vet stopgap",desc:`Add a veteran on a minimum deal (${money(MINSAL)}, prorated) to soak up his minutes. Adds payroll${S.pay[me]>TAX?" and tax":""}.`}]};
  }
  if(k==="call"){
    const want=MANDATES[S.mandate].posture==="rebuild"||MANDATES[S.mandate].posture==="cut"?"win":"rebuild";
    let partners=ABBRS.filter(a=>a!==me&&posture(a,exp)===want);if(partners.length<3)partners=ABBRS.filter(a=>a!==me);
    partners=partners.sort(()=>rnd()-.5);let o=null,partner=null;
    for(const p of partners.slice(0,6)){o=findOffer(p,exp);if(o){partner=p;break}}
    if(!o)return{title:"A quiet January",none:true,story:"Your phone stays quiet. No one has a deal that works for both sides under the salary rules.",opts:[{id:"ok",label:"Keep going",desc:"On to the trade deadline."}]};
    const d=o.d,canAsk=S.picks.some(x=>x.owner===partner&&!d.bPk.includes(x.id));
    return{title:`${tname(partner)} on line one`,deal:d,partner,story:`The ${tname(partner)} want to make a move and have a deal ready. ${posture(partner,exp)==="win"?"They're chasing a title this year.":"They're thinking about the long run."} Take it, push for more, or hang up.`,
      opts:[{id:"accept",label:"Accept the trade",desc:"Make the deal as offered."}].concat(canAsk?[{id:"ask",label:"Ask them to add a first-round pick",desc:"They might say yes. They might also walk away."}]:[]).concat([{id:"no",label:"Hang up",desc:"Keep your roster as it is."}])};
  }
  if(k==="deadline")return{title:"Trade deadline day",story:"Phones are ringing. Build a trade with any team, ask the market for offers, or stand pat. You can make up to two deals today.",deadline:true,opts:[]};
  if(k==="stretch"){
    const pay=S.pay[me],sd=seedOf(me,exp),slot=slotOf(me,exp);
    if(pay>TAX&&S.mandate!=="contend"){
      const o=findOffer(ABBRS.filter(a=>a!==me).sort((a,b)=>S.pay[a]-S.pay[b])[0],exp,{dump:true})||(()=>{let b=null;for(const a of ABBRS.filter(x=>x!==me).sort((x,y)=>S.pay[x]-S.pay[y]).slice(0,8)){const o=findOffer(a,exp,{dump:true});if(o&&(!b||o.score>b.score))b=o}return b})();
      return{title:"The owner saw the tax bill",deal:o?o.d:null,story:`You're ${money(pay-TAX)} over the tax line, which means a projected tax bill of <b>${money(taxBill(pay))}</b> on top of payroll. The owner wants options.${o?` The best salary dump on the market goes to ${tname(o.d.b)}.`:" Nobody will take salary right now."}`,
        opts:(o?[{id:"dump",label:"Dump the salary",desc:"Make the trade below and lower the bill."}]:[]).concat([{id:"pay",label:"Pay the tax",desc:"Keep the team together."}])};
    }
    if(slot<=8){
      const vets=rosterNow(me).filter(id=>pl(id).age>=28);
      return{title:"Shut it down?",vets,story:`You're on pace for the <b>#${slot}</b> worst record, which means a top pick. The vets are banged up, and resting them would make that pick even better. Your fans would notice.`,
        opts:[{id:"tank",label:"Rest the veterans",desc:`${vets.length} players aged 28 or older play far fewer minutes for the last month. Fewer wins, better draft position.`},{id:"compete",label:"Play to win",desc:"Finish strong and build good habits."}]};
    }
    return{title:"The buyout market",story:`You're the projected <b>${sd}${ord(sd)} seed</b> in the ${TEAM[me][2]==="E"?"East":"West"}. A veteran guard just got bought out and wants to join a playoff team. Or you could give his minutes to your young players.`,
      opts:[{id:"buyout",label:"Sign the veteran",desc:`A rotation-level vet on a prorated minimum. More wins down the stretch.${pay>TAX?" Adds tax.":""}`},{id:"youth",label:"Play the young guys",desc:"Your youngest players get the minutes and gain some trade value."}]};
  }
  return null;
}
const ord=n=>[,"st","nd","rd"][n%100>10&&n%100<14?0:n%10]||"th";

function resolve(choice){
  const ev=S.ev,me=S.me,t=EVENTS[S.step].t,before=snapshot();let text="";
  const k=EVENTS[S.step].key;
  if(k==="kid"){
    const K=pl(ev.kid),V=pl(ev.vet);
    if(choice==="kid"){S.mods[ev.kid]=Object.assign({},S.mods[ev.kid],{mpMul:1.4,mpFrom:t});S.mods[ev.vet]=Object.assign({},S.mods[ev.vet],{mpMul:0.55,mpFrom:t});
      if(rnd()<0.4){S.mods[ev.kid].rAdj=0.035;S.mods[ev.kid].rFrom=t+0.15;S.mods[ev.kid].tvAdj=22;text=`It works. By New Year's, ${K.name} looks like a different player, and scouts around the league are calling about him.`}
      else{S.mods[ev.kid].tvAdj=5;text=`${K.name} has ups and downs. He's learning, but the team drops a few games it would have won with ${V.name} out there.`}}
    else text=`${V.name} keeps starting and the team stays steady. ${K.name} waits his turn.`;
    S.log.push({m:"Nov",t:choice==="kid"?`Started ${K.name}.`:`Rode ${V.name}.`});
  }
  if(k==="injury"&&ev.kind==="extend"){const p=pl(ev.who);
    if(choice==="extend"){S.mods[ev.who]=Object.assign({},S.mods[ev.who],{tvAdj:((S.mods[ev.who]||{}).tvAdj||0)+6});text=`${p.name} signs. Rival executives call it a fair deal, and his trade value goes up.`}
    else if(rnd()<0.5){S.mods[ev.who]=Object.assign({},S.mods[ev.who],{rAdj:0.02,rFrom:t,tvAdj:((S.mods[ev.who]||{}).tvAdj||0)-4});text=`${p.name} takes off and the team wins more. His price this summer just went up.`}
    else text=`${p.name} plays about the same. Waiting saved you from overpaying.`;
    S.log.push({m:"Dec",t:`${p.name}: ${choice==="extend"?"extended":"waited on an extension"}.`});
  }
  if(k==="injury"&&ev.kind==="role"){const p=pl(ev.who);
    if(choice==="role"){S.mods[ev.who]=Object.assign({},S.mods[ev.who],{mpMul:1.12,mpFrom:t,rAdj:-0.006,rFrom:t});text=`${p.name} gets his shots. He's happy; the offense is a little clunkier.`}
    else if(rnd()<0.3){S.mods[ev.who]=Object.assign({},S.mods[ev.who],{rAdj:-0.02,rFrom:t,tvAdj:((S.mods[ev.who]||{}).tvAdj||0)-4});text=`${p.name} sulks for a month and his play slips. Teams notice.`}
    else text=`${p.name} grumbles for a day, then gets back to work.`;
    S.log.push({m:"Dec",t:`${p.name} wanted a bigger role: ${choice==="role"?"gave it to him":"backed the coaches"}.`});
  }
  if(k==="injury"&&ev.kind==="injury"){
    const p=pl(ev.who),dur=ev.weeks/26;
    if(choice==="rush"){if(rnd()<0.3){S.inj.push({id:ev.who,from:t,to:Math.min(1,t+dur*1.8)});S.mods[ev.who]=Object.assign({},S.mods[ev.who],{tvAdj:((S.mods[ev.who]||{}).tvAdj||0)-10});text=`It backfires. ${p.name} re-injures it in his second game back and misses most of the season.`}
      else{S.inj.push({id:ev.who,from:t,to:t+dur*0.5});text=`It works. ${p.name} is back in ${Math.ceil(ev.weeks/2)} weeks and looks fine.`}}
    else{S.inj.push({id:ev.who,from:t,to:t+dur});text=`${p.name} sits for ${ev.weeks} weeks.`;
      if(choice==="sign"){S.extras.push({name:"Veteran stopgap",team:me,from:t,to:1,age:33,sal:MINSAL*(1-t),tv:0,r:0.075,mp:900,stop:true});S.pay[me]+=MINSAL*(1-t);text+=" The stopgap vet holds the fort."}}
    S.log.push({m:"Dec",t:`${p.name} hurt (${ev.weeks} wks): ${choice==="rush"?"fast-tracked":choice==="sign"?"signed a stopgap":"healed fully"}.`});
  }
  if(k==="call"){
    if(ev.none){}
    else if(choice==="accept"){applyDeal(ev.deal);text=dealText(ev.deal);S.log.push({m:"Jan",t:dealText(ev.deal)})}
    else if(choice==="ask"){
      const exp=allExp(),extra=S.picks.filter(x=>x.owner===ev.partner&&!ev.deal.bPk.includes(x.id)).sort((a,b)=>pickVal(a,exp)-pickVal(b,exp))[0];
      const d2=Object.assign({},ev.deal,{bPk:ev.deal.bPk.concat([extra.id])});const j=judge(d2,exp);
      if(j.vb>=0.5||rnd()<0.25){applyDeal(d2);text=`They grumble, then agree. ${dealText(d2)}`;S.log.push({m:"Jan",t:dealText(d2)})}
      else{text=`"That's too much." The ${nick(ev.partner)} hang up and take their offer elsewhere.`;S.log.push({m:"Jan",t:`Pushed ${nick(ev.partner)} for a pick; they walked.`})}
    } else {text="You pass. The roster stays as it is.";S.log.push({m:"Jan",t:`Turned down ${nick(ev.partner)}.`})}
  }
  if(k==="stretch"){
    if(choice==="dump"){applyDeal(ev.deal);text=dealText(ev.deal);S.log.push({m:"Mar",t:"Salary dump: "+dealText(ev.deal)})}
    else if(choice==="pay"){text="You keep the team together and send the owner the bill.";S.log.push({m:"Mar",t:"Paid the tax."})}
    else if(choice==="tank"){ev.vets.forEach(id=>{S.mods[id]=Object.assign({},S.mods[id],{mpMul:0.35,mpFrom:t,mpTo:2})});text="The vets get \"rest\". The losses pile up and the lottery odds get better.";S.log.push({m:"Mar",t:"Rested the veterans."})}
    else if(choice==="compete"){text="The team plays hard to the finish.";S.log.push({m:"Mar",t:"Played to win."})}
    else if(choice==="buyout"){S.extras.push({name:"Bought-out veteran",team:me,from:t,to:1,age:31,sal:MINSAL*(1-t),tv:0,r:0.11,mp:2000,stop:true});S.pay[me]+=MINSAL*(1-t);text="He's a pro. A few more wins down the stretch.";S.log.push({m:"Mar",t:"Signed a bought-out veteran."})}
    else if(choice==="youth"){const kids=rosterNow(me).filter(id=>id<EXTRA0).sort((a,b)=>pl(a).age-pl(b).age).slice(0,2);kids.forEach(id=>{S.mods[id]=Object.assign({},S.mods[id],{mpMul:1.4,mpFrom:t,tvAdj:((S.mods[id]||{}).tvAdj||0)+4})});text=`${list(kids.map(id=>pl(id).name))} play big minutes and gain some trade value.`;S.log.push({m:"Mar",t:"Played the young guys."})}
  }
  const after=snapshot();S.res={text,before,after};
}

// ---- Season simulation ----
function simulate(){
  const exp=allExp(),wins={};ABBRS.forEach(a=>wins[a]=Math.round(clamp(exp[a]+gauss()*3.3,8,74)));
  const end={};ABBRS.forEach(a=>end[a]=winsFromWS(teamWS(a,0.995))/82);
  const pGame=(a,b)=>{const x=clamp(end[a],.1,.9),y=clamp(end[b],.1,.9);return x*(1-y)/(x*(1-y)+y*(1-x))};
  const series=(a,b,best)=>{let wa=0,wb=0;const need=best===1?1:4;while(wa<need&&wb<need){rnd()<pGame(a,b)+0.02?wa++:wb++}return wa>wb?{w:a,l:b,s:`${wa}-${wb}`}:{w:b,l:a,s:`${wb}-${wa}`}};
  const path=[];let champ=null;const confWinners={};
  for(const conf of["E","W"]){
    const st=ABBRS.filter(a=>TEAM[a][2]===conf).sort((a,b)=>wins[b]-wins[a]||exp[b]-exp[a]);
    const g1=series(st[6],st[7],1),g2=series(st[8],st[9],1),g3=series(g1.l,g2.w,1);
    const pi=[g1,g2,g3];const seeds=st.slice(0,6).concat([g1.w,g3.w]);
    pi.forEach(g=>{if(g.w===S.me||g.l===S.me)path.push({r:"Play-in",o:g.w===S.me?g.l:g.w,won:g.w===S.me,s:""})});
    let round=[[0,7],[3,4],[2,5],[1,6]].map(([i,j])=>[seeds[i],seeds[j]]);const names=["First round","Conference semis","Conference finals"];
    for(let r=0;r<3;r++){const winners=[];for(const[a,b]of round){const g=series(a,b,7);winners.push(g.w);if(a===S.me||b===S.me)path.push({r:names[r],o:a===S.me?b:a,won:g.w===S.me,s:g.s})}
      round=[];for(let i=0;i<winners.length;i+=2)round.push([winners[i],winners[i+1]])}
    confWinners[conf]=round[0]?round[0][0]:null;
  }
  const f=series(confWinners.E,confWinners.W,7);champ=f.w;if(f.w===S.me||f.l===S.me)path.push({r:"NBA Finals",o:f.w===S.me?f.l:f.w,won:f.w===S.me,s:f.s});
  // Own 2027 pick lands by final record (no lottery luck modeled)
  const slot={};ABBRS.slice().sort((a,b)=>wins[a]-wins[b]).forEach((a,i)=>slot[a]=i+1);
  return{wins,exp,path,champ,slot,seeds:{E:ABBRS.filter(a=>TEAM[a][2]==="E").sort((a,b)=>wins[b]-wins[a]),W:ABBRS.filter(a=>TEAM[a][2]==="W").sort((a,b)=>wins[b]-wins[a])}};
}
function finish(){
  const sim=simulate(),me=S.me;const w=sim.wins[me];
  const finalExp={};ABBRS.forEach(a=>finalExp[a]=sim.wins[a]);
  const endAssets=assets(me,finalExp),endSpend=spend(me);
  const series=sim.path.filter(p=>p.r!=="Play-in"&&p.won).length,inPO=sim.path.some(p=>p.r==="First round");
  const lastRound=sim.path.length?sim.path[sim.path.length-1]:null;
  let po=0,res="Missed the playoffs";
  if(sim.path.some(p=>p.r==="Play-in")&&!inPO){po=3;res="Lost in the play-in"}
  if(inPO){po=[8,16,24,30,30][series];res=series===0?"Lost in the first round":series===1?"Lost in the conference semis":series===2?"Lost in the conference finals":"Lost in the NBA Finals"}
  if(sim.champ===me){po=40;res="Won the NBA title"}
  // Results are judged against what this roster was projected to do, so a sensible season grades in the B/C range for any team
  const R=clamp(58+(w-S.start.w)*3+po,0,100);
  const dA=endAssets-S.start.a,A=clamp(58+dA*0.5,0,100);
  const dM=S.start.spend-endSpend,M=clamp(58+dM,0,100);
  const md=MANDATES[S.mandate];let score=md.w.R*R+md.w.A*A+md.w.M*M;
  const hit=S.mandate==="contend"?series>=1:S.mandate==="retool"?inPO:S.mandate==="rebuild"?dA>=40:S.pay[me]<=TAX;
  score=clamp(score+(hit?10:-4),0,100);
  const grade=score>=93?"A+":score>=85?"A":score>=80?"A−":score>=76?"B+":score>=70?"B":score>=65?"B−":score>=60?"C+":score>=54?"C":score>=48?"C−":score>=40?"D":"F";
  S.final={wins:w,loss:82-w,proj:S.start.w,res,po,R,A,M,dA,dM,score:Math.round(score),grade,hit,tax:taxBill(S.pay[me]),pay:S.pay[me],slot:sim.slot[me],ownPick:S.picks.find(p=>p.id===me+"27").owner===me,path:sim.path,champ:sim.champ,stand:sim.seeds,wtab:sim.wins};
  S.phase="end";
}

// ---- Boot helpers (were in the old boot()) ----
let BASE_EXP={};
function loadLeague(tv,cv,cc){
  P=buildPlayers(parseCSV(tv),parseCSV(cv));parseCSV(cc).forEach(r=>BASE[r.Team]=N(r.payroll_m));
  // League average Win Shares sets the 41-win midpoint
  S={trades:[],extras:[],mods:{},inj:[],pay:BASE,picks:[],step:0};
  const ws=ABBRS.map(a=>teamWS(a,0.5));MEAN=ws.reduce((s,v)=>s+v,0)/ws.length;
  ABBRS.forEach(a=>BASE_EXP[a]=winsFromWS(teamWS(a,0.5)));
  S=null;
}
const setS=v=>{S=v};
// Deadline snapshot so the outcome compares against the start of the day
function buildEventSnap(){const ev=buildEvent();if(ev&&ev.deadline)ev.before=snapshot();return ev}
const nextMonth=()=>MONTHS[EVENTS[S.step+1].m];
const curEvent=()=>EVENTS[S.step];

export{S,P,BASE,BASE_EXP,setS,loadLeague,esc,N,money,sgn,cls,CAP,TAX,APRON1,APRON2,MINSAL,TEAM,ABBRS,tname,nick,MONTHS,MANDATES,
  rnd,pl,EXTRA0,rosterNow,now,hurtAt,allExp,seedOf,slotOf,pickVal,pickLabel,tvEff,assets,taxBill,spend,status,posture,judge,findOffer,applyDeal,
  dealSide,dealText,pk,EVENTS,snapshot,buildEventSnap as buildEvent,resolve,finish,newState,ord,nextMonth,curEvent};
