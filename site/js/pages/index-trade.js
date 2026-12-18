// Trade machine view (index.html#trade) as Preact components. index.js keeps the data, the rules and the state (tr, suggestions,
// trade board) and hands this module a model each time something changes: window.TradeMachineView.render(model).
// Buttons keep their ids (#suggest, #saveTrade, #tradeImg, [data-open], [data-del]); index.js's click handler acts on them.
import {html,render,useRef,useLayoutEffect} from "../vendor/preact-htm.js";

const money=v=>v==null?"–":"$"+v.toFixed(1)+"M";
const sgn=v=>v==null?"–":(v>=0?"+":"−")+"$"+Math.abs(v).toFixed(1)+"M";
const cls=v=>v==null?"":v>=0?"pos":"neg";
const fitCls=s=>s>=1.5?"pos":s<=-1.5?"neg":"";
const fitTxt=f=>f?`${f.label} (${f.score>0?"+":""}${f.score.toFixed(1)})`:"–";
const Badge=({t,s,style})=>html`<img class="badge" src=${`img/badges/${t}.svg`} alt="" width=${s} height=${s} style=${`width:${s}px;height:${s}px;object-fit:contain`+(style?";"+style:"")}/>`;
const label=p=>p.pick?p.name+" pick":p.name;

// A team <select>: the value is set after the options exist (the first option can be disabled)
function TeamSelect({side,team,other,teams,tname,onPick}){
  const ref=useRef(null);useLayoutEffect(()=>{if(ref.current&&ref.current.value!==team)ref.current.value=team});
  return html`<select ref=${ref} data-side=${side} aria-label=${`Team ${side.toUpperCase()}`} onChange=${e=>onPick(e.target.value)}>${teams.map(k=>html`<option value=${k} disabled=${k===other}>${tname(k)}</option>`)}</select>`}

function Side({m,side}){
  const team=m.tr[side],other=m.tr[side==="a"?"b":"a"],out=m.tr.out[team]||new Set(),c=m.caps[team];
  const tick=(name,on)=>m.act.toggle(side,name,on);
  const pa=m.pickAssets(team);
  return html`<div class="tside"><div class="thead"><${Badge} t=${team} s=${36}/><${TeamSelect} side=${side} team=${team} other=${other} teams=${m.teams} tname=${m.tname} onPick=${v=>m.act.team(side,v)}/></div><p class="sub">${m.status(c,c.payroll)} · payroll ${money(c.payroll)}</p><div class="tcols"><span>Sends out</span><span class="num">2026-27</span><span class="num">Trade value</span></div><div class="tlist">
  ${m.roster(team).map(p=>html`<label key=${"p"+p.name} class=${"trow"+(out.has(p.name)?" on":"")}><input type="checkbox" data-side=${side} data-name=${p.name} checked=${out.has(p.name)} onChange=${e=>tick(p.name,e.target.checked)}/><span class="tn">${p.name}${p.rookie?html` <span class="chip">rookie</span>`:null}${p.small?html` <span class="chip warn">small</span>`:null}</span><span class="num">${money(p.sal)}</span><span class=${"num "+cls(p.tv)}>${sgn(p.tv)}</span></label>`)}
  ${pa.length?html`<div class="tcols" style="margin-top:8px"><span>Draft picks</span><span></span><span class="num">Value</span></div>${pa.map(p=>html`<label key=${"k"+p.id} class=${"trow"+(out.has(p.id)?" on":"")} title=${p.notes||""}><input type="checkbox" data-side=${side} data-name=${p.id} checked=${out.has(p.id)} onChange=${e=>tick(p.id,e.target.checked)}/><span class="tn">${p.name}${p.p<0.995?html` <span class="chip">${Math.round(p.p*100)}% conveys</span>`:null}</span><span class="num">pick</span><span class=${"num "+cls(p.tv)}>${sgn(p.tv)}</span></label>`)}`:null}</div></div>`}

function Result({m,s}){
  const so=m.so;
  return html`<div class="tres"><div class="thead"><${Badge} t=${s.team} s=${28}/><b>${m.tname(s.team)}</b></div>
    <p class="sub">Gets: ${s.ins.length?s.ins.map(label).join(", "):"nothing"}</p>
    <dl class="kv"><dt>Trade value change</dt><dd class=${cls(s.dv)}>${sgn(s.dv)}</dd><dt>This season's surplus change</dt><dd class=${cls(s.dyr)}>${sgn(s.dyr)}</dd><dt>Salary out / in</dt><dd>${money(s.O)} / ${money(s.I)}</dd><dt>Payroll after</dt><dd>${money(s.r.post)}</dd><dt>Cap position</dt><dd>${s.before}${s.after!==s.before?" → "+s.after:""}</dd>${s.fit?html`<dt>Play-style fit</dt><dd class=${fitCls(s.fit.score)}>${fitTxt(s.fit)}</dd>`:null}${so==="wait"?html`<dt>Season odds</dt><dd class="sub">simulating…</dd>`:so?html`<div style="display:contents" dangerouslySetInnerHTML=${{__html:window.SimUI.rows(so,s.team)}}/>`:null}</dl>
    ${s.fit&&s.fit.reasons.length?html`<ul class="fitwhy">${s.fit.reasons.map(x=>html`<li class=${x.good?"pos":"neg"}>${x.good?"+":"−"} ${x.text}</li>`)}</ul>`:null}
    <p class=${"verdict "+(s.r.ok?"pos":"neg")}>${s.r.ok?"✓ Salary works":"✗ Salary doesn't work"}</p><p class="sub">${s.r.how}${s.r.hard?" "+s.r.hard:""}</p>${s.stp?html`<p class="verdict neg">✗ ${s.stp}</p>`:null}</div>`}

