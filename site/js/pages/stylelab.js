// Style lab (Preact, Dec 2026): a team's play-style fingerprint (stat proxies nudged by tagged film), what this
// season's winners look like, and what-ifs (coach's dials or one swap) that move projected wins, the front-office
// rank and a player's style-adjusted trade value. Clips from the film tags sit beside each trait.
import { html, render, useEffect, useMemo, useState } from "../vendor/preact-htm.js?v=20261218";
import { buildModel, avg } from "./stylelab-model.js?v=20261218b";
import { loadFilm, clipsFor, filmLeaders, embedUrl, watchUrl, thumbUrl, PLAY_NAMES, ROLE_OF, FILM_ROLES } from "../filmtags.js?v=20261218b";
import { Court, PLAYS, BallIcon } from "./stylelab-playbook.js?v=20261218";

const NAMES = { ATL: "Hawks", BOS: "Celtics", BRK: "Nets", CHO: "Hornets", CHI: "Bulls", CLE: "Cavaliers", DAL: "Mavericks", DEN: "Nuggets", DET: "Pistons", GSW: "Warriors", HOU: "Rockets", IND: "Pacers", LAC: "Clippers", LAL: "Lakers", MEM: "Grizzlies", MIA: "Heat", MIL: "Bucks", MIN: "Timberwolves", NOP: "Pelicans", NYK: "Knicks", OKC: "Thunder", ORL: "Magic", PHI: "76ers", PHO: "Suns", POR: "Trail Blazers", SAC: "Kings", SAS: "Spurs", TOR: "Raptors", UTA: "Jazz", WAS: "Wizards" };
const SHORT = { creator: "Shot creation", shooter: "Shooting", rim: "Rim pressure", playmaker: "Playmaking", roller: "Rim running", rebounder: "Rebounding", rimprot: "Rim protection", post: "Post scoring", disruptor: "Disruption" };
const DIALS = ["shooter", "rim", "creator", "rimprot"];
const N = x => { const v = parseFloat(x); return isNaN(v) ? 0 : v; };
const sg = (v, d = 1) => (v >= 0 ? "+" : "−") + Math.abs(v).toFixed(d);
const mon = v => Math.abs(v) < 0.5 ? "$0M" : (v > 0 ? "+" : "−") + "$" + Math.abs(v).toFixed(0) + "M";
const ord = n => { const s = ["th", "st", "nd", "rd"], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); };
const cl = x => x > 0.05 ? "pos" : x < -0.05 ? "neg" : "mut";
const clm = x => x >= 0.5 ? "pos" : x <= -0.5 ? "neg" : "mut";
const list = a => new Intl.ListFormat("en").format(a);
const get = n => fetch("data/" + n + ".csv").then(r => { if (!r.ok) throw new Error(n); return r.text(); }).then(window.csv);

// Tooltip: one shared element (#tip), as before.
const tip = document.getElementById("tip");
const showTip = (e, h) => { tip.innerHTML = h; tip.style.opacity = 1; tip.style.left = Math.min(e.clientX + 12, innerWidth - 250) + "px"; tip.style.top = (e.clientY + 14) + "px"; };
const hideTip = () => { tip.style.opacity = 0; };

function startTeam() {
  let t = (location.hash.match(/team=([A-Z]{3})/) || [])[1];
  try { t = t || localStorage.getItem("myTeam"); } catch (e) {}
  return NAMES[t] ? t : null;
}

// ---------- data ----------
async function loadAll() {
  const [SF, tv, power, summary, styles] = await Promise.all([StyleFit.ready, get("trade_values"), get("team_power"), get("team_summary"), get("team_styles")]);
  if (!SF) throw new Error("play styles");
  const TV = {}, REC = {}, SUM = {}, NET = {};
  tv.forEach(r => TV[r.Player] = { tv: N(r.trade_value_m), sal: N(r.salary_2026_27_m), team: r.Team, age: N(r.Age) });
  power.forEach(r => REC[r.team] = { w: +r.wins, l: +r.losses });
  summary.forEach(r => SUM[r.Team] = N(r.adj_net_m));
  styles.forEach(r => { if (r.Team) NET[r.Team] = N(r.ortg) - N(r.drtg); });
  const film = await loadFilm();
  return { SF, TV, REC, SUM, NET, film };
}

