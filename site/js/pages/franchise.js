// Franchise mode page (franchise.html): Preact + htm components over the engine in franchise-engine.js.
// The game is one object, mutated by engine calls through act(), saved to localStorage after every action.
import { html, render, useState, useMemo, useEffect } from "../vendor/preact-htm.js";
import * as E from "./franchise-engine.js";

const SAVE = "franchise.v1";
const NICK = {ATL:"Hawks",BOS:"Celtics",BRK:"Nets",CHO:"Hornets",CHI:"Bulls",CLE:"Cavaliers",DAL:"Mavericks",DEN:"Nuggets",DET:"Pistons",GSW:"Warriors",HOU:"Rockets",IND:"Pacers",LAC:"Clippers",LAL:"Lakers",MEM:"Grizzlies",MIA:"Heat",MIL:"Bucks",MIN:"Timberwolves",NOP:"Pelicans",NYK:"Knicks",OKC:"Thunder",ORL:"Magic",PHI:"76ers",PHO:"Suns",POR:"Trail Blazers",SAC:"Kings",SAS:"Spurs",TOR:"Raptors",UTA:"Jazz",WAS:"Wizards"};
const MODE = { contend: "Contending: wants win-now help, cool on picks", rebuild: "Rebuilding: wants young players and picks", middle: "In the middle: takes good value either way" };
const $m = v => (v < 0 ? "−" : "") + "$" + Math.abs(v).toFixed(1) + "M";
const Badge = ({ t, s = 22 }) => html`<img src=${"img/badges/" + t + ".svg"} alt="" width=${s} height=${s} style=${{ width: s + "px", height: s + "px", verticalAlign: "middle" }} />`;
const Ovr = ({ r }) => { const o = E.ovr(r); return html`<span class=${"ovr" + (o >= 75 ? " hi" : o < 55 ? " lo" : "")}>${o}</span>`; };
const fetchText = n => fetch("data/" + n).then(r => (r.ok ? r.text() : "")).catch(() => "");

function load() { try { const s = localStorage.getItem(SAVE); return s ? JSON.parse(s) : null; } catch (e) { return null; } }
function save(G) { try { G ? localStorage.setItem(SAVE, JSON.stringify(G)) : localStorage.removeItem(SAVE); } catch (e) { /* storage full or blocked: the game still runs */ } }

function App() {
  const [base, setBase] = useState(null), [err, setErr] = useState(""), [G, setG] = useState(load), [, bump] = useState(0);
  const [tab, setTab] = useState("office"), [msg, setMsg] = useState("");
  useEffect(() => { E.loadBase(fetchText).then(setBase).catch(e => setErr(e.message)); }, []);
  if (!window.CBA) return html`<section class="card"><p class="msg">The cap rules didn't load. Refresh to try again.</p></section>`;
  // act(fn): run an engine step, keep its message (if any), save, redraw
  const act = fn => { const m = fn(G); setMsg(typeof m === "string" ? m : ""); save(G); bump(x => x + 1); };
  if (!G) {
    if (err) return html`<section class="card"><p class="msg">${err} Refresh to try again.</p></section>`;
    if (!base) return html`<section class="card"><p class="sub">Loading the league…</p></section>`;
    return html`<${Start} onStart=${(t, yrs) => { const g = E.newGame(base, t, yrs, (Date.now() % 2147483647) | 0); save(g); setTab("office"); setMsg(""); setG(g); }} />`;
  }
  const reset = () => { if (confirmReset()) { save(null); setG(null); } };
  return html`
    <${Header} G=${G} />
    <div class="tabs" role="tablist">
      ${[["office", "Front office"], ["roster", "Roster"], ["trade", "Trade"], ["league", "League"], ["history", "History"]].map(([k, l]) =>
        html`<button class="tab" role="tab" aria-selected=${tab === k} onClick=${() => { setTab(k); setMsg(""); }}>${l}</button>`)}
    </div>
    ${msg && html`<p class="msg" role="status">${msg}</p>`}
    ${tab === "office" && html`<${Office} G=${G} act=${act} go=${setTab} />`}
    ${tab === "roster" && html`<${Roster} G=${G} act=${act} />`}
    ${tab === "trade" && html`<${Trade} G=${G} act=${act} />`}
    ${tab === "league" && html`<${League} G=${G} />`}
    ${tab === "history" && html`<${History} G=${G} />`}
    <p class="note">Ratings (OVR) blend this season's win shares per 48 minutes (pulled toward average for players with few minutes) with minutes per game, and move each summer on an age curve plus luck. Rookies' real talent is hidden behind a scouting grade. Cap lines are this season's and next season's, then +7% a year; salary matching, aprons, hard caps, the tax and the Stepien rule use the site's shared CBA rules. Saved in this browser only.
      ${" "}<button class="btn ghost sm" onClick=${reset}>Start over</button></p>`;
}
// A plain confirm would block the page; a second tap within 4 seconds confirms instead
let armed = 0;
function confirmReset() { const now = Date.now(); if (now - armed < 4000) return true; armed = now; alertOnce(); return false; }
function alertOnce() { const b = document.querySelector(".note .btn"); if (b) { b.textContent = "Tap again to erase this game"; setTimeout(() => { b.textContent = "Start over"; }, 4000); } }

