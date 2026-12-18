// Shared Style Lab choreography. Positions illustrate the action, never tracked player paths.
// Each track has four positions, one per beat. The first player is highlighted.
const plays = {
  creator:["A guard changes direction, steps back and shoots before the defender catches up.",
    "Size up|Drive left|Step back|Shoot","180,260 125,202 100,254 100,254","180,214 141,163 120,206 112,222",null,"198,260 107,202 118,247 180,43"],
  shooter:["The shooter curls tight around a screen toward the basket, catches the pass and shoots.",
    "Start low|Use the screen|Catch|Shoot","60,72 60,144 138,102 138,102","92,81 63,112 79,175 117,159","89,144 89,144 89,144 89,144","251,246 251,246 156,102 180,43","268,244"],
  rim:["A guard beats the first defender and draws a second one into the paint.",
    "Face up|Beat the guard|Draw help|Finish","288,221 291,143 235,80 205,66","263,179 253,140 270,100 240,80","145,97 151,92 180,91 180,77","305,218 308,140 221,68 180,43"],
  playmaker:["The drive pulls in a help defender. A pass back out finds the open shooter for a corner three.",
    "Read the floor|Drive|Draw help|Kick out","217,270 243,182 223,109 223,109","85,91 126,109 184,113 151,110","12,69","235,270 261,182 205,109 12,87"],
  roller:["A big sets a screen, turns toward the hoop and takes a pass for an easy finish.",
    "Screen|Roll|Catch|Finish","153,217 159,157 183,96 200,69","187,211 128,204 102,175 108,139","193,256 87,222 72,177 72,177","211,256 69,222 166,90 180,43"],
  rebounder:["The rebounder gets between the opponent and the hoop, holds position and grabs the miss.",
    "Find a body|Box out|Track the miss|Secure it","116,113 150,118 150,118 124,82","163,160 161,153 161,153 156,131",null,"290,235 180,43 136,58 111,69"],
  rimprot:["A help defender slides across the lane to block a layup at the rim.",
    "Watch the drive|Rotate|Block|Deflect","129,105 162,87 183,64 183,64","302,159 249,104 218,78 218,78",null,"319,159 266,104 199,56 252,27"],
  post:["A scorer backs down a defender, pivots away and shoots a turnaround jumper.",
    "Seal|Back down|Pivot|Shoot","249,138 222,105 258,83 258,83","220,110 196,81 219,79 226,77",null,"266,138 239,105 275,83 180,43"],
  disruptor:["A defender anticipates the pass, jumps into the passing lane and heads upcourt with the steal.",
    "Read the passer|Break on the pass|Steal|Run","121,127 142,155 168,190 173,273","291,224 291,224 291,224 255,230","67,164 67,164 67,164 94,186","274,224 274,224 185,194 190,273"]
};

// Same coordinate system and four beats as the role demos. Each track is
// [description, labels, lead, defender, teammate or help, ball, extra teammate].
const film = {
  pnr_ball: ["The guard keeps the ball and turns the corner around the screen.",
    "Set up|Use screen|Turn corner|Finish","195,262 135,220 114,140 158,72",
    "183,214 174,192 149,164 128,103","149,194 149,194 191,156 205,101",
    "213,262 117,220 133,135 180,43"],
  pnr_roll: plays.roller,
  iso: plays.creator,
  post_up: plays.post,
  spot_up: ["A drive draws help. The shooter stays behind the corner three-point line.",
    "Space the floor|Draw help|Catch|Shoot","14,75","71,117 113,110 105,91 55,88",
    "222,265 183,154 175,108 175,108","205,261 165,150 30,77 180,43"],
  handoff: ["A teammate hands the ball to the cutter and screens the trailing defender.",
    "Approach|Take handoff|Turn corner|Finish","43,104 85,189 151,174 165,80",
    "42,146 54,191 93,147 122,120","106,228 109,163 109,163 91,201",
    "89,226 97,176 166,166 180,43"],
  off_screen: plays.shooter,
  cut: ["A cutter slips behind a defender and receives a pass at the rim.",
    "Space|Cut backdoor|Receive|Finish","318,161 294,84 217,61 202,61",
    "282,164 254,139 245,110 230,97","83,205",
    "100,197 100,197 201,65 180,43"],
  transition: ["The ball handler attacks before the defense can get set.",
    "Push ahead|Race upcourt|Beat defender|Finish","72,279 97,198 115,105 151,62",
    "171,236 188,189 192,125 184,97","257,283 279,220 269,132 254,73",
    "89,275 113,192 129,98 180,43"],
  putback: ["An offensive rebounder catches a miss and goes straight back up.",
    "Shot goes up|Miss|Rebound|Put back","130,151 124,104 137,67 155,61",
    "182,137 184,106 184,97 190,91","300,221",
    "283,214 180,43 150,55 180,43"]
};

