// "Make a deal" on desk.html: the AI GMs pitch trades that clear the CBA, then haggle (counter, accept, walk away).
// Preact + htm from js/vendor (no build step). The engine is js/haggle.js; it runs in the browser and calls no AI.
// A finished deal can go on the trade board (window.deskBoard from desk.js) or to the AI GM chat for a take
// (window.deskAsk), which sends the deal's verified receipt so the chat grades fit and strategy, not cap math.
import { html, render, useState, useEffect, useMemo } from "../vendor/preact-htm.js";
import * as Hg from "../haggle.js";

const { money, sgn, nick } = Hg;
const cls = v => v >= 0 ? "pos" : "neg";
const badge = (t, s) => html`<img class="badge" src=${`img/badges/${t}.svg`} alt="" width=${s} height=${s} style=${`width:${s}px;height:${s}px`} />`;
const GOALS = [["balanced", "Best fit for my team"], ["win_now", "Win now"], ["rebuild", "Rebuild: youth and picks"], ["cut_salary", "Cut salary"]];
const STYLE = { hard: "Hard bargainer", fair: "Straight shooter", easy: "Wants to deal" };
const assetLabel = id => Hg.asset(id).name;
const assetMeta = id => { const x = Hg.asset(id); return x.kind === "pick" ? "pick" : money(x.sal); };

function Side({ team, ids, onRemove, onAdd, taken, label }) {
  const opts = Hg.assetsOf(team).filter(x => !taken.has(x.id));
  return html`<div class="side">
    <div class="sh">${badge(team, 22)}${label}</div>
    ${ids.length ? ids.map(id => html`<div class="prow"><span class="n">${assetLabel(id)}</span><span class="num">${assetMeta(id)}</span>
      <span class=${"num " + cls(Hg.asset(id).tv)}>${sgn(Hg.asset(id).tv)}</span>
      ${onRemove && html`<button class="x" type="button" aria-label=${"Remove " + assetLabel(id)} onClick=${() => onRemove(id)}>✕</button>`}</div>`)
      : html`<p class="why">Nobody yet.</p>`}
    ${onAdd && html`<select aria-label=${"Add to " + label} onChange=${e => { if (e.target.value) { onAdd(e.target.value); e.target.value = ""; } }}>
      <option value="">+ Add a player or pick</option>
      ${opts.map(x => html`<option value=${x.id}>${x.kind === "pick" ? x.name + " · pick" : x.name + " · " + money(x.sal)}</option>`)}
    </select>`}
  </div>`;
}

function Legality({ deal }) {
  const c = Hg.check(deal);
  if (c.empty) return html`<p class="why">Add something going each way.</p>`;
  const bad = [c.a, c.b].filter(x => !x.ok);
  return html`<div>
    <span class=${"ok " + (c.legal ? "pos" : "neg")}>${c.legal ? "✓ Clears the salary and pick rules" : "✗ Not legal as built"}</span>
    ${bad.map(x => html`<p class="why">${nick(x.team)}: ${x.stepien || x.how}</p>`)}
    ${c.legal && [c.a, c.b].filter(x => x.hard).map(x => html`<p class="why">${nick(x.team)}: ${x.hard}</p>`)}
  </div>`;
}

function DealCard({ fan, p, onNegotiate }) {
  const d = p.deal;
  return html`<article class="trade">
    <div class="th"><b>${badge(d.b, 18)} With the ${nick(d.b)}</b><span class="sub">${Hg.modeText[Hg.H.mode[d.b]]}</span></div>
    <div class="sides">
      <${Side} team=${fan} ids=${d.give} taken=${new Set()} label=${`${nick(fan)} send`} />
      <${Side} team=${d.b} ids=${d.get} taken=${new Set()} label=${`${nick(d.b)} send`} />
    </div>
    <div class="verdict">
      <span>Trade value <b class=${"num " + cls(p.tv)}>${sgn(p.tv)}</b> · this season <b class=${"num " + cls(p.now)}>${sgn(p.now)}</b></span>
      <p class="why" style="margin:4px 0 8px">${p.pitch}</p>
      <button class="btn" type="button" onClick=${() => onNegotiate(d)}>Negotiate this</button>
    </div>
  </article>`;
}

