// Lineup lab (lineup.html): put any five players on the floor and see the projected net rating, positional fit
// and play-style chemistry. Preact + htm components from the vendored js/vendor/preact-htm.js (no build step).
// The model is js/lineup-model.js; play-style roles come from js/fit.js (loaded as a plain script before this module).
import { html, render, useState, useEffect, useMemo, useRef } from "../vendor/preact-htm.js";
import { loadModel, ROLE_NAMES, TEAM_NAMES, short, label } from "../lineup-model.js?v=20261218";

const EMPTY = [null, null, null, null, null];
const SLOT_NAMES = ["Lead guard", "Guard", "Wing", "Forward", "Big"];
const SLOT_FOR = { guard: [0, 1, 2], wing: [2, 1, 3], forward: [3, 2, 4], big: [4, 3] };
// slot spots on the half court (percent of width / height); the basket is at the bottom
const SPOTS = [[50, 14], [16, 34], [84, 34], [24, 72], [72, 76]];
const sg = (v, d = 1) => (v >= 0 ? "+" : "−") + Math.abs(v).toFixed(d);
const money = v => (v < 0 ? "−$" : "$") + Math.abs(v).toFixed(1) + "M";
const myTeam = () => { try { const t = localStorage.getItem("myTeam"); return TEAM_NAMES[t] ? t : null; } catch (e) { return null; } };
const tone = v => (v > 0.05 ? "pos" : v < -0.05 ? "neg" : "mut");

function readHash() {
  const m = location.hash.match(/five=([^&]+)/);
  if (!m) return null;
  const names = m[1].split("|").map(s => { try { return decodeURIComponent(s) || null; } catch (e) { return null; } });
  return EMPTY.map((_, i) => names[i] || null);
}
function writeHash(lineup) {
  const h = lineup.some(Boolean) ? "#five=" + lineup.map(n => encodeURIComponent(n || "")).join("|") : "";
  if (location.hash !== h) history.replaceState(null, "", location.pathname + location.search + h);
}

// ---------- small pieces ----------
const Badge = ({ team, size = 22 }) => html`<img class="badge-img" src=${"img/badges/" + team + ".svg"} width=${size} height=${size} alt="" loading="lazy" />`;

function Tile({ l, v, d, cls }) {
  return html`<div class="tile"><div class="l">${l}</div><div class=${"v " + (cls || "")}>${v}</div>${d && html`<div class="d mut">${d}</div>`}</div>`;
}

// ---------- the court with five slots ----------
function Court({ M, lineup, active, setActive, place, remove, swap }) {
  const [over, setOver] = useState(-1);
  const drop = (i, e) => {
    e.preventDefault(); setOver(-1);
    const from = e.dataTransfer.getData("text/slot"), name = e.dataTransfer.getData("text/plain");
    if (from !== "") swap(+from, i); else if (name) place(name, i);
  };
  return html`<div class="court" role="group" aria-label="Your five">
    <svg viewBox="0 0 500 470" aria-hidden="true" preserveAspectRatio="none">
      <rect x="1" y="1" width="498" height="468" class="floor" />
      <path d="M 30 470 L 30 330 A 220 220 0 0 1 470 330 L 470 470" class="ln" />
      <rect x="170" y="280" width="160" height="190" class="paint" />
      <circle cx="250" cy="280" r="60" class="ln" />
      <circle cx="250" cy="430" r="9" class="rim" /><line x1="220" y1="442" x2="280" y2="442" class="ln" />
      <path d="M 190 1 A 60 60 0 0 0 310 1" class="ln" />
    </svg>
    ${lineup.map((n, i) => {
      const p = n && M.players[n];
      return html`<div class=${"slot" + (active === i ? " on" : "") + (over === i ? " over" : "") + (p ? " full" : "")}
        style=${`left:${SPOTS[i][0]}%;top:${SPOTS[i][1]}%`}
        onDragOver=${e => { e.preventDefault(); setOver(i); }} onDragLeave=${() => setOver(-1)} onDrop=${e => drop(i, e)}
        draggable=${!!p} onDragStart=${e => { e.dataTransfer.setData("text/slot", String(i)); e.dataTransfer.setData("text/plain", n); }}
        onClick=${() => setActive(active === i ? -1 : i)} tabindex="0" role="button"
        aria-label=${p ? `${n}, ${SLOT_NAMES[i]}. Tap to replace` : `Empty ${SLOT_NAMES[i]} spot. Tap, then pick a player`}
        onKeyDown=${e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setActive(active === i ? -1 : i); } if ((e.key === "Delete" || e.key === "Backspace") && p) remove(i); }}>
        ${p ? html`<${Badge} team=${p.team} size=${26} />
          <b>${short(n)}</b><small>${p.pos || "?"} · ${sg(p.o + p.d)}</small>
          <button class="x" type="button" aria-label=${"Remove " + n} onClick=${e => { e.stopPropagation(); remove(i); }}>×</button>`
        : html`<span class="plus">+</span><small>${SLOT_NAMES[i]}</small>`}
      </div>`;
    })}
  </div>`;
}