// ---------- pieces ----------
function Radar({ roles, series, onTip }) {
  const W = 440, H = 400, cx = W / 2, cy = H / 2 + 4, Rr = 138, K = roles.length, lo = -2.5, hi = 2.5;
  const rad = v => Rr * (Math.max(lo, Math.min(hi, v)) - lo) / (hi - lo);
  const pt = (i, v) => { const a = -Math.PI / 2 + i * 2 * Math.PI / K; return [cx + rad(v) * Math.cos(a), cy + rad(v) * Math.sin(a)]; };
  return html`<svg class="radar" viewBox="0 0 ${W} ${H}" role="img" aria-label="Style fingerprint radar">
    ${[-2.5, -1.25, 0, 1.25, 2.5].map(v => html`<polygon points=${roles.map((_, i) => pt(i, v).join(",")).join(" ")} fill="none" stroke="var(--line)" stroke-width=${v === 0 ? 1.5 : 1} stroke-dasharray=${v === 0 ? "3 3" : null}/>`)}
    ${roles.map((R, i) => { const e = pt(i, 2.5), l = pt(i, 3.35); if (l[1] > 340) l[0] += l[0] < cx ? -12 : 12; l[0] = Math.max(57, Math.min(383, l[0]));
      return html`<line x1=${cx} y1=${cy} x2=${e[0]} y2=${e[1]} stroke="var(--line)"/><text x=${l[0]} y=${l[1] + 4} text-anchor="middle" font-size="15" font-weight="600" fill="var(--muted)">${SHORT[R.k]}</text>`; })}
    ${series.map(S => html`<polygon points=${roles.map((R, i) => pt(i, S.v[R.k]).join(",")).join(" ")} fill=${S.fill || "none"} fill-opacity=${S.fo || 0} stroke=${S.c} stroke-width="2" stroke-linejoin="round" stroke-dasharray=${S.dash ? "5 4" : null}/>
      ${S.dots && roles.map((R, i) => { const q = pt(i, S.v[R.k]); return html`<circle cx=${q[0]} cy=${q[1]} r="4" fill=${S.c} stroke="var(--surface)" stroke-width="2"/>
        <circle class="hit" cx=${q[0]} cy=${q[1]} r="20" fill="transparent" onMouseMove=${e => onTip && showTip(e, onTip(R.k))} onClick=${e => onTip && showTip(e, onTip(R.k))} onMouseLeave=${hideTip}/>`; })}`)}
  </svg>`;
}

const RESULT = { make: "made", miss: "missed", foul: "drew a foul", turnover: "turnover" };
function clipLine(p) {
  const bits = [PLAY_NAMES[p.play_type]];
  if (p.coverage && p.coverage !== "none") bits.push("vs. " + p.coverage);
  if (p.result) bits.push(RESULT[p.result]);
  return bits.join(" · ");
}
// A clip card: thumbnail first (no YouTube request until tapped), then the clip plays inline at the tagged moment.
function Clip({ p, onDraw }) {
  const [on, setOn] = useState(false), src = embedUrl(p), th = thumbUrl(p);
  return html`<li class="clip">
    ${on && src ? html`<div class="clipv"><iframe src=${src} title=${"Clip: " + (p.player || p.game)} allow="autoplay; encrypted-media; picture-in-picture" allowfullscreen loading="lazy"></iframe></div>`
      : html`<button type="button" class="clipv" onClick=${() => src ? setOn(true) : window.open(watchUrl(p), "_blank", "noopener")} aria-label=${"Play clip: " + clipLine(p)}>
          ${th ? html`<img src=${th} alt="" loading="lazy" width="320" height="180"/>` : null}<span class="playbtn" aria-hidden="true">▶</span>${p.ts ? html`<span class="ts">${Math.floor(p.ts / 60)}:${String(Math.floor(p.ts % 60)).padStart(2, "0")}</span>` : null}</button>`}
    <div class="clipt"><b>${p.player || "Team play"}</b> <span class="mut">${clipLine(p)}</span>
      ${p.screener ? html`<small>Screen: ${p.screener}</small>` : null}
      ${p.note ? html`<small>${p.note}</small>` : null}
      <small>${p.game || p.date}${p.ts ? "" : " · full highlight, play not timestamped"} · <a href=${watchUrl(p)} target="_blank" rel="noopener">YouTube</a>${onDraw ? html` · <button type="button" class="lnk" onClick=${() => onDraw(p)}>Draw it</button>` : null}</small></div>
  </li>`;
}
function Clips({ plays, empty, onDraw }) {
  if (!plays.length) return empty ? html`<p class="sub">${empty}</p>` : null;
  return html`<ul class="clips">${plays.map(p => html`<${Clip} key=${p.clip_url + p.ts + p.player} p=${p} onDraw=${onDraw}/>`)}</ul>`;
}