function Pitches({ fan, onNegotiate }) {
  const [goal, setGoal] = useState("balanced");
  const [partner, setPartner] = useState("");
  const [target, setTarget] = useState("");
  const [res, setRes] = useState(null);
  const [busy, setBusy] = useState(false);
  const teams = useMemo(() => Object.keys(Hg.NICK).filter(t => t !== fan && window.TradeCheck.CAPS[t]).sort((a, b) => nick(a).localeCompare(nick(b))), [fan]);
  const targets = useMemo(() => (partner ? Hg.roster(partner) : []).slice().sort((a, b) => b.tv - a.tv), [partner]);
  useEffect(() => { setRes(null); setPartner(""); setTarget(""); }, [fan]);
  const go = () => { setBusy(true); setRes(null);
    setTimeout(() => { try { setRes(Hg.propose(fan, { goal, partner: partner || null, target: target || null, limit: 4 })); } finally { setBusy(false); } }, 30); };
  return html`<div class="board">
    <div class="hg-controls">
      <label>What you want<select value=${goal} onChange=${e => setGoal(e.target.value)}>${GOALS.map(([v, l]) => html`<option value=${v}>${l}</option>`)}</select></label>
      <label>Call<select value=${partner} onChange=${e => { setPartner(e.target.value); setTarget(""); }}><option value="">Every team</option>${teams.map(t => html`<option value=${t}>${nick(t)}</option>`)}</select></label>
      ${partner && html`<label>Ask about<select value=${target} onChange=${e => setTarget(e.target.value)}><option value="">Anyone</option>${targets.map(x => html`<option value=${x.id}>${x.name} · ${money(x.sal)}</option>`)}</select></label>`}
      <button class="btn" type="button" disabled=${busy} onClick=${go}>${busy ? "Working the phones…" : "Pitch me trades"}</button>
      ${partner && html`<button class="btn ghost" type="button" onClick=${() => onNegotiate({ b: partner, give: [], get: target ? [target] : [] }, true)}>Make my own offer</button>`}
    </div>
    ${res && !res.length && html`<p class="sub">No legal deal clears their asking price with those settings. Try another goal or team.</p>`}
    ${res && res.map(p => html`<${DealCard} fan=${fan} p=${p} onNegotiate=${onNegotiate} />`)}
  </div>`;
}