function Start({ onStart }) {
  let saved = ""; try { saved = localStorage.getItem("myTeam") || ""; } catch (e) { /* no storage */ }
  const [t, setT] = useState(NICK[saved] ? saved : ""), [yrs, setYrs] = useState(5);
  return html`<section class="card">
    <h2>Pick your team</h2>
    <p class="sub">You start today, with the ${E.SEASON(0)} season under way and every real contract, pick and protection on the books.</p>
    <div class="teams">${E.TEAMS.map(x => html`<button aria-pressed=${t === x} onClick=${() => setT(x)}><${Badge} t=${x} s=${36} />${NICK[x]}</button>`)}</div>
    <div class="row"><label>Seasons <select value=${yrs} onChange=${e => setYrs(+e.target.value)}>${[3, 5, 8].map(n => html`<option value=${n}>${n} (through ${E.SEASON(n - 1)})</option>`)}</select></label>
      <button class="btn" disabled=${!t} onClick=${() => onStart(t, yrs)}>${t ? `Take over the ${NICK[t]}` : "Pick a team"}</button></div>
  </section>`;
}

function Header({ G }) {
  const t = G.user, si = G.si, L = E.lines(G, si), pay = E.payrollFilled(G, t, si), R = E.ratings(G), rank = E.TEAMS.slice().sort((a, b) => R[b] - R[a]).indexOf(t) + 1;
  const T = G.teams[t], last = T.hist[T.hist.length - 1], hard = T.hard[si];
  const phaseIdx = E.PHASES.findIndex(p => p[0] === G.phase), pct = v => Math.min(100, (v / (L.apron2 * 1.12)) * 100);
  return html`<section class="card">
    <div class="top"><${Badge} t=${t} s=${44} /><div><b>${NICK[t]}</b><div class="mut" style="font-size:13px">${G.ended ? "Run complete" : (G.phase === "season" ? "" : "Offseason before ") + E.SEASON(si)} · season ${Math.min(si + 1, G.years)} of ${G.years}</div></div>
      <div class="r">${last ? html`Last season <b>${last.w}-${last.l}</b>, ${last.result}` : html`Now <b>${T.w}-${T.l}</b>`}<br/>Projected <b>${E.projWins(R[t])} wins</b>, ${rank}${["st", "nd", "rd"][rank - 1] || "th"} in the league</div></div>
    ${!G.ended && html`<div class="steps">${E.PHASES.map(([k, l], i) => html`<span class=${i === phaseIdx ? "on" : i < phaseIdx ? "done" : ""}>${l}</span>`)}</div>`}
    <div class="tiles">
      <div class="tile"><div class="l">Payroll ${E.SEASON(si)}</div><div class="v">${$m(pay)}</div><div class="d">${E.status(G, t, si)}${hard ? html` <span class="chip w">hard cap</span>` : ""}</div></div>
      <div class="tile"><div class="l">Cap space</div><div class="v">${$m(Math.max(0, L.cap - pay))}</div><div class="d">cap ${$m(L.cap)}</div></div>
      <div class="tile"><div class="l">To the tax</div><div class="v ${pay > L.tax ? "neg" : ""}">${$m(L.tax - pay)}</div><div class="d">tax line ${$m(L.tax)}</div></div>
      <div class="tile"><div class="l">Roster</div><div class="v">${E.roster(G, t).length}</div><div class="d">13 to 15 players</div></div>
    </div>
    <div class="capbar" aria-hidden="true"><i style=${{ width: pct(pay) + "%" }}></i>
      ${[["Cap", L.cap], ["Tax", L.tax], ["1st", L.apron1], ["2nd", L.apron2]].map(([n, v]) => html`<u style=${{ left: pct(v) + "%" }}><span>${n}</span></u>`)}</div>
  </section>`;
}

