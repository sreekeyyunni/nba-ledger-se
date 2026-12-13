// Shared top bar for every page of the app: page links plus the team picked on "My team".
(function(){
  // Five sections, each with its own tab row; [href, label, page key]
  var SECTIONS=[["Home",[["home.html","Home","landing"]]],
    ["This week",[["recap.html","Who's winning","recap"],["predict.html","Tonight's picks","predict"],["sentiment.html","Sentiment","sentiment"],["grader.html","Transactions","grader"]]],
    ["My team",[["index.html#home","Roster & value","home"],["capsheet.html","Cap sheet","capsheet"],["styles.html","Play styles","styles"]]],
    ["League",[["index.html#players","Players","players"],["index.html#teams","Teams & standings","teams"],["outlook.html","Outlook","outlook"],["tough.html","Tough spots","tough"]]],
    ["Front office",[["index.html#trade","Trade machine","trade"],["gm.html","Be the GM","gm"],["desk.html","AI GM","desk"],["offseason.html","Offseason","offseason"]]],
    ["Games",[["sim.html","Season sim","sim"],["series.html","Starting 5","series"],["guess.html","Guess the player","guess"]]]];
  // One theme everywhere (phone and desktop, light or dark system setting): navy with a fluorescent pink accent.
  // Every page already has a [data-theme="dark"] variant; this pins it and swaps in the navy palette.
  document.documentElement.dataset.theme="dark";
  var theme="html:root[data-theme]{color-scheme:dark;--bg:#0B1020;--surface:#111830;--sunk:#0D1328;--soft:#18213F;--ink:#F4F1EA;--muted:#9AA3B5;--line:#2A3350;--track:#1C2440;--dim:#2E3858;--amber:#FFB020;"+
    "--accent:#FF2E88;--team:#FF2E88;--good:#3EE08F;--bad:#FF6B6B;--warn:#FFB020;--goodtint:rgba(62,224,143,.08);--badtint:rgba(255,107,107,.08);--warntint:rgba(255,197,61,.10);--tint:rgba(234,240,255,.04);"+
    "--base:#F8FAFC;--z1:#FF2E88;--z2:#B8407E;--z3:#6B7AA0;--z4:#4F8DD6;--z5:#2F5F95;--seg1:#5B9BD5;--seg2:#6B7AA0;--seg3:#FF2E88;--seg4:#3EE08F;--up:#4F8DD6;--down:#FF6B6B;--mid:#5C6A90}"+
    "html:root[data-theme] body{background:var(--bg)}"+
    "::selection{background:rgba(255,46,136,.35)}"+
    "html:root[data-theme] :is(.card,.stat,.panel,.box,.tile){border-radius:3px!important;box-shadow:none!important}"+
    "html:root[data-theme] :is(.btn,button){border-radius:2px}";
  // Same fonts on every page, so the bar and headings look alike on phone and desktop
  if(!document.querySelector('link[href*="Barlow+Condensed"]')){var fl=document.createElement("link");fl.rel="stylesheet";fl.href="https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,600;9..144,800&family=Barlow+Condensed:wght@600;700;800&family=IBM+Plex+Sans:wght@400;500;600&family=IBM+Plex+Mono:wght@400;500&display=swap";document.head.appendChild(fl)}
  var page=(document.currentScript&&document.currentScript.dataset.page)||"";
  var css=".appnav{display:flex;align-items:center;gap:6px 14px;flex-wrap:wrap;padding:8px max(16px,env(safe-area-inset-right,0px)) 8px max(16px,env(safe-area-inset-left,0px));background:#05080F;color:#fff;border-bottom:1px solid #2A3350;font:500 13px 'IBM Plex Sans',system-ui,-apple-system,sans-serif;line-height:1.3;position:relative;z-index:40}"+
    ".appnav a{text-decoration:none}"+".appnav .brand span{color:#FF2E88}"+
    ".appnav .brand{font:800 21px/1 'Barlow Condensed','Arial Narrow',system-ui,sans-serif;letter-spacing:.01em;text-transform:uppercase;color:#fff;white-space:nowrap;display:inline-flex;align-items:center;gap:7px}"+
    ".appnav .brand::before{content:\"\";width:10px;height:18px;background:#FF2E88;transform:skewX(-12deg)}"+
    ".appnav .links{display:flex;gap:2px;flex-wrap:nowrap;overflow-x:auto;min-width:0;flex:1 1 auto;scrollbar-width:none}"+
    ".appnav .links::-webkit-scrollbar{display:none}"+
    ".appnav .links a{color:#B9C4E4;padding:5px 9px;border-radius:5px;white-space:nowrap}"+
    ".appnav .links a:hover{color:#fff;background:rgba(255,255,255,.09)}"+
    ".appnav .links a[aria-current=page]{color:#fff;box-shadow:inset 0 -2px 0 #FF2E88;border-radius:0}"+
    ".appnav .links a:focus-visible,.appnav .mt:focus-visible,.appnav .brand:focus-visible{outline:2px solid #FF2E88;outline-offset:2px}"+
    ".appnav .mt{display:flex;align-items:center;gap:6px;color:#fff;white-space:nowrap;font-size:12.5px}"+
    ".appnav .mt img{width:22px;height:22px;object-fit:contain;background:#fff;border-radius:50%;padding:1px}"+
    ".appnav .mt select{font:600 12.5px 'IBM Plex Sans',system-ui,sans-serif;color:#fff;background:rgba(255,255,255,.1);border:1px solid rgba(255,255,255,.25);border-radius:5px;padding:4px 6px;max-width:190px;cursor:pointer}"+
    ".appnav .mt.none select{background:#FF2E88;border-color:#FF2E88;font-weight:700}"+
    ".appnav .mt select option{color:#F8FAFC;background:#0F1C3F}"+
    ".appnav .mt select:focus-visible{outline:2px solid #FF2E88;outline-offset:2px}"+
    ".appnav .tabs{order:4;flex-basis:100%;display:flex;gap:2px;overflow-x:auto;scrollbar-width:none;border-top:1px solid rgba(255,255,255,.12);padding-top:6px;margin-top:2px}"+
    ".appnav .tabs::-webkit-scrollbar{display:none}"+
    ".appnav .tabs a{color:#B9C4E4;padding:3px 9px;border-radius:999px;white-space:nowrap;font-size:12.5px}"+
    ".appnav .tabs a:hover{color:#fff}.appnav .tabs a[aria-current=page]{color:#fff;box-shadow:inset 0 0 0 1px #FF2E88}"+
    "@media (max-width:640px){.appnav .links{order:3;flex-basis:100%}.appnav .mt{margin-left:auto}.appnav .mt select{max-width:150px}}";
  var st=document.createElement("style");st.textContent=theme+css;document.head.appendChild(st);
  var nav=document.createElement("nav");nav.className="appnav";nav.setAttribute("aria-label","App pages");
  function current(){if(page!=="ledger")return page;var h=(location.hash||"#home").slice(1).split("/")[0];return h==="player"?"players":h||"home"}
  function team(){try{return localStorage.getItem("myTeam")}catch(e){return null}}
  var TEAMS={ATL:"Atlanta Hawks",BOS:"Boston Celtics",BRK:"Brooklyn Nets",CHO:"Charlotte Hornets",CHI:"Chicago Bulls",CLE:"Cleveland Cavaliers",DAL:"Dallas Mavericks",DEN:"Denver Nuggets",DET:"Detroit Pistons",GSW:"Golden State Warriors",HOU:"Houston Rockets",IND:"Indiana Pacers",LAC:"LA Clippers",LAL:"Los Angeles Lakers",MEM:"Memphis Grizzlies",MIA:"Miami Heat",MIL:"Milwaukee Bucks",MIN:"Minnesota Timberwolves",NOP:"New Orleans Pelicans",NYK:"New York Knicks",OKC:"Oklahoma City Thunder",ORL:"Orlando Magic",PHI:"Philadelphia 76ers",PHO:"Phoenix Suns",POR:"Portland Trail Blazers",SAC:"Sacramento Kings",SAS:"San Antonio Spurs",TOR:"Toronto Raptors",UTA:"Utah Jazz",WAS:"Washington Wizards"};
  // Your-team switcher: every page reads the saved team on load, so a change reloads the page
  function teamPicker(t){
    var ok=t&&TEAMS[t];
    return '<label class="mt'+(ok?"":" none")+'" title="Your team">'+(ok?'<img src="logos/'+t+'.png" alt="">':"")+'<select aria-label="Your team">'+(ok?"":'<option value="">Pick your team</option>')+
      Object.keys(TEAMS).sort(function(a,b){return TEAMS[a].localeCompare(TEAMS[b])}).map(function(k){return '<option value="'+k+'"'+(k===t?" selected":"")+">"+TEAMS[k]+"</option>"}).join("")+"</select></label>";
  }
  nav.addEventListener("change",function(e){if(e.target.matches(".mt select")&&e.target.value){try{localStorage.setItem("myTeam",e.target.value)}catch(_){}location.reload()}});
  function draw(){
    var cur=current(),t=team();
    var sec=SECTIONS.filter(function(s){return s[1].some(function(p){return p[2]===cur})})[0];
    nav.innerHTML='<a class="brand" href="home.html">The Second <span>Apron</span></a><div class="links">'+SECTIONS.map(function(s){return '<a href="'+s[1][0][0]+'"'+(s===sec?' aria-current="page"':"")+">"+s[0]+"</a>"}).join("")+"</div>"+
      (sec&&sec[1].length>1?'<div class="tabs">'+sec[1].map(function(p){return '<a href="'+p[0]+'"'+(p[2]===cur?' aria-current="page"':"")+">"+p[1]+"</a>"}).join("")+"</div>":"");
    var on=nav.querySelector(".tabs [aria-current]"),ls=nav.querySelector(".tabs");if(on&&ls&&ls.scrollWidth>ls.clientWidth)ls.scrollLeft=Math.max(0,on.offsetLeft-ls.offsetLeft-24);
  }
  document.body.insertBefore(nav,document.body.firstChild);draw();
  window.addEventListener("hashchange",draw);
  window.addEventListener("storage",function(e){if(e.key==="myTeam")draw()});
  window.appNav={refresh:draw,team:team,setTeam:function(t){try{t?localStorage.setItem("myTeam",t):localStorage.removeItem("myTeam")}catch(e){}draw()}};
})();
