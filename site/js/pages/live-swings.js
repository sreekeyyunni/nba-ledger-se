// Live games: swing plays on the win-probability chart. live.html draws the chart and publishes its line as
// window.wpSwings (one step per play) with a "wpupdate" event; this module finds the swings (js/swings.js),
// numbers them on the chart and explains each one below it. Hovering or tapping a swing lights it up in both places.
import { html, render } from "../vendor/preact-htm.js";
import { findSwings } from "../swings.js?v=20261218";

const pct = p => Math.round(100 * p) + "%";
let active = null, gameId = null, result = null, data = null;

function Marks({ swings, steps, H }) {
  const placed = [];
  return swings.map(s => {
    const end = steps[s.j], start = steps[s.i];
    let y = end.y;
    // Nudge a marker that would sit on top of the one before it.
    let dir = end.y > H / 2 ? -1 : 1;
    for (let k = 0; k < 8 && placed.some(q => Math.abs(q.x - end.x) < 20 && Math.abs(q.y - y) < 20); k++) {
      y += dir * 22;
      if (y < 12 || y > H - 12) { dir = -dir; y = Math.min(H - 12, Math.max(12, y)); }
    }
    placed.push({ x: end.x, y });
    const on = active === s.n;
    return html`<g class=${"swm" + (on ? " on" : "")} tabindex="0" role="button" aria-label=${"Swing " + s.n + ": " + s.title}
        onMouseEnter=${() => setActive(s.n)} onMouseLeave=${() => setActive(null)} onFocus=${() => setActive(s.n)} onBlur=${() => setActive(null)}
        onClick=${() => { setActive(s.n); const li = document.getElementById("swing-" + s.n); if (li) li.scrollIntoView({ behavior: "smooth", block: "nearest" }); }}>
      ${s.kind === "run" ? html`<rect x=${start.x} y="10" width=${Math.max(2, end.x - start.x)} height=${H - 20} class="swband" />` : null}
      ${y !== end.y ? html`<line x1=${end.x} x2=${end.x} y1=${end.y} y2=${y} class="swstem" />` : null}
      <circle cx=${end.x} cy=${y} r=${on ? 12 : 10} class=${s.dagger || s.winner ? "dag" : ""} />
      <text x=${end.x} y=${y + 4.5} text-anchor="middle">${s.n}</text>
      <title>${s.title} · ${s.when}</title>
    </g>`;
  });
}

function Swing({ s }) {
  const on = active === s.n;
  return html`<li id=${"swing-" + s.n} class=${on ? "on" : ""} tabindex="0"
      onMouseEnter=${() => setActive(s.n)} onMouseLeave=${() => setActive(null)} onFocus=${() => setActive(s.n)} onBlur=${() => setActive(null)}>
    <span class=${"swn" + (s.dagger || s.winner ? " dag" : "")}>${s.n}</span>
    <div>
      <div class="swt"><img src=${"img/badges/" + s.code + ".svg"} alt="" /><b>${s.title}</b>
        ${s.biggest ? html`<em>Biggest swing</em>` : null}${s.dagger ? html`<em class="dag">Dagger</em>` : null}${s.winner ? html`<em class="dag">Game-winner</em>` : null}</div>
      <small>${s.when}</small>
      <p>${s.why}</p>
    </div>
    <span class="swd" title=${s.code + " win chance " + pct(s.from) + " to " + pct(s.to)}>+${Math.round(100 * s.d)}<small>${s.code}</small></span>
  </li>`;
}

// Live only: how much one three either way would move the win chance right now, so a busy fan knows whether to tune in.
function TuneIn({ lev }) {
  if (lev == null) return null;
  const pts = Math.round(100 * lev);
  const [label, cls] = lev >= 0.25 ? ["Must-watch", "hot"] : lev >= 0.1 ? ["Worth tuning in", "warm"] : ["Safe to skip for now", "cool"];
  return html`<p class=${"tune " + cls}><b>${label}</b> One three either way would move the win chance ${pts} points right now.</p>`;
}

function Panel({ r, final, lev }) {
  if (!r.swings.length) {
    return html`<div class="sec swsec"><h2>Swing plays</h2><span></span></div>
      <${TuneIn} lev=${lev} />
      <p class="note">${final ? "No single play or run moved the win chance by 5 points or more." : "No big swings yet. They show up here as soon as a play or run moves the win chance by 5 points or more."}</p>`;
  }
  return html`<div class="sec swsec"><h2>Swing plays</h2><span></span></div>
    <${TuneIn} lev=${lev} />
    <p class="swsum">${r.summary}</p>
    <ol class="swl">${r.swings.map(s => html`<${Swing} s=${s} key=${s.n} />`)}</ol>
    <p class="note">Numbers on the chart match this list. A swing is one trip down the floor or a run, sized by how much it moved our win chance (the number on the right, in points).</p>`;
}

function setActive(n) { if (active !== n) { active = n; paint(); } }

function paint() {
  const box = document.getElementById("swings"), marks = document.getElementById("wpMarks");
  if (!box) return;
  if (!data || !result) { render(null, box); return; }
  render(html`<${Panel} r=${result} final=${data.final} lev=${data.final ? null : data.leverage} />`, box);
  // The chart's SVG is rebuilt on every refresh, so the markers go into its fresh <g>.
  if (marks) render(html`<${Marks} swings=${result.swings} steps=${data.steps} H=${data.H} />`, marks);
}

function update() {
  data = window.wpSwings || null;
  if (!data) { result = null; paint(); return; }
  if (data.id !== gameId) { gameId = data.id; active = null; }
  result = findSwings(data.steps, { home: data.home, away: data.away, p0: data.p0, final: data.final, leverage: data.leverage });
  paint();
}

window.addEventListener("wpupdate", update);
if (window.wpSwings) update();