const mounted = new WeakMap();
const ball = '<circle r="7" fill="var(--warn)" stroke="var(--ink)" stroke-width="1.5"/><path d="M-6 0H6M0 -6V6" stroke="var(--ink)"/>';
const cross = '<path d="M-8 -8L8 8M8 -8L-8 8" stroke="currentColor" stroke-width="4" stroke-linecap="round"/>';
const mate = '<circle r="12" fill="var(--surface)" stroke="var(--accent)" stroke-width="3"/>';
const star = '<circle r="17" fill="var(--t1,var(--accent))" stroke="var(--t2,var(--accent))" stroke-width="2"/><circle r="12" fill="var(--accent)" stroke="var(--surface)" stroke-width="2"/>';

function mount(el, legacy) {
  mounted.get(el)?.destroy();
  // All markup is constant. No clip text or player names go into HTML.
  el.innerHTML = `
    <div style="position:relative;background:var(--bg);border:1px solid var(--line);border-radius:3px;color:var(--ink)">
      <svg viewBox="0 0 360 310" style="display:block;width:100%" role="img">
        <g fill="none" stroke="currentColor" stroke-opacity=".32" stroke-width="1.5">
          <path d="M0 6H360 M20 6V110 A173 173 0 0 0 340 110V6 M123 6V146H237V6" fill="currentColor" fill-opacity=".04"/>
          <circle cx="180" cy="146" r="44"/><path d="M150 43a30 30 0 0 0 60 0 M158 33h44"/>
          <circle cx="180" cy="43" r="7" stroke="var(--warn)" stroke-opacity="1" stroke-width="3"/>
        </g>
        <path data-route fill="none" stroke="var(--accent)" stroke-width="3" stroke-dasharray="5 5"/>
        <g data-markers></g>
      </svg>
      <b style="position:absolute;bottom:3px;left:5px;background:var(--surface);padding:2px 6px;font-size:13px"></b>
    </div>
    <div class="transport" style="display:flex;gap:8px;margin-top:8px">
      <button type="button">Play</button>
      <button type="button">Replay</button>
      <button type="button" aria-pressed="false">0.5×</button>
    </div>`;
  const svg = el.querySelector("svg"), route = svg.querySelector("[data-route]");
  const markers = svg.querySelector("[data-markers]"), beat = el.querySelector("b");
  const [pause, replay, speed] = el.querySelectorAll("button");
  if (legacy) {
    // Retain the selectors used by the original page's mobile layout.
    svg.parentElement.id = "court";
    beat.id = "beat";
    pause.id = "pausePlay";
    replay.id = "restartPlay";
    speed.id = "speedPlay";
  } else {
    for (const button of [pause, replay, speed]) {
      button.style.cssText = "flex:1;min-height:44px;border:1px solid var(--line);border-radius:3px;background:var(--surface);color:var(--ink);cursor:pointer;font:inherit";
    }
  }

  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  let frame, elapsed=0, previous=0, slow=false, paused=motion.matches;
  let tracks=[], beats=[], visible=true;

  function paint() {
    const phase=Math.max(0,Math.min(3,(elapsed-600)/1600)), i=Math.min(2,Math.floor(phase));
    const t=phase-i, u=t*t*(3-2*t);
    const label=beats[Math.round(phase)];
    if (beat.textContent!==label) beat.textContent=label;
    tracks.forEach(({node,points,curl})=>{
      if (curl) {
        const p=route.getPointAtLength(curl*Math.min(1,phase/2));
        node.setAttribute("transform","translate("+p.x+" "+p.y+")");
        return;
      }
      const [x,y]=points[i]||points[0], [a,b]=points[i+1]||points[0];
      node.setAttribute("transform","translate("+(x+(a-x)*u)+" "+(y+(b-y)*u)+")");
    });
  }
  function tick(now) {
    elapsed=(elapsed+(previous?Math.min(now-previous,100)*(slow?0.5:1):0))%6800;
    previous=now;
    paint();
    frame=requestAnimationFrame(tick);
  }
  function sync() {
    cancelAnimationFrame(frame);
    previous=0;
    pause.textContent=paused?"Play":"Pause";
    if (!paused && visible && tracks.length) frame=requestAnimationFrame(tick);
  }
  const observer=new IntersectionObserver(entries=>{visible=entries[0].isIntersecting;sync()});
  observer.observe(svg);
  function reduce() {
    if (motion.matches) {paused=true;sync();}
  }
  motion.addEventListener("change",reduce);
  pause.onclick=()=>{paused=!paused;sync()};
  replay.onclick=()=>{elapsed=0;paused=false;paint();sync()};
  speed.onclick=()=>{
    slow=!slow;
    speed.setAttribute("aria-pressed",slow);
    speed.style.color=slow?"var(--accent)":"";
  };

  function select(key, result) {
    const demo=legacy?plays[key]:film[key];
    const [description,steps,lead,opponent,third,pass,fourth]=demo;
    beats=steps.split("|");
    elapsed=0;
    svg.setAttribute("aria-label","Illustrative play. "+description);
    const curl=demo===plays.shooter;
    route.setAttribute("d",curl?"M60 72 V144 A29 29 0 0 0 118 144 L138 102":"M"+lead.replaceAll(" "," L"));
    const symbols=[star,cross,key==="disruptor"||key==="rim"?cross:mate,mate,ball];
    markers.innerHTML=symbols.map(s=>"<g>"+s+"</g>").join("");
    tracks=[lead,opponent,third,fourth,pass].map((path,i)=>{
      const node=markers.children[i];
      if (!path) {node.style.display="none";return null;}
      return {node,curl:i===0&&curl?route.getTotalLength():0,
        points:path.split(" ").map(p=>p.split(",").map(Number))};
    }).filter(Boolean);
    // Keep non-makes from visually scoring. Routes are diagrams, not tracking data.
    if (!legacy && ["miss","foul","turnover"].includes(result)) {
      const points=tracks.at(-1).points;
      beats[3]={miss:"Miss",foul:"Foul",turnover:"Turnover"}[result];
      if (result==="miss") points[3]=[207,48];
      if (result==="turnover") points[3]=tracks[1].points[3];
      if (result==="foul") points[3]=points[2];
    }
    paint();
    sync();
    return description;
  }
  function destroy() {
    if (mounted.get(el)!==controller) return;
    observer.disconnect();
    motion.removeEventListener("change",reduce);
    cancelAnimationFrame(frame);
    el.replaceChildren();
    mounted.delete(el);
  }
  const controller={select,destroy};
  mounted.set(el,controller);
  return controller;
}

// Adapter for the nine existing Style Lab roles.
export function createPlaybook(el) {
  return mount(el,true);
}

// Preact: useEffect(() => renderPlay(ref.current, play), [play]).
// Draw the play type only. No player likenesses or inferred coverage.
export function renderPlay(el, play) {
  if (!el) return;
  if (!Object.hasOwn(film,play?.play_type)) {
    mounted.get(el)?.destroy();
    el.textContent="No diagram for this play.";
    return;
  }
  const court=mount(el,false);
  court.select(play.play_type,play.result);
  return court.destroy;
}
