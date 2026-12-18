// Style lab's illustrative half-court plays (Codex, PR #62), as a Preact component.
// When Codex's site/js/court-anim.js exists and a film play is picked, the court draws that play instead.
import { html, useEffect, useRef, useState } from "../vendor/preact-htm.js?v=20261218";

// Each track has four positions, one per beat. The first player is highlighted.
// [description, beats, star, opponent, third, ball, fourth]
export const PLAYS = {
  creator: ["A guard changes direction, steps back and shoots before the defender catches up.",
    "Size up|Drive left|Step back|Shoot", "180,260 125,202 100,254 100,254", "180,214 141,163 120,206 112,222", null, "198,260 107,202 118,247 180,43"],
  shooter: ["The shooter curls tight around a screen toward the basket, catches the pass and shoots.",
    "Start low|Use the screen|Catch|Shoot", "60,72 60,144 138,102 138,102", "92,81 63,112 79,175 117,159", "89,144 89,144 89,144 89,144", "251,246 251,246 156,102 180,43", "268,244"],
  rim: ["A guard beats the first defender and draws a second one into the paint.",
    "Face up|Beat the guard|Draw help|Finish", "288,221 291,143 235,80 205,66", "263,179 253,140 270,100 240,80", "145,97 151,92 180,91 180,77", "305,218 308,140 221,68 180,43"],
  playmaker: ["The drive pulls in a help defender. A pass back out finds the open shooter for a corner three.",
    "Read the floor|Drive|Draw help|Kick out", "217,270 243,182 223,109 223,109", "85,91 126,109 184,113 151,110", "12,69", "235,270 261,182 205,109 12,87"],
  roller: ["A big sets a screen, turns toward the hoop and takes a pass for an easy finish.",
    "Screen|Roll|Catch|Finish", "153,217 159,157 183,96 200,69", "187,211 128,204 102,175 108,139", "193,256 87,222 72,177 72,177", "211,256 69,222 166,90 180,43"],
  rebounder: ["The rebounder gets between the opponent and the hoop, holds position and grabs the miss.",
    "Find a body|Box out|Track the miss|Secure it", "116,113 150,118 150,118 124,82", "163,160 161,153 161,153 156,131", null, "290,235 180,43 136,58 111,69"],
  rimprot: ["A help defender slides across the lane to block a layup at the rim.",
    "Watch the drive|Rotate|Block|Deflect", "129,105 162,87 183,64 183,64", "302,159 249,104 218,78 218,78", null, "319,159 266,104 199,56 252,27"],
  post: ["A scorer backs down a defender, pivots away and shoots a turnaround jumper.",
    "Seal|Back down|Pivot|Shoot", "249,138 222,105 258,83 258,83", "220,110 196,81 219,79 226,77", null, "266,138 239,105 275,83 180,43"],
  disruptor: ["A defender anticipates the pass, jumps into the passing lane and heads upcourt with the steal.",
    "Read the passer|Break on the pass|Steal|Run", "121,127 142,155 168,190 173,273", "291,224 291,224 291,224 255,230", "67,164 67,164 67,164 94,186", "274,224 274,224 185,194 190,273"]
};
const BALL = '<circle r="7" fill="#ff902e" stroke="#813a08" stroke-width="1.5"/><path d="M-6 0H6M0 -6V6" stroke="#813a08"/>';
export const BallIcon = () => html`<svg width="14" height="14" viewBox="-8 -8 16 16" aria-hidden="true" dangerouslySetInnerHTML=${{ __html: BALL }}></svg>`;
const CROSS = '<path d="M-8 -8L8 8M8 -8L-8 8" stroke="currentColor" stroke-width="4" stroke-linecap="round"/>';
const MATE = '<circle r="12" fill="var(--surface)" stroke="var(--accent)" stroke-width="3"/>';
const STAR = '<circle r="17" fill="var(--t1,var(--accent))" stroke="var(--t2,var(--accent))" opacity=".45"/><circle r="12" fill="var(--accent)"/>';
const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