function Picker({ team, back, onPick, onKeep }) {
  return html`<section class="card" id="pick">
    <h2>Start here · Pick your team</h2><p class="sub">Tap a team. We'll remember it, here and on Home and My team.</p>
    <div class="tgrid">${Object.keys(NAMES).sort((a, b) => NAMES[a].localeCompare(NAMES[b])).map(t => html`<button type="button" aria-pressed=${t === team ? "true" : null} onClick=${() => onPick(t)}><img src=${"img/badges/" + t + ".svg"} alt=""/><span>${NAMES[t]}</span></button>`)}</div>
    ${back && team ? html`<p style="margin:12px 0 0"><button type="button" class="chg" onClick=${onKeep}>Keep the ${NAMES[team]}</button></p>` : null}
  </section>`;
}

function Steps() {
  const go = e => { e.preventDefault(); const s = document.querySelector(e.currentTarget.hash); if (!s) return; s.tabIndex = -1; s.focus({ preventScroll: true }); s.scrollIntoView(); };
  return html`<ol class="steps">
    <li><a href="#fp" onClick=${go}><b>See how they play.</b> Watch a role below. On the team chart, points outside the dashed ring are above average.</a></li>
    <li><a href="#formula" onClick=${go}><b>Compare with the winners.</b> The thin outline shows how the top eight teams cover each role.</a></li>
    <li><a href="#whatif" onClick=${go}><b>Try a change.</b> Move a dial or pick a swap to see how the win estimate changes.</a></li>
  </ol>`;
}

