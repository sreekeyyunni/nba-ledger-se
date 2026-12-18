// Be the GM page (gm.html): mounts the three Preact parts. The season game in #app, the Trade lab in #lab, the 5-year sandbox in #dyn.
// Each part loads its own CSVs, so one failing doesn't take the others down.
import {html,render} from "../vendor/preact-htm.js";
import * as E from "./gm-engine.js?v=20261218";
import {Season,Toast} from "./gm-season.js?v=20261218s";
import {TradeLab,loadLab} from "./gm-lab.js?v=20261218s";
import {Dynasty,loadDynasty} from "./gm-dynasty.js?v=20261218";

const $=s=>document.querySelector(s);
render(html`<${Toast}/>`,$("#toastbox"));

(async function season(){
  try{const [tv,cv,cc]=await Promise.all(["trade_values","contract_value","team_cap"].map(n=>fetch(`data/${n}.csv`).then(r=>{if(!r.ok)throw new Error(n);return r.text()})));
    E.loadLeague(tv,cv,cc)}
  catch(e){$("#app").innerHTML="<p class='muted'>The league data didn't load. Reload the page to try again.</p>";return}
  // Inside the Claude app a reload resumes the same run
  const hot=window.claude&&window.claude.hot,saved=(hot&&hot.data&&hot.data.S)||null;
  if(saved&&saved.v===1)E.setS(saved);
  if(hot&&hot.snapshot)try{hot.snapshot(()=>({S:E.S}))}catch(e){}
  // Tough spots links straight into a team: gm.html#team=XXX&mandate=...&why=...
  const hp=new URLSearchParams(location.hash.slice(1));
  if(hp.get("team")&&E.TEAM[hp.get("team")]){E.setS(E.newState(hp.get("team")));E.S.challenge={mandate:hp.get("mandate"),why:hp.get("why")||""};history.replaceState(null,"",location.pathname)}
  $("#app").textContent="";render(html`<${Season}/>`,$("#app"));
})();
(async function lab(){try{if(await loadLab())render(html`<${TradeLab}/>`,$("#lab"))}catch(e){}})();
(async function dyn(){try{if(await loadDynasty())render(html`<${Dynasty}/>`,$("#dyn"))}catch(e){}})();
