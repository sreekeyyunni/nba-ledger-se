// Shared bits for the Be the GM components (gm-season.js, gm-lab.js, gm-dynasty.js).
import {html,useRef,useLayoutEffect} from "../vendor/preact-htm.js";

export const NICK={ATL:"Hawks",BOS:"Celtics",BRK:"Nets",CHO:"Hornets",CHI:"Bulls",CLE:"Cavaliers",DAL:"Mavericks",DEN:"Nuggets",DET:"Pistons",GSW:"Warriors",HOU:"Rockets",IND:"Pacers",LAC:"Clippers",LAL:"Lakers",MEM:"Grizzlies",MIA:"Heat",MIL:"Bucks",MIN:"Timberwolves",NOP:"Pelicans",NYK:"Knicks",OKC:"Thunder",ORL:"Magic",PHI:"76ers",PHO:"Suns",POR:"Trail Blazers",SAC:"Kings",SAS:"Spurs",TOR:"Raptors",UTA:"Jazz",WAS:"Wizards"};
export const PROXY="https://nba-gm-proxy.sreekar-e.workers.dev";
export const N0=v=>v===""||v==null||isNaN(+v)?0:+v;
export const r1=v=>Math.round(v*10)/10;
export const money=v=>"$"+Math.abs(v).toFixed(1)+"M";
export const sgn=v=>(v>=0?"+":"−")+"$"+Math.abs(v).toFixed(1)+"M";
export const cls=v=>v>=0?"pos":"neg";
export const esc=s=>String(s).replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
// The AI GM's reply: escaped text with **bold** and line breaks
export const md=t=>esc(t).replace(/\*\*(.+?)\*\*/g,"<b>$1</b>").replace(/\n/g,"<br>");
export const teamsByNick=()=>Object.keys(NICK).sort((x,y)=>NICK[x].localeCompare(NICK[y]));
export const myTeam=()=>{try{return localStorage.getItem("myTeam")}catch(e){return null}};

export const Badge=({t,s})=>html`<img class="badge" src=${`img/badges/${t}.svg`} alt="" width=${s} height=${s} style=${`width:${s}px;height:${s}px`}/>`;
// Text the engine already built as escaped HTML (names wrapped in <b>)
export const Raw=({h,as="span",...p})=>html`<${as} ...${p} dangerouslySetInnerHTML=${{__html:h}}/>`;

// Ask the AI GM through the Worker. Returns the reply as HTML, or a fallback line.
export async function askWorker(body,fallback){
  try{const ctl=new AbortController(),to=setTimeout(()=>ctl.abort(),30000);
    const res=await fetch(PROXY,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body),signal:ctl.signal});clearTimeout(to);
    const j=await res.json().catch(()=>({}));
    return res.ok&&j.reply?md(j.reply):res.status===429?"Too many questions in a minute. Try again shortly.":fallback[0]}
  catch(e){return fallback[1]}
}
export const fetchCSV=names=>Promise.all(names.map(n=>fetch(`data/${n}.csv`).then(r=>r.ok?r.text():"")));
// A <select> whose value is set after its options are in place (Preact sets value/selected too early for a select
// whose first option is disabled). opts: [[value,label,disabled?]]
export function Select({value,opts,onPick,...p}){
  const ref=useRef(null);useLayoutEffect(()=>{if(ref.current&&ref.current.value!==value)ref.current.value=value});
  return html`<select ...${p} ref=${ref} onChange=${e=>onPick(e.target.value)}>${opts.map(([v,l,d])=>html`<option value=${v} disabled=${!!d}>${l}</option>`)}</select>`}