// role: a PLAYS key. filmPlay + renderPlay: draw a tagged play with Codex's court-anim.js instead.
export function Court({ role, filmPlay, renderPlay }) {
  const box = useRef(null), svg = useRef(null), filmEl = useRef(null);
  const [paused, setPaused] = useState(reduced()), [slow, setSlow] = useState(false), [beat, setBeat] = useState("");
  const st = useRef({ elapsed: 0, previous: 0, frame: 0, visible: true, slow: false, paused: reduced(), tracks: [], beats: [] });
  const useFilm = !!(filmPlay && renderPlay);

  useEffect(() => { st.current.slow = slow; }, [slow]);
  // Codex's renderer owns its element; give it a fresh one for each play.
  useEffect(() => {
    if (!useFilm || !filmEl.current) return;
    filmEl.current.innerHTML = "";
    let stop;
    try { stop = renderPlay(filmEl.current, filmPlay); } catch (e) { console.warn("court-anim failed", e); }
    return () => { if (typeof stop === "function") stop(); };
  }, [useFilm, filmPlay, renderPlay]);

  useEffect(() => {
    if (useFilm || !svg.current) return;
    const s = st.current, root = svg.current, route = root.querySelector(".route"), markers = root.querySelector(".markers");
    const [, steps, star, opponent, third, ball, fourth] = PLAYS[role];
    s.beats = steps.split("|"); s.elapsed = 0;
    // Follow the same curve we draw, wrapping the screener at (89,144).
    route.setAttribute("d", role === "shooter" ? "M60 72 V144 A29 29 0 0 0 118 144 L138 102" : "M" + star.split(" ").join(" L"));
    const curl = role === "shooter" ? route.getTotalLength() : 0;
    markers.innerHTML = [STAR, CROSS, role === "disruptor" || role === "rim" ? CROSS : MATE, MATE, BALL].map(x => "<g>" + x + "</g>").join("");
    s.tracks = [star, opponent, third, fourth, ball].map((path, i) => {
      const node = markers.children[i];
      if (!path) { node.style.display = "none"; return null; }
      return { node, curl: i === 0 ? curl : 0, points: path.split(" ").map(p => p.split(",").map(Number)) };
    }).filter(Boolean);
    const paint = () => {
      const phase = clampN((s.elapsed - 600) / 1600, 0, 3), i = Math.min(2, Math.floor(phase)), t = phase - i, u = t * t * (3 - 2 * t);
      setBeat(s.beats[Math.round(phase)]);
      s.tracks.forEach(({ node, points, curl }) => {
        if (curl) { const p = route.getPointAtLength(curl * Math.min(1, phase / 2)); node.setAttribute("transform", "translate(" + p.x + " " + p.y + ")"); return; }
        const [x, y] = points[i] || points[0], [a, b] = points[i + 1] || points[0];
        node.setAttribute("transform", "translate(" + (x + (a - x) * u) + " " + (y + (b - y) * u) + ")");
      });
    };
    const tick = now => {
      s.elapsed = (s.elapsed + (s.previous ? Math.min(now - s.previous, 100) * (s.slow ? 0.5 : 1) : 0)) % 6800;
      s.previous = now; paint(); s.frame = requestAnimationFrame(tick);
    };
    s.sync = () => { cancelAnimationFrame(s.frame); s.previous = 0; if (!s.paused && s.visible) s.frame = requestAnimationFrame(tick); };
    s.paint = paint;
    const obs = new IntersectionObserver(e => { s.visible = e[0].isIntersecting; s.sync(); });
    obs.observe(box.current);
    paint(); s.sync();
    return () => { obs.disconnect(); cancelAnimationFrame(s.frame); };
  }, [role, useFilm]);

  const toggle = () => { const p = !paused; setPaused(p); st.current.paused = p; st.current.sync && st.current.sync(); };
  const replay = () => { const s = st.current; s.elapsed = 0; s.paused = false; setPaused(false); s.paint && s.paint(); s.sync && s.sync(); if (useFilm && filmEl.current) { filmEl.current.innerHTML = ""; try { renderPlay(filmEl.current, filmPlay); } catch (e) {} } };

  if (useFilm) return html`<div ref=${box}><div id="court" ref=${filmEl}></div>
    <div class="transport"><button type="button" onClick=${replay}>Replay</button></div></div>`;
  return html`<div ref=${box}><div id="court">
      <svg ref=${svg} viewBox="0 0 360 310" aria-hidden="true">
        <g fill="none" stroke="currentColor" stroke-opacity=".32" stroke-width="1.5">
          <path d="M0 6H360 M20 6V110 A173 173 0 0 0 340 110V6 M123 6V146H237V6" fill="currentColor" fill-opacity=".04"/>
          <circle cx="180" cy="146" r="44"/><path d="M150 43a30 30 0 0 0 60 0 M158 33h44"/>
          <circle cx="180" cy="43" r="7" stroke="#f98931" stroke-opacity="1" stroke-width="3"/>
        </g>
        <path class="route" fill="none" stroke="var(--accent)" stroke-width="3" stroke-dasharray="5 5"/>
        <g class="markers"></g>
      </svg>
      <b id="beat">${beat}</b>
    </div>
    <div class="transport"><button type="button" onClick=${toggle}>${paused ? "Play" : "Pause"}</button><button type="button" onClick=${replay}>Replay</button><button type="button" aria-pressed=${slow} onClick=${() => setSlow(!slow)}>0.5×</button></div></div>`;
}
function clampN(x, a, b) { return Math.max(a, Math.min(b, x)); }