// ---------- player pool ----------
function Pool({ M, lineup, onPick, active }) {
  const [q, setQ] = useState(""), [team, setTeam] = useState(""), [grp, setGrp] = useState("");
  const list = useMemo(() => {
    const ql = q.trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    return Object.values(M.players).filter(p => (p.mp >= 50 || p.prevMP >= 300) && (!team || p.team === team) && (!grp || p.group === grp) &&
      (!ql || p.name.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").includes(ql)))
      .sort((a, b) => (b.o + b.d) - (a.o + a.d)).slice(0, team ? 30 : 60);
  }, [q, team, grp]);
  return html`<section class="card pool">
    <h2>Players</h2>
    <p class="sub">${active >= 0 ? html`Pick a player for the <b>${SLOT_NAMES[active]}</b> spot.` : "Drag a player onto the court, or tap to add."}</p>
    <div class="filters">
      <input type="search" placeholder="Search any player" value=${q} onInput=${e => setQ(e.target.value)} aria-label="Search players" />
      <select value=${team} onChange=${e => setTeam(e.target.value)} aria-label="Team">
        <option value="">All teams</option>
        ${Object.keys(TEAM_NAMES).sort().map(t => html`<option value=${t}>${t} ${TEAM_NAMES[t]}</option>`)}
      </select>
    </div>
    <div class="chips">${[["", "All"], ["guard", "Guards"], ["wing", "Wings"], ["forward", "Forwards"], ["big", "Bigs"]].map(([k, l]) =>
      html`<button type="button" aria-pressed=${grp === k} onClick=${() => setGrp(k)}>${l}</button>`)}</div>
    <ul class="plist">
      ${list.map(p => {
        const inL = lineup.includes(p.name);
        return html`<li draggable=${!inL} class=${inL ? "in" : ""} onDragStart=${e => { e.dataTransfer.setData("text/plain", p.name); e.dataTransfer.setData("text/slot", ""); e.dataTransfer.effectAllowed = "copy"; }}>
          <button type="button" disabled=${inL} onClick=${() => onPick(p.name)} aria-label=${(inL ? "In your five: " : "Add ") + p.name}>
            <${Badge} team=${p.team} />
            <span class="nm"><b>${p.name}</b><small>${p.team} · ${p.pos || "?"}${p.roles && p.roles.length ? " · " + p.roles.slice(0, 2).join(", ") : ""}</small></span>
            <span class=${"imp " + tone(p.o + p.d)}>${sg(p.o + p.d)}</span>
          </button></li>`;
      })}
      ${!list.length && html`<li class="mut empty">No players match.</li>`}
    </ul>
    <p class="note">The number is each player's impact in points per 100 possessions (box plus-minus, this season blended with last).</p>
  </section>`;
}

// ---------- results ----------
function Scoreboard({ M, r, pinned }) {
  if (!r.full) return html`<section class="card score"><h2>Projection</h2>
    <p class="big mut">${5 - r.players.length} to go</p><p class="sub">Add ${5 - r.players.length} more player${r.players.length === 4 ? "" : "s"} to see the full projection.
    ${r.players.length ? ` Talent so far: ${sg(r.talentO + r.talentD)} per 100.` : ""}</p></section>`;
  const rk = M.rank(r.net), d = pinned && pinned.full ? r.net - pinned.net : null;
  return html`<section class="card score" aria-live="polite">
    <h2>Projection</h2>
    <div class="headline"><span class=${"big " + tone(r.net)}>${sg(r.net)}</span><span><b>${label(r.net)}</b><small>net rating per 100 possessions${d != null ? html` · <span class=${tone(d)}>${sg(d)} vs. pinned</span>` : ""}</small></span></div>
    <div class="tiles">
      <${Tile} l="Offense" v=${r.ortg.toFixed(1)} d=${sg(r.ortg - r.lgO) + " vs. avg"} />
      <${Tile} l="Defense" v=${r.drtg.toFixed(1)} d=${sg(r.lgO - r.drtg) + " vs. avg"} />
      <${Tile} l="Wins pace" v=${r.wins + "-" + (82 - r.wins)} d="if they played every minute" />
      <${Tile} l="Chemistry" v=${r.chem == null ? "—" : r.chem} d=${r.chem == null ? "styles missing" : r.chem >= 65 ? "great fit" : r.chem >= 52 ? "good fit" : r.chem >= 40 ? "some friction" : "poor fit"} cls=${r.chem == null ? "" : r.chem >= 52 ? "pos" : r.chem < 40 ? "neg" : ""} />
    </div>
    <p class="sub">Ranks <b>${rk.rank === 1 ? "1st" : rk.rank + (rk.rank % 10 === 2 && rk.rank !== 12 ? "nd" : rk.rank % 10 === 3 && rk.rank !== 13 ? "rd" : rk.rank % 10 === 1 && rk.rank !== 11 ? "st" : "th")}</b> against all ${rk.of} teams' current starting fives. Salary ${money(r.salary)}, trade value ${money(r.tv)}.</p>
  </section>`;
}

function Breakdown({ r }) {
  if (!r.full) return null;
  const rows = [{ label: "Offensive talent", v: r.talentO, why: "Sum of the five players' offensive impact" },
    { label: "Defensive talent", v: r.talentD, why: "Sum of the five players' defensive impact" }, ...r.terms.map(t => ({ label: t.label, v: t.v, why: t.why, side: t.side }))];
  const mx = Math.max(4, ...rows.map(x => Math.abs(x.v)));
  return html`<section class="card">
    <h2>Why this number</h2>
    <p class="sub">Talent is what the five bring on their own. Everything below it is fit: what happens when these five share one floor.</p>
    <div class="wf">${rows.map(x => html`<div class="wl">${x.label}${x.side && html`<small>${x.side === "o" ? "offense" : "defense"}</small>`}</div>
      <div class="wbar"><i class=${x.v >= 0 ? "g" : "b"} style=${`${x.v >= 0 ? "left:50%" : "right:50%"};width:${(Math.abs(x.v) / mx) * 50}%`}></i></div>
      <div class=${"wv " + tone(x.v)}>${sg(x.v)}</div><div class="wy">${x.why}</div>`)}</div>
    ${!r.terms.length && html`<p class="sub">No fit problems or bonuses: these five fit together about as well as an average lineup.</p>`}
  </section>`;
}

function Coverage({ r }) {
  if (!r.full || !r.pairs.length) return null;
  const word = { covered: "Covered", thin: "Thin", missing: "Missing", doubled: "Doubled up" };
  return html`<section class="card">
    <h2>Positional fit: the nine roles</h2>
    <p class="sub">Who covers each job on the floor. A good five covers most of them without piling onto one.</p>
    <ul class="roles">${r.coverage.map(c => html`<li class=${c.state}>
      <span>${c.name}</span><span class="bar"><i style=${`width:${Math.max(4, Math.min(100, (c.top + 1) / 4.5 * 100))}%`}></i></span>
      <span class="st">${word[c.state]}${c.who ? html`<small>${short(c.who)}</small>` : ""}</span></li>`)}</ul>
  </section>`;
}

function Chemistry({ r }) {
  const [hi, setHi] = useState(null);
  if (!r.full || !r.pairs.length) return null;
  const R = 112, cx = 160, cy = 168, pts = r.players.map((_, i) => [cx + R * Math.sin((i * 2 * Math.PI) / 5), cy - R * Math.cos((i * 2 * Math.PI) / 5)]);
  const sorted = [...r.pairs].sort((a, b) => b.v - a.v), best = sorted[0], worst = sorted[sorted.length - 1];
  const sel = hi || best;
  return html`<section class="card">
    <h2>Style chemistry</h2>
    <p class="sub">Every pair of the five. Thick blue lines help each other, orange lines get in each other's way. Tap a line or a pair.</p>
    <div class="chem">
      <svg viewBox="0 0 320 320" class="web" role="img" aria-label="Chemistry between each pair of players">
        ${r.pairs.map(p => { const a = pts[p.i], b = pts[p.j], on = sel && sel.a === p.a && sel.b === p.b;
          return html`<line x1=${a[0]} y1=${a[1]} x2=${b[0]} y2=${b[1]} class=${"edge " + (p.v >= 0 ? "g" : "b") + (on ? " on" : "")}
            style=${`stroke-width:${1.5 + Math.abs(p.v) * 3}`} onClick=${() => setHi(p)} onMouseEnter=${() => setHi(p)}><title>${p.a} + ${p.b}: ${sg(p.v)}</title></line>`; })}
        ${r.players.map((p, i) => html`<g transform=${`translate(${pts[i][0]},${pts[i][1]})`}>
          <circle r="22" class="node" /><image href=${"img/badges/" + p.team + ".svg"} x="-12" y="-12" width="24" height="24" />
          <text y=${pts[i][1] > cy ? 38 : -30} text-anchor="middle" class="nlab">${short(p.name)}</text></g>`)}
      </svg>
      <div class="pairs">
        ${sel && html`<div class="pick"><b>${short(sel.a)} + ${short(sel.b)}</b> <span class=${tone(sel.v)}>${sg(sel.v)}</span>
          <ul>${sel.why.length ? sel.why.map(w => html`<li>${w}</li>`) : html`<li class="mut">Neither helps nor hurts the other</li>`}</ul></div>`}
        <ol class="plist2">${sorted.map(p => html`<li><button type="button" class=${sel && sel.a === p.a && sel.b === p.b ? "on" : ""} onClick=${() => setHi(p)}>
          <span>${short(p.a)} + ${short(p.b)}</span><b class=${tone(p.v)}>${sg(p.v)}</b></button></li>`)}</ol>
        <p class="sub">Best pair: ${short(best.a)} and ${short(best.b)}. ${worst.v < -0.3 ? `Most friction: ${short(worst.a)} and ${short(worst.b)}.` : "No pair clashes much."}</p>
      </div>
    </div>
  </section>`;
}

function Suggest({ M, lineup, active, place }) {
  const [scope, setScope] = useState("any"), [cap, setCap] = useState("");
  const filled = lineup.filter(Boolean).length;
  // with all five in and no spot picked, look at the weakest link: the spot with the biggest available upgrade
  const weakest = useMemo(() => {
    if (filled < 5 || active >= 0) return -1;
    let bi = -1, bd = -Infinity;
    lineup.forEach((n, i) => { const s = M.suggest(lineup, i, { limit: 1 })[0]; if (s && s.delta > bd) { bd = s.delta; bi = i; } });
    return bi;
  }, [lineup.join("|"), active]);
  const slot = active >= 0 ? active : filled < 5 ? lineup.findIndex(n => !n) : weakest;
  const team = scope === "team" ? (lineup.filter(Boolean).map(n => M.players[n] && M.players[n].team)[0] || myTeam()) : null;
  const list = useMemo(() => (filled >= 4 && slot >= 0 ? M.suggest(lineup, slot, { team, maxSalary: cap === "" ? null : +cap, limit: 6 }) : []),
    [lineup.join("|"), slot, scope, cap]);
  if (filled < 4 || slot < 0) return html`<section class="card"><h2>Find the missing piece</h2>
    <p class="sub">Put four players on the court, then tap a spot: the lab finds the best fifth man for that group, from the whole league or one team, at any price.</p></section>`;
  const replacing = lineup[slot];
  return html`<section class="card">
    <h2>${replacing ? `Best replacement for ${short(replacing)}` : "Best fifth man"}</h2>
    <p class="sub">${active < 0 && replacing ? "The spot with the biggest upgrade available. Tap any player on the court to see his replacements instead. " : ""}Every player tried in that spot with the other four, ranked by projected net rating.</p>
    <div class="chips">
      <button type="button" aria-pressed=${scope === "any"} onClick=${() => setScope("any")}>Whole league</button>
      <button type="button" aria-pressed=${scope === "team"} onClick=${() => setScope("team")}>${team ? TEAM_NAMES[team] + " only" : "Same team"}</button>
      <select value=${cap} onChange=${e => setCap(e.target.value)} aria-label="Salary limit">
        <option value="">Any salary</option><option value="5">Under $5M</option><option value="15">Under $15M</option><option value="30">Under $30M</option></select>
    </div>
    <ol class="sugg">${list.map(s => { const p = M.players[s.name]; return html`<li>
      <${Badge} team=${p.team} /><span class="nm"><b>${s.name}</b><small>${p.team} · ${p.pos} · ${money(p.salary)} · fit ${sg(s.fit)}</small></span>
      <span class=${"imp " + tone(s.net)}>${sg(s.net)}${s.delta != null && html`<small class=${tone(s.delta)}>${sg(s.delta)}</small>`}</span>
      <button type="button" class="btn" onClick=${() => place(s.name, slot)}>${replacing ? "Swap in" : "Add"}</button></li>`; })}
      ${!list.length && html`<li class="mut">No one fits those limits.</li>`}</ol>
  </section>`;
}

function League({ M, r }) {
  const [open, setOpen] = useState(false);
  const L = M.leagueStarters(); if (!L.length) return null;
  const rows = [...L]; if (r.full) rows.push({ team: "YOU", net: r.net, names: r.names, chem: r.chem, you: true });
  rows.sort((a, b) => b.net - a.net);
  const shown = open ? rows : rows.filter((x, i) => i < 8 || x.you);
  return html`<section class="card">
    <h2>Every team's starting five</h2>
    <p class="sub">Each team's most recent starters, through the same model${r.full ? ", with your five slotted in" : ""}. Tap one to load it.</p>
    <table class="lg"><thead><tr><th>#</th><th>Team</th><th class="hide">Five</th><th>Net</th><th>Chem</th></tr></thead><tbody>
      ${shown.map(x => html`<tr class=${x.you ? "you" : ""} onClick=${() => !x.you && window.dispatchEvent(new CustomEvent("loadfive", { detail: x.names }))}>
        <td>${rows.indexOf(x) + 1}</td><td>${x.you ? html`<b>Your five</b>` : html`<${Badge} team=${x.team} size=${18} /> ${TEAM_NAMES[x.team]}`}</td>
        <td class="hide">${x.names.map(short).join(", ")}</td><td class=${tone(x.net)}>${sg(x.net)}</td><td>${x.chem ?? "—"}</td></tr>`)}
    </tbody></table>
    ${rows.length > 9 && html`<button type="button" class="more" onClick=${() => setOpen(!open)}>${open ? "Show fewer" : `Show all ${rows.length}`}</button>`}
  </section>`;
}

// ---------- app ----------
function App({ M }) {
  const init = () => {
    const h = readHash(); if (h && h.some(n => n && M.players[n])) return h.map(n => (n && M.players[n] ? n : null));
    const t = myTeam(); return t && M.starters[t] ? [...M.starters[t]].concat(EMPTY).slice(0, 5) : EMPTY.slice();
  };
  const [lineup, setLineup] = useState(() => arrange(M, init()));
  const [active, setActive] = useState(-1), [pinned, setPinned] = useState(null), [team, setTeam] = useState(myTeam() || "");
  const [copied, setCopied] = useState(false), [busy, setBusy] = useState(false);
  const r = useMemo(() => M.project(lineup.filter(Boolean)), [lineup.join("|")]);
  useEffect(() => writeHash(lineup), [lineup.join("|")]);
  useEffect(() => { const f = e => { setLineup(arrange(M, e.detail)); setActive(-1); scrollTo({ top: 0, behavior: "smooth" }); }; addEventListener("loadfive", f); return () => removeEventListener("loadfive", f); }, []);
  useEffect(() => { const f = () => { const h = readHash(); if (h) setLineup(h.map(n => (n && M.players[n] ? n : null))); }; addEventListener("hashchange", f); return () => removeEventListener("hashchange", f); }, []);

  const place = (name, i) => setLineup(L => {
    const next = L.slice(), was = next.indexOf(name);
    if (i == null || i < 0) { const g = M.players[name].group; i = (SLOT_FOR[g] || []).find(k => !next[k]); if (i == null) i = next.findIndex(n => !n); if (i < 0) return L; }
    if (was >= 0) next[was] = next[i]; next[i] = name; return next;
  });
  const pick = name => { place(name, active >= 0 ? active : null); setActive(-1); };
  const remove = i => setLineup(L => { const n = L.slice(); n[i] = null; return n; });
  const swap = (a, b) => setLineup(L => { const n = L.slice(); [n[a], n[b]] = [n[b], n[a]]; return n; });
  const load = names => { setLineup(arrange(M, names)); setActive(-1); };
  const best = () => { if (!team) return; setBusy(true); setTimeout(() => { const b = M.bestFive(team); if (b) load(b.names); setBusy(false); }, 20); };
  const share = async () => {
    const url = location.href;
    try { if (navigator.share && matchMedia("(pointer:coarse)").matches) await navigator.share({ title: "My five", text: r.full ? `My five: ${sg(r.net)} net rating. Can you beat it?` : "My five", url }); else { await navigator.clipboard.writeText(url); setCopied(true); setTimeout(() => setCopied(false), 1800); } } catch (e) {}
  };

  return html`
    <div class="bar">
      <select value=${team} onChange=${e => setTeam(e.target.value)} aria-label="Team">
        <option value="">Pick a team</option>
        ${Object.keys(TEAM_NAMES).sort().map(t => html`<option value=${t}>${TEAM_NAMES[t]}</option>`)}
      </select>
      <button type="button" class="btn" disabled=${!team} onClick=${() => load(M.starters[team])}>Starters</button>
      <button type="button" class="btn" disabled=${!team || busy} onClick=${best}>${busy ? "Searching…" : "Best possible five"}</button>
      <span class="sp"></span>
      <button type="button" class="btn ghost" disabled=${!r.full} onClick=${() => setPinned(pinned && pinned.names.join() === r.names.join() ? null : r)}>${pinned ? "Unpin" : "Pin to compare"}</button>
      <button type="button" class="btn ghost" disabled=${!lineup.some(Boolean)} onClick=${share}>${copied ? "Link copied" : "Share"}</button>
      <button type="button" class="btn ghost" disabled=${!lineup.some(Boolean)} onClick=${() => { setLineup(EMPTY.slice()); setActive(-1); }}>Clear</button>
    </div>
    ${M.warn.map(w => html`<p class="warn">${w}</p>`)}
    ${pinned && html`<p class="pinned">Pinned: ${pinned.names.map(short).join(", ")} (${sg(pinned.net)}). <button type="button" class="link" onClick=${() => load(pinned.names)}>Load it</button></p>`}
    <div class="top">
      <div class="left">
        <${Court} M=${M} lineup=${lineup} active=${active} setActive=${setActive} place=${place} remove=${remove} swap=${swap} />
        <${Scoreboard} M=${M} r=${r} pinned=${pinned} />
      </div>
      <${Pool} M=${M} lineup=${lineup} onPick=${pick} active=${active} />
    </div>
    <div class="grid2">
      <${Breakdown} r=${r} />
      <${Chemistry} r=${r} />
    </div>
    <div class="grid2">
      <${Coverage} r=${r} />
      <${Suggest} M=${M} lineup=${lineup} active=${active} place=${(n, i) => { place(n, i); setActive(-1); }} />
    </div>
    <${League} M=${M} r=${r} />
  `;
}

// put each player in the spot that matches his position, keeping any order already chosen when it fits
function arrange(M, names) {
  const out = EMPTY.slice(), rest = [];
  const list = (names || []).filter(n => n && M.players[n]).slice(0, 5);
  const order = { guard: 0, wing: 1, forward: 2, big: 3 };
  list.sort((a, b) => order[M.players[a].group] - order[M.players[b].group] || (M.players[b].usg - M.players[a].usg))
    .forEach(n => { const i = (SLOT_FOR[M.players[n].group] || []).find(k => !out[k]); if (i != null) out[i] = n; else rest.push(n); });
  rest.forEach(n => { out[out.findIndex(x => !x)] = n; });
  return out;
}

const root = document.getElementById("app");
loadModel().then(M => render(html`<${App} M=${M} />`, root))
  .catch(e => { console.warn(e); root.innerHTML = '<section class="card"><p class="sub">Couldn\u2019t load the players right now. Try again in a minute.</p></section>'; });
