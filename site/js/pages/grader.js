(function(){
const $=s=>document.querySelector(s);
const esc=s=>String(s).replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
const money=v=>v==null?"–":"$"+v.toFixed(1)+"M";
const sgn=v=>v==null?"–":(v>=-0.05?"+":"−")+"$"+Math.abs(v).toFixed(1)+"M";
const cls=v=>v>=0.05?"pos":v<=-0.05?"neg":"";
const css=n=>getComputedStyle(document.documentElement).getPropertyValue(n).trim();
function parseCSV(t){
  const rows=t.trim().split("\n").map(l=>{const out=[];let cur="",q=false;for(const c of l){if(c==='"')q=!q;else if(c===","&&!q){out.push(cur);cur=""}else cur+=c}out.push(cur);return out});
  const h=rows.shift();return rows.map(r=>Object.fromEntries(h.map((k,i)=>[k,r[i]??""])));
}
const N=v=>v===""||v==null?null:+v;

const TEAM={ATL:["Atlanta Hawks","#C8102E"],BOS:["Boston Celtics","#007A33"],BRK:["Brooklyn Nets","#000000"],CHO:["Charlotte Hornets","#1D1160"],CHI:["Chicago Bulls","#CE1141"],CLE:["Cleveland Cavaliers","#860038"],DAL:["Dallas Mavericks","#00538C"],DEN:["Denver Nuggets","#0E2240"],DET:["Detroit Pistons","#C8102E"],GSW:["Golden State Warriors","#1D428A"],HOU:["Houston Rockets","#CE1141"],IND:["Indiana Pacers","#002D62"],LAC:["LA Clippers","#C8102E"],LAL:["Los Angeles Lakers","#552583"],MEM:["Memphis Grizzlies","#5D76A9"],MIA:["Miami Heat","#98002E"],MIL:["Milwaukee Bucks","#00471B"],MIN:["Minnesota Timberwolves","#0C2340"],NOP:["New Orleans Pelicans","#0C2340"],NYK:["New York Knicks","#006BB6"],OKC:["Oklahoma City Thunder","#007AC1"],ORL:["Orlando Magic","#0077C0"],PHI:["Philadelphia 76ers","#006BB6"],PHO:["Phoenix Suns","#1D1160"],POR:["Portland Trail Blazers","#E03A3E"],SAC:["Sacramento Kings","#5A2D81"],SAS:["San Antonio Spurs","#000000"],TOR:["Toronto Raptors","#CE1141"],UTA:["Utah Jazz","#002B5C"],WAS:["Washington Wizards","#002B5C"]};
const CODES=Object.keys(TEAM).sort();
const nick=a=>TEAM[a]?TEAM[a][0].split(" ").slice(a==="POR"?-2:-1).join(" "):a;
const badge=(a,s)=>`<img class="badge" src="img/badges/${a}.svg" alt="" width="${s}" height="${s}" style="width:${s}px;height:${s}px">`;

// Team words the parser recognises. Abbreviations only count when written in capitals.
const ABBR={ATL:"ATL",BOS:"BOS",BKN:"BRK",BRK:"BRK",CHA:"CHO",CHO:"CHO",CHI:"CHI",CLE:"CLE",DAL:"DAL",DEN:"DEN",DET:"DET",GSW:"GSW",GS:"GSW",HOU:"HOU",IND:"IND",LAC:"LAC",LAL:"LAL",MEM:"MEM",MIA:"MIA",MIL:"MIL",MIN:"MIN",NOP:"NOP",NO:"NOP",NYK:"NYK",NY:"NYK",OKC:"OKC",ORL:"ORL",PHI:"PHI",PHX:"PHO",PHO:"PHO",POR:"POR",SAC:"SAC",SAS:"SAS",SA:"SAS",TOR:"TOR",UTA:"UTA",UTAH:"UTA",WAS:"WAS",WSH:"WAS"};
const WORDS={hawks:"ATL",atlanta:"ATL",celtics:"BOS",boston:"BOS",nets:"BRK",brooklyn:"BRK",hornets:"CHO",charlotte:"CHO",bulls:"CHI",chicago:"CHI",cavaliers:"CLE",cavs:"CLE",cleveland:"CLE",mavericks:"DAL",mavs:"DAL",dallas:"DAL",nuggets:"DEN",denver:"DEN",pistons:"DET",detroit:"DET",warriors:"GSW","golden state":"GSW",dubs:"GSW",rockets:"HOU",houston:"HOU",pacers:"IND",indiana:"IND",clippers:"LAC",clips:"LAC",lakers:"LAL",grizzlies:"MEM",grizz:"MEM",memphis:"MEM",heat:"MIA",miami:"MIA",bucks:"MIL",milwaukee:"MIL",timberwolves:"MIN",wolves:"MIN",minnesota:"MIN",pelicans:"NOP",pels:"NOP","new orleans":"NOP",knicks:"NYK","new york":"NYK",thunder:"OKC","oklahoma city":"OKC",magic:"ORL",orlando:"ORL","76ers":"PHI",sixers:"PHI",philadelphia:"PHI",philly:"PHI",suns:"PHO",phoenix:"PHO","trail blazers":"POR",blazers:"POR",portland:"POR",kings:"SAC",sacramento:"SAC",spurs:"SAS","san antonio":"SAS",raptors:"TOR",raps:"TOR",toronto:"TOR",jazz:"UTA",utah:"UTA",wizards:"WAS",wiz:"WAS",washington:"WAS"};
const NICKS={sga:"Shai Gilgeous-Alexander",wemby:"Victor Wembanyama",giannis:"Giannis Antetokounmpo",luka:"Luka Dončić",jokic:"Nikola Jokić",kat:"Karl-Anthony Towns",lebron:"LeBron James",zion:"Zion Williamson",ant:"Anthony Edwards","ant-man":"Anthony Edwards",bam:"Bam Adebayo",kd:"Kevin Durant",steph:"Stephen Curry",jjj:"Jaren Jackson Jr.",dame:"Damian Lillard",kawhi:"Kawhi Leonard",trae:"Trae Young",cade:"Cade Cunningham",ad:"Anthony Davis",melo:"LaMelo Ball",jimmy:"Jimmy Butler",draymond:"Draymond Green",klay:"Klay Thompson",mikal:"Mikal Bridges",og:"OG Anunoby"};

const CAP2324=136.021;
let tvals=[],caps={},byKey={},PICKS=[],deal={assets:[],note:""},seq=0,lastSource="";
const fold=s=>[...String(s)].map(c=>c.normalize("NFKD")[0]).join("").toLowerCase();
const normName=s=>fold(s).replace(/[.'’]/g,"").replace(/\b(jr|sr|ii|iii|iv)\b/g,"").replace(/[\s-]+/g," ").trim();

// ---- Values -------------------------------------------------------------
// Rule-of-thumb price, used only when the Ledger has no row for the pick (or a protection the deal adds).
const protFactor=prot=>{prot=String(prot||"").toLowerCase();let top=0;const m=prot.match(/top[\s-]*(\d+)/);if(m)top=+m[1];else if(/lottery/.test(prot))top=14;else if(/protect/.test(prot)&&!/unprotect/.test(prot))top=10;return 1-0.9*Math.min(top,30)/30};
function ruleValue(p){if(p.round===2)return 2.5;let v=18*Math.pow(0.92,Math.max(0,(p.year||2028)-2027))*protFactor(p.protection);return p.swap?v*0.35:v}
// Ledger pick values: data/draft_picks.csv, one row per pick (or protection branch) per owner, in today's dollars.
function pickValue(p){
  const n=p.count||1,orig=p.orig||p.from,rd=p.round===2?2:1;
  const rows=PICKS.filter(r=>r.round===rd&&r.swap===!!p.swap);
  if(p.year&&orig){
    let own=rows.filter(r=>r.year===p.year&&r.orig===orig&&(!p.from||r.owner===p.from));
    if(p.swap)own=own.filter(r=>r.value>0);
    if(own.length){let v=own.reduce((s,r)=>s+r.value,0),note=`${p.from&&p.from!==orig?orig+"'s pick, owned by "+p.from:orig+"'s own pick"}, expected slot ${own[0].slot.toFixed(1)}`;
      const ledgerProt=own.some(r=>r.prot);if(p.protection&&!ledgerProt&&!p.swap){v*=protFactor(p.protection);note+="; the new protection is a rough cut"}
      if(ledgerProt)note+="; Ledger protection "+own.map(r=>r.prot).filter(Boolean).join(", ");
      const owed=PICKS.filter(r=>r.swap&&r.round===rd&&r.year===p.year&&r.orig===orig&&r.owner===(p.from||orig)&&r.value<0);
      if(!p.swap&&owed.length){v+=owed.reduce((s,r)=>s+r.value,0);note+="; less the swap another team holds on it"}
      return{v:v*n,src:"ledger",note}}
    const any=rows.filter(r=>r.year===p.year&&r.orig===orig&&(p.swap?r.value>0:true));
    if(any.length&&!p.swap){const v=any.reduce((s,r)=>s+r.value,0)*protFactor(p.protection);return{v:v*n,src:"ledger",note:`Ledger has this pick owned by ${[...new Set(any.map(r=>r.owner))].join("/")}, not ${p.from||"?"}; valued anyway`}}
    if(p.swap){const base=PICKS.filter(r=>r.round===1&&!r.swap&&r.year===p.year&&r.orig===orig);if(base.length){const v=base.reduce((s,r)=>s+r.value,0)*0.35;return{v:v*n,src:"estimate",note:"new swap: 35% of the pick's Ledger value"}}}
  }
  if(!p.year&&p.from){const own=rows.filter(r=>r.owner===p.from&&r.orig===(p.orig||p.from)&&r.value>0&&!p.swap);
    if(own.length){const v=own.reduce((s,r)=>s+r.value,0)/own.length*protFactor(p.protection);return{v:v*n,src:"ledger",note:`year not given: average of ${p.from}'s own ${rd===1?"firsts":"seconds"} 2027-33`}}}
  return{v:ruleValue(p)*n,src:"estimate",note:"not in the Ledger, rule-of-thumb price"};
}
const assetVal=a=>a.kind==="pick"?pickValue(a).v:(a.p?a.p.tv:0);
const assetSal=a=>a.kind==="pick"?0:(a.p?a.p.sal:(a.sal??0));
const assetY1=a=>a.kind==="pick"?0:(a.p?a.p.y1||0:0);
function pickLabel(a){
  const yr=a.year?a.year+" ":"";const cnt=(a.count||1)>1?(a.count+" "):"";
  const base=a.swap?`${yr}first-round swap`:`${cnt}${yr}${a.round===2?"second":"first"}${(a.count||1)>1?"s":""}`;
  const own=a.orig&&a.orig!==a.from?` (via ${a.orig})`:"";
  return base+(a.protection&&!a.swap?`, ${a.protection}`:"")+own;
}
const assetName=a=>a.kind==="pick"?pickLabel(a):(a.p?a.p.name:a.name);

// ---- Salary matching (CBA Article VII 6(j) and 2(e); $M of 2026-27 salary) --
function rule(team,outs,I){
  const c=caps[team];if(!c)return{ok:true,how:"No payroll on file for this team.",hard:"",post:null};
  const O=outs.reduce((s,v)=>s+v,0),n=outs.length,P=c.payroll,post=P-O+I,res={post,ok:false,how:"",hard:""};
  if(I<=0){res.ok=true;res.how="Only sends salary out, so no matching is needed.";return res}
  const cush=post<=c.apron1?0.25:0,opts=[];
  if(n){opts.push({max:Math.max(...outs)+cush,how:"standard trade exception (one outgoing salary"+(cush?" + $250K)":", no $250K cushion over the first apron)"),hard:""});
    if(n>=2&&post<=c.apron2)opts.push({max:O+cush,how:"aggregated trade exception (combined outgoing salary"+(cush?" + $250K)":")"),hard:"Hard-capped at the second apron for the rest of the season."});
    if(post<=c.apron1)opts.push({max:Math.max(Math.min(2*O+0.25,O+7.5*c.cap/CAP2324),1.25*O+0.25),how:"expanded trade exception",hard:"Hard-capped at the first apron for the rest of the season."})}
  if(P-O<c.cap)opts.push({max:c.cap+0.25-(P-O),how:"cap room",hard:""});
  if(!opts.length){res.how="Over the cap after the trade and sends no salary back.";return res}
  const ok=opts.filter(o=>I<=o.max+1e-9).sort((a,b)=>a.max-b.max)[0],best=opts.slice().sort((a,b)=>b.max-a.max)[0];
  if(ok){res.ok=true;res.how=`Fits the ${ok.how}: can take back up to ${money(ok.max)}.`;res.hard=ok.hard;return res}
  res.how=`Takes back ${money(I)} but the most it can take is ${money(best.max)} (${best.how})${post>c.apron2&&n>=2?". Over the second apron after the trade, so it can't combine salaries":post>c.apron1?". Over the first apron after the trade, so the expanded exception is off the table":""}.`;return res;
}

// ---- Grades ---------------------------------------------------------------
const SCALE=[[40,"A+"],[25,"A"],[15,"A−"],[8,"B+"],[3,"B"],[-3,"B−"],[-8,"C+"],[-15,"C"],[-25,"C−"],[-40,"D"]];
function letter(net){for(const [t,g] of SCALE)if(net>=t)return g;return "F"}
const gclass=g=>g[0]==="A"?"g-a":g[0]==="B"?"g-b":g[0]==="C"?"g-c":"g-d";

function grade(){
  const live=deal.assets.filter(a=>a.from&&a.to&&a.from!==a.to);
  const teams=[...new Set(live.flatMap(a=>[a.from,a.to]))];
  const out=teams.map(t=>{
    const gets=live.filter(a=>a.to===t),gives=live.filter(a=>a.from===t);
    const vin=gets.reduce((s,a)=>s+assetVal(a),0),vout=gives.reduce((s,a)=>s+assetVal(a),0);
    const I=gets.reduce((s,a)=>s+assetSal(a),0),outs=gives.filter(a=>a.kind!=="pick"&&assetSal(a)>0).map(assetSal);
    const y1=gets.reduce((s,a)=>s+assetY1(a),0)-gives.reduce((s,a)=>s+assetY1(a),0);
    const net=vin-vout,F=window.StyleFit,nm=as=>as.filter(a=>a.kind!=="pick"&&a.p).map(a=>a.p.name);
    // Play-style fit nudges the grade: each fit point counts like $1.5M of trade value.
    const pre=deal.past&&F&&F.roster?{roster:F.roster(t).filter(n=>!nm(gets).includes(n)).concat(nm(gives))}:undefined;
    const fit=F&&F.has&&F.teams().length?F.trade(t,nm(gives),nm(gets),pre):null,adj=net+(fit?1.5*fit.score:0);
    return{team:t,gets,gives,vin,vout,net,adj,fit,y1,I,O:outs.reduce((s,v)=>s+v,0),r:rule(t,outs,I),g:letter(adj)};
  }).sort((a,b)=>b.adj-a.adj);
  return{teams:out,skipped:deal.assets.length-live.length};
}

function verdictText(G){
  const T=G.teams;if(T.length<2)return"";
  const grades=T.map(t=>`${t.team} ${t.g} (${sgn(t.net)}${t.fit?", "+t.fit.label.toLowerCase():""})`).join(", ");
  const top=T[0],spread=top.net-T[T.length-1].net;
  const who=spread<4?"Close to even.":`${nick(top.team)} win it.`;
  const legal=T.every(t=>t.r.ok)?"Legal under CBA salary matching.":`Fails salary matching for ${T.filter(t=>!t.r.ok).map(t=>t.team).join(" and ")}.`;
  return`Trade grade: ${grades}. ${who} ${legal}`;
}

// ---- Parser (no Claude): find players, teams and picks, then work out who receives what -----
let PLAYER_RX=[];
function buildIndex(){
  const lastCount={};tvals.forEach(p=>{const l=normName(p.name).split(" ").pop();lastCount[l]=(lastCount[l]||0)+1});
  PLAYER_RX=[];
  tvals.forEach(p=>{
    const toks=normName(p.name).split(" ").filter(Boolean);
    const tok=t=>[...t].map(ch=>ch.replace(/[.*+?^${}()|[\]\\]/g,"\\$&")).join("[.'’]?");
    PLAYER_RX.push({p,rx:new RegExp("\\b"+toks.map(tok).join("[\\s.'’-]+")+"\\b","g"),w:3});
    const last=toks[toks.length-1];
    if(lastCount[last]===1&&last.length>=4&&!WORDS[last])PLAYER_RX.push({p,rx:new RegExp("\\b"+tok(last)+"\\b","g"),w:1,caps:true});
  });
  for(const k in NICKS){const p=byKey[normName(NICKS[k])];if(p)PLAYER_RX.push({p,rx:new RegExp("\\b"+k.replace(/-/g,"[\\s-]")+"\\b","g"),w:2})}
}
const NUMW={a:1,an:1,one:1,two:2,three:3,four:4,five:5};
function localParse(text){
  const low=fold(text);const ev=[];const taken=[];
  const free=(s,e)=>!taken.some(([a,b])=>s<b&&e>a);
  // players: full names first, then nicknames, then unique surnames
  for(const w of [3,2,1])for(const r of PLAYER_RX.filter(r=>r.w===w)){r.rx.lastIndex=0;let m;while((m=r.rx.exec(low))){const s=m.index,e=s+m[0].length;
    if(r.caps&&!/^[A-Z]/.test(text[s]))continue;if(!free(s,e))continue;taken.push([s,e]);ev.push({type:"player",s,e,p:r.p})}}
  // teams
  const words=Object.keys(WORDS).sort((a,b)=>b.length-a.length);
  for(const w of words){const rx=new RegExp("\\b"+w.replace(" ","\\s+")+"(?:'s|’s|')?(?![a-z])","g");let m;while((m=rx.exec(low))){const s=m.index,e=s+m[0].length;if(!free(s,e))continue;
    if(w==="magic"&&!/^M/.test(text[s]))continue;if(w==="heat"&&!/^H/.test(text[s]))continue;if(w==="jazz"&&!/^J/.test(text[s]))continue;if(w==="kings"&&!/^K/.test(text[s]))continue;if(w==="thunder"&&!/^T/.test(text[s]))continue;
    taken.push([s,e]);ev.push({type:"team",s,e,t:WORDS[w],poss:/'s?$|’s$/.test(m[0])})}}
  {const rx=/\b([A-Z]{2,4})(?:'s|’s)?\b/g;let m;while((m=rx.exec(text))){const t=ABBR[m[1]];if(!t)continue;const s=m.index,e=s+m[0].length;if(!free(s,e))continue;taken.push([s,e]);ev.push({type:"team",s,e,t,poss:/'s$|’s$/.test(m[0])})}}
  // picks
  {const rx=/\b(?:(a|an|one|two|three|four|five|\d)\s+)?(?:(?:future|unprotected|protected)\s+)?(?:(20\d\d)\s+)?(?:(unprotected|lottery[\s-]protected|top[\s-]?\d+[\s-]protected)\s+)?(first|1st|second|2nd)(?:[\s-]*round(?:ers?)?)?(?:\s+(?:draft\s+)?picks?|s)?(?:\s+(?:pick\s+)?swaps?)?/g;let m;
    while((m=rx.exec(low))){const all=m[0];if(!/round|pick|swap|20\d\d|firsts|seconds|1sts|2nds/.test(all))continue;const s=m.index,e=s+all.length;if(!free(s,e))continue;
      const after=low.slice(e,e+40);const pm=(m[3]||"")||((after.match(/^\s*[(,]?\s*((?:top[\s-]?\d+|lottery)[\s-]protected|unprotected)/)||[])[1]||"");
      const cnt=m[1]?(NUMW[m[1]]||+m[1]||1):1;
      taken.push([s,e]);ev.push({type:"pick",s,e,round:/second|2nd/.test(m[4])?2:1,year:m[2]?+m[2]:null,count:/swap/.test(all)?1:cnt,swap:/swap/.test(all),protection:pm?pm.replace(/\s+/g,"-").replace("-protected"," protected"):""})}}
  {const rx=/\b(?:(20\d\d)\s+)?(?:pick\s+)?swap(?:s|\s+rights)?\b/g;let m;while((m=rx.exec(low))){const s=m.index,e=s+m[0].length;if(!free(s,e))continue;taken.push([s,e]);ev.push({type:"pick",s,e,round:1,year:m[1]?+m[1]:null,count:1,swap:true,protection:""})}}
  {const rx=/\b(?:in exchange for|in return for|for)\b/g;let m;while((m=rx.exec(low))){if(free(m.index,m.index+m[0].length))ev.push({type:"for",s:m.index,e:m.index+m[0].length})}}
  ev.sort((a,b)=>a.s-b.s);
  // sentence ids: newline, semicolon, or a full stop that isn't inside a name like "Jr." or "P.J."
  const sid=pos=>{let n=0;for(let i=0;i<pos;i++){const c=text[i];if(c==="\n"||c===";"||c==="|")n++;else if(c==="."&&/\s/.test(text[i+1]||" ")&&!/(jr|sr|\b[a-z])$/i.test(text.slice(Math.max(0,i-3),i)))n++}return n};
  ev.forEach(x=>x.sent=sid(x.s));
  const lineStart=pos=>{const k=text.lastIndexOf("\n",pos-1)+1;return text.slice(k,pos).replace(/[\s\-–•*>#\d.)]+/g,"")===""};
  const RECV=/^\s*(?:(?:would|will|could|have|has|had|are|is|reportedly|just|also|then)\s+)*(?:get|got|gets|getting|receive|receives|receiving|acquire|acquires|acquired|acquiring|land|lands|landed|add|adds|added|nab|nabs|nabbed|receive|received)\b|^\s*[:\-–]/;
  const SEND=/^\s*(?:would\s+|will\s+)?(?:send|sends|sending|give|gives|giving|trade|trades|trading|deal|deals|ship|ships|move|moves)\b/;
  const assets=[];let header=null,ctx=null,ctxSent=-1,flip=null;
  for(let i=0;i<ev.length;i++){const x=ev[i];const after=low.slice(x.e,x.e+24),before=low.slice(Math.max(0,x.s-12),x.s);
    if(x.type==="team"){
      const isRecv=RECV.test(after),toHere=/\b(?:to|for)\s+(?:the\s+)?$/.test(before)&&/\bto\s+(?:the\s+)?$/.test(before),fromHere=/\bfrom\s+(?:the\s+)?$/.test(before)||/\b(?:via)\s+(?:the\s+)?$/.test(before);
      if(isRecv){if(lineStart(x.s)){header=x.t;ctx=null}else{ctx=x.t;ctxSent=x.sent}x.used=true;continue}
      if(toHere){for(let j=assets.length-1;j>=0;j--){const a=assets[j];if(a.sent!==x.sent||a.toSet)break;if(a.from!==x.t){a.to=x.t;a.toSet="to"}}x.used=true;continue}
      if(fromHere||x.poss){const nx=ev[i+1];if(x.poss&&nx&&nx.type==="pick"&&nx.s-x.e<6){nx.fromTeam=x.t}else{for(let j=assets.length-1;j>=0;j--){const a=assets[j];if(a.sent!==x.sent)break;if(a.kind==="pick"&&!a.from){a.from=x.t;a.orig=x.t}}}x.used=true;continue}
      if(SEND.test(after)&&lineStart(x.s)){header=null}
      continue}
    // "X acquire A from B for C": after "for", things flow the other way, from X to whoever sent A
    if(x.type==="for"){if(ctx&&ctxSent===x.sent){const senders=[...new Set(assets.filter(a=>a.sent===x.sent&&a.toSet==="ctx"&&a.from).map(a=>a.from))];if(senders.length===1){flip={to:senders[0],from:ctx,sent:x.sent};ctx=null}}continue}
    const fl=flip&&flip.sent===x.sent?flip:null;
    const recv=fl?fl.to:(ctx&&ctxSent===x.sent)?ctx:header;
    if(x.type==="player"){if(assets.some(a=>a.p===x.p))continue;assets.push({kind:"player",p:x.p,from:x.p.team,to:recv&&recv!==x.p.team?recv:null,toSet:recv?"ctx":null,sent:x.sent});continue}
    if(x.type==="pick"){const pk={kind:"pick",round:x.round,year:x.year,count:x.count,swap:x.swap,protection:x.protection,from:x.fromTeam||(fl?fl.from:null),orig:x.fromTeam||(fl?fl.from:null),to:recv||null,toSet:recv?"ctx":null,sent:x.sent};
      if(!pk.to){for(let j=assets.length-1;j>=0;j--){const a=assets[j];if(a.sent!==x.sent)break;if(a.kind==="player"&&a.to){pk.to=a.to;pk.follows=true;break}if(a.kind==="player"){pk.followFrom=a.from;break}}}
      assets.push(pk)}
  }
  // second pass: a team mentioned right before "trades/sends" sets the sender; two-team deals fill in the other side
  const mentioned=[...new Set(ev.filter(x=>x.type==="team").map(x=>x.t))];
  const teams=[...new Set([...mentioned,...assets.flatMap(a=>[a.from,a.to]).filter(Boolean)])];
  for(const a of assets){
    if(a.kind==="pick"&&!a.to&&a.followFrom&&teams.length===2){a.to=teams.find(t=>t!==a.followFrom)}
    if(teams.length===2){
      if(a.from&&!a.to)a.to=teams.find(t=>t!==a.from);
      if(a.to&&!a.from)a.from=teams.find(t=>t!==a.to);
    }
    if(a.kind==="pick"&&a.from&&!a.orig)a.orig=a.from;
  }
  // a pick listed with a player whose direction came from the two-team rule
  for(const a of assets){if(a.kind==="pick"&&!a.to&&a.followFrom){const pl=assets.find(b=>b.kind==="player"&&b.from===a.followFrom&&b.to);if(pl){a.to=pl.to;if(!a.from&&teams.length===2)a.from=teams.find(t=>t!==a.to)}}}
  return{assets:assets.map(a=>({kind:a.kind,p:a.p,round:a.round,year:a.year,count:a.count,swap:a.swap,protection:a.protection,orig:a.orig,from:a.from||null,to:a.to||null,id:++seq})),teams};
}

// ---- Claude reader --------------------------------------------------------
let sample=null,downloads=null,ctl=null;
function rosterText(){const by={};tvals.forEach(p=>(by[p.team]=by[p.team]||[]).push(p.name));return CODES.map(t=>`${t} (${TEAM[t][0]}): ${(by[t]||[]).join("; ")}`).join("\n")}
async function askClaude(){
  const text=$("#deal").value.trim();if(!text||!sample)return;
  ctl=new AbortController();setStatus("Claude is reading the trade…");$("#askclaude").disabled=true;$("#grade").disabled=true;
  const prompt=`You read NBA trade reports and rumors and list every asset that moves. Season: 2026-27. Next draft: 2027.

Team codes (use only these): ${CODES.join(", ")}.

Current rosters in our tracker (use the exact spelling from this list when the player is on it; a player not on it can still be listed with the name as written):
${rosterText()}

Rules:
- One entry per player or pick. "from" is the team that gives it up, "to" is the team that receives it.
- A player's "from" is normally the team he plays for in the list above, unless the text clearly says otherwise.
- Picks: round 1 or 2, the draft year if given (null if not), how many if the text says "two firsts", any protection text (like "top-10 protected" or "lottery protected"), "swap": true for pick swaps, and "orig" for whose pick it originally was if the text says (e.g. "the Mavericks' 2029 first via Lakers").
- Use null when the text truly doesn't say. Don't invent assets.
- "note": one short sentence on anything you had to guess, or "".

Answer with JSON only, in this shape:
{"assets":[{"kind":"player","name":"Austin Reaves","from":"LAL","to":"DAL"},{"kind":"pick","round":1,"year":2029,"count":1,"protection":"top-10 protected","swap":false,"orig":"DAL","from":"DAL","to":"LAL"}],"note":""}

The trade:
"""${text}"""`;
  try{
    const res=await sample.json(prompt,{modelTier:"quick",signal:ctl.signal});
    const list=Array.isArray(res&&res.assets)?res.assets:[];
    const ok=c=>CODES.includes(c)?c:null;
    deal.past=false;deal.assets=list.map(a=>{
      if(a.kind==="pick")return{kind:"pick",round:a.round===2?2:1,year:+a.year||null,count:Math.max(1,+a.count||1),swap:!!a.swap,protection:a.protection||"",orig:ok(a.orig)||ok(a.from),from:ok(a.from),to:ok(a.to),id:++seq};
      const p=byKey[normName(a.name||"")];
      return p?{kind:"player",p,from:ok(a.from)||p.team,to:ok(a.to),id:++seq}:{kind:"player",name:String(a.name||"Unknown player"),sal:null,from:ok(a.from),to:ok(a.to),id:++seq};
    }).filter(a=>a.kind==="pick"||a.p||a.name);
    deal.note=res&&res.note?String(res.note):"";lastSource="claude";
    setStatus(deal.assets.length?"Read by Claude."+(deal.note?" "+deal.note:""):"Claude didn't find any players or picks in that text.",!deal.assets.length);
    render();
  }catch(e){
    const msg={not_granted:"Claude wasn't allowed for this page, so it was read without Claude.",rate_limited:"Claude is busy right now. Try again in a minute.",invalid_json:"Claude's answer didn't come back in a usable shape. Try once more or fix the deal below.",cancelled:"Stopped."}[e&&e.code]||"Claude couldn't read it this time. The grade below uses the quick reader.";
    if(e&&e.code==="not_granted"){$("#askclaude").hidden=true}
    setStatus(msg,true);
  }finally{$("#askclaude").disabled=false;$("#grade").disabled=false}
}

// ---- Rendering ------------------------------------------------------------
function setStatus(t,warn){const s=$("#status");s.textContent=t;s.classList.toggle("warn",!!warn)}
const teamSel=(id,field,val)=>`<select data-id="${id}" data-f="${field}" aria-label="${field==="from"?"From team":field==="to"?"To team":"Original team"}"><option value="">?</option>${CODES.map(c=>`<option value="${c}"${c===val?" selected":""}>${c}</option>`).join("")}</select>`;
function drawDeal(){
  const rows=deal.assets.map(a=>{
    const missing=!a.from||!a.to||a.from===a.to;
    let what;
    if(a.kind==="pick"){what=`<div class="pickedit"><select data-id="${a.id}" data-f="ptype" aria-label="Pick type"><option value="1"${a.round===1&&!a.swap?" selected":""}>1st</option><option value="2"${a.round===2?" selected":""}>2nd</option><option value="s"${a.swap?" selected":""}>1st swap</option></select><select data-id="${a.id}" data-f="year" aria-label="Draft year"><option value="">Year?</option>${[2027,2028,2029,2030,2031,2032,2033].map(y=>`<option${a.year===y?" selected":""}>${y}</option>`).join("")}</select><input data-id="${a.id}" data-f="protection" value="${esc(a.protection||"")}" placeholder="Protection" aria-label="Protection"><label class="sub" style="display:inline-flex;gap:4px;align-items:center">Orig.${teamSel(a.id,"orig",a.orig||a.from)}</label>${(a.count||1)>1?`<span class="tag">×${a.count}</span>`:""}</div>${(()=>{const pv=pickValue(a);return`<div class="sub">${pv.src==="ledger"?'<span class="tag" style="margin:0 4px 0 0">Ledger</span>':'<span class="tag" style="margin:0 4px 0 0">estimate</span>'}${esc(pv.note)}</div>`})()}`}
    else if(a.p)what=`<b>${esc(a.p.name)}</b>${a.p.rookie?'<span class="tag">rookie deal</span>':""}${a.p.small?'<span class="tag">small sample</span>':""}<div class="sub">${a.p.yrs} yr${a.p.yrs===1?"":"s"} left · ${money(a.p.tot)} total</div>`;
    else what=`<b>${esc(a.name)}</b><span class="tag">not in tracker</span>`;
    const sal=a.kind==="pick"?"–":a.p?money(a.p.sal):`<input data-id="${a.id}" data-f="sal" inputmode="decimal" style="width:70px;text-align:right" value="${a.sal??""}" placeholder="$M" aria-label="Salary in millions">`;
    return`<tr class="${missing?"missing":""}"><td>${what}</td><td>${teamSel(a.id,"from",a.from)}</td><td>${teamSel(a.id,"to",a.to)}</td><td class="num">${sal}</td><td class="num ${cls(assetVal(a))}">${sgn(assetVal(a))}</td><td><button class="x" data-del="${a.id}" aria-label="Remove">×</button></td></tr>`}).join("");
  $("#dealtable").innerHTML=`<thead><tr><th>Player or pick</th><th>From</th><th>To</th><th class="num">2026-27</th><th class="num">Trade value</th><th></th></tr></thead><tbody>${rows||`<tr><td colspan="6" class="sub">Nothing found yet. Paste a trade above, or add players and picks here.</td></tr>`}</tbody>`;
}
function li(a){return`<li><span>${esc(assetName(a))}</span><span class="${cls(assetVal(a))}">${sgn(assetVal(a))}</span></li>`}
// Season-sim odds for the deal's players, computed a beat after the cards draw.
// A trade that already happened is compared against the rosters without it.
let simOdds={key:"",res:null};
function simFor(){
  if(!window.SimUI||!SimUI.ready())return null;
  const mv=deal.assets.filter(a=>a.kind!=="pick"&&a.from&&a.to&&a.from!==a.to).map(a=>({name:a.p?a.p.name:a.name,from:a.from,to:a.to}));
  if(!mv.length)return null;
  const k=JSON.stringify(mv);
  if(simOdds.key===k)return simOdds.res||"wait";
  simOdds={key:k,res:null};
  setTimeout(()=>{if(simOdds.key!==k)return;simOdds.res=SimUI.odds(mv);drawResults(grade())},30);
  return"wait";
}
function drawResults(G){
  const so=simFor();
  const T=G.teams,el=$("#results");
  if(T.length<2){el.innerHTML=deal.assets.length?`<div class="card"><p class="sub">Every player and pick needs a From and a To team before the deal can be graded. The rows marked in orange are missing one.</p></div>`:"";$("#sharecard").hidden=true;return}
  const legal=T.every(t=>t.r.ok),top=T[0],bot=T[T.length-1];
  const headline=top.net-bot.net<4?"Close to even":`${nick(top.team)} win this one`;
  const vt=verdictText(G);
  el.innerHTML=`<div class="verdict"><p class="line">${esc(headline)}${top.net-bot.net<4?"":` by ${money(top.net)}`}</p>
    <p class="legal ${legal?"ok":"bad"}"><b>${legal?"Legal under the CBA salary rules.":"Not legal as reported."}</b> ${legal?(T.some(t=>t.r.hard)?"It does hard-cap "+T.filter(t=>t.r.hard).map(t=>nick(t.team)).join(" and ")+".":"No team needs more than the standard rules."):"Salary doesn't match for "+T.filter(t=>!t.r.ok).map(t=>nick(t.team)).join(" and ")+"; a real version would need more salary or a trade exception."}${G.skipped?` ${G.skipped} item${G.skipped>1?"s":""} still need${G.skipped>1?"":"s"} a team and ${G.skipped>1?"aren't":"isn't"} counted.`:""}</p>
    <div class="shareline" id="vline">${esc(vt)}</div></div>
  <div class="grades">${T.map(t=>`<article class="card team"><div class="top">${badge(t.team,44)}<div><div class="name">${esc(nick(t.team))}</div><div class="sub">${t.team} · ${t.net>=0?"gains":"loses"} ${money(Math.abs(t.net))} of trade value</div></div><div class="letter ${gclass(t.g)}" aria-label="Grade ${t.g}">${t.g}</div></div>
    <div class="moves"><div><h3>Gets</h3><ul>${t.gets.map(li).join("")||'<li class="sub">Nothing</li>'}</ul></div><div><h3>Gives</h3><ul>${t.gives.map(li).join("")||'<li class="sub">Nothing</li>'}</ul></div></div>
    <dl class="kv"><dt>This season's surplus change</dt><dd class="${cls(t.y1)}">${sgn(t.y1)}</dd><dt>Salary out / in</dt><dd>${money(t.O)} / ${money(t.I)}</dd><dt>Payroll after</dt><dd>${t.r.post==null?"–":money(t.r.post)}</dd>${t.fit?`<dt>Play-style fit</dt><dd class="${t.fit.score>=1.5?"pos":t.fit.score<=-1.5?"neg":""}">${t.fit.label} (${t.fit.score>0?"+":""}${t.fit.score.toFixed(1)})</dd>`:""}${so==="wait"?`<dt>Season odds</dt><dd class="sub">simulating…</dd>`:so?SimUI.rows(so,t.team):""}</dl>
    ${t.fit&&t.fit.reasons.length?`<ul class="fitwhy">${t.fit.reasons.map(x=>`<li class="${x.good?"pos":"neg"}">${x.good?"+":"−"} ${esc(x.text)}</li>`).join("")}</ul>`:""}
    <p class="rule ${t.r.ok?"ok":"bad"}"><b>${t.r.ok?"Works":"Doesn't work"}.</b> ${esc(t.r.how)}${t.r.hard?" "+esc(t.r.hard):""}</p></article>`).join("")}</div>`;
  $("#sharecard").hidden=false;drawCard(G,headline,vt);
}
function render(){drawDeal();const G=grade();drawResults(G);save()}

// ---- Share card -----------------------------------------------------------
const imgCache={};
const loadImg=src=>imgCache[src]||(imgCache[src]=new Promise(r=>{const i=new Image();i.onload=()=>r(i);i.onerror=()=>r(null);i.src=src}));
let drawToken=0;
async function drawCard(G,headline,vt){
  const tok=++drawToken;const cv=$("#cv"),x=cv.getContext("2d"),W=1200,H=675;
  const C={bg:css("--bg"),card:css("--surface"),ink:css("--ink"),muted:css("--muted"),line:css("--line"),accent:css("--accent"),good:css("--good"),bad:css("--bad"),warn:css("--warn")};
  try{await document.fonts.load('700 40px "Barlow Condensed"');await document.fonts.load('500 20px "IBM Plex Mono"')}catch(e){}
  const T=G.teams.slice(0,4);const logos=await Promise.all(T.map(t=>loadImg(`img/badges/${t.team}.svg`)));if(tok!==drawToken)return;
  x.fillStyle=C.bg;x.fillRect(0,0,W,H);
  x.fillStyle=C.accent;x.font='500 22px "IBM Plex Mono",monospace';x.textBaseline="alphabetic";x.fillText("THE SECOND APRON · TRADE GRADE",60,78);
  x.fillStyle=C.ink;x.font='700 64px "Barlow Condensed","Arial Narrow",sans-serif';x.fillText(headline.toUpperCase(),60,146);
  const n=T.length,gap=24,cw=(W-120-gap*(n-1))/n,top=196,ch=370;
  T.forEach((t,i)=>{const cx=60+i*(cw+gap);
    x.fillStyle=C.card;x.strokeStyle=C.line;x.lineWidth=2;x.beginPath();x.roundRect?x.roundRect(cx,top,cw,ch,14):x.rect(cx,top,cw,ch);x.fill();x.stroke();
    if(logos[i])x.drawImage(logos[i],cx+24,top+24,72,72);
    const gc=t.g[0]==="A"?C.good:t.g[0]==="B"?C.ink:t.g[0]==="C"?C.warn:C.bad;
    x.fillStyle=gc;x.font=`700 ${n>2?120:150}px "Barlow Condensed","Arial Narrow",sans-serif`;x.textAlign="right";x.fillText(t.g,cx+cw-24,top+(n>2?130:150));x.textAlign="left";
    x.fillStyle=C.ink;x.font=`700 ${n>2?36:44}px "Barlow Condensed","Arial Narrow",sans-serif`;x.fillText(nick(t.team).toUpperCase(),cx+24,top+200);
    x.fillStyle=t.net>=0.05?C.good:t.net<=-0.05?C.bad:C.muted;x.font='500 26px "IBM Plex Mono",monospace';x.fillText(sgn(t.net)+" value",cx+24,top+244);
    x.fillStyle=C.muted;x.font='400 19px "IBM Plex Mono",monospace';
    const gets=t.gets.map(a=>assetName(a).replace(/ \(via.*$/,"")).join(", ");let s="Gets "+gets;
    while(x.measureText(s).width>cw-48&&s.length>8)s=s.slice(0,-2);if(s.length<("Gets "+gets).length)s=s.replace(/.$/,"…");x.fillText(s,cx+24,top+300);
    x.fillStyle=t.r.ok?C.good:C.bad;x.fillText(t.r.ok?"Salary matching works":"Salary doesn't match",cx+24,top+336);
  });
  x.fillStyle=C.muted;x.font='400 20px "IBM Plex Mono",monospace';
  x.fillText("Grades = trade value in minus out (all contract years), adjusted for play-style fit.",60,H-44);
  if(G.teams.length>4)x.fillText(`+${G.teams.length-4} more teams in this deal`,60,H-16);
}

// ---- Events ---------------------------------------------------------------
const EXAMPLES=[
  "Hearing the Lakers are close to sending Austin Reaves and Dalton Knecht to the Mavericks for Daniel Gafford, Naji Marshall, Caleb Martin and a 2030 first-round pick (top-10 protected).",
  "Heat get: Myles Turner, Kyle Kuzma, two second-round picks\nBucks get: Bam Adebayo",
  "Three-team deal being discussed: Jalen Green to the Heat, Andrew Wiggins to the Warriors, Moses Moody and Kristaps Porzingis to the Suns."];
function gradeLocal(){const text=$("#deal").value;const r=localParse(text);deal.assets=r.assets;deal.past=false;deal.note="";lastSource="local";
  const miss=r.assets.filter(a=>!a.from||!a.to).length;
  if(!r.assets.length)setStatus("Couldn't find any players or picks in that."+(sample?" Try Read it with Claude.":" Check the spelling, or add them below."),true);
  else if(miss)setStatus(`${miss} item${miss>1?"s":""} need${miss>1?"":"s"} a team. Pick ${miss>1?"them":"it"} below${sample?", or let Claude read it":""}.`,true);
  else setStatus(`Read ${r.assets.length} item${r.assets.length>1?"s":""}.${sample?" If anything looks off, try Read it with Claude.":""}`);
  render()}
$("#grade").addEventListener("click",gradeLocal);
$("#askclaude").addEventListener("click",askClaude);
document.querySelectorAll(".chip").forEach(b=>b.addEventListener("click",()=>{$("#deal").value=EXAMPLES[+b.dataset.ex];gradeLocal()}));
$("#deal").addEventListener("keydown",e=>{if(e.key==="Enter"&&(e.metaKey||e.ctrlKey)){e.preventDefault();gradeLocal()}});
$("#dealtable").addEventListener("change",e=>{const t=e.target,a=deal.assets.find(a=>a.id===+t.dataset.id);if(!a)return;const f=t.dataset.f;
  if(f==="from"||f==="to"||f==="orig")a[f]=t.value||null;else if(f==="year")a.year=t.value?+t.value:null;else if(f==="protection")a.protection=t.value.trim();
  else if(f==="ptype"){a.swap=t.value==="s";a.round=t.value==="2"?2:1}else if(f==="sal")a.sal=parseFloat(t.value)||0;render()});
$("#dealtable").addEventListener("click",e=>{const d=e.target.closest("[data-del]");if(!d)return;deal.assets=deal.assets.filter(a=>a.id!==+d.dataset.del);render()});
$("#addplayer").addEventListener("change",e=>{const v=e.target.value.trim();const m=v.match(/^(.*?)\s*\(([A-Z]{3})\)$/);const p=m?tvals.find(p=>p.name===m[1]&&p.team===m[2]):byKey[normName(v)];
  if(!p){if(v){deal.assets.push({kind:"player",name:v,sal:null,from:null,to:null,id:++seq});e.target.value="";render()}return}
  const teams=[...new Set(deal.assets.flatMap(a=>[a.from,a.to]).filter(Boolean))];const other=teams.length===2?teams.find(t=>t!==p.team):null;
  deal.assets.push({kind:"player",p,from:p.team,to:other,id:++seq});e.target.value="";render()});
$("#addpick").addEventListener("click",()=>{deal.assets.push({kind:"pick",round:1,year:2028,count:1,swap:false,protection:"",from:null,to:null,id:++seq});render()});
$("#copy").addEventListener("click",async()=>{const t=$("#vline")?.textContent||"";try{await navigator.clipboard.writeText(t);$("#copy").textContent="Copied"}catch(e){const r=document.createRange();r.selectNodeContents($("#vline"));const s=getSelection();s.removeAllRanges();s.addRange(r);$("#copy").textContent="Selected, press copy"}setTimeout(()=>$("#copy").textContent="Copy verdict",1800)});
$("#saveimg").addEventListener("click",()=>{$("#cv").toBlob(async b=>{if(!b||!downloads)return;try{await downloads.save({filename:"trade-grade.png",data:b})}catch(e){if(e&&e.code!=="declined")$("#sharenote").textContent="Saving isn't available here. Right-click or long-press the image instead."}},"image/png")});
matchMedia("(prefers-color-scheme: dark)").addEventListener?.("change",()=>render());
function save(){try{localStorage.setItem("grader-text",$("#deal").value)}catch(e){}}

document.addEventListener("stylefit",()=>{if(tvals.length)render()});
document.addEventListener("seasonsim",()=>{if(tvals.length&&deal.assets.length)drawResults(grade())});
// ---- Transaction feed -----------------------------------------------------
// data/transactions.csv comes from NBA.com's player movement feed (ESPN as backup), pulled on the Mac.
// Trades are graded like a pasted deal; single moves are graded on the contract's trade value plus fit.
const FULL={};Object.keys(TEAM).forEach(k=>FULL[TEAM[k][0].toLowerCase()]=k);FULL["la clippers"]="LAC";FULL["los angeles clippers"]="LAC";
const codeOf=name=>FULL[String(name||"").toLowerCase().trim()]||null;
const ONE=[[30,"A+"],[18,"A"],[10,"A−"],[5,"B+"],[1.5,"B"],[-1.5,"B−"],[-5,"C+"],[-10,"C"],[-18,"C−"],[-30,"D"]];
const letterOne=v=>{for(const [t,g] of ONE)if(v>=t)return g;return "F"};
const KIND={trade:"Trade",signing:"Signing",extension:"Extension",waive:"Waiver",two_way:"Two-way",conversion:"Conversion",claim:"Claim",other:"Move"};
let TX=[],feedN=25;
const fmtD=d=>new Date(d+"T12:00:00").toLocaleDateString("en-US",{month:"short",day:"numeric"});
function tradeAssets(rows){
  const out=[];
  for(const r of rows){const m=/received (.*?) from (.+?)\.?$/i.exec(r.description||"");const from=m?codeOf(m[2]):null,to=r.team;if(!from||!to)continue;
    if(r.player){const p=byKey[normName(r.player)];out.push(p?{kind:"player",p,from,to,id:++seq}:{kind:"player",name:r.player,sal:null,from,to,id:++seq});continue}
    const pk=/(\d{4}).*?(first|second|1st|2nd)[ -]round/i.exec(m[1]);if(pk)out.push({kind:"pick",year:+pk[1],round:/^(second|2nd)/i.test(pk[2])?2:1,orig:from,from,to,id:++seq});
  }
  return out;
}
function gradeTrade(rows){const saved=deal.assets,past=deal.past;deal.assets=tradeAssets(rows);deal.past=true;const G=grade(),assets=deal.assets;deal.assets=saved;deal.past=past;return{G,assets}}
function gradeOne(r){
  const p=r.player?byKey[normName(r.player)]:null;
  if(r.type==="waive")return{na:p?"Waived":"Not graded",why:p?`Waived with ${sgn(p.tv)} of trade value left; guaranteed salary turns into dead money.`:"Not on a standard contract in the model, so there's nothing to grade."};
  if(r.type==="two_way"||r.type==="conversion")return{na:"Not graded",why:"Two-way deals don't count against the cap, so the model doesn't value them."};
  if(!p)return{na:"Not graded",why:"Not on a standard contract in the model yet."};
  const F=window.StyleFit,fit=F&&F.has&&F.teams().length&&F.has(p.name)?F.trade(r.team,[],[p.name],{roster:F.roster(r.team).filter(n=>n!==p.name)}):null;
  const adj=p.tv+(fit?0.8*fit.score:0);
  return{g:letterOne(adj),p,fit,why:`${p.yrs!=null?Math.round(p.yrs)+" year"+(Math.round(p.yrs)===1?"":"s")+" left, ":""}${money(p.sal)} this season · trade value ${sgn(p.tv)}${fit?` · ${fit.label.toLowerCase()}${fit.reasons[0]&&fit.reasons[0].good?" ("+fit.reasons[0].text.replace(p.name+" adds ","adds ")+")":""}`:""}`};
}
function buildFeed(rows){
  const groups={},items=[];
  rows.forEach(r=>{if(r.type==="trade"&&r.group_id){if(!groups[r.group_id]){groups[r.group_id]=[];items.push({trade:true,gid:r.group_id,rows:groups[r.group_id],date:r.date})}groups[r.group_id].push(r)}else items.push({trade:false,r,date:r.date,type:r.type})});
  items.forEach(it=>{if(it.trade){const g=gradeTrade(it.rows);it.G=g.G;it.assets=g.assets;it.cons=new Set(it.rows.filter(r=>!r.player&&/consideration/i.test(r.description)).map(r=>r.team));it.teams=[...new Set(it.rows.flatMap(r=>{const m=/from (.+?)\.?$/i.exec(r.description);return[r.team,m?codeOf(m[1]):null]}).filter(Boolean))]}else{it.res=gradeOne(it.r);it.teams=[it.r.team]}});
  return items;
}
function txHTML(it){
  if(it.trade){const T=it.G.teams;const line=T.length?T.map(t=>`${esc(nick(t.team))} get ${t.gets.map(a=>esc(assetName(a))).concat(it.cons.has(t.team)?["draft consideration"]:[]).join(", ")||"nothing"}`).join("; "):it.rows.map(r=>esc(r.description)).join(" ");
    return `<div class="tx"><div class="d"><b>Trade</b>${fmtD(it.date)}</div><div class="what">${line}<span class="sub">${T.map(t=>`${t.team} ${sgn(t.net)}${t.fit?", "+t.fit.label.toLowerCase():""}`).join(" · ")}</span></div>
      <div class="gr"><span class="teams">${T.map(t=>`<span class="tg">${badge(t.team,20)}<span class="${gclass(t.g)}">${t.g}</span></span>`).join("")}</span><button class="btn ghost open" data-open="${esc(it.gid)}">Breakdown</button></div></div>`}
  const r=it.r,x=it.res;
  return `<div class="tx"><div class="d"><b>${KIND[r.type]||"Move"}</b>${fmtD(it.date)}</div><div class="what">${badge(r.team,18)} ${esc(r.description)}<span class="sub">${esc(x.why)}</span></div>
    <div class="gr">${x.g?`<span class="lt ${gclass(x.g)}">${x.g}</span>`:`<span class="lt na">${esc(x.na)}</span>`}</div></div>`;
}
function drawFeed(){
  const ty=$("#ftype").value,tm=$("#fteam").value,go=$("#fgraded").checked;
  const ok=it=>(!tm||it.teams.includes(tm))&&(!ty||(ty==="trade"?it.trade:ty==="sign"?!it.trade&&(it.type==="signing"||it.type==="extension"):ty==="waive"?it.type==="waive":!it.trade&&(it.type==="two_way"||it.type==="conversion"||it.type==="claim")))&&(!go||it.trade||it.res.g);
  const list=TX.filter(ok);
  $("#feed").innerHTML=list.slice(0,feedN).map(txHTML).join("")||`<p class="sub">No moves match.</p>`;
  $("#fmore").hidden=list.length<=feedN;
  const gr=TX.filter(it=>it.trade||it.res.g).length,newest=TX[0]&&TX[0].date;
  $("#feedsub").textContent=`${TX.length} moves since July 1, ${gr} graded${newest?` · newest ${fmtD(newest)}`:""} · from NBA.com, refreshed with the data. NBA.com lists picks in trades only as “draft consideration”, so those aren't valued.`;
}
async function loadFeed(){
  try{const t=await fetch("data/transactions.csv").then(r=>{if(!r.ok)throw new Error("tx");return r.text()});
    TX=buildFeed(parseCSV(t));
    $("#fteam").innerHTML=`<option value="">All teams</option>`+CODES.slice().sort((a,b)=>TEAM[a][0].localeCompare(TEAM[b][0])).map(c=>`<option value="${c}">${esc(TEAM[c][0])}</option>`).join("");
    let mt=null;try{mt=(window.appNav&&appNav.team())||localStorage.getItem("myTeam")}catch(e){}
    drawFeed();
  }catch(e){$("#feedsub").textContent="The transaction feed didn't load.";$("#feed").innerHTML=""}
}
["ftype","fteam","fgraded"].forEach(id=>document.addEventListener("change",e=>{if(e.target.id===id){feedN=25;drawFeed()}}));
document.addEventListener("click",e=>{
  if(e.target.id==="fmore"){feedN+=25;drawFeed();return}
  const o=e.target.closest("[data-open]");if(o){const it=TX.find(x=>x.trade&&x.gid===o.dataset.open);if(!it)return;
    deal.assets=tradeAssets(it.rows);deal.past=true;deal.note="";lastSource="feed";
    $("#deal").value=it.rows.map(r=>r.description).join("\n");setStatus("Completed trade from the feed. The salary check uses today's payrolls, so it can differ from when the deal was made.",false);
    render();$("#dealcard").scrollIntoView({behavior:"smooth"})}
});
document.addEventListener("stylefit",()=>{if(TX.length){TX=buildFeed(TX.flatMap(it=>it.trade?it.rows:[it.r]));drawFeed()}});
// ---- Boot -----------------------------------------------------------------
(async function(){
  let saved="";try{saved=localStorage.getItem("grader-text")||""}catch(e){}
  // warroom.html links here with #paste=<deal text> to edit a deal with picks
  let pasted="";if(location.hash.startsWith("#paste="))try{pasted=decodeURIComponent(location.hash.slice(7))}catch(e){}
  $("#deal").value=pasted||saved||EXAMPLES[0];
  try{
    const [vc,cc]=await Promise.all(["trade_values","team_cap"].map(n=>fetch(`data/${n}.csv`).then(r=>{if(!r.ok)throw new Error(n);return r.text()})));
    tvals=parseCSV(vc).map(r=>({name:r.Player,team:r.Team,age:N(r.Age),yrs:N(r.years_left),sal:N(r.salary_2026_27_m),tot:N(r.total_salary_m),tv:N(r.trade_value_m),y1:N(r.sv_y1),rookie:r.rookie_scale==="True",small:(r.flag||"").includes("small")}));
    parseCSV(cc).forEach(r=>caps[r.Team]={payroll:N(r.payroll_m),cap:N(r.cap_m),tax:N(r.tax_m),apron1:N(r.apron1_m),apron2:N(r.apron2_m)});
    const pk=await fetch("data/draft_picks.csv").then(r=>r.ok?r.text():"").catch(()=>"");
    if(pk)PICKS=parseCSV(pk).map(r=>({year:+r.year,round:+r.round,orig:r.original_team,owner:r.owner,prot:r.protection||"",swap:/SWAP/.test(r.pick_id),slot:N(r.exp_slot)||0,value:N(r.value_m)||0}));
  }catch(e){setStatus("The trade values didn't load. Reload the page to try again.",true);return}
  tvals.forEach(p=>{byKey[normName(p.name)]=byKey[normName(p.name)]||p});
  buildIndex();
  $("#plist").innerHTML=tvals.slice().sort((a,b)=>a.name.localeCompare(b.name)).map(p=>`<option value="${esc(p.name)} (${p.team})"></option>`).join("");
  gradeLocal();
  loadFeed();
  if(window.claude&&window.claude.use){
    claude.use("sample").then(s=>{if(s){sample=s;$("#askclaude").hidden=false}}).catch(()=>{});
    claude.use("downloads").then(d=>{if(d){downloads=d;$("#saveimg").hidden=false;$("#sharenote").textContent="Save the image, or right-click or long-press it."}}).catch(()=>{});
  }
  if(pasted)setTimeout(()=>{const c=$("#dealcard");if(c)c.scrollIntoView()},200);
  window.__grader={localParse,grade,verdictText,deal};
})();
})();