function Room({ fan, start, onClose }) {
  const [sess] = useState(() => Hg.start(fan, start.b));
  const [offer, setOffer] = useState({ give: start.give.slice(), get: start.get.slice() });
  const [log, setLog] = useState([]);
  const [pending, setPending] = useState(null);   // the AI's counter waiting for an answer
  const [done, setDone] = useState(null);
  const [onBoard, setOnBoard] = useState(false);
  const b = start.b, per = Hg.persona(b);
  const deal = { a: fan, b, give: offer.give, get: offer.get };
  const taken = new Set(offer.give.concat(offer.get));
  const edit = (k, fn) => { if (done || sess.over) return; setPending(null); setOffer(o => ({ ...o, [k]: fn(o[k]) })); };
  const say = (who, text) => setLog(l => l.concat({ who, text }));
  const send = (o = offer) => {
    const r = Hg.respond(sess, o);
    say("me", `Offer: ${o.give.map(assetLabel).join(", ") || "nothing"} for ${o.get.map(assetLabel).join(", ") || "nothing"}.`);
    say("ai", r.line);
    if (r.type === "accept") setDone(o);
    else if (r.type === "counter") { setPending(r.counter); setOffer({ give: r.counter.give, get: r.counter.get }); }
  };
  const acceptCounter = () => { const o = { give: pending.give, get: pending.get }; say("me", "You've got a deal."); say("ai", "Done. Sending it to the league office."); setDone(o); setPending(null); };
  const final = done && { a: fan, b, give: done.give, get: done.get };
  const toBoard = () => { if (!window.deskBoard) return;
    window.deskBoard.add({ a: fan, b, sendsA: final.give.map(id => Hg.asset(id).pickId || Hg.asset(id).name), sendsB: final.get.map(id => Hg.asset(id).pickId || Hg.asset(id).name),
      title: `Deal with the ${nick(b)}`, why: `Negotiated with the ${nick(b)} AI GM in ${sess.round} round${sess.round === 1 ? "" : "s"}.` }); setOnBoard(true); };
  const take = () => window.deskAsk && window.deskAsk(`We just agreed this trade with the ${nick(b)}: we send ${final.give.map(assetLabel).join(", ")} and get ${final.get.map(assetLabel).join(", ")}. Give me your honest take: did we win it, how does it fit, and what's our next move?`, Hg.receipt(final));
  const tv = Hg.tvDelta(offer.get, offer.give), now = Hg.nowDelta(offer.get, offer.give);
  const left = Math.max(0, sess.patience);
  return html`<div class="board">
    <div class="hg-gm">
      ${badge(b, 40)}
      <div><b>${nick(b)} front office</b><div class="sub">${STYLE[per.style]} · ${Hg.modeText[Hg.H.mode[b]]}</div></div>
      <div class="hg-patience" role="img" aria-label=${`Patience: ${left} of ${per.patience}`}>${Array.from({ length: per.patience }, (_, i) => html`<span class=${i < left ? "on" : ""}></span>`)}<span class="sub">patience</span></div>
      <button class="btn ghost" type="button" onClick=${onClose}>Leave the call</button>
    </div>
    <div class="hg-log" aria-live="polite">
      <div class="msg ai"><div class="who-ai">${nick(b)} GM</div><div class="body">${start.opening || "You called. What are you thinking?"}</div></div>
      ${log.map(m => m.who === "me" ? html`<div class="msg me"><div class="body">${m.text}</div></div>` : html`<div class="msg ai"><div class="who-ai">${nick(b)} GM</div><div class="body">${m.text}</div></div>`)}
    </div>
    <article class=${"trade" + (pending ? " flash" : "")}>
      <div class="th"><b>${done ? "Agreed deal" : pending ? `${nick(b)} counter` : "Your offer"}</b><span class="sub">Trade value <span class=${cls(tv)}>${sgn(tv)}</span> · this season <span class=${cls(now)}>${sgn(now)}</span></span></div>
      <div class="sides">
        <${Side} team=${fan} ids=${offer.give} taken=${taken} label=${`${nick(fan)} send`} onRemove=${!done && (id => edit("give", l => l.filter(x => x !== id)))} onAdd=${!done && !sess.over && (id => edit("give", l => l.concat(id)))} />
        <${Side} team=${b} ids=${offer.get} taken=${taken} label=${`${nick(b)} send`} onRemove=${!done && (id => edit("get", l => l.filter(x => x !== id)))} onAdd=${!done && !sess.over && (id => edit("get", l => l.concat(id)))} />
      </div>
      <div class="verdict"><${Legality} deal=${deal} />
        <div class="hg-acts">
          ${done ? html`
            <button class="btn" type="button" disabled=${onBoard} onClick=${toBoard}>${onBoard ? "On your trade board" : "Put it on my trade board"}</button>
            <button class="btn ghost" type="button" onClick=${take}>Get the AI GM's take</button>`
          : sess.over ? html`<span class="sub">They hung up. Try another team.</span>`
          : html`
            ${pending ? html`<button class="btn" type="button" onClick=${acceptCounter}>Accept their counter</button><span class="sub">Or change anything above to counter back.</span>`
              : html`<button class="btn" type="button" onClick=${() => send()}>Send offer</button>`}`}
        </div>
      </div>
    </article>
  </div>`;
}

function App() {
  const [fan, setFan] = useState(null);
  const [ready, setReady] = useState(false);
  const [err, setErr] = useState("");
  const [room, setRoom] = useState(null);
  useEffect(() => {
    const on = e => { setFan(e.detail); setRoom(null); };
    document.addEventListener("deskteam", on);
    if (window.deskTeam) setFan(window.deskTeam());
    Hg.load().then(() => setReady(true)).catch(() => setErr("The trade data didn't load. Reload the page to try again."));
    return () => document.removeEventListener("deskteam", on);
  }, []);
  if (!fan) return null;
  const open = (d, own) => { setRoom({ ...d, opening: own ? "You called. What are you offering?" : "I hear you're interested. Here's where I'd start. Change anything and send it over." }); document.getElementById("haggle").scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); };
  return html`<section class="panel" aria-label="Make a deal">
    <div class="phead"><h2>Make a deal</h2><span class="sub">Every AI front office has its own needs and patience. Pitches clear the salary rules before you see them.</span></div>
    ${err ? html`<p class="empty">${err}</p>` : !ready ? html`<p class="empty">Loading the league's books…</p>`
      : room ? html`<${Room} key=${room.b + room.give.join() + room.get.join()} fan=${fan} start=${room} onClose=${() => setRoom(null)} />`
      : html`<${Pitches} fan=${fan} onNegotiate=${open} />`}
  </section>`;
}

render(html`<${App} />`, document.getElementById("haggle"));
