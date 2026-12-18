// Trade grader view (grader.html) as Preact components: the editable deal table and the graded results.
// grader.js keeps parsing, values and grading, and hands this module a model: window.GraderView.deal(m) and .results(m).
// The table's inputs keep their data-id / data-f attributes; grader.js's change and click handlers on #dealtable act on them.
import {html,render,useRef,useLayoutEffect} from "../vendor/preact-htm.js";

const money=v=>v==null?"–":"$"+v.toFixed(1)+"M";
const sgn=v=>v==null?"–":(v>=-0.05?"+":"−")+"$"+Math.abs(v).toFixed(1)+"M";
const cls=v=>v>=0.05?"pos":v<=-0.05?"neg":"";
const Badge=({t,s})=>html`<img class="badge" src=${`img/badges/${t}.svg`} alt="" width=${s} height=${s} style=${`width:${s}px;height:${s}px`}/>`;
const YEARS=[2027,2028,2029,2030,2031,2032,2033];

// A <select> whose value is set once its options exist
function Sel({value,opts,...p}){
  const ref=useRef(null);useLayoutEffect(()=>{const v=value==null?"":String(value);if(ref.current&&ref.current.value!==v)ref.current.value=v});
  return html`<select ...${p} ref=${ref}>${opts.map(([v,l])=>html`<option value=${v}>${l}</option>`)}</select>`}
const TeamSel=({m,id,field,val})=>html`<${Sel} data-id=${id} data-f=${field} aria-label=${field==="from"?"From team":field==="to"?"To team":"Original team"} value=${val||""} opts=${[["","?"]].concat(m.CODES.map(c=>[c,c]))}/>`;

function What({m,a}){
  if(a.kind==="pick"){const pv=m.pickValue(a);
    return html`<div class="pickedit"><${Sel} data-id=${a.id} data-f="ptype" aria-label="Pick type" value=${a.swap?"s":a.round===2?"2":"1"} opts=${[["1","1st"],["2","2nd"],["s","1st swap"]]}/><${Sel} data-id=${a.id} data-f="year" aria-label="Draft year" value=${a.year||""} opts=${[["","Year?"]].concat(YEARS.map(y=>[y,y]))}/><input data-id=${a.id} data-f="protection" value=${a.protection||""} placeholder="Protection" aria-label="Protection"/><label class="sub" style="display:inline-flex;gap:4px;align-items:center">Orig.<${TeamSel} m=${m} id=${a.id} field="orig" val=${a.orig||a.from}/></label>${(a.count||1)>1?html`<span class="tag">×${a.count}</span>`:null}</div><div class="sub">${pv.src==="ledger"?html`<span class="tag" style="margin:0 4px 0 0">Ledger</span>`:html`<span class="tag" style="margin:0 4px 0 0">estimate</span>`}${pv.note}</div>`}
  if(a.p)return html`<b>${a.p.name}</b>${a.p.rookie?html`<span class="tag">rookie deal</span>`:null}${a.p.small?html`<span class="tag">small sample</span>`:null}<div class="sub">${a.p.yrs} yr${a.p.yrs===1?"":"s"} left · ${money(a.p.tot)} total</div>`;
  return html`<b>${a.name}</b><span class="tag">not in tracker</span>`}

function DealTable({m}){
  const rows=m.assets.map(a=>{const missing=!a.from||!a.to||a.from===a.to,v=m.assetVal(a);
    return html`<tr key=${a.id} class=${missing?"missing":""}><td><${What} m=${m} a=${a}/></td><td><${TeamSel} m=${m} id=${a.id} field="from" val=${a.from}/></td><td><${TeamSel} m=${m} id=${a.id} field="to" val=${a.to}/></td><td class="num">${a.kind==="pick"?"–":a.p?money(a.p.sal):html`<input data-id=${a.id} data-f="sal" inputmode="decimal" style="width:70px;text-align:right" value=${a.sal??""} placeholder="$M" aria-label="Salary in millions"/>`}</td><td class=${"num "+cls(v)}>${sgn(v)}</td><td><button class="x" data-del=${a.id} aria-label="Remove">×</button></td></tr>`});
  return html`<thead><tr><th>Player or pick</th><th>From</th><th>To</th><th class="num">2026-27</th><th class="num">Trade value</th><th></th></tr></thead><tbody>${rows.length?rows:html`<tr><td colspan="6" class="sub">Nothing found yet. Paste a trade above, or add players and picks here.</td></tr>`}</tbody>`}