function Board({m}){
  const rows=m.board.filter(t=>m.caps[t.a]&&m.caps[t.b]);
  return html`<div class="hcard"><h4>Trade board</h4><p class="sub">Trades saved by anyone with this page, newest first. Values are re-scored with today's data when you open one.</p>${rows.length?rows.map(t=>html`<div class="idea"><span><${Badge} t=${t.a} s=${22}/> ${t.a} send <b>${(t.labelA||[]).join(", ")||"nothing"}</b> · <${Badge} t=${t.b} s=${22}/> ${t.b} send <b>${(t.labelB||[]).join(", ")||"nothing"}</b> <span class="sub">· ${t.legal?"legal":"not legal"}, ${t.verdict||""}</span></span><span style="display:flex;gap:6px"><button class="btn" data-open=${t.id}>Open</button>${m.UID&&t.by===m.UID?html`<button class="btn" data-del=${t.id}>Delete</button>`:null}</span></div>`):html`<p class="sub">Nothing saved yet.</p>`}</div>`}

function TradeMachine({m}){
  const sugOn=m.sugg&&m.sugg.key===m.tr.a+"|"+m.tr.b;
  return html`<div class="sectionhead"><h3>Trade machine</h3><p>Tick players each team sends out, or let it find one. Values use the contracts' full remaining years.</p></div>
  <div style="display:flex;gap:12px;align-items:center;flex-wrap:wrap"><button class="btn" id="suggest">${sugOn&&m.sugg.i>=0?"Suggest another":"Suggest a trade"}</button>${sugOn&&m.sugg.msg?html`<span class="sub">${m.sugg.msg}</span>`:html`<span class="sub">Finds legal trades where each team gains something. Tick a player first to build around him.</span>`}</div>
  <div class="tgrid"><${Side} m=${m} side="a"/><${Side} m=${m} side="b"/></div>
  ${m.empty?html`<div class="card"><p class="sub">Tick at least one player to build a trade.</p></div>`:html`<div class=${"tverdict "+(m.legal?"ok":"bad")}><b>${m.legal?"Legal under the CBA salary and pick rules.":"Not legal as built."}</b> ${m.win}</div><div class="tgrid"><${Result} m=${m} s=${m.sa}/><${Result} m=${m} s=${m.sb}/></div>
  <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap"><button class="btn primary" id="shareTrade">Share card</button>${m.DB?html`<button class="btn" id="saveTrade">Save to trade board</button>`:null}${m.DL?html`<button class="btn" id="tradeImg">Download verdict image</button>`:null}<span class="sub" id="saveMsg">${m.saveMsg}</span></div>`}
  ${m.DB?html`<${Board} m=${m}/>`:null}
  <p class="sub" style="max-width:80ch">Trade value adds up each remaining contract year: projected Win Shares (with an aging curve) × a price per Win Share that grows 7% a year with the cap, minus salary, with later years discounted 8% a year. Salary rules: 2023 CBA Article VII 6(j) and 2(e), using 2026-27 cap $164.96M, tax $200.43M, aprons $209.02M / $221.69M. Payroll is Spotrac total cash, so teams near an apron can differ from the official figure. Picks are valued from a slot curve fit on recent drafts, with each team’s finish simulated 5,000 times. The Stepien rule (no first-round pick in two straight future drafts) is checked. Play-style fit (−10 to +10) asks whether incoming players fill roles the team is short on, such as shooting, shot creation or rim protection, without doubling up on what it already has, and nets out the roles the outgoing players were filling. It comes from NBA.com play-type and tracking data and is separate from trade value; suggestions weigh both. Playoff odds, title odds and projected wins come from the <a href="sim.html">Season sim</a>: the rest of the season played 2,000 times with and without the trade, same luck both ways, so the change is the trade. Not modeled: frozen picks for teams over the second apron, cash, trade exceptions, options, and the 2-month re-trade rule.</p>`}

window.TradeMachineView={render(m){const el=document.getElementById("trade-view");if(el)render(html`<${TradeMachine} m=${m}/>`,el)}};
// index.js may have drawn before this module loaded
if(window.__tmPending){const m=window.__tmPending;window.__tmPending=null;window.TradeMachineView.render(m)}