// ---------- the current phase ----------
function Office({ G, act, go }) {
  if (G.ended) return html`<${Final} G=${G} />`;
  if (G.phase === "season") return html`<${SeasonPanel} G=${G} act=${act} />`;
  if (G.phase === "draft") return html`<${Draft} G=${G} act=${act} />`;
  if (G.phase === "resign") return html`<${Resign} G=${G} act=${act} />`;
  if (G.phase === "fa") return html`<${FreeAgency} G=${G} act=${act} />`;
  return html`<section class="card"><h2>Trades and final touches</h2>
    <p class="sub">Free agency is done. Make trades on the Trade tab, waive players on the Roster tab, then start the season. Empty spots below 13 fill with minimum-salary players.</p>
    <${AiMoves} G=${G} />
    <div class="row"><button class="btn ghost" onClick=${() => go("trade")}>Open the trade desk</button>
      <button class="btn" onClick=${() => act(E.startSeason)}>Start the ${E.SEASON(G.si)} season</button></div></section>`;
}
function AiMoves({ G }) {
  const items = G.log.filter(l => l.si === G.si && /^Trade:/.test(l.text)).slice(0, 4);
  return items.length ? html`<h3>Around the league</h3><ul class="log">${items.map(l => html`<li>${l.text}</li>`)}</ul><p></p>` : null;
}
function SeasonPanel({ G, act }) {
  const R = E.ratings(G), order = E.TEAMS.slice().sort((a, b) => R[b] - R[a]);
  return html`<section class="card"><h2>${G.si === 0 ? "Finish the season" : "Play the season"}</h2>
    <p class="sub">${G.si === 0 ? `The ${E.SEASON(0)} season picks up from today's records.` : "Your roster is set."} Injuries and luck are part of it: projections miss by a few wins either way.</p>
    <div class="grid2"><div><h3>Top contenders</h3><table><tbody>${order.slice(0, 6).map(t => html`<tr class=${t === G.user ? "me" : ""}><td class="l"><${Badge} t=${t} /> ${NICK[t]}</td><td>${E.projWins(R[t])} W</td></tr>`)}</tbody></table></div>
      <div><h3>Your rotation</h3><table><tbody>${E.roster(G, G.user).slice(0, 6).map(p => html`<tr><td class="l">${p.name}<small>${p.pos} · ${p.age}</small></td><td><${Ovr} r=${p.r} /></td></tr>`)}</tbody></table></div></div>
    <p></p><button class="btn" onClick=${() => act(E.playSeason)}>Play the ${E.SEASON(G.si)} season</button></section>`;
}
function Draft({ G, act }) {
  const d = G.draft, o = E.onClock(G), mine = d.order.filter(x => x.owner === G.user && x.slot > (d.order[d.next] || {}).slot - 1);
  const board = E.draftBoard(G).slice(0, 30), myTurn = o && o.owner === G.user;
  return html`<section class="card"><h2>${d.year} draft</h2>
    <p class="sub">Lottery: ${d.lottery.map(x => html`<span>${x.slot}. <${Badge} t=${x.t} s=${16} /> ${x.t}${x.from > x.slot ? html` <span class="pos">(from ${x.from})</span>` : ""}  </span>`)}</p>
    <p>${o ? html`On the clock: <b>No. ${o.slot}</b> <${Badge} t=${o.owner} /> ${NICK[o.owner]}${o.via ? html` <span class="mut">(via ${o.via}${o.note ? ", " + o.note : ""})</span>` : ""}` : "Draft complete."}
      ${mine.length ? html`<br/><span class="mut">Your picks: ${mine.map(x => "No. " + x.slot).join(", ")}</span>` : html`<br/><span class="mut">You have no picks left this year.</span>`}</p>
    <div class="row">${!myTurn && html`<button class="btn" onClick=${() => act(E.simToUser)}>${mine.length ? "Sim to my pick" : "Sim the draft"}</button>`}
      <button class="btn ghost" onClick=${() => act(E.simDraft)}>Auto-draft the rest</button></div>
    <div class="grid2" style="margin-top:12px"><div><h3>Big board</h3><div class="wrap"><table><thead><tr><th class="l">Prospect</th><th>Age</th><th>Scout</th><th></th></tr></thead><tbody>
      ${board.map(x => html`<tr><td class="l">${x.rank}. ${x.name}<small>${x.pos} · ${x.school}</small></td><td>${x.age}</td><td>${x.grade}</td>
        <td>${myTurn && html`<button class="btn sm" onClick=${() => act(g => E.makePick(g, x.id))}>Draft</button>`}</td></tr>`)}</tbody></table></div></div>
      <div><h3>Picks so far</h3><ul class="log">${d.picks.slice(-12).reverse().map(p => html`<li class=${p.team === G.user ? "me" : ""}><b>${p.slot}.</b> <${Badge} t=${p.team} s=${16} /> ${p.name} <span class="mut">${p.pos}, ${p.school}${p.stashed ? ", stashed" : ""}</span></li>`)}</ul></div></div>
  </section>`;
}
function Resign({ G, act }) {
  const opts = E.myOptions(G), exp = E.myExpiring(G), si = G.si, L = E.lines(G, si);
  return html`<section class="card"><h2>Re-sign your players</h2>
    <p class="sub">You hold Bird rights on your own free agents, so you can go over the cap to keep them. Anyone you don't re-sign hits the open market, where other teams can sign them. Asking prices assume the ${E.SEASON(si)} cap of ${$m(L.cap)}.</p>
    ${opts.length > 0 && html`<h3>Team options</h3><table><tbody>${opts.map(p => html`<tr><td class="l">${p.name}<small>${p.pos} · ${p.age}</small></td><td><${Ovr} r=${p.r} /></td><td>${$m(E.salary(p, si))}</td>
      <td><button class="btn sm ghost" onClick=${() => act(g => E.declineOption(g, p.id))}>Decline</button></td></tr>`)}</tbody></table><p class="sub">Options you don't decline are kept.</p>`}
    <h3>Expiring contracts</h3>
    ${exp.length ? html`<div class="wrap"><table><thead><tr><th class="l">Player</th><th>OVR</th><th>Asks</th><th></th></tr></thead><tbody>${exp.map(p => html`<tr><td class="l">${p.name}<small>${p.pos} · ${p.age}${p.rookie ? " · rookie deal" : ""}</small></td><td><${Ovr} r=${p.r} /></td>
      <td>${$m(p.fa.ask)} × ${p.fa.yrs}</td><td><button class="btn sm" onClick=${() => act(g => E.resign(g, p.id))}>Re-sign</button> <button class="btn sm ghost" onClick=${() => act(g => E.letGo(g, p.id))}>Let go</button></td></tr>`)}</tbody></table></div>`
      : html`<p class="sub">No one left to decide on.</p>`}
    <p></p><button class="btn" onClick=${() => act(E.startFA)}>Open free agency</button></section>`;
}
function FreeAgency({ G, act }) {
  const room = E.signingRoom(G, G.user), pool = E.faPool(G).slice(0, 40), [amt, setAmt] = useState({});
  return html`<section class="card"><h2>Free agency · day ${G.fa.day} of 4</h2>
    <p class="sub">You can offer: ${room.exceptions.map(e => html`<span class="chip">${e.label} ${$m(e.max)}</span>`)}. Contenders get a discount of up to 12%. Each day the other teams sign their targets and unsigned players lower their price. Using the non-taxpayer MLE hard-caps you at the 1st apron; the taxpayer MLE at the 2nd.</p>
    <div class="row"><button class="btn" onClick=${() => act(E.faDay)} disabled=${G.fa.day > 4}>Next day</button><button class="btn ghost" onClick=${() => act(E.endFA)}>End free agency</button></div>
    <div class="wrap" style="margin-top:10px"><table><thead><tr><th class="l">Free agent</th><th>OVR</th><th class="hide-s">Age</th><th>Asks</th><th>Offer ($M/yr)</th></tr></thead><tbody>
      ${pool.map(p => { const v = amt[p.id] ?? p.fa.ask; return html`<tr><td class="l">${p.name}<small>${p.pos}${p.fa.from ? " · was " + p.fa.from : ""}</small></td><td><${Ovr} r=${p.r} /></td><td class="hide-s">${p.age}</td><td>${$m(p.fa.ask)} × ${p.fa.yrs}</td>
        <td><input type="number" step="0.5" min="0" aria-label=${"Offer to " + p.name} value=${v} onInput=${e => setAmt({ ...amt, [p.id]: +e.target.value })} />
          <button class="btn sm" onClick=${() => act(g => E.offer(g, p.id, +v, p.fa.yrs) || `${p.name} signed with you.`)}>Offer</button></td></tr>`; })}
    </tbody></table></div></section>`;
}
function Final({ G }) {
  const s = E.score(G), h = G.teams[G.user].hist, [canShare, setCan] = useState(!!window.ShareCard);
  // Share cards (js/sharecard.js) load only on this screen; without them the button stays hidden
  useEffect(() => { if (!window.ShareCard) import("../sharecard.js").then(() => setCan(!!window.ShareCard)).catch(() => {}); }, []);
  const share = () => window.ShareCard.open({ kind: "FRANCHISE MODE", title: `My ${NICK[G.user]} run: ${s.grade}`, teams: [G.user],
    stats: [{ k: "Record", v: `${s.wins}-${s.games - s.wins}` }, { k: "Titles", v: String(s.titles) }, { k: "Tax paid", v: $m(s.tax) }, { k: "Grade", v: s.grade }],
    lines: h.slice(-6).map(x => `${E.SEASON(x.si)}: ${x.w}-${x.l}, ${x.result}`), verdict: `${h.length} seasons as GM`, verdictGood: s.total >= 25,
    url: location.href.split("#")[0], filename: "franchise-" + G.user });
  return html`<section class="card"><h2>Your run is over</h2>
    <h3>Front-office grade: ${s.grade}</h3>
    <p>${s.wins}-${s.games - s.wins} over ${h.length} seasons, ${s.titles} title${s.titles === 1 ? "" : "s"}, ${$m(s.tax)} in luxury tax.</p>
    <${HistTable} G=${G} />
    ${canShare && html`<p></p><button class="btn" onClick=${share}>Share my run</button>`}</section>`;
}

// ---------- roster ----------
function Roster({ G, act }) {
  const si = G.si, seasons = [0, 1, 2, 3].map(k => si + k), ps = E.roster(G, G.user), [sure, setSure] = useState("");
  return html`<section class="card"><h2>Roster and contracts</h2>
    <p class="sub">Sorted by OVR; the top ten get the minutes. "TO"/"PO" marks a team or player option. Waiving keeps his salary on your books as dead money.</p>
    <div class="wrap"><table><thead><tr><th class="l">Player</th><th>OVR</th><th>Age</th>${seasons.map(s => html`<th>${E.SEASON(s)}</th>`)}<th></th></tr></thead><tbody>
      ${ps.map(p => html`<tr><td class="l">${p.name}<small>${p.pos || "–"}${p.drafted ? " · drafted " + p.drafted : ""}</small></td><td><${Ovr} r=${p.r} /></td><td>${p.age}</td>
        ${seasons.map(s => html`<td>${E.salary(p, s) ? $m(E.salary(p, s)) : html`<span class="mut">–</span>`}${p.opt[s] ? html`<span class="chip">${p.opt[s]}</span>` : ""}</td>`)}
        <td>${G.phase !== "season" && !G.ended && (sure === p.id ? html`<button class="btn sm" onClick=${() => { setSure(""); act(g => E.waive(g, p.id)); }}>Confirm</button>` : html`<button class="btn sm ghost" onClick=${() => setSure(p.id)}>Waive</button>`)}</td></tr>`)}
      ${seasons.some(s => G.teams[G.user].dead[s]) && html`<tr><td class="l mut">Dead money</td><td></td><td></td>${seasons.map(s => html`<td class="neg">${G.teams[G.user].dead[s] ? $m(G.teams[G.user].dead[s]) : ""}</td>`)}<td></td></tr>`}
      <tr><td class="l"><b>Total</b></td><td></td><td></td>${seasons.map(s => html`<td><b>${$m(E.payroll(G, G.user, s))}</b></td>`)}<td></td></tr>
    </tbody></table></div>
    <h3 style="margin-top:14px">Draft picks</h3><p class="sub">${E.teamPicks(G, G.user).map(pk => html`<span class="chip">${E.pickLabel(pk)}</span>`)}</p></section>`;
}

// ---------- trades ----------
function Trade({ G, act }) {
  const others = E.TEAMS.filter(t => t !== G.user), [other, setOther] = useState(others[0]);
  const [give, setGive] = useState({ players: [], picks: [] }), [get, setGet] = useState({ players: [], picks: [] });
  const ev = useMemo(() => E.evaluateTrade(G, other, give, get), [G, other, give, get, G.si, G.phase, G.log.length]);
  const ctr = useMemo(() => (ev.ok && !ev.accept && (give.players.length + give.picks.length + get.players.length + get.picks.length) ? E.counter(G, other, give, get) : null), [ev]);
  if (G.ended) return html`<section class="card"><p class="sub">The run is over.</p></section>`;
  const toggle = (side, set, kind, id) => set({ ...side, [kind]: side[kind].includes(id) ? side[kind].filter(x => x !== id) : side[kind].concat(id) });
  const clear = () => { setGive({ players: [], picks: [] }); setGet({ players: [], picks: [] }); };
  const Side = ({ t, side, set }) => html`<div><h3><${Badge} t=${t} /> ${t === G.user ? "You send" : NICK[t] + " send"}</h3>
    ${E.roster(G, t).map(p => html`<label class="pick"><input type="checkbox" checked=${side.players.includes(p.id)} onChange=${() => toggle(side, set, "players", p.id)} />
      <span><${Ovr} r=${p.r} /> ${p.name} <small>${p.age} · ${$m(E.salary(p, G.si))}${Object.keys(p.c).filter(k => +k > G.si).length ? " + " + Object.keys(p.c).filter(k => +k > G.si).length + " yr" : " expiring"}</small></span></label>`)}
    ${E.teamPicks(G, t).filter(pk => pk.year > G.draft?.year || G.phase === "season" || !G.draft || pk.year > 2026 + G.si).map(pk => html`<label class="pick"><input type="checkbox" checked=${side.picks.includes(pk.id)} onChange=${() => toggle(side, set, "picks", pk.id)} /><span>${E.pickLabel(pk)}</span></label>`)}</div>`;
  const ready = give.players.length + give.picks.length + get.players.length + get.picks.length > 0;
  return html`<section class="card"><h2>Trade desk</h2>
    <div class="row"><label>Trade with <select value=${other} onChange=${e => { setOther(e.target.value); setGet({ players: [], picks: [] }); }}>${others.map(t => html`<option value=${t}>${NICK[t]}</option>`)}</select></label>
      <span class="chip ${G.teams[other].mode === "contend" ? "g" : G.teams[other].mode === "rebuild" ? "w" : ""}">${G.teams[other].mode}</span></div>
    <p class="sub">${MODE[G.teams[other].mode]}. Salaries are ${E.SEASON(G.si)} amounts; both sides must pass the salary-matching rules.</p>
    ${ready && html`<${Verdict} G=${G} ev=${ev} ctr=${ctr} other=${other} onCounter=${() => ctr && ctr.give && setGive(ctr.give)}
      onDo=${() => { act(g => { const r = E.executeTrade(g, other, give, get); return r.ok && r.accept ? "Trade done." : "The trade fell through."; }); clear(); }} onClear=${clear} />`}
    <div class="grid2"><${Side} t=${G.user} side=${give} set=${setGive} /><${Side} t=${other} side=${get} set=${setGet} /></div></section>`;
}
function Verdict({ G, ev, ctr, other, onCounter, onDo, onClear }) {
  const cls = !ev.ok ? "b" : ev.accept ? "g" : "w";
  return html`<div class=${"verdict " + cls} aria-live="polite">
    ${ev.sides.map(s => html`<div style="font-size:13px"><b>${s.team === G.user ? "You" : s.team}</b>: ${$m(s.salaryOut)} out, ${$m(s.salaryIn)} in, payroll ${$m(s.payrollAfter)} (${s.statusAfter}). <span class=${s.match.ok ? "mut" : "neg"}>${s.match.how}</span>${s.match.ok && s.match.hard ? html` <span class="warn">${s.match.hard}</span>` : ""}</div>`)}
    ${ev.problems.length ? html`<p class="neg" style="margin:6px 0 0">${ev.problems.filter(p => !ev.sides.some(s => p.endsWith(s.match.how))).join(" ")}</p>` : ""}
    <p style="margin:8px 0 4px"><b>${ev.accept ? `${NICK[other]} would take it.` : `${NICK[other]} say no: they want about ${$m(ev.need)} more in trade value.`}</b>
      <span class="mut"> By a neutral read you ${ev.myView >= 0 ? "gain" : "give up"} ${$m(Math.abs(ev.myView))}.</span></p>
    ${ctr && ctr.label && html`<p style="margin:4px 0">Counter: add <b>${ctr.label}</b> and they'd do it. <button class="btn sm ghost" onClick=${onCounter}>Add it</button></p>`}
    ${ctr && ctr.none && html`<p class="mut" style="margin:4px 0">Nothing you could add alone gets this done.</p>`}
    <div class="row"><button class="btn" disabled=${!(ev.ok && ev.accept)} onClick=${onDo}>Make the trade</button><button class="btn ghost sm" onClick=${onClear}>Clear</button></div></div>`;
}

// ---------- league and history ----------
function League({ G }) {
  const last = G.hist[G.hist.length - 1], R = E.ratings(G), [mine, setMine] = useState(false);
  const rows = E.TEAMS.map(t => ({ t, w: last ? last.standings[t].w : G.teams[t].w, l: last ? last.standings[t].l : G.teams[t].l, proj: E.projWins(R[t]), mode: G.teams[t].mode, pay: E.payrollFilled(G, t, G.si) }));
  const conf = c => rows.filter(r => (c === "E") === E.EAST.has(r.t)).sort((a, b) => b.w - a.w || b.proj - a.proj);
  const logs = G.log.filter(l => !mine || l.team === G.user).slice(0, 60);
  return html`<section class="card"><h2>${last ? last.season + " final standings" : "Standings today"}</h2>
    <div class="grid2">${["E", "W"].map(c => html`<div class="wrap"><table><thead><tr><th class="l">${c === "E" ? "East" : "West"}</th><th>W-L</th><th>Next yr</th><th class="hide-s">Payroll</th></tr></thead><tbody>
      ${conf(c).map(r => html`<tr class=${r.t === G.user ? "me" : ""}><td class="l"><${Badge} t=${r.t} s=${18} /> ${r.t}<span class="chip ${r.mode === "contend" ? "g" : r.mode === "rebuild" ? "w" : ""} hide-s">${r.mode}</span></td><td>${r.w}-${r.l}</td><td>${r.proj}</td><td class="hide-s">${$m(r.pay)}</td></tr>`)}</tbody></table></div>`)}</div></section>
    <section class="card"><h2>Transactions</h2><label class="row" style="font-size:13px"><input type="checkbox" checked=${mine} onChange=${() => setMine(!mine)} /> Only my team</label>
      <ul class="log">${logs.map(l => html`<li><span class="mut">${E.SEASON(l.si)}</span> ${l.text}</li>`)}</ul></section>`;
}
function HistTable({ G }) {
  const h = G.teams[G.user].hist;
  return html`<div class="wrap"><table><thead><tr><th class="l">Season</th><th>W-L</th><th class="l">Result</th><th>Payroll</th><th>Tax</th><th class="l hide-s">Champion</th></tr></thead><tbody>
    ${h.map((x, i) => html`<tr><td class="l">${E.SEASON(x.si)}</td><td>${x.w}-${x.l}</td><td class="l">${x.result === "Champion" ? html`<b class="pos">Champion</b>` : x.result}</td><td>${$m(x.payroll)}</td><td>${x.taxBill ? $m(x.taxBill) : "–"}</td><td class="l hide-s">${G.hist[i] ? G.hist[i].champ : ""}</td></tr>`)}</tbody></table></div>`;
}
function History({ G }) {
  if (!G.hist.length) return html`<section class="card"><p class="sub">Play your first season to start the record book.</p></section>`;
  const s = E.score(G);
  return html`<section class="card"><h2>Your record</h2><p>Grade so far: <b>${s.grade}</b> · ${s.wins}-${s.games - s.wins} · ${s.titles} title${s.titles === 1 ? "" : "s"} · ${$m(s.tax)} tax paid</p><${HistTable} G=${G} /></section>
    <section class="card"><h2>League history</h2><div class="wrap"><table><thead><tr><th class="l">Season</th><th class="l">Champion</th><th class="l">Runner-up</th><th class="l hide-s">MVP</th><th class="l hide-s">Top rookie</th></tr></thead><tbody>
      ${G.hist.map(x => html`<tr><td class="l">${x.season}</td><td class="l"><${Badge} t=${x.champ} s=${18} /> ${NICK[x.champ]}</td><td class="l">${x.finals.find(t => t !== x.champ)}</td><td class="l hide-s">${x.mvp}</td><td class="l hide-s">${x.roy}</td></tr>`)}</tbody></table></div></section>`;
}

render(html`<${App} />`, document.getElementById("app"));