const Li=({m,a})=>{const v=m.assetVal(a);return html`<li><span>${m.assetName(a)}</span><span class=${cls(v)}>${sgn(v)}</span></li>`};
function TeamCard({m,t}){
  const so=m.so;
  return html`<article class="card team"><div class="top"><${Badge} t=${t.team} s=${44}/><div><div class="name">${m.nick(t.team)}</div><div class="sub">${t.team} · ${t.net>=0?"gains":"loses"} ${money(Math.abs(t.net))} of trade value</div></div><div class=${"letter "+m.gclass(t.g)} aria-label=${"Grade "+t.g}>${t.g}</div></div>
    <div class="moves"><div><h3>Gets</h3><ul>${t.gets.length?t.gets.map(a=>html`<${Li} m=${m} a=${a}/>`):html`<li class="sub">Nothing</li>`}</ul></div><div><h3>Gives</h3><ul>${t.gives.length?t.gives.map(a=>html`<${Li} m=${m} a=${a}/>`):html`<li class="sub">Nothing</li>`}</ul></div></div>
    <dl class="kv"><dt>This season's surplus change</dt><dd class=${cls(t.y1)}>${sgn(t.y1)}</dd><dt>Salary out / in</dt><dd>${money(t.O)} / ${money(t.I)}</dd><dt>Payroll after</dt><dd>${t.r.post==null?"–":money(t.r.post)}</dd>${t.fit?html`<dt>Play-style fit</dt><dd class=${t.fit.score>=1.5?"pos":t.fit.score<=-1.5?"neg":""}>${t.fit.label} (${t.fit.score>0?"+":""}${t.fit.score.toFixed(1)})</dd>`:null}${so==="wait"?html`<dt>Season odds</dt><dd class="sub">simulating…</dd>`:so?html`<div style="display:contents" dangerouslySetInnerHTML=${{__html:window.SimUI.rows(so,t.team)}}/>`:null}</dl>
    ${t.fit&&t.fit.reasons.length?html`<ul class="fitwhy">${t.fit.reasons.map(x=>html`<li class=${x.good?"pos":"neg"}>${x.good?"+":"−"} ${x.text}</li>`)}</ul>`:null}
    <p class=${"rule "+(t.r.ok?"ok":"bad")}><b>${t.r.ok?"Works":"Doesn't work"}.</b> ${t.r.how}${t.r.hard?" "+t.r.hard:""}</p></article>`}

function Results({m}){
  const T=m.G.teams;
  if(T.length<2)return m.assets.length?html`<div class="card"><p class="sub">Every player and pick needs a From and a To team before the deal can be graded. The rows marked in orange are missing one.</p></div>`:null;
  const {legal,headline,vt,nick}=m,top=T[0],bot=T[T.length-1],G=m.G;
  return html`<div class="verdict"><p class="line">${headline}${top.net-bot.net<4?"":` by ${money(top.net)}`}</p>
    <p class=${"legal "+(legal?"ok":"bad")}><b>${legal?"Legal under the CBA salary rules.":"Not legal as reported."}</b> ${legal?(T.some(t=>t.r.hard)?"It does hard-cap "+T.filter(t=>t.r.hard).map(t=>nick(t.team)).join(" and ")+".":"No team needs more than the standard rules."):"Salary doesn't match for "+T.filter(t=>!t.r.ok).map(t=>nick(t.team)).join(" and ")+"; a real version would need more salary or a trade exception."}${G.skipped?` ${G.skipped} item${G.skipped>1?"s":""} still need${G.skipped>1?"":"s"} a team and ${G.skipped>1?"aren't":"isn't"} counted.`:""}</p>
    <div class="shareline" id="vline">${vt}</div></div>
  <div class="grades">${T.map(t=>html`<${TeamCard} m=${m} t=${t}/>`)}</div>`}

window.GraderView={
  deal(m){const el=document.getElementById("dealtable");if(el)render(html`<${DealTable} m=${m}/>`,el)},
  results(m){const el=document.getElementById("results");if(el)render(html`<${Results} m=${m}/>`,el)}};
// grader.js may have drawn before this module loaded
if(window.__gvPending){const p=window.__gvPending;window.__gvPending=null;if(p.deal)window.GraderView.deal(p.deal);if(p.results)window.GraderView.results(p.results)}