function Scouting({ m, team, rec, onChange, renderPlay }) {
  const keys = useMemo(() => Object.keys(PLAYS).sort((a, b) => m.rankOf(team, a) - m.rankOf(team, b)), [m, team]);
  const best = keys[0], last = keys[keys.length - 1];
  const [role, setRole] = useState(best), [drawn, setDrawn] = useState(null);
  useEffect(() => { setRole(best); setDrawn(null); }, [team]);
  const line = (key, high) => {
    const rank = m.rankOf(team, key), roles = keys.filter(k => m.rankOf(team, k) === rank).map(k => SHORT[k].toLowerCase());
    const tied = roles.length > 1 || m.teams.some(t => t !== team && m.FP[t][key] === m.FP[team][key]), standing = (tied ? "tied for " : "") + ord(rank), multi = roles.length > 1;
    if ((high && rank > 10) || (!high && rank < 21)) return html`Their ${high ? "best" : "lowest"} ranking is ${standing} in <b>${list(roles)}</b>. `;
    return html`Their ${high ? (multi ? "strengths" : "strength") : (multi ? "weaknesses" : "weakness")}${multi ? " are " : " is "}<b>${list(roles)}</b> (${standing}). `;
  };
  const leader = m.roleLeader(team, best), onFilm = filmLeaders(m.plays, team, best)[0];
  const clips = clipsFor(m.plays, { team, role, limit: 2 });
  const filmRole = FILM_ROLES.includes(role);
  return html`<section class="card" id="book">
    <div class="scout"><img width="44" height="44" alt="" src=${"img/badges/" + team + ".svg"}/>
      <div><h2>Scouting report</h2><h3>${NAMES[team]} · ${rec.w}–${rec.l}</h3></div>
      <button type="button" class="chg" onClick=${onChange}>Change team</button></div>
    <p>${line(best, true)}${line(last, false)}${leader ? html`${leader.name} carries the most ${SHORT[best].toLowerCase()} once minutes are counted.` : "Pick a role to watch an example."}
      ${onFilm && onFilm.n > 1 ? html` On film, ${onFilm.name} leads the tagged ${SHORT[best].toLowerCase()} plays (${onFilm.n}).` : null}</p>
    <div class="film">
      <div><${Court} role=${role} filmPlay=${drawn} renderPlay=${renderPlay}/></div>
      <div><h2>Style ranks <span class="swipe"> · Swipe →</span></h2>
        <div class="sub">Ranks show how well each roster covers a role, not how often it runs a play. Stats come from player and team profiles${m.FW[team] ? html`, with tagged film counting for ${Math.round(m.FW[team] * 100)}% on the roles film can show` : ""}.</div>
        <div id="roleList">${keys.map(k => html`<button type="button" aria-pressed=${String(k === role)} onClick=${() => { setRole(k); setDrawn(null); }}>${SHORT[k]} <b>#${m.rankOf(team, k)}</b></button>`)}</div>
        <div aria-live="polite"><h3>${SHORT[role]}</h3><p id="playText">${drawn ? "Drawn from the tagged clip: " + clipLine(drawn) + (drawn.player ? ", " + drawn.player : "") + "." : PLAYS[role][0]}</p></div>
        <div class="sub">● Highlighted role   × Opponent   <${BallIcon}/> Ball<br/>${drawn ? "Drawn from a film tag; positions are a sketch." : "Illustrative plays, not game footage."}</div>
        <h2 style="margin-top:14px">On film</h2>
        <${Clips} plays=${clips} onDraw=${renderPlay ? p => setDrawn(p) : null}
          empty=${filmRole ? "No tagged " + SHORT[role].toLowerCase() + " clip for the " + NAMES[team] + " in the last two weeks." : SHORT[role] + " is measured from stats only; highlight clips don't tag it yet."}/>
      </div>
    </div>
  </section>`;
}

function Fingerprint({ m, team, NET, rec }) {
  const nm = NAMES[team], fp = m.FP[team], R = m.ROLES;
  const strong = R.filter(x => fp[x.k] > 0.6).sort((a, b) => fp[b.k] - fp[a.k]).slice(0, 3), weak = R.filter(x => fp[x.k] < -0.6).sort((a, b) => fp[a.k] - fp[b.k]).slice(0, 3);
  // Clips for the top film-visible strengths ("here's why we call them a post hub").
  const filmStrong = R.filter(x => FILM_ROLES.includes(x.k)).sort((a, b) => fp[b.k] - fp[a.k]).slice(0, 2);
  const why = filmStrong.map(x => ({ k: x.k, clips: clipsFor(m.plays, { team, role: x.k, limit: 1 }) })).filter(x => x.clips.length);
  return html`<section class="card" id="fp">
    <div class="head"><img src=${"img/badges/" + team + ".svg"} alt=""/><div><b>${nm}</b><div class="mut" style="font-size:13px">${rec.w}-${rec.l} · point difference per 100 possessions ${sg(NET[team])}</div></div></div>
    <h2>1 · How they play</h2><p class="sub" style="margin:0">Each point is one part of the game. Farther out is better. Hover or tap a dot for the rank.</p>
    <${Radar} roles=${R} series=${[{ v: m.winShape, c: "var(--ink)" }, { v: fp, c: "var(--accent)", fill: "var(--accent)", fo: .16, dots: 1 }]}
      onTip=${k => "<b>" + SHORT[k] + "</b><br>" + nm + ": " + sg(fp[k]) + " (" + ord(m.rankOf(team, k)) + " of 30)<br>Top 8 average: " + sg(m.winShape[k])}/>
    <div class="legend"><span><i style="background:var(--accent)"></i>${nm}</span><span><i style="background:var(--ink)"></i>This season's top 8</span><span><i style="height:0;border-top:2px dashed var(--line)"></i>League average</span></div>
    <div class="tags">${strong.map(x => html`<span class="tag g">▲ ${SHORT[x.k]}</span>`)}${weak.map(x => html`<span class="tag b">▼ ${SHORT[x.k]}</span>`)}</div>
    ${why.length ? html`<h2 style="margin-top:14px">Why we say so, on film</h2>${why.map(x => html`<p class="sub" style="margin:8px 0 4px"><b style="color:var(--ink)">${SHORT[x.k]}</b> · ${ord(m.rankOf(team, x.k))} in the league${m.prof[team]?.count?.[x.k] ? ", " + m.prof[team].count[x.k] + " tagged plays" : ""}</p><${Clips} plays=${x.clips}/>`)}` : null}
  </section>`;
}

function Formula({ m, team }) {
  const nm = NAMES[team], fp = m.FP[team], R = m.ROLES, eff = k => m.beta[k] * m.sd[k];
  const order = R.slice().sort((a, b) => eff(b.k) - eff(a.k)), mx = Math.max(...R.map(x => Math.abs(eff(x.k)))) || 1;
  const gaps = order.filter(x => m.beta[x.k] > 0 && m.winShape[x.k] > fp[x.k]).map(x => ({ k: x.k, g: (m.winShape[x.k] - fp[x.k]) * m.beta[x.k] })).sort((a, b) => b.g - a.g);
  return html`<section class="card" id="formula">
    <h2>2 · League trends</h2><h3>What winning teams have in common this season</h3>
    <p class="sub">${m.sample} These patterns can change. They don't prove what caused a win.</p>
    <p class="sub">A bar to the right means teams that cover this role better tend to win by more or lose by less. A bar to the left means the opposite. The numbers show the difference per 100 possessions for a typical increase in that role (one standard deviation across teams). The tick shows where the ${nm} stand. Right of center is above average.</p>
    <div class="form">${order.map(x => { const v = eff(x.k), w = Math.abs(v) / mx * 48, y = Math.max(-1, Math.min(1, fp[x.k] / 2.5));
      return html`<span>${SHORT[x.k]}</span><span class="bar" onMouseMove=${e => showTip(e, "<b>" + SHORT[x.k] + "</b><br>" + sg(v) + " points per 100 possessions for a typical increase<br>" + nm + ": " + sg(fp[x.k]) + ", top 8: " + sg(m.winShape[x.k]))} onMouseLeave=${hideTip}><i style=${(v >= 0 ? "left:50%" : "right:50%") + ";width:" + w + "%;background:" + (v >= 0 ? "var(--accent)" : "var(--bad)")}></i><span class="you" style=${"left:calc(" + (50 + y * 48) + "% - 1px)"}></span></span><span class="r">${sg(v)} pts</span>`; })}</div>
    <p class="sub" style="margin-top:12px">Biggest gap to the winners: <b style="color:var(--ink)">${gaps[0] ? SHORT[gaps[0].k].toLowerCase() : "none"}</b>${gaps[1] ? " then " + SHORT[gaps[1].k].toLowerCase() : ""}. The comparison uses the top eight teams by win percentage.</p>
  </section>`;
}

function WhatIf({ m, team, NET, TV }) {
  const nm = NAMES[team], fp0 = m.FP[team];
  const S = useMemo(() => m.swaps(team), [m, team]);
  const [sel, setSel] = useState(null), [dial, setDial] = useState({});
  useEffect(() => { setSel(null); setDial({}); }, [team]);
  const addDial = s => { const o = {}; m.K.forEach(k => o[k] = s[k] + (dial[k] || 0)); return o; };
  const cur = sel != null ? S[sel] : null, fp1 = addDial(cur ? cur.fp : fp0), dn = m.dNet(fp0, fp1), bal1 = cur ? cur.bal : m.BAL[team];
  const w0 = m.projWins(team, 0), w1 = m.projWins(team, dn), r0 = m.foRank(team, w0, m.BAL[team]);
  const r1 = m.foRank(team, w1, bal1, cur ? m.styleTV(cur.in, cur.pfit) - TV[cur.out].tv : 0), tvLine = cur ? m.styleTV(cur.in, cur.pfit) - TV[cur.in].tv : 0;
  const tile = (l, v, d, c) => html`<div class="tile"><div class="l">${l}</div><div class="v">${v}</div><div class=${"d " + (c || "mut")}>${d}</div></div>`;
  const inClips = cur ? clipsFor(m.plays, { player: cur.in, limit: 2 }) : [];
  return html`<section class="card" id="whatif">
    <h2>3 · What if?</h2><h3>Reshape the ${nm} and see what it's worth</h3>
    <p class="sub">Turn a dial to say how the team would play (a coaching change, a new rotation), or tap a swap below. Both can stack. ${m.sample} Treat the numbers as rough estimates.</p>
    <details><summary>How are these estimates calculated?</summary>We compare nine roles with how much teams outscore opponents. Rim protection here comes from the players alone (blocks, shots defended at the rim and how often they miss), not the team's defensive rating, because points allowed are already half of the margin we compare against. Six roles also lean on tagged highlight clips once a team has some: up to half the weight, growing with the number of tagged plays. Highlights over-show made shots, so film tilts the picture rather than replacing the stats. Some player profiles use last season's data.<p>Wins start with games already won. For remaining games we blend win rate and scoring margin equally. We use 60% of the estimated change in scoring margin, up to five points either way per 100 possessions. Raising one dial won't lower another.</p>Front-office rank weights asset value and projected wins at 40% each and roster balance at 20%. Each fit point changes player value by 2.5%, up to ±25%. These weights are assumptions. Suggested swaps do not check trade rules.</details>
    <div class="tiles">
      ${tile("Projected wins", w1.toFixed(1), Math.abs(w1 - w0) < 0.05 ? "no change" : sg(w1 - w0) + " vs. now (" + w0.toFixed(1) + ")", cl(w1 - w0))}
      ${tile("Point margin per 100 possessions", sg(NET[team] + dn), Math.abs(dn) < 0.05 ? "no change" : sg(dn) + " pts / 100", cl(dn))}
      ${tile("Front-office rank", "#" + r1, r1 === r0 ? "no change" : (r1 < r0 ? "▲ up " : "▼ down ") + Math.abs(r0 - r1) + " from #" + r0, r1 < r0 ? "pos" : r1 > r0 ? "neg" : "mut")}
      ${tile(cur ? "His trade value here" : "Roster balance", cur ? "$" + m.styleTV(cur.in, cur.pfit).toFixed(0) + "M" : String(bal1), cur ? mon(tvLine) + " from fit" : "out of 100", cur ? clm(tvLine) : "mut")}
    </div>
    <div class="grid"><div><${Radar} roles=${m.ROLES} series=${[{ v: fp0, c: "var(--muted)", dash: 1 }, { v: fp1, c: "var(--accent)", fill: "var(--accent)", fo: .16, dots: 1 }]}/>
        <div class="legend"><span><i style="height:0;border-top:2px dashed var(--muted)"></i>Now</span><span><i style="background:var(--accent)"></i>After the what-if</span></div></div>
      <div><h2>Coach's dials</h2><div class="dials">${DIALS.map(k => html`<div class="dial"><label for=${"d_" + k}>${SHORT[k]} <span>${dial[k] ? sg(dial[k], 2) : "as is"}</span></label><input type="range" id=${"d_" + k} min="-1" max="1" step="0.25" value=${dial[k] || 0} onInput=${e => setDial({ ...dial, [k]: +e.currentTarget.value })}/></div>`)}</div>
        <h2 style="margin-top:14px">Swaps that fit the formula</h2><p class="sub" style="margin:0 0 4px">One for one, similar salary and trade value, your top two stay. Tap one to see his film.</p>
        <table class="swaps"><thead><tr><th>Bring in · send out</th><th class="hide">Style fit</th><th>Wins</th><th>His value</th></tr></thead><tbody>
          ${S.length ? S.map((x, i) => { const pv = m.styleTV(x.in, x.pfit) - TV[x.in].tv;
            return html`<tr class=${sel === i ? "on" : null} tabindex="0" onClick=${() => setSel(sel === i ? null : i)} onKeyDown=${e => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), setSel(sel === i ? null : i))}>
              <td><b>${x.in}</b> <span class="mut">${TV[x.in].team}</span><small>for ${x.out}</small></td><td class="hide">${sg(x.fit)}</td>
              <td class="pos">${sg(m.projWins(team, m.dNet(fp0, addDial(x.fp))) - m.projWins(team, m.dNet(fp0, addDial(fp0))))}</td><td class=${clm(pv)}>${mon(pv)}</td></tr>`; })
            : html`<tr><td colspan="4" class="mut">No salary-matched swap improves the fit.</td></tr>`}
        </tbody></table>
        ${cur ? html`<ul class="why">${cur.reasons.map(r => html`<li>${r.text}</li>`)}</ul>
          <h2 style="margin-top:12px">${cur.in} on film</h2><${Clips} plays=${inClips} empty=${"No tagged clip of " + cur.in + " in the last two weeks."}/>` : null}
      </div></div>
  </section>`;
}

function Player({ m, team, TV }) {
  const SF = window.StyleFit, ro = SF.roster(team).filter(n => TV[n]).sort((a, b) => TV[b].tv - TV[a].tv).slice(0, 6);
  const [pick, setPick] = useState(null);
  if (!ro.length) return null;
  const who = ro.includes(pick) ? pick : ro[0], pr = SF.profile(who), tv = TV[who].tv;
  const fits = Object.keys(NAMES).filter(t => t !== team && SF.roster(t).length).map(t => { const tr = SF.trade(t, [], [who]); return { t, fit: tr && tr.players[0] ? tr.players[0].score : 0 }; }).sort((a, b) => b.fit - a.fit).slice(0, 3);
  const clips = clipsFor(m.plays, { player: who, limit: 2 });
  return html`<section class="card" id="player">
    <h2>Player fingerprint</h2><h3>Where is his style worth the most?</h3><p class="sub">A player's value isn't only how good he is: it's how well his style fills a team's holes.</p>
    <div class="chips">${ro.map(n => html`<button type="button" aria-pressed=${String(n === who)} onClick=${() => setPick(n)}>${n.split(" ").slice(-1)[0]}</button>`)}</div>
    <div class="grid"><div><div class="pb">${m.ROLES.map(R => { const v = Math.max(0, Math.min(1, (pr.scores[R.k] + 1) / 4)); return html`<span>${SHORT[R.k]}</span><span class="bar" title=${sg(pr.scores[R.k])}><i style=${"width:" + (v * 100).toFixed(0) + "%"}></i></span>`; })}</div>
        ${clips.length ? html`<h2 style="margin-top:14px">On film</h2><${Clips} plays=${clips}/>` : null}</div>
      <div><h2>His trade value, by team</h2><ul class="fits"><li><img src=${"img/badges/" + team + ".svg"} alt=""/><span>Today with the ${NAMES[team]}</span><b>$${tv.toFixed(0)}M</b></li>
        ${fits.map(f => { const v = m.styleTV(who, f.fit); return html`<li><img src=${"img/badges/" + f.t + ".svg"} alt=""/><span>${NAMES[f.t]} <span class="mut">fit ${sg(f.fit)}</span></span><b class=${v > tv ? "pos" : "mut"}>$${v.toFixed(0)}M</b></li>`; })}</ul></div></div>
  </section>`;
}

function filmNote(film) {
  if (film.source === "film_tags") return "Film tags come from official NBA highlight clips, tagged by AI and spot-checked.";
  if (film.source === "film_room") return "Clips come from Film room's tagged official NBA highlights until full play-by-play film tags arrive.";
  return "";
}

// ---------- app ----------
function App() {
  const [data, setData] = useState(null), [err, setErr] = useState(null), [team, setTeam] = useState(startTeam()), [picking, setPicking] = useState(false), [mode, setMode] = useState(0);
  const [renderPlay, setRenderPlay] = useState(null);
  useEffect(() => { loadAll().then(setData).catch(e => setErr(e.message)); }, []);
  // Codex's court animations (site/js/court-anim.js), if they're there yet.
  useEffect(() => { import("../court-anim.js?v=20261218").then(mod => mod && typeof mod.renderPlay === "function" && setRenderPlay(() => mod.renderPlay)).catch(() => {}); }, []);
  useEffect(() => { const f = () => setMode(x => x + 1); addEventListener("modechange", f); return () => removeEventListener("modechange", f); }, []);
  const m = useMemo(() => {
    if (!data) return null;
    const mm = buildModel({ ...data, names: NAMES });
    const games = Math.round(avg(mm.teams.map(t => data.REC[t].w + data.REC[t].l)));
    mm.sample = "Across " + mm.teams.length + " teams, we have about " + games + " games per team so far this season.";
    return mm;
  }, [data]);
  const pick = t => { setTeam(t); try { localStorage.setItem("myTeam", t); } catch (e) {} window.teamAccent && window.teamAccent();
    if (location.hash) history.replaceState(null, "", location.pathname + location.search); setPicking(false); scrollTo(0, 0); };
  useEffect(() => { if (team) document.title = "Style lab · " + NAMES[team] + " · The Second Apron"; }, [team]);

  const showPicker = !team || picking;
  const head = html`<p class="kick">Style lab <span class="badge">Beta</span></p>
    <h1 id="title">${showPicker ? "Pick your team to see how it plays" : team && data ? "How the " + NAMES[team] + " play, and what could help them win more" : "How your team plays, and what would make it win more"}</h1>`;
  const lede = html`<p class="lede">Why does your team win or lose, and what would fix it? This page shows how your team plays, compares it with the teams winning the most this season, and lets you test changes.</p>`;
  if (err) return html`${head}<section class="card"><p class="sub">Couldn't load the data (${err}).</p></section>`;
  if (showPicker) return html`${head}<${Picker} team=${team} back=${!!team} onPick=${pick} onKeep=${() => setPicking(false)}/>`;
  if (!m) return html`${head}${lede}<section class="card"><p class="sub">Loading play styles…</p></section>`;
  if (!m.teams.includes(team)) return html`${head}<section class="card"><p class="sub">No play-style data for the ${NAMES[team]} yet.</p></section><${Picker} team=${team} back=${false} onPick=${pick}/>`;
  const rec = data.REC[team];
  return html`${head}${lede}<${Steps}/>
    <div id="lab" key=${mode}>
      <${Scouting} m=${m} team=${team} rec=${rec} onChange=${() => { setPicking(true); scrollTo(0, 0); }} renderPlay=${renderPlay}/>
      <div class="grid"><${Fingerprint} m=${m} team=${team} NET=${data.NET} rec=${rec}/><${Formula} m=${m} team=${team}/></div>
      <${WhatIf} m=${m} team=${team} NET=${data.NET} TV=${data.TV}/>
      <${Player} key=${team} m=${m} team=${team} TV=${data.TV}/>
    </div>
    <p class="note">Style lab is in beta. It uses current records and trade values. Style estimates can include prior-season data. Estimates use games played so far this season. Front-office rank blends asset value, projected wins and roster balance. ${filmNote(data.film)}</p>`;
}

render(html`<${App}/>`, document.getElementById("app"));
